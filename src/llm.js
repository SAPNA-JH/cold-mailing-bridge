// Optional local LLM via Ollama (open-source models, runs on your machine, no API key).
// If Ollama is not running, every caller falls back to the rule-based path.

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2:3b';

let cachedAvailable = null;
let checkedAt = 0;

async function isAvailable() {
  if (process.env.DISABLE_LLM === '1') return false;
  if (cachedAvailable !== null && Date.now() - checkedAt < 30_000) return cachedAvailable;
  try {
    const r = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(1500) });
    cachedAvailable = r.ok;
  } catch {
    cachedAvailable = false;
  }
  checkedAt = Date.now();
  return cachedAvailable;
}

async function generate(prompt, { json = false, timeoutMs = 60_000 } = {}) {
  const r = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      prompt,
      stream: false,
      format: json ? 'json' : undefined,
      options: { temperature: 0.4 }
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!r.ok) throw new Error(`Ollama error ${r.status}`);
  const data = await r.json();
  return data.response;
}

module.exports = { isAvailable, generate, OLLAMA_MODEL };
