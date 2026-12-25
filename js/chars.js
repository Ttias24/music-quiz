// Online characters: drawing, animations, the lobby builder and the strip at the bottom of the screen.
// Everything is SVG moved with CSS transforms and the Web Animations API, so it runs on the GPU and stays smooth.
window.NDChars = (() => {
'use strict';
const DEC = { '50s': '#d4a373', '60s': '#ff8a3d', '70s': '#f2c14e', '80s': '#ff5ad1', '90s': '#8bd450', '2000s': '#39c6f4', '2010s': '#9d8cff', '2020s': '#2ee6b6' };
const REACTS = ['😍', '🔥', '😂', '😱', '👏', '🥲', '💃', '🤯'];
const COLORS = ['#ff3d7f', '#4b48ff', '#39e75f', '#ff6b35', '#ffd23f', '#2ec5f0', '#a66bff', '#e8343a', '#19c4a6', '#e9ecf5', '#9a6a45', '#6b7088'];
const ACCENTS = ['#ffd23f', '#ff3d7f', '#2ec5f0', '#ffffff', '#24252e', '#39e75f', '#a66bff', '#ff6b35', '#e8343a', '#3b2a8c'];
const BODY = 'M50 158 C46 118 48 66 66 46 C78 33 102 33 113 48 C128 68 130 118 126 158 Z';

const shade = (h, f) => { const n = parseInt(h.slice(1), 16); const m = x => Math.round(f < 0 ? x * (1 + f) : x + (255 - x) * f); return '#' + [n >> 16, n >> 8 & 255, n & 255].map(v => m(v).toString(16).padStart(2, '0')).join(''); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const f1 = n => (+n).toFixed(1);
const fillOf = c => c.startsWith('var') ? `style="fill:${c}"` : `fill="${c}"`;
const starPts = (R, r, cx = 0, cy = 0) => Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R; return `${f1(cx + Math.cos(a) * q)},${f1(cy + Math.sin(a) * q)}`; }).join(' ');
/* points along a quadratic curve (for chains, pearls, flowers): [x, y, angle] */
const along = (p0, p1, p2, n, pad = 0) => Array.from({ length: n }, (_, i) => { const t = pad + (1 - 2 * pad) * i / (n - 1), u = 1 - t; return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1], Math.atan2(2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0])) * 180 / Math.PI]; });
const flower = (x, y, s, col, mid = '#ffd23f') => `<g transform="translate(${f1(x)} ${f1(y)}) scale(${s})">${[0, 72, 144, 216, 288].map(a => `<ellipse cy="-3.6" rx="2.6" ry="3.6" ${fillOf(col)} transform="rotate(${a})"/>`).join('')}<circle r="2" fill="${mid}"/></g>`;
let UID = 0;
const A = 'style="fill:var(--a);stroke:var(--a2)" stroke-width="1.3"', A2 = 'style="fill:var(--a2)"';

/* ---------- Eye shapes (where the eyes sit) ---------- */
const g2 = (x, y, r, p) => ({ x, y, r, p });
const SHAPES = {
  round: { label: 'Round', eyes: [g2(76, 78, 11, 4.6), g2(101, 78, 11, 4.6)] },
  big: { label: 'Big', eyes: [g2(75, 77, 13.5, 5.4), g2(102, 77, 13.5, 5.4)] },
  small: { label: 'Small', eyes: [g2(77, 80, 8, 3.4), g2(99, 80, 8, 3.4)] },
  wonky: { label: 'Wonky', eyes: [g2(74, 77, 13, 5.2), g2(102, 81, 8.5, 3.8)] },
  close: { label: 'Close-set', eyes: [g2(80, 77, 9.5, 4), g2(97.5, 77, 9.5, 4)] },
  lashes: { label: 'Lashes', lashes: true, eyes: [g2(76, 79, 10.5, 4.6), g2(101, 79, 10.5, 4.6)] },
  cyclops: { label: 'Cyclops', eyes: [g2(88.5, 80, 15, 6.4)] },
  three: { label: 'Three eyes', eyes: [g2(73, 84, 9.5, 4), g2(103, 84, 9.5, 4), g2(88, 64, 8, 3.4)] },
};
/* ---------- Eye looks (what's inside the eye). iris = the part that follows the pointer ---------- */
const rg = (id, stops) => `<radialGradient id="${id}">${stops.map(([o, c]) => `<stop offset="${o}" ${c.startsWith('var') ? `style="stop-color:${c}"` : `stop-color="${c}"`}/>`).join('')}</radialGradient>`;
const veins = (r, col, w = .9) => [25, 75, 150, 205, 250, 330].map((a, i) => { const t = a * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), r1 = r * .97, r2 = r * (.45 + (i % 2) * .1), b = (i % 2 ? .25 : -.25); return `<path d="M${f1(c * r1)} ${f1(s * r1)} Q${f1(c * r * .7 - s * r * b)} ${f1(s * r * .7 + c * r * b)} ${f1(c * r2)} ${f1(s * r2)} M${f1(c * r * .78)} ${f1(s * r * .78)} l${f1(-s * r * .18 - c * r * .1)} ${f1(c * r * .18 - s * r * .1)}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round" opacity=".85"/>`; }).join('');
const LOOKS = {
  classic: { label: 'Classic', fill: () => '#fff', iris: e => `<circle r="${e.p}" fill="#14141a"/><circle cx="${f1(-e.p * .35)}" cy="${f1(-e.p * .35)}" r="${f1(Math.max(1, e.p * .3))}" fill="#fff" opacity=".85"/>`, m: e => [e.r - e.p - 1.2, e.r - e.p - 1.2], ph: e => e.p },
  anime: { label: 'Anime', defs: id => rg(id + 'g', [[0, '#ffffff'], [.25, 'var(--a3)'], [.7, 'var(--a)'], [1, 'var(--a2)']]), fill: () => '#fff',
    iris: (e, id) => `<circle r="${f1(e.r * .8)}" fill="url(#${id}g)"/><circle r="${f1(e.r * .38)}" fill="#0d1030"/><circle cx="${f1(-e.r * .3)}" cy="${f1(-e.r * .32)}" r="${f1(e.r * .23)}" fill="#fff"/><circle cx="${f1(e.r * .3)}" cy="${f1(e.r * .27)}" r="${f1(e.r * .1)}" fill="#fff"/>`, m: e => [e.r * .24, e.r * .22], ph: e => e.r * .62 },
  bloodshot: { label: 'Bloodshot', fill: () => '#fff4f2', deco: e => `<circle r="${f1(e.r * .9)}" fill="none" stroke="#ffb0b8" stroke-width="${f1(e.r * .18)}" opacity=".55"/>${veins(e.r, '#df2c43')}`,
    iris: e => `<circle r="${f1(e.r * .38)}" fill="#6b4020"/><circle r="${f1(e.r * .16)}" fill="#111"/><circle cx="${f1(-e.r * .14)}" cy="${f1(-e.r * .14)}" r="${f1(e.r * .08)}" fill="#fff"/>`, m: e => [e.r * .48, e.r * .48], ph: e => e.r * .38 },
  cat: { label: 'Cat', defs: id => rg(id + 'g', [[0, '#f6ff9a'], [.55, '#a9db3c'], [1, '#4f7d12']]), fill: id => `url(#${id}g)`,
    iris: e => `<ellipse rx="${f1(e.r * .14)}" ry="${f1(e.r * .74)}" fill="#0b0b0b"/><circle cx="${f1(-e.r * .32)}" cy="${f1(-e.r * .36)}" r="${f1(e.r * .1)}" fill="#fff" opacity=".8"/>`, m: e => [e.r * .52, e.r * .18], ph: e => e.r * .74 },
  goat: { label: 'Goat', defs: id => rg(id + 'g', [[0, '#fff0b0'], [.6, '#f0b429'], [1, '#9a6200']]), fill: id => `url(#${id}g)`,
    iris: e => `<rect x="${f1(-e.r * .58)}" y="${f1(-e.r * .17)}" width="${f1(e.r * 1.16)}" height="${f1(e.r * .34)}" rx="${f1(e.r * .16)}" fill="#0b0b0b"/>`, m: e => [e.r * .28, e.r * .5], ph: e => e.r * .17 },
  demon: { label: 'Demon', glow: 'glow-red', defs: id => rg(id + 'g', [[0, '#fff3a0'], [.28, '#ff7a1a'], [.68, '#d40000'], [1, '#2a0000']]), fill: id => `url(#${id}g)`,
    iris: e => `<ellipse rx="${f1(e.r * .12)}" ry="${f1(e.r * .76)}" fill="#0b0000"/>`, m: e => [e.r * .5, e.r * .14], ph: e => e.r * .76 },
  alien: { label: 'Alien', defs: id => rg(id + 'g', [[0, '#4b4f7a'], [.6, '#15162a'], [1, '#040408']]), fill: id => `url(#${id}g)`,
    iris: e => `<ellipse cx="${f1(-e.r * .3)}" cy="${f1(-e.r * .32)}" rx="${f1(e.r * .3)}" ry="${f1(e.r * .2)}" fill="#fff" opacity=".9" transform="rotate(-30 ${f1(-e.r * .3)} ${f1(-e.r * .32)})"/><circle cx="${f1(e.r * .3)}" cy="${f1(e.r * .32)}" r="${f1(e.r * .1)}" fill="#fff" opacity=".7"/>`, m: e => [e.r * .25, e.r * .25], ph: e => e.r * .3 },
  robot: { label: 'Robot', glow: 'glow-cyan', fill: () => '#0b1418', deco: e => Array.from({ length: Math.floor(e.r * 2 / 3) }, (_, i) => `<path d="M${-e.r} ${f1(-e.r + 1.5 + i * 3)} h${e.r * 2}" stroke="#163640" stroke-width=".8"/>`).join(''),
    iris: e => `<rect x="${f1(-e.r * .36)}" y="${f1(-e.r * .36)}" width="${f1(e.r * .72)}" height="${f1(e.r * .72)}" rx="${f1(e.r * .14)}" fill="#3ff0ff"/><rect x="${f1(-e.r * .2)}" y="${f1(-e.r * .2)}" width="${f1(e.r * .2)}" height="${f1(e.r * .2)}" fill="#e8ffff" opacity=".8"/>`, m: e => [e.r * .45, e.r * .45], ph: e => e.r * .36 },
  void: { label: 'Void', glow: 'glow-white', fill: () => '#030305', iris: e => `<circle r="${f1(e.r * .17)}" fill="#fff"/>`, m: e => [e.r * .6, e.r * .6], ph: e => e.r * .17 },
  galaxy: { label: 'Galaxy', glow: 'glow-pink', defs: id => rg(id + 'g', [[0, '#5a3fc0'], [.6, '#24135e'], [1, '#0a0420']]), fill: id => `url(#${id}g)`,
    deco: e => [[.5, -.35, .07], [-.45, .4, .06], [.2, .6, .05], [-.6, -.2, .05], [.62, .25, .06], [-.15, -.62, .05]].map(([x, y, s]) => `<circle cx="${f1(x * e.r)}" cy="${f1(y * e.r)}" r="${f1(s * e.r + .3)}" fill="#fff"/>`).join(''),
    iris: e => `<circle r="${f1(e.r * .34)}" fill="#ffd9ff" opacity=".45"/><circle r="${f1(e.r * .2)}" fill="#fff"/>`, m: e => [e.r * .45, e.r * .45], ph: e => e.r * .3 },
  zombie: { label: 'Zombie', fill: () => '#dfe8cc', deco: e => veins(e.r, '#8a9a70', .8), iris: e => `<circle r="${f1(e.r * .14)}" fill="#2a2a2a"/>`, m: e => [e.r * .6, e.r * .6], ph: e => e.r * .14 },
  doll: { label: 'Doll buttons', fill: () => 'none', noRing: true,
    iris: e => `<circle r="${f1(e.r * .78)}" fill="#1d1e26" stroke="#454857" stroke-width="1.4"/><circle r="${f1(e.r * .56)}" fill="none" stroke="#454857" stroke-width=".8"/>${[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => `<circle cx="${f1(x * e.r * .2)}" cy="${f1(y * e.r * .2)}" r="${f1(e.r * .09)}" fill="#000"/>`).join('')}<path d="M${f1(-e.r * .2)} ${f1(-e.r * .2)} L${f1(e.r * .2)} ${f1(e.r * .2)} M${f1(e.r * .2)} ${f1(-e.r * .2)} L${f1(-e.r * .2)} ${f1(e.r * .2)}" stroke="#efe6cf" stroke-width="1.3"/>`, m: e => [e.r * .1, e.r * .1], ph: e => e.r * .78 },
};

