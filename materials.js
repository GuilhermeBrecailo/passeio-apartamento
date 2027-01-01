// Texturas procedurais (sem arquivos externos) e materiais PBR.
import * as THREE from 'three';

function noise(seed) {   // ruído de valor periódico: n(x,y,px,py)
  const T = new Float32Array(65536); let s = seed * 7919 + 1; for (let i = 0; i < 65536; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; T[i] = (s >> 8 & 0xffff) / 65535; }
  const h = (x, y, px, py) => T[(((x % px + px) % px) * 157 + ((y % py + py) % py) * 6151 + seed * 31) & 65535];
  const n = (x, y, px, py) => { const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (h(X, Y, px, py) * (1 - u) + h(X + 1, Y, px, py) * u) * (1 - v) + (h(X, Y + 1, px, py) * (1 - u) + h(X + 1, Y + 1, px, py) * u) * v; };
  n.fbm = (x, y, px, py, o = 4) => { let a = .5, t = 0, m = 0; for (let i = 0; i < o; i++) { t += a * n(x, y, px, py); m += a; a *= .5; x *= 2; y *= 2; px *= 2; py *= 2; } return t / m; };
  return n;
}
const toHex = c => [c >> 16 & 255, c >> 8 & 255, c & 255], mix = (a, b, t) => a + (b - a) * t;
// fn(u,v) -> {c:[r,g,b] 0..255, h: altura}
function tex(w, h, fn, k = 2, rep = [1, 1]) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), im = x.createImageData(w, h), H = new Float32Array(w * h); const lin = [0, 0, 0];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const r = fn(i / w, 1 - j / h), q = (j * w + i) * 4; for (let e = 0; e < 3; e++) { const v = Math.max(0, Math.min(255, r.c[e])); im.data[q + e] = v; lin[e] += (v / 255) ** 2.2; } im.data[q + 3] = 255; H[j * w + i] = r.h || 0; }
  x.putImageData(im, 0, 0);
  const nc = document.createElement('canvas'); nc.width = w; nc.height = h; const y = nc.getContext('2d'), ni = y.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = (H[j * w + (i + 1) % w] - H[j * w + (i + w - 1) % w]) * k, b = (H[((j + h - 1) % h) * w + i] - H[((j + 1) % h) * w + i]) * k, l = 1 / Math.hypot(a, b, 1), q = (j * w + i) * 4; ni.data[q] = (-a * l * .5 + .5) * 255; ni.data[q + 1] = (-b * l * .5 + .5) * 255; ni.data[q + 2] = (l * .5 + .5) * 255; ni.data[q + 3] = 255; }
  y.putImageData(ni, 0, 0);
  const mk = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / rep[0], 1 / rep[1]); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: mk(cv, true), normalMap: mk(nc), avg: lin.map(v => v / w / h) };
}
function paint(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); fn(x, w, h); const d = x.getImageData(0, 0, w, h).data, a = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let e = 0; e < 3; e++) a[e] += (d[i + e] / 255) ** 2.2; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { map: t, avg: a.map(v => v / (w * h)) }; }

