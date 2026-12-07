# ColdBridge

**Warm cold emails to Indian startup founders.** Upload your CV, see which founders you have a real reason to write to, get a short personalised draft, test-send it to yourself, and track every conversation.

Built for the Proofr full-stack internship assignment. Workflow inspired by Mapped (mpped.com), rebuilt for Indian startups with open-source tools only: no paid APIs and no API keys.

## What it does

| Step | What happens | How |
|---|---|---|
| 1. Profile | Upload a PDF/TXT CV or paste text. Extracts name, email, city, education, companies, skills and interests. You can edit everything. | `pdf-parse` plus a rule-based extractor (section detection, dictionaries, regex). An optional local LLM (Ollama) adds anything the rules missed, but only facts that appear in the CV text are kept. |
| 2. People | Ranks 57 founders across 26 Indian startups. Each score shows the reasons behind it, e.g. "You're both IIT Roorkee alumni +30". | Transparent weighted scoring: alumni, ex-employer, stack overlap, sector, role fit, city, region, and TF-IDF text similarity. |
| 3. Profile view | Person and company details, stack, open roles, and likely email addresses checked against the domain's MX records. | Pattern generation plus a free DNS MX lookup. Emails are marked **unverified**. |
| 4. Draft | A short email (under 120 words) that opens with the strongest shared connection. Fully editable. | Deterministic template by default; optional local LLM rewrite restricted to the same facts. |
| 5. Test send | Sends **only to your own email** from the saved profile. The recipient is never read from the request. | Nodemailer: your own SMTP if configured, otherwise Ethereal (free test inbox with a preview link), otherwise a local `.eml` file. |
| 6. Tracking | Shortlisted → Drafted → Test sent → Ready → Contacted → Replied → Meeting / Not a fit, with notes and a timestamped history. | JSON-file store, board view. |

## Run it

Requires Node 18+.

```bash
npm install
npm start          # http://localhost:3000
npm test           # extractor, ranking and draft tests
```

Try it with `samples/sample_cv.pdf`.

### Optional: local open-source LLM

```bash
# install Ollama from https://ollama.com, then:
ollama pull llama3.2:3b
npm start          # the sidebar shows "AI: llama3.2:3b (local)"
```

Without Ollama, everything still works with rules and templates.

### Optional: test-send to your real inbox

Copy `.env.example` to `.env` and add a Gmail App Password. `.env` is git-ignored.

## Project structure

```
server.js              Express API + static frontend
src/extract.js         CV → structured facts (rules + optional LLM, hallucination guard)
src/match.js           Founder ranking with explainable reasons, TF-IDF similarity
src/email.js           Draft generator (template + optional LLM)
src/emailFinder.js     Email pattern candidates + MX check (no SMTP probing)
src/mailer.js          Self-only test send (SMTP → Ethereal → .eml)
src/store.js           JSON persistence + outreach status history
src/llm.js             Ollama client with availability check and timeouts
data/startups.json     Hand-curated dataset of Indian startups and founders
public/                Vanilla HTML/CSS/JS UI (no build step)
test/                  node:test unit tests
```

## API

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/profile/extract` | multipart `cv` file or `text` → facts |
| GET/PUT | `/api/profile` | read / save profile |
| GET | `/api/matches?city=&sector=&q=&best=1` | ranked people |
| GET | `/api/people/:id` | profile view + email candidates |
| POST/PUT | `/api/people/:id/draft` | generate / save draft |
| POST | `/api/people/:id/test-send` | send to self only |
| GET/PATCH | `/api/outreach[/:id]` | tracker |

## Guardrails

- No real founder is ever emailed. Test sends go to the profile owner only.
- No API keys in the repo. All config is optional and lives in a git-ignored `.env`.
- No scraping. The dataset is hand-curated from public company pages and press.
- Email addresses are labelled as unverified guesses.

See the Methodology Doc for data sourcing, email-finding costs, trade-offs and next steps.