/* ---------- Hats ---------- */
const HATS = {
  none: { label: 'None', svg: '' },
  beanie: { label: 'Beanie', svg: u => `<clipPath id="${u}bn"><path d="M60 58 Q58 16 89 15 Q120 16 118 58 Z"/></clipPath>
    <path d="M60 58 Q58 16 89 15 Q120 16 118 58 Z" style="fill:var(--a)"/>
    <g clip-path="url(#${u}bn)" style="stroke:var(--a2)" stroke-width="1.6" fill="none" opacity=".55">${[66, 77, 89, 101, 112].map(x => `<path d="M${x} 16 l3 4 l-3 4 l3 4 l-3 4 l3 4 l-3 4 l3 4 l-3 4"/>`).join('')}</g>
    <path d="M66 30 Q89 17 112 30" stroke="#fff" stroke-width="2.5" fill="none" opacity=".22" stroke-linecap="round"/>
    <rect x="56" y="47" width="66" height="14" rx="7" style="fill:var(--a2)"/>
    <g stroke="rgba(0,0,0,.2)" stroke-width="1.2">${Array.from({ length: 15 }, (_, i) => `<path d="M${60 + i * 4} 48.5 v11"/>`).join('')}</g>
    <circle cx="90" cy="15" r="8" fill="#d9dce8"/><circle cx="89" cy="12" r="7.5" fill="#fff"/><circle cx="84" cy="9" r="4" fill="#fff"/><circle cx="94" cy="9" r="4" fill="#fff"/><circle cx="89" cy="6" r="4" fill="#fff"/><circle cx="86" cy="9" r="1.6" fill="#e9ebf2"/>` },
  party: { label: 'Party hat', svg: u => `<g transform="rotate(-10 89 42)"><clipPath id="${u}pt"><path d="M73 41 L89 0 L105 41 Q89 47 73 41 Z"/></clipPath>
    <path d="M73 41 L89 0 L105 41 Q89 47 73 41 Z" style="fill:var(--a)"/>
    <g clip-path="url(#${u}pt)"><path d="M64 40 L114 26 M64 28 L114 14 M64 16 L114 2" stroke="#fff" stroke-width="4.5" opacity=".85"/><path d="M89 0 L105 41 Q100 43.5 95 44 Z" fill="#000" opacity=".14"/></g>
    <path d="M72 41.5 Q89 48 106 41.5" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round"/>
    <path d="M72 41.5 Q89 48 106 41.5" fill="none" stroke="#ffd23f" stroke-width="4" stroke-linecap="round" stroke-dasharray="0.1 4"/>
    <path d="M89 0 l-7 -5 M89 0 l7 -5 M89 0 l0 -9 M89 0 l-8 1 M89 0 l8 1" stroke="#ffd23f" stroke-width="2.3" stroke-linecap="round"/><circle cx="89" cy="0" r="3.6" fill="#ffd23f"/></g>` },
  tophat: { label: 'Top hat', svg: `<g transform="rotate(-7 89 40)"><rect x="73" y="4" width="32" height="36" rx="3" fill="#1d1e26"/><rect x="77" y="7" width="5" height="20" rx="2.5" fill="#fff" opacity=".12"/>
    <rect x="73" y="28" width="32" height="7" style="fill:var(--a)"/>
    <g transform="rotate(14 101 22)"><rect x="96" y="14" width="10" height="13" rx="1" fill="#f4ecd8" stroke="#c9b98f" stroke-width=".8"/><text x="101" y="24.5" font-size="8.5" text-anchor="middle" fill="#1d1e26" font-weight="700">♪</text></g>
    <ellipse cx="89" cy="40" rx="27" ry="5.5" fill="#1d1e26"/><path d="M66 39 Q89 35.5 112 39" stroke="#fff" opacity=".15" stroke-width="1.5" fill="none"/></g>` },
  crown: { label: 'Crown', svg: u => `<linearGradient id="${u}gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe98a"/><stop offset="1" stop-color="#f0a800"/></linearGradient>
    <path d="M71 44 L67 18 L79 30 L89 9 L99 30 L111 18 L107 44 Z" fill="url(#${u}gd)" stroke="#b9860b" stroke-width="1.5" stroke-linejoin="round"/>
    <rect x="69" y="37" width="40" height="8" rx="2" fill="#e5a400" stroke="#b9860b" stroke-width="1.3"/>
    <circle cx="67" cy="18" r="2.8" fill="#fff"/><circle cx="89" cy="9" r="3" fill="#fff"/><circle cx="111" cy="18" r="2.8" fill="#fff"/>
    <path d="M89 22 l3.5 5 l-3.5 5 l-3.5 -5 Z" fill="#ff3d7f" stroke="#a3124c" stroke-width=".8"/><circle cx="79" cy="41" r="2.3" fill="#2ec5f0"/><circle cx="89" cy="41" r="2.5" fill="#39e75f"/><circle cx="99" cy="41" r="2.3" fill="#a66bff"/>` },
  cap: { label: 'Cap', svg: `<path d="M61 52 Q61 21 89 20 Q117 21 117 52 Z" style="fill:var(--a)"/>
    <path d="M89 21 L89 46 M75 24 Q71 38 69 50 M103 24 Q107 38 109 50" stroke="rgba(0,0,0,.18)" stroke-width="1.2" fill="none"/>
    <path d="M67 32 Q75 23 85 22" stroke="#fff" stroke-width="2" opacity=".25" fill="none" stroke-linecap="round"/>
    <circle cx="89" cy="36" r="6.5" fill="#fff"/><text x="89" y="39.8" font-size="9.5" text-anchor="middle" fill="#1b1d27" font-weight="700">♪</text>
    <path d="M57 51 Q89 43 121 51 Q125 53 123 56.5 Q89 61 55 56.5 Q53 53 57 51 Z" style="fill:var(--a)"/>
    <path d="M55 56.5 Q89 61 123 56.5 Q123.5 58.6 120 59.4 Q89 64 58 59.4 Q54.5 58.6 55 56.5 Z" style="fill:var(--a2)"/>
    <path d="M57 51 Q89 43 121 51" stroke="#000" opacity=".2" stroke-width="1.5" fill="none"/>
    <path d="M60 54 Q89 48.5 118 54" stroke="#fff" stroke-width="1" stroke-dasharray="2 2" opacity=".5" fill="none"/>
    <path d="M65 52.5 Q76 50 86 49.5" stroke="#fff" stroke-width="1.6" opacity=".22" fill="none" stroke-linecap="round"/>
    <circle cx="89" cy="20.5" r="3" style="fill:var(--a2)"/>` },
  santa: { label: 'Santa hat', svg: `<path d="M61 54 Q59 20 90 15 Q118 12 132 38 Q127 46 121 41 Q114 28 110 30 Q118 41 117 54 Z" fill="#d7263d"/>
    <path d="M110 30 Q117 40 117 54 L110 54 Q111 41 105 33 Z" fill="#9e1228" opacity=".55"/><path d="M70 26 Q82 17 96 17" stroke="#fff" stroke-width="2" opacity=".25" fill="none" stroke-linecap="round"/>
    ${Array.from({ length: 10 }, (_, i) => `<circle cx="${59 + i * 6.7}" cy="${52 + (i % 2) * 1.5}" r="6.3" fill="#fff" stroke="#e1e4ee" stroke-width=".8"/>`).join('')}
    <circle cx="131" cy="45" r="6.5" fill="#fff" stroke="#e1e4ee" stroke-width=".8"/><circle cx="127" cy="42" r="3.5" fill="#fff"/><circle cx="134" cy="41" r="3.5" fill="#fff"/>` },
  phones: { label: 'Headphones', svg: `<path d="M54 76 Q52 24 89 24 Q126 24 124 76" fill="none" stroke="#2a2b35" stroke-width="6.5" stroke-linecap="round"/><path d="M58 60 Q60 30 89 29" fill="none" stroke="#4a4d60" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M72 27 Q89 21 106 27" fill="none" style="stroke:var(--a)" stroke-width="6" stroke-linecap="round"/>
    <rect x="41" y="61" width="17" height="30" rx="8" ${A}/><rect x="53" y="64" width="7" height="24" rx="3.5" fill="#2a2b35"/><circle cx="48" cy="76" r="3" fill="#fff" opacity=".35"/>
    <rect x="120" y="61" width="17" height="30" rx="8" ${A}/><rect x="118" y="64" width="7" height="24" rx="3.5" fill="#2a2b35"/><circle cx="130" cy="76" r="3" fill="#fff" opacity=".35"/>
    <text class="nt" x="138" y="58" style="fill:var(--a)">♪</text><text class="nt n2" x="28" y="56" style="fill:var(--a)">♫</text>` },
  wizard: { label: 'Wizard', svg: u => `<linearGradient id="${u}wz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6252e0"/><stop offset=".55" stop-color="#3b2a9c"/><stop offset="1" stop-color="#22175f"/></linearGradient>
    <ellipse cx="89" cy="45" rx="35" ry="7.5" fill="#1d1450"/>
    <path d="M67 46 Q75 31 82 18 Q90 4 103 1 Q114 -1 120 7 Q121 10.5 118 10 Q113 5 107 8 Q100 14 101 25 Q102 36 111 46 Q89 51 67 46 Z" fill="url(#${u}wz)"/>
    <path d="M79 41 Q83 28 90 15 M95 43 Q93.5 30 97 15" stroke="#160f40" stroke-width="1.3" opacity=".5" fill="none" stroke-linecap="round"/>
    <path d="M72 39 Q77 29 83 20" stroke="#fff" stroke-width="2" opacity=".2" fill="none" stroke-linecap="round"/>
    <polygon points="${starPts(3.8, 1.6, 84, 31)}" fill="#ffd23f"/><polygon points="${starPts(2.6, 1.1, 97, 13)}" fill="#ffd23f"/><polygon points="${starPts(2.2, .9, 100, 33)}" fill="#fff"/>
    <path d="M93 18.5 a4.4 4.4 0 1 0 2.6 7.6 a3.4 3.4 0 1 1 -2.6 -7.6 Z" fill="#ffd23f"/>
    <circle cx="77" cy="36" r=".9" fill="#fff"/><circle cx="90" cy="27" r=".8" fill="#fff"/><circle cx="104" cy="5" r=".8" fill="#fff"/><circle cx="88" cy="38" r=".7" fill="#ffd23f"/>
    <path d="M68.5 42 Q89 47.5 109.5 42 L111 46 Q89 51 67 46 Z" style="fill:var(--a)"/><path d="M68.5 42 Q89 47.5 109.5 42" style="stroke:var(--a2)" stroke-width="1" fill="none"/>
    <rect x="84.5" y="43.6" width="9" height="5.6" rx="1" fill="none" stroke="#ffd23f" stroke-width="1.6"/><path d="M89 44.4 v4" stroke="#ffd23f" stroke-width="1.3"/>
    <path d="M54 45 A35 7.5 0 0 0 124 45 A35 4 0 0 1 54 45 Z" fill="#2c2078"/><path d="M58 49 Q89 55.5 120 49" stroke="#fff" stroke-width="1" opacity=".15" fill="none"/>
    <polygon points="${starPts(3.6, 1.5, 119.5, 10.5)}" fill="#ffd23f" stroke="#c99400" stroke-width=".6"/>` },
  viking: { label: 'Viking', svg: `<path d="M65 46 Q49 42 46 18 Q55 34 71 37 Z" fill="#f3ead2" stroke="#c9b98f" stroke-width="1.2"/><path d="M113 46 Q129 42 132 18 Q123 34 107 37 Z" fill="#f3ead2" stroke="#c9b98f" stroke-width="1.2"/>
    <path d="M52 30 l3 -1 M50 24 l3 -1 M126 30 l-3 -1 M128 24 l-3 -1" stroke="#c9b98f" stroke-width="1"/>
    <path d="M62 53 Q62 21 89 21 Q116 21 116 53 Z" fill="#9aa3b5"/><path d="M70 30 Q80 23 90 23" stroke="#fff" stroke-width="2.5" opacity=".35" fill="none" stroke-linecap="round"/>
    <path d="M89 22 L89 47" stroke="#7c8597" stroke-width="5"/><rect x="60" y="45" width="58" height="10" rx="3" fill="#7c8597"/>
    ${[66, 76, 86, 96, 106, 113].map(x => `<circle cx="${x}" cy="50" r="1.8" fill="#d5dae5"/>`).join('')}` },
  cowboy: { label: 'Cowboy', svg: u => `<linearGradient id="${u}cb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cf9a6b"/><stop offset="1" stop-color="#8f5f39"/></linearGradient>
    <path d="M36 40 Q44 55 89 55 Q134 55 142 40 Q146 54 130 61 Q89 70 48 61 Q32 54 36 40 Z" fill="#9a6a45"/>
    <path d="M61 58 Q58 32 70 22 Q79 16 86 23 Q89 26 92 23 Q99 16 108 22 Q120 32 117 58 Q89 61 61 58 Z" fill="url(#${u}cb)"/>
    <path d="M89 26 Q87 36 89 45" stroke="#6e4527" stroke-width="1.4" fill="none" opacity=".7"/><path d="M66 44 Q66 31 73 24" stroke="#fff" opacity=".22" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M60.5 47 Q89 51.5 117.5 47 L117.8 53 Q89 57.5 60.7 53 Z" style="fill:var(--a)"/>
    <circle cx="104" cy="51.8" r="2.6" fill="#e9ecf5" stroke="#9aa1b5" stroke-width=".8"/><circle cx="104" cy="51.8" r="1" fill="#9aa1b5"/>
    <path d="M61 58 Q89 61 117 58" stroke="#5e3b20" stroke-width="1.5" opacity=".55" fill="none"/>
    <path d="M42 56 Q89 68 136 56" stroke="#c4936a" stroke-width="1.3" fill="none" opacity=".8"/><path d="M38 43 Q42 52 52 56 M140 43 Q136 52 126 56" stroke="#c4936a" stroke-width="1.2" fill="none" opacity=".6"/>` },
  chef: { label: 'Chef hat', svg: `<circle cx="74" cy="21" r="11" fill="#fff" stroke="#dfe2ea" stroke-width="1"/><circle cx="104" cy="21" r="11" fill="#fff" stroke="#dfe2ea" stroke-width="1"/>
    <circle cx="81" cy="11.5" r="9.5" fill="#fff" stroke="#dfe2ea" stroke-width="1"/><circle cx="97" cy="11.5" r="9.5" fill="#fff" stroke="#dfe2ea" stroke-width="1"/><circle cx="89" cy="9" r="11.5" fill="#fff" stroke="#dfe2ea" stroke-width="1"/>
    <path d="M80 6 Q86 1 93 2" stroke="#e6e8ef" stroke-width="1.5" fill="none"/>
    <path d="M66 46 Q89 50 112 46 L110 27 Q89 30 68 27 Z" fill="#fff" stroke="#dfe2ea" stroke-width="1"/>
    <path d="M68 27 Q89 30 110 27" stroke="#d3d7e2" stroke-width="2" fill="none"/><path d="M77 30 L76.5 47.5 M89 30.5 L89 48.5 M101 30 L101.5 47.5" stroke="#e3e6ee" stroke-width="1.4"/>` },
  pirate: { label: 'Pirate', svg: `<path d="M49 47 Q57 19 89 21 Q121 19 129 47 Q119 37 89 39 Q59 37 49 47 Z" fill="#1f2029" stroke="#ffcc33" stroke-width="1.6"/>
    <path d="M60 50 Q62 32 89 31 Q116 32 118 50 Q104 45 89 46 Q74 45 60 50 Z" fill="#2a2b36"/>
    <circle cx="89" cy="31" r="5" fill="#fff"/><rect x="86.5" y="34" width="5" height="3" rx="1" fill="#fff"/><circle cx="87" cy="30.5" r="1.3" fill="#1f2029"/><circle cx="91" cy="30.5" r="1.3" fill="#1f2029"/>
    <path d="M80 36 L98 42 M98 36 L80 42" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>` },
  halo: { label: 'Halo', svg: `<g class="halo"><ellipse cx="89" cy="15" rx="20" ry="5.5" fill="none" stroke="#ffe27a" stroke-width="4.5" style="filter:drop-shadow(0 0 3px #ffd23f)"/><ellipse cx="89" cy="15" rx="20" ry="5.5" fill="none" stroke="#fffbe0" stroke-width="1.4"/></g>` },
  horns: { label: 'Devil horns', svg: `<path d="M71 45 Q59 31 65 12 Q70 28 81 37 Z" fill="#d7263d" stroke="#8e1020" stroke-width="1.3"/><path d="M107 45 Q119 31 113 12 Q108 28 97 37 Z" fill="#d7263d" stroke="#8e1020" stroke-width="1.3"/><path d="M68 34 Q66 26 66 19 M110 34 Q112 26 112 19" stroke="#fff" opacity=".35" stroke-width="1.4" fill="none"/>` },
  catears: { label: 'Cat ears', svg: () => { const ear = `<path d="M60 58 C56 44 56 28 61 16 Q63 12 67 15 C76 22 83 30 88 40 Z" style="fill:var(--c)"/>
    <path d="M60 58 C56 44 56 28 61 16 Q63 12 67 15 C76 22 83 30 88 40" fill="none" style="stroke:var(--c2)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M64 47 C62 37 62 28 64.5 22 Q66 20 68 22 C74 28 78 33 81 39 C74 40 68 43 64 47 Z" fill="#ff9ab8"/>
    <path d="M64 47 C62 37 62 28 64.5 22" fill="none" stroke="#e5789a" stroke-width="1.2" opacity=".7"/>
    <path d="M66 44 q1 -5 -0.5 -9 M69.5 42 q0.8 -5 -0.6 -9 M73 41 q0.6 -4 -0.8 -7" fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity=".85"/>`;
    return ear + `<g transform="translate(178 0) scale(-1 1)">${ear}</g>`; } },
  bunny: { label: 'Bunny ears', svg: () => {
    const up = 'M-6.5 3 C-11 -14 -10 -36 -3 -45 Q0 -48 3 -45 C10 -36 11 -14 6.5 3', upIn = 'M-3 -1 C-6 -14 -6 -32 -1.5 -39.5 Q0 -41.5 1.5 -39.5 C6 -32 6 -14 3 -1 Z';
    const fl = 'M-6.5 3 C-9 -10 -8 -22 -4 -28 C2 -38 14 -40 20 -34 Q22 -30 17 -28 C10 -27 7 -22 6 -14 C5 -8 6 -3 6.5 3', flIn = 'M-2.5 -1 C-5 -12 -4 -22 -1 -26 C4 -33 12 -35 16 -32 C10 -31 5 -26 3 -18 C2 -10 2.5 -5 2.5 -1 Z';
    const ear = (d, din, t) => `<g transform="${t}"><path d="${d} Z" style="fill:var(--c)"/><path d="${d}" fill="none" style="stroke:var(--c2)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><path d="${din}" fill="#ff9ab8"/></g>`;
    return ear(up, upIn, 'translate(79 44) rotate(-12)') + ear(fl, flIn, 'translate(99 44) rotate(10)'); } },
  mohawk: { label: 'Mohawk', svg: `<path d="M71 45 L67 24 L77 32 L77 12 L85 29 L89 3 L93 29 L101 12 L101 32 L111 24 L107 45 Z" style="fill:var(--a);stroke:var(--a2)" stroke-width="1.5" stroke-linejoin="round"/><path d="M80 30 L79 18 M89 28 L89 10 M98 30 L99 18" stroke="#fff" opacity=".3" stroke-width="1.4"/>` },
  cone: { label: 'Traffic cone', svg: `<g transform="translate(0 -5) rotate(8 89 44)"><path d="M75 44 L85 6 Q89 2 93 6 L103 44 Z" fill="#ff7a1a"/><path d="M80 26 L98 26 L96.4 19 L81.6 19 Z" fill="#fff"/><path d="M77 36 L101 36 L99.8 31 L78.2 31 Z" fill="#fff"/>
    <path d="M85 8 L78 42" stroke="#ffb27a" stroke-width="1.6" opacity=".8"/><rect x="66" y="42" width="46" height="7" rx="1.5" fill="#ff7a1a" stroke="#c85500" stroke-width="1.2"/></g>` },
  propeller: { label: 'Propeller', svg: u => `<g transform="translate(0 -4)"><clipPath id="${u}pc"><path d="M70 46 Q71 26 89 26 Q107 26 108 46 Z"/></clipPath><path d="M70 46 Q71 26 89 26 Q107 26 108 46 Z" style="fill:var(--a)"/>
    <g clip-path="url(#${u}pc)"><path d="M89 26 L72 47 L81 47 Z" fill="#ffd23f"/><path d="M89 26 L97 47 L106 47 Z" fill="#2ec5f0"/></g><rect x="68" y="43" width="42" height="5" rx="2.5" style="fill:var(--a2)"/>
    <rect x="87.5" y="18" width="3" height="10" fill="#555"/><g transform="translate(89 18)"><g class="prop"><ellipse cx="-10" rx="10" ry="2.8" fill="#ff3d7f"/><ellipse cx="10" rx="10" ry="2.8" fill="#2ec5f0"/></g></g><circle cx="89" cy="18" r="2.6" fill="#ffd23f"/></g>` },
  antenna: { label: 'Antennae', svg: `<g class="ant"><path d="M82 40 Q78 26 80 14 Q81 8 77 4" fill="none" style="stroke:var(--c2)" stroke-width="2.6" stroke-linecap="round"/><circle cx="77" cy="4" r="4.5" style="fill:var(--a)"/><circle cx="75.5" cy="2.5" r="1.4" fill="#fff" opacity=".7"/></g>
    <g class="ant a2"><path d="M96 40 Q100 26 98 14 Q97 8 101 4" fill="none" style="stroke:var(--c2)" stroke-width="2.6" stroke-linecap="round"/><circle cx="101" cy="4" r="4.5" style="fill:var(--a)"/><circle cx="99.5" cy="2.5" r="1.4" fill="#fff" opacity=".7"/></g>` },
  flowers: { label: 'Flower crown', svg: () => { const pts = along([60, 50], [89, 36], [118, 50], 7); const cols = ['var(--a)', '#fff', '#ff9ab8', '#ffd23f', 'var(--a)', '#fff', '#ff9ab8'];
    return `<path d="M58 51 Q89 35 120 51" stroke="#3a9d3a" stroke-width="3" fill="none"/>${pts.map(([x, y]) => `<ellipse cx="${f1(x + 4)}" cy="${f1(y + 2)}" rx="4" ry="2" fill="#4caf50" transform="rotate(30 ${f1(x + 4)} ${f1(y + 2)})"/>`).join('')}${pts.map(([x, y], i) => flower(x, y, 1, cols[i], i % 2 ? '#ff6b35' : '#ffd23f')).join('')}`; } },
};

