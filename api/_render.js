// ─── Pages built from Vyasa's live directory ────────────────────────────────
// "Doctors in Burdwan", "General Physicians", "Pharmacies in Kolkata",
// "Consult a doctor online", "Find care" and "Why Vyasa". Each page is plain
// HTML with the real doctors, pharmacies and labs on Vyasa in it, so people and
// search engines read it straight away. The data comes from the server's
// /public/directory (cities and specialties already grouped there).
// Used by api/pages.js on Vercel and by local-preview-server.mjs.
'use strict';
const fs = require('fs');
const path = require('path');

const SITE = 'https://www.vyasaa.com';
const APP = 'https://app.vyasaa.com';
const API = 'https://vyasa-os-backend.onrender.com';

// ── Data ────────────────────────────────────────────────────────────────────
let memo = null; // { at, data } — kept while this server instance is warm
async function getDirectory() {
  if (process.env.VYASA_DIRECTORY_FILE) return JSON.parse(fs.readFileSync(process.env.VYASA_DIRECTORY_FILE, 'utf8'));
  if (memo && Date.now() - memo.at < 5 * 60e3) return memo.data;
  // The server sleeps when idle and can take ~40 s to wake; wait for it.
  const r = await fetch(`${API}/public/directory`, { signal: AbortSignal.timeout(50e3) });
  if (!r.ok) throw new Error(`directory ${r.status}`);
  const data = await r.json();
  memo = { at: Date.now(), data };
  return data;
}

function index(dir) {
  const cities = new Map(), cats = new Map();
  const city = (c) => {
    if (!cities.has(c.slug)) cities.set(c.slug, { ...c, states: new Set(), doctors: [], pharmacies: [], labs: [] });
    return cities.get(c.slug);
  };
  for (const d of dir.doctors) {
    d.name = drName(d.name);
    if (d.city) { const c = city(d.city); c.doctors.push(d); if (d.state) c.states.add(d.state); }
    if (d.category) {
      if (!cats.has(d.category.slug)) cats.set(d.category.slug, { ...d.category, doctors: [] });
      cats.get(d.category.slug).doctors.push(d);
    }
  }
  for (const p of dir.partners) {
    if (!p.city) continue;
    const c = city(p.city);
    (p.kind === 'lab' ? c.labs : c.pharmacies).push(p);
    if (p.state) c.states.add(p.state);
  }
  const online = dir.doctors.filter(d => d.phone || d.video);
  const byCount = (a, b) => b.doctors.length - a.doctors.length || a.name.localeCompare(b.name);
  return {
    dir, cities, cats, online,
    cityList: [...cities.values()].sort((a, b) => (b.doctors.length + b.pharmacies.length + b.labs.length) - (a.doctors.length + a.pharmacies.length + a.labs.length) || a.name.localeCompare(b.name)),
    catList: [...cats.values()].sort(byCount),
    pharmacies: dir.partners.filter(p => p.kind === 'pharmacy'),
    labs: dir.partners.filter(p => p.kind === 'lab'),
  };
}

// A city × specialty page only where there is a real choice (2+ doctors).
const MIN_PAIR = 2;
function pairsIn(c) {
  const m = new Map();
  for (const d of c.doctors) if (d.category) {
    if (!m.has(d.category.slug)) m.set(d.category.slug, { ...d.category, doctors: [] });
    m.get(d.category.slug).doctors.push(d);
  }
  return [...m.values()].sort((a, b) => b.doctors.length - a.doctors.length || a.plural.localeCompare(b.plural));
}

// ── Little helpers ──────────────────────────────────────────────────────────
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const drName = (n) => String(n || '').replace(/^\s*(dr\.\s*|dr\s+)+/i, '').trim();
const initials = (n) => String(n).split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
const list = (xs) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const stateOf = (c) => [...c.states][0] || '';
function feeRange(docs, key = 'fee') {
  const f = docs.map(d => d[key]).filter(n => n > 0).sort((a, b) => a - b);
  if (!f.length) return '';
  return f[0] === f[f.length - 1] ? rupees(f[0]) : `${rupees(f[0])}–${rupees(f[f.length - 1])}`;
}

