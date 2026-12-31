/*
 * Where visitors come from, for Vyasa's CRM → Visitors.
 * Notes each page view, and which button someone taps to go into the app (Consult now,
 * Create account…). One anonymous visitor id is kept in a cookie on .vyasaa.com, so the
 * app (app.vyasaa.com) sees the same visitor and a visit can be followed to a sign-up.
 * No names, no forms, nothing typed is read. Links are never delayed or changed.
 * The source rules match the app's src/lib/analytics.ts — keep the two in step.
 */
(function () {
  try {
    if (navigator.globalPrivacyControl) return; // the browser asks not to be tracked
    var onVyasa = /(^|\.)vyasaa\.com$/.test(location.hostname);
    var ID = /^[A-Za-z0-9_-]{6,40}$/;

    function readCookie(n) {
      var m = document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    }
    function writeCookie(n, v, maxAge) {
      document.cookie = n + '=' + encodeURIComponent(v) + '; path=/; max-age=' + maxAge + '; samesite=lax' +
        (onVyasa ? '; domain=.vyasaa.com' : '') + (location.protocol === 'https:' ? '; secure' : '');
    }

    var vid = readCookie('vy_vid');
    if (!ID.test(vid)) vid = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    writeCookie('vy_vid', vid, 395 * 86400);

    var sid = '';
    try {
      sid = sessionStorage.getItem('vyasa_sid') || '';
      if (!sid) { sid = 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); sessionStorage.setItem('vyasa_sid', sid); }
    } catch (e) { sid = 's_anon'; }

    function sourceName(raw) {
      var s = String(raw || '').toLowerCase().trim();
      if (!s) return '';
      if (/^(fb|facebook)/.test(s)) return 'Facebook';
      if (/^(ig|insta)/.test(s)) return 'Instagram';
      if (/^(wa|whatsapp)/.test(s)) return 'WhatsApp';
      if (/google/.test(s)) return 'Google';
      if (/youtube|^yt$/.test(s)) return 'YouTube';
      if (/linkedin|^lnkd/.test(s)) return 'LinkedIn';
      if (/^(x|twitter|t\.co)$/.test(s)) return 'X (Twitter)';
      if (/bing/.test(s)) return 'Bing';
      if (/^(email|e-mail|mail|newsletter|brevo|gmail)/.test(s)) return 'Email';
      if (s === 'sms') return 'SMS';
      if (/^(doctor|dr)$/.test(s)) return "Doctor's link";
      return s.slice(0, 40);
    }

    function sourceFromHere() {
      var q = new URLSearchParams(location.search);
      var campaign = (q.get('utm_campaign') || '').slice(0, 80);
      var utm = q.get('utm_source');
      if (utm) return { source: sourceName(utm) + (/cpc|ppc|paid|^ads?$/i.test(q.get('utm_medium') || '') ? ' ads' : ''), campaign: campaign };
      var ua = navigator.userAgent, host = '';
      if (q.get('gclid')) return { source: 'Google ads', campaign: campaign };
      try { host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; } catch (e) { host = ''; }
      if (q.get('fbclid')) return { source: /instagram/.test(host) || /Instagram/.test(ua) ? 'Instagram' : 'Facebook', campaign: campaign };
      if (host && !/(^|\.)vyasaa\.com$|\.pages\.dev$|^localhost$|^127\.0\.0\.1$/.test(host)) {
        if (/(^|\.)google\./.test(host) || host === 'com.google.android.googlequicksearchbox') return { source: 'Google', campaign: campaign };
        if (/(^|\.)(facebook|fb)\.com$/.test(host)) return { source: 'Facebook', campaign: campaign };
        if (/instagram\.com$/.test(host)) return { source: 'Instagram', campaign: campaign };
        if (/whatsapp\.com$|^wa\.me$/.test(host)) return { source: 'WhatsApp', campaign: campaign };
        if (/youtube\.com$|^youtu\.be$/.test(host)) return { source: 'YouTube', campaign: campaign };
        if (/linkedin\.com$|^lnkd\.in$/.test(host)) return { source: 'LinkedIn', campaign: campaign };
        if (/^(t\.co|twitter\.com|x\.com)$/.test(host)) return { source: 'X (Twitter)', campaign: campaign };
        if (/bing\.com$/.test(host)) return { source: 'Bing', campaign: campaign };
        if (host === 'com.google.android.gm' || /mail\./.test(host)) return { source: 'Email', campaign: campaign };
        return { source: host.slice(0, 60), campaign: campaign };
      }
      if (!host && /Instagram/.test(ua)) return { source: 'Instagram', campaign: campaign };
      if (!host && /FBAN|FBAV|FB_IAB/.test(ua)) return { source: 'Facebook', campaign: campaign };
      return { source: '', campaign: campaign };
    }

    var here = sourceFromHere(), kept = readCookie('vy_ss').split('|');
    var src = here.source ? here : kept[0] ? { source: kept[0], campaign: kept[1] || '' } : { source: 'Direct', campaign: '' };
    writeCookie('vy_ss', src.source + '|' + src.campaign, 1800);

    function send(type, meta) {
      var body = JSON.stringify({ events: [{
        event_type: type, path: location.pathname, session_id: sid, visitor_id: vid,
        source: src.source, campaign: src.campaign || undefined, site: 'web', metadata: meta || {},
      }] });
      try { if (navigator.sendBeacon && navigator.sendBeacon('/api/v', new Blob([body], { type: 'text/plain' }))) return; } catch (e) { /* fall back */ }
      try { fetch('/api/v', { method: 'POST', body: body, keepalive: true, headers: { 'content-type': 'text/plain' } }); } catch (e) { /* never matters */ }
    }

    send('web_view', document.referrer ? { from: (function () { try { return new URL(document.referrer).hostname; } catch (e) { return ''; } })() } : {});

    // Which way into the app someone took. Only the address of the link is read.
    function kindOf(url) {
      var p = url.pathname;
      if (p.indexOf('/patient/ask') === 0) return url.searchParams.get('mode') === 'video' ? 'video' : 'consult';
      if (p === '/signup/patient') return 'patient_signup';
      if (p === '/register') return 'doctor_signup';
      if (p === '/org-register') return 'clinic_signup';
      if (p === '/signup/pharmacy') return 'pharmacy_signup';
      if (p === '/signup/lab') return 'lab_signup';
      if (p.indexOf('/login') === 0) return 'signin';
      if (p.indexOf('/dr/') === 0) return 'doctor';
      if (p === '/find' || p.indexOf('/doctors-in/') === 0 || p.indexOf('/specialists/') === 0) return 'find';
      return '';
    }
    document.addEventListener('click', function (e) {
      try {
        var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!a) return;
        var url = new URL(a.getAttribute('href'), location.href);
        var app = url.hostname === 'app.vyasaa.com';
        if (!app && url.hostname !== location.hostname) return;
        var kind = kindOf(url);
        if (!kind && !app) return;
        send('web_tap', { kind: kind || 'app', to: url.pathname.slice(0, 80), label: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) });
      } catch (err) { /* never matters */ }
    }, true);
    // The homepage "What's troubling you?" box is a form, not a link: note that it was used,
    // never what was typed.
    document.addEventListener('submit', function (e) {
      try {
        var f = e.target;
        var url = new URL(f.getAttribute('action') || '', location.href);
        if (url.hostname !== 'app.vyasaa.com') return;
        var kind = kindOf(url);
        if (kind) send('web_tap', { kind: kind, to: url.pathname.slice(0, 80), label: 'Problem box' });
      } catch (err) { /* never matters */ }
    }, true);
  } catch (e) { /* tracking must never break the page */ }
})();