/* ---------- Neckwear ---------- */
const NECK = {
  none: { label: 'None', svg: '' },
  scarf: { label: 'Striped scarf', svg: u => `<clipPath id="${u}sc"><path d="M49 112 Q88 127 127 112 L128 124 Q88 139 48 124 Z"/><path d="M103 126 L116 123 L121 149 L108 152 Z"/></clipPath>
    <path d="M103 126 L116 123 L121 149 L108 152 Z" style="fill:var(--a)"/><path d="M49 112 Q88 127 127 112 L128 124 Q88 139 48 124 Z" style="fill:var(--a)"/>
    <g clip-path="url(#${u}sc)" fill="#fff" opacity=".85">${[54, 66, 78, 90, 102, 114, 126].map(x => `<path d="M${x} 108 l5 0 l-2 34 l-5 0 Z"/>`).join('')}<path d="M100 131 L124 127 L125 131 L101 135 Z"/><path d="M101 140 L125 136 L126 140 L102 144 Z"/></g>
    <path d="M108 152 l0 5 M111 151.5 l0 5 M114 151 l0 5 M117 150 l0 5 M120 149.5 l0 5" style="stroke:var(--a)" stroke-width="2" stroke-linecap="round"/>
    <path d="M50 113 Q88 128 126 113" fill="none" stroke="#000" opacity=".12" stroke-width="1.5"/>` },
  bowtie: { label: 'Bow tie', svg: `<g transform="translate(88 120)"><path d="M0 0 L-15 -9 Q-18 0 -15 9 Z M0 0 L15 -9 Q18 0 15 9 Z" ${A} stroke-linejoin="round"/>
    ${[[-10, -3], [-11, 4], [-6, 1], [10, -3], [11, 4], [6, 1]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="#fff" opacity=".9"/>`).join('')}
    <path d="M-4 -3 L-12 -7 M-4 3 L-12 7 M4 -3 L12 -7 M4 3 L12 7" style="stroke:var(--a2)" stroke-width=".9" opacity=".6"/><rect x="-4" y="-5" width="8" height="10" rx="2.5" ${A2}/></g>` },
  tie: { label: 'Shirt & tie', svg: u => `<path d="M72 109 L88 119 L79 127 Z" fill="#fff" stroke="#cfd3de" stroke-width="1"/><path d="M104 109 L88 119 L97 127 Z" fill="#fff" stroke="#cfd3de" stroke-width="1"/>
    <clipPath id="${u}tc"><path d="M85.5 123 L90.5 123 L95 147 L88 155 L81 147 Z"/></clipPath><path d="M85.5 123 L90.5 123 L95 147 L88 155 L81 147 Z" style="fill:var(--a)"/>
    <g clip-path="url(#${u}tc)" style="stroke:var(--a2)" stroke-width="2.2">${[0, 7, 14, 21, 28].map(d => `<path d="M78 ${124 + d} L98 ${116 + d}"/>`).join('')}</g>
    <path d="M84 116 L92 116 L90.5 123.5 L85.5 123.5 Z" ${A2}/>` },
  bandana: { label: 'Bandana', svg: `<path d="M50 112 Q88 125 126 112 L118 119 L89 147 L58 119 Z" ${A}/>
    <g fill="none" stroke="#fff" stroke-width="1.1" opacity=".85"><path d="M73 122 q-3 3 0 6 q3 1 3 -3"/><path d="M101 122 q3 3 0 6 q-3 1 -3 -3"/><path d="M87 133 q-3 3 0 6 q3 1 3 -3"/></g>
    <g fill="#fff" opacity=".85"><circle cx="66" cy="120" r="1.3"/><circle cx="110" cy="120" r="1.3"/><circle cx="88" cy="124" r="1.6"/><circle cx="80" cy="131" r="1"/><circle cx="96" cy="131" r="1"/></g>
    <circle cx="52" cy="113" r="4" ${A2}/><path d="M50 114 l-7 5 M50 112 l-7 -3" style="stroke:var(--a2)" stroke-width="3.2" stroke-linecap="round"/>` },
  chain: { label: 'Gold chain', svg: u => `<linearGradient id="${u}gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0a0"/><stop offset="1" stop-color="#e0a000"/></linearGradient>
    ${along([57, 108], [88, 136], [119, 108], 15).map(([x, y, a], i) => `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="2.9" ry="1.9" fill="none" stroke="${i % 2 ? '#e0a000' : '#ffd54a'}" stroke-width="1.5" transform="rotate(${f1(a + (i % 2) * 90)} ${f1(x)} ${f1(y)})"/>`).join('')}
    <circle cx="88" cy="131" r="9.5" fill="url(#${u}gc)" stroke="#b9860b" stroke-width="1.6"/><circle cx="88" cy="131" r="6.8" fill="none" stroke="#b9860b" stroke-width=".8"/>
    <text x="88" y="135.5" font-size="12" text-anchor="middle" fill="#7a5600" font-weight="700">♪</text><path d="M83 126 l2 -2" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>` },
  bell: { label: 'Bell collar', svg: `<path d="M50 113 Q88 129 126 113" fill="none" style="stroke:var(--a)" stroke-width="7" stroke-linecap="round"/>
    ${along([50, 113], [88, 129], [126, 113], 9, .05).map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.4" fill="#e9ecf5"/>`).join('')}
    <g class="bellg"><path d="M80.5 133 Q80 121 88 120 Q96 121 95.5 133 Z" fill="#ffcc33" stroke="#d29b00" stroke-width="1.3"/><path d="M79 133 L97 133" stroke="#d29b00" stroke-width="2.2" stroke-linecap="round"/><circle cx="88" cy="135" r="2" fill="#a77700"/><path d="M84 124 Q83 128 84 131" stroke="#fff" stroke-width="1.3" opacity=".6" fill="none"/></g>` },
  pearls: { label: 'Pearls', svg: along([56, 109], [88, 133], [120, 109], 17).map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="2.6" fill="#fbf7f0" stroke="#d9d2c4" stroke-width=".6"/><circle cx="${f1(x - .8)}" cy="${f1(y - .8)}" r=".8" fill="#fff"/>`).join('') },
  lei: { label: 'Flower lei', svg: along([52, 110], [88, 134], [124, 110], 12).map(([x, y], i) => flower(x, y, 1.15, ['#ff3d7f', '#ffd23f', '#ff8a3d', '#fff', '#a66bff'][i % 5], i % 2 ? '#ff6b35' : '#fff2a8')).join('') },
  cape: { label: 'Superhero cape', back: `<g class="capeflow"><path d="M54 110 Q40 136 34 158 L142 158 Q136 136 122 110 Z" style="fill:var(--a)"/><path d="M122 110 Q136 136 142 158 L130 158 Q126 136 114 114 Z" fill="#000" opacity=".15"/></g>`,
    svg: `<path d="M53 111 Q88 124 123 111" fill="none" style="stroke:var(--a2)" stroke-width="3.5" stroke-linecap="round"/><circle cx="55" cy="113" r="4.5" fill="#ffd23f" stroke="#c99400" stroke-width="1.2"/><circle cx="121" cy="113" r="4.5" fill="#ffd23f" stroke="#c99400" stroke-width="1.2"/>` },
  spikes: { label: 'Spiked collar', svg: `<path d="M51 113 Q88 129 125 113" fill="none" stroke="#24252e" stroke-width="7.5" stroke-linecap="round"/>
    ${along([51, 113], [88, 129], [125, 113], 8, .06).map(([x, y, a]) => `<path d="M-3.4 2 L0 10 L3.4 2 Z" fill="#cfd5e2" stroke="#8d95a8" stroke-width=".8" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(a)})"/>`).join('')}` },
  medal: { label: 'Winner medal', svg: `<path d="M79 111 L86 131 L91 131 L84 111 Z" style="fill:var(--a)"/><path d="M97 111 L90 131 L85 131 L92 111 Z" style="fill:var(--a2)"/><path d="M80.5 111 L87 129 M95.5 111 L89 129" stroke="#fff" stroke-width="1" opacity=".6"/>
    <circle cx="88" cy="136" r="9" fill="#ffcc33" stroke="#c99400" stroke-width="1.6"/><circle cx="88" cy="136" r="6.3" fill="none" stroke="#c99400" stroke-width=".8"/><text x="88" y="140.2" font-size="11" text-anchor="middle" fill="#7a5600" font-weight="800" font-family="Barlow Condensed, sans-serif">1</text>` },
  tinsel: { label: 'Christmas tinsel', svg: `<path d="M50 112 Q88 131 126 112" fill="none" style="stroke:var(--a)" stroke-width="8" stroke-dasharray="1 1.6" stroke-linecap="round"/><path d="M50 112 Q88 131 126 112" fill="none" stroke="#ffd23f" stroke-width="5" stroke-dasharray="1 2.4" stroke-linecap="round"/>
    ${[[63, 123, '#e8343a'], [80, 129, '#2ec5f0'], [97, 128, '#ffd23f'], [113, 122, '#e8343a']].map(([x, y, c]) => `<path d="M${x} ${y - 4} v3" stroke="#999" stroke-width="1"/><circle cx="${x}" cy="${y + 1.5}" r="3.4" fill="${c}"/><circle cx="${x - 1}" cy="${y + .5}" r="1" fill="#fff" opacity=".7"/>`).join('')}` },
  ruff: { label: 'Frilly ruff', svg: `${along([50, 113], [88, 133], [126, 113], 11).map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y + 2)}" r="6.4" fill="#fff" stroke="#d5d8e2" stroke-width="1"/>`).join('')}${along([56, 112], [88, 128], [120, 112], 9).map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="4.4" fill="#fff" stroke="#e1e4ec" stroke-width=".8"/>`).join('')}` },
};

