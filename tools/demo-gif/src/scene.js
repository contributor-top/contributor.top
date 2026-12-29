// The whole animation is a pure function of time: render(t) sets every style from t (seconds), so the recorder
// can step a virtual clock (t = frame / fps) and no frame is ever dropped, duplicated or caught mid-transition.
'use strict';

const DURATION = 17.2;

// ---------- facts (checked against the repository, see README) ----------
const COUNTRIES = 150; // presets/*.yml without _template.yml
// site/src/collector/badges.ts: MEDALS and DEFAULT_COLOR; the message is "#<rank> <country> (<ranking label>)".
const BADGE_COLORS = { 1: '#d4a72c', 2: '#a0a8b0', 3: '#b87333' };
const BADGE_BLUE = '#007ec6';
const badgeColor = (rank) => BADGE_COLORS[rank] ?? BADGE_BLUE;
// The demo shows the short form "#<rank> Atlantis" (the owner's choice); the real message goes on with the ranking's
// label, "(public contributions)".
// pages/badge.astro builds exactly this Markdown (style "flat" is the page's default).
const SNIPPET = [
  ['p', '[!['], ['t', 'contributors.top'], ['p', ']('],
  ['u', 'https://img.shields.io/endpoint?url=https%3A%2F%2Fcontributors.top%2Fu%2Fnereid-codes.json&style=flat'],
  ['p', ')]('], ['u', 'https://contributors.top/find/?login=nereid-codes'], ['p', ')'],
];

// ---------- fiction: a country and six people that do not exist ----------
const PEOPLE = [
  { login: 'nereid-codes', emoji: '🧜‍♀️', bg: '#cfe8e6', stats: 'PR 412 · IS 96 · RV 388', public: 9412, all: 10236, commits: 6120 },
  { login: 'triton-merges', emoji: '🧜‍♂️', bg: '#cfe3f0', stats: 'PR 203 · IS 41 · RV 512', public: 8967, all: 9480, commits: 7455 },
  { login: 'kraken-rebases', emoji: '🐙', bg: '#e0d4ea', stats: 'PR 655 · IS 120 · RV 940', public: 8130, all: 11902, commits: 5002 },
  { login: 'coral-commits', emoji: '🐠', bg: '#f3e6c4', stats: 'PR 88 · IS 17 · RV 64', public: 7744, all: 7790, commits: 7301 },
  { login: 'siren-ships-it', emoji: '🐚', bg: '#ddd6e6', stats: 'PR 530 · IS 214 · RV 871', public: 7206, all: 8315, commits: 4410 },
  { login: 'leviathan-ci', emoji: '🐋', bg: '#cfeee0', stats: 'PR 301 · IS 77 · RV 259', public: 6951, all: 7020, commits: 5873 },
];
const TABS = ['public', 'all', 'commits'];
// The card's header is a reel: it starts on Brazil, spins through real countries (all have a preset on the site) and
// stops on Atlantis.
const HEADERS = [
  { flag: '🇧🇷', name: 'Brazil' }, { flag: '🇩🇪', name: 'Germany' }, { flag: '🇫🇷', name: 'France' },
  { flag: '🇨🇦', name: 'Canada' }, { flag: '🇯🇵', name: 'Japan' }, { flag: '🇮🇳', name: 'India' },
  { flag: '🇺🇦', name: 'Ukraine' }, { flag: '🇵🇱', name: 'Poland' }, { flag: '🇪🇸', name: 'Spain' },
  { flag: '🇮🇹', name: 'Italy' }, { flag: '🔱', name: 'Atlantis' },
];
const REEL = { start: 3.4, end: 4.95, pitch: 44 }; // seconds; px between two entries

