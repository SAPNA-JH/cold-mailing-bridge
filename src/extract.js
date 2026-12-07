// Turns raw CV / profile text into structured facts.
// Step 1: deterministic rules (always runs, free, explainable).
// Step 2: optional local LLM pass (Ollama) to catch what rules miss; results are merged, never trusted blindly.

const { SKILLS, SKILL_ALIASES, SECTORS, CITIES, CITY_ALIASES, EDU_KEYWORDS, DEGREE_RE } = require('./dictionaries');
const llm = require('./llm');

const SECTION_HEADERS = {
  education: /^(education|academics|academic background|qualifications?)\b/i,
  experience: /^(experience|work experience|professional experience|employment|internships?|work history)\b/i,
  skills: /^(skills|technical skills|tech stack|technologies|core competencies)\b/i,
  projects: /^(projects|personal projects|academic projects)\b/i,
  interests: /^(interests|hobbies|extra[- ]?curricular|activities|achievements|positions of responsibility)\b/i,
  summary: /^(summary|profile|about( me)?|objective)\b/i
};

const DATE_RE = /((jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*\d{2,4}|\b(19|20)\d{2}\b)\s*[-–—to]+\s*((jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*\d{2,4}|\b(19|20)\d{2}\b|present|current|now)/i;

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function hasTerm(text, term) {
  // word-boundary match that also works for terms like "node.js" or "c++"
  const re = new RegExp(`(^|[^a-z0-9+#])${escapeRe(term)}($|[^a-z0-9+#])`, 'i');
  return re.test(text);
}

function splitSections(lines) {
  const sections = { header: [] };
  let current = 'header';
  for (const line of lines) {
    const clean = line.replace(/[:|•·\-–—]+$/, '').trim();
    const found = Object.entries(SECTION_HEADERS).find(([, re]) => clean.length < 40 && re.test(clean));
    if (found) { current = found[0]; sections[current] = sections[current] || []; continue; }
    (sections[current] = sections[current] || []).push(line);
  }
  return sections;
}

function extractSkills(text) {
  const lower = ' ' + text.toLowerCase() + ' ';
  const found = new Set();
  for (const s of SKILLS) if (hasTerm(lower, s)) found.add(s);
  for (const [alias, canon] of Object.entries(SKILL_ALIASES)) if (hasTerm(lower, alias)) found.add(canon);
  // "c" alone is noisy: keep it only if it appears in a list context like "C, C++" or "C programming"
  if (found.has('c') && !/(\bc\s*,|\bc programming|\bc\/c\+\+|languages?:[^\n]*\bc\b)/i.test(text)) found.delete('c');
  if (found.has('go') && !/(\bgolang\b|\bgo\s*,|,\s*go\b|languages?:[^\n]*\bgo\b)/i.test(text)) found.delete('go');
  return [...found];
}

function extractEducation(sectionLines, allLines) {
  const pool = (sectionLines && sectionLines.length ? sectionLines : allLines);
  const out = [];
  for (let i = 0; i < pool.length; i++) {
    const line = pool[i].trim();
    if (!EDU_KEYWORDS.test(line)) continue;
    const institution = line.split(/[|,–—]/).find(p => EDU_KEYWORDS.test(p))?.trim() || line;
    const context = [pool[i - 1], line, pool[i + 1]].filter(Boolean).join(' ');
    const degree = (context.match(DEGREE_RE) || [])[0] || '';
    const field = (context.match(/(computer science|electrical|electronics|mechanical|civil|information technology|chemical|data science|mathematics|physics|commerce|economics)[a-z ]*/i) || [])[0] || '';
    const years = (context.match(/\b(19|20)\d{2}\b.*?\b(19|20)\d{2}\b|\b(19|20)\d{2}\b/) || [])[0] || '';
    if (!out.find(e => e.institution.toLowerCase() === institution.toLowerCase())) {
      out.push({ institution: institution.replace(/\s+/g, ' ').slice(0, 90), degree: degree.trim(), field: field.trim(), years: years.trim() });
    }
  }
  return out.slice(0, 4);
}

function extractCompanies(sectionLines, knownCompanies) {
  const out = [];
  const lines = sectionLines || [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.length > 140) continue;
    const hasDate = DATE_RE.test(line) || DATE_RE.test(lines[i + 1] || '');
    const looksLikeRole = /(intern|engineer|developer|analyst|manager|associate|executive|consultant|lead|designer|founder|trainee)/i.test(line);
    if (!(hasDate || looksLikeRole)) continue;
    // Patterns: "Role at Company", "Role, Company", "Company | Role", "Company — Role"
    let role = '', company = '';
    const at = line.match(/^(.*?)\s+(?:at|@)\s+([A-Z][\w&.\- ]+)/);
    if (at) { role = at[1]; company = at[2]; }
    else {
      const parts = line.replace(DATE_RE, '').split(/\s*[|,–—]\s*|\s+-\s+/).map(p => p.trim()).filter(Boolean);
      const roleIdx = parts.findIndex(p => /(intern|engineer|developer|analyst|manager|associate|executive|consultant|lead|designer|founder|trainee)/i.test(p));
      if (roleIdx >= 0) {
        role = parts[roleIdx];
        company = parts.find((p, idx) => idx !== roleIdx && /^[A-Z]/.test(p) && !/(remote|india|bengaluru|bangalore|mumbai|delhi|kolkata|hybrid|onsite)/i.test(p)) || '';
      }
    }
    company = company.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
    if (company && company.length < 60 && !out.find(c => c.company.toLowerCase() === company.toLowerCase())) {
      out.push({ company, role: role.replace(DATE_RE, '').trim().slice(0, 80) });
    }
  }
  // Also catch well-known company names anywhere in the experience section
  const joined = lines.join(' ').toLowerCase();
  for (const k of knownCompanies) {
    if (hasTerm(joined, k.toLowerCase()) && !out.find(c => c.company.toLowerCase() === k.toLowerCase())) out.push({ company: k, role: '' });
  }
  return out.slice(0, 6);
}

function extractInterests(text, interestLines) {
  const lower = text.toLowerCase();
  const sectors = SECTORS.filter(s => hasTerm(lower, s));
  const free = (interestLines || []).join(', ').split(/[,•·;\n]/).map(s => s.trim()).filter(s => s && s.length < 40).slice(0, 8);
  return [...new Set([...sectors, ...free.map(f => f.toLowerCase())])].slice(0, 12);
}

function extractBasics(lines, text) {
  const email = (text.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0] || '';
  const phone = (text.match(/(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/) || [])[0] || '';
  const linkedin = (text.match(/linkedin\.com\/in\/[\w-]+/i) || [])[0] || '';
  const github = (text.match(/github\.com\/[\w-]+/i) || [])[0] || '';
  const nameLine = lines.find(l => {
    const t = l.trim();
    return t && t.length < 40 && /^[A-Za-z][A-Za-z .'-]+$/.test(t) && t.split(/\s+/).length <= 4 && !/(resume|curriculum|vitae|cv)/i.test(t);
  }) || '';
  const lowerTop = lines.slice(0, 8).join(' ').toLowerCase() + ' ' + text.toLowerCase();
  const cityRaw = CITIES.find(c => hasTerm(lowerTop, c.toLowerCase())) || '';
  const city = CITY_ALIASES[cityRaw.toLowerCase()] || cityRaw;
  return { name: nameLine.trim(), email, phone, linkedin, github, city };
}

function ruleBasedExtract(text, knownCompanies = []) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const sections = splitSections(lines);
  const basics = extractBasics(lines, text);
  return {
    ...basics,
    education: extractEducation(sections.education, lines),
    companies: extractCompanies(sections.experience || [], knownCompanies),
    skills: extractSkills(text),
    interests: extractInterests(text, sections.interests),
    summary: (sections.summary || []).join(' ').slice(0, 400)
  };
}

function mergeUnique(a = [], b = [], key) {
  const out = [...a];
  for (const item of b) {
    const k = key ? String(item[key] || '').toLowerCase() : String(item).toLowerCase();
    if (!k) continue;
    if (!out.find(x => (key ? String(x[key] || '').toLowerCase() : String(x).toLowerCase()) === k)) out.push(item);
  }
  return out;
}

async function llmExtract(text) {
  const prompt = `Extract facts from this CV. Reply ONLY with JSON of shape:
{"name":"","city":"","education":[{"institution":"","degree":"","field":"","years":""}],"companies":[{"company":"","role":""}],"skills":[""],"interests":[""]}
Use lowercase for skills and interests. Do not invent anything not in the text.

CV:
"""${text.slice(0, 6000)}"""`;
  const raw = await llm.generate(prompt, { json: true, timeoutMs: 90_000 });
  return JSON.parse(raw);
}

async function extractProfile(text, knownCompanies = []) {
  const rules = ruleBasedExtract(text, knownCompanies);
  let method = 'rules';
  if (await llm.isAvailable()) {
    try {
      const ai = await llmExtract(text);
      // Only keep LLM items whose key text actually appears in the CV (guards against hallucination)
      const inText = s => s && text.toLowerCase().includes(String(s).toLowerCase().slice(0, 25));
      rules.name = rules.name || ai.name || '';
      rules.city = rules.city || (inText(ai.city) ? ai.city : '');
      rules.education = mergeUnique(rules.education, (ai.education || []).filter(e => inText(e.institution)), 'institution');
      rules.companies = mergeUnique(rules.companies, (ai.companies || []).filter(c => inText(c.company)), 'company');
      rules.skills = mergeUnique(rules.skills, (ai.skills || []).filter(inText).map(s => s.toLowerCase()));
      rules.interests = mergeUnique(rules.interests, (ai.interests || []).filter(inText).map(s => s.toLowerCase()));
      method = `rules + ${llm.OLLAMA_MODEL}`;
    } catch (e) {
      method = 'rules (LLM failed: ' + e.message + ')';
    }
  }
  return { ...rules, extractionMethod: method };
}

module.exports = { extractProfile, ruleBasedExtract };