// ── Shell: the home page's own header, footer and styles ────────────────────
let chrome = null;
function shell() {
  if (chrome) return chrome;
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const pick = (re) => (html.match(re) || [''])[0];
  // Links to sections of the home page need the home page in front of them.
  // Links to sections of the home page need the home page in front of them; images need the site root.
  const fix = (s) => s.replace(/href="#/g, 'href="/#').replace(/src="(?!\/|https?:)/g, 'src="/');
  chrome = {
    fonts: pick(/<!-- Fonts load[\s\S]*?<\/noscript>/),
    css: (html.match(/home\.css\?v=[0-9]+/) || ['home.css'])[0],
    header: fix(pick(/<header class="top">[\s\S]*?<\/header>/)),
    footer: fix(pick(/<footer class="foot">[\s\S]*?<\/footer>/)).replace(/<span id="yr">\d+<\/span>/, String(new Date().getFullYear())),
  };
  return chrome;
}

function page({ title, description, canonical, body, schema = [], noindex = false }) {
  const s = shell();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="${noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}" />
  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${SITE}/og-card.jpg" />
  <meta property="og:site_name" content="Vyasa Integrated Healthcare" />
  <meta property="og:locale" content="en_IN" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="theme-color" content="#0b1b33" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  ${s.fonts}
  <link rel="icon" href="/logo.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/logo.png" />
  <link rel="stylesheet" href="/${s.css}" />
  <link rel="stylesheet" href="/places.css?v=20261222" />
  <script src="/v.js?v=20270101" defer></script>
  <!-- Doctor photos: a very tall one (a phone screenshot with black bands) is centred on the face, others stay as they are;
       one that fails to load shows the doctor's initials instead of a broken picture. -->
  <script>(function(){function ph(e){var i=e.target;return i&&i.tagName==='IMG'&&i.closest&&i.closest('.doc-ph,.directory-avatar')?i:null}
document.addEventListener('load',function(e){var i=ph(e);if(i&&i.naturalHeight>i.naturalWidth*1.8)i.classList.add('tall')},true);
document.addEventListener('error',function(e){var i=ph(e);if(!i)return;var n=String(i.alt||'').replace(/^\\s*(dr(\\.\\s*|\\s+))+/i,'').replace(/\\(.*?\\)/g,'').split(/\\s+/).filter(Boolean).map(function(w){return w[0]}).join('').slice(0,2).toUpperCase();var s=document.createElement('span');s.textContent=n;i.replaceWith(s)},true)})();</script>
  ${schema.map(ld).join('\n  ')}
</head>
<body>
${s.header}
<main>
${body}
</main>
${s.footer}
</body>
</html>`;
}

// ── Pieces ──────────────────────────────────────────────────────────────────
function crumbs(items) {
  const html = `<nav class="crumbs" aria-label="Breadcrumb"><div class="wrap">${items.map((c, i) => i < items.length - 1
    ? `<a href="${esc(c.href)}">${esc(c.name)}</a><span aria-hidden="true">›</span>` : `<span aria-current="page">${esc(c.name)}</span>`).join('')}</div></nav>`;
  const schema = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.href })) };
  return { html, schema };
}

function hero({ label, h1, lead, stats = [], actions = '' }) {
  return `<section class="pl-hero"><div class="wrap">
  ${label ? `<p class="label">${label}</p>` : ''}
  <h1>${h1}</h1>
  ${lead ? `<p class="lead">${lead}</p>` : ''}
  ${stats.length ? `<div class="pl-stats">${stats.map(([n, t]) => `<div><b>${n}</b><span>${t}</span></div>`).join('')}</div>` : ''}
  ${actions ? `<div class="pl-act">${actions}</div>` : ''}
</div></section>`;
}

function doctorCard(d, { showCity = true } = {}) {
  const href = `${APP}/dr/${encodeURIComponent(d.slug)}`;
  const modes = ['In clinic', d.phone && 'Phone', d.video && 'Video'].filter(Boolean);
  const where = [d.clinicName, showCity && d.city ? d.city.name : ''].filter(Boolean).join(' · ');
  return `<a class="doc" href="${href}">
    <div class="doc-ph">${d.photo ? `<img src="${esc(d.photo)}" alt="Dr. ${esc(d.name)}" loading="lazy" decoding="async" width="320" height="240" />` : esc(initials(d.name))}</div>
    <div class="doc-b">
      <div class="doc-n">Dr. ${esc(d.name)}</div>
      <div class="doc-s">${esc(d.category ? d.category.name : (d.specialty || 'Doctor'))}</div>
      ${d.degrees ? `<div class="doc-m">${esc(d.degrees)}</div>` : ''}
      ${where ? `<div class="doc-m">${esc(where)}</div>` : ''}
      ${d.years ? `<div class="doc-m">${d.years}+ years experience</div>` : ''}
      <div class="pl-modes">${modes.map(m => `<span>${m}</span>`).join('')}</div>
      ${d.fee ? `<div class="doc-m">Clinic fee ${rupees(d.fee)}${d.teleFee && (d.phone || d.video) ? ` · Call/video ${rupees(d.teleFee)}` : ''}</div>` : ''}
      ${d.bookingOpen ? '<div class="doc-open">● Booking open</div>' : d.accepting ? '<div class="doc-open">● Accepting patients</div>' : ''}
      ${d.regChecked ? '<div class="pl-ver">✓ Registration verified</div>' : ''}
    </div>
  </a>`;
}
const doctorGrid = (docs, opts) => `<div class="pl-grid">${docs.map(d => doctorCard(d, opts)).join('')}</div>`;

function partnerCard(p) {
  const lab = p.kind === 'lab';
  const tests = (p.tests || []).filter(t => t.price);
  return `<article class="pl-shop">
    <div class="pl-shop-h"><span class="pl-shop-ic" aria-hidden="true">${lab ? '🧪' : '💊'}</span><div>
      <h3>${esc(p.name)}</h3>
      <p>${esc([p.address, p.pincode].filter(Boolean).join(' · '))}</p>
    </div></div>
    <div class="pl-modes">
      <span>✓ Verified by Vyasa</span>
      ${p.homeService ? `<span>${lab ? 'Home sample collection' : 'Home delivery'}</span>` : ''}
    </div>
    ${p.hours ? `<p class="doc-m">Open: ${esc(p.hours)}</p>` : ''}
    ${lab && tests.length ? `<ul class="pl-tests">${tests.slice(0, 6).map(t => `<li><span>${esc(t.name)}</span><b>${rupees(t.price)}</b></li>`).join('')}</ul>` : ''}
    <a class="btn btn-line btn-sm" href="${APP}/signup/patient">${lab ? 'Book a test on Vyasa' : 'Send a prescription on Vyasa'}</a>
  </article>`;
}
const partnerGrid = (ps) => `<div class="pl-grid shops">${ps.map(partnerCard).join('')}</div>`;

function chips(items, label) {
  if (!items.length) return '';
  return `<div class="chips" aria-label="${esc(label)}">${items.map(([href, text]) => `<a href="${esc(href)}">${esc(text)}</a>`).join('')}</div>`;
}

function faqBlock(qas) {
  if (!qas.length) return { html: '', schema: null };
  const html = `<section class="pl-sec"><div class="wrap pl-narrow"><h2 class="h2 pl-h2">Questions people ask</h2><div class="faq">${qas.map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}</div></div></section>`;
  const schema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qas.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/<[^>]+>/g, '') } })) };
  return { html, schema };
}

const CONNECTED = `<section class="pl-sec pl-connected"><div class="wrap">
  <p class="label">Connected care</p>
  <h2 class="h2 pl-h2">Your doctor, your chemist and your lab all care about you. On Vyasa, they can finally see each other.</h2>
  <div class="pl-flow">
    <div><b>You consult</b><span>In clinic, on a call or on video. The doctor already knows your history.</span></div>
    <div><b>The chemist reads it clearly</b><span>Your prescription is typed and reaches the pharmacy you choose.</span></div>
    <div><b>The lab sends it back</b><span>Your report goes to your doctor and to your phone, not lost in a chat.</span></div>
    <div><b>Your story travels with you</b><span>The next doctor starts where the last one stopped.</span></div>
  </div>
  <p class="pl-more"><a class="btn-text" href="/why-vyasa">Why we built Vyasa →</a></p>
</div></section>`;

function band(h, p, primary = ['Consult now', `${APP}/patient/ask`], secondary = ['Find care near you', '/find']) {
  return `<div class="band band-wrap" style="padding-top:56px"><div class="wrap"><div class="band-in">
  <div><h2>${h}</h2><p>${p}</p></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap">
    <a href="${primary[1]}" class="btn btn-white">${primary[0]}</a>
    <a href="${secondary[1]}" class="btn btn-line">${secondary[0]}</a>
  </div></div></div></div>`;
}

// ── Pages ───────────────────────────────────────────────────────────────────
function cityPage(ix, c) {
  const st = stateOf(c);
  const pairs = pairsIn(c);
  const online = ix.online.filter(d => !d.city || d.city.slug !== c.slug).slice(0, 8);
  const nDoc = c.doctors.length, nPh = c.pharmacies.length, nLab = c.labs.length;
  const cr = crumbs([{ name: 'Home', href: '/' }, { name: 'Find care', href: '/find' }, { name: c.name, href: `/doctors-in/${c.slug}` }]);
  // Page text names what is here, never how many: small counts read as thin, and they go stale.
  const what = [nDoc && 'doctors', nPh && 'pharmacies', nLab && 'labs'].filter(Boolean);
  const specs = pairs.map(p => p.plural.toLowerCase());
  const fees = feeRange(c.doctors);
  const qas = [
    [`How do I find a doctor in ${c.name}?`, nDoc
      ? `Vyasa lists verified doctors in ${esc(c.name)}${specs.length ? `, including ${esc(list(specs.slice(0, 4)))}` : ''}. Open a doctor's profile to see their clinic, timings and fee, and book a time in a few taps.`
      : `No doctor in ${esc(c.name)} has joined Vyasa yet. You can still consult a verified doctor by phone or video from ${esc(c.name)}: <a href="/consult-online">see doctors who consult online</a>.`],
    fees ? [`What does a consultation cost in ${c.name}?`, `Clinic fees of doctors on Vyasa in ${esc(c.name)} are ${fees}, set by each doctor. You pay the doctor directly; Vyasa takes no commission.`] : null,
    [`Can I consult a doctor online from ${c.name}?`, `Yes. Verified doctors on Vyasa consult by phone or video. Choose a time, and the doctor calls you or you join the video from your phone. Your prescription is saved in your account.`],
    [`Is there a pharmacy or lab on Vyasa in ${c.name}?`, nPh || nLab
      ? `Yes, ${esc(list([nPh && 'verified pharmacies', nLab && 'verified labs'].filter(Boolean)))}. Send your prescription to a pharmacy, or book tests at a lab, from your Vyasa account.`
      : `Not yet. Pharmacies and labs in ${esc(c.name)} can join and receive orders from patients and doctors nearby: <a href="/pharmacy">for pharmacies</a>, <a href="/labs">for labs</a>.`],
  ].filter(Boolean);
  const faq = faqBlock(qas);
  const body = `${cr.html}
${hero({
    label: `${esc(c.name)}${st ? `, ${esc(st)}` : ''}`,
    h1: `Doctors in ${esc(c.name)}`,
    lead: nDoc
      ? `Verified ${esc(list(what))} on Vyasa in ${esc(c.name)}. See each doctor's clinic, timings and fee, and book in clinic, by phone or on video.`
      : `Consult a verified doctor from ${esc(c.name)} by phone or video, and use pharmacies and labs near you.`,
    actions: `<a class="btn btn-primary" href="${APP}/patient/ask">Consult now</a><a class="btn btn-line" href="/consult-online">Consult online</a>`,
  })}
