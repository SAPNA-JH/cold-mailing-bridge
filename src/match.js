// Ranks founders (people) for a given user profile.
// Transparent weighted scoring: every point comes with a human-readable reason,
// so the user (and the email generator) can see *why* someone was ranked.

const { pretty, joinAnd } = require('./pretty');

const INSTITUTE_ALIASES = [
  [/indian institute of technology,?\s*(\w+)/i, m => `iit ${m[1]}`],
  [/national institute of technology,?\s*(\w+)/i, m => `nit ${m[1]}`],
  [/birla institute of technology and science|bits,?\s*pilani/i, () => 'bits pilani'],
  [/international institute of information technology,?\s*(\w+)/i, m => `iiit ${m[1]}`],
  [/indian institute of management,?\s*(\w+)/i, m => `iim ${m[1]}`]
];

// Rough region map so we can say "both from West Bengal" etc. Small and honest, easy to extend.
const REGION = {
  'iit kharagpur': 'West Bengal', 'haldia': 'West Bengal', 'kolkata': 'West Bengal', 'iim calcutta': 'West Bengal',
  'jadavpur': 'West Bengal', 'iit bombay': 'Maharashtra', 'mumbai': 'Maharashtra', 'pune': 'Maharashtra',
  'iit delhi': 'Delhi NCR', 'delhi': 'Delhi NCR', 'new delhi': 'Delhi NCR', 'gurugram': 'Delhi NCR', 'noida': 'Delhi NCR',
  'iit madras': 'Tamil Nadu', 'chennai': 'Tamil Nadu', 'iit roorkee': 'Uttarakhand', 'bits pilani': 'Rajasthan',
  'iiit hyderabad': 'Telangana', 'hyderabad': 'Telangana', 'bengaluru': 'Karnataka', 'bangalore': 'Karnataka'
};

function normInstitute(s = '') {
  let x = s.toLowerCase().replace(/[(),.]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [re, fn] of INSTITUTE_ALIASES) { const m = x.match(re); if (m) return fn(m); }
  return x;
}

function regionOf(s = '') {
  const x = normInstitute(s);
  const key = Object.keys(REGION).find(k => x.includes(k));
  return key ? REGION[key] : null;
}

