// Drafts a short, personalised cold email from the match reasons.
// Default: deterministic template (instant, free, never hallucinates).
// Optional: local LLM rewrite via Ollama, constrained to the same facts.

const llm = require('./llm');

function firstName(n = '') { return n.split(/\s+/)[0] || 'there'; }

const { pretty, joinAnd } = require('./pretty');
const poss = n => n.endsWith('s') ? `${n}'` : `${n}'s`;
const aOrAn = w => /^[aeiou]|^(sde|sql|mba)/i.test(w || '') ? 'an' : 'a';

// Each reason type → one sentence in the SENDER's voice.
function sentenceFor(reason, person, profile) {
  const co = person.company.name;
  const m = reason?.meta || {};
  switch (reason?.type) {
    case 'alumni': return `As a fellow ${m.institution} grad, I've followed what you've built at ${co} closely.`;
    case 'company': return `We both spent time at ${m.company}, so I've followed ${poss(co)} journey with extra interest.`;
    case 'region': return `I studied in ${m.region} too, and it's been inspiring to watch ${co} grow.`;
    case 'skills': return `${poss(co)} stack overlaps with what I use every day (${joinAnd(m.skills.slice(0, 3).map(pretty))}).`;
    case 'sector': return `I care a lot about ${joinAnd(m.sectors.slice(0, 2).map(pretty))}, and ${co} is one of the teams I admire most there.`;
    case 'role': return `I saw ${co} is hiring for ${m.role}, which is exactly the work I want to do.`;
    default: return `I've been following ${co}, which ${person.company.about.charAt(0).toLowerCase() + person.company.about.slice(1)}`;
  }
}

function proofLine(profile) {
  const exp = (profile.companies || [])[0];
  const edu = (profile.education || [])[0];
  const skills = joinAnd((profile.skills || []).filter(s => !['html', 'css', 'git'].includes(s)).slice(0, 3).map(pretty));
  if (exp) return `Most recently I ${exp.role ? `was ${aOrAn(exp.role)} ${exp.role}` : 'worked'} at ${exp.company}${skills ? `, building with ${skills}` : ''}.`;
  if (edu) return `I'm a ${edu.degree || 'graduate'}${edu.field ? ` in ${edu.field}` : ''} from ${edu.institution}${skills ? ` and I build with ${skills}` : ''}.`;
  return skills ? `I build with ${skills}.` : '';
}

function templateDraft(person, profile) {
  const [top, ...rest] = person.reasons;
  const role = profile.targetRole || person.company.hiring[0] || 'an engineering role';
  // second sentence: prefer a concrete fit signal different from the opener
  const second = rest.find(r => ['role', 'skills'].includes(r.type)) || rest.find(r => r.type === 'sector');
  const subject = top?.type === 'alumni' ? `Fellow ${top.meta.institution} grad, keen on ${person.company.name}`
    : top?.type === 'company' ? `Ex-${top.meta.company}, keen on ${person.company.name}`
    : `${role} at ${person.company.name}?`;
  const body = [
    `Hi ${firstName(person.name)},`,
    '',
    [sentenceFor(top, person, profile), second ? sentenceFor(second, person, profile) : ''].filter(Boolean).join(' '),
    '',
    proofLine(profile),
    '',
    `Would you be open to a 15-minute chat about a ${role} role at ${person.company.name}? Happy to share my work beforehand.`,
    '',
    'Thanks,',
    profile.name || '',
    [profile.linkedin, profile.github].filter(Boolean).join(' | ')
  ].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { subject, body };
}

async function generateDraft(person, profile, { useLlm = true } = {}) {
  const base = templateDraft(person, profile);
  if (!useLlm || !(await llm.isAvailable())) return { ...base, method: 'template' };
  const facts = {
    recipient: `${person.name}, ${person.role} at ${person.company.name}`,
    company: person.company.about,
    why_relevant: person.reasons.map(r => r.text),
    sender: { name: profile.name, education: profile.education, experience: profile.companies, skills: (profile.skills || []).slice(0, 6), target_role: profile.targetRole }
  };
  const prompt = `Write a cold email from the sender to the recipient. Rules:
- Under 110 words in the body, plain text, no emojis, no flattery clichés.
- Open with the single strongest shared connection from why_relevant.
- One line of proof about the sender. One clear ask: a 15-minute chat.
- Use ONLY these facts. Do not invent numbers, projects or mutual friends.
Reply ONLY with JSON {"subject":"","body":""}.

FACTS: ${JSON.stringify(facts)}`;
  try {
    const out = JSON.parse(await llm.generate(prompt, { json: true }));
    if (out.subject && out.body) return { subject: out.subject, body: out.body, method: llm.OLLAMA_MODEL };
  } catch { /* fall through */ }
  return { ...base, method: 'template (LLM fallback)' };
}

module.exports = { generateDraft, templateDraft };
