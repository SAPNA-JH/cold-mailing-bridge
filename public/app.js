// ColdBridge frontend — plain JavaScript, no build step.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS_LABEL = { shortlisted: 'Shortlisted', drafted: 'Drafted', test_sent: 'Test sent', ready_to_send: 'Ready to send', contacted: 'Contacted', replied: 'Replied', meeting: 'Meeting booked', not_a_fit: 'Not a fit' };

async function api(url, opts = {}) {
  const r = await fetch(url, { headers: opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function toast(html, ms = 4000) { const t = $('#toast'); t.innerHTML = html; t.classList.remove('hidden'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), ms); }

// ---------- navigation ----------
function show(view) {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${view}`));
  if (view === 'matches') loadMatches();
  if (view === 'pipeline') loadBoard();
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.view));

// ---------- profile ----------
const drop = $('#drop'), fileInput = $('#cvFile');
['dragover', 'dragenter'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(e => drop.addEventListener(e, () => drop.classList.remove('over')));
drop.addEventListener('drop', ev => { ev.preventDefault(); fileInput.files = ev.dataTransfer.files; $('#fileName').textContent = fileInput.files[0]?.name || ''; });
fileInput.onchange = () => $('#fileName').textContent = fileInput.files[0]?.name || '';

let rawText = '';
$('#extractBtn').onclick = async () => {
  const btn = $('#extractBtn'); btn.disabled = true; btn.textContent = 'Reading…';
  try {
    const fd = new FormData();
    if (fileInput.files[0]) fd.append('cv', fileInput.files[0]); else fd.append('text', $('#cvText').value);
    const facts = await api('/api/profile/extract', { method: 'POST', body: fd });
    rawText = facts.rawText;
    fillForm(facts);
    $('#extractMethod').textContent = 'extracted with ' + facts.extractionMethod;
  } catch (e) { toast(esc(e.message)); }
  btn.disabled = false; btn.textContent = 'Extract facts';
};

function fillForm(p) {
  const f = $('#profileForm');
  f.classList.remove('hidden');
  ['name', 'email', 'city', 'targetRole', 'linkedin', 'github'].forEach(k => f[k].value = p[k] || f[k].value || '');
  f.education.value = (p.education || []).map(e => [e.institution, e.degree, e.field, e.years].join(' | ')).join('\n');
  f.companies.value = (p.companies || []).map(c => [c.company, c.role].join(' | ')).join('\n');
  f.skills.value = (p.skills || []).join(', ');
  f.interests.value = (p.interests || []).join(', ');
  f.preferredCities.value = (p.preferredCities || []).join(', ');
  f.preferredSectors.value = (p.preferredSectors || []).join(', ');
}

const list = v => v.split(',').map(s => s.trim()).filter(Boolean);
$('#profileForm').onsubmit = async ev => {
  ev.preventDefault();
  const f = ev.target;
  const profile = {
    name: f.name.value.trim(), email: f.email.value.trim(), city: f.city.value.trim(), targetRole: f.targetRole.value.trim(),
    linkedin: f.linkedin.value.trim(), github: f.github.value.trim(),
    education: f.education.value.split('\n').filter(l => l.trim()).map(l => { const [institution, degree, field, years] = l.split('|').map(s => (s || '').trim()); return { institution, degree, field, years }; }),
    companies: f.companies.value.split('\n').filter(l => l.trim()).map(l => { const [company, role] = l.split('|').map(s => (s || '').trim()); return { company, role }; }),
    skills: list(f.skills.value.toLowerCase()), interests: list(f.interests.value.toLowerCase()),
    preferredCities: list(f.preferredCities.value), preferredSectors: list(f.preferredSectors.value.toLowerCase()),
    rawText
  };
  await api('/api/profile', { method: 'PUT', body: JSON.stringify(profile) });
  toast('Profile saved. Ranking founders…');
  show('matches');
};

// ---------- matches ----------
async function loadMatches() {
  const params = new URLSearchParams({ q: $('#q').value, city: $('#fCity').value, sector: $('#fSector').value, best: $('#fBest').checked ? '1' : '' });
  const people = await api('/api/matches?' + params);
  const el = $('#matchList');
  if (!people.length) { el.innerHTML = `<div class="empty">No matches yet. Save your profile first, or loosen the filters.</div>`; return; }
  el.innerHTML = people.map((p, i) => `
    <div class="person" data-id="${p.id}">
      <div class="rank">${i + 1}</div>
      <div>
        <h3>${esc(p.name)} ${p.outreach ? `<span class="pill good">${STATUS_LABEL[p.outreach.status]}</span>` : ''}</h3>
        <div class="sub">${esc(p.role)} · <b>${esc(p.company.name)}</b> · ${esc(p.company.city)}</div>
        <div class="reasons">${p.reasons.slice(0, 3).map(r => `<span class="reason">${esc(r.text)}</span>`).join('') || '<span class="reason muted">Weak match: no shared signals</span>'}</div>
      </div>
      <div class="score"><b>${p.score}</b><span class="muted">/100</span><div class="bar"><i style="width:${p.score}%"></i></div></div>
    </div>`).join('');
  el.querySelectorAll('.person').forEach(n => n.onclick = () => openPerson(n.dataset.id));
}
['#q', '#fCity', '#fSector', '#fBest'].forEach(s => $(s).addEventListener('input', () => loadMatches()));

// ---------- person drawer ----------
function closeDrawer() { $('#drawer').classList.add('hidden'); $('#drawerBg').classList.add('hidden'); }
$('#drawerBg').onclick = closeDrawer;

async function openPerson(id) {
  const d = $('#drawer');
  d.innerHTML = '<p class="muted">Loading…</p>'; d.classList.remove('hidden'); $('#drawerBg').classList.remove('hidden');
  const p = await api('/api/people/' + encodeURIComponent(id));
  const o = p.outreach || {};
  const mx = p.emailInfo.mx;
  d.innerHTML = `
    <button class="close" onclick="closeDrawer()">×</button>
    <span class="pill">#${p.rank} · score ${p.score}/100</span>
    <h2 style="margin-top:8px">${esc(p.name)}</h2>
    <p class="muted" style="margin-top:2px">${esc(p.role)} at <b>${esc(p.company.name)}</b> · ${esc(p.company.city)}</p>
    <div class="chips">${p.background.map(b => `<span class="chip">${esc(b)}</span>`).join('')}</div>

    <div class="card" style="margin-top:16px">
      <h3 style="margin-top:0">Why ${esc(p.name.split(' ')[0])}?</h3>
      <ul class="why">${p.reasons.map(r => `<li>${esc(r.text)} <b>+${r.weight}</b></li>`).join('') || '<li class="muted">No strong shared signal. Consider skipping.</li>'}
      <li class="muted">Text similarity between your CV and ${esc(p.company.name)}: ${(p.textSimilarity * 100).toFixed(0)}%</li></ul>
    </div>

    <div class="card">
      <h3 style="margin-top:0">${esc(p.company.name)} <span class="pill muted">${esc(p.company.stage)}</span></h3>
      <p>${esc(p.company.about)}</p>
      <p class="muted" style="margin-bottom:4px">Stack</p><div class="chips">${p.company.stack.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
      <p class="muted" style="margin-bottom:4px">Hiring for</p><div class="chips">${p.company.hiring.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
      <p class="muted" style="margin-bottom:0">Website: ${esc(p.company.domain)}</p>
    </div>

    <div class="card">
      <h3 style="margin-top:0">Likely email <span class="pill muted">unverified</span></h3>
      <p class="muted" style="font-size:13px">Domain ${esc(p.emailInfo.domain)}: ${mx.ok ? `accepts mail (${esc(mx.provider)})` : `MX check failed (${esc(mx.error || 'no records')})`}. These are pattern guesses. Verify before any real send.</p>
      <table><tr><th>Candidate</th><th>Pattern</th><th>Confidence</th></tr>
      ${p.emailInfo.candidates.map(c => `<tr><td>${esc(c.email)}</td><td>${esc(c.pattern)}</td><td>${Math.round(c.confidence * 100)}%</td></tr>`).join('')}</table>
    </div>

    <div class="card">
      <div class="card-head"><h3 style="margin:0">Email</h3><span id="draftMethod" class="pill muted">${o.draft ? esc(o.draft.method) : ''}</span></div>
      <label>Subject<input id="subj" value="${esc(o.draft?.subject || '')}" /></label>
      <label>Body <span class="wc" id="wc"></span><textarea id="body" rows="11">${esc(o.draft?.body || '')}</textarea></label>
      <div class="row" style="flex-wrap:wrap">
        <button class="ghost" id="genBtn">${o.draft ? 'Regenerate' : 'Write draft'}</button>
        <button class="ghost" id="saveBtn">Save edits</button>
        <button class="primary" id="sendBtn">Send test to me</button>
      </div>
      <p class="muted" style="font-size:12px;margin-bottom:0">Test sends go only to your profile email. Nothing is sent to ${esc(p.name)}.</p>
      <div id="sendResult"></div>
    </div>

    <div class="card">
      <h3 style="margin-top:0">Tracking</h3>
      <label>Status<select id="status">${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Notes<textarea id="notes" rows="2">${esc(o.notes || '')}</textarea></label>
      ${(o.history || []).length ? `<p class="muted" style="font-size:12px">${o.history.map(h => `${STATUS_LABEL[h.status]} · ${new Date(h.at).toLocaleString()}`).join('<br>')}</p>` : ''}
    </div>`;

  const wc = () => $('#wc').textContent = `${$('#body').value.split(/\s+/).filter(Boolean).length} words`;
  $('#body').oninput = wc; wc();
  $('#genBtn').onclick = async () => {
    $('#genBtn').disabled = true; $('#genBtn').textContent = 'Writing…';
    try { const dr = await api(`/api/people/${id}/draft`, { method: 'POST', body: '{}' }); $('#subj').value = dr.subject; $('#body').value = dr.body; $('#draftMethod').textContent = dr.method; wc(); }
    catch (e) { toast(esc(e.message)); }
    $('#genBtn').disabled = false; $('#genBtn').textContent = 'Regenerate';
  };
  $('#saveBtn').onclick = async () => { await api(`/api/people/${id}/draft`, { method: 'PUT', body: JSON.stringify({ subject: $('#subj').value, body: $('#body').value }) }); toast('Draft saved'); };
  $('#sendBtn').onclick = async () => {
    $('#sendBtn').disabled = true; $('#sendBtn').textContent = 'Sending…';
    try {
      const r = await api(`/api/people/${id}/test-send`, { method: 'POST', body: JSON.stringify({ subject: $('#subj').value, body: $('#body').value }) });
      const where = r.previewUrl ? `<a href="${esc(r.previewUrl)}" target="_blank">open preview</a>` : r.file ? `saved to ${esc(r.file)}` : `sent to ${esc(r.to)}`;
      $('#sendResult').innerHTML = `<p class="pill good" style="margin-top:10px">Test sent via ${esc(r.transport)}: ${where}</p>`;
      $('#status').value = 'test_sent';
    } catch (e) { toast(esc(e.message)); }
    $('#sendBtn').disabled = false; $('#sendBtn').textContent = 'Send test to me';
  };
  $('#status').onchange = async () => { await api(`/api/outreach/${id}`, { method: 'PATCH', body: JSON.stringify({ status: $('#status').value }) }); toast('Status updated'); loadMatches(); };
  $('#notes').onchange = async () => { await api(`/api/outreach/${id}`, { method: 'PATCH', body: JSON.stringify({ notes: $('#notes').value }) }); toast('Notes saved'); };
}

// ---------- pipeline ----------
async function loadBoard() {
  const { statuses, items } = await api('/api/outreach');
  const cols = [['shortlisted', 'drafted'], ['test_sent', 'ready_to_send'], ['contacted', 'replied'], ['meeting', 'not_a_fit']];
  const titles = ['To write', 'Tested', 'In flight', 'Outcome'];
  $('#board').innerHTML = items.length ? cols.map((group, i) => `
    <div class="col"><h4>${titles[i]}</h4>
      ${items.filter(p => group.includes(p.outreach.status)).map(p => `
        <div class="mini"><b data-open="${p.id}">${esc(p.name)}</b><span class="muted">${esc(p.company.name)}</span>
          <select data-id="${p.id}">${statuses.map(s => `<option value="${s}" ${p.outreach.status === s ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}</select>
        </div>`).join('')}
    </div>`).join('') : '<div class="empty" style="grid-column:1/-1">Nothing tracked yet. Open someone from "People to reach" and write a draft.</div>';
  $('#board').querySelectorAll('select').forEach(s => s.onchange = async () => { await api(`/api/outreach/${s.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: s.value }) }); loadBoard(); });
  $('#board').querySelectorAll('[data-open]').forEach(b => b.onclick = () => openPerson(b.dataset.open));
}

// ---------- boot ----------
(async () => {
  const [health, meta, profile] = await Promise.all([api('/api/health'), api('/api/meta'), api('/api/profile')]);
  $('#llmStatus').textContent = health.llm ? `AI: ${health.llm} (local)` : 'AI: rules + templates';
  $('#llmStatus').className = 'pill ' + (health.llm ? 'good' : 'muted');
  meta.cities.forEach(c => $('#fCity').insertAdjacentHTML('beforeend', `<option>${esc(c)}</option>`));
  meta.sectors.forEach(c => $('#fSector').insertAdjacentHTML('beforeend', `<option>${esc(c)}</option>`));
  if (profile) { rawText = profile.rawText || ''; fillForm(profile); $('#extractMethod').textContent = 'saved profile'; }
})();
