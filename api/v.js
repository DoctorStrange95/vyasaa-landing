// Visit events from the website (/v.js) and from doctor pages served here arrive at
// /api/v. Vercel adds the visitor's approximate city (from the connection, never GPS);
// we pass the events to the Vyasa server for CRM → Visitors. The visitor's page never
// waits on this: it is sent with navigator.sendBeacon.
'use strict';

const API = 'https://vyasa-os-backend.onrender.com';

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
  let body = typeof req.body === 'string' ? req.body : '';
  if (!body && req.body && typeof req.body === 'object') body = JSON.stringify(req.body);
  if (!body) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    body = Buffer.concat(chunks).toString('utf8');
  }
  if (body && body.length <= 64000) {
    const h = (name) => String(req.headers[name] || '').slice(0, 120);
    try {
      await fetch(`${API}/api/events/batch`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': h('user-agent'),
          'x-vy-city': h('x-vercel-ip-city'), // already URL-encoded by Vercel
          'x-vy-region': h('x-vercel-ip-country-region'),
          'x-vy-country': h('x-vercel-ip-country'),
          'x-vy-edge': 'web',
        },
        body,
        // The server sleeps when idle and can take about a minute to wake: wait for it
        // (the visitor doesn't — their browser sent this in the background).
        signal: AbortSignal.timeout(55000),
      });
    } catch { /* never matters to the visitor */ }
  }
  res.statusCode = 204;
  res.end();
};
