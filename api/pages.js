// Vercel function for the pages built from Vyasa's live directory (see _render.js).
// vercel.json sends /find, /why-vyasa, /consult-online, /doctors-in/…,
// /specialists/…, /pharmacies-in/…, /labs-in/… and /sitemap-places.xml here.
'use strict';
const { render } = require('./_render');

module.exports = async (req, res) => {
  const url = new URL(req.url, 'https://www.vyasaa.com');
  const p = url.searchParams.get('path') || url.pathname;
  try {
    const out = await render(p);
    if (out.location) { res.statusCode = out.status; res.setHeader('Location', out.location); res.end(); return; }
    res.statusCode = out.status;
    res.setHeader('Content-Type', out.type);
    // Kept at the edge for 10 minutes, and served from there for a day while refreshing.
    res.setHeader('Cache-Control', out.status === 200 ? 'public, s-maxage=600, stale-while-revalidate=86400' : 'public, s-maxage=300');
    res.end(out.body);
  } catch (e) {
    console.error('[pages]', p, e);
    res.statusCode = 503;
    res.setHeader('Retry-After', '120');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('This page is waking up. Please try again in a minute.');
  }
};