// ---------- timeline (seconds) ----------
const T = {
  intro: { start: 0, out: 2.6, end: 2.9 },
  rank: { start: 2.9, out: 7.75, end: 8.05, landed: 4.5, rows: 4.55, all: 5.75, commits: 6.65 },
  badge: { start: 8.05, out: 11.5, end: 11.85, type: 8.9, typeFor: 2.0, count: 8.85 },
  open: { start: 11.9, out: 13.9, end: 14.2 },
  outro: { start: 14.2, out: 16.85, end: 17.15 }, // the last frame is as empty as the first: a seamless loop
};
// The rank counts down like an odometer. RANKS are the numbers it passes; ROLL says when the roll from one number
// to the next happens: a fast continuous run down to #5, then one roll at a time, slower and slower. The medal
// colours tween during their roll and then stay at full strength for 250 ms before the next roll starts.
const RANKS = [42, 37, 32, 28, 24, 20, 17, 14, 11, 9, 7, 5, 4, 3, 2, 1];
const ROLL = (() => {
  const c = T.badge.count;
  return [
    { from: 0, to: 11, start: c, dur: 0.45, ease: (p) => 1 - (1 - p) ** 2 }, // #42 … #5, slowing down
    { from: 11, to: 12, start: c + 0.5, dur: 0.15 }, // #4
    { from: 12, to: 13, start: c + 0.7, dur: 0.25 }, // #3, bronze
    { from: 13, to: 14, start: c + 1.2, dur: 0.25 }, // #2, silver
    { from: 14, to: 15, start: c + 1.7, dur: 0.25 }, // #1, gold
  ];
})();
const NUMBER_ONE = ROLL.at(-1).start + ROLL.at(-1).dur - 0.05; // the pop starts as the last roll lands

// ---------- helpers ----------
const $ = (sel) => document.querySelector(sel);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const prog = (t, start, dur) => clamp01((t - start) / dur);
const easeOut = (p) => 1 - (1 - p) ** 3;
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const lerp = (a, b, p) => a + (b - a) * p;
const smooth = (p) => p * p * (3 - 2 * p);
/** The reel's way from 0 to 1: one ease-in-out (cubic), whose slowing half swings 1% past the end and settles. */
function reelEase(p) {
  if (p < 0.5) return 4 * p * p * p;
  const q = 2 * p - 1;
  return 0.5 + 0.5 * (1 - (1 - q) ** 3 + 1.5 * q ** 3 * (1 - q) ** 2);
}
const reelPosition = (t) => (HEADERS.length - 1) * reelEase(prog(t, REEL.start, REEL.end - REEL.start));
// Colours are mixed in OKLab, where the way from blue to bronze does not pass through a dirty grey-brown as it
// would in sRGB; `lift` brightens the middle of the way a little.
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
function oklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function mixColor(hexA, hexB, p, lift = 0) {
  if (p <= 0) return hexA;
  if (p >= 1) return hexB;
  const A = oklab(hexA), B = oklab(hexB);
  const [L, a, b] = A.map((v, i) => lerp(v, B[i], p));
  const l = (L + lift * Math.sin(Math.PI * p) + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L + lift * Math.sin(Math.PI * p) - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L + lift * Math.sin(Math.PI * p) - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return `rgb(${rgb.map((v) => Math.round(255 * clamp01(toSrgb(clamp01(v))))).join(',')})`;
}
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const EPS = 1e-6; // frame times are multiples of 1/fps: keep comparisons stable against float noise
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function place(el, opacity, transform) {
  el.style.opacity = opacity >= 1 ? '' : opacity.toFixed(4);
  el.style.transform = transform || '';
}
/** Fade in while sliding up a little. */
function enter(el, t, at, dur = 0.35, dy = 10) {
  const e = easeOut(prog(t, at, dur));
  place(el, e, e >= 1 ? '' : `translateY(${((1 - e) * dy).toFixed(3)}px)`);
}
/** A scene is shown from start to end and fades out between out and end. The fade starts gently and ends fast, so
    that no frame shows the scene at a very low opacity, where its colours would take the tint of the background. */
function scene(el, t, { start, out, end }) {
  const on = t >= start - EPS && t < end - EPS;
  el.style.display = on ? 'block' : 'none';
  if (on) place(el, 1 - prog(t, out, end - out) ** 2);
  return on;
}

// ---------- icons ----------
const stroke = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  fresh: stroke('<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'),
  eye: stroke('<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>'),
  shieldok: stroke('<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>'),
  codeicon: stroke('<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>'),
  arrow: stroke('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'),
  book: stroke('<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>'),
  gh: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>',
};
for (const [name, svg] of Object.entries(ICONS)) for (const el of document.querySelectorAll(`.ico.${name}`)) el.innerHTML = svg;
// The site's favicon (site/src/public/favicon.svg) without its background, which the .mark box draws.
const MARK = `<svg viewBox="0 0 32 32"><g fill="#2ea043"><rect x="5" y="19" width="6" height="6" rx="1.5" opacity=".35"/><rect x="13" y="19" width="6" height="6" rx="1.5" opacity=".6"/><rect x="21" y="19" width="6" height="6" rx="1.5"/><rect x="13" y="11" width="6" height="6" rx="1.5" opacity=".6"/><rect x="21" y="11" width="6" height="6" rx="1.5"/><rect x="21" y="3" width="6" height="6" rx="1.5"/></g></svg>`;
for (const el of document.querySelectorAll('.mark')) el.innerHTML = MARK;
for (const el of document.querySelectorAll('.tick')) el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="#3fb950" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;

