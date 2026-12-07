require('./src/env').load();
const express = require('express');
const multer = require('multer');
const path = require('path');
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

const startups = require('./data/startups.json');
const { extractProfile } = require('./src/extract');
const { rankPeople } = require('./src/match');
const { generateDraft } = require('./src/email');
const { findCandidates } = require('./src/emailFinder');
const { sendTestToSelf } = require('./src/mailer');
const store = require('./src/store');
const llm = require('./src/llm');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const knownCompanies = [...new Set([...startups.map(s => s.name), 'Flipkart', 'Microsoft', 'Google', 'Amazon', 'Zoho', 'Infosys', 'TCS', 'Wipro', 'Accenture', 'SuperLiving'])];
const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => res.status(400).json({ error: e.message }));

function allPeople() {
  const db = store.load();
  if (!db.profile) return [];
  return rankPeople(db.profile, startups).map(p => ({ ...p, outreach: db.outreach[p.id] || null }));
}

app.get('/api/health', wrap(async (req, res) => res.json({ ok: true, llm: (await llm.isAvailable()) ? llm.OLLAMA_MODEL : null, startups: startups.length, founders: startups.reduce((a, s) => a + s.founders.length, 0) })));

// 1. Profile: upload CV (PDF/TXT) or paste text
app.post('/api/profile/extract', upload.single('cv'), wrap(async (req, res) => {
  let text = req.body.text || '';
  if (req.file) {
    text = req.file.mimetype === 'application/pdf' || req.file.originalname.toLowerCase().endsWith('.pdf')
      ? (await pdfParse(req.file.buffer)).text
      : req.file.buffer.toString('utf8');
  }
  if (!text || text.trim().length < 30) throw new Error('Could not read enough text. Paste your CV/LinkedIn text instead.');
  const facts = await extractProfile(text, knownCompanies);
  res.json({ ...facts, rawText: text.slice(0, 8000) });
}));

app.get('/api/profile', (req, res) => res.json(store.load().profile));
app.put('/api/profile', wrap(async (req, res) => {
  const db = store.load();
  db.profile = { ...req.body, updatedAt: new Date().toISOString() };
  store.save(db);
  res.json(db.profile);
}));

// 2. Ranked people
app.get('/api/matches', (req, res) => {
  const { city, sector, q } = req.query;
  let people = allPeople();
  if (city) people = people.filter(p => p.company.city === city);
  if (sector) people = people.filter(p => p.company.sector.includes(sector));
  if (req.query.best === '1') { const seen = new Set(); people = people.filter(p => !seen.has(p.company.id) && seen.add(p.company.id)); }
  if (q) people = people.filter(p => (p.name + ' ' + p.company.name).toLowerCase().includes(q.toLowerCase()));
  res.json(people);
});

// 3. Profile view for one person
app.get('/api/people/:id', wrap(async (req, res) => {
  const person = allPeople().find(p => p.id === req.params.id);
  if (!person) throw new Error('Person not found (set up your profile first).');
  const emailInfo = await findCandidates(person.name, person.company.domain);
  const rank = allPeople().findIndex(p => p.id === person.id) + 1;
  res.json({ ...person, rank, emailInfo });
}));

// 4. Draft
app.post('/api/people/:id/draft', wrap(async (req, res) => {
  const db = store.load();
  const person = allPeople().find(p => p.id === req.params.id);
  if (!person) throw new Error('Person not found');
  const draft = await generateDraft(person, db.profile, { useLlm: req.body.useLlm !== false });
  store.updateOutreach(person.id, { draft, status: ['test_sent', 'ready_to_send', 'contacted', 'replied', 'meeting'].includes(db.outreach[person.id]?.status) ? undefined : 'drafted' });
  res.json(draft);
}));

app.put('/api/people/:id/draft', wrap(async (req, res) => {
  const { subject, body } = req.body;
  res.json(store.updateOutreach(req.params.id, { draft: { subject, body, method: 'edited by user' } }));
}));

// 5. Test send — recipient is ALWAYS the user's own email from the saved profile
app.post('/api/people/:id/test-send', wrap(async (req, res) => {
  const db = store.load();
  const person = allPeople().find(p => p.id === req.params.id);
  if (!person) throw new Error('Person not found');
  const { subject, body } = req.body;
  const result = await sendTestToSelf({ selfEmail: db.profile?.email, subject, body, personName: `${person.name} (${person.company.name})` });
  store.updateOutreach(person.id, { draft: { subject, body, method: 'edited by user' }, status: 'test_sent', lastTest: result });
  res.json(result);
}));

// 6. Tracking
app.get('/api/outreach', (req, res) => res.json({ statuses: store.STATUSES, items: allPeople().filter(p => p.outreach) }));
app.patch('/api/outreach/:id', wrap(async (req, res) => {
  const { status, notes } = req.body;
  res.json(store.updateOutreach(req.params.id, { ...(status && { status }), ...(notes !== undefined && { notes }) }));
}));

app.get('/api/meta', (req, res) => res.json({
  cities: [...new Set(startups.map(s => s.city))].sort(),
  sectors: [...new Set(startups.flatMap(s => s.sector))].sort()
}));

const PORT = process.env.PORT || 3000;
if (require.main === module) app.listen(PORT, () => console.log(`ColdBridge running on http://localhost:${PORT}`));
module.exports = app;