function wood(seed, dark, light, contrast = 1) {
  const n = noise(seed), D = toHex(dark), L = toHex(light);
  return tex(512, 1024, (u, v) => {
    const warp = n.fbm(u * 3, v * 2, 3, 2, 3), ring = .5 + .5 * Math.sin((u * 9 + warp * 5.5) * Math.PI * 2), f1 = n(u * 170, v * 7, 170, 7), f2 = n(u * 256, v * 28, 256, 28), pore = n(u * 220, v * 16, 220, 16);
    let t = .52 + contrast * (.17 * (ring - .5) + .32 * (f1 - .5) + .2 * (f2 - .5) + .3 * (warp - .5)); const p = pore > .8 ? (pore - .8) * 2.2 : 0; t -= p * contrast; t = Math.max(0, Math.min(1, t));
    return { c: [0, 1, 2].map(e => mix(D[e], L[e], t)), h: f1 * .5 - p * 1.6 };
  }, .55, [.62, 1.24]);
}
function plaster(seed, col, amt, bump, size = 1.6, blotch = 1) {
  const n = noise(seed), C = toHex(col);
  return tex(1024, 1024, (u, v) => { const a = n.fbm(u * 5, v * 5, 5, 5, 5), b = n.fbm(u * 60, v * 60, 60, 60, 3), g = n(u * 512, v * 512, 512, 512); const t = 1 + amt * ((a - .5) * 1.5 * blotch + (b - .5) * .6 + (g - .5) * .18); return { c: C.map(e => e * t), h: b * 1.6 + g * .5 + a }; }, bump, [size, size]);
}
function tiles(seed, col, nx, ny, W, H, { grout = 0xb9b2a6, gw = .003, bev = .004, vary = .05, mott = .06, tilt = 0, k = 2, px = 1024 } = {}) {
  const n = noise(seed), C = toHex(col), G = toHex(grout);
  return tex(px, px, (u, v) => { const a = u * nx, b = v * ny, i = Math.floor(a), j = Math.floor(b), fx = (a - i) * W, fy = (b - j) * H, d = Math.min(fx, W - fx, fy, H - fy); const r = n(i * 7.3 + .5, j * 3.7 + .5, 999, 999), r2 = n(i * 3.1 + 9.5, j * 5.9 + 4.5, 999, 999), m = n.fbm(u * 6, v * 6, 6, 6, 5); if (d < gw / 2) return { c: G, h: -1 };
    const t = 1 + vary * (r - .5) * 2 + mott * (m - .5) * 2, e = Math.min(1, (d - gw / 2) / bev); return { c: C.map(x => x * t), h: Math.sin(e * Math.PI / 2) + tilt * ((r - .5) * fx / W + (r2 - .5) * fy / H) * 8 + tilt * m * 2 }; }, k, [nx * W, ny * H]);
}
function fabric(seed, col, scale = .16, k = 1.6, vary = .3) {
  const n = noise(seed), C = toHex(col), N = 44;
  return tex(512, 512, (u, v) => { const a = u * N, b = v * N, o = (Math.floor(a) + Math.floor(b)) & 1, w = o ? Math.sin((a % 1) * Math.PI) : Math.sin((b % 1) * Math.PI), f = n(u * 220, v * 220, 220, 220), l = n.fbm(u * 8, v * 8, 8, 8, 3), t = 1 + vary * ((w - .6) * .45 + (f - .5) * .5 + (l - .5) * .35); return { c: C.map(e => e * t), h: w + f * .5 }; }, k, [scale, scale]);
}

