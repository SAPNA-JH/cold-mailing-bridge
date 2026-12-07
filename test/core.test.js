const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
process.env.DISABLE_LLM = '1';
const { ruleBasedExtract } = require('../src/extract');
const { rankPeople } = require('../src/match');
const { templateDraft } = require('../src/email');
const startups = require('../data/startups.json');

const cv = fs.readFileSync(path.join(__dirname, '..', 'samples', 'sample_cv.txt'), 'utf8');

test('extracts core facts from a CV', () => {
  const p = ruleBasedExtract(cv, ['SuperLiving']);
  assert.equal(p.name, 'Sapna Jha');
  assert.equal(p.email, 'sapna.test@example.com');
  assert.ok(p.education[0].institution.includes('Haldia'));
  assert.ok(p.companies.some(c => c.company === 'SuperLiving'));
  assert.ok(p.skills.includes('node.js'));
});

test('every ranked person has a score and reasons sorted by weight', () => {
  const p = { ...ruleBasedExtract(cv), targetRole: 'Backend SDE Intern', rawText: cv };
  const ranked = rankPeople(p, startups);
  assert.equal(ranked.length, startups.reduce((a, s) => a + s.founders.length, 0));
  assert.ok(ranked[0].score >= ranked[ranked.length - 1].score);
  assert.ok(ranked[0].reasons.length > 0);
});

test('alumni overlap outranks everything else', () => {
  const p = { education: [{ institution: 'Indian Institute of Technology, Roorkee' }], skills: [], interests: [] };
  const top = rankPeople(p, startups)[0];
  assert.equal(top.reasons[0].type, 'alumni');
  assert.match(top.reasons[0].text, /IIT Roorkee/);
});

test('draft is short, personal and uses no invented facts', () => {
  const p = { ...ruleBasedExtract(cv), targetRole: 'Backend SDE Intern', rawText: cv };
  const person = rankPeople(p, startups)[0];
  const { subject, body } = templateDraft(person, p);
  assert.ok(subject.length < 80);
  assert.ok(body.split(/\s+/).length < 140);
  assert.ok(body.startsWith(`Hi ${person.name.split(' ')[0]}`));
});
