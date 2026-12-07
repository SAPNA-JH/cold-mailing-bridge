// Founder email discovery WITHOUT paid APIs and WITHOUT sending anything.
// 1. Generate candidates from the common corporate patterns.
// 2. Check the domain has MX records (free DNS lookup) so the domain can receive mail.
// 3. Rank candidates by how often each pattern appears at Indian startups (prior, documented in the Methodology Doc).
// We intentionally do NOT do SMTP RCPT probing here: it is unreliable (catch-all domains),
// can get your IP blocklisted, and many providers treat it as abuse. Verification is a separate, paid-or-manual step.

const dns = require('dns').promises;

const PATTERNS = [
  { id: 'first', fmt: (f, l) => f, prior: 0.38 },
  { id: 'first.last', fmt: (f, l) => `${f}.${l}`, prior: 0.24 },
  { id: 'firstlast', fmt: (f, l) => `${f}${l}`, prior: 0.12 },
  { id: 'flast', fmt: (f, l) => `${f[0]}${l}`, prior: 0.1 },
  { id: 'first_l', fmt: (f, l) => `${f}${l[0]}`, prior: 0.06 },
  { id: 'f.last', fmt: (f, l) => `${f[0]}.${l}`, prior: 0.05 }
];

const clean = s => (s || '').toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '');

const mxCache = new Map();
async function mxLookup(domain) {
  if (mxCache.has(domain)) return mxCache.get(domain);
  let result;
  try {
    const recs = await dns.resolveMx(domain);
    const hosts = recs.sort((a, b) => a.priority - b.priority).map(r => r.exchange);
    const provider = hosts.some(h => /google|gmail/i.test(h)) ? 'Google Workspace'
      : hosts.some(h => /outlook|microsoft/i.test(h)) ? 'Microsoft 365'
      : hosts.some(h => /zoho/i.test(h)) ? 'Zoho Mail' : 'Other';
    result = { ok: hosts.length > 0, hosts: hosts.slice(0, 3), provider };
  } catch (e) {
    result = { ok: false, hosts: [], provider: null, error: e.code || e.message };
  }
  mxCache.set(domain, result);
  return result;
}

async function findCandidates(fullName, domain) {
  const parts = fullName.split(/\s+/).map(clean).filter(Boolean);
  const f = parts[0] || '';
  const l = parts.length > 1 ? parts[parts.length - 1] : '';
  const mx = await mxLookup(domain);
  const usable = l ? PATTERNS : PATTERNS.filter(p => p.id === 'first');
  const total = usable.reduce((a, p) => a + p.prior, 0);
  const candidates = usable.map(p => ({
    email: `${p.fmt(f, l)}@${domain}`,
    pattern: p.id,
    confidence: Number(((p.prior / total) * (mx.ok ? 1 : 0.2)).toFixed(2)),
    status: 'unverified'
  }));
  return { domain, mx, candidates };
}

module.exports = { findCandidates, mxLookup, PATTERNS };