${pairs.length > 1 || (pairs[0] && pairs[0].doctors.length >= MIN_PAIR) ? `<section class="pl-sec tight"><div class="wrap">${chips(pairs.map(p => [p.doctors.length >= MIN_PAIR ? `/doctors-in/${c.slug}/${p.slug}` : `/specialists/${p.slug}`, p.plural]), 'Specialities in ' + c.name)}</div></section>` : ''}
${nDoc ? `<section class="pl-sec"><div class="wrap"><h2 class="h2 pl-h2">Doctors on Vyasa in ${esc(c.name)}</h2>${doctorGrid(c.doctors, { showCity: false })}</div></section>` : ''}
${nPh ? `<section class="pl-sec" id="pharmacies"><div class="wrap"><h2 class="h2 pl-h2">Pharmacies in ${esc(c.name)}</h2>${partnerGrid(c.pharmacies)}</div></section>` : ''}
${nLab ? `<section class="pl-sec" id="labs"><div class="wrap"><h2 class="h2 pl-h2">Labs in ${esc(c.name)}</h2>${partnerGrid(c.labs)}</div></section>` : ''}
${online.length ? `<section class="pl-sec"><div class="wrap"><h2 class="h2 pl-h2">Consult online from ${esc(c.name)}</h2><p class="lead">Verified doctors who see patients by phone or video, wherever you are.</p>${doctorGrid(online)}<p class="pl-more"><a class="btn-text" href="/consult-online">All doctors who consult online →</a></p></div></section>` : ''}
${CONNECTED}
${faq.html}
${band(`Need a doctor in ${esc(c.name)}?`, 'Book in a few taps: in clinic, on a call or on video.')}`;
  const schema = [cr.schema, faq.schema, itemList(`Doctors in ${c.name}`, c.doctors)].filter(Boolean);
  return page({
    title: nDoc ? `Doctors in ${c.name}${st ? `, ${st}` : ''}: Book Clinic, Phone or Video Consult | Vyasa` : `Consult a Doctor from ${c.name} | Vyasa`,
    description: nDoc
      ? `Verified ${list(what)} on Vyasa in ${c.name}${specs.length ? ` (${list(specs.slice(0, 3))})` : ''}. Doctor profiles, clinic timings and fees. Book in clinic, by phone or video.`
      : `Consult verified doctors by phone or video from ${c.name}. Pharmacies and labs on Vyasa near you.`,
    canonical: `${SITE}/doctors-in/${c.slug}`,
    body, schema,
  });
}

function itemList(name, docs) {
  if (!docs.length) return null;
  return {
    '@context': 'https://schema.org', '@type': 'ItemList', name, numberOfItems: docs.length,
    itemListElement: docs.slice(0, 30).map((d, i) => ({
      '@type': 'ListItem', position: i + 1,
      item: { '@type': 'Physician', name: `Dr. ${d.name}`, url: `${APP}/dr/${d.slug}`, medicalSpecialty: d.specialty || undefined, image: d.photo || undefined,
        address: d.city ? { '@type': 'PostalAddress', addressLocality: d.city.name, addressRegion: d.state || undefined, addressCountry: 'IN' } : undefined },
    })),
  };
}

function cityCatPage(ix, c, p) {
  const cr = crumbs([{ name: 'Home', href: '/' }, { name: 'Find care', href: '/find' }, { name: c.name, href: `/doctors-in/${c.slug}` }, { name: p.plural, href: `/doctors-in/${c.slug}/${p.slug}` }]);
  const fees = feeRange(p.doctors);
  const nOnline = p.doctors.filter(d => d.phone || d.video).length;
  const faq = faqBlock([
    [`How do I choose a ${p.name.replace(/ \(.*\)$/, '').toLowerCase()} in ${c.name}?`, `Every doctor here is verified by Vyasa. Each profile shows the qualification, clinic, timings, fee and how they consult, so you can pick the one that suits you.`],
    fees ? [`What is the fee of ${p.plural.toLowerCase()} in ${c.name}?`, `Clinic fees on Vyasa are ${fees}, set by each doctor and paid to the doctor directly.`] : null,
    nOnline ? [`Can I consult them online?`, `Yes, where the doctor offers it: the doctor's page shows whether they see patients in clinic, by phone or on video.`] : null,
  ].filter(Boolean));
  const body = `${cr.html}
${hero({ label: esc(c.name), h1: `${esc(p.plural)} in ${esc(c.name)}`, lead: `${esc(p.about)} Verified doctors on Vyasa in ${esc(c.name)}.`, actions: `<a class="btn btn-primary" href="${APP}/patient/ask">Consult now</a><a class="btn btn-line" href="/doctors-in/${c.slug}">All care in ${esc(c.name)}</a>` })}
<section class="pl-sec"><div class="wrap">${doctorGrid(p.doctors, { showCity: false })}</div></section>
${CONNECTED}
${faq.html}
${band(`See a ${esc(p.name.replace(/ \(.*\)$/, '').toLowerCase())} in ${esc(c.name)}`, 'In clinic, on a call or on video.')}`;
  return page({
    title: `${p.plural} in ${c.name}: Book Appointment | Vyasa`,
    description: `Verified ${p.plural.toLowerCase()} in ${c.name} on Vyasa${fees ? `, fees ${fees}` : ''}. Verified profiles, clinic timings, phone and video consults.`,
    canonical: `${SITE}/doctors-in/${c.slug}/${p.slug}`,
    body, schema: [cr.schema, faq.schema, itemList(`${p.plural} in ${c.name}`, p.doctors)].filter(Boolean),
  });
}