// ---------- contribution field ----------
const LEVELS = ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353']; // GitHub's dark contribution scale
function buildField(el, seed, start, sweep) {
  const rnd = mulberry32(seed);
  const cells = [];
  for (let col = 0; col < 53; col++) {
    // Activity comes in waves along the year, like a real graph.
    const wave = 0.55 + 0.3 * Math.sin(col / 4.1 + seed) + 0.15 * Math.sin(col / 1.7 + seed * 2);
    for (let row = 0; row < 7; row++) {
      const r = rnd() * 0.8 + wave * 0.4;
      const level = r < 0.5 ? 0 : r < 0.72 ? 1 : r < 0.88 ? 2 : r < 0.98 ? 3 : 4;
      const cell = document.createElement('i');
      cell.style.left = `${col * 17}px`;
      cell.style.top = `${row * 17}px`;
      cell.style.background = LEVELS[level];
      el.append(cell);
      cells.push({ cell, at: start + (col / 52) * sweep + rnd() * 0.3 });
    }
  }
  return cells;
}
function renderField(cells, t) {
  for (const { cell, at } of cells) cell.style.opacity = easeOut(prog(t, at, 0.25)).toFixed(4);
}
const introField = buildField($('#i-field'), 7, 0.5, 1.0);
const outroField = buildField($('#u-field'), 23, T.outro.start + 0.1, 0.75);

// ---------- rankings card ----------
const slotsEl = $('#r-slots');
const rowsEl = $('#r-rows');
const slots = [];
for (let i = 0; i < 6; i++) {
  const slot = document.createElement('div');
  slot.className = `slot r${i + 1}`;
  slot.style.top = `${i * 54}px`;
  slot.innerHTML = `<em>${i + 1}</em>`;
  slotsEl.append(slot);
  slots.push(slot);
}
const rows = PEOPLE.map((person) => {
  const el = document.createElement('div');
  el.className = 'row';
  el.innerHTML = `<i class="lift"></i><span class="avatar" style="--bg:${person.bg}"><span class="emoji">${person.emoji}</span></span>` +
    `<span class="login">${person.login}</span><span class="stats">${person.stats}</span><span class="num"></span>`;
  rowsEl.append(el);
  return { person, el, lift: el.querySelector('.lift'), num: el.querySelector('.num') };
});
/** Position (0-based) of every person in a tab. */
const ORDER = Object.fromEntries(TABS.map((tab) => {
  const sorted = [...PEOPLE].sort((a, b) => b[tab] - a[tab]);
  return [tab, new Map(PEOPLE.map((p) => [p, sorted.indexOf(p)]))];
}));
const stripEl = $('#r-strip');
const reelBlur = $('#reel-blur feGaussianBlur');
HEADERS.forEach((h, k) => {
  const el = document.createElement('span');
  el.className = 'who';
  el.style.top = `${k * REEL.pitch}px`;
  el.innerHTML = `<span class="flag emoji">${h.flag}</span><span class="country">${h.name}</span>`;
  stripEl.append(el);
});
const tabEls = [...document.querySelectorAll('#r-tabs span')];
const underline = $('#r-underline');
function setTab(index) { tabEls.forEach((el, i) => el.classList.toggle('on', i === index)); }
// The count keeps the width of "150" while it runs.
(() => {
  $('#s-rank').style.display = 'block';
  $('#r-count').textContent = COUNTRIES;
  $('#r-count').style.width = `${$('#r-count').getBoundingClientRect().width.toFixed(2)}px`;
  $('#s-rank').style.display = '';
})();
// Where the underline sits under each tab while that tab is the bold one.
const UNDERLINE = TABS.map((_, i) => {
  $('#s-rank').style.display = 'block';
  setTab(i);
  const box = tabEls[i].getBoundingClientRect();
  const base = $('#r-tabs').getBoundingClientRect();
  $('#s-rank').style.display = '';
  return { left: box.left - base.left, width: box.width };
});