const GLOVES = {
  noodle: { label: 'Noodle', svg: `<circle r="4.6" style="fill:var(--c);stroke:var(--c2)" stroke-width="1.6"/>` },
  glove: { label: 'Cartoon glove', svg: `<circle cx="-6" cy="-1" r="2.8" fill="#fff" stroke="#2a2a33" stroke-width="1.2"/><circle r="6.8" fill="#fff" stroke="#2a2a33" stroke-width="1.4"/><path d="M-2.2 0 v4.5 M1.4 0 v4.5" stroke="#8a90a0" stroke-width="1.1" stroke-linecap="round"/><rect x="-5" y="-11" width="10" height="4.5" rx="2" fill="#fff" stroke="#2a2a33" stroke-width="1.2"/>` },
  mitten: { label: 'Mitten', svg: `<ellipse cx="-6" cy="-1.5" rx="2.8" ry="3.6" ${A}/><ellipse rx="6.6" ry="7.4" ${A}/><rect x="-5.5" y="-12" width="11" height="5" rx="2" fill="#fff"/>` },
  boxing: { label: 'Boxing glove', svg: `<rect x="-4.5" y="-13" width="9" height="6" rx="1.5" fill="#fff" stroke="#bbb"/><circle r="8.2" fill="#e5313a" stroke="#9e1a22" stroke-width="1.4"/><ellipse cx="-2.5" cy="-3" rx="2.5" ry="1.6" fill="#fff" opacity=".45"/>` },
  paw: { label: 'Paw', svg: `<circle r="6.5" style="fill:var(--c);stroke:var(--c2)" stroke-width="1.5"/><circle cx="-3" cy="2.6" r="1.4" fill="#ff9ab8"/><circle cx="0" cy="3.8" r="1.4" fill="#ff9ab8"/><circle cx="3" cy="2.6" r="1.4" fill="#ff9ab8"/><ellipse cx="0" cy="-1" rx="2.6" ry="2" fill="#ff9ab8"/>` },
  claw: { label: 'Robot claw', svg: `<path d="M-2 2 Q-9 6 -5 13 M2 2 Q9 6 5 13" stroke="#9aa1b5" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="-5.6" y="-9" width="11.2" height="12.5" rx="2.6" fill="#7d8499"/><rect x="-5.6" y="-4" width="11.2" height="2" fill="#5f6578"/><circle cy="2" r="1.6" fill="#c3c8d6"/>` },   // the housing covers the arm's end
};
// Painted gear: a PNG on the full character frame (x 0..150, y -20..160), or on the held-item frame (x -30..30, y -60..20).
const img = src => `<image href="${src}" x="0" y="-20" width="150" height="180"/>`;
const heldImg = src => `<image href="${src}" x="-30" y="-60" width="60" height="80"/>`;
// Clothing: drawn on the body (clipped to it), under neckwear, eyes and mouth. `free` is drawn unclipped (a painted dress can flare out).
const SHIRT = 'M30 112 Q88 126 146 112 L146 170 L30 170 Z';
const CLOTHES = {
  none: { label: 'None', svg: '' },
  tshirt: { label: 'T-shirt', svg: `<path d="${SHIRT}" style="fill:var(--a)"/><path d="M30 112 Q88 126 146 112" fill="none" style="stroke:var(--a2)" stroke-width="4"/><polygon transform="translate(96 142)" points="${'0,-7 2,-2.2 7,-2.2 3,1 4.4,6 0,3 -4.4,6 -3,1 -7,-2.2 -2,-2.2'}" fill="#fff" opacity=".85"/>` },
  hoodie: { label: 'Hoodie', svg: `<path d="M30 104 Q88 122 146 104 L146 170 L30 170 Z" style="fill:var(--a)"/><path d="M30 104 Q88 122 146 104" fill="none" style="stroke:var(--a2)" stroke-width="6"/>
    <path d="M66 139 L110 139 L115 160 L61 160 Z" style="fill:var(--a2)" opacity=".55"/><path d="M82 120 L80.5 134 M94 120 L95.5 134" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><circle cx="80.4" cy="135.2" r="1.6" fill="#fff"/><circle cx="95.6" cy="135.2" r="1.6" fill="#fff"/>` },
  overalls: { label: 'Overalls', svg: `<path d="M58 106 L74 128 M118 106 L102 128" stroke="#3d6bb3" stroke-width="6" stroke-linecap="round"/><path d="M30 144 L70 144 L70 126 L106 126 L106 144 L146 144 L146 170 L30 170 Z" fill="#3d6bb3"/>
    <rect x="80" y="132" width="16" height="10" rx="1.5" fill="none" stroke="#2a4f8a" stroke-width="1.3" stroke-dasharray="2 1.4"/><circle cx="74" cy="128.5" r="2.3" fill="#ffd23f" stroke="#b9860b"/><circle cx="102" cy="128.5" r="2.3" fill="#ffd23f" stroke="#b9860b"/><path d="M88 150 L88 170" stroke="#2a4f8a" stroke-width="1.2"/>` },
  tuxedo: { label: 'Tuxedo', svg: `<path d="M30 106 Q88 118 146 106 L146 170 L30 170 Z" fill="#1d1e26"/><path d="M73 113 L88 152 L103 113 Q88 118 73 113 Z" fill="#fff"/>
    <path d="M73 113 L88 152 L79 116 Z M103 113 L88 152 L97 116 Z" fill="#30323f"/><circle cx="88" cy="128" r="1.3" fill="#1d1e26"/><circle cx="88" cy="137" r="1.3" fill="#1d1e26"/><circle cx="88" cy="157" r="1.6" fill="#444757"/>` },
  jumper: { label: 'Striped jumper', svg: `<path d="M30 106 Q88 120 146 106 L146 170 L30 170 Z" style="fill:var(--a)"/>${[124, 136, 148].map(y => `<rect x="30" y="${y}" width="116" height="5" fill="#fff" opacity=".8"/>`).join('')}
    <path d="M30 106 Q88 120 146 106" fill="none" style="stroke:var(--a2)" stroke-width="5"/>` },
  labcoat: { label: 'Lab coat', svg: `<path d="M30 106 Q88 116 146 106 L146 170 L30 170 Z" fill="#f4f6fb"/><path d="M79 113 L88 160 L97 113 Q88 117 79 113 Z" style="fill:var(--c)"/>
    <path d="M79 113 L88 160 L97 113" fill="none" stroke="#c9cedb" stroke-width="1.4"/><rect x="58" y="136" width="14" height="11" fill="none" stroke="#c9cedb" stroke-width="1.3"/><path d="M61 136 L61 130" stroke="#2e6bd6" stroke-width="1.8" stroke-linecap="round"/><circle cx="101" cy="132" r="1.4" fill="#aab0c0"/><circle cx="101" cy="146" r="1.4" fill="#aab0c0"/>` },
};
// Held items: in the free hand (the right one; the left presses the buzzer). Origin = the grip, up = -y. `tip` is where effects start.
// anim: magic, slash, eat, sing, hug, squeak, shake, pop
const HELD = {
  none: { label: 'Nothing', svg: '' },
  wand: { label: 'Magic wand', anim: 'magic', grip: 'pinch', tip: [0, -48.3], svg: `<g transform="translate(0 0) scale(1.15)"><rect x="-1.6" y="-37" width="3.2" height="44" rx="1.2" fill="#7a4a9e" stroke="#cbb3e6" stroke-width=".5"/><rect x="-1.7" y="-37" width="3.4" height="7" rx="1.2" fill="#fff"/><polygon transform="translate(0 -42)" points="${starPts(7, 3)}" fill="#ffd23f" stroke="#c99400" stroke-width="1"/></g>` },
  sword: { label: 'Sword', anim: 'slash', grip: 'fist', txt: 'SHING!', tip: [0, -54], svg: `<path d="M-2.6 -10 L-2.6 -48 L0 -54 L2.6 -48 L2.6 -10 Z" fill="#e3e8f1" stroke="#8d95a8" stroke-width=".9"/><path d="M0 -12 L0 -48" stroke="#aeb5c6" stroke-width=".9"/><rect x="-9" y="-11.5" width="18" height="3.6" rx="1.4" fill="#d9a400" stroke="#9a7400" stroke-width=".7"/><rect x="-1.8" y="-8" width="3.6" height="18" fill="#6b3f22"/><circle cy="11.6" r="2.9" fill="#d9a400" stroke="#9a7400" stroke-width=".7"/>` },
  bat: { label: 'Baseball bat', anim: 'slash', grip: 'fist', txt: 'BONK!', tip: [0, -41], svg: `<g transform="translate(0 5)"><path d="M-1.9 6 L-3 -14 Q-5 -40 -3.8 -46 Q0 -49.5 3.8 -46 Q5 -40 3 -14 L1.9 6 Z" fill="#dcaa72" stroke="#9b6a3a" stroke-width="1"/><ellipse cy="6.6" rx="3.4" ry="1.6" fill="#9b6a3a"/><path d="M-2.2 -2 L2.2 -4 M-2.3 2 L2.3 0" stroke="#24252e" stroke-width="1.4"/></g>` },
  club: { label: 'Caveman club', anim: 'slash', grip: 'fist', txt: 'BONK!', tip: [0, -40], svg: `<g transform="translate(0 6)"><path d="M-2.4 6 L-3.2 -12 Q-11 -30 -6.5 -44 Q0 -52 6.5 -44 Q11 -30 3.2 -12 L2.4 6 Z" fill="#8a5a33" stroke="#5c3a1e" stroke-width="1.2"/><circle cx="-3" cy="-30" r="1.6" fill="#5c3a1e"/><circle cx="3.5" cy="-38" r="1.3" fill="#5c3a1e"/><circle cx="2" cy="-22" r="1.1" fill="#5c3a1e"/></g>` },
  lollipop: { label: 'Lollipop', anim: 'eat', grip: 'pinch', tip: [0, -36.8], svg: `<g transform="translate(0 0) scale(1.15)"><rect x="-1" y="-25" width="2" height="31" rx="1" fill="#f4f0e6"/><circle cy="-32" r="9" fill="#ff3d7f"/><path d="M0 -32 m-1.5 0 a1.5 1.5 0 0 1 3 0 a3 3 0 0 1 -6 0 a4.5 4.5 0 0 1 9 0 a6 6 0 0 1 -12 0" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".9"/></g>` },
  icecream: { label: 'Ice cream', anim: 'eat', grip: 'fist', tip: [0, -40], svg: `<g transform="translate(0 3) scale(1.25)"><path d="M-6.5 -13 L0 7 L6.5 -13 Z" fill="#e0a35a" stroke="#b07a3a" stroke-width=".8"/><path d="M-4.5 -9 L2.5 -1 M-1.5 -12 L4.5 -6 M4.5 -9 L-2.5 -1 M1.5 -12 L-4.5 -6" stroke="#b07a3a" stroke-width=".7"/><circle cy="-17" r="7.2" fill="#ffb6d0"/><circle cy="-27" r="6.4" fill="#7b4a2c"/><circle cx="1.5" cy="-34.5" r="2.4" fill="#e8343a"/><path d="M1.5 -36.5 q1 -3 3.5 -3.5" stroke="#2f7d32" stroke-width=".8" fill="none"/></g>` },
  mic: { label: 'Microphone', anim: 'sing', grip: 'fist', tip: [0, -21], svg: `<g transform="translate(0 -3) scale(1.5)"><path d="M-2.8 -6 L-2 10.5 L2 10.5 L2.8 -6 Z" fill="#2a2c38"/><circle cy="-11" r="6.2" fill="#b8bfcd" stroke="#7d8499" stroke-width="1"/><path d="M-5 -13 H5 M-5.6 -10 H5.6 M-4.6 -7 H4.6 M-2 -16.5 V-5.5 M2 -16.5 V-5.5" stroke="#7d8499" stroke-width=".6"/></g>` },
  teddy: { label: 'Teddy bear', anim: 'hug', grip: 'wrap', tip: [0, -30], svg: `<g transform="translate(0 0) scale(1.5)"><circle cx="-5.6" cy="-25" r="3" fill="#b07a4a"/><circle cx="5.6" cy="-25" r="3" fill="#b07a4a"/><ellipse cy="-5" rx="8" ry="9" fill="#b07a4a"/><circle cy="-19" r="7" fill="#c48b58"/><ellipse cy="-16.5" rx="3.2" ry="2.4" fill="#ecd2b0"/><circle cy="-17.3" r="1" fill="#2a1a10"/><circle cx="-2.6" cy="-21" r=".9" fill="#2a1a10"/><circle cx="2.6" cy="-21" r=".9" fill="#2a1a10"/><ellipse cy="-4" rx="4.5" ry="5" fill="#ecd2b0" opacity=".7"/></g>` },
  duck: { label: 'Rubber duck', anim: 'squeak', grip: 'palm', tip: [11, -27], svg: `<g transform="translate(8.5 -3.4) scale(1.45)"><ellipse cy="-5" rx="9.5" ry="7" fill="#ffd23f" stroke="#e0a800" stroke-width=".8"/><circle cx="3.5" cy="-14.5" r="5.6" fill="#ffd23f" stroke="#e0a800" stroke-width=".8"/><path d="M8 -14 Q12.5 -13.5 12 -11.5 Q10 -10.5 7.8 -11.6 Z" fill="#ff8a3d"/><circle cx="5" cy="-16" r="1" fill="#24252e"/><path d="M-6 -6 Q-2 -2 3 -5" stroke="#e0a800" stroke-width="1" fill="none"/></g>` },
  maracas: { label: 'Maracas', anim: 'shake', grip: 'fist', tip: [0, -29.7], svg: `<g transform="translate(0 0) scale(1.35)"><rect x="-1.4" y="-12" width="2.8" height="21" rx="1" fill="#8a5a33"/><ellipse cy="-20" rx="7" ry="9" fill="#e8343a" stroke="#a81e24" stroke-width=".8"/><path d="M-6.6 -20 L-4 -23 L-1.3 -20 L1.3 -23 L4 -20 L6.6 -23" stroke="#ffd23f" stroke-width="1.6" fill="none"/><path d="M-5 -14 L5 -14" stroke="#39e75f" stroke-width="1.4"/></g>` },
  popper: { label: 'Party popper', anim: 'pop', grip: 'fist', tip: [0, -28.4], svg: `<g transform="translate(0 3) scale(1.4)"><path d="M-2.4 6 L-8 -20 L8 -20 L2.4 6 Z" fill="#a66bff" stroke="#6a3fc0" stroke-width=".8"/><path d="M-6.8 -14 L6.8 -14 M-5.4 -7 L5.4 -7 M-4 0 L4 0" stroke="#ffd23f" stroke-width="2"/><ellipse cy="-20" rx="8" ry="2" fill="#5a2fa8"/><path d="M0 6 q2 4 -1 7" stroke="#fff" stroke-width=".8" fill="none"/></g>` },
};
// ---------- Hands that hold something ----------
// Each item names a grip; each glove style has its own colours. A grip is two layers: `back` behind the item, `front` over it.
// Origin = the middle of the hand, up = -y, the arm comes in from above.
const HAND = {
  noodle: { f: 'var(--c)', l: 'var(--c2)' },
  glove: { f: '#fff', l: '#2a2a33', cuff: 1 },
  mitten: { f: 'var(--a)', l: 'var(--a2)', cuff: 1, one: 1 },
  boxing: { f: '#e5313a', l: '#9e1a22', cuff: 1, one: 1, shine: 1 },
  paw: { f: 'var(--c)', l: 'var(--c2)', nails: 1 },
  claw: { f: '#aab1c4', l: '#4d5366', metal: 1 },
};
// A finger: a rounded stroke with an outline. d = path, w = thickness.
const finger = (h, d, w) => `<path d="${d}" fill="none" style="stroke:${h.l}" stroke-width="${f1(w + 2.2)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" style="stroke:${h.f}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const flesh = (h, d) => `<path d="${d}" style="fill:${h.f};stroke:${h.l}" stroke-width="1.2" stroke-linejoin="round"/>`;
const nail = (h, x, y) => h.nails ? `<circle cx="${x}" cy="${y}" r="1.1" fill="#fff"/>` : '';
const bolt = (x, y) => `<circle cx="${x}" cy="${y}" r="2" fill="#e3e8f1" stroke="#4d5366" stroke-width=".9"/>`;
const gloss = (h, x, y) => h.shine ? `<ellipse cx="${x}" cy="${y}" rx="2.6" ry="1.5" fill="#fff" opacity=".45"/>` : '';
const GRIPS = {
  // Closed around a handle: swords, bats, microphones
  fist: h => h.metal
    ? { back: flesh(h, 'M-3 -8 L7 -8 Q9.5 -8 9.5 -5 L9.5 5 Q9.5 8 7 8 L-3 8 Z'), front: finger(h, 'M7 -4.4 Q-1 -7.4 -6 -2.6', 3.6) + finger(h, 'M7 4 Q-1 1 -6 5.8', 3.6) + bolt(7, -4.4) + bolt(7, 4) }
    : h.one
    ? { back: '', front: flesh(h, 'M-5 -8 Q1 -10 6 -8 Q10 -6 9.6 0 Q10 7 5 8.6 Q0 9.8 -5 8 Q-8 6.4 -7.6 0 Q-8 -6.4 -5 -8 Z') + finger(h, 'M-5 2.4 Q-3 -3 2.6 -3.2', 4.4) + gloss(h, 5, -5) }
    : { back: flesh(h, 'M-2 -8.4 L5 -8.4 Q10 -7 9.8 0 Q10 7 5 8.6 L-2 8.6 Z'), front: [5.4, .4, -4.6].map(y => finger(h, `M6 ${y} L-4.6 ${y}`, 4) + nail(h, -5, y)).join('') + finger(h, 'M-5.4 3.6 Q-4 -1 2 -2.2', 3.8) },
  // Thin sticks: wand, lollipop. Thumb and pointing finger on the stick, the rest curled.
  pinch: h => h.metal
    ? { back: flesh(h, 'M1 0 L8 0 Q9.6 0 9.6 2 L9.6 7 Q9.6 9 7.6 9 L1 9 Q-1 9 -1 7 L-1 2 Q-1 0 1 0 Z'), front: finger(h, 'M7 2 Q7 -5 .6 -6', 3.2) + finger(h, 'M0 4 Q-5.4 0 -.8 -4.2', 3.2) + bolt(6.6, 3) + bolt(.8, 5.6) }
    : h.one
    ? { back: finger(h, 'M-3 4 Q-5 -2 -.4 -5.4', 4), front: flesh(h, 'M.4 -8.6 Q5 -9.4 8.4 -4 Q11 2 8 6.6 Q4 10.4 -1.6 8 Q-5 5.6 -3 2 Q1.6 .6 .2 -4 Q-1.6 -7.4 .4 -8.6 Z') + gloss(h, 6, -3) }
    : { back: flesh(h, 'M-3 1 Q1 -3 7 -3 Q10.4 1 8.6 6 Q5 10 -1 8.6 Q-4.6 6 -3 1 Z') + finger(h, 'M-2.6 4 Q-5.4 -1 -.8 -4.8', 3.6), front: finger(h, 'M6.6 7 L1.4 7.2', 3.2) + finger(h, 'M7.4 3.2 L.6 3.2', 3.5) + finger(h, 'M7 -.6 Q6 -5.6 1 -7', 3.6) + nail(h, .8, -7) },
  // An open hand, palm up, the item sitting on it: the duck
  palm: h => h.metal
    ? { back: '', front: finger(h, 'M0 1.6 L15 1.6 Q19 1 19.4 -3.4', 3.6) + finger(h, 'M0 1.6 Q-3.6 0 -3 -4.6', 3.6) + bolt(0, 1.6) + bolt(14.6, 1.6) }
    : { back: h.one ? '' : finger(h, 'M11 1 L19 -1.6', 3.2), front: flesh(h, 'M-5.6 -3 Q-6.4 5 1 7.4 Q8 9 14 6.4 Q' + (h.one ? '21.6 3.6 20.6 -.6 Q18.6 -3.6 14 -.4' : '17 5 16 1.4') + ' Q8 2.6 3 -.4 Q0 -5.4 -3 -5.8 Q-5.2 -5.6 -5.6 -3 Z')
      + (h.one ? '' : finger(h, 'M12 3.8 L19.4 2', 3.4) + nail(h, 19.6, 2) + `<path d="M9 5.4 L12.4 4.8" style="stroke:${h.f}" stroke-width="3.2" stroke-linecap="round"/>`) + finger(h, 'M-1.6 1 Q1 -2 1.4 -6', h.one ? 4.2 : 3.6) + gloss(h, 8, 5) },
  // An arm around something soft: the fingers come round its side. The item covers the wrist.
  wrap: h => h.metal
    ? { back: '', front: finger(h, 'M15 -5 Q10 -8 6.6 -4', 3.4) + finger(h, 'M15 3 Q10 0 6.6 4', 3.4) }
    : h.one
    ? { back: '', front: flesh(h, 'M12.4 -7.8 Q6 -8.6 4 -4 Q2.8 1 6 4.4 Q9.4 7.2 13.6 5 Q17.2 2.4 16.8 -2 Q16.4 -7 12.4 -7.8 Z') + gloss(h, 11.6, -5) }
    : { back: '', front: [4.6, 0, -4.6].map((y, i) => finger(h, `M14 ${y} Q10 ${y - .6} ${[7.2, 5.6, 6.4][i]} ${f1(y + .8)}`, 3.8) + nail(h, [7, 5.4, 6.2][i], f1(y + .8))).join('') },
};
const cuffSVG = h => h.cuff ? `<rect x="-5.8" y="-13.4" width="11.6" height="5.4" rx="2.2" fill="#fff" style="stroke:${h.l}" stroke-width="1.2"/>` : h.metal ? '<rect x="-4.6" y="-13" width="9.2" height="6" rx="1.6" fill="#7d8499" stroke="#4d5366" stroke-width="1"/>' : '';
const dome = (fill, extra = '') => `<path d="M17 148 L17 140 Q28 129 39 140 L39 148 Z" ${fill}/>${extra}`;
const shine = o => `<path d="M22 137 Q26 134 31 134" stroke="#fff" stroke-width="2" opacity="${o}" fill="none" stroke-linecap="round"/>`;
const BUTTONS = {
  flat: { label: 'Classic: confetti', cap: `<rect x="18" y="135" width="20" height="13" rx="2" fill="#e01e2a"/>`, base: `<rect x="9" y="146" width="38" height="12" fill="#5b5f72"/>` },
  arcade: { label: 'Arcade: pixels', cap: dome('fill="#e8253f"', shine(.5)), base: `<rect x="8" y="145" width="40" height="13" rx="3" fill="#3b3e50"/><rect x="8" y="145" width="40" height="3.5" rx="1.5" fill="#55597a"/>` },
  mine: { label: 'Your colour: paint', cap: dome('style="fill:var(--c);stroke:var(--c2)" stroke-width="1.5"', shine(.45)), base: `<rect x="8" y="145" width="40" height="13" rx="3" fill="#2b2d3a"/>` },
  mushroom: { label: 'Mushroom: spores', cap: `<path d="M12 148 L12 145 Q13 133 28 133 Q43 133 44 145 L44 148Z" fill="#e8253f"/><circle cx="22" cy="139" r="2.3" fill="#fff"/><circle cx="33" cy="137.5" r="2" fill="#fff"/><circle cx="39" cy="142" r="1.6" fill="#fff"/>`, base: `<rect x="15" y="146" width="26" height="12" rx="3" fill="#efe6d2"/>` },
  gold: { label: 'Gold: money', cap: dome('fill="#ffc83d" stroke="#d29b00" stroke-width="1.3"', shine(.7)), base: `<rect x="8" y="145" width="40" height="13" rx="3" fill="#3b3e50"/><rect x="8" y="145" width="40" height="3" fill="#ffc83d"/><text x="28" y="155.5" font-size="7" text-anchor="middle" fill="#ffc83d" font-weight="800">$</text>` },
  emergency: { label: 'Emergency: siren', cap: `<path d="M15 148 L15 141 Q28 126 41 141 L41 148Z" fill="#ff2020"/>${shine(.5)}`, base: u => `<clipPath id="${u}eb"><rect x="7" y="145" width="42" height="13" rx="2"/></clipPath><g clip-path="url(#${u}eb)"><rect x="7" y="145" width="42" height="13" fill="#ffd23f"/><path d="M13 145 l-8 13 M21 145 l-8 13 M29 145 l-8 13 M37 145 l-8 13 M45 145 l-8 13 M53 145 l-8 13" stroke="#1b1b22" stroke-width="3"/></g>` },
  plunger: { label: 'TNT: explosion', cap: `<rect x="26" y="128" width="4" height="20" fill="#8b8f9c"/><rect x="15" y="125" width="26" height="6" rx="3" fill="#2b2b33"/>`, base: `<rect x="9" y="141" width="38" height="17" rx="2" fill="#a0522d"/><rect x="9" y="146" width="38" height="3.5" fill="#7a3d1f"/><text x="28" y="156.5" font-size="6" text-anchor="middle" fill="#ffd9a8" font-weight="700">TNT</text>` },
};

/* ---------- Mouths ---------- */
const K = '#14141a', IN = '#3b0f1f', TG = '#ff6f91';
const st = (w = 2.6) => `fill="none" stroke="${K}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const MOUTHS = {
  smile: `<path d="M80 97 Q88 106 96 97" ${st()}/>`,
  grin: `<path d="M78 96 Q88 112 98 96 Z" fill="${IN}" stroke="${K}" stroke-width="2.2" stroke-linejoin="round"/><path d="M80 97 L96 97 L94.5 100 Q88 101.5 81.5 100 Z" fill="#fff"/>`,
  laugh: `<path d="M76 95 Q88 118 100 95 Z" fill="${IN}" stroke="${K}" stroke-width="2.2" stroke-linejoin="round"/><path d="M79 96 L97 96 L95.5 99 Q88 100.5 80.5 99 Z" fill="#fff"/><ellipse cx="88" cy="107" rx="5.5" ry="3.2" fill="${TG}"/>`,
  frown: `<path d="M80 104 Q88 97 96 104" ${st()}/>`,
  wail: `<path d="M79 107 Q88 91 97 107 Q88 103 79 107 Z" fill="${IN}" stroke="${K}" stroke-width="2.2" stroke-linejoin="round"/><ellipse cx="88" cy="104.5" rx="3.5" ry="1.5" fill="${TG}"/>`,
  flat: `<path d="M81 101 L95 101" ${st()}/>`,
  smirk: `<path d="M81 102 Q90 103.5 97 96.5" ${st()}/><path d="M96 95 Q98.5 96 97.5 98.5" ${st(1.6)}/>`,
  grit: `<rect x="79" y="96" width="18" height="9" rx="3" fill="#fff" stroke="${K}" stroke-width="2.2"/><path d="M79.5 100.5 L96.5 100.5 M83.5 96.5 v8 M88 96.5 v8 M92.5 96.5 v8" stroke="${K}" stroke-width="1.1"/>`,
  o: `<ellipse cx="88" cy="101" rx="3.6" ry="4.6" fill="${IN}" stroke="${K}" stroke-width="2"/>`,
  bigo: `<ellipse cx="88" cy="102" rx="5.2" ry="6.6" fill="${IN}" stroke="${K}" stroke-width="2.2"/><ellipse cx="88" cy="105.5" rx="3" ry="1.6" fill="${TG}"/>`,
  chomp: `<ellipse cx="88" cy="101" rx="9" ry="9.5" fill="${IN}" stroke="${K}" stroke-width="2.2"/><ellipse cx="88" cy="106" rx="5" ry="2.6" fill="${TG}"/>`,
  cat: `<path d="M79 98 Q83.5 103.5 88 98 Q92.5 103.5 97 98" ${st()}/>`,
  tongue: `<path d="M89 101 Q89.5 109 94 108.5 Q97 106 95.5 100 Z" fill="${TG}" stroke="${K}" stroke-width="1.5"/><path d="M80 97 Q88 105 97 97" ${st()}/>`,
  wavy: `<path d="M77 101 q2.75 -3 5.5 0 t5.5 0 t5.5 0 t5.5 0" ${st(2.3)}/>`,
  meh: `<path d="M81 102.5 Q86 100.5 95 102" ${st(2.4)}/>`,
  drool: `<ellipse cx="86" cy="101" rx="2.6" ry="3.2" fill="${IN}" stroke="${K}" stroke-width="1.8"/><path d="M88 103 Q89 108 88.5 110" stroke="#9fdcff" stroke-width="1.8" fill="none" stroke-linecap="round"/><circle cx="88.5" cy="111.3" r="1.6" fill="#9fdcff"/>`,
  ko: `<path d="M80 99 L96 99" ${st()}/><path d="M89 99 Q88.5 108 93.5 108 Q97 107 95.5 99 Z" fill="${TG}" stroke="${K}" stroke-width="1.5"/>`,
  side: `<path d="M82 103 L95 99" ${st()}/>`,
  goofy: `<path d="M78 96 Q88 110 98 96 Z" fill="${IN}" stroke="${K}" stroke-width="2.2" stroke-linejoin="round"/><rect x="83.6" y="96.5" width="4.2" height="5.2" rx=".8" fill="#fff" stroke="${K}" stroke-width=".8"/><rect x="88.2" y="96.5" width="4.2" height="5.2" rx=".8" fill="#fff" stroke="${K}" stroke-width=".8"/>`,
  evil: `<path d="M76 95 Q88 99 100 95 Q97 108 88 108 Q79 108 76 95 Z" fill="${IN}" stroke="${K}" stroke-width="2.2" stroke-linejoin="round"/><path d="M78.5 96.2 L82 101 L84.5 97.3 L88 102 L91.5 97.3 L94 101 L97.5 96.2" fill="#fff" stroke="${K}" stroke-width=".7"/>`,
  pout: `<path d="M83 103 Q85 98.5 88 101 Q91 98.5 93 103" ${st(2.3)}/>`,
};

