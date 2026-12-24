// Build the Singapore · KL · Bali guide in two editions:
//   node src/sea/build.mjs           both:  index.html (travellers)  +  guide.html (guide / organiser)
//   node src/sea/build.mjs tourist   index.html only
//   node src/sea/build.mjs guide     guide.html only
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenes, seaMap, nsInset } from './scenes.mjs';
import { SHARED_DEFS } from '../art.mjs';
import * as C from './content.mjs';
import { PHOTOS } from './photos.mjs';
import { cssCompat } from './compat.mjs';
import { ico, food } from '../icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const EDITION = process.argv[2];
if (!EDITION) {
  // each edition is built in its own process: the photo/cover registries are module-level state
  for (const e of ['tourist', 'guide']) execFileSync(process.execPath, [fileURLToPath(import.meta.url), e], { stdio: 'inherit' });
  process.exit(0);
}
if (!['tourist', 'guide'].includes(EDITION)) throw new Error('usage: node src/sea/build.mjs [tourist|guide]');
// The guide edition is the full planning document (assumptions, booking steps + e-mail templates, wedding scoring, countdown, sources).
// The traveller edition keeps only what the 7 people need on the road.
const GUIDE = EDITION === 'guide';
const root = path.join(here, '..');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

/* Chinese typography: ASCII punctuation in running text → full-width (keep 1,000 and 16:00; skip <pre>).
   Marks are converted when Chinese text is near (12 characters, looking across inline tags); ( ) are converted as a PAIR so
   "(Bandar Enstek)" never ends up as "(Bandar Enstek）"; brand names such as "NOW!" are left alone. */
const FW = { ',': '，', ';': '；', ':': '：', '?': '？', '!': '！', '(': '（', ')': '）' };
const CJK = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;
const near = (str, i, from, to) => CJK.test(str.slice(Math.max(0, i - from), i + to));
function fwText(t) {
  t = t.replace(/&(#?\w+);/g, '\u0001$1\u0002');
  // parentheses first, as pairs: convert both when Chinese text is inside or within 12 characters of either end
  t = t.replace(/\(([^()]*)\)/g, (m, inner, i, str) => (CJK.test(inner) || near(str, i, 12, 0) || near(str, i + m.length, 0, 13) ? `（${inner}）` : m));
  t = t.replace(/[,;:?!]/g, (c, i, str) => {
    if ((c === ',' || c === ':') && /\d/.test(str[i - 1] || '') && /\d/.test(str[i + 1] || '')) return c;
    if (c === '!' && /NOW$/.test(str.slice(Math.max(0, i - 3), i))) return c;
    if (c === ',' && /[A-Za-z0-9)]\s*$/.test(str.slice(Math.max(0, i - 3), i)) && /^\s*[A-Za-z(]/.test(str.slice(i + 1, i + 4))) return c; // "Kuala Lumpur, Sultan ..." (English)
    return near(str, i, 12, 13) ? FW[c] : c;
  });
  // stray single parentheses: same rule as before
  t = t.replace(/[()]/g, (c, i, str) => (near(str, i, 12, 13) ? FW[c] : c));
  return t.replace(/\u0001(#?\w+)\u0002/g, '&$1;');
}
// text nodes are normalised together with the tags replaced by a neutral placeholder, so "<b>同一天</b>:Epsom" counts as Chinese next to the colon
const fwHtml = (h) => {
  const parts = h.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<pre[\s\S]*?<\/pre>|<[^>]*>)/);
  const tags = [];
  const joined = parts.map((p, i) => (i % 2 ? (tags.push(p), '\uE000') : p)).join('');
  let k = 0;
  return fwText(joined).replace(/\uE000/g, () => tags[k++]);
};
// phone numbers and e-mail addresses become tel: / mailto: links (iOS auto-detection is switched off on purpose)
const linkify = (h) => h.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<pre[\s\S]*?<\/pre>|<a [\s\S]*?<\/a>|<[^>]*>)/).map((p, i) => (i % 2 ? p : p
  .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => (m === 'admissions@epsomschool.com' ? m : `<a href="mailto:${m}">${m}</a>`)) // that address is the outdated one: no link
  .replace(/\+60 ?\d{1,2} ?\d{3,4} ?\d{3,4}/g, (m) => { const n = m.replace(/\s/g, ''); return n === '+60162267831' ? `<a href="https://wa.me/60162267831" target="_blank" rel="noopener noreferrer">${m}</a>` : `<a href="tel:${n}">${m}</a>`; })
  .replace(/(?<![\w@./-])(matrixschools\.edu\.my\/[\w/-]*|ktj\.edu\.my|imigresen-online\.imi\.gov\.my\/mdac\/main|eservices\.ica\.gov\.sg\/sgarrivalcard\/?|evisa\.imigrasi\.go\.id|allindonesia\.imigrasi\.go\.id|lovebali\.baliprov\.go\.id)(?![\w@-])/g, (m) => `<a href="https://${m}" target="_blank" rel="noopener noreferrer">${m}</a>`))).join('');
const fwJs = (j) => j.replace(/'([^'\\\n]*[一-鿿][^'\\\n]*)'/g, (m, a) => `'${fwText(a)}'`);
const js = fwJs(fs.readFileSync(path.join(root, 'app.js'), 'utf8')) + '\n' + fwJs(fs.readFileSync(path.join(here, 'app-sea.js'), 'utf8'));