// materiais PBR fotografados (pasta pbr/): arquivo, tamanho real em metros, força do relevo. A cor média de cada material é mantida.
const PBR = { walnut: ['cerejeira', 1, .8], walnutTop: ['cerejeira', 1, .8], oak: ['carvalho', 1.4, .6], oakTop: ['carvalho', 1.1, .8], oakW: ['carvalho', 1.4, .6], concrete: ['concreto', 2.2, .7], sofa: ['veludo', .35, 1], leatherCloth: ['veludo', .35, 1], cloth1: ['veludo', .35, .9], cloth3: ['veludo', .35, .9], bedbase: ['veludo', .35, .9] };
export async function fotos() {
  const C = {}, img = async (n, srgb) => { const i = new Image(); i.src = 'pbr/' + n + '.webp'; await i.decode(); return { i, srgb }; }, U = [...new Set(Object.values(PBR).map(v => v[0]))], O = {};
  await Promise.all(U.map(async f => { const so = f === 'lombadas'; const [d, n, r] = await Promise.all([img(f + '_d', true), so ? null : img(f + '_n'), so ? null : img(f + '_r')]); const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.drawImage(d.i, 0, 0, 64, 64); const q = x.getImageData(0, 0, 64, 64).data, a = [0, 0, 0]; for (let i = 0; i < q.length; i += 4) for (let e = 0; e < 3; e++) a[e] += (q[i + e] / 255) ** 2.2 / 4096; C[f] = { d, n, r, a }; }));
  for (const [k, [f, m]] of Object.entries(PBR)) { const s = C[f], mk = o => { if (!o) return null; const t = new THREE.Texture(o.i); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / m, 1 / m); t.anisotropy = 8; if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }; O[k] = { map: mk(s.d), normalMap: mk(s.n), roughnessMap: mk(s.r), avg: s.a }; }
  return O;
}
export function makeMaterials(FT) {
  const S = THREE.DoubleSide, N = {};
  const add = (k, p, t) => { const { nk = 1, bake = true, basic, ...q } = p; N[k] = { p: q, t, nk, bake, basic }; };
  const plain = (k, color, roughness = .5, metalness = 0, ex = {}) => add(k, { color, roughness, metalness, ...ex });
  add('plaster', { roughness: .92, nk: .55 }, plaster(1, 0xddd5ca, .08, .8));
  add('white', { color: 0xf0ede7, roughness: .7 }); add('ceilwhite', { color: 0xf0ece4, roughness: .95 });
  add('concrete', { roughness: .95, nk: .5 }, plaster(2, 0xcfcac1, .15, .7, 2.2, 1.2));
  add('bathwall', { roughness: .72, nk: .4 }, plaster(3, 0xb8aea2, .12, .6, 1.9, 1.2));
  add('floor', { roughness: .24, nk: .35 }, tiles(4, 0xd9d2c5, 2, 2, .8, .8, { grout: 0xb4ab9c, vary: .015, mott: .055, gw: .0035, bev: .002, k: 1 }));
  add('bathfloor', { roughness: .38, nk: .4 }, tiles(5, 0xaaa093, 2, 2, .6, .6, { grout: 0x8c8377, vary: .02, mott: .1, gw: .003, bev: .002, k: 1 }));
  add('deck', { roughness: .5, nk: .4 }, tiles(6, 0xb7b1a7, 2, 2, .6, .6, { grout: 0xd3cec4, vary: .02, mott: .07, gw: .004, bev: .002, k: 1 }));
  add('tile', { roughness: .1, nk: .7 }, tiles(7, 0xf1eee7, 10, 4, .075, .25, { grout: 0xc2bbb0, gw: .0035, bev: .006, vary: .03, mott: .02, tilt: .9, k: 1.7 }));
  add('oak', { roughness: .55, nk: .5 }, wood(11, 0x9c7a56, 0xd9bb92, .9)); add('oakTop', { roughness: .5, nk: .5 }, wood(12, 0x9c744c, 0xd6b180, 1)); add('oakW', { roughness: .55, nk: .4 }, wood(13, 0xb98c56, 0xe3c08d, .7));
  const wal = wood(14, 0x7d4a25, 0xc08a55, .95); add('walnut', { roughness: .5, nk: .5 }, wal); add('walnutTop', { roughness: .45, nk: .5 }, wal);
  plain('greige', 0xb0a79c, .48); plain('greigeD', 0x8f867b, .45); plain('taupe', 0x7d746a, .5); plain('shadow', 0x3a332c, .9); plain('door', 0xf1eee9, .38); plain('lacquer', 0xefebe4, .42);
  { const n = noise(21); add('stone', { roughness: .28, nk: .1 }, tex(1024, 1024, (u, v) => { const a = n(u * 200, v * 200, 200, 200), b = n(u * 330, v * 330, 330, 330), c = n.fbm(u * 6, v * 6, 6, 6, 4); let t = 226 + (c - .5) * 22; if (a > .8) t -= (a - .8) * 190; if (b > .88) t -= (b - .88) * 420; if (b < .1) t += 14; return { c: [t, t * .975, t * .935], h: 0 }; }, 1, [.7, .7])); add('stone2', { roughness: .35, nk: .1 }, tex(512, 512, (u, v) => { const c = n.fbm(u * 5, v * 5, 5, 5, 5), a = n(u * 180, v * 180, 180, 180); const t = 196 + (c - .5) * 50 - (a > .85 ? 16 : 0); return { c: [t, t * .955, t * .89], h: 0 }; }, 1, [.8, .8])); }
  plain('black', 0x1b1a19, .42, .35); plain('alu', 0x34363a, .42, .5); plain('bronze', 0x4a433c, .42, .5); plain('blackwire', 0x23211f, .6, .2);
  { const n = noise(22); add('steel', { roughness: .34, metalness: .72, nk: .12 }, tex(256, 256, (u, v) => { const t = 112 + (n(u * 4, v * 256, 4, 256) - .5) * 12; return { c: [t, t * .965, t * .93], h: n(u * 4, v * 256, 4, 256) }; }, 1, [.5, .5])); }
  plain('inox', 0xb9b6b0, .28, .85); plain('chromeD', 0xc9c5be, .2, .95); plain('washer', 0x494745, .35, .45); plain('blackglass', 0x0a0a0b, .06); plain('tv', 0x08080a, .13); plain('ring', 0x55524e, .4);
  add('glass', { color: 0xffffff, roughness: .02, transparent: true, opacity: .07, bake: false, depthWrite: false }); add('reeded', { color: 0xd9dedd, roughness: .22, transparent: true, opacity: .42, bake: false, depthWrite: false, nk: 1.6 }, tex(64, 8, u => ({ c: [235, 240, 238], h: Math.abs(Math.sin(u * Math.PI * 4)) }), 3, [.06, .06])); add('reededClear', { color: 0xdfe5e4, roughness: .1, transparent: true, opacity: .25, bake: false, depthWrite: false }); add('frost', { color: 0xe6ecec, roughness: .6 });
  add('sofa', { roughness: .95, nk: .9 }, fabric(31, 0x7a7562, .17)); add('linenPillow', { roughness: .95, nk: .9 }, fabric(32, 0xd8cdbb, .15)); add('leatherCloth', { roughness: .92, nk: .9 }, fabric(33, 0xb0653b, .15)); add('linen', { roughness: .95, nk: .5, side: S }, fabric(34, 0xe2dacc, .2, 1.2, .22)); add('duvet', { roughness: .95, nk: .4 }, fabric(35, 0xefeae1, .12, 1, .12)); add('sheet', { roughness: .95, nk: .4 }, fabric(35, 0xe9e2d6, .12, 1, .12)); add('pillow', { roughness: .95, nk: .4 }, fabric(36, 0xf3efe8, .12, 1, .12)); add('bedbase', { roughness: .95, nk: .8 }, fabric(37, 0xb8aa97, .16));
  add('cloth1', { roughness: .95, nk: .7 }, fabric(38, 0x8c8273, .14)); add('cloth2', { roughness: .95, nk: .7 }, fabric(39, 0xcbbda9, .14)); add('cloth3', { roughness: .95, nk: .7 }, fabric(40, 0x4e4b48, .14));
  { const n = noise(23), C = toHex(0xcdbda3); add('rug', { roughness: 1, nk: 1.2 }, tex(1024, 1024, (u, v) => { const a = n.fbm(u * 90, v * 90, 90, 90, 3), b = n(u * 300, v * 300, 300, 300), c = n.fbm(u * 6, v * 6, 6, 6, 3), t = .72 + a * .42 + (b - .5) * .3 + (c - .5) * .16; return { c: C.map(e => e * t), h: a * 3 + b * 1.4 }; }, 1.6, [1.1, 1.1])); }
  { const n = noise(24); add('leather', { roughness: .48, nk: .5 }, tex(512, 512, (u, v) => { const a = n.fbm(u * 70, v * 70, 70, 70, 3), c = n.fbm(u * 5, v * 5, 5, 5, 3), t = .86 + (a - .5) * .25 + (c - .5) * .4; return { c: [186 * t, 100 * t, 48 * t], h: a * 2 }; }, 1.2, [.3, .3])); }
  { const n = noise(25); add('wicker', { roughness: .85, nk: 1.4 }, tex(256, 256, (u, v) => { const N = 14, a = u * N, b = v * N * 1.6, o = Math.floor(a) & 1, w = Math.abs(Math.sin((b + o * .5) * Math.PI)), e = Math.sin((a % 1) * Math.PI), t = .5 + .4 * w * e + .2 * n(a * 3, b * 3, 42, 70); return { c: [214 * t + 20, 172 * t + 12, 112 * t + 6], h: w * e * 2 }; }, 2, [.17, .17])); }
  plain('ceramic', 0xf1eee8, .14); plain('ceramicB', 0xd8cdbd, .25); plain('clay', 0x8d7b6b, .9); plain('terra', 0xb1623a, .85); plain('paper', 0xcfc4b3, .8); plain('paperroll', 0xf6f3ee, .95); plain('amber', 0x3a1d0c, .12);
  plain('label', 0xf2efe8, .7, 0, { side: S }); add('perf', { roughness: .4, nk: 1 }, tex(128, 128, (u, v) => { const N = 6, a = (u * N) % 1 - .5, b = (v * N) % 1 - .5, d = Math.hypot(a, b); return d < .27 ? { c: [92, 88, 82], h: -1 } : { c: [240, 238, 232], h: Math.min(1, (d - .27) * 8) }; }, 2, [.11, .11]));
  { const n = noise(41); add('sansev', { roughness: .42, nk: .3, side: S }, tex(128, 512, (u, v) => { const b = Math.sin(v * 70 + 6 * n(u * 5, v * 12, 5, 12)) * .5 + n(u * 14, v * 40, 14, 40) * .7, e = Math.abs(u - .5) > .43, t = .62 + .3 * b; return { c: e ? [186, 184, 92] : [58 * t + 14, 96 * t + 20, 48 * t + 12], h: b }; }, 1, [1, 1])); }
  plain('leaf', 0x5f8a34, .45, 0, { side: S }); plain('leaf2', 0x6e8f3c, .4); plain('stem', 0x5b6b33, .7);
  add('led', { color: 0xffd9a4, bake: false, basic: 'led' }); add('bulb', { color: 0xffe6c4, bake: false, basic: 'bulb' });
  add('clock', { roughness: .2 }, paint(256, 96, (x, w, h) => { x.fillStyle = '#060708'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8f4ff'; x.font = '600 64px sans-serif'; x.textAlign = 'center'; x.fillText('19:40', w / 2, 70); }));
  // quadros
  add('art1', { roughness: .6 }, paint(768, 1104, (x, w, h) => { x.fillStyle = '#efebe3'; x.fillRect(0, 0, w, h); let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; x.lineCap = 'round';
    const pt = t => [520 - 250 * t * t + 60 * Math.sin(t * 3), 190 + 640 * t]; const row = (n, len, wd, off, dk) => { for (let i = 0; i < n; i++) { const t = i / (n - 1), [px, py] = pt(t * .92 + .02), L = len * (.45 + .75 * Math.sin(Math.PI * (.18 + .7 * t))), a = 2.55 - .95 * t + off; for (let k = 0; k < 46; k++) { const u = (k / 45 - .5) * 2, q = Math.sqrt(Math.max(0, 1 - u * u)), l = L * (.72 + .28 * q) * (.92 + .1 * r()), ox = Math.cos(a + 1.57) * u * wd, oy = Math.sin(a + 1.57) * u * wd; x.strokeStyle = `rgba(${dk},${dk - 2},${dk - 5},${.35 + .5 * r()})`; x.lineWidth = .8 + r() * 1.8; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a - .18) * l * .5 + ox, py + Math.sin(a - .18) * l * .5 + oy, px + Math.cos(a) * l + ox * .55, py + Math.sin(a) * l + oy * .55); x.stroke(); } x.strokeStyle = 'rgba(239,235,227,.8)'; x.lineWidth = 2; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a - .18) * L * .5, py + Math.sin(a - .18) * L * .5, px + Math.cos(a) * L * .93, py + Math.sin(a) * L * .93); x.stroke(); } }; row(15, 330, 17, .22, 20); row(15, 215, 15, .08, 34); row(17, 120, 13, -.05, 16); }));
  add('art2', { roughness: .7 }, paint(512, 440, (x, w, h) => { let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; x.fillStyle = '#cbbda6'; x.fillRect(0, 0, w, h); x.fillStyle = '#8d8778'; x.fillRect(w * .32, 0, w * .68, h * .62); x.fillStyle = '#1f1d1b'; x.fillRect(0, 0, w * .32, h * .72); x.fillStyle = '#e4dccd'; x.fillRect(0, h * .72, w * .5, h * .28); for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${r() > .5 ? '255,250,240' : '30,25,20'},${r() * .1})`; x.fillRect(r() * w, r() * h, 2 + r() * 14, 1 + r() * 3); } }));
  add('art3', { roughness: .7 }, paint(256, 300, (x, w, h) => { x.fillStyle = '#d9cdbd'; x.fillRect(0, 0, w, h); const t = (c, ...p) => { x.fillStyle = c; x.beginPath(); p.forEach((q, i) => i ? x.lineTo(q[0] * w, q[1] * h) : x.moveTo(q[0] * w, q[1] * h)); x.fill(); }; t('#8f877c', [0, 0], [1, 0], [.5, .5]); t('#5d5650', [0, 1], [.5, .5], [1, 1]); t('#b9a48c', [0, 0], [.5, .5], [0, 1]); }));
  if (FT) for (const [k, [, , nk]] of Object.entries(PBR)) { const o = N[k], c = new THREE.Color(o.p.color ?? 0xffffff), a = o.t ? o.t.avg : [1, 1, 1], f = FT[k].avg; o.p.color = c.setRGB(c.r * a[0] / f[0], c.g * a[1] / f[1], c.b * a[2] / f[2]); o.p.roughness = 1; o.t = FT[k]; o.nk = nk; }
  return N;
}
export function albedoOf(m) { const c = new THREE.Color(m.p.color ?? 0xffffff), a = m.t ? m.t.avg : [1, 1, 1]; const k = 1 - .35 * (m.p.metalness || 0); return [c.r * a[0] * k, c.g * a[1] * k, c.b * a[2] * k].map(v => Math.min(.86, v)); }
// paisagem vista da sacada
export function skyline(night) {
  const c = document.createElement('canvas'); c.width = 4096; c.height = 1024; const x = c.getContext('2d'), w = c.width, h = c.height, hz = h * .56; let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const g = x.createLinearGradient(0, 0, 0, hz); (night ? ['#0a1020', '#1c2338', '#5a4552'] : ['#6fa6d8', '#a9cbe6', '#f0e6d6']).forEach((q, i) => g.addColorStop(i / 2, q)); x.fillStyle = g; x.fillRect(0, 0, w, h);
  if (!night) for (let i = 0; i < 46; i++) { const cx = r() * w, cy = h * (.1 + r() * .32), R = 40 + r() * 110; for (let k = 0; k < 9; k++) { const px = cx + (r() - .5) * R * 5, py = cy + (r() - .5) * R * .45, q = R * (.4 + r() * .5), rg = x.createRadialGradient(px, py, 0, px, py, q); rg.addColorStop(0, 'rgba(255,252,246,.17)'); rg.addColorStop(1, 'rgba(255,252,246,0)'); x.fillStyle = rg; x.fillRect(px - q, py - q, 2 * q, 2 * q); } }
  for (let L = 0; L < 4; L++) { let px = -50; while (px < w) { const bw = 50 + r() * 90 + L * 26, bh = (60 + r() * r() * 260) * (.55 + L * .22), y = hz - bh + L * 14, f = L / 3; const col = night ? [26 + 6 * L, 28 + 5 * L, 40 + 4 * L] : [mix(196, 214, f * r()), mix(204, 200, f), mix(212, 186, f)].map(v => v * (1 - .1 * r())); x.fillStyle = `rgb(${col.map(Math.round)})`; x.fillRect(px, y, bw, h); x.fillStyle = night ? 'rgba(0,0,0,.25)' : 'rgba(70,80,100,.13)'; x.fillRect(px + bw * .7, y, bw * .3, h); const cw = 9 + L * 2, ch = 13 + L * 3; for (let yy = y + 10; yy < hz + 60; yy += ch) for (let xx = px + 6; xx < px + bw - cw; xx += cw * 1.5) { if (night) { if (r() > .62) { x.fillStyle = `rgba(255,${190 + r() * 50},${110 + r() * 80},${.3 + r() * .6})`; x.fillRect(xx, yy, cw * .7, ch * .5); } } else { x.fillStyle = `rgba(74,92,112,${.12 + .1 * L})`; x.fillRect(xx, yy, cw * .7, ch * .5); } } px += bw + r() * 40 * (L + .3); } }
  // copas: muitas folhas pequenas, escuras embaixo e claras em cima
  x.fillStyle = night ? '#0c100b' : '#7f9560'; x.fillRect(0, hz + 46, w, h);
  const nt = 230; for (let i = 0; i < nt; i++) { const t = i / nt, cx = r() * w, cy = hz + 34 + t * t * (h - hz) * 1.02, R = 42 + t * 120, hue = r(), D = night ? .13 : 1; for (let k = 0; k < 420; k++) { const a = r() * 6.283, d = Math.sqrt(r()), px = cx + Math.cos(a) * d * R * 1.15, py = cy + Math.sin(a) * d * R * .8, up = -Math.sin(a) * d, L = (.42 + .3 * up + .28 * r()) * (1 + .12 * (1 - t)) * D, z = (1 - t) * .3; x.fillStyle = `rgba(${Math.round(mix(110 + 40 * hue, 190, z) * L)},${Math.round(mix(142 + 18 * hue, 196, z) * L)},${Math.round(mix(66, 176, z) * L)},.9)`; x.beginPath(); x.ellipse(px, py, (2.2 + t * 5) * (.6 + r()), (1.6 + t * 3.5) * (.6 + r()), r() * 3, 0, 7); x.fill(); } }
  { const b = document.createElement('canvas'); b.width = w; b.height = h; const y = b.getContext('2d'); y.filter = 'blur(2.2px)'; y.drawImage(c, 0, 0); if (!night) { y.filter = 'none'; const q = y.createLinearGradient(0, hz - 260, 0, hz + 160); q.addColorStop(0, 'rgba(235,232,226,0)'); q.addColorStop(.62, 'rgba(235,232,226,.26)'); q.addColorStop(1, 'rgba(235,232,226,0)'); y.fillStyle = q; y.fillRect(0, 0, w, h); } x.drawImage(b, 0, 0); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
