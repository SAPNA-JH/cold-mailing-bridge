// Minimal JSON-file persistence. Good enough for a single-user local tool;
// swap for SQLite/Postgres when multi-user (see Methodology Doc).

const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'db.json');
const EMPTY = { profile: null, outreach: {} };

function load() {
  try { return { ...EMPTY, ...JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) }; }
  catch { return structuredClone(EMPTY); }
}

function save(db) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const tmp = DB_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_PATH); // atomic replace
}

const STATUSES = ['shortlisted', 'drafted', 'test_sent', 'ready_to_send', 'contacted', 'replied', 'meeting', 'not_a_fit'];

function updateOutreach(personId, patch) {
  patch = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  const db = load();
  const prev = db.outreach[personId] || { status: 'shortlisted', history: [], notes: '' };
  const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
  if (patch.status && patch.status !== prev.status) {
    if (!STATUSES.includes(patch.status)) throw new Error('Invalid status');
    next.history = [...(prev.history || []), { status: patch.status, at: next.updatedAt }];
  }
  db.outreach[personId] = next;
  save(db);
  return next;
}

module.exports = { load, save, updateOutreach, STATUSES };