/* Lids: [top drop, top tilt°, bottom rise, bottom tilt°] for the left eye; the right eye is mirrored unless r is given. */
const MOODS = {
  normal: { label: 'Normal', l: [0, 0, 0, 0] },
  happy: { label: 'Happy', l: [0, 0, .45, 0], mouth: 'smile' },
  laugh: { label: 'Laughing', rep: 'laugh', mouth: 'laugh', giggle: 1 },
  love: { label: 'In love', rep: 'heart', mouth: 'cat', blush: 1 },
  star: { label: 'Starstruck', rep: 'star', mouth: 'grin' },
  smug: { label: 'Smug', l: [.42, -8, .2, 0], r: [.3, 4, .22, 0], mouth: 'smirk' },
  evil: { label: 'Evil plan', l: [.36, 28, .26, 0], mouth: 'evil' },
  wink: { label: 'Wink', l: [0, 0, .25, 0], reps: [null, 'closed'], mouth: 'tongue' },
  shock: { label: 'Surprised', l: [0, 0, 0, 0], pupil: .55, eyeScale: 1.13, mouth: 'bigo' },
  sus: { label: 'Suspicious', l: [.42, 8, .32, 0], r: [.2, -4, .12, 0], mouth: 'side' },
  angry: { label: 'Angry', l: [.38, 24, .12, 0], mouth: 'grit' },
  sad: { label: 'Sad', l: [.3, -20, .1, 0], mouth: 'frown' },
  cry: { label: 'Crying', l: [.3, -20, .16, 0], mouth: 'wail', fx: 'tears' },
  pout: { label: 'Pouty', l: [.22, -10, .25, 0], mouth: 'pout' },
  tired: { label: 'Tired', l: [.47, 0, .08, 0], mouth: 'meh' },
  sleepy: { label: 'Asleep', rep: 'closed', mouth: 'drool', fx: 'zzz' },
  dizzy: { label: 'Dizzy', rep: 'spiral', mouth: 'wavy' },
  ko: { label: 'Knocked out', rep: 'x', mouth: 'ko' },
  cross: { label: 'Cross-eyed', l: [.08, 0, 0, 0], cross: true, mouth: 'goofy' },
};
/* Reactions play over the mood. gaze = where the eyes look meanwhile ([x, y] from -1 to 1). */
const REACT = {
  press: { l: [.2, 10, .12, 0], mouth: 'flat', gaze: [-.9, .6] },
  joy: { l: [0, 0, .5, 0], mouth: 'grin', blush: 1, gaze: [0, 0] },
  cheer: { l: [0, 0, .5, 0], mouth: 'laugh', blush: 1, gaze: [0, -.9] },
  sad: { l: [.32, -22, .1, 0], mouth: 'frown', gaze: [.15, .95] },
  palm: { rep: 'closed', mouth: 'wavy' },
  grump: { l: [.4, 26, .12, 0], mouth: 'grit', fx: 'steam', gaze: [-.85, 0] },
  wow: { l: [0, 0, 0, 0], pupil: .55, eyeScale: 1.15, mouth: 'bigo' },
  chomp: { l: [0, 0, .3, 0], mouth: 'chomp' },
  chew: { rep: 'laugh', mouth: 'flat', blush: 1 },
  fierce: { l: [.35, 24, .12, 0], mouth: 'grit', gaze: [.9, -.4] },
  boom: { rep: 'spiral', mouth: 'o' },
};

/* ---------- SVG ---------- */
function eyeSVG(e, i, uid, cfg) {
  const S = SHAPES[cfg.shape], L = LOOKS[cfg.look], r = e.r, id = `${uid}e${i}`;
  const lash = S.lashes ? `<path d="M${e.x - r * .75} ${e.y - r * .7} l-3.5 -4 M${e.x} ${e.y - r} l0 -5 M${e.x + r * .75} ${e.y - r * .7} l3.5 -4" stroke="#14141a" stroke-width="1.8" stroke-linecap="round"/>` : '';
  const lid = `stroke="rgba(0,0,0,.35)" stroke-width="1.3"`;
  return `<g class="eye" data-i="${i}" style="transform-origin:${e.x}px ${e.y}px">
    <defs>${L.defs ? L.defs(id) : ''}<clipPath id="${id}k"><circle cx="${e.x}" cy="${e.y}" r="${r + 1.4}"/></clipPath><clipPath id="${id}w"><circle cx="${e.x}" cy="${e.y}" r="${r}"/></clipPath></defs>
    <g class="eb">${lash}
      <circle cx="${e.x}" cy="${e.y}" r="${r}" fill="${L.fill(id)}" ${L.noRing ? '' : 'stroke="rgba(0,0,0,.22)" stroke-width="1"'}/>
      <g clip-path="url(#${id}w)">
        ${L.deco ? `<g transform="translate(${e.x} ${e.y})">${L.deco(e)}</g>` : ''}
        <g class="pupil" transform="translate(${e.x} ${e.y})"><g class="ps">${L.iris(e, id)}</g></g>
      </g>
      <g clip-path="url(#${id}k)">
        <ellipse class="lidT" cx="${e.x}" cy="${e.y - r - 1 - r * 1.3}" rx="${r * 2.1}" ry="${r * 1.3}" style="fill:var(--c);transform-origin:${e.x}px ${e.y}px" ${lid}/>
        <ellipse class="lidB" cx="${e.x}" cy="${e.y + r + 1 + r * 1.3}" rx="${r * 1.7}" ry="${r * 1.3}" style="fill:var(--c);transform-origin:${e.x}px ${e.y}px" ${lid}/>
      </g>
    </g>
    <g class="rep" transform="translate(${e.x} ${e.y}) scale(${(r / 11).toFixed(3)})">
      <path class="r-closed" d="M-9 0 Q0 5 9 0" fill="none" stroke="#14141a" stroke-width="2.8" stroke-linecap="round"/>
      <path class="r-laugh" d="M-8 4 Q0 -9 8 4" fill="none" stroke="#14141a" stroke-width="3.2" stroke-linecap="round"/>
      <path class="r-heart" d="M0 8 C-15 -1 -10 -14 0 -5 C10 -14 15 -1 0 8Z" fill="#ff3d7f" stroke="#b3124d" stroke-width="1.2"/>
      <polygon class="r-star" points="${starPts(11, 5)}" fill="#ffd23f" stroke="#c99400" stroke-width="1.2"/>
      <path class="r-spiral" d="M0 0 a1.5 1.5 0 0 1 3 0 a3 3 0 0 1 -6 0 a4.5 4.5 0 0 1 9 0 a6 6 0 0 1 -12 0" fill="none" stroke="#14141a" stroke-width="2" stroke-linecap="round"/>
      <path class="r-x" d="M-6 -6 L6 6 M6 -6 L-6 6" stroke="#14141a" stroke-width="3.2" stroke-linecap="round"/>
    </g>
  </g>`;
}
const part = (p, u) => typeof p === 'function' ? p(u) : (p || '');
function charSVG(cfg, uid, vb = '0 0 150 160') {
  const S = SHAPES[cfg.shape], B = BUTTONS[cfg.button], G = GLOVES[cfg.arms].svg, N = NECK[cfg.neck], C = CLOTHES[cfg.clothes || 'none'], H = HELD[cfg.held || 'none'];
  let handR = `<g transform="scale(-1 1)">${G}</g>`;   // the free hand: empty, or gripping an item
  if (H.svg) {
    const h = HAND[cfg.arms] || HAND.noodle, g = GRIPS[H.grip || 'fist'](h);
    handR = `${cuffSVG(h)}<g transform="rotate(8)"><g class="heldIn" style="transform-origin:0px 0px">${g.back}<g class="heldItem">${part(H.svg, uid)}</g>${g.front}<circle cy="-14" r="17" fill="transparent"/><circle class="tip" cx="${H.tip[0]}" cy="${H.tip[1]}" r=".01" fill="none"/></g></g>`;
  }
  const tears = S.eyes.slice(0, 2).map((e, i) => `<g transform="translate(${e.x + e.r * .55} ${e.y + e.r * .7})"><path class="tear ${i ? 't2' : ''}" d="M0 0 Q-3 5 0 8 Q3 5 0 0Z" fill="#7fd3ff"/></g>`).join('');
  const arm = (cls, d) => `<g class="arm ${cls}"><path d="${d}" fill="none" style="stroke:var(--c2)" stroke-width="8.6" stroke-linecap="round"/><path d="${d}" fill="none" style="stroke:var(--c)" stroke-width="6" stroke-linecap="round"/></g>`;
  const mouths = Object.entries(MOUTHS).map(([k, s]) => `<g class="m m-${k}">${s}</g>`).join('');
  return `<svg class="chsvg ${LOOKS[cfg.look].glow || ''}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">
  <defs><clipPath id="${uid}bd"><path d="${BODY}"/></clipPath></defs>
  <g class="hop"><g class="bob"><g class="back">${part(N.back, uid)}</g></g></g>
  <g class="btn"><g class="cap">${B.cap}</g>${part(B.base, uid)}</g>
  <g class="hop"><g class="bob">
    ${arm('armLb', 'M60 112 Q38 108 29 130')}${arm('armRb', 'M116 112 Q132 116 135 138')}
    <path d="${BODY}" style="fill:var(--c)"/>
    <ellipse cx="73" cy="55" rx="10" ry="5" fill="#fff" opacity=".16" transform="rotate(-32 73 55)"/>
    <g class="blush"><ellipse cx="63" cy="96" rx="6" ry="3.5"/><ellipse cx="114" cy="96" rx="6" ry="3.5"/></g>
    <g class="clothes"><g clip-path="url(#${uid}bd)">${part(C.svg, uid)}</g>${part(C.free, uid)}</g>
    <g class="neck">${part(N.svg, uid)}</g>
    <g class="eyes">${S.eyes.map((e, i) => eyeSVG(e, i, uid, cfg)).join('')}</g>
    <g class="mouth">${mouths}</g>
    <g class="soot"><ellipse cx="66" cy="66" rx="8" ry="5" fill="#2a2a2a" opacity=".55"/><ellipse cx="107" cy="104" rx="7" ry="4.5" fill="#2a2a2a" opacity=".5"/><ellipse cx="90" cy="48" rx="6" ry="3.5" fill="#2a2a2a" opacity=".45"/></g>
    <g class="fxs">
      <g class="fx-tears">${tears}</g>
      <g class="fx-zzz"><text class="z" x="112" y="40">z</text><text class="z z2" x="119" y="30">z</text><text class="z z3" x="126" y="19">Z</text></g>
      <g class="fx-steam"><circle class="puff" cx="64" cy="40" r="5"/><circle class="puff p2" cx="113" cy="40" r="5"/></g>
    </g>
    <g class="arm armLf"><g class="palmarm"><path d="M60 112 Q38 108 29 130" fill="none" style="stroke:var(--c2)" stroke-width="8.6" stroke-linecap="round"/><path d="M60 112 Q38 108 29 130" fill="none" style="stroke:var(--c)" stroke-width="6" stroke-linecap="round"/></g><g transform="translate(29 130) rotate(22)">${G}</g></g>
    <g class="arm armRf"><g transform="translate(135 138) rotate(-8)">${handR}</g></g>
    <g class="hat">${part(HATS[cfg.hat].svg, uid)}</g>
    <g class="starslot"></g>
  </g></g>
</svg>`;
}
const lidsFor = (face, i) => { const L = face.l || [0, 0, 0, 0]; return i === 1 ? (face.r || [L[0], -L[1], L[2], -L[3]]) : L; };
function applyFaceTo(svg, cfg, face) {
  SHAPES[cfg.shape].eyes.forEach((e, i) => {
    const p = lidsFor(face, i), k = 2 * e.r + 2;
    const eg = svg.querySelector(`.eye[data-i="${i}"]`);
    eg.querySelector('.lidT').style.transform = `rotate(${p[1]}deg) translateY(${(p[0] * k).toFixed(2)}px)`;
    eg.querySelector('.lidB').style.transform = `rotate(${p[3]}deg) translateY(${(-p[2] * k).toFixed(2)}px)`;
    eg.style.transform = face.eyeScale ? `scale(${face.eyeScale})` : '';
    eg.querySelector('.ps').setAttribute('transform', `scale(${face.pupil || 1})`);
    eg.dataset.rep = (face.reps ? face.reps[i] : face.rep) || '';
  });
  svg.dataset.blush = face.blush ? '1' : ''; svg.dataset.fx = face.fx || '';
  svg.classList.toggle('giggle', !!face.giggle);
  svg.querySelectorAll('.mouth .m').forEach(m => m.style.opacity = m.classList.contains('m-' + face.mouth) ? 1 : 0);
}
function setVars(el, cfg) {
  el.style.setProperty('--c', cfg.color); el.style.setProperty('--c2', shade(cfg.color, -.3));
  el.style.setProperty('--a', cfg.accent); el.style.setProperty('--a2', shade(cfg.accent, -.28)); el.style.setProperty('--a3', shade(cfg.accent, .45));
}
/* Keep the pupil inside the part of the eye the lids leave open (eye-local units). */
function clampPupil(e, L, dx, dy, ph) {
  const r = e.r, k = 2 * r + 2, t = Math.tan(L[1] * Math.PI / 180), b = Math.tan(L[3] * Math.PI / 180);
  const top = (-r - 1 + L[0] * k) + dx * t - 1.3 * r * dx * dx / (2 * (2.1 * r) ** 2);
  const bot = (r + 1 - L[2] * k) + dx * b + 1.3 * r * dx * dx / (2 * (1.7 * r) ** 2);
  const lo = top + ph * .45, hi = bot - ph * .45;
  return lo > hi ? (top + bot) / 2 : Math.min(hi, Math.max(lo, dy));
}
function thumb(cfg, vb, face = MOODS.normal) {
  const wrap = document.createElement('div'); setVars(wrap, cfg); wrap.style.display = 'contents';
  wrap.innerHTML = charSVG(cfg, 't' + (++UID), vb);
  const svg = wrap.querySelector('svg'); svg.querySelectorAll('.bob').forEach(b => { b.style.animation = 'none'; });
  applyFaceTo(svg, cfg, face);
  if (face.cross) SHAPES[cfg.shape].eyes.slice(0, 2).forEach((e, i) => { const m = LOOKS[cfg.look].m(e)[0]; svg.querySelectorAll('.pupil')[i].setAttribute('transform', `translate(${e.x + (i ? -m : m)} ${e.y})`); });
  return wrap;
}