function renderRank(t) {
  const R = T.rank;
  enter($('#r-eyebrow'), t, R.start, 0.3, 6);
  enter($('#r-line1'), t, R.start + 0.15, 0.3, 0);
  // The count eases towards 150 for as long as the countries cycle and lands with Atlantis; its box keeps the width of three digits, so the words do not move.
  $('#r-count').textContent = Math.round(COUNTRIES * (1 - (1 - prog(t, R.start + 0.1, R.landed - R.start - 0.1)) ** 2));
  enter($('#r-sub'), t, R.landed - 0.65, 0.35, 6);
  enter($('#r-line2'), t, R.landed - 0.35, 0.3, 0);
  enter($('#r-card'), t, R.start, 0.35, 14);

  // The header reel: one strip of countries moved by a single eased curve, blurred along its way in proportion
  // to its speed. The mask of #r-reel fades entries at the top and bottom edge of the header.
  const x = reelPosition(t);
  stripEl.style.transform = `translateY(${(-x * REEL.pitch).toFixed(3)}px)`;
  const travel = Math.abs(reelPosition(t + 0.025) - reelPosition(t - 0.025)) * REEL.pitch; // px per frame
  reelBlur.setAttribute('stdDeviation', `0 ${Math.min(11, travel * 0.25).toFixed(2)}`);
  stripEl.style.filter = travel > 0.4 ? 'url(#reel-blur)' : '';
  enter($('#r-meta'), t, R.landed + 0.2, 0.3, 0);

  const tab = t >= R.commits - EPS ? 2 : t >= R.all - EPS ? 1 : 0;
  setTab(tab);
  // The underline glides from the previous tab to the current one.
  const since = tab === 2 ? R.commits : tab === 1 ? R.all : -10;
  const g = easeInOut(prog(t, since, 0.3));
  const from = UNDERLINE[Math.max(0, tab - 1)];
  underline.style.left = `${lerp(from.left, UNDERLINE[tab].left, g).toFixed(2)}px`;
  underline.style.width = `${lerp(from.width, UNDERLINE[tab].width, g).toFixed(2)}px`;

  // The first check mark comes with the Atlantis landing and the first rows; the others with their tabs.
  const checks = [R.landed, R.all + 0.1, R.commits + 0.1];
  [...document.querySelectorAll('#r-checks li')].forEach((li, i) => enter(li, t, checks[i], 0.3, 6));

  // Rows: first they come in one by one and count up, then every tab change moves them to their new places.
  const move = tab === 0 ? 0 : easeInOut(prog(t, since, 0.5));
  const prevTab = TABS[Math.max(0, tab - 1)];
  const curTab = TABS[tab];
  slots.forEach((slot, i) => place(slot, easeOut(prog(t, R.rows + i * 0.05, 0.3))));
  for (const row of rows) {
    const a = ORDER[prevTab].get(row.person);
    const b = ORDER[curTab].get(row.person);
    const pos = lerp(a, b, move);
    const moving = a !== b && move > 0 && move < 1;
    const appear = easeOut(prog(t, R.rows + a * 0.05, 0.3));
    const slide = tab === 0 ? (1 - appear) * 8 : 0;
    place(row.el, tab === 0 ? appear : 1, `translateY(${(pos * 54 + slide).toFixed(3)}px)`);
    // A row on the move is lifted on an opaque strip so that rows passing each other never mix their text.
    row.lift.style.opacity = moving ? Math.min(1, 4 * Math.sin(Math.PI * move)).toFixed(4) : '0';
    row.el.style.zIndex = moving ? (b < a ? 20 + (a - b) : 10 + (b - a)) : 0;
    const value = tab === 0
      ? row.person.public * easeOut(prog(t, R.rows + a * 0.05, 0.5))
      : lerp(row.person[prevTab], row.person[curTab], easeInOut(prog(t, since, 0.45)));
    row.num.textContent = fmt(value);
  }
}

