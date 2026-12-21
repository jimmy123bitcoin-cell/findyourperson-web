// First-party, cookie-less website counters (owner-approved 2026-11-24;
// referral source + campaign tag owner-approved 2026-12-21).
//
// Sends ONLY: the event name, the page path, for store clicks which store
// (apple | play) or for code copies which code, and two attribution fields:
//   source — where the visit came from, reduced HERE, in the browser, to one
//            fixed bucket (none | internal | facebook | instagram | google |
//            bing | doesmypersonexist | other). The referring address itself
//            never leaves the browser.
//   src    — the ?src= tag of the link that opened this page (lowercase
//            letters, digits, hyphens, max 40), e.g. ?src=fbg-homestead-1203.
//            Nothing else from the address is read.
// No cookies, no storage, no device or visitor id, no third parties. The
// database function (log_web_event) rejects anything else.
//
// Events:  page_view (on load) · store_click (App Store / Google Play badge)
//          code_copy (fired by founding.js via window.fypTrack)
// Report:  my-person repo → `npm run growth -- web`
// Test:    node _landing/test-analytics.mjs
(function () {
  var URL_ = 'https://orwhyzrlzxpltlyuteii.supabase.co/rest/v1/rpc/log_web_event';
  var KEY = 'sb_publishable_ilPJgpt_roB96iuOYJxz-Q_KcJIDgLw'; // public client key (also in every app install)
  if (!window.fetch) { window.fypTrack = function () {}; return; }

  var page = (location.pathname || '/').toLowerCase().replace(/\.html$/, '').replace(/\/index$/, '/') || '/';

  // Referrer → bucket. Browsers normally send only the referring site's
  // origin; Android apps appear as android-app://<package>.
  function sourceBucket(ref) {
    if (!ref) return 'none';
    var h = '';
    try { h = new URL(ref).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return 'other'; }
    if (!h) return 'other';
    var own = (location.hostname || '').toLowerCase().replace(/^www\./, '');
    if (h === own || /(^|\.)findyourperson\.app$/.test(h)) return 'internal';
    if (/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(h) || h === 'com.facebook.katana' || h === 'com.facebook.orca') return 'facebook';
    if (/(^|\.)instagram\.com$/.test(h) || h === 'com.instagram.android') return 'instagram';
    if (/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(h) || h === 'com.google.android.googlequicksearchbox') return 'google';
    if (/(^|\.)bing\.com$/.test(h)) return 'bing';
    if (/(^|\.)(doesmypersonexist\.com|personexists\.com)$/.test(h) || h === 'findyourperson-exists.vercel.app') return 'doesmypersonexist';
    return 'other';
  }

  function srcTag() {
    try {
      var v = new URLSearchParams(location.search || '').get('src');
      v = v ? v.trim().toLowerCase() : '';
      return /^[a-z0-9-]{1,40}$/.test(v) ? v : null;
    } catch (e) { return null; }
  }

  var source = sourceBucket(document.referrer);
  var src = srcTag();

  function track(event, detail) {
    try {
      fetch(URL_, {
        method: 'POST',
        headers: { 'apikey': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_event: event, p_page: page, p_detail: detail || null, p_source: source, p_src: src }),
        credentials: 'omit',
        keepalive: true, // still delivered when the click navigates away
        referrerPolicy: 'no-referrer'
      }).catch(function () {});
    } catch (e) { /* a counter must never break the page */ }
  }
  window.fypTrack = track;

  track('page_view');

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a.store-badge') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href.indexOf('apps.apple.com') !== -1) track('store_click', 'apple');
    else if (href.indexOf('play.google.com') !== -1) track('store_click', 'play');
  }, true);
})();