/* ---------- Characters ---------- */
const chars = new Set();
class Char {
  constructor(cfg, name, opts = {}) {
    Object.assign(this, { cfg, name, you: !!opts.you, follow: !!(opts.you || opts.follow), mood: 'normal', react: null, seq: 0, gaze: null });
    this.ptr = { x: innerWidth / 2, y: innerHeight / 3 }; this.ptrT = { ...this.ptr }; this.ptrNext = 0;
    this.el = document.createElement('div'); this.el.className = 'ch' + (this.you ? ' you' : opts.own ? ' own' : '');
    this.render(); chars.add(this); this.blinkLoop();
    if (this.you || opts.own) this.el.addEventListener('click', ev => {
      ev.stopPropagation();
      if (opts.onClick) return opts.onClick();
      // Your own held item: click it to use it (everyone sees it when it's in the strip)
      if (this.cfg.held && this.cfg.held !== 'none' && ev.target.closest && ev.target.closest('.armRf')) {
        if (this.useItem() && this.you && onItem && [...strip.values()].includes(this)) onItem();
        return;
      }
      openMoods(this);
    });
  }
  render() {
    setVars(this.el, this.cfg);
    this.uid = 'c' + (++UID);
    this.el.innerHTML = '<div class="behind"></div>' + charSVG(this.cfg, this.uid) + '<div class="fx"></div><div class="name"></div>';
    this.el.querySelector('.name').textContent = this.name;
    const q = s => this.el.querySelector(s);
    this.svg = q('svg'); this.fx = q('.fx'); this.behind = q('.behind'); this.hopG = [...this.el.querySelectorAll('.hop')]; this.cap = q('.cap'); this.slot = q('.starslot'); this.heldIn = q('.heldIn');
    const delay = `-${rnd(0, 2.8).toFixed(2)}s`; this.svg.querySelectorAll('.bob').forEach(b => { b.style.animationDelay = delay; });
    this.arms = { L: [q('.armLb'), q('.armLf')], R: [q('.armRb'), q('.armRf')] };
    this.arms.L.forEach(a => a.style.transformOrigin = '56px 114px');
    this.arms.R.forEach(a => a.style.transformOrigin = '120px 114px');
    const look = LOOKS[this.cfg.look];
    this.eyes = SHAPES[this.cfg.shape].eyes.map((e, i) => ({ ...e, m: look.m(e), ph: look.ph(e), pupil: this.el.querySelectorAll('.pupil')[i], dx: 0, dy: 0 }));
    this.applyFace();
  }
  face() { return this.react ? REACT[this.react] : MOODS[this.mood]; }
  applyFace() {
    const f = this.face(); applyFaceTo(this.svg, this.cfg, f);
    this.pupilScale = f.pupil || 1; this.cross = !!f.cross; this.lids = this.eyes.map((_, i) => lidsFor(f, i));
  }
  setMood(m) { this.mood = m; this.applyFace(); }
  /* gaze: undefined = the reaction's default, null = follow the pointer, or {dir}, {el}, {char} */
  setReact(r, gaze) {
    this.react = r;
    this.gaze = !r ? null : gaze !== undefined ? gaze : REACT[r].gaze ? { dir: REACT[r].gaze } : null;
    this.applyFace();
  }
  blinkLoop() {
    setTimeout(() => {
      if (!chars.has(this)) return;
      const f = this.face();
      if (!f.rep && !f.reps && !(f.l && f.l[0] > .4) && !this.react) { this.svg.classList.add('blinking'); setTimeout(() => this.svg.classList.remove('blinking'), 130); }
      this.blinkLoop();
    }, rnd(2200, 6000));
  }
  look(tgt) {
    const rc = this.svg.getBoundingClientRect();
    if (!rc.width || rc.bottom < -50 || rc.top > innerHeight + 50) return;
    const s = rc.width / 150; let dir = null;
    if (this.gaze) {
      if (this.gaze.dir) dir = this.gaze.dir;
      else if (this.gaze.el && this.gaze.el.isConnected) { const b = this.gaze.el.getBoundingClientRect(); tgt = { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }
      else if (this.gaze.char) tgt = this.gaze.char.headPoint();
    }
    this.eyes.forEach((e, i) => {
      const mx = Math.max(.3, e.m[0]), my = Math.max(.3, e.m[1]); let dx, dy;
      if (this.cross && i < 2 && this.eyes.length >= 2) { dx = i ? -mx : mx; dy = 0; }
      else if (dir) { dx = dir[0] * mx; dy = dir[1] * my; }
      else {
        const vx = tgt.x - (rc.left + e.x * s), vy = tgt.y - (rc.top + e.y * s), d = Math.hypot(vx, vy) || 1;
        const m = Math.min(1, d / (45 * s)); dx = vx / d * mx * m; dy = vy / d * my * m;
      }
      const qn = Math.hypot(dx / mx, dy / my); if (qn > 1) { dx /= qn; dy /= qn; }
      dy = clampPupil(e, this.lids[i], dx, dy, e.ph * this.pupilScale);
      e.dx += (dx - e.dx) * .25; e.dy += (dy - e.dy) * .25;
      e.pupil.setAttribute('transform', `translate(${(e.x + e.dx).toFixed(2)} ${(e.y + e.dy).toFixed(2)})`);
    });
  }
  headPoint() { const rc = this.svg.getBoundingClientRect(); return { x: rc.left + rc.width * .59, y: rc.top + rc.height * .45 }; }

  /* --- animation helpers --- */
  rot(el) { const m = getComputedStyle(el).transform; const v = m && m.match(/matrix\(([^)]+)\)/); if (!v) return 0; const [a, b] = v[1].split(',').map(Number); return Math.atan2(b, a) * 180 / Math.PI; }
  armTo(side, deg, dur, easing = 'ease-out') {
    const [b, f] = this.arms[side]; const from = this.rot(b);
    [b, f].forEach(el => { el.getAnimations().forEach(a => a.cancel()); el.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${deg}deg)` }], { duration: dur, easing, fill: 'forwards' }); });
  }
  armWave(side, a, b, dur) { this.arms[side].forEach(el => { el.getAnimations().forEach(x => x.cancel()); el.animate([a, b, a, b, a].map(d => ({ transform: `rotate(${d}deg)` })), { duration: dur, easing: 'ease-in-out', fill: 'forwards' }); }); }
  capTo(y, dur, easing = 'ease-out') {
    const m = getComputedStyle(this.cap).transform; const from = m && m !== 'none' ? +m.split(',')[5].replace(')', '') : 0;
    this.cap.getAnimations().forEach(a => a.cancel());
    this.cap.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${y}px)` }], { duration: dur, easing, fill: 'forwards' });
  }
  body(frames, dur, easing = 'ease-out', fill = 'none') {   // both hop groups (the back clothing and the rest) move as one
    let main = null;
    for (const g of this.hopG) { g.getAnimations().forEach(a => a.cancel()); const a = g.animate(frames, { duration: dur, easing, fill }); main = main || a; }
    return main;
  }
  jump(h = 12, dur = 560) { return this.body([{ transform: 'translateY(0) scale(1,1)' }, { transform: `translateY(-${h}px) scale(.95,1.06)`, offset: .35 }, { transform: 'translateY(0) scale(1.07,.93)', offset: .75 }, { transform: 'translateY(0) scale(1,1)' }], dur); }
  async run(fn) {
    const id = ++this.seq; const w = async ms => { await sleep(ms); if (this.seq !== id) throw 0; };
    this.slot.innerHTML = ''; this.svg.classList.remove('palming', 'sooty'); this.running = id;
    try { await fn(w); } catch (e) { if (e !== 0) console.error(e); return; }
    this.running = 0;
    this.setReact(null); this.armTo('L', 0, 260); this.armTo('R', 0, 260); this.capTo(0, 200); this.heldTo('none', 260);
  }
  heldTo(to, dur, easing = 'ease-out') {   // the item turns or squashes in the hand
    const g = this.heldIn; if (!g) return;
    const from = getComputedStyle(g).transform; g.getAnimations().forEach(a => a.cancel());
    g.animate([{ transform: from === 'none' ? 'none' : from }, { transform: to }], { duration: dur, easing, fill: 'forwards' });
  }
  heldSeq(list, dur, easing = 'ease-in-out', g = this.heldIn) { if (!g) return; g.getAnimations().forEach(a => a.cancel()); g.animate(list.map(x => ({ transform: x })), { duration: dur, easing, fill: 'forwards' }); }
  tipPct() {
    const t = this.el.querySelector('.tip'); if (!t) return [90, 55];
    const r = t.getBoundingClientRect(), e = this.el.getBoundingClientRect();
    return [(r.left - e.left) / e.width * 100, (r.top - e.top) / e.height * 100];
  }
  burst(cls, n, chars, cols, spread = 1, at = this.tipPct()) {
    const k = this.k;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-.3, .3), d = rnd(18, 38) * k * spread;
      this.part(cls, at[0], at[1], [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: `translate(-50%,-50%) translate(${f1(Math.cos(a) * d * .6)}px,${f1(Math.sin(a) * d * .6)}px) scale(1.1)`, opacity: 1, offset: .4 }, { transform: `translate(-50%,-50%) translate(${f1(Math.cos(a) * d)}px,${f1(Math.sin(a) * d - 8 * k)}px) scale(.5)`, opacity: 0 }], rnd(600, 900), 'ease-out', { color: pick(cols) }, pick(chars));
    }
  }
  rise(cls, ch, col, at, n = 1) {
    const k = this.k;
    for (let i = 0; i < n; i++) {
      const dx = rnd(-14, 14) * k, T = (x, y, s) => `translate(-50%,-50%) translate(${f1(x)}px,${f1(y)}px) scale(${s})`;
      this.part(cls, at[0], at[1], [{ transform: T(0, 0, .4), opacity: 0 }, { transform: T(dx * .4, -14 * k, 1), opacity: 1, offset: .25 }, { transform: T(dx, -48 * k, .9), opacity: 0 }], rnd(1000, 1300), 'ease-out', { color: col }, ch);
    }
  }
  say(txt, at, col = '#fff') {
    const k = this.k, T = (y, s, r) => `translate(-50%,-50%) translate(0px,${f1(y)}px) scale(${s}) rotate(${r}deg)`;
    this.part('itemtxt', at[0], at[1], [{ transform: T(0, .2, -10), opacity: 0 }, { transform: T(-6 * k, 1.15, -6), opacity: 1, offset: .2 }, { transform: T(-12 * k, 1, -6), opacity: 1, offset: .7 }, { transform: T(-20 * k, 1, -6), opacity: 0 }], 950, 'ease-out', { color: col }, txt);
  }
  // Click your own held item: an animation that fits it. Ignored while another animation runs.
  useItem() {
    const H = HELD[this.cfg.held]; if (!H || !H.anim || this.running) return false;
    this.run(w => ITEM_ANIMS[H.anim](this, w, H));
    return true;
  }
  press(w) { this.setReact('press'); this.armTo('L', -13, 90, 'ease-in'); this.capTo(5, 90, 'ease-in'); return w(90); }
  release() { this.capTo(0, 280, 'cubic-bezier(.3,1.7,.5,1)'); this.armTo('L', 0, 260); }

  buzzFirst() {
    return this.run(async w => {
      await this.press(w); this.btnFx(true); this.release();
      if (this.cfg.button === 'plunger') {
        this.setReact('boom'); this.svg.classList.add('sooty');
        this.body([0, -4, 4, -3, 3, -2, 0].map((d, i) => ({ transform: `translate(${d}px, ${i === 1 ? -14 : 0}px) rotate(${d / 2}deg)` })), 520, 'ease-out');
        await w(800); this.svg.classList.remove('sooty');
      }
      this.setReact('joy'); this.jump(); await w(1600);
    });
  }
  buzzLate(kind, winner) {
    return this.run(async w => {
      await this.press(w); this.btnFx(false); this.release(); await w(110);
      if (kind === 'sad') {
        this.setReact('sad'); this.body([{ transform: 'none' }, { transform: 'translateY(3px) scale(1.03,.95) rotate(-3deg)' }], 380, 'ease-out', 'forwards');
        await w(1500); this.body([{ transform: 'translateY(3px) scale(1.03,.95) rotate(-3deg)' }, { transform: 'none' }], 320); await w(200);
      } else if (kind === 'palm') {
        this.setReact('palm'); this.svg.classList.add('palming'); this.armTo('L', 150, 300, 'cubic-bezier(.3,1.3,.6,1)'); await w(300);
        this.body([0, -3, 3, -3, 2, 0].map(d => ({ transform: `rotate(${d}deg)` })), 800, 'ease-in-out'); await w(1100);
        this.armTo('L', 0, 320); await w(260); this.svg.classList.remove('palming');
      } else {
        this.setReact('grump', winner ? { char: winner } : undefined);
        this.body([0, -2.5, 2.5, -2.5, 2.5, -2, 2, 0].map(d => ({ transform: `translateX(${d}px)` })), 560, 'linear'); await w(1700);
      }
    });
  }
  decade(label) {
    const col = DEC[label] || '#ffd23f';
    return this.run(async w => {
      const ns = 'http://www.w3.org/2000/svg';
      const outer = document.createElementNS(ns, 'g'), inner = document.createElementNS(ns, 'g');
      outer.style.transform = 'translate(89px,-16px)';
      inner.innerHTML = `<polygon points="${starPts(21, 10)}" fill="${col}" stroke="${shade(col, -.35)}" stroke-width="2" stroke-linejoin="round"/><text y="${label.length > 3 ? 3.2 : 3.8}" text-anchor="middle" font-size="${label.length > 3 ? 8.5 : 10.5}" font-weight="700" fill="#1b1d27" font-family="Barlow Condensed, sans-serif">${label}</text>`;
      outer.append(inner); this.slot.append(outer);
      this.setReact('wow', { el: inner });
      inner.animate([{ transform: 'scale(0) rotate(-50deg)' }, { transform: 'scale(1.25) rotate(8deg)', offset: .6 }, { transform: 'scale(1) rotate(0)' }], { duration: 440, easing: 'ease-out', fill: 'forwards' });
      this.armTo('L', 95, 260); this.armTo('R', -114, 260); this.jump(8, 500); this.sparkles(col, 6);
      await w(480);
      inner.animate([0, -10, 10, -8, 8, 0].map(d => ({ transform: `scale(1) rotate(${d}deg)` })), { duration: 700, easing: 'ease-in-out', fill: 'forwards' });
      await w(760);
      this.setReact('chomp', { el: inner }); this.armTo('L', 0, 220); this.armTo('R', 0, 220);
      outer.animate([{ transform: 'translate(89px,-16px) scale(1)' }, { transform: 'translate(88px,101px) scale(.28)' }], { duration: 430, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'forwards' });
      await w(430);
      outer.remove(); this.setReact('chew', null);
      this.body([1, 0, 1, 0, 1, 0].map((v, i) => ({ transform: i === 5 ? 'none' : v ? 'scale(1.06,.94)' : 'scale(.97,1.03)' })), 680, 'ease-in-out');
      await w(680);
      this.setReact('joy'); this.sparkles(col, 11); this.jump(10, 520);
      await w(1300);
    });
  }
  token() {
    return this.run(async w => {
      this.setReact('cheer'); this.armTo('L', 95, 230, 'cubic-bezier(.3,1.4,.6,1)'); this.armTo('R', -114, 230, 'cubic-bezier(.3,1.4,.6,1)');
      this.body([{ transform: 'none' }, { transform: 'translateY(-11px) scale(.96,1.05)', offset: .2 }, { transform: 'translateY(0) scale(1.05,.95)', offset: .42 }, { transform: 'translateY(-11px) scale(.96,1.05)', offset: .64 }, { transform: 'translateY(0) scale(1.05,.95)', offset: .86 }, { transform: 'none' }], 950);
      await w(260); this.armWave('L', 95, 78, 700); this.armWave('R', -114, -97, 700);
      await w(1100); this.armTo('L', 0, 280); this.armTo('R', 0, 280); await w(200);
    });
  }

  /* --- particles --- */
  part(cls, x, y, frames, dur, easing, style = {}, text = '', where = this.fx) {
    const d = document.createElement(text ? 'span' : 'i');
    d.className = cls; d.textContent = text; Object.assign(d.style, { left: x + '%', top: y + '%', ...style });
    where.append(d); const a = d.animate(frames, { duration: dur, easing, fill: 'forwards' }); a.onfinish = () => d.remove(); return d;
  }
  get k() { return this.el.getBoundingClientRect().width / 120; }
  btnFx(strong) {
    const k = this.k, T = (x, y, s = 1, r = 0) => `translate(-50%,-50%) translate(${f1(x)}px,${f1(y)}px) scale(${s}) rotate(${f1(r)}deg)`;
    const BX = 18.7, BY = 84;
    switch (this.cfg.button) {
      case 'arcade': {
        const cols = ['#39ff14', '#ff2bd6', '#00e5ff', '#fff200'];
        for (let i = 0; i < (strong ? 18 : 5); i++) {
          const a = strong ? (i / 18) * Math.PI * 2 : rnd(-.6, .6) + Math.PI / 2, d = (strong ? rnd(40, 80) : rnd(14, 26)) * k;
          this.part('pix', BX, BY - 2, [{ transform: T(0, 0) }, { transform: T(Math.cos(a) * d, Math.sin(a) * d - (strong ? 20 * k : 0)), opacity: 1, offset: .7 }, { transform: T(Math.cos(a) * d, Math.sin(a) * d), opacity: 0 }], strong ? 700 : 600, 'steps(7, end)', { background: strong ? pick(cols) : '#6b7088', width: 6 * k + 'px', height: 6 * k + 'px' });
        }
        this.part('oneup', BX + 6, BY - 12, [{ transform: T(0, 0, .5), opacity: 0 }, { transform: T(0, -14 * k, 1), opacity: 1, offset: .25 }, { transform: T(0, -40 * k, 1), opacity: 0 }], 1100, 'steps(10, end)', strong ? {} : { color: '#8a8fa6', textShadow: '2px 2px 0 #2a2c38' }, strong ? '1UP' : 'MISS');
        break;
      }
      case 'mine': {
        for (let i = 0; i < (strong ? 16 : 4); i++) {
          const a = (-90 + rnd(-75, 75)) * Math.PI / 180, sp = (strong ? rnd(40, 100) : rnd(8, 20)) * k, s = rnd(5, 12) * k;
          this.part('paint', BX, BY - 4, [{ transform: T(0, 0, .4) }, { transform: T(Math.cos(a) * sp, Math.sin(a) * sp, 1), offset: .45 }, { transform: T(Math.cos(a) * sp * 1.15, Math.sin(a) * sp + 60 * k, .8), opacity: 0 }], rnd(800, 1200), 'cubic-bezier(.2,.7,.4,1)', { width: s + 'px', height: s + 'px', background: pick([this.cfg.color, shade(this.cfg.color, .35), shade(this.cfg.color, -.25)]) });
        }
        break;
      }
      case 'mushroom': {
        for (let i = 0; i < (strong ? 7 : 2); i++)
          this.part('cloud', BX + rnd(-6, 6), BY - 6, [{ transform: T(0, 0, .3), opacity: .9 }, { transform: T(rnd(-30, 30) * k, rnd(-50, -20) * k, rnd(2.2, 3.4) * k), opacity: 0 }], rnd(1300, 2000), 'ease-out');
        for (let i = 0; i < (strong ? 26 : 5); i++) {
          const dx = rnd(-45, 45) * k, up = rnd(50, 120) * k;
          this.part('spore', BX, BY - 6, [{ transform: T(0, 0), opacity: 0 }, { transform: T(dx * .4 + 6, -up * .3), opacity: 1, offset: .2 }, { transform: T(dx * .7 - 6, -up * .7), opacity: 1, offset: .6 }, { transform: T(dx, -up), opacity: 0 }], rnd(1500, 2400), 'ease-out', { width: rnd(3, 5) * k + 'px', height: rnd(3, 5) * k + 'px' });
        }
        break;
      }
      case 'gold': {
        if (strong) for (let i = 0; i < 12; i++) {
          const a = (-90 + rnd(-80, 80)) * Math.PI / 180, d = rnd(35, 75) * k;
          this.part('dollar', BX, BY - 4, [{ transform: T(0, 0, .3, rnd(-30, 30)), opacity: 0 }, { transform: T(Math.cos(a) * d, Math.sin(a) * d, 1.1, rnd(-20, 20)), opacity: 1, offset: .35 }, { transform: T(Math.cos(a) * d * 1.1, Math.sin(a) * d - 30 * k, .9, rnd(-30, 30)), opacity: 0 }], rnd(1100, 1600), 'cubic-bezier(.2,.8,.4,1)', {}, '$');
        }
        else this.part('dollar', BX + 4, BY - 8, [{ transform: T(0, -10 * k, 1), opacity: 1 }, { transform: T(4 * k, 30 * k, .8, 40), opacity: 0 }], 900, 'ease-in', { filter: 'grayscale(.7) brightness(.8)' }, '$');
        this.part('spark', BX, BY - 6, [{ transform: T(0, 0, .3), opacity: 0 }, { transform: T(0, 0, 1.6), opacity: 1, offset: .3 }, { transform: T(0, 0, .4), opacity: 0 }], 500, 'ease-out', { color: '#ffd23f' }, '✦');
        break;
      }
      case 'emergency': {
        this.part('siren', 50, 52, strong ? [0, 1, .15, 1, .15, 1, .15, .9, 0].map(o => ({ opacity: o })) : [0, .45, 0].map(o => ({ opacity: o })), strong ? 1700 : 450, 'linear', {}, '', this.behind);
        if (strong) this.part('beam', BX, 85, [{ transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) rotate(120deg)', opacity: 1, offset: .12 }, { transform: 'translate(-50%,-50%) rotate(640deg)', opacity: 1, offset: .85 }, { transform: 'translate(-50%,-50%) rotate(720deg)', opacity: 0 }], 1700, 'linear', {}, '', this.behind);
        this.cap.animate((strong ? [1, 2.2, 1, 2.2, 1, 2.2, 1] : [1, 1.6, 1]).map(b => ({ filter: `brightness(${b})` })), { duration: strong ? 1700 : 450 });
        break;
      }
      case 'plunger': {
        if (strong) {
          this.part('boomflash', BX, BY - 4, [{ transform: T(0, 0, .2), opacity: 1 }, { transform: T(0, 0, 3.2 * k), opacity: .9, offset: .35 }, { transform: T(0, 0, 4 * k), opacity: 0 }], 520, 'ease-out');
          for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, d = rnd(25, 45) * k; this.part('fire', BX, BY - 4, [{ transform: T(0, 0, .4) }, { transform: T(Math.cos(a) * d, Math.sin(a) * d * .7 - 10 * k, rnd(1.2, 2) * k), opacity: 0 }], rnd(450, 650), 'ease-out'); }
          for (let i = 0; i < 9; i++) this.part('smoke', BX + rnd(-8, 8), BY - 6, [{ transform: T(0, 0, .5), opacity: 0 }, { transform: T(rnd(-20, 20) * k, -20 * k, 1.6 * k), opacity: .9, offset: .25 }, { transform: T(rnd(-35, 35) * k, rnd(-80, -50) * k, rnd(2.6, 3.6) * k), opacity: 0 }], rnd(1300, 1900), 'ease-out');
          for (let i = 0; i < 12; i++) { const a = (-90 + rnd(-80, 80)) * Math.PI / 180, sp = rnd(50, 110) * k; this.part('debris', BX, BY - 4, [{ transform: T(0, 0) }, { transform: T(Math.cos(a) * sp, Math.sin(a) * sp, 1, 200), offset: .5 }, { transform: T(Math.cos(a) * sp * 1.3, Math.sin(a) * sp + 70 * k, 1, 400), opacity: 0 }], rnd(800, 1100), 'cubic-bezier(.2,.7,.4,1)', { width: rnd(3, 6) * k + 'px', height: rnd(3, 6) * k + 'px' }); }
          this.part('boomtxt', 45, 30, [{ transform: T(0, 0, .2, -12), opacity: 0 }, { transform: T(0, 0, 1.15, -8), opacity: 1, offset: .2 }, { transform: T(0, -6 * k, 1, -6), opacity: 1, offset: .7 }, { transform: T(0, -14 * k, 1, -6), opacity: 0 }], 1100, 'ease-out', {}, 'BOOM!');
        } else {
          for (let i = 0; i < 3; i++) this.part('smoke', BX, BY - 6, [{ transform: T(0, 0, .3), opacity: .8 }, { transform: T(rnd(-10, 10) * k, -25 * k, 1.1 * k), opacity: 0 }], 900, 'ease-out');
          this.part('spark', BX, BY - 6, [{ transform: T(0, 0, .5), opacity: 1 }, { transform: T(6 * k, -10 * k, .2), opacity: 0 }], 300, 'ease-out', { color: '#ffb300' }, '✦');
        }
        break;
      }
      default: strong ? this.confetti() : this.puff();
    }
  }
  confetti() {
    const cols = [this.cfg.color, '#ffd23f', '#2ec5f0', '#ff3d7f', '#39e75f', '#ffffff'], k = this.k;
    for (let i = 0; i < 24; i++) {
      const a = (-90 + rnd(-60, 60)) * Math.PI / 180, sp = rnd(50, 125) * k, dx = Math.cos(a) * sp, dy = Math.sin(a) * sp, r = rnd(-540, 540);
      const T = (x, y, rr) => `translate(-50%,-50%) translate(${x}px,${y}px) rotate(${rr}deg)`;
      this.part('conf', 18.7, 83, [{ transform: T(0, 0, 0), opacity: 1 }, { transform: T(dx * .7, dy, r / 2), opacity: 1, offset: .45 }, { transform: T(dx, dy + 80 * k, r), opacity: 0 }], rnd(950, 1500), 'cubic-bezier(.15,.75,.4,1)',
        { background: pick(cols), borderRadius: Math.random() < .35 ? '50%' : '1px', width: rnd(4, 8) * Math.max(.7, k) + 'px', height: rnd(6, 11) * Math.max(.7, k) + 'px' });
    }
  }
  puff() {
    const k = this.k;
    for (let i = 0; i < 6; i++) {
      const dx = rnd(-26, 26) * k, dy = rnd(-24, -6) * k;
      this.part('puffd', 18.7, 83, [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: .9 }, { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(${rnd(1.2, 2) * k})`, opacity: 0 }], rnd(450, 650), 'ease-out');
    }
  }
  sparkles(col, n = 10) {
    const k = this.k;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-.2, .2), d = rnd(45, 75) * k;
      this.part('spark', 59, 50, [{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 }, { transform: `translate(-50%,-50%) translate(${Math.cos(a) * d * .6}px,${Math.sin(a) * d * .6}px) scale(1.1)`, opacity: 1, offset: .45 }, { transform: `translate(-50%,-50%) translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(.4)`, opacity: 0 }], rnd(700, 950), 'ease-out', { color: Math.random() < .6 ? col : '#fff' }, '✦');
    }
  }
  emoji(e) {
    const k = this.k, dx = rnd(-22, 22) * k, T = (x, y, s) => `translate(-50%,-50%) translate(${x}px,${y}px) scale(${s})`;
    this.part('emo', 59, 20, [{ transform: T(0, 6 * k, .3), opacity: 0 }, { transform: T(dx * .25, -18 * k, 1.2), opacity: 1, offset: .16 }, { transform: T(dx * .6, -48 * k, 1), opacity: 1, offset: .55 }, { transform: T(dx, -86 * k, .9), opacity: 0 }], 1600, 'cubic-bezier(.2,.7,.4,1)', {}, e);
  }
}

/* ---------- Held item animations. aim(arm, world): how far to turn the hand so the item ends up at `world` degrees while the arm is at `arm` ---------- */
const aim = (arm, world) => `rotate(${world - arm}deg)`;
const MOUTH_AT = [59, 62];   // the mouth, in % of the character box
const ITEM_ANIMS = {
  async magic(c, w) {
    c.setReact('joy', { el: c.el.querySelector('.tip') }); c.armTo('R', -70, 260, 'cubic-bezier(.3,1.4,.6,1)'); c.heldTo(aim(-70, -10), 260); await w(270);
    c.heldSeq([aim(-70, -10), aim(-70, -45), aim(-70, 25), aim(-70, -40), aim(-70, -10)], 700);
    for (let i = 0; i < 3; i++) { await w(190); c.burst('spark', 6, ['✦', '✧', '★'], ['#ffd23f', '#fff', '#a66bff', '#2ec5f0']); }
    c.sparkles('#ffd23f', 8); c.jump(6, 460); await w(650);
  },
  async slash(c, w, H) {
    c.setReact('fierce'); c.armTo('R', -105, 320, 'ease-in-out'); c.heldTo(aim(-105, 22), 320, 'ease-in-out'); await w(400);   // up and back, clear of the face
    c.armTo('R', 35, 170, 'cubic-bezier(.5,0,.9,.4)'); c.heldTo(aim(35, 102), 170, 'cubic-bezier(.5,0,.9,.4)');
    c.part('whoosh', 84, 44, [{ transform: 'translate(-50%,-50%) rotate(-80deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: .9, offset: .5 }, { transform: 'translate(-50%,-50%) rotate(40deg)', opacity: 0 }], 330, 'ease-out');
    await w(170);
    c.body([0, 3, -3, 2, 0].map(d => ({ transform: `translateX(${d}px)` })), 300, 'linear');
    c.burst('spark', 6, ['✦'], ['#fff', '#ffd23f'], .8); c.say(H.txt || 'BAM!', [96, 40], '#ffd23f'); await w(800);
  },
  async eat(c, w) {
    c.setReact('wow', { el: c.el.querySelector('.tip') }); c.armTo('R', 100, 380, 'ease-in-out'); c.heldTo(aim(100, -16), 380, 'ease-in-out'); await w(420);
    for (let i = 0; i < 3; i++) {
      c.setReact('chomp'); await w(160);
      c.setReact('chew'); c.body([{ transform: 'scale(1.05,.95)' }, { transform: 'none' }], 300);
      if (i === 1) c.say('nom', [74, 50], '#fff');
      await w(300);
    }
    c.setReact('joy'); c.rise('note', '♥', '#ff3d7f', MOUTH_AT, 3); await w(500);
  },
  async sing(c, w) {
    c.setReact('cheer'); c.armTo('R', 100, 380, 'ease-in-out'); c.heldTo(aim(100, -16), 380, 'ease-in-out'); await w(400);
    c.body([0, -3, 3, -3, 3, 0].map(d => ({ transform: `rotate(${d}deg)` })), 1300, 'ease-in-out');
    for (let i = 0; i < 6; i++) { c.rise('note', pick(['♪', '♫', '♬']), pick(['#ffd23f', '#2ec5f0', '#ff3d7f', '#fff']), [MOUTH_AT[0] + 6, MOUTH_AT[1] - 6]); await w(210); }
    await w(200);
  },
  async hug(c, w) {
    c.setReact('joy'); c.armTo('R', 100, 380, 'ease-in-out'); c.heldTo(aim(100, 0), 380, 'ease-in-out'); await w(400);
    c.body([0, -4, 4, -4, 0].map(d => ({ transform: `rotate(${d}deg)` })), 1100, 'ease-in-out');
    for (let i = 0; i < 4; i++) { c.rise('note', '♥', pick(['#ff3d7f', '#ff7aa8']), [62, 70]); await w(240); }
    await w(300);
  },
  async squeak(c, w) {
    c.setReact('wow', { el: c.el.querySelector('.tip') }); c.armTo('R', -40, 220); c.heldTo(aim(-40, 0), 220); await w(240);
    for (let i = 0; i < 3; i++) {
      c.heldSeq(['scale(1,1)', 'scale(1.18,.66)', 'scale(.96,1.08)', 'scale(1,1)'], 260, 'ease-out', c.el.querySelector('.heldItem'));
      if (!i) c.say('SQUEAK!', [94, 34], '#ffd23f');
      c.rise('note', '♪', '#fff', c.tipPct());
      await w(300);
    }
    c.setReact('joy'); c.jump(8, 500); await w(600);
  },
  async shake(c, w) {
    c.setReact('cheer'); c.armTo('R', -60, 220); c.heldTo(aim(-60, 0), 220); await w(220);
    c.armWave('R', -60, -35, 1000); c.body([0, -5, 0, -5, 0, -5, 0].map(d => ({ transform: `translateY(${d}px)` })), 1000, 'ease-in-out');
    for (let i = 0; i < 6; i++) { c.rise('note', pick(['♪', '♫']), pick(['#ffd23f', '#39e75f', '#ff3d7f']), c.tipPct()); await w(170); }
    await w(150);
  },
  async pop(c, w) {
    c.setReact('wow', { el: c.el.querySelector('.tip') }); c.armTo('R', -110, 280, 'cubic-bezier(.3,1.4,.6,1)'); c.heldTo(aim(-110, -15), 280); await w(320);
    c.heldSeq([aim(-110, -15), aim(-110, -30), aim(-110, -15)], 260, 'ease-out');
    const at = c.tipPct(), cols = [c.cfg.color, '#ffd23f', '#2ec5f0', '#ff3d7f', '#39e75f', '#fff'], k = c.k;
    for (let i = 0; i < 20; i++) {
      const a = (-90 + rnd(-50, 50)) * Math.PI / 180, sp = rnd(40, 100) * k, dx = Math.cos(a) * sp, dy = Math.sin(a) * sp, r = rnd(-540, 540);
      const T = (x, y, rr) => `translate(-50%,-50%) translate(${f1(x)}px,${f1(y)}px) rotate(${f1(rr)}deg)`;
      c.part('conf', at[0], at[1], [{ transform: T(0, 0, 0), opacity: 1 }, { transform: T(dx * .7, dy, r / 2), opacity: 1, offset: .45 }, { transform: T(dx, dy + 70 * k, r), opacity: 0 }], rnd(900, 1400), 'cubic-bezier(.15,.75,.4,1)', { background: pick(cols), width: rnd(4, 7) + 'px', height: rnd(6, 10) + 'px' });
    }
    c.say('POP!', [at[0], at[1] - 8], '#ff3d7f'); c.setReact('cheer'); c.jump(10, 520); await w(1000);
  },
};

/* ---------- Mood picker ---------- */
let pop = null;
function closeMoods() { if (pop) { pop.remove(); pop = null; } }
function openMoods(c) {
  closeMoods();
  pop = document.createElement('div'); pop.className = 'moodpop';
  pop.innerHTML = `<h4><span class="who"></span><span>everyone sees it</span></h4><div class="grid"></div>`;
  pop.querySelector('.who').textContent = `Mood for ${!c.you && c.name ? c.name : target ? 'this character' : 'your character'}`;
  const grid = pop.querySelector('.grid'), three = c.cfg.shape === 'three';
  for (const [id, m] of Object.entries(MOODS)) {
    const b = document.createElement('button'); if (id === c.mood) b.className = 'on';
    b.append(thumb(c.cfg, three ? '50 48 76 64' : c.cfg.shape === 'cyclops' ? '54 56 70 58' : '50 56 76 60', m));
    const s = document.createElement('span'); s.textContent = m.label; b.append(s);
    b.onclick = ev => { ev.stopPropagation(); (c.onMood ? c.onMood(id) : c.setMood(id)); closeMoods(); };
    grid.append(b);
  }
  document.body.append(pop);
  const r = c.el.getBoundingClientRect(), pr = pop.getBoundingClientRect();
  let top = r.top - pr.height - 8; if (top < 8) top = Math.min(innerHeight - pr.height - 8, r.bottom + 8);
  pop.style.top = Math.max(8, top) + 'px'; pop.style.left = Math.max(8, Math.min(innerWidth - pr.width - 8, r.left + r.width / 2 - pr.width / 2)) + 'px';
}
addEventListener('click', e => { if (pop && !pop.contains(e.target)) closeMoods(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeMoods(); });
addEventListener('scroll', closeMoods, { passive: true });


/* ---------- Your saved look ---------- */
const TABLES = { shape: SHAPES, look: LOOKS, hat: HATS, neck: NECK, clothes: CLOTHES, arms: GLOVES, held: HELD, button: BUTTONS };
const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
function valid(c) {
  const o = { color: pick(COLORS), accent: pick(ACCENTS), shape: 'round', look: 'classic', hat: 'none', neck: 'none', clothes: 'none', arms: 'noodle', held: 'none', button: 'flat' };
  if (c && typeof c === 'object') { for (const k of Object.keys(TABLES)) if (Object.prototype.hasOwnProperty.call(TABLES[k], c[k])) o[k] = c[k]; if (hex(c.color)) o.color = c.color; if (hex(c.accent)) o.accent = c.accent; }
  return o;
}
const validMood = m => Object.prototype.hasOwnProperty.call(MOODS, m) ? m : 'normal';
let mine = (() => { let c = null; try { c = JSON.parse(localStorage.getItem('nd_char')); } catch { /* ignore */ } return { cfg: valid(c), mood: validMood(localStorage.getItem('nd_mood')) }; })();
localStorage.setItem('nd_char', JSON.stringify(mine.cfg));
let onMine = () => {};
let onItem = null;   // called when you use your held item in the strip, so the others see it
function setMine(cfg, mood) {
  if (cfg) mine.cfg = cfg; if (mood) mine.mood = mood;
  localStorage.setItem('nd_char', JSON.stringify(mine.cfg)); localStorage.setItem('nd_mood', mine.mood);
  for (const c of chars) if (c.you && !(target && c === preview)) { if (cfg) { c.cfg = mine.cfg; c.render(); } c.setMood(mine.mood); }
  if (cfg) renderOpts();
  onMine(mine.cfg, mine.mood);
}

/* ---------- Who the designer edits: your own character, or (local play) one player's at a time ---------- */
let target = null;   // null = your own, else { title, cfg, mood, taken, onChange, onClose }
const ed = () => target || mine;
function setEd(cfg, mood) {
  if (!target) return setMine(cfg, mood);
  if (cfg) { target.cfg = cfg; preview.cfg = cfg; preview.render(); renderOpts(); }
  if (mood) target.mood = mood;
  preview.setMood(target.mood);
  target.onChange(target.cfg, target.mood);
}

/* ---------- Lobby builder: one element, kept between redraws so it never rebuilds while you type ---------- */
let buildEl = null, optsEl = null, preview = null;
function chipRow(title, key, table, vb) {
  const box = document.createElement('div'); box.className = 'opt';
  box.innerHTML = `<h3>${title}</h3><div class="chips"></div>`;
  for (const [id, o] of Object.entries(table)) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (ed().cfg[key] === id ? ' on' : '');
    b.append(thumb({ ...ed().cfg, [key]: id }, vb));
    const s = document.createElement('span'); s.textContent = o.label; b.append(s);
    b.onclick = () => setEd({ ...ed().cfg, [key]: id });
    box.querySelector('.chips').append(b);
  }
  return box;
}
let taken = {};   // colour -> name of the player who has it
function setTaken(map) { const j = JSON.stringify(map || {}); if (j === JSON.stringify(taken)) return; taken = JSON.parse(j); renderOpts(); }
function swRow(title, key, list) {
  const box = document.createElement('div'); box.className = 'opt';
  box.innerHTML = `<h3>${title}</h3><div class="swatches"></div>`;
  for (const c of list) {
    const who = key === 'color' && ed().cfg.color !== c ? (target ? target.taken : taken)[c] : null;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sw' + (ed().cfg[key] === c ? ' on' : '') + (who ? ' taken' : ''); b.style.background = c;
    b.title = who ? `Taken by ${who}` : c; if (who) b.dataset.who = who;
    b.onclick = () => { if (!who) setEd({ ...ed().cfg, [key]: c }); };
    box.querySelector('.swatches').append(b);
  }
  return box;
}
function renderOpts() {
  if (!optsEl) return;
  const keep = optsEl.scrollTop; optsEl.innerHTML = '';
  const eyeVb = ed().cfg.shape === 'three' ? '44 46 88 62' : '44 54 88 56';
  optsEl.append(swRow('Colour', 'color', COLORS), swRow('Accent', 'accent', ACCENTS),
    chipRow('Eye shape', 'shape', SHAPES, '44 46 88 62'), chipRow('Eye look', 'look', LOOKS, eyeVb),
    chipRow('Hat', 'hat', HATS, '30 -12 118 90'), chipRow('Neckwear', 'neck', NECK, '30 86 118 76'), chipRow('Clothing', 'clothes', CLOTHES, '30 92 118 72'),
    chipRow('Arms / hands', 'arms', GLOVES, '0 60 150 100'), chipRow('Held item', 'held', HELD, '104 78 60 76'), chipRow('Button', 'button', BUTTONS, '0 104 80 56'));
  optsEl.scrollTop = keep;
}
function builderEl() {
  if (buildEl) return buildEl;
  buildEl = document.createElement('div'); buildEl.className = 'chbuild';
  buildEl.innerHTML = `<div class="chb-side"><div class="chb-prev"><div class="chb-hint">Click it to change its mood, or its held item to try it</div></div></div>
    <div class="chb-opts"></div>`;
  optsEl = buildEl.querySelector('.chb-opts');
  preview = new Char(mine.cfg, '', { you: true }); preview.setMood(mine.mood); preview.onMood = m => setEd(null, m);
  buildEl.querySelector('.chb-prev').append(preview.el);
  renderOpts();
  return buildEl;
}
// On the page: just your character and a button. Clicking either opens the designer in a pop-up.
let cardEl = null, dlg = null;
function cardElOf() {
  if (cardEl) return cardEl;
  cardEl = document.createElement('div'); cardEl.id = 'chbuild'; cardEl.className = 'chmini'; cardEl.setAttribute('data-own', '');
  cardEl.innerHTML = `<div class="chmini-prev" title="Design your character"></div>
    <div class="chmini-txt"><button type="button" class="btn">✎ Design your character</button>
    <p class="muted small">Colour, eyes, hat, neckwear, clothing, hands, held item and button. Everyone sees it at the bottom of the screen during the game.</p></div>`;
  const c = new Char(mine.cfg, '', { you: true, onClick: () => openDesigner() }); c.setMood(mine.mood);
  cardEl.querySelector('.chmini-prev').append(c.el);
  cardEl.querySelector('button').onclick = () => openDesigner();
  return cardEl;
}
// who: leave out for your own character (online), or a player to edit (see `target`).
function openDesigner(who) {
  if (!dlg) {
    dlg = document.createElement('div'); dlg.className = 'overlay chdlg'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', 'Design your character');
    dlg.innerHTML = `<div class="modal chmodal"><div class="chmodal-head"><h2>Design your character</h2><button type="button" class="btn primary">Done</button></div></div>`;
    dlg.querySelector('.modal').append(builderEl());
    dlg.querySelector('.btn').onclick = closeDesigner;
    dlg.addEventListener('click', e => { if (e.target === dlg) closeDesigner(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && dlg && !dlg.hidden && !pop) { e.stopPropagation(); closeDesigner(); } }, true);
    document.body.append(dlg);
  }
  target = who || null;
  const title = target ? target.title : 'Design your character';
  dlg.querySelector('h2').textContent = title; dlg.setAttribute('aria-label', title);
  preview.cfg = ed().cfg; preview.render(); preview.setMood(ed().mood);
  renderOpts(); optsEl.scrollTop = 0;
  dlg.hidden = false; document.body.classList.add('chdlg-open');
  dlg.querySelector('.btn').focus({ preventScroll: true });
}
function closeDesigner() {
  if (!dlg || dlg.hidden) return;
  dlg.hidden = true; closeMoods(); document.body.classList.remove('chdlg-open');
  const t = target; target = null;
  if (t && t.onClose) t.onClose();
}
// Put the small card where the page has <div id="chbuild"></div>. Call after every redraw: it's cheap.
function mount() {
  const ph = document.getElementById('chbuild'), el = cardElOf();
  if (ph && ph !== el) ph.replaceWith(el);
  if (!ph && !target && dlg && !dlg.hidden) closeDesigner();   // the lobby is gone (the game started): close the pop-up
}

/* ---------- Small characters inside the page (local play: next to each name, and when picking who buzzed) ---------- */
const minis = new Map();   // key -> Char
// list: [{ key, cfg, mood }]. Each one goes into the page's <span class="chspot" data-key="…" data-own>. Call after every redraw.
function setMinis(list) {
  const want = new Set(list.map(x => x.key));
  for (const [k, c] of minis) if (!want.has(k)) { c.el.remove(); chars.delete(c); minis.delete(k); }
  for (const x of list) {
    const cfg = valid(x.cfg), mood = validMood(x.mood);
    let c = minis.get(x.key);
    if (!c) { c = new Char(cfg, '', { follow: true }); minis.set(x.key, c); }
    else if (JSON.stringify(c.cfg) !== JSON.stringify(cfg)) { c.cfg = cfg; c.render(); }
    if (c.mood !== mood) c.setMood(mood);
    const spot = document.querySelector(`.chspot[data-key="${x.key}"]`);
    if (spot && c.el.parentNode !== spot) spot.replaceChildren(c.el);
  }
}

/* ---------- The strip at the bottom of the screen ---------- */
let bar = null;
const strip = new Map();   // key -> Char
function sizeBar() {
  if (!bar || !strip.size) return;
  const n = strip.size, fw = document.documentElement.clientWidth;
  const gap = Math.max(8, Math.min(40, fw * .025));
  const w = Math.max(50, Math.min(112, (fw - 24 - gap * (n - 1)) / n, innerHeight * .115));   // full size from about 970px high
  bar.style.setProperty('--gap', gap + 'px'); bar.style.setProperty('--w', w + 'px');
  document.body.style.setProperty('--chbar-h', Math.round(w * 172 / 150 + 30) + 'px');   // hats stick up a little
}
addEventListener('resize', sizeBar);
// list: [{ key, name, cfg, mood, you, onMood }] (onMood: a character anyone here may click, in local play)
// in the order they should stand. An empty list hides the strip.
function setStrip(list) {
  if (!bar) { bar = document.createElement('div'); bar.className = 'chbar'; document.body.append(bar); }
  const want = new Set(list.map(x => x.key));
  for (const [k, c] of strip) if (!want.has(k)) { c.el.remove(); chars.delete(c); strip.delete(k); }
  list.forEach((x, i) => {
    let cfg = x.you ? mine.cfg : valid(x.cfg); if (hex(x.color)) cfg = { ...cfg, color: x.color };   // the game's colour for this player wins
    const mood = x.you ? mine.mood : validMood(x.mood);
    let c = strip.get(x.key);
    if (!c) { c = new Char(cfg, x.name, { you: !!x.you, own: !!x.onMood }); if (x.you) c.onMood = m => setMine(null, m); strip.set(x.key, c); }
    else if (JSON.stringify(c.cfg) !== JSON.stringify(cfg)) { c.cfg = cfg; c.render(); c.el.querySelector('.name').textContent = x.name; }
    if (x.onMood) c.onMood = x.onMood;
    if (c.name !== x.name) { c.name = x.name; c.el.querySelector('.name').textContent = x.name; }
    if (c.mood !== mood) c.setMood(mood);
    if (bar.children[i] !== c.el) bar.insertBefore(c.el, bar.children[i] || null);
  });
  const on = list.length > 0;
  bar.hidden = !on; document.body.classList.toggle('has-chbar', on);
  sizeBar();
}
// Animations, the same on every screen: buzz, late (sad / palm / grump), decade ('80s'), token, emoji.
function play(key, kind, arg, winnerKey) {
  const c = strip.get(key); if (!c) return false;
  if (kind === 'emoji') { c.emoji(arg); return true; }
  if (kind === 'buzz') { lookAtAll(c); c.buzzFirst(); }
  else if (kind === 'late') c.buzzLate(['sad', 'palm', 'grump'].includes(arg) ? arg : 'sad', strip.get(winnerKey));
  else if (kind === 'decade') c.decade(String(arg));
  else if (kind === 'token') c.token();
  else if (kind === 'item') { if (!c.you) c.useItem(); }   // your own already played when you clicked
  return true;
}

/* ---------- Eyes: yours follow your pointer; the others look around and at whoever buzzes ---------- */
const mouse = { x: innerWidth / 2, y: innerHeight / 2 };
addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
function lookAtAll(target) {
  const p = target.headPoint(), now = performance.now();
  for (const c of strip.values()) if (c !== target && !c.you) { c.ptrT = { x: p.x + rnd(-20, 20), y: p.y + rnd(-15, 15) }; c.holdUntil = c.ptrNext = now + rnd(1500, 2300); }
}
// Other players' pointers, as fractions of their screen. Their eyes glide there; without news they look around.
function pointer(key, fx, fy) {
  const c = strip.get(key); if (!c || c.you || !(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) return;
  c.remote = { x: fx * innerWidth, y: fy * innerHeight, at: performance.now() };
}
// Sending your own pointer: only while the strip is up and the pointer moved, and slower the more players there are,
// so the whole room stays far below the online service's message limit (about 60 messages a second at most).
let onPtr = null, ptrSent = { x: -1, y: -1, at: 0 };
setInterval(() => {
  if (!onPtr || !strip.size || document.hidden) return;
  const n = Math.max(2, strip.size), gap = 1000 / Math.min(4, 60 / (n * n)), now = performance.now();
  const fx = Math.round(mouse.x / innerWidth * 1000) / 1000, fy = Math.round(mouse.y / innerHeight * 1000) / 1000;
  if (now - ptrSent.at < gap || Math.hypot(fx - ptrSent.x, fy - ptrSent.y) < .03) return;
  ptrSent = { x: fx, y: fy, at: now }; onPtr(fx, fy);
}, 125);
function tick(now) {
  for (const c of chars) {
    if (!c.follow) {
      if (c.remote && now > (c.holdUntil || 0) && now - c.remote.at < 8000) { c.ptrT = c.remote; c.ptrNext = now + 1500; }
      else if (now > c.ptrNext) { c.ptrT = { x: rnd(innerWidth * .15, innerWidth * .85), y: rnd(innerHeight * .1, innerHeight * .6) }; c.ptrNext = now + rnd(1500, 4500); }
      c.ptr.x += (c.ptrT.x - c.ptr.x) * .06; c.ptr.y += (c.ptrT.y - c.ptr.y) * .06;
    }
    c.look(c.follow ? mouse : c.ptr);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

return {
  mine: () => ({ cfg: mine.cfg, mood: mine.mood }), onChange: f => { onMine = f; },
  valid, validMood, mount, setStrip, play, has: k => strip.has(k), REACTS,
  COLORS, setMinis, edit: openDesigner,
  setTaken, pointer, onPointer: f => { onPtr = f; }, onItem: f => { onItem = f; },
};
})();