// ---------- badge ----------
const rollEl = $('#b-roll');
const blurEl = $('#roll-blur feGaussianBlur');
// The width of every number, so that the badge can ease from one width to the next instead of jumping.
const ROLL_WIDTH = (() => {
  $('#s-badge').style.display = 'block';
  const widths = RANKS.map((rank) => { rollEl.children[0].textContent = rank; return rollEl.children[0].getBoundingClientRect().width; });
  $('#s-badge').style.display = '';
  return widths;
})();
/** Where the odometer is: 0 is RANKS[0] at rest, 11.5 is halfway between RANKS[11] and RANKS[12]. */
function rollPosition(t) {
  let x = 0;
  for (const r of ROLL) {
    if (t < r.start - EPS) break;
    x = lerp(r.from, r.to, (r.ease ?? smooth)(prog(t, r.start, r.dur)));
  }
  return x;
}
const confetti = (() => {
  const rnd = mulberry32(42);
  const host = $('#b-confetti');
  return Array.from({ length: 18 }, (_, i) => {
    const el = document.createElement('i');
    const size = 5 + Math.round(rnd() * 3);
    el.style.width = el.style.height = `${size}px`;
    el.style.background = ['#39d353', '#26a641', '#2ea043', '#3fb950'][i % 4];
    host.append(el);
    const angle = -Math.PI * (0.08 + 0.84 * rnd()); // upwards, fanned out
    const speed = 110 + rnd() * 150;
    return { el, x: 40 + rnd() * 230, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, spin: (rnd() - 0.5) * 500 };
  });
})();
const SNIPPET_LENGTH = SNIPPET.reduce((n, [, text]) => n + text.length, 0);
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function renderBadge(t) {
  const B = T.badge;
  enter($('#b-card'), t, B.start, 0.4, 14);
  enter($('#b-eyebrow'), t, B.start + 0.1, 0.3, 6);
  enter($('#b-head'), t, B.start + 0.2, 0.35, 8);
  enter($('#b-sub'), t, B.start + 0.35, 0.35, 6);
  enter($('#b-code'), t, B.start + 0.5, 0.35, 8);
  enter($('#b-hello'), t, B.start + 0.25, 0.3, 6);
  [...document.querySelectorAll('#b-card .skel')].forEach((el, i) => enter(el, t, B.start + 0.3 + i * 0.04, 0.3, 0));

  const x = rollPosition(t);
  const i = Math.min(Math.floor(x + EPS), RANKS.length - 1);
  const f = i >= RANKS.length - 1 ? 0 : Math.max(0, x - i);
  const [now, next] = rollEl.children;
  const H = 30; // one line of the badge
  now.textContent = RANKS[i];
  place(now, 1 - f, `translateY(${(-f * H * 0.6).toFixed(3)}px)`);
  next.textContent = RANKS[Math.min(i + 1, RANKS.length - 1)];
  place(next, f, `translateY(${((1 - f) * H * 0.6).toFixed(3)}px)`);
  // Motion blur along the roll, in proportion to how far the numbers travel during one frame.
  const travel = Math.abs(rollPosition(t + 0.025) - rollPosition(t - 0.025)) * H * 0.6;
  blurEl.setAttribute('stdDeviation', `0 ${Math.min(1.5, travel * 0.07).toFixed(2)}`);
  rollEl.style.filter = travel > 0.01 ? 'url(#roll-blur)' : '';
  rollEl.style.width = `${lerp(ROLL_WIDTH[i], ROLL_WIDTH[Math.min(i + 1, RANKS.length - 1)], f).toFixed(3)}px`;
  $('#b-msg').style.background = mixColor(badgeColor(RANKS[i]), badgeColor(RANKS[Math.min(i + 1, RANKS.length - 1)]), f, 0.05);
  // At #1 the badge swells once and settles; it starts and ends without a jump.
  const pop = prog(t, NUMBER_ONE, 0.55);
  const swell = 1 + 0.11 * Math.sin(Math.PI * pop ** 0.75) ** 2;
  const appear = easeOut(prog(t, B.start + 0.5, 0.3));
  place($('#b-shield'), appear, `translateY(${((1 - appear) * 6).toFixed(3)}px) scale(${swell.toFixed(4)})`);
  for (const c of confetti) {
    const age = t - NUMBER_ONE;
    const life = prog(t, NUMBER_ONE, 0.95);
    const x = c.x + c.vx * age;
    const y = 233 + c.vy * age + 0.5 * 420 * age * age;
    place(c.el, life <= 0 || life >= 1 ? 0 : 1 - life ** 3, `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${(c.spin * age).toFixed(1)}deg)`);
  }

  // The snippet types itself; the caret is there only while typing.
  const typed = Math.floor(prog(t, B.type, B.typeFor) * SNIPPET_LENGTH + EPS);
  let left = typed;
  let html = '';
  for (const [cls, text] of SNIPPET) {
    if (left <= 0) break;
    html += `<span class="${cls}">${escapeHtml(text.slice(0, left))}</span>`;
    left -= text.length;
  }
  if (t >= B.type - 0.2 - EPS && typed < SNIPPET_LENGTH) html += '<i class="caret"></i>';
  $('#b-code').innerHTML = html;
}

