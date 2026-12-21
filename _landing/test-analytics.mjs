// Tests analytics.js (the website counters) by running the REAL file in a
// stub browser and inspecting exactly what it would send.
// Run: node _landing/test-analytics.mjs   (zero dependencies)
//
// What it pins (owner-approved 2026-12-21, Open Item 34 #4):
//  - the referrer is reduced to a fixed bucket IN THE BROWSER; the referring
//    address never appears in what is sent
//  - only a validated ?src= tag is read from the address; nothing else
//  - the request body has exactly the five allowed keys
//  - store clicks and code copies carry the same source/src as the page view
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, '..', 'analytics.js'), 'utf8');

function run({ href = 'https://findyourperson.app/homesteaders', referrer = '' } = {}) {
  const sent = [];
  let clickHandler = null;
  const u = new URL(href);
  const window = {};
  const ctx = {
    window,
    location: { pathname: u.pathname, search: u.search, hostname: u.hostname, href },
    document: {
      referrer,
      addEventListener: (type, fn) => { if (type === 'click') clickHandler = fn; },
    },
    URL, URLSearchParams, JSON,
    fetch: (url, opts) => { sent.push({ url, opts, body: JSON.parse(opts.body) }); return Promise.resolve(); },
  };
  window.fetch = ctx.fetch;
  vm.runInNewContext(code, ctx);
  const click = (href) => clickHandler({ target: { closest: () => ({ getAttribute: () => href }) } });
  return { sent, window, click };
}

let failures = 0;
function check(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) console.log(`  ✅ ${label}`);
  else { failures++; console.log(`  ❌ ${label}\n     expected ${e}\n     got      ${a}`); }
}
const bucket = (referrer) => run({ referrer }).sent[0].body.p_source;
const tag = (href) => run({ href }).sent[0].body.p_src;

console.log('referrer → bucket');
check('no referrer (typed, app, email, text message) → none', bucket(''), 'none');
check('own site, with and without www → internal',
  [bucket('https://findyourperson.app/'), bucket('https://www.findyourperson.app/founding')], ['internal', 'internal']);
check('Facebook link shim (desktop, mobile), m., fb.me, Messenger, FB Android app → facebook',
  ['https://l.facebook.com/', 'https://lm.facebook.com/', 'https://m.facebook.com/', 'https://fb.me/', 'https://www.messenger.com/', 'android-app://com.facebook.katana/'].map(bucket),
  ['facebook', 'facebook', 'facebook', 'facebook', 'facebook', 'facebook']);
check('Instagram link shim + Android app → instagram',
  ['https://l.instagram.com/', 'https://www.instagram.com/', 'android-app://com.instagram.android/'].map(bucket), ['instagram', 'instagram', 'instagram']);
check('Google search (com, co.uk, com.au, Android search app) → google',
  ['https://www.google.com/', 'https://www.google.co.uk/', 'https://google.com.au/', 'android-app://com.google.android.googlequicksearchbox/'].map(bucket),
  ['google', 'google', 'google', 'google']);
check('Bing → bing', bucket('https://www.bing.com/'), 'bing');
check('DoesMyPersonExist.com + its redirecting domains → doesmypersonexist',
  ['https://doesmypersonexist.com/', 'https://www.personexists.com/', 'https://findyourperson-exists.vercel.app/'].map(bucket),
  ['doesmypersonexist', 'doesmypersonexist', 'doesmypersonexist']);
check('look-alikes are NOT matched → other',
  ['https://notfacebook.com/', 'https://facebook.com.evil.example/', 'https://googleusercontent.com/', 'https://mybing.com/', 'https://findyourperson.app.evil.example/'].map(bucket),
  ['other', 'other', 'other', 'other', 'other']);
check('Gmail app / anything else → other', ['android-app://com.google.android.gm/', 'https://www.reddit.com/'].map(bucket), ['other', 'other']);
check('unparseable referrer → other', bucket('not a url'), 'other');

console.log('?src= tag');
check('valid tag kept', tag('https://findyourperson.app/homesteaders?src=fbg-homestead-1203'), 'fbg-homestead-1203');
check('uppercase / surrounding space normalised', tag('https://findyourperson.app/?src=%20FBG-Homestead-1203%20'), 'fbg-homestead-1203');
check('no tag → null', tag('https://findyourperson.app/'), null);
check('disallowed characters → dropped (null), not cleaned',
  ['?src=a_b', '?src=a.b', '?src=a%40b.com', '?src=a%20b', '?src='].map((q) => tag('https://findyourperson.app/' + q)),
  [null, null, null, null, null]);
check('41 characters → dropped; 40 kept',
  [tag('https://findyourperson.app/?src=' + 'a'.repeat(41)), tag('https://findyourperson.app/?src=' + 'a'.repeat(40))],
  [null, 'a'.repeat(40)]);
check('other query parameters are never read',
  run({ href: 'https://findyourperson.app/?email=x%40y.com&utm_source=fb&src=ok' }).sent[0].body.p_src, 'ok');

console.log('what is sent');
{
  const ref = 'https://l.facebook.com/l.php?u=https%3A%2F%2Ffindyourperson.app%2Fsecret-path&h=AT0';
  const { sent, window, click } = run({ href: 'https://findyourperson.app/homesteaders?src=fbg-x&email=a%40b.com', referrer: ref });
  check('page view body: exactly the five allowed keys and values', sent[0].body,
    { p_event: 'page_view', p_page: '/homesteaders', p_detail: null, p_source: 'facebook', p_src: 'fbg-x' });
  const raw = sent[0].opts.body;
  check('nothing from the referring address or other parameters appears in the request',
    ['l.facebook', 'l.php', 'secret-path', 'AT0', 'a@b.com', 'email'].filter((s) => raw.includes(s)), []);
  check('no cookies sent, no referrer sent with the request', [sent[0].opts.credentials, sent[0].opts.referrerPolicy], ['omit', 'no-referrer']);
  click('https://apps.apple.com/app/apple-store/id6770636823?pt=128898873&ct=Homesteaders&mt=8');
  click('https://play.google.com/store/apps/details?id=com.myperson');
  window.fypTrack('code_copy', 'HOMESTEAD');
  check('store clicks + code copy carry the same source/src',
    sent.slice(1).map((s) => s.body),
    [
      { p_event: 'store_click', p_page: '/homesteaders', p_detail: 'apple', p_source: 'facebook', p_src: 'fbg-x' },
      { p_event: 'store_click', p_page: '/homesteaders', p_detail: 'play', p_source: 'facebook', p_src: 'fbg-x' },
      { p_event: 'code_copy', p_page: '/homesteaders', p_detail: 'HOMESTEAD', p_source: 'facebook', p_src: 'fbg-x' },
    ]);
}
check('page normalisation unchanged (/index.html → /, .html stripped)',
  [run({ href: 'https://findyourperson.app/index.html' }).sent[0].body.p_page, run({ href: 'https://findyourperson.app/Founding.html' }).sent[0].body.p_page],
  ['/', '/founding']);

console.log(failures ? `\n${failures} FAILED` : '\nAll analytics.js checks passed.');
process.exit(failures ? 1 : 0);
