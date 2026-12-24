// Contact form handler: sends the quote request to the company inbox through Resend.
// Needs RESEND_API_KEY, CONTACT_TO and CONTACT_FROM in the Vercel project settings.

const SERVICES = ['Import and export', 'Construction', 'Medical equipment', 'Stainless steel', 'Something else'];

const clean = (v, max) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isEmail = s => /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(s);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Use POST' });
  }

  const body = typeof req.body === 'string' ? safeJson(req.body) : (req.body || {});

  // Spam trap: real visitors never see or fill this field.
  if (clean(body.website, 200)) return res.status(200).json({ ok: true });

  const name = clean(body.name, 120);
  const email = clean(body.email, 200);
  const phone = clean(body.phone, 60);
  const message = clean(body.message, 5000);
  const service = SERVICES.includes(body.service) ? body.service : 'Something else';

  if (!name || !message) return res.status(400).json({ ok: false, error: 'Please fill in your name and what you need.' });
  if (!email && !phone) return res.status(400).json({ ok: false, error: 'Please give an email address or a phone number.' });
  if (email && !isEmail(email)) return res.status(400).json({ ok: false, error: 'Please check the email address.' });

  const { RESEND_API_KEY, CONTACT_TO, CONTACT_FROM } = process.env;
  if (!RESEND_API_KEY || !CONTACT_TO || !CONTACT_FROM) {
    console.error('Contact form is missing its settings');
    return res.status(500).json({ ok: false, error: 'not_configured' });
  }

  const lines = [
    `Name: ${name}`,
    `Email: ${email || 'not given'}`,
    `Phone: ${phone || 'not given'}`,
    `Service: ${service}`,
    '',
    message,
  ];
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d1d1f">
<h2 style="margin:0 0 12px">New quote request from abumalak.com</h2>
<table style="border-collapse:collapse">
<tr><td style="padding:2px 12px 2px 0;color:#666">Name</td><td>${esc(name)}</td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#666">Email</td><td>${email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : 'not given'}</td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#666">Phone</td><td>${phone ? `<a href="tel:${esc(phone.replace(/[^\d+]/g, ''))}">${esc(phone)}</a>` : 'not given'}</td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#666">Service</td><td>${esc(service)}</td></tr>
</table>
<p style="white-space:pre-wrap;margin-top:16px;padding:12px 14px;background:#f4f4f6;border-radius:8px">${esc(message)}</p>
<p style="color:#888;font-size:12px">Sent from the contact form on abumalak.com.${email ? ' Press Reply to answer the customer.' : ''}</p>
</div>`;

  const payload = {
    from: CONTACT_FROM,
    to: CONTACT_TO.split(',').map(s => s.trim()).filter(Boolean),
    subject: `Quote request: ${service}, from ${name}`,
    text: lines.join('\n'),
    html,
  };
  if (email) payload.reply_to = email;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!r.ok) {
      console.error('Resend error', r.status, await r.text());
      return res.status(502).json({ ok: false, error: 'send_failed' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Resend request failed', err);
    return res.status(502).json({ ok: false, error: 'send_failed' });
  }
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