// ---------- intro, promises, outro ----------
function renderIntro(t) {
  const e = easeOut(prog(t, 0.25, 0.4));
  place($('#i-mark'), e, `scale(${lerp(0.8, 1, e).toFixed(4)})`);
  const w = easeOut(prog(t, 0.45, 0.45));
  place($('#i-word'), w, `translateX(${((1 - w) * -12).toFixed(3)}px)`);
  enter($('#i-tag'), t, 0.95, 0.4, 8);
  renderField(introField, t);
}
function renderOpen(t) {
  const O = T.open;
  enter($('#o-eyebrow'), t, O.start, 0.3, 6);
  enter($('#o-head'), t, O.start + 0.05, 0.35, 8);
  [...document.querySelectorAll('.promise')].forEach((el, i) => enter(el, t, O.start + 0.3 + i * 0.2, 0.35, 10));
}
function renderOutro(t) {
  const U = T.outro;
  const e = easeOut(prog(t, U.start + 0.05, 0.4));
  place($('#u-mark'), e, `scale(${lerp(0.8, 1, e).toFixed(4)})`);
  const w = easeOut(prog(t, U.start + 0.15, 0.4));
  place($('#u-word'), w, `translateX(${((1 - w) * -12).toFixed(3)}px)`);
  enter($('#u-q'), t, U.start + 0.4, 0.35, 8);
  enter($('#u-cta'), t, U.start + 0.65, 0.35, 8);
  enter($('#u-facts'), t, U.start + 0.9, 0.35, 0);
  renderField(outroField, t);
}

function render(t) {
  if (scene($('#s-intro'), t, T.intro)) renderIntro(t);
  if (scene($('#s-rank'), t, T.rank)) renderRank(t);
  if (scene($('#s-badge'), t, T.badge)) renderBadge(t);
  if (scene($('#s-open'), t, T.open)) renderOpen(t);
  if (scene($('#s-outro'), t, T.outro)) renderOutro(t);
}

/** Flat, saturated spots to sample when checking the fades: name, stage coordinates, and the fade to watch. */
function probes() {
  const spot = (name, sel, at, window, dx = null) => {
    render(at);
    const box = document.querySelector(sel).getBoundingClientRect();
    return { name, x: dx === null ? box.left + box.width / 2 : box.left + dx, y: box.top + box.height / 2, rest: at, from: window[0], to: window[1] };
  };
  const cellOf = (field, level) => field.find(({ cell }) => cell.style.background === cell.style.background && getComputedStyle(cell).backgroundColor === level).cell;
  const tag = (cells, rgb, id) => { cellOf(cells, rgb).id = id; return `#${id}`; };
  const I = T.intro, R = T.rank, B = T.badge, O = T.open, U = T.outro;
  const list = [
    spot('intro: logo square (green)', '#i-mark rect:nth-child(6)', 2.5, [I.out, I.end]),
    spot('intro: brightest field cell (green)', tag(introField, 'rgb(57, 211, 83)', 'p-i4'), 2.5, [I.out, I.end]),
    spot('intro: mid field cell (green)', tag(introField, 'rgb(0, 109, 50)', 'p-i2'), 2.5, [I.out, I.end]),
    spot('rankings: tab underline (green)', '#r-underline', 7.6, [R.out, R.end]),
    spot('rankings: check circle (dark green)', '#r-checks li:nth-child(1) .tick', 7.6, [R.out, R.end], 2),
    spot('badge: blue #42 fading in', '#b-msg', B.count, [B.start + 0.5, B.start + 0.8], 3),
    spot('badge: gold #1 fading out', '#b-msg', 11.4, [B.out, B.end], 3),
    spot('promises: icon tile (dark green)', '.promise .tile', 13.8, [O.out, O.end], 4),
    spot('outro: button (green)', '#u-cta', 16.5, [U.out, U.end], 12),
    spot('outro: logo square (green)', '#u-mark rect:nth-child(6)', 16.5, [U.out, U.end]),
    spot('outro: brightest field cell (green)', tag(outroField, 'rgb(57, 211, 83)', 'p-u4'), 16.5, [U.out, U.end]),
  ];
  render(0);
  return list;
}

window.demo = { DURATION, render, probes, T, REEL, reelPosition };
render(0);