function catPage(ix, k) {
  const cr = crumbs([{ name: 'Home', href: '/' }, { name: 'Find care', href: '/find' }, { name: k.plural, href: `/specialists/${k.slug}` }]);
  const cities = [...new Map(k.doctors.filter(d => d.city).map(d => [d.city.slug, d.city])).values()];
  const nOnline = k.doctors.filter(d => d.phone || d.video).length;
  const fees = feeRange(k.doctors), tele = feeRange(k.doctors.filter(d => d.phone || d.video), 'teleFee');
  const faq = faqBlock([
    k.about ? [`What does a ${k.name.replace(/ \(.*\)$/, '').toLowerCase()} treat?`, esc(k.about)] : null,
    [`Where can I see a ${k.name.replace(/ \(.*\)$/, '').toLowerCase()} on Vyasa?`, cities.length ? `In ${esc(list(cities.slice(0, 8).map(x => x.name)))}${cities.length > 8 ? ' and more' : ''}${nOnline ? `, and by phone or video from anywhere` : ''}.` : 'By phone or video, from anywhere.'],
    fees || tele ? [`How much does it cost?`, `${fees ? `Clinic fees are ${fees}` : ''}${fees && tele ? '; ' : ''}${tele ? `phone or video consults ${tele}` : ''}. Each doctor sets their own fee and you pay the doctor directly.`] : null,
  ].filter(Boolean));
  const body = `${cr.html}
${hero({ label: 'Specialists', h1: `${esc(k.plural)} on Vyasa`, lead: `${esc(k.about)} Verified doctors on Vyasa${nOnline ? `, in clinic and online` : ''}.`, actions: `<a class="btn btn-primary" href="${APP}/patient/ask">Consult now</a>` })}
${cities.length > 1 ? `<section class="pl-sec tight"><div class="wrap">${chips(cities.map(x => {
    const cc = ix.cities.get(x.slug); const n = cc ? cc.doctors.filter(d => d.category && d.category.slug === k.slug).length : 0;
    return [n >= MIN_PAIR ? `/doctors-in/${x.slug}/${k.slug}` : `/doctors-in/${x.slug}`, x.name];
  }), 'Cities')}</div></section>` : ''}
<section class="pl-sec"><div class="wrap">${doctorGrid(k.doctors)}</div></section>
${CONNECTED}
${faq.html}
${band(`Talk to a ${esc(k.name.replace(/ \(.*\)$/, '').toLowerCase())}`, 'In clinic, on a call or on video.')}`;
  return page({
    title: `${k.plural} in India: Consult in Clinic, by Phone or Video | Vyasa`,
    description: `Verified ${k.plural.toLowerCase()} on Vyasa${cities.length ? ` in ${list(cities.slice(0, 3).map(x => x.name))}${cities.length > 3 ? ' and more' : ''}` : ''}. ${k.about}`.slice(0, 300),
    canonical: `${SITE}/specialists/${k.slug}`,
    body, schema: [cr.schema, faq.schema, itemList(k.plural, k.doctors)].filter(Boolean),
  });
}