// --- tiny TF-IDF for a "semantic-ish" text similarity, no external model needed ---
const STOP = new Set('a an the and or of for to in on with at by from as is are was were be this that it its we our you your i my me'.split(' '));
const tokenize = s => (s || '').toLowerCase().replace(/[^a-z0-9.+# ]/g, ' ').split(/\s+/).filter(t => t.length > 1 && !STOP.has(t));

function buildIdf(docs) {
  const df = new Map();
  docs.forEach(d => new Set(tokenize(d)).forEach(t => df.set(t, (df.get(t) || 0) + 1)));
  const idf = new Map();
  df.forEach((v, k) => idf.set(k, Math.log((docs.length + 1) / (v + 1)) + 1));
  return idf;
}
function vec(text, idf) {
  const tf = new Map();
  tokenize(text).forEach(t => tf.set(t, (tf.get(t) || 0) + 1));
  const v = new Map();
  tf.forEach((c, t) => v.set(t, c * (idf.get(t) || 1)));
  return v;
}
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  a.forEach((x, k) => { na += x * x; if (b.has(k)) dot += x * b.get(k); });
  b.forEach(y => { nb += y * y; });
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const SKILL_EQUIV = { 'node.js': ['javascript'], 'react': ['javascript'], 'express': ['node.js'], 'typescript': ['javascript'], 'electrical engineering': ['power electronics', 'battery systems', 'embedded'] };

function rankPeople(profile, startups) {
  const userSkills = new Set((profile.skills || []).map(s => s.toLowerCase()));
  (profile.skills || []).forEach(s => (SKILL_EQUIV[s] || []).forEach(e => userSkills.add(e)));
  const userInterests = new Set([...(profile.interests || []), ...(profile.preferredSectors || [])].map(s => s.toLowerCase()));
  const userInsts = (profile.education || []).map(e => normInstitute(e.institution));
  const userFields = (profile.education || []).map(e => (e.field || '').toLowerCase()).join(' ');
  const userCompanies = (profile.companies || []).map(c => c.company.toLowerCase());
  const userRegions = new Set([...userInsts.map(regionOf), regionOf(profile.city || '')].filter(Boolean));
  const prefCities = new Set([...(profile.preferredCities || []), profile.city].filter(Boolean).map(c => c.toLowerCase()));
  const target = (profile.targetRole || '').toLowerCase();

  const companyDocs = startups.map(s => [s.about, s.sector.join(' '), s.stack.join(' '), s.hiring.join(' ')].join(' '));
  const userDoc = [profile.rawText || '', (profile.skills || []).join(' '), (profile.interests || []).join(' '), profile.targetRole || ''].join(' ');
  const idf = buildIdf([...companyDocs, userDoc]);
  const userVec = vec(userDoc, idf);

  const people = [];
  startups.forEach((s, i) => {
    const textSim = cosine(userVec, vec(companyDocs[i], idf));
    s.founders.forEach((f, fi) => {
      const reasons = [];
      let score = 0;

      // 1. Shared alma mater (strongest warm hook)
      const bg = (f.background || []).map(normInstitute);
      const sharedInst = bg.find(b => userInsts.some(u => u && (u.includes(b) || b.includes(u))));
      if (sharedInst) { score += 30; const inst = f.background.find(b => normInstitute(b) === sharedInst); reasons.push({ type: 'alumni', weight: 30, text: `You're both ${inst} alumni`, meta: { institution: inst } }); }

      // 2. Shared region (e.g. both studied / live in West Bengal)
      if (!sharedInst) {
        const fRegions = (f.background || []).map(regionOf).filter(Boolean);
        const shared = fRegions.find(r => userRegions.has(r));
        if (shared) { const via = f.background.find(b => regionOf(b) === shared); score += 6; reasons.push({ type: 'region', weight: 6, text: `${shared} link: they studied at ${via}, you studied/live in ${shared} too`, meta: { region: shared, via } }); }
      }

      // 3. Shared previous employer
      const exCo = (f.background || []).filter(b => b.startsWith('ex-')).map(b => b.slice(3).toLowerCase());
      const sharedCo = exCo.find(c => userCompanies.some(u => u.includes(c) || c.includes(u)));
      if (sharedCo) { score += 25; const coName = sharedCo.replace(/\b\w/g, m => m.toUpperCase()); reasons.push({ type: 'company', weight: 25, text: `You both worked at ${coName}`, meta: { company: coName } }); }

      // 4. Stack overlap
      const shared = s.stack.filter(t => userSkills.has(t) || (t === 'electrical engineering' && /electrical/.test(userFields)));
      if (shared.length) {
        const w = Math.min(25, 8 * shared.length);
        score += w;
        reasons.push({ type: 'skills', weight: w, text: `${s.name} builds with ${joinAnd(shared.slice(0, 3).map(pretty))}, which you already know`, meta: { skills: shared } });
      }

      // 5. Sector interest
      const sectorHit = s.sector.filter(x => userInterests.has(x));
      if (sectorHit.length) { const w = Math.min(15, 8 * sectorHit.length); score += w; reasons.push({ type: 'sector', weight: w, text: `You're interested in ${joinAnd(sectorHit.slice(0, 2).map(pretty))}`, meta: { sectors: sectorHit } }); }

      // 6. Role fit
      const roleHit = s.hiring.find(h => target && tokenize(target).some(t => t.length > 3 && h.toLowerCase().includes(t)));
      if (roleHit) { score += 10; reasons.push({ type: 'role', weight: 10, text: `They hire for "${roleHit}", close to the role you want`, meta: { role: roleHit } }); }

      // 7. City
      if (prefCities.has(s.city.toLowerCase()) || (s.city === 'Bengaluru' && prefCities.has('bangalore'))) {
        score += 8; reasons.push({ type: 'city', weight: 8, text: `Based in ${s.city}, where you want to work` });
      }

      // 8. Text similarity (TF-IDF cosine between your CV and the company description)
      const ts = Math.round(textSim * 30);
      if (ts > 0) score += Math.min(10, ts);

      // 9. Right person in the company for the ask: CTO for engineering, CEO/COO otherwise
      const eng = /(engineer|developer|sde|backend|frontend|full.?stack|intern)/.test(target);
      if (eng && /cto/i.test(f.role)) { score += 4; reasons.push({ type: 'person', weight: 4, text: `${f.name} leads engineering (${f.role})` }); }
      if (!eng && /(ceo|coo)/i.test(f.role)) score += 3;

      people.push({
        id: `${s.id}--${fi}`,
        name: f.name,
        role: f.role,
        background: f.background,
        company: { id: s.id, name: s.name, domain: s.domain, city: s.city, sector: s.sector, stage: s.stage, about: s.about, stack: s.stack, hiring: s.hiring },
        score: Math.min(100, Math.round(score)),
        textSimilarity: Number(textSim.toFixed(3)),
        reasons: reasons.sort((a, b) => b.weight - a.weight)
      });
    });
  });
  return people.sort((a, b) => b.score - a.score || b.textSimilarity - a.textSimilarity);
}

module.exports = { rankPeople, normInstitute };
