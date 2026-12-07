// Test-send ONLY to the user's own inbox. The recipient is never taken from the request body.
// Transport order:
//  1. Your own SMTP (e.g. Gmail app password) if SMTP_* is set in .env   -> lands in your real inbox
//  2. Ethereal (free fake SMTP by Nodemailer, no signup)               -> returns a preview URL
//  3. Local outbox folder (.eml file)                                   -> works fully offline

const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

let etherealTransport = null;

async function getTransport() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return { kind: 'smtp', t: nodemailer.createTransport({
      host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    }) };
  }
  if (process.env.DISABLE_ETHEREAL !== '1') {
    try {
      if (!etherealTransport) {
        const acct = await nodemailer.createTestAccount();
        etherealTransport = nodemailer.createTransport({ host: acct.smtp.host, port: acct.smtp.port, secure: acct.smtp.secure, auth: { user: acct.user, pass: acct.pass } });
      }
      return { kind: 'ethereal', t: etherealTransport };
    } catch { /* offline: fall through */ }
  }
  return { kind: 'outbox', t: nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' }) };
}

async function sendTestToSelf({ selfEmail, subject, body, personName }) {
  if (!selfEmail || !/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(selfEmail)) throw new Error('Add your own email in your profile first. Test emails only go to you.');
  const { kind, t } = await getTransport();
  const info = await t.sendMail({
    from: process.env.SMTP_USER || selfEmail,
    to: selfEmail,
    subject: `[TEST to self] ${subject}`,
    text: `--- Test send. Intended recipient: ${personName}. Nothing was sent to them. ---\n\n${body}`
  });
  const result = { transport: kind, to: selfEmail, messageId: info.messageId };
  if (kind === 'ethereal') result.previewUrl = nodemailer.getTestMessageUrl(info);
  if (kind === 'outbox') {
    const dir = path.join(__dirname, '..', 'outbox');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}.eml`);
    fs.writeFileSync(file, info.message);
    result.file = path.relative(path.join(__dirname, '..'), file);
  }
  return result;
}

module.exports = { sendTestToSelf };