function shopsPage(ix, c, kind) {
  const lab = kind === 'lab';
  const ps = lab ? c.labs : c.pharmacies;
  const what = lab ? 'Labs' : 'Pharmacies';
  const cr = crumbs([{ name: 'Home', href: '/' }, { name: 'Find care', href: '/find' }, { name: c.name, href: `/doctors-in/${c.slug}` }, { name: what, href: `/${lab ? 'labs' : 'pharmacies'}-in/${c.slug}` }]);
  const home = ps.filter(p => p.homeService).length;
  const faq = faqBlock(lab ? [
    [`How do I book a test at a lab in ${c.name}?`, `Sign in to Vyasa, choose the tests (or the ones your doctor ordered), and pick a lab. The lab confirms the price before you go${home ? '; some collect the sample at home' : ''}. The report comes to your account, and to your doctor.`],
    [`Does my doctor see the report?`, 'Yes, when the doctor ordered the test on Vyasa or you share it before your visit. It is saved with your other records.'],
  ] : [
    [`How do I order medicines from a pharmacy in ${c.name}?`, `Sign in to Vyasa and send your prescription (a photo of a paper one works too) to a pharmacy near you. The pharmacy tells you the price and when it is ready${home ? ', and some deliver home' : ''}.`],
    ['What if my doctor is on Vyasa?', 'Then the prescription is already in your account, typed clearly: send it to the pharmacy in one tap.'],
  ]);
  const body = `${cr.html}
${hero({ label: esc(c.name), h1: `${what} in ${esc(c.name)}`, lead: lab
    ? `Verified labs on Vyasa in ${esc(c.name)}. Book tests, see prices first, and get reports on your phone, shared with your doctor.`
    : `Verified pharmacies on Vyasa in ${esc(c.name)}. Send your prescription, get the price, and pick up${home ? ' or get it delivered' : ''}.`,
    actions: `<a class="btn btn-primary" href="${APP}/signup/patient">${lab ? 'Book a test' : 'Send a prescription'}</a><a class="btn btn-line" href="/doctors-in/${c.slug}">Doctors in ${esc(c.name)}</a>` })}
<section class="pl-sec"><div class="wrap">${partnerGrid(ps)}</div></section>
${CONNECTED}
${faq.html}
${band(lab ? `Run a lab in ${esc(c.name)}?` : `Run a pharmacy in ${esc(c.name)}?`, 'Join Vyasa and receive orders from patients and doctors nearby.', [lab ? 'Register your lab' : 'Register your pharmacy', `${APP}/signup/${kind}`], ['How it works', lab ? '/labs' : '/pharmacy'])}`;
  const schema = [cr.schema, faq.schema, {
    '@context': 'https://schema.org', '@type': 'ItemList', name: `${what} in ${c.name}`,
    itemListElement: ps.map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: {
      '@type': lab ? 'MedicalClinic' : 'Pharmacy', name: p.name,
      address: { '@type': 'PostalAddress', streetAddress: p.address || undefined, addressLocality: c.name, addressRegion: p.state || undefined, postalCode: p.pincode || undefined, addressCountry: 'IN' },
      geo: p.lat != null && p.lng != null ? { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lng } : undefined,
      openingHours: p.hours || undefined,
    } })),
  }].filter(Boolean);
  return page({
    title: `${what} in ${c.name}${lab ? ': Book Tests, See Prices, Reports Online' : ': Send Prescription, Pick Up or Delivery'} | Vyasa`,
    description: lab
      ? `Verified labs in ${c.name} on Vyasa. Book tests, see prices first${home ? ', home sample collection' : ''}, reports on your phone and to your doctor.`
      : `Verified pharmacies in ${c.name} on Vyasa. Send your prescription, get the price and pick up${home ? ' or get home delivery' : ''}.`,
    canonical: `${SITE}/${lab ? 'labs' : 'pharmacies'}-in/${c.slug}`,
    body, schema,
  });
}

function onlinePage(ix) {
  const cr = crumbs([{ name: 'Home', href: '/' }, { name: 'Consult a doctor online', href: '/consult-online' }]);
  const docs = ix.online;
  const tele = feeRange(docs, 'teleFee');
  const specs = [...new Set(docs.map(d => d.category && d.category.plural).filter(Boolean))];
  const video = docs.filter(d => d.video).length;
  const faq = faqBlock([
    ['How does an online consultation work?', 'Tell us the problem and choose phone or video. A doctor confirms a time with you in the app. For a phone consult the doctor calls you; for video you join from your phone with one tap. Your prescription is saved in your account.'],
    tele ? ['How much does it cost?', `Phone and video fees on Vyasa are ${tele}, set by each doctor and paid to the doctor directly. Vyasa takes no commission.`] : null,
    ['Can I buy the medicines and do the tests after?', 'Yes. Send the prescription to a pharmacy on Vyasa, or book the tests at a lab; the report comes back to your doctor and to you.'],
    ['Is it safe for an emergency?', 'No. For chest pain, breathlessness, a fit, heavy bleeding or any emergency, go to the nearest hospital or call 112.'],
  ].filter(Boolean));
  const body = `${cr.html}
${hero({ label: 'Phone & video', h1: 'Consult a doctor online', lead: `Verified doctors on Vyasa see patients by phone${video ? ' or video' : ''}${specs.length ? `: ${esc(list(specs.slice(0, 5).map(s => s.toLowerCase())))}${specs.length > 5 ? ' and more' : ''}` : ''}. Your prescription comes to your phone.`,
    stats: tele ? [[tele, 'per consult']] : [],
    actions: `<a class="btn btn-primary" href="${APP}/patient/ask?mode=video">Start a video consult</a><a class="btn btn-line" href="${APP}/patient/ask?mode=phone">Ask for a call</a>` })}
<section class="pl-sec"><div class="wrap">${doctorGrid(docs)}</div></section>
${CONNECTED}
${faq.html}
${band('Talk to a doctor today', 'Phone or video, from wherever you are.', ['Consult now', `${APP}/patient/ask`])}`;
  return page({
    title: 'Consult a Doctor Online: Phone & Video Consultation with Verified Doctors | Vyasa',
    description: `Talk to a verified doctor by phone or video${tele ? ` (${tele})` : ''}. Doctors on Vyasa${specs.length ? ` incl. ${list(specs.slice(0, 3).map(s => s.toLowerCase()))}` : ''}. Prescription on your phone; medicines and tests nearby.`,
    canonical: `${SITE}/consult-online`,
    body, schema: [cr.schema, faq.schema, itemList('Doctors who consult online', docs)].filter(Boolean),
  });
}