let uidN = 0;
const scene = (key, ...a) => {
  const fn = scenes[key];
  if (!fn) throw new Error('scene ' + key);
  return fn(`u${uidN++}-`, ...a);
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---------- real photos (credits live in the collapsed box at the end of the page) ---------- */
// Card covers are embedded in the page itself (one CSS class per photo, base64, written once and reused by every card that
// shows it), so a cover never depends on stacking order, lazy loading, image URLs or JS timing.
// The gallery photos inside the expanded cards use the same classes: the built page is fully self-contained (no image files needed).
// Card covers are the hand-drawn illustrations; the real photos are shown inside the card once it is opened (the cover's photo is the
// first picture of the card's gallery). Set to true to put the photo on the cover again.
const PHOTO_COVERS = false;
const usedPhotos = new Set();
const ph = (k) => (k && PHOTOS[k] && fs.existsSync(path.join(root, '..', 'images', 'sea', PHOTOS[k].file)) ? PHOTOS[k] : null);
const phSrc = (p) => `images/sea/${p.file}`;
const phCredit = (p) => `照片:${esc(p.alt)} · ${esc(p.author)} · <a href="${esc(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.license)}</a>(${esc(p.from || 'Wikimedia Commons')})`;
const coverCss = new Map();
function coverClass(k) {
  if (!coverCss.has(k)) {
    const small = path.join(root, '..', 'images', 'sea', 'cover', PHOTOS[k].file);
    const file = fs.existsSync(small) ? small : path.join(root, '..', 'images', 'sea', PHOTOS[k].file);
    coverCss.set(k, `.pg-${k}{background-image:url(data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')})}`);
  }
  return `pg-${k}`;
}
function phBanner(k) {
  const p = ph(k);
  if (!p) return '';
  usedPhotos.add(k);
  return `<span class="photo ${coverClass(k)}" aria-hidden="true"></span>`;
}
function phGallery(keys = []) {
  const figs = [...new Set(keys.filter(Boolean))].map((k) => {
    const p = ph(k);
    if (!p) return '';
    usedPhotos.add(k);
    return `<figure class="ph"><span class="ph-img ${coverClass(k)}" role="button" tabindex="0" aria-label="${esc(p.alt)}(点击放大)"></span><figcaption>${esc(p.alt)}</figcaption></figure>`;
  }).join('');
  return figs ? `<div class="ph-row nosay">${figs}</div>` : '';
}
const capLine = (k, drawn) => {
  const p = ph(k);
  if (p && PHOTO_COVERS) return ''; // photo credits are not shown under the pictures: see the collapsed 「图片来源与版权说明」 at the end of the page
  return drawn ? `<p class="cap nosay">插图:${drawn}</p>` : '';
};
const pad2 = (n) => String(n).padStart(2, '0');
const NOW = new Date();
const STAMP = `${NOW.getFullYear()}-${pad2(NOW.getMonth() + 1)}-${pad2(NOW.getDate())} ${pad2(NOW.getHours())}:${pad2(NOW.getMinutes())}`;
const PHOTO_CSS = `
/* ---- text never pushes its box wider than the screen (a long e-mail address used to widen the whole status list; the overflow was cut off) ---- */
.st > div, .kv dt, .kv dd, .tl-x, .dday > *, .sx-main, .infobox, .card-body, .card-body > *, .sec-body, .sec-body > *, .assume > div, .need li, .wl, .ck span, .dbox { min-width: 0; }   /* incl. the scoring table box: it scrolls sideways inside .dm-wrap instead of being cut off */
.st p, .st b, .boxout, .tl-x, .kv dd, .pts li, .lead, .note, .ck span, .dbox, .need li, .wl p, .cap, .infobox, .glance p, .ch-intro, figcaption { overflow-wrap: anywhere; }
/* ---- phones / WebKit ---- */
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
button, summary, .dchip, .pill, .stab, .botnav a { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
@media (max-width: 760px) { input, select, textarea { font-size: max(16px, 1rem) !important; } } /* iOS zooms into smaller form fields */
.sea-map { display: block; width: 100%; height: auto; }
.mp-vehicle, .mp-key { pointer-events: none; }
.mp-pin { cursor: pointer; } .mp-pin:focus { outline: none; } .mp-pin:focus-visible circle { stroke: var(--gold); stroke-width: 3; }
@media (max-width: 760px) {
  .mapbox .sea-map { min-width: 760px; }                 /* keep the labels readable: the map scrolls sideways (and follows the vehicle) */
  .sea-map .mp-l { font-size: 19px; } .sea-map .mp-s, .sea-map .mp-d, .sea-map .mp-key text, .sea-map .mp-note { font-size: 13px; }
}
footer .stamp { font-size: .72rem; opacity: .6; }
details.ph-box[open] > summary small { display: none; }
.ds .nb { display: inline-block; max-width: 100%; }   /* a chunk stays on one line when it fits, wraps inside itself only when wider than the column */
.ov-t { min-width: 0; }
.ov-t .en, .hero .sub { text-wrap: balance; }
a[href^="tel:"] { white-space: nowrap; }
.totop { box-shadow: 0 0 0 2px rgba(255, 255, 255, .55), 0 4px 12px rgba(0, 0, 0, .25); }   /* visible on the dark footer too */
.tbtn { min-height: 44px; }
.dm-name { width: 7.5em; min-width: 0; }
.dmt { min-width: 600px; }
@media (pointer: coarse) { .dmt select { height: 44px; } }
.pl-r { min-width: 0; } .pl-r select { min-width: 0; max-width: 34vw; text-overflow: ellipsis; }
.ov-t .tt { text-wrap: balance; }
.mp-pin:hover circle:first-child, .mp-pin.on circle:first-child { r: 13px; }   /* the shared rule wrote "r: 13" (no unit), which browsers drop */
.fs-row button, .fs-presets button { text-align: center; }
.tbtn { min-width: 44px; }
.daysum a { display: inline-block; padding: 10px 0; }
.dmt th:first-child, .dmt td:first-child { position: sticky; left: 0; z-index: 1; background: var(--card); box-shadow: 1px 0 0 var(--rule-2); }
.dmt thead th:first-child { background: var(--paper-2); }
/* safe areas (notched phones in landscape) */
.wrap { padding-left: max(var(--gut), env(safe-area-inset-left)); padding-right: max(var(--gut), env(safe-area-inset-right)); }
.botnav { padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
.totop { right: max(14px, env(safe-area-inset-right)); }
@media (min-width: 900px) { .totop { right: 10px; bottom: 24px; } }
/* landscape phones: a compact icon-only chapter bar (the top bar has no chapter links below 900px) */
@media (orientation: landscape) and (max-height: 500px) {
  .botnav a { padding: 4px 0 3px; } .botnav .ic { width: 18px; height: 18px; }
  .botnav a span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  body { padding-bottom: calc(34px + env(safe-area-inset-bottom)); }
  .totop { bottom: calc(46px + env(safe-area-inset-bottom)); } .player { bottom: calc(44px + env(safe-area-inset-bottom)); }
}
/* touch screens: hover effects would stay "stuck" after a tap */
@media (hover: none) { .card .acc-h:hover .banner .photo { transform: none; } .dchip:hover { transform: none; } }
/* phones */
@media (max-width: 640px) {
  /* the cover grows with its text (large text sizes used to cut the title off and run it into the DAY pill) */
  .card .acc-h { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; }
  .card .acc-h > .banner { grid-area: 1 / 1 / 3 / 2; }   /* the photo spans both rows */
  .card .acc-h > .tag { position: relative; top: auto; left: auto; grid-area: 1 / 1; justify-self: start; align-self: start; margin: 14px 64px 0 14px; max-width: calc(100% - 78px); }   /* row 1: tag pills (clear of the speaker button) */
  .card .acc-h > .ov { grid-area: 2 / 1; }               /* row 2: title; tag and title can never overlap, whatever the text size */
  .pl-btns button { width: 44px; height: 44px; }
  .card .acc-h > .banner { aspect-ratio: auto; min-height: 56.25vw; }
  .card .acc-h > .ov { position: relative; inset: auto; align-self: end; padding-top: 10px; }
  /* reading player: the sentence gets its own row (it used to be squeezed to 0-90px) */
  .player { row-gap: 6px; }
  .pl-btns { grid-column: 1; grid-row: 1; } .pl-r { grid-column: 3; grid-row: 1; } .pl-txt { grid-column: 1 / -1; grid-row: 2; }
}
@media (max-width: 760px) {
  .mapbox svg.sea-map { min-width: 820px; }
  .sea-map .mp-l { font-size: 20px; } .sea-map .mp-s, .sea-map .mp-d, .sea-map .mp-key text, .sea-map .mp-note { font-size: 14px; }
  .ns-art .ns-l { font-size: 17px; } .ns-art .ns-s, .ns-art .ns-t { font-size: 15px; } .ns-art .mp-note { font-size: 13px; }
  .dmt select { height: 44px; }                      /* WebKit ignores min-height on a native select */
  .ph-credits a { display: inline-block; padding: 4px 0; }
}
@media (max-width: 480px) {
  .days-row { grid-template-columns: repeat(5, 1fr) !important; }   /* 5 + 4: chips wide enough to tap */
  .tl::before { left: calc(3.2em + 10px); }
  .tl-i { grid-template-columns: 3.2em minmax(0, 1fr); gap: 0 22px; }
  .tl-x::before { left: -17px; }
  .status-h.acc-h { flex-wrap: wrap; } .status-h .ic { order: 2; } .status-h small { order: 3; flex-basis: 100%; padding-left: 20px; }
}
@media (max-width: 480px) { .kick { letter-spacing: .12em; } }
@media (max-width: 340px) { .brand .mk { display: none; } }
/* comfortable tap targets on phones (>= 44px, or a larger invisible hit area) */
@media (max-width: 760px) {
  .ck { min-height: 44px; align-items: center; }
  .spk::after { content: ""; position: absolute; inset: -6px; }
  footer .src a { display: block; padding: 7px 0; }
  .pill { min-height: 44px; }
  .dchip { min-height: 48px; }
  .dmt select { min-height: 44px; }
}
.pace.lv1 i.on { background: var(--forest); }
.pace.lv2 i.on { background: var(--gold); }
.pace.lv3 i.on { background: var(--red); }
.lvl { display: inline-flex; align-items: center; gap: 4px; }
.lvl b { font-weight: 800; }
.lvl.lv1 b { color: var(--forest); } .lvl.lv2 b { color: var(--gold); } .lvl.lv3 b { color: var(--red); }
.banner .photo { z-index: 0; background-size: cover; background-position: center; background-repeat: no-repeat; background-color: var(--paper-2); transition: transform .8s cubic-bezier(.2, .7, .2, 1); }
.card .acc-h:hover .banner .photo { transform: scale(1.04); }
.day-meta span > span, .day-meta span > b { padding: 0; border: 0; background: none; border-radius: 0; }
/* the fixed side tabs (>= 900px wide) used to sit on top of the right edge of the content on 900–1300px screens */
@media (min-width: 900px) and (max-width: 1300px) { main .wrap, footer .wrap { padding-right: 62px; } }
.banner::after { z-index: 1; }
.ph-row { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.ph { margin: 0; background: var(--paper-2); border: 1px solid var(--rule); }
.ph .ph-img { display: block; width: 100%; height: 0; padding-bottom: 66.67%; background-size: cover; background-position: center; background-repeat: no-repeat; background-color: var(--paper-2); }
.ph figcaption { padding: 8px 10px; font-size: .72rem; line-height: 1.55; color: var(--ink-3); }
.ph figcaption a, .cap a { color: inherit; }
:root { --sp: #0a6a6e; }
:root[data-theme="dark"] { --sp: #5cd2cf; }
.tl-x b.sp, .dbox b.sp, .boxout b.sp { font-weight: 800; color: var(--sp); }
.hotel { display: grid; gap: 4px; }
.hotel .h-top { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.hotel .h-n { font-size: 1rem; color: var(--ink); }
.hotel .h-night { font-size: .74rem; font-weight: 700; color: var(--c); padding: 1px 9px; border: 1px solid color-mix(in srgb, var(--c) 45%, transparent); border-radius: 99px; }
.hotel .h-en { font-size: .8rem; color: var(--ink-3); }
.hotel .h-pts { margin: 2px 0 0; padding-left: 1.15em; }
.hotel .h-pts li { margin: 1px 0; line-height: 1.6; }
.hotel .h-addr { margin-top: 8px; padding: 8px 10px; background: var(--paper-2); border-left: 3px solid var(--c); display: grid; gap: 2px; font-size: .82rem; line-height: 1.55; }
.hotel .h-ad-l { font-size: .7rem; font-weight: 800; letter-spacing: .1em; color: var(--c); }
.hotel .h-ad { color: var(--ink); user-select: all; -webkit-user-select: all; }
.hotel .h-zh { color: var(--ink-3); }
.hotel .h-addr .pill { justify-self: start; margin-top: 4px; }
.ph .ph-img { cursor: zoom-in; }
.ph .ph-img:focus-visible { outline: 3px solid var(--c, #c0392b); outline-offset: -3px; }
.rate-reset { margin-left: 8px; padding: 2px 10px; font: inherit; font-size: .8rem; border: 1px solid var(--rule); background: var(--card); color: var(--ink-2); cursor: pointer; }
.lb { position: fixed; inset: 0; z-index: 9999; display: flex; flex-direction: column; align-items: center; justify-content: center; background: rgba(8, 8, 10, .97); -webkit-user-select: none; user-select: none; }
.lb[hidden] { display: none; }
.lb-img { flex: 1 1 auto; width: 100%; min-height: 0; background-size: contain; background-position: center; background-repeat: no-repeat; cursor: zoom-out; }
.lb-cap { flex: 0 0 auto; max-width: 52em; padding: 12px 64px 18px; font-size: .85rem; line-height: 1.6; color: #e8e8e8; text-align: center; }
.lb button { position: absolute; width: 44px; height: 44px; border-radius: 50%; background: rgba(0, 0, 0, .55); border: 1px solid rgba(255, 255, 255, .45); color: #fff; font-size: 1.5rem; line-height: 1; cursor: pointer; }
.lb button:hover, .lb button:focus-visible { background: rgba(0, 0, 0, .8); }
.lb-x { top: 12px; right: 12px; }
.lb-p, .lb-n { top: 50%; margin-top: -22px; }
.lb-p { left: 10px; }
.lb-n { right: 10px; }
.lb-n[hidden], .lb-p[hidden] { display: none; }
@media (max-width: 760px) { .lb-cap { padding: 10px 16px 16px; } .lb-p, .lb-n { top: auto; bottom: 64px; margin-top: 0; } }
footer details.ph-box { margin: 18px 0 8px; border: 1px solid color-mix(in srgb, currentColor 28%, transparent); border-radius: 10px; padding: 0 16px; max-width: 52em; }
footer details.ph-box > summary { cursor: pointer; padding: 12px 0; font-weight: 700; font-size: .92rem; list-style-position: inside; }
footer details.ph-box > summary small { font-weight: 500; opacity: .7; margin-left: 4px; }
footer details.ph-box[open] > summary { border-bottom: 1px solid color-mix(in srgb, currentColor 20%, transparent); margin-bottom: 10px; }
footer .ph-credits { margin: 6px 0 16px; padding-left: 1.2em; font-size: .78rem; line-height: 1.7; opacity: .9; }
footer .ph-credits li { margin: 2px 0; }
/* ---- guide-only collapsed PDF voucher drawers (mobile-first, 375px–430px safe) ---- */
details.pdf-box { margin-top: 12px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); padding: 0 14px; min-width: 0; max-width: 100%; box-sizing: border-box; }
details.pdf-box > summary { cursor: pointer; padding: 12px 0; min-height: 44px; font-weight: 700; font-size: .88rem; line-height: 1.5; color: var(--ink); list-style-position: inside; overflow-wrap: anywhere; }
details.pdf-box > summary .pdf-cnt { display: inline-block; margin-left: 6px; font-size: .76rem; font-weight: 600; color: var(--ink-3); }
details.pdf-box[open] > summary { border-bottom: 1px solid var(--rule-2); margin-bottom: 10px; }
.pdf-list { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 0 12px; min-width: 0; }
.pdf-grp { padding: 0 0 10px; min-width: 0; }
.pdf-grp h4 { font-size: .78rem; font-weight: 700; color: var(--ink-3); margin: 4px 0 6px; letter-spacing: .04em; }
.pdf-link, .pdf-miss { display: inline-flex; align-items: center; gap: 6px; padding: 7px 11px; min-height: 38px; max-width: 100%; min-width: 0; box-sizing: border-box; border-radius: 8px; font-size: .8rem; line-height: 1.4; text-decoration: none; overflow-wrap: anywhere; white-space: normal; }
.pdf-link { background: var(--card); border: 1px solid color-mix(in srgb, var(--c, var(--forest)) 45%, var(--rule)); color: var(--ink); font-weight: 600; transition: transform .12s, border-color .12s; }
.pdf-link:hover { border-color: var(--c, var(--forest)); transform: translateY(-1px); }
.pdf-link .pdf-tag { flex: none; font-size: .72rem; font-weight: 700; color: var(--c, var(--forest)); white-space: nowrap; }
.pdf-miss { background: transparent; border: 1px dashed var(--rule); color: var(--ink-3); }
.pdf-miss .pdf-tag { flex: none; font-size: .7rem; font-weight: 700; padding: 1px 6px; border-radius: 99px; background: var(--rule-2); color: var(--ink-2); white-space: nowrap; }
@media (max-width: 760px) {
  details.pdf-box { padding: 0 12px; }
  .pdf-link, .pdf-miss { min-height: 44px; padding: 9px 12px; font-size: .84rem; }
}
@media (max-width: 480px) {
  .pdf-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .pdf-link, .pdf-miss { width: 100%; justify-content: flex-start; }
}
`;

const spk = (target) => `<button class="spk" type="button" data-speak="${target}" aria-label="朗读这一部分" title="朗读这一部分">${ico('speaker')}</button>`;
function sec({ id, no, title, sub = '', body, open = false }) {
  return `<div class="acc sec${open ? ' open' : ''}" id="${id}">
  <h3><button class="acc-h sec-h" type="button" aria-expanded="${open}" aria-controls="${id}-b"><span class="no">${no}</span><span class="t"><span class="lbl">${title}</span>${sub ? `<small>${sub}</small>` : ''}</span>${ico('chevron', { cls: 'chev' })}</button></h3>
  ${spk(id + '-b')}
  <div class="acc-b" id="${id}-b" role="region"><div class="acc-in"><div class="sec-body">${body}</div></div></div>
</div>`;
}
// "A · B · C" → each part as a non-breaking chunk, the bullet stays at the end of the previous chunk
const nbParts = (t) => String(t).split(' · ').map((x, i, a) => `<span class="nb">${x}${i < a.length - 1 ? ' ·' : ''}</span>`).join(' ');
function card({ id, art, photo = '', badge, tags = '', title, en = '', desc = '', body }) {
  return `<article class="acc card" id="${id}">
  <h3><button class="acc-h" type="button" aria-expanded="false" aria-controls="${id}-b">
    <span class="banner">${PHOTO_COVERS ? phBanner(photo) || art : art}</span>
    <span class="tag">${tags}</span>
    <span class="ov"><span class="badge" aria-hidden="true">${badge}</span><span class="ov-t"><span class="tt lbl">${title}</span>${en ? `<span class="en nosay">${en}</span>` : ''}${desc ? `<span class="ds">${nbParts(desc)}</span>` : ''}</span>${ico('chevron', { cls: 'chev' })}</span>
  </button></h3>
  ${spk(id + '-b')}
  <div class="acc-b" id="${id}-b" role="region"><div class="acc-in"><div class="card-body">${body}</div></div></div>
</article>`;
}
const box = (cls, label, icon, html) => `<div class="boxout ${cls}"><b class="lbl">${ico(icon)}${label}</b>${html}</div>`;
const RATE = { must: ['must', '必看'], worth: ['', '值得'], opt: ['', '备选'] };
const CTRY = { SG: '新加坡', MY: '马来西亚', ID: '巴厘岛' };
const chead = (id, num, eyebrow, title, intro) => `<div class="ch-head rv"><span class="ch-num" aria-hidden="true">${num}</span><p class="eyebrow">${eyebrow}</p><h2 class="h2" id="${id}-h">${title}</h2>
    ${intro ? `<p class="ch-intro say">${intro}</p>` : ''}
    <div class="ch-tools"><button class="pill" type="button" data-expand="${id}">${ico('expand')}全部展开</button><button class="pill" type="button" data-collapse="${id}">${ico('collapse')}全部收起</button><button class="pill" type="button" data-speak-ch="${id}">${ico('speaker')}朗读本章</button></div></div>`;

/* ---------- reusable widgets ---------- */
function checklist(id, groups, label = '已确认') {
  const total = groups.reduce((a, g) => a + g.i.length, 0);
  return `<div class="ckl" data-ckl="${id}"><div class="packbar"><span>${label} <b data-n>0</b> / <span data-t>${total}</span></span><span class="bar"><i data-bar></i></span><button class="pill" type="button" data-reset>清空</button></div>
  <div class="pack">${groups.map((g, gi) => `<div class="pk"><h4>${g.g}</h4>${g.i.map((x, xi) => `<label class="ck"><input type="checkbox" data-k="${gi}-${xi}"><span>${x}</span></label>`).join('')}</div>`).join('')}</div></div>`;
}
const mail = (id, title, text) => `<div class="mailbox nosay"><div class="mb-h"><b>${ico('mail')}${title}</b><button class="pill" type="button" data-copy="${id}">${ico('copy')}复制</button></div><pre id="${id}">${esc(text)}</pre></div>`;
// intensity: three levels (轻松 / 中等 / 高强度); the data keeps a 1–5 effort score: 1–2 → 轻松, 3 → 中等, 4–5 → 高强度
const LEVELS = ['轻松', '中等', '高强度'];
const levelOf = (n) => (n <= 2 ? 1 : n === 3 ? 2 : 3);
const meter = (l) => `<span class="pace lv${l}" role="img" aria-label="强度:${LEVELS[l - 1]}">${[1, 2, 3].map((i) => `<i class="${i <= l ? 'on' : ''}"></i>`).join('')}</span>`;
const intensity = (n) => { const l = levelOf(n); return `<span class="lvl lv${l}">强度 ${meter(l)}<b>${LEVELS[l - 1]}</b></span>`; };
const kvl = (rows) => `<dl class="kvl">${rows.map(([k, v]) => `<div class="kv say"><dt class="lbl">${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

/* ---------- overview ---------- */
function glance() {
  const g = [
    ['route', 'var(--red)', '路线', C.ROUTE_NOTE.shape],
    ['clock', 'var(--gold)', '节奏', C.ROUTE_NOTE.pace],
    ['school', 'var(--blue)', '学校', GUIDE ? C.ROUTE_NOTE.schools : C.ROUTE_NOTE.schoolsT],
    ['plane', 'var(--forest)', '时区', '广州、吉隆坡、新加坡、巴厘岛都是 <b>东八区(UTC+8)</b>,所有航班都没有时差。'],
  ];
  return `<div class="glance">${g.map(([i, c, t, p]) => `<div class="gl rv" style="--g:${c}">${ico(i)}<h3>${t}</h3><p>${p}</p></div>`).join('')}</div>`;
}
function assumptions() {
  const body = `<div class="assume">
    <div><h4 class="mini">我先按这些默认假设来排(不对请告诉我)</h4>${kvl(C.ASSUME)}</div>
    <div><h4 class="mini">还需要你告诉我</h4><ol class="need say">${C.PENDING.map((t) => `<li>${t}</li>`).join('')}</ol></div></div>`;
  return sec({ id: 'p-assume', no: '必读', title: '计划假设与待确认', sub: '请先看这一块', body, open: true });
}
function status() {
  const list = GUIDE ? C.STATUS : C.STATUS.filter((s) => s.tourist);
  const items = list.map((s) => `<div class="st ${s.k}">${ico(s.k === 'warn' ? 'warn' : s.k === 'ok' ? 'check' : 'info')}<div><b>${s.t}</b><p>${s.d}</p></div></div>`).join('');
  return `<div class="status acc open" id="status">
  <button class="status-h acc-h" type="button" aria-expanded="true" aria-controls="status-b"><span class="dot"></span>${GUIDE ? '最新状态与提醒' : '出行提醒'}<small>截至 ${C.META.cn} · ${list.length} 条</small>${ico('chevron')}</button>
  <div class="acc-b" id="status-b"><div class="acc-in"><div class="st-list">${items}</div></div></div>
</div>`;
}
function mapSection() {
  const m = seaMap();
  const CHIP = ['广州', '抵吉隆坡', '老城', '探校', '飞新加坡', '飞巴厘岛', '考察', '日落', '返程'];
  const chips = C.DAYS.map((d) => `<button class="dchip" type="button" data-day="${d.n}" data-title="${fwText(d.title)}" data-sub="${fwText(d.sub)}" data-move="${fwText(d.move)}" data-d="${fwText(d.d)}" aria-label="第 ${d.n} 天:${d.title}"><b>${d.n}</b><span>${CHIP[d.n - 1]}</span></button>`).join('');
  return `<section class="block wrap" id="map" aria-labelledby="map-h" style="padding-top:clamp(28px,5vw,56px)">
  <div class="rv"><p class="eyebrow" style="--c:var(--gold)">路线总览</p><h2 class="h2" id="map-h" style="margin:6px 0 18px">一张图看完 9 天</h2></div>
  <div class="mapbox rv" id="mapbox">${m.svg}</div><p class="map-hint">地图可左右滑动。</p>
  <div class="days-row rv" role="group" aria-label="选择第几天" style="grid-template-columns:repeat(${C.DAYS.length},1fr)">${chips}</div>
  <div class="daysum" id="daysum" aria-live="polite"><h4>点上面的数字,看这一天怎么走</h4><p>飞行日先是<b>飞机</b>(第 1、2、5、6 天),落地后换成<b>小车</b>;在地面的日子一直是小车(第 3 天吉隆坡市区、第 4 天探校往返、第 7–8 天巴厘岛)。第 9 天返程。也可以点地图上的圆点。</p></div>
</section>`;
}

/* ---------- 01 overview of the three places ---------- */
function chCulture() {
  const stats = C.STATS.map((s) => `<div class="stat rv say"><div class="n lbl">${s.t}</div><div class="l lbl">${s.l}</div><div class="s">${s.s}</div></div>`).join('');
  const tabs = ['my', 'sg', 'id'].map((k) => [k, C.COUNTRIES[k]]); // route order: KL → Singapore → Bali
  const ctr = `<div data-tabs><div class="seg" role="tablist" aria-label="选择国家">${tabs.map(([k, v], i) => `<button role="tab" aria-selected="${i === 0}" data-tab="${k}">${v.n}</button>`).join('')}</div>
    ${tabs.map(([k, v], i) => `<div class="panel prov" data-panel="${k}"${i ? ' hidden' : ''} style="margin-top:16px"><div class="pic">${scene(v.scene)}</div><table class="cmp"><caption class="sr">${v.n}</caption>${v.rows.map(([a, b]) => `<tr><th scope="row" class="lbl">${a}</th><td>${b}</td></tr>`).join('')}</table></div>`).join('')}</div>`;
  const flips = `<div class="flips">${C.CULTURE.map((c) => `<button class="flip rv say" type="button" aria-pressed="false"><span class="flip-in"><span class="fc f">${ico(c.ico)}<span class="k lbl">${c.k}</span><span class="s">${c.s}</span><span class="hint nosay">点击翻面 ↻</span></span><span class="fc b">${c.back.map((t) => `<span class="bp">${t}</span>`).join('')}</span></span></button>`).join('')}</div>`;
  const foods = `<div class="foods">${C.FOODS.map((f) => `<div class="food rv">${food(f.i)}<div><h4>${f.n}<span class="${f.w.toLowerCase()}">${{ SG: '新加坡', MY: '马来西亚', ID: '巴厘岛' }[f.w]}</span></h4><p>${f.d}</p></div></div>`).join('')}</div><p class="note say" style="margin-top:14px">${C.FOOD_NOTE}</p>`;
  const manners = `<dl class="manners">${C.MANNERS.map(([k, v]) => `<div class="kv say"><dt class="lbl">${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  <div class="calcs" style="margin-top:6px">${cur3()}</div>`;
  return `<section class="block wrap ch-culture" id="culture" aria-labelledby="culture-h">
  ${chead('culture', '01', '第一部分 · 三地速览', '三地速览', '先花十分钟,把三个地方的钱、电、规矩和入境要求弄清楚。后面的行程会好懂很多。')}
  <div class="stats rv" style="margin-bottom:18px">${stats}</div>
  ${sec({ id: 'c-ctry', no: '1.1', title: '三个国家一页看', sub: '点标签切换', body: ctr, open: true })}
  ${sec({ id: 'c-cul', no: '1.2', title: '六个文化关键词', sub: '点卡片翻面', body: flips })}
  ${sec({ id: 'c-food', no: '1.3', title: '吃什么', sub: '十样值得一试的味道', body: foods })}
  ${sec({ id: 'c-man', no: '1.4', title: '钱、电、网、水与急救', sub: '含三种货币换算器', body: manners })}
</section>`;
}
function cur3() {
  return `<div class="calc" id="cur3"><h4>${ico('wallet')}三种货币换算</h4>
  <div class="fld"><label for="r-sgd">1 新加坡元 = ? 人民币</label><input id="r-sgd" type="number" inputmode="decimal" step="0.001" min="0" placeholder="当天汇率" data-def="5.5"></div>
  <div class="fld"><label for="r-myr">1 马来西亚林吉特 = ? 人民币</label><input id="r-myr" type="number" inputmode="decimal" step="0.001" min="0" placeholder="当天汇率" data-def="1.7"></div>
  <div class="fld"><label for="r-idr">1 万印尼盾 = ? 人民币</label><input id="r-idr" type="number" inputmode="decimal" step="0.001" min="0" placeholder="当天汇率" data-def="4.2"></div>
  <div class="fld"><label>选择币种</label><div class="chipsel" id="c3-cur"><button type="button" class="on" data-c="sgd">新元(SGD)</button><button type="button" data-c="myr">令吉(MYR)</button><button type="button" data-c="idr">印尼盾(IDR)</button></div></div>
  <div class="fld"><label for="c3-loc" id="c3-lab">新加坡元</label><input id="c3-loc" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0"></div>
  <div class="fld"><label for="c3-cny">人民币</label><input id="c3-cny" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0"></div>
  <p class="note">已内置一组<b>约数汇率</b>(1 新元 ≈ 5.5 元、1 令吉 ≈ 1.7 元、1 万印尼盾 ≈ 4.2 元人民币),可能已过时,只够估个大概。出发前查银行或支付软件的实时汇率,改上面的格子即可,下次打开会记住。<button type="button" class="rate-reset" id="r-reset">恢复内置汇率</button></p></div>`;
}

/* ---------- 02 route + sights ---------- */
// attraction names inside a day card: bold + highlight colour (an existing <b>name</b> keeps its place, it only gets the class)
const SIGHT_NAMES = ['麦士威熟食中心', '发现购物中心', 'GWK 文化公园', '鱼尾狮公园', '牛车水', '阿丽拉乌鲁瓦图别墅酒店', '阿德科特马特里克斯学校', '吉隆坡飞禽公园', '蒂尔塔乌鲁瓦图', '阿丽拉乌鲁瓦图', '端姑嘉化学院', '爱普森学院', '滨海湾花园', '滨海湾金沙', '光影水舞秀', '乌鲁瓦图寺', '金巴兰海滩', '占美清真寺', '城中城公园', '柏威年广场', '阳光广场', '中央艺术坊', '独立广场', '星耀樟宜', '擎天树', '云雾林', '老巴刹', '茨厂街', '亚罗街', '湖滨公园', '黑风洞', '双子塔', '克差舞', '花穹'];
const SIGHT_RE = new RegExp(SIGHT_NAMES.join('|'), 'g');
const hlSights = (html) => String(html).replace(/(<b[^>]*>)([^<]*)(<\/b>)|(<[^>]+>)|([^<]+)/g, (m, o, inner, c, tag, text) => {
  if (o) return SIGHT_NAMES.includes(inner) ? `<b class="sp">${inner}</b>` : m;
  if (tag) return m;
  return text.replace(SIGHT_RE, (n) => `<b class="sp">${n}</b>`);
});
// hotel box: name + night count, a few short lines, the address to show the driver (with a copy button)
let stayN = 0;
function stayBox(d) {
  const h = d.stay;
  const id = `addr-${d.n}-${stayN++}`;
  return `<div class="hotel"><div class="h-top"><b class="h-n">${h.name}</b>${h.night ? `<span class="h-night">${h.night}</span>` : ''}</div>${h.en ? `<div class="h-en">${h.en}</div>` : ''}
  <ul class="h-pts">${h.pts.map((x) => `<li>${x}</li>`).join('')}</ul>
  ${h.addr ? `<div class="h-addr nosay"><span class="h-ad-l">给司机看的地址</span><span class="h-ad" id="${id}" lang="en">${h.addr}</span><span class="h-zh">${h.zh}</span><button class="pill" type="button" data-copy="${id}">${ico('copy')}复制地址</button></div>` : ''}</div>`;
}
function pdfPill(it) {
  if (it.file) {
    return `<a class="pdf-link" href="/my-trip/pdfs/${esc(it.file)}" target="_blank" rel="noopener"><span class="pdf-tag">📄 PDF</span><span>${esc(it.label)}</span></a>`;
  }
  return `<span class="pdf-miss"${it.why ? ` title="${esc(it.why)}"` : ''}><span class="pdf-tag">暂缺</span><span>${esc(it.label)}${it.why ? `（${esc(it.why)}）` : ''}</span></span>`;
}
function dayPdfBox(n) {
  if (!GUIDE) return '';
  const items = C.DAY_PDFS[n];
  if (!items || !items.length) return '';
  const have = items.filter((x) => x.file).length;
  const miss = items.length - have;
  const cnt = [have ? `${have} 份已备` : '', miss ? `${miss} 项暂缺` : ''].filter(Boolean).join(' · ');
  return `<details class="pdf-box nosay"><summary><span>📄 本日订单凭证 PDF</span><span class="pdf-cnt">${cnt}（点击展开）</span></summary><div class="pdf-list">${items.map(pdfPill).join('')}</div></details>`;
}
function allPdfBox() {
  if (!GUIDE) return '';
  const all = C.ALL_PDF_GROUPS.flatMap((g) => g.items);
  const have = all.filter((x) => x.file).length;
  const miss = all.length - have;
  const body = C.ALL_PDF_GROUPS.map((g) => `<div class="pdf-grp"><h4>${esc(g.g)}</h4><div class="pdf-list">${g.items.map(pdfPill).join('')}</div></div>`).join('');
  return `<details class="pdf-box nosay" id="pdf-all"><summary><span>📄 全部东南亚段订单 PDF 凭证</span><span class="pdf-cnt">${have} 份已备 · ${miss} 项暂缺（点击展开）</span></summary>${body}</details>`;
}
function dayBody(d) {
  return `<div class="dday">
  ${capLine(d.photo, '')}
  <div class="day-meta"><span>${ico('cal')}${d.d}</span><span>${ico('pin')}${d.area}</span><span>${d.plane ? ico('plane') : ''}${!d.plane || /包车|打车/.test(d.move) ? ico('car') : ''}${d.move}</span><span class="nosay">${intensity(d.pace)}</span>${d.tags.map((t) => `<span>${t}</span>`).join('')}</div>
  ${phGallery([d.photo, ...(d.gallery || [])])}
  <ol class="tl">${d.steps.map(([t, x]) => `<li class="tl-i say"><span class="tl-t lbl">${t}</span><div class="tl-x">${hlSights(x)}</div></li>`).join('')}</ol>
  <div class="dgrid"><div class="dbox"><b class="l lbl">${ico('plane')}飞机</b>${hlSights(d.fly)}</div><div class="dbox"><b class="l lbl">${ico('car')}交通</b>${hlSights(d.ride)}</div><div class="dbox"><b class="l lbl">${ico('bed')}酒店</b>${stayBox(d)}</div><div class="dbox"><b class="l lbl">${ico('eat')}吃</b>${hlSights(d.eat)}</div></div>
  ${dayPdfBox(d.n)}
  ${box('warn', '小心', 'warn', hlSights(d.warn))}
  ${box('alt', '备选方案', 'shuffle', hlSights(d.alt))}
  ${box('fun', '小 Tip', 'info', hlSights(d.fun))}
  </div>`;
}
function sightBody(s) {
  const f = s.facts;
  return `<div class="sx"><div class="sx-main">
    ${capLine(s.photo, s.cap)}
    <p class="lead say">${s.blurb}</p>
    ${phGallery([s.photo, ...(s.gallery || [])])}
    <ul class="pts">${s.pts.map((p) => `<li>${p}</li>`).join('')}</ul>
    ${s.news ? box('news', '最新', 'info', s.news) : ''}
    ${box('tip', '提醒', 'check', s.tip)}
    ${box('fun', '小 Tip', 'info', s.fun)}
  </div>
  <aside class="infobox"><h4>实用信息</h4><dl style="margin:0">
    <div class="kv say"><dt class="lbl">耗时</dt><dd>${f.time}</dd></div>
    <div class="kv say"><dt class="lbl">最佳时间</dt><dd>${f.when}</dd></div>
    <div class="kv say"><dt class="lbl">费用</dt><dd>${f.cost}</dd></div>
    <div class="kv say"><dt class="lbl">怎么去</dt><dd>${f.how}</dd></div>
  </dl></aside></div>`;
}
// traveller edition: a few day cards say "book this / ask them that" — show the on-the-road version of those lines
function dayView(d) {
  const t = GUIDE ? null : C.DAY_TOURIST[d.n];
  if (!t) return d;
  return { ...d, ...t, steps: t.steps ? d.steps.map(([a, b]) => [a, t.steps[a] ?? b]) : d.steps };
}
function chRoute() {
  const days = C.DAYS.map(dayView).map((d) => card({ id: `d${d.n}`, art: scene(d.scene), photo: d.photo, badge: d.n, tags: `<span>第 ${d.n} 天 · ${d.d}</span>`, title: d.title, desc: d.sub, body: dayBody(d) })).join('');
  const sights = C.SIGHTS.map((s) => {
    const [rc, rl] = RATE[s.r];
    return card({ id: `s-${s.id}`, art: scene(s.scene), photo: s.photo, badge: s.n, tags: `<span>${CTRY[s.c]}</span><span class="${rc}">${rc ? ico('star', { fill: true }) : ''}${rl}</span>`, title: s.name, en: s.en, body: sightBody(s) });
  }).join('');
  return `<section class="block wrap ch-route" id="route" aria-labelledby="route-h">
  ${chead('route', '02', '第二部分 · 9 日行程', '9 日行程', '')}
  <div class="legend rv nosay"><span>强度:</span>${meter(1)} 轻松 ${meter(2)} 中等 ${meter(3)} 高强度</div>
  ${days}
  <h3 class="sub-h">沿途景点 <small>景点</small></h3>
  ${sights}
</section>`;
}

/* ---------- 03 schools ---------- */
// traveller edition: how to book / what it costs / admission rules are the guide's business
const SCHOOL_FACTS_T = ['位置', '体系', '规模'];
const ONSITE_ONLY = /问题清单|预约确认/;   // paper the guide carries, not something every traveller packs
function chSchools() {
  const cards = C.SCHOOLS.map((s) =>
    card({
      id: `sc-${s.id}`, art: scene(s.scene), photo: s.photo, badge: s.n, tags: `<span>${s.when}</span>`, title: s.name, en: s.en,
      body: `<div class="dday">${capLine(s.photo, s.cap)}<p class="lead say">${s.blurb}</p>${phGallery([s.photo])}${kvl(GUIDE ? s.facts : s.facts.filter(([k]) => SCHOOL_FACTS_T.includes(k)))}${GUIDE ? box('news', '备注', 'info', s.note) : ''}</div>`,
    })
  ).join('');
  const steps = `<ol class="steps say">
    <li><b class="lbl">已预约确认</b>三所学校均已约在 1/27(周三):① 爱普森学院 10:30–12:00(联系人 Cecilia Yeoh,sinxi.yeoh@epsomcollege.edu.my)、② 端姑嘉化学院 14:00–15:00(registrar@ktj.edu.my)、③ 阿德科特马特里克斯学校 15:30–16:30(Melissa Loo,melissa.l@matrixschools.edu.my,中文导览 Ms Jeeveta)。</li>
    <li><b class="lbl">再核两个时间点</b>发邮件向爱普森再确认是 10:30 还是 11:30(12/8 日历邀请邮件标题带旧 GMT-7 标注,并顺便核对申请年级为 2028 年 9 月 Year 10);另 KTJ 到 Adcote 车程约 35–40 分钟,建议提前联系两校微调(KTJ 约 14:40 结束或 Adcote 顺延至 15:45–16:00)。</li>
    <li><b class="lbl">补报车牌与行前阅读</b>包车确定后第一时间把车牌号发至 registrar@ktj.edu.my(KTJ 预约表暂填待定),入校前阅读 KTJ 访客保护行为准则;并确认是已登记的 4 人还是全员 7 人前往。</li>
    <li><b class="lbl">出发前一周</b>带齐所有入校访客的<b>护照原件</b>、孩子近两年英文成绩单、特长材料、预约确认邮件和打印的问题清单。</li></ol>`;
  return `<section class="block wrap ch-school" id="schools" aria-labelledby="schools-h">
  ${chead('schools', '03', '第三部分 · 森美兰探校', '森美兰探校', GUIDE ? '三所学校都在森美兰州,已预约在 1 月 27 日(周三)一天走完:① 10:30–12:00 爱普森学院 → ② 14:00–15:00 端姑嘉化学院 → ③ 15:30–16:30 阿德科特马特里克斯学校。下面汇总已确认信息、待办微调、提问清单与带件要求。' : '三所学校都在森美兰州,已预约在 1 月 27 日(周三)一天走完:① 10:30–12:00 爱普森学院 → ② 14:00–15:00 端姑嘉化学院 → ③ 15:30–16:30 阿德科特马特里克斯学校。下面是三所学校的位置和简介,以及当天要带的东西。')}
  <div class="rv"><h3 class="sub-h" style="margin-top:0">位置与车程 <small>地图</small></h3><div class="mapbox ns" id="nsbox">${nsInset()}</div><p class="map-hint">示意图可左右滑动。</p></div>
  <h3 class="sub-h">三所学校 <small>学校</small></h3>
  ${cards}
  ${GUIDE ? sec({ id: 'sc-how', no: '3.1', title: '预约状态与出发前确认', sub: '三校均已约好', body: steps + mail('mail-school', '补充确认邮件模板(英文)', C.MAIL_SCHOOL), open: true }) : ''}
  ${GUIDE ? sec({ id: 'sc-ask', no: '3.2', title: '探校提问清单', sub: '可勾选,会记住', body: checklist('school', C.SCHOOL_CHECK, '已问到') }) : ''}
  ${sec({ id: 'sc-docs', no: GUIDE ? '3.3' : '3.1', title: '要带的东西', sub: '', body: `<ul class="pts say">${C.SCHOOL_DOCS.filter((x) => GUIDE || !ONSITE_ONLY.test(x)).map((x) => `<li>${x}</li>`).join('')}</ul>`, open: !GUIDE })}
</section>`;
}

/* ---------- 04 wedding ---------- */
function dm() {
  const cols = ['alila', 'tirtha', 'other'];
  const head = `<tr><th>评分项</th><th>权重</th><th>Alila Villas Uluwatu</th><th>Tirtha Uluwatu</th><th><input class="dm-name" type="text" value="候选 3" aria-label="候选 3 的名称" maxlength="24"></th></tr>`;
  const sel = (cls, extra, max, def, label = '评分') => `<select class="${cls}" ${extra} aria-label="${label}">${Array.from({ length: max + 1 }, (_, i) => `<option value="${i}"${i === def ? ' selected' : ''}>${i === 0 && max === 5 ? '–' : i}</option>`).join('')}</select>`;
  const rows = C.DM_CRITERIA.map(([n, w], r) => `<tr data-r="${r}"><th scope="row">${n}</th><td>${sel('dm-w', `data-r="${r}"`, 3, w, `权重:${n}`)}</td>${cols.map((c) => `<td>${sel('dm-s', `data-r="${r}" data-c="${c}"`, 5, 0, `${{ alila: 'Alila', tirtha: 'Tirtha', other: '候选 3' }[c]} 评分:${n}`)}</td>`).join('')}</tr>`).join('');
  const tot = `<tr class="tot"><th scope="row">加权总分</th><td></td>${cols.map((c) => `<td><b class="dm-t" data-c="${c}">0</b><span class="dm-bar"><i data-c="${c}"></i></span></td>`).join('')}</tr>`;
  return `<div class="dm" id="dm"><p class="note" style="margin-bottom:8px">考察完当场打分:每项 1–5 分,「–」表示还没打分,按 0 分计。权重可调,总分满分 100。会记住你的打分。</p><div class="dm-wrap"><table class="dmt"><thead>${head}</thead><tbody>${rows}${tot}</tbody></table></div><p class="map-hint">表格可左右滑动;左边的评分项会固定在屏幕左侧。</p><div class="ch-tools" style="margin-top:10px"><button class="pill" type="button" id="dm-reset">${ico('collapse')}清空打分</button></div></div>`;
}
function rainWidget() {
  const q = '<ul class="pts"><li>仪式在哪里改?有顶的位置能不能容下全部宾客?</li><li>谁在什么时候决定「改室内」?有没有书面的时间点?</li><li>改期和退款规则是什么?</li></ul>';
  return `<div class="rain-wrap"><div class="rain-stage" id="rain-stage">${scene('tirtha')}<div class="rain-fx" id="rain-fx" aria-hidden="true"></div></div>
  <div class="rain-bar"><button class="pill" type="button" id="rain-btn" aria-pressed="false">${ico('rain')}下雨模式</button><span class="note">1 月是雨季:雨多为短阵雨,午后和傍晚更常见。</span></div>
  <div class="rain-note" id="rain-note" hidden>${box('warn', '下雨时要问的三件事', 'umbrella', q)}</div></div>`;
}
const HOTEL_FACTS_T = ['位置', '场地', '仪式场地', '其他空间', '住宿'];   // capacity quotes, buy-out terms and prices are for the guide to settle
function chWedding() {
  const hotels = C.HOTELS.map((h, i) =>
    card({
      id: `w-${h.id}`, art: scene(h.scene), photo: h.photo, badge: i + 1, tags: `<span>${h.when}</span>`, title: h.name, en: h.en,
      body: `<div class="dday">${capLine(h.photo, h.cap)}<p class="lead say">${h.blurb}</p>${phGallery([h.photo])}${kvl(GUIDE ? h.facts : h.facts.filter(([k]) => HOTEL_FACTS_T.includes(k)))}${GUIDE ? box('news', '要问清', 'info', h.note) : ''}</div>`,
    })
  ).join('');
  const more = `<ul class="pts say">${C.HOTEL_MORE.map(([a, b]) => `<li><b>${a}</b>:${b}</li>`).join('')}</ul>`;
  return `<section class="block wrap ch-wedding" id="wedding" aria-labelledby="wedding-h">
  ${chead('wedding', '04', '第四部分 · 婚礼酒店考察', '巴厘岛婚礼酒店考察', GUIDE ? '你们已有两家候选,都在乌鲁瓦图一带(佩卡图),从金巴兰的别墅过去约 30–45 分钟(估),第 7 天(1/30 周六)一天就能看完;周六可能有真实婚礼,1/31 上午可改成考察(取消水疗)。这一章给你对比、考察清单和打分表,当场用。' : '两家候选都在乌鲁瓦图一带(佩卡图),从金巴兰的别墅过去约 30–45 分钟(估),第 7 天(1/30 周六)一天看完;周六可能有真实婚礼,1/31 上午可改成考察(取消水疗)。')}
  <h3 class="sub-h" style="margin-top:0">两家候选 <small>候选</small></h3>
  ${hotels}
  ${GUIDE ? [
    sec({ id: 'w-rain', no: '4.1', title: '雨季怎么办', sub: '点按钮,看看下雨天的样子', body: rainWidget(), open: true }),
    sec({ id: 'w-more', no: '4.2', title: '其他可以顺路加看的场地', sub: '来源为婚礼博客,未核实', body: more }),
    sec({ id: 'w-ask', no: '4.3', title: '考察清单', sub: '可勾选,会记住', body: checklist('wedding', C.WED_CHECK, '已问到') }),
    sec({ id: 'w-dm', no: '4.4', title: '当场打分表', sub: '帮你们做决定', body: dm() }),
    sec({ id: 'w-mail', no: '4.5', title: '考察邮件模板', sub: '发给两家的婚礼团队', body: mail('mail-wed', '邮件模板(英文)', C.MAIL_WED) }),
  ].join('\n  ') : ''}
</section>`;
}

/* ---------- 05 plan ---------- */
function chPlan() {
  if (!GUIDE) return chPlanT();
  const timeline = `<div class="when-line">${C.TIMELINE.map(([a, b]) => `<div class="wl say"><b class="lbl">${a}</b><p>${b}</p></div>`).join('')}</div>`;
  const flights = `<table class="price"><caption class="sr">飞行安排</caption>${C.FLIGHTS.map(([a, b, c]) => `<tr class="say"><td class="lbl">${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</table>
  <p class="note" style="margin-top:10px">航班时刻和航司会变,以出票信息为准。</p>${allPdfBox()}`;
  return `<section class="block wrap ch-plan" id="plan" aria-labelledby="plan-h">
  ${chead('plan', '05', '第五部分 · 计划与准备', '出发前要做的事', '什么时候做什么、航班怎么订、行李里放什么。入境要求在页面顶部的「最新状态」。')}
  ${sec({ id: 'p-time', no: '5.1', title: '倒计时', sub: '从现在开始', body: timeline, open: true })}
  ${sec({ id: 'p-fly', no: '5.2', title: '飞行安排', sub: '参考时长与建议', body: flights })}
  ${sec({ id: 'p-pack', no: '5.3', title: '打包清单', sub: '可勾选,会记住', body: checklist('pack', C.PACK, '已准备') })}
</section>`;
}

// traveller edition: flights + packing list (the countdown of bookings and applications is the guide's)
function chPlanT() {
  const flights = `<table class="price"><caption class="sr">飞行安排</caption>${C.FLIGHTS.map(([a, b, c]) => `<tr class="say"><td class="lbl">${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</table>
  <p class="note" style="margin-top:10px">航班时刻会变,以出票信息为准。</p>`;
  const pack = C.PACK.map((g) => ({ ...g, i: g.i.filter((x) => !ONSITE_ONLY.test(x)) }));
  return `<section class="block wrap ch-plan" id="plan" aria-labelledby="plan-h">
  ${chead('plan', '05', '第五部分 · 出发前准备', '出发前准备', '航班时间和行李里放什么。入境要求在页面顶部的「出行提醒」。')}
  ${sec({ id: 'p-fly', no: '5.1', title: '飞行安排', sub: '参考时长与建议', body: flights, open: true })}
  ${sec({ id: 'p-pack', no: '5.2', title: '打包清单', sub: '可勾选,会记住', body: checklist('pack', pack, '已准备') })}
</section>`;
}

/* ---------- shell ---------- */
const nav = [
  ['top', '概览', 'pin', 'var(--ink)'],
  ['culture', '速览', 'people', 'var(--red)'],
  ['route', '行程', 'route', 'var(--gold)'],
  ['schools', '探校', 'school', 'var(--blue)'],
  ['wedding', '婚礼', 'ring', 'var(--rose)'],
  ['plan', '准备', 'list', 'var(--forest)'],
];
const TITLE = GUIDE ? '南行九日 · 导游版' : '南行九日 · 吉隆坡 新加坡 巴厘岛 9 日行程';
const head = () => `<!doctype html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="format-detection" content="telephone=no">
<meta name="theme-color" content="#faf7f1">
<title>${TITLE}</title>
<meta name="description" content="吉隆坡、新加坡、巴厘岛 9 日行程:含森美兰学校探校与巴厘岛婚礼酒店考察。${C.META.cn}整理。">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='10' fill='%23c8202f'/%3E%3Cpath fill='%23fff' d='M12 5l2 5 5 .5-3.8 3.4 1.2 5L12 16.3 7.6 18.9l1.2-5L5 10.5 10 10z'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&family=Noto+Serif+SC:wght@600;900&family=Playfair+Display:ital,wght@0,700;0,900;1,700&display=swap" media="print" onload="this.media='all'">
<style>${cssCompat(css + PHOTO_CSS)}</style>
<script>
(function(){try{var t=localStorage.getItem('yvr7:theme');t=t?JSON.parse(t):(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.setAttribute('data-theme',t);var f=localStorage.getItem('yvr7:fs');if(f)document.documentElement.style.setProperty('--fs',JSON.parse(f));}catch(e){}})();
</script>
</head>`;

const topbar = `<a class="skip" href="#main">跳到正文</a>
<header class="topbar" id="topbar">
  <a class="brand" href="#top" aria-label="回到顶部"><svg class="mk" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path fill="#fff" d="M12 5l2 5 5 .5-3.8 3.4 1.2 5L12 16.3 7.6 18.9l1.2-5L5 10.5 10 10z"/></svg><span>南行九日</span><small>${GUIDE ? '导游版' : '7 人团'}</small></a>
  <nav class="tnav" aria-label="章节">${nav.map(([id, n]) => `<a href="#${id}" data-nav="${id}">${n}</a>`).join('')}</nav>
  <div class="tools">
    <button class="tbtn" id="btn-aa" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="pop-aa" title="文字大小与朗读速度"><span>A<span class="sm">a</span></span><span class="sr">文字大小</span></button>
    <button class="tbtn" id="btn-read" type="button" title="朗读当前章节" aria-label="朗读当前章节">${ico('speaker')}</button>
    <button class="tbtn" id="btn-theme" type="button" title="深色 / 浅色" aria-label="切换深色或浅色">${ico('moon', { cls: 'i-moon' })}${ico('sun', { cls: 'i-sun' })}</button>
    <button class="tbtn" id="btn-all" type="button" title="展开或收起全部" aria-label="展开或收起全部">${ico('expand')}</button>
  </div>
  <div class="progress" aria-hidden="true"><i id="progress"></i></div>
</header>
<div class="pop" id="pop-aa" role="dialog" aria-label="阅读设置" hidden>
  <div class="pop-t">文字大小<output id="fs-out">100%</output></div>
  <div class="fs-row"><button type="button" data-fs="-" aria-label="缩小">A−</button><input type="range" id="fs-range" min="85" max="170" step="5" aria-label="文字大小"><button type="button" data-fs="+" aria-label="放大">A+</button></div>
  <div class="fs-presets"><button type="button" data-fsv="90">小</button><button type="button" data-fsv="100">标准</button><button type="button" data-fsv="125">大</button><button type="button" data-fsv="150">特大</button></div>
  <div class="pop-t">朗读速度<output id="rate-out">1.0×</output></div>
  <input type="range" id="rate-range" min="0.6" max="1.6" step="0.1" aria-label="朗读速度">
</div>
<nav class="sidetabs" aria-label="章节">${nav.map(([id, n, , c]) => `<a class="stab" href="#${id}" data-nav="${id}" style="--tc:${c}">${n}</a>`).join('')}</nav>
<nav class="botnav" aria-label="章节" style="--navn:${nav.length}">${nav.map(([id, n, i, c]) => `<a href="#${id}" data-nav="${id}" style="--tc:${c}">${ico(i)}<span>${n}</span></a>`).join('')}</nav>
<div class="player" id="player" role="region" aria-label="朗读控制" hidden>
  <div class="pl-btns"><button type="button" id="pl-prev" aria-label="上一段">${ico('prev', { fill: true })}</button><button type="button" id="pl-play" class="main" aria-label="暂停">${ico('pause', { fill: true })}</button><button type="button" id="pl-next" aria-label="下一段">${ico('next', { fill: true })}</button></div>
  <div class="pl-txt"><b>正在朗读</b><span id="pl-text">…</span></div>
  <div class="pl-r"><select id="pl-voice" aria-label="选择声音" hidden></select><button type="button" class="x" id="pl-stop" aria-label="停止并关闭">${ico('close')}</button></div>
</div>
<button class="totop" id="totop" type="button" aria-label="回到顶部">${ico('top')}</button>`;

const fxPetals = (n) => {
  let r = 7;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: n }, () => `<i style="--x:${(rnd() * 100).toFixed(1)}%;--s:${(8 + rnd() * 10).toFixed(0)}px;--d:${(9 + rnd() * 9).toFixed(1)}s;--dl:-${(rnd() * 14).toFixed(1)}s;--dx:${(rnd() * 160 - 80).toFixed(0)}px;--fc:${['#f4a6c0', '#f7c6d6', '#ffd6a5', '#fff1c4'][Math.floor(rnd() * 4)]}"></i>`).join('');
};
const hero = `<section class="hero" id="top">
  <div class="hero-art">${scenes.hero('hero-')}<div class="fx" aria-hidden="true">${fxPetals(14)}</div></div>
  <div class="wrap hero-card"><div class="cover rv in">
    <p class="kick">旅行指南 · ${C.META.cn} 更新</p>
    <h1><span>南行</span><span class="b">九日</span></h1>
    <p class="sub">吉隆坡 · 新加坡 · 巴厘岛 · 7 人团</p>
    <p class="lead say">${C.META.dates}</p>
    <ul class="chips"><li>9 天</li><li>3 个国家</li><li>3 所学校</li><li>2 家婚礼候选</li></ul>
    <div class="cta"><a class="btn pri" href="#route">直接看行程</a>${GUIDE ? '<a class="btn" href="#p-assume" data-open="p-assume">先看待确认事项</a><a class="btn" href="./">游客版 →</a>' : '<a class="btn" href="#status" data-open="status">出行提醒</a>'}</div>
  </div></div>
</section>`;

const foot = () => `<footer>
  <div class="wrap">
    <h3>${GUIDE ? '来源与说明' : '说明'}</h3>
    <p>入境政策、航班时刻、价格、人数和开放时间变化很快。本页内容按 ${C.META.cn}能查到的公开信息整理,<b>出发前请再看一次官方页面</b>。带「第三方」「来源为博客」「来源写」「据报道」「(估)」字样的信息未经官方核实。</p>
    ${GUIDE ? `<div class="src">${C.SOURCES.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('')}</div>` : ''}
    <p>地图为示意图,非严格比例;手绘插画为原创绘制(程序生成),只是示意,不代表实际样貌。</p>
    <p class="stamp">页面构建于 ${STAMP}</p>
    ${usedPhotos.size ? `<details class="ph-box"><summary>图片来源与版权说明<small>(点击展开)</small></summary>
      <p>页面里的真实照片大部分来自 Wikimedia Commons,按各自的授权署名;Epsom、KTJ 的校园图取自学校官网,Tirtha 的两张取自 NOW! Bali 的文章。这是自用的旅行指南,请不要用于商业用途。</p>
      <ul class="ph-credits">${[...usedPhotos].map((k) => { const p = PHOTOS[k]; return `<li>${esc(p.alt)} · ${esc(p.author)} · <a href="${esc(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.title)}</a> · <a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.license)}</a></li>`; }).join('')}</ul></details>` : ''}
  </div>
</footer>`;

// build the body first: it registers which photos are used (covers, credits) before <head> and the footer are written
const bodyMain = `<main id="main">
${hero}
<div class="wrap" id="overview">${glance()}${GUIDE ? assumptions() : ''}${status()}</div>
${mapSection()}
${chCulture()}
${chRoute()}
${chSchools()}
${chWedding()}
${chPlan()}
</main>`;
const bodyFoot = foot();
const html = `${head()}
<body data-page="sea">
${SHARED_DEFS}
${topbar}
${bodyMain}
${bodyFoot}
<style id="photos">${[...coverCss.values()].join('')}</style>
<script>${js}</script>
</body>
</html>`;

const out = path.join(root, '..', GUIDE ? 'guide.html' : 'index.html');
fs.writeFileSync(out, linkify(fwHtml(html)));
console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