function findPage(ix) {
  const cr = crumbs([{ name: 'Home', href: '/' }, { name: 'Find care', href: '/find' }]);
  const cityRow = (c) => {
    const parts = [
      c.doctors.length && `<a href="/doctors-in/${c.slug}">Doctors</a>`,
      c.pharmacies.length && `<a href="/pharmacies-in/${c.slug}">Pharmacies</a>`,
      c.labs.length && `<a href="/labs-in/${c.slug}">Labs</a>`,
    ].filter(Boolean);
    return `<li><a class="pl-city" href="/doctors-in/${c.slug}">${esc(c.name)}</a><span>${parts.join(' · ')}</span></li>`;
  };
  const body = `${cr.html}
${hero({ label: 'Find care', h1: 'Doctors, pharmacies and labs near you', lead: 'Pick your city or the kind of doctor you need. Everyone listed here is verified by Vyasa and works on the same connected record.',
    actions: `<a class="btn btn-primary" href="/consult-online">Consult online from anywhere</a>` })}
<section class="pl-sec"><div class="wrap"><h2 class="h2 pl-h2">By city</h2><ul class="pl-cities">${ix.cityList.map(cityRow).join('')}</ul></div></section>
<section class="pl-sec"><div class="wrap"><h2 class="h2 pl-h2">By speciality</h2>${chips(ix.catList.map(k => [`/specialists/${k.slug}`, k.plural]), 'Specialities')}</div></section>
${CONNECTED}
${band('Not sure whom to see?', 'Tell us the problem; a doctor near you, or online, responds.')}`;
  return page({
    title: 'Find Doctors, Pharmacies and Labs Near You | Vyasa',
    description: `Verified doctors across India, plus pharmacies and labs, on Vyasa. Book in clinic, by phone or video; send prescriptions and book tests near you.`,
    canonical: `${SITE}/find`, body, schema: [cr.schema],
  });
}

function whyPage(ix) {
  const cr = crumbs([{ name: 'Home', href: '/' }, { name: 'Why Vyasa', href: '/why-vyasa' }]);
  const day = [
    ['Monday, 9 pm', 'Papa feels dizzy again. You find the clinic’s number on an old prescription. The ink has faded.'],
    ['Tuesday morning', '“What was his last sugar report?” asks the doctor. It is somewhere in your WhatsApp, between good-morning messages.'],
    ['At the chemist', 'The pharmacist squints at the handwriting, then asks you to call the clinic. The clinic is closed.'],
    ['Two weeks later', 'A new specialist. “Any old reports?” You open the plastic folder and start from the beginning. Again.'],
  ];
  const withVyasa = [
    ['You book from your phone', 'Papa’s own doctor, in clinic or on video. No hunting for numbers.'],
    ['The doctor already knows him', 'His last visits, his sugar, his allergy, before he even sits down.'],
    ['The chemist reads every word', 'The prescription is typed and reaches the pharmacy you choose. It is ready when you get there.'],
    ['The report finds the doctor', 'The lab sends it to his doctor and to your phone the day it is ready.'],
    ['His story goes with him', 'When he needs a specialist, his history is already there.'],
  ];
  const carers = [
    { id: 'patients', label: 'For families', h: 'Look after everyone you love, from one phone',
      say: 'Your parents, your children, you. Every visit, prescription and report in one place, and a health card in your pocket for the day you need it most.',
      why: ['Verified doctors near you, or on a call or video', 'Prescriptions on your phone, exactly as the doctor wrote them', 'Medicines and tests booked near home', 'Pay the doctor directly. Vyasa takes no commission.'],
      how: ['Find a doctor here, or scan your doctor’s Vyasa QR at the clinic', 'Sign in with your phone number or Google', 'Add your family, and keep every record together'],
      cta: ['Create your family account', `${APP}/signup/patient`] },
    { id: 'doctors', label: 'For doctors', h: 'You became a doctor to treat people, not to chase old reports',
      say: 'See the whole patient the moment they walk in. Their history, their readings from home, the report from last week’s lab. And when you refer them on, their story goes with them.',
      why: ['Your own booking page and QR; patients nearby find you on Vyasa', 'OPD, prescriptions and records on your phone or computer', 'Lab reports arrive in the record; BP and sugar the patient logs at home', 'Refer to colleagues with the history attached', 'Bring the chemist and lab you already trust onto Vyasa'],
      how: ['Create your account with your registration number', 'Vyasa checks it; set your clinic, timings and fees', 'Share your link and QR, and start your OPD'],
      cta: ['Create doctor account', `${APP}/register`] },
    { id: 'pharmacies', label: 'For pharmacies', h: 'No more squinting at handwriting',
      say: 'You know your customers by name. Now every prescription that reaches you is clear, from doctors and families in your own neighbourhood, and nobody is sent back to the clinic.',
      why: ['Typed prescriptions from doctors and patients nearby', 'Send the price; the patient confirms; ready for pickup or delivery', 'Stock and GST billing for your counter', 'Found by people near you on Vyasa’s city pages'],
      how: ['Register your pharmacy with your licence', 'Add your address and shop location', 'Once Vyasa verifies it, orders start coming in'],
      cta: ['Register your pharmacy', `${APP}/signup/pharmacy`] },
    { id: 'labs', label: 'For labs', h: 'A report should reach the doctor who asked for it',
      say: 'Not get lost in a chat, or forgotten in a bag. On Vyasa, the tests a doctor orders come to you, and your report goes back to that doctor and to the patient.',
      why: ['Test orders straight from doctors’ consultations', 'Patients book with your prices shown up front', 'Reports delivered digitally to patient and doctor', 'Home collection, if you offer it'],
      how: ['Register your lab', 'Add your tests, prices and location', 'Once Vyasa verifies it, bookings start coming in'],
      cta: ['Register your lab', `${APP}/signup/lab`] },
  ];
  const faq = faqBlock([
    ['Who can see my family’s records?', 'You, and the doctors and clinics that treat you. A pharmacy sees only the prescription you send it; a lab sees only the tests you book. Vyasa shows no ads and never shares records with advertisers.'],
    ['How do you check doctors, pharmacies and labs?', 'The Vyasa team approves every doctor before their profile goes public, and doctors give their medical registration number. Pharmacies and labs are listed only after Vyasa verifies them.'],
    ['Do I pay Vyasa to see a doctor?', 'No. You pay only the doctor’s own fee, directly to the doctor. Vyasa takes no commission.'],
    ['Is Vyasa for emergencies?', 'No. In an emergency, go to the nearest hospital or call 112.'],
  ]);
  const body = `${cr.html}
${hero({ label: 'Why Vyasa', h1: 'Your care should remember you.',
    lead: 'Every family in India knows the plastic folder. Old prescriptions, reports, receipts, carried from one doctor to the next, hoping nothing important is missing. We built Vyasa so you can put that folder down.',
    actions: `<a class="btn btn-primary" href="/find">Find care near you</a><a class="btn btn-line" href="#join">I care for patients</a>` })}
<section class="pl-sec"><div class="wrap pl-narrow">
  <p class="label">A week many families know</p>
  <h2 class="h2 pl-h2">Everyone cared. Nobody could see the whole story.</h2>
  <ol class="pl-story">${day.map(([t, x]) => `<li><b>${t}</b><p>${x}</p></li>`).join('')}</ol>
  <p class="pl-turn">Nobody here did anything wrong. The doctor, the chemist and the lab all cared about your father. They just could not see each other. So the one connecting them was you.</p>
</div></section>
<section class="pl-sec pl-connected"><div class="wrap pl-narrow">
  <p class="label">The same week, on Vyasa</p>
  <h2 class="h2 pl-h2">Everyone who cares for him, in one place</h2>
  <ol class="pl-story ok">${withVyasa.map(([t, x]) => `<li><b>${t}</b><p>${x}</p></li>`).join('')}</ol>
  <p class="pl-turn big">You stop being the courier of your family’s health.<br />You get to just be family.</p>
</div></section>
<section class="pl-sec" id="join"><div class="wrap">
  <p class="label">The people who care for you</p>
  <h2 class="h2 pl-h2">When one of us does well, all of us do</h2>
  <p class="lead">A doctor’s prescription brings the chemist a customer. A doctor’s test order brings the lab a booking. The lab’s report goes back to the doctor. And the patient is looked after the whole way. That is the circle Vyasa builds, in your town: one clinic, one pharmacy, one lab at a time.</p>
  <div class="pl-who">${carers.map(w => `<article class="panel" id="${w.id}">
    <p class="label">${w.label}</p><h3>${w.h}</h3>
    <p>${w.say}</p>
    <ul class="ticks">${w.why.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <p class="pl-how">How to join</p>
    <ol class="pl-steps">${w.how.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <div class="panel-act"><a class="btn btn-dark" href="${w.cta[1]}">${w.cta[0]}</a></div>
  </article>`).join('')}</div>
</div></section>
<section class="pl-sec"><div class="wrap">
  <div class="pl-founder">
    <img src="/team/nilanjan.jpg" alt="Dr. Nilanjan Roy" width="160" height="160" loading="lazy" decoding="async" />
    <div>
      <p class="label">Built from the ward, not the boardroom</p>
      <h2 class="h2 pl-h2">Why a doctor built this</h2>
      <blockquote>“Healthcare at your doorstep isn’t about ambulances. It’s about the right information, visualised properly, delivering the correct solution at the exact moment you need it. Vyasa makes that possible.”</blockquote>
      <p class="pl-sig"><b>Dr. Nilanjan Roy</b>, Founder &amp; CEO · MBBS, MD (AIIMS)</p>
      <p class="doc-m">With co-founders Roshni Basu (operations &amp; strategy) and Yashvardhan Shaktawat (engineering, IIT Patna). Every feature in Vyasa comes from a real situation lived inside an Indian hospital. <a class="btn-text" href="/team">Meet the team →</a></p>
    </div>
  </div>
</div></section>
<section class="pl-sec"><div class="wrap">
  <p class="label">Promises we keep</p>
  <div class="pl-trust">
    <div><b>Every doctor approved first</b><span>Reviewed by our team, with their medical registration number, before anyone can book them.</span></div>
    <div><b>Every shop verified</b><span>Pharmacies and labs are listed only after we verify them.</span></div>
    <div><b>Your records are yours</b><span>Seen by you and those who treat you. No ads. Never shared with advertisers.</span></div>
    <div><b>Nothing taken from your fee</b><span>You pay the doctor directly. Vyasa takes no commission.</span></div>
  </div>
</div></section>
${faq.html}
${band('Put the folder down', 'Start with your next visit, or bring your clinic, pharmacy or lab to Vyasa.', ['Find care near you', '/find'], ['Join as a care provider', '#join'])}`;
  return page({
    title: 'Why Vyasa: Your Doctor, Chemist and Lab, Connected for Your Family',
    description: 'Put the plastic folder down. On Vyasa your doctor, pharmacy and lab see the same story: prescriptions reach the chemist, reports reach the doctor, history travels with you. Built by a doctor from AIIMS.',
    canonical: `${SITE}/why-vyasa`, body,
    schema: [cr.schema, faq.schema, { '@context': 'https://schema.org', '@type': 'Organization', name: 'Vyasa Integrated Healthcare', url: SITE, logo: `${SITE}/logo.png`, founder: { '@type': 'Person', name: 'Dr. Nilanjan Roy' } }].filter(Boolean),
  });
}

const TEAM = [
  { name: 'Dr. Nilanjan Roy', role: 'Founder & CEO', note: 'MBBS, MD (AIIMS)', photo: '/team/nilanjan.jpg', linkedin: 'https://www.linkedin.com/in/dr-nilanjan-roy-516403a8/' },
  { name: 'Roshni Basu', role: 'Co-Director', note: 'Operations & strategy', photo: '/team/roshni.jpg', linkedin: 'https://www.linkedin.com/in/roshni-basu-a950b3256/' },
  { name: 'Yashvardhan Shaktawat', role: 'Tech Co-Founder', note: 'Engineering · IIT Patna', photo: '/team/yash.jpg', linkedin: 'https://www.linkedin.com/in/yashvardhan-shaktawat/' },
];

function teamPage() {
  const cr = crumbs([{ name: 'Home', href: '/' }, { name: 'Our team', href: '/team' }]);
  const body = `${cr.html}
${hero({ label: 'Our team', h1: 'Built from the ward, not the boardroom.',
    lead: 'A doctor, an operator and an engineer. Every part of Vyasa comes from something we lived inside an Indian hospital, and wanted to fix for the next family.' })}
<section class="pl-sec"><div class="wrap">
  <div class="pl-team">${TEAM.map(m => `<article>
    <img src="${m.photo}" alt="${esc(m.name)}" width="240" height="240" loading="lazy" decoding="async" />
    <h2>${esc(m.name)}</h2>
    <p class="pl-role">${esc(m.role)}</p>
    <p class="doc-m">${esc(m.note)}</p>
    <a class="btn-text" href="${m.linkedin}" rel="noopener" target="_blank">LinkedIn →</a>
  </article>`).join('')}</div>
</div></section>
<section class="pl-sec"><div class="wrap">
  <div class="pl-founder">
    <div>
      <p class="label">Why we built Vyasa</p>
      <blockquote>“Healthcare at your doorstep isn’t about ambulances. It’s about the right information, visualised properly, delivering the correct solution at the exact moment you need it. Vyasa makes that possible.”</blockquote>
      <p class="pl-sig"><b>Dr. Nilanjan Roy</b>, Founder &amp; CEO</p>
      <p class="doc-m">Vyasa Integrated Healthcare Pvt. Ltd. <a class="btn-text" href="/why-vyasa">Read our story →</a></p>
    </div>
  </div>
</div></section>
${band('Come and build it with us', 'Doctors, pharmacies and labs: your town’s care, connected.', ['Join as a doctor', `${APP}/register`], ['Read our story', '/why-vyasa'])}`;
  return page({
    title: 'Our Team: The People Behind Vyasa | Vyasa',
    description: 'Vyasa is built by a doctor, an operator and an engineer: Dr. Nilanjan Roy (Founder & CEO, MBBS, MD AIIMS), Roshni Basu and Yashvardhan Shaktawat.',
    canonical: `${SITE}/team`, body,
    schema: [cr.schema, { '@context': 'https://schema.org', '@type': 'Organization', name: 'Vyasa Integrated Healthcare', url: SITE, logo: `${SITE}/logo.png`,
      founder: TEAM.map(m => ({ '@type': 'Person', name: m.name, jobTitle: m.role, image: `${SITE}${m.photo}`, sameAs: [m.linkedin] })) }].filter(Boolean),
  });
}

function notFound(ix) {
  return page({
    title: 'Page not found | Vyasa', description: 'Find doctors, pharmacies and labs on Vyasa.', canonical: `${SITE}/find`, noindex: true,
    body: `${hero({ h1: 'We could not find that page', lead: 'It may have moved, or nobody on Vyasa is listed there yet.', actions: `<a class="btn btn-primary" href="/find">Find care near you</a><a class="btn btn-line" href="/consult-online">Consult online</a>` })}`,
  });
}

function sitemap(ix) {
  const urls = ['/find', '/why-vyasa', '/team', '/consult-online'];
  for (const c of ix.cityList) {
    urls.push(`/doctors-in/${c.slug}`);
    for (const p of pairsIn(c)) if (p.doctors.length >= MIN_PAIR) urls.push(`/doctors-in/${c.slug}/${p.slug}`);
    if (c.pharmacies.length) urls.push(`/pharmacies-in/${c.slug}`);
    if (c.labs.length) urls.push(`/labs-in/${c.slug}`);
  }
  for (const k of ix.catList) urls.push(`/specialists/${k.slug}`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`;
}

/** The page for a path: { status, type, body }. */
async function render(pathname) {
  const ix = index(await getDirectory());
  const parts = pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const html = (body, status = 200) => ({ status, type: 'text/html; charset=utf-8', body });
  const [a, b, c] = parts;
  if (a === 'sitemap-places.xml') return { status: 200, type: 'application/xml; charset=utf-8', body: sitemap(ix) };
  if (a === 'find' && !b) return html(findPage(ix));
  if (a === 'why-vyasa' && !b) return html(whyPage(ix));
  if (a === 'team' && !b) return html(teamPage());
  if (a === 'consult-online' && !b) return html(onlinePage(ix));
  if (a === 'specialists' && b && !c && ix.cats.has(b)) return html(catPage(ix, ix.cats.get(b)));
  if (a === 'doctors-in' && b && ix.cities.has(b)) {
    const city = ix.cities.get(b);
    if (!c) return html(cityPage(ix, city));
    const p = pairsIn(city).find(x => x.slug === c);
    if (p && p.doctors.length >= MIN_PAIR) return html(cityCatPage(ix, city, p));
    if (p || ix.cats.has(c)) return { status: 301, location: `/doctors-in/${b}` };
  }
  if ((a === 'pharmacies-in' || a === 'labs-in') && b && !c && ix.cities.has(b)) {
    const city = ix.cities.get(b);
    const kind = a === 'labs-in' ? 'lab' : 'pharmacy';
    if ((kind === 'lab' ? city.labs : city.pharmacies).length) return html(shopsPage(ix, city, kind));
    return { status: 301, location: `/doctors-in/${b}` };
  }
  return html(notFound(ix), 404);
}

module.exports = { render };
