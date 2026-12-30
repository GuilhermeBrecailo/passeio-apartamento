// Geometria do apartamento, em metros, nas cotas da planta.
// x = largura (sacada -> cozinha), z = profundidade (TV -> cama), y = altura.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const H = 2.6;                       // pé-direito adotado (a planta não informa)
// O apartamento real é o espelho da planta: a cena é modelada nas cotas da planta e refletida em z no fim.
export const ZM = 5.35, mz = z => ZM - z, mr = r => Math.PI - r;
const PLAN = {
  social: { min: [1.05, 0, .15], max: [7.05, 2.6, 3.68], probe: [4.1, 1.35, 2.0] },
  quarto: { min: [1.05, 0, 2.8], max: [4.45, 2.6, 5.2], probe: [2.7, 1.45, 3.5] },
  bath:   { min: [4.6, 0, 3.83], max: [7.05, 2.5, 5.2], probe: [5.6, 1.4, 4.3] },
  sacada: { min: [0, 0, .7], max: [.9, 2.6, 5.2], probe: [.5, 1.4, 2.6] },
};
export const ROOMS = Object.fromEntries(Object.entries(PLAN).map(([k, q]) => [k, { min: [q.min[0], q.min[1], mz(q.max[2])], max: [q.max[0], q.max[1], mz(q.min[2])], probe: [q.probe[0], q.probe[1], mz(q.probe[2])] }]));
export const roomOf = p => planRoom({ x: p.x, z: mz(p.z) });
const planRoom = p => p.x < .975 ? 'sacada' : (p.x > 4.525 && p.z > 3.755) ? 'bath'
  : (p.z > 2.74 && p.x < 4.525) ? 'quarto' : 'social';

export function build() {
  let seed = 7;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const rr = (a, b) => a + (b - a) * rnd();
  const pieces = [], lights = [], colliders = [], groups = {}, mirrors = [], caps = [];
  let M = new THREE.Matrix4(), group = null;
  const at = (x, y, z, ry, fn) => { const s = M.clone(); M.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); fn(); M = s; };
  const inGroup = (id, def, fn) => { groups[id] = def; group = id; fn(); group = null; };

  // ---------- primitivas ----------
  function quad(mat, o, du, dv, { res = 40, fit, grain, off = 0 } = {}) {
    o = o.clone().applyMatrix4(M); du = du.clone().transformDirection(M).multiplyScalar(du.length()); dv = dv.clone().transformDirection(M).multiplyScalar(dv.length());
    const n = du.clone().cross(dv).normalize(), lu = du.length(), lv = dv.length();
    if (lu < 1e-4 || lv < 1e-4) return;
    const P = [o, o.clone().add(du), o.clone().add(du).add(dv), o.clone().add(dv)];
    const u0 = o.dot(du) / lu + off, v0 = o.dot(dv) / lv + off * 1.7;
    let uv = fit ? [0, 0, 1, 0, 1, 1, 0, 1] : [u0, v0, u0 + lu, v0, u0 + lu, v0 + lv, u0, v0 + lv];
    if (grain === 'h') uv = [uv[1], uv[0], uv[3], uv[2], uv[5], uv[4], uv[7], uv[6]];
    const c = o.clone().addScaledVector(du, .5).addScaledVector(dv, .5);
    pieces.push({ kind: 'map', mat, group, room: planRoom(c.clone().addScaledVector(n, .04)), zone: c.x > 4.08 ? 1 : 0, fit,
      pos: P.flatMap(p => p.toArray()), nor: [0, 1, 2, 3].flatMap(() => n.toArray()), uv, idx: [0, 1, 2, 0, 2, 3],
      chart: { o: o.toArray(), du: du.toArray(), dv: dv.toArray(), n: n.toArray(), w: Math.min(400, Math.max(2, Math.ceil(lu * res) + 1)), h: Math.min(400, Math.max(2, Math.ceil(lv * res) + 1)) } });
  }
  // faces: R +x, L -x, F +z, B -z, T +y, D -y
  function box(mat, x0, y0, z0, x1, y1, z1, opt = {}) {
    const f = opt.faces || 'RLFBTD', dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, m = k => (opt.mats && opt.mats[k]) || mat;
    if (f.includes('R')) quad(m('R'), V(x1, y0, z1), V(0, 0, -dz), V(0, dy, 0), opt);
    if (f.includes('L')) quad(m('L'), V(x0, y0, z0), V(0, 0, dz), V(0, dy, 0), opt);
    if (f.includes('F')) quad(m('F'), V(x0, y0, z1), V(dx, 0, 0), V(0, dy, 0), opt);
    if (f.includes('B')) quad(m('B'), V(x1, y0, z0), V(-dx, 0, 0), V(0, dy, 0), opt);
    if (f.includes('T')) quad(m('T'), V(x0, y1, z1), V(dx, 0, 0), V(0, 0, -dz), opt);
    if (f.includes('D')) quad(m('D'), V(x0, y0, z0), V(dx, 0, 0), V(0, 0, dz), opt);
  }
  function mesh(mat, geo, { two, noSmooth } = {}) {   // malha com luz por vértice
    if (!geo.index) { const n = geo.attributes.position.count; geo.setIndex([...Array(n).keys()]); }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(M);
    geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(V());
    pieces.push({ kind: 'vert', mat, group, two, room: planRoom(c), zone: c.x > 4.08 ? 1 : 0, pos: Array.from(geo.attributes.position.array), nor: Array.from(geo.attributes.normal.array),
      uv: geo.attributes.uv ? Array.from(geo.attributes.uv.array) : new Array(geo.attributes.position.count * 2).fill(0), idx: Array.from(geo.index.array) });
  }
  function weld(geo) {   // normais suaves entre costuras
    geo.computeVertexNormals(); const p = geo.attributes.position, n = geo.attributes.normal, m = new Map();
    const k = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 5e3)).join();
    for (let i = 0; i < p.count; i++) { const q = k(i), a = m.get(q) || V(0, 0, 0); a.add(V(n.getX(i), n.getY(i), n.getZ(i))); m.set(q, a); }
    for (let i = 0; i < p.count; i++) { const a = m.get(k(i)).clone().normalize(); n.setXYZ(i, a.x, a.y, a.z); }
    return geo;
  }
  function rbox(mat, cx, cy, cz, w, h, d, r = .03, { seg = 4, k = 3, def, rx = 0, ry = 0, rz = 0 } = {}) {
    r = Math.min(r, w / 2, h / 2, d / 2);
    const ax = (L, s) => { const a = [], q = L / 2; for (let i = 0; i < k; i++) a.push(-q + r * i / k * 1); for (let i = 0; i <= s; i++) a.push(-q + r + (L - 2 * r) * i / s); for (let i = 1; i <= k; i++) a.push(q - r + r * i / k); return a; };
    const S = { x: ax(w, seg), y: ax(h, Math.max(1, Math.round(seg * h / Math.max(w, d)))), z: ax(d, seg) }, hf = { x: w / 2, y: h / 2, z: d / 2 };
    const pos = [], nor = [], uv = [], idx = [];
    for (const [u, v, n, s] of [['z', 'y', 'x', -1], ['z', 'y', 'x', 1], ['x', 'y', 'z', 1], ['x', 'y', 'z', -1], ['x', 'z', 'y', -1], ['x', 'z', 'y', 1]]) {
      const b = pos.length / 3, A = S[u], B = S[v];
      for (const bv of B) for (const au of A) {
        const p = { [u]: au, [v]: bv, [n]: s * hf[n] }, c = {}; let l = 0;
        for (const q of 'xyz') { c[q] = Math.max(-hf[q] + r, Math.min(hf[q] - r, p[q])); l += (p[q] - c[q]) ** 2; }
        l = Math.sqrt(l) || 1; const N = V((p.x - c.x) / l, (p.y - c.y) / l, (p.z - c.z) / l), P = V(c.x + N.x * r, c.y + N.y * r, c.z + N.z * r);
        if (def) def(P, N); pos.push(P.x, P.y, P.z); nor.push(N.x, N.y, N.z); uv.push(au, bv);
      }
      const W = A.length, up = V(+(u === 'x'), 0, +(u === 'z')).cross(V(0, +(v === 'y'), +(v === 'z')))[n] * s > 0;
      for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < W - 1; i++) { const a = b + j * W + i; up ? idx.push(a, a + 1, a + W + 1, a, a + W + 1, a + W) : idx.push(a, a + W + 1, a + 1, a, a + W, a + W + 1); }
    }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    if (def) weld(g);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(cx, cy, cz)); mesh(mat, g);
  }
  function cyl(mat, x, y, z, r0, r1, h, { axis = 'y', seg = 28, hs = 1, open = false } = {}) {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg, hs, open); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2); g.translate(x, y, z); mesh(mat, g);
  }
  function tube(mat, pts, r, { fillet = .03, closed = false, seg = 8 } = {}) {
    pts = pts.map(p => V(...p)); const c = []; const N = pts.length;
    for (let i = 0; i < N; i++) {
      if (!closed && (i === 0 || i === N - 1)) { c.push(pts[i]); continue; }
      const a = pts[(i + N - 1) % N], b = pts[i], d = pts[(i + 1) % N], f = Math.min(fillet, a.distanceTo(b) / 2.2, b.distanceTo(d) / 2.2);
      const p = b.clone().add(a.clone().sub(b).setLength(f)), q = b.clone().add(d.clone().sub(b).setLength(f));
      for (let t = 0; t <= 4; t++) { const s = t / 4; c.push(p.clone().multiplyScalar((1 - s) ** 2).add(b.clone().multiplyScalar(2 * s * (1 - s))).add(q.clone().multiplyScalar(s * s))); }
    }
    if (closed) c.push(c[0].clone());
    const f = []; for (let i = 0; i < c.length - 1; i++) { const n = Math.max(1, Math.ceil(c[i].distanceTo(c[i + 1]) / .12)); for (let j = 0; j < n; j++) f.push(c[i].clone().lerp(c[i + 1], j / n)); } f.push(c.at(-1));
    const pos = [], nor = [], idx = []; let up = V(0, 0, 0);
    f.forEach((p, i) => { const T = f[Math.min(i + 1, f.length - 1)].clone().sub(f[Math.max(0, i - 1)]).normalize(); if (!i) up = Math.abs(T.y) > .9 ? V(1, 0, 0) : V(0, 1, 0); const B = T.clone().cross(up).normalize(); up = B.clone().cross(T).normalize();
      for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, n = B.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)); nor.push(...n.toArray()); pos.push(...p.clone().addScaledVector(n, r).toArray()); }
      if (i) for (let j = 0; j < seg; j++) { const a = (i - 1) * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); mesh(mat, g);
  }
  function lathe(mat, x, y, z, prof, seg = 32) { const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), seg); g.translate(x, y, z); mesh(mat, g); }
  function loft(mat, rings, seg = 36) {   // seções elípticas empilhadas; frente e fundo com raios próprios
    const pos = [], uv = [], idx = [];
    for (const [y, cx, cz, rx, rf, rb, e = 2] of rings) for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = v => Math.sign(v) * Math.abs(v) ** (2 / e); pos.push(cx + rx * q(c), y, cz + (s > 0 ? rf : rb) * q(s)); uv.push(j / seg, y); }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); mesh(mat, weld(g));
  }
  const spotAt = (x, y, z, I = 9, mat = 'black') => { cyl(mat, x, y - .004, z, .045, .045, .012, { seg: 24 }); cyl('bulb', x, y - .011, z, .03, .03, .004, { seg: 20 }); lights.push({ t: 'spot', p: [x, y - .03, z], n: [0, -1, 0], I }); };
  function led(a, b, n, P = 5, vis = true, th = .006) {
    lights.push({ t: 'line', a, b, n, P });
    if (vis) { const lo = a.map((v, i) => Math.min(v, b[i]) - th), hi = a.map((v, i) => Math.max(v, b[i]) + th), k = n.findIndex(v => v); if (n[k] > 0) hi[k] -= th * .7; else lo[k] += th * .7; box('led', ...lo, ...hi); }
  }
  function slats(mat, axis, a0, a1, y0, y1, plane, depth, n, back) {   // ripado: axis x (frente em z) ou z (frente em x)
    const st = (a1 - a0) / n, w = st * .56;
    for (let i = 0; i < n; i++) { const c = a0 + st * (i + .5), hs = Math.max(2, Math.round((y1 - y0) / .14));
      const s = Math.sign(depth), d = Math.abs(depth), g = new THREE.BoxGeometry(axis === 'x' ? w : d, y1 - y0, axis === 'x' ? d : w, 1, hs, 1), uvA = g.attributes.uv, p = g.attributes.position;
      for (let q = 0; q < p.count; q++) uvA.setXY(q, i * .173 + (axis === 'x' ? p.getX(q) + p.getZ(q) : p.getZ(q) + p.getX(q)), p.getY(q) + i * .37);
      g.translate(axis === 'x' ? c : plane + s * d / 2, (y0 + y1) / 2, axis === 'x' ? plane + s * d / 2 : c); mesh(mat, g); }
    if (back) axis === 'x' ? box(back, a0, y0, plane - .012 * Math.sign(depth), a1, y1, plane, { res: 60, faces: depth > 0 ? 'FTD' : 'BTD' }) : box(back, Math.min(plane, plane - .012 * Math.sign(depth)), y0, a0, Math.max(plane, plane - .012 * Math.sign(depth)), y1, a1, { res: 60, faces: depth > 0 ? 'RTD' : 'LTD' });
  }
  function plant(x, y, z, { vines = 9, len = .4, leaf = .05, spread = .12, mat = 'leaf', up = .06, dir } = {}) {
    const pos = [], idx = [], uv = [];
    const addLeaf = (p, fw, side, s) => { const b = pos.length / 3, nrm = fw.clone().cross(side).normalize(); const L = [[0, 0, 0], [.42, .28, .1], [.5, .6, .08], [0, 1.15, -.12], [-.5, .6, .08], [-.42, .28, .1], [0, .5, -.05]];
      for (const [a, c, e] of L) { const q = p.clone().addScaledVector(side, a * s).addScaledVector(fw, c * s).addScaledVector(nrm, e * s); pos.push(q.x, q.y, q.z); uv.push(a + .5, c); } for (let i = 0; i < 6; i++) idx.push(b + 6, b + i, b + (i + 1) % 6); };
    for (let v = 0; v < vines; v++) {
      const a = dir !== undefined ? dir + rr(-1.1, 1.1) : v / vines * Math.PI * 2 + rr(-.3, .3), R = spread * rr(.6, 1.15), L = len * rr(.35, 1.1), st = []; let p = V(x, y, z);
      const n = Math.max(5, Math.round((L + R) / (leaf * .62)));
      for (let i = 0; i <= n; i++) { const t = i / n, out = Math.min(1, t * 2.6); const q = V(x + Math.cos(a) * R * out + rr(-1, 1) * .008, y + up * Math.sin(Math.min(1, t * 3) * Math.PI) - L * Math.max(0, t - .22) / .78, z + Math.sin(a) * R * out + rr(-1, 1) * .008); st.push(q.toArray());
        if (i) { const f = V(Math.cos(a + rr(-1.4, 1.4)), rr(-.9, .35), Math.sin(a + rr(-1.4, 1.4))).normalize(); addLeaf(q, f, f.clone().cross(V(rr(-.3, .3), 1, rr(-.3, .3))).normalize(), leaf * rr(.7, 1.2)); } p = q; }
      tube('stem', st, .0018, { seg: 4, fillet: .005 });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); mesh(mat, g, { two: true });
  }
  const pot = (x, y, z, r = .06, h = .1, mat = 'terra') => { lathe(mat, x, y, z, [[0, 0], [r * .75, 0], [r, h], [r * .9, h], [r * .86, h * .85], [0, h * .85]], 28); };
  function curtain(x, z0, z1, y0, y1, folds, amp = .035) {
    const nu = folds * 10, nv = 10, g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, ph = rr(0, 6);
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + .5, v = p.getY(i) + .5, a = amp * (.75 + .35 * (1 - v)) * (1 + .3 * Math.sin(u * 9 + ph)); p.setXYZ(i, x + a * Math.sin(u * folds * Math.PI * 2 + .5 * Math.sin(u * 5 + ph)), y0 + v * (y1 - y0), z1 + (z0 - z1) * u); g.attributes.uv.setXY(i, u * (z1 - z0) * 1.8, v * (y1 - y0)); }
    g.computeVertexNormals(); mesh('linen', g, { two: true });
  }
  const books = (x, y, z, list, ry = 0) => { let yy = y; list.forEach(([m, w, d, h]) => { at(x, yy, z, ry + rr(-.12, .12), () => box(m, -w / 2, 0, -d / 2, w / 2, h, d / 2)); yy += h; }); };
  const bottle = (mat, x, y, z, r, h) => { lathe(mat, x, y, z, [[0, 0], [r * .95, 0], [r, .006], [r, h * .68], [r * .8, h * .78], [r * .42, h * .82], [r * .42, h * .86]], 22); cyl(mat === 'amber' ? 'black' : 'white', x, y + h * .93, z, r * .46, r * .46, h * .14, { seg: 18 }); };
  const foldStack = (x, y, z, w, d, mats, h = .035) => mats.forEach((m, i) => rbox(m, x, y + h * (i + .5), z, w * rr(.95, 1.02), h * 1.02, d, h * .48, { seg: 3, k: 2 }));
  function basket(mat, x, y, z, w, h, d) { // cesto retangular aberto
    const t = .012; box(mat, x - w / 2, y, z - d / 2, x + w / 2, y + h, z - d / 2 + t); box(mat, x - w / 2, y, z + d / 2 - t, x + w / 2, y + h, z + d / 2); box(mat, x - w / 2, y, z - d / 2 + t, x - w / 2 + t, y + h, z + d / 2 - t); box(mat, x + w / 2 - t, y, z - d / 2 + t, x + w / 2, y + h, z + d / 2 - t); box(mat, x - w / 2 + t, y, z - d / 2 + t, x + w / 2 - t, y + .01, z + d / 2 - t, { faces: 'T' });
    tube(mat, [[x - w / 2, y + h, z - d / 2], [x + w / 2, y + h, z - d / 2], [x + w / 2, y + h, z + d / 2], [x - w / 2, y + h, z + d / 2]], .009, { closed: true, fillet: .015 }); }

  const spray = (x, y, z) => { lathe('amber', x, y, z, [[0, 0], [.034, 0], [.036, .006], [.036, .125], [.026, .15], [.013, .158], [.013, .17]], 26); lathe('label', x, y + .035, z, [[.0365, 0], [.0365, .07]], 26); cyl('black', x, y + .178, z, .016, .014, .018); rbox('black', x - .008, y + .203, z, .062, .028, .02, .008, { seg: 3, k: 2 }); rbox('black', x - .042, y + .206, z, .014, .014, .014, .004, { seg: 1, k: 1 }); tube('black', [[x - .012, y + .19, z], [x - .034, y + .18, z], [x - .03, y + .155, z]], .004, { fillet: .008, seg: 6 }); };
  const pump = (x, y, z, r, h) => { lathe('ceramic', x, y, z, [[0, 0], [r * .96, 0], [r, .006], [r, h * .72], [r * .82, h * .82], [r * .4, h * .86], [r * .4, h * .9]], 26); cyl('black', x, y + h * .93, z, r * .42, r * .42, h * .06, { seg: 18 }); cyl('black', x, y + h, z, .004, .004, h * .1, { seg: 10 }); rbox('black', x - .008, y + h * 1.06, z, .034, .009, .014, .004, { seg: 2, k: 1 }); };
  function wireBasket(x, y, z, w, h, d) { const X = [x - w / 2, x + w / 2], Z = [z - d / 2, z + d / 2], r = .0016; for (const [yy, q] of [[y + .003, .85], [y + h * .35, .9], [y + h * .7, .95], [y + h, 1]]) tube('chromeD', [[x - w / 2 * q, yy, z - d / 2 * q], [x + w / 2 * q, yy, z - d / 2 * q], [x + w / 2 * q, yy, z + d / 2 * q], [x - w / 2 * q, yy, z + d / 2 * q]], yy === y + h ? .003 : r, { closed: true, fillet: .012, seg: 5 });
    for (let i = 0; i <= 9; i++) { const u = -w / 2 + w * i / 9; tube('chromeD', [[x + u, y + h, Z[0]], [x + u * .85, y + .003, z - d / 2 * .85], [x + u * .85, y + .003, z + d / 2 * .85], [x + u, y + h, Z[1]]], r, { fillet: .008, seg: 4 }); } for (let i = 1; i < 9; i++) { const u = -d / 2 + d * i / 9; for (const s of [-1, 1]) tube('chromeD', [[x + s * w / 2, y + h, z + u], [x + s * w / 2 * .85, y + .003, z + u * .85]], r, { seg: 4 }); } }
  function handleBasket(mat, x, y, z, w, h, d) { basket(mat, x, y, z, w, h, d); const q = z + d / 2; box('shadow', x - w * .17, y + h * .66, q, x + w * .17, y + h * .84, q + .0015, { faces: 'F' }); tube(mat, [[x - w * .18, y + h * .65, q + .002], [x + w * .18, y + h * .65, q + .002], [x + w * .18, y + h * .85, q + .002], [x - w * .18, y + h * .85, q + .002]], .005, { closed: true, fillet: .012, seg: 6 }); }

  // ---------- casca ----------
  const W = (x0, z0, x1, z1, y0 = 0, y1 = H, mats = {}, faces) => (caps.push([x0, z0, x1, z1, 2.601, 0x8d8378]), box('plaster', x0, y0, z0, x1, y1, z1, { mats, faces: faces || (y0 > 0 ? 'RLFBD' : 'RLFB'), res: 40 }));
  const cw = (x0, z0, x1, z1, ...r) => { W(x0, z0, x1, z1, ...r); colliders.push([x0, z0, x1, z1, 1]); };
  cw(0, 0, 1.05, .15, 0, H, { F: 'white' }, 'F'); cw(1.05, 0, 7.2, .15, 0, H, {}, 'F');
  cw(7.05, .15, 7.2, 2.78); W(7.05, 2.78, 7.2, 3.59, 2.1); cw(7.05, 3.59, 7.2, 5.02, 0, H, { L: 'plaster' }, 'LB');
  quad('bathwall', V(7.048, 0, 3.83), V(0, 0, 1.07), V(0, H, 0));                                    // parede do box
  cw(.9, 5.2, 4.6, 5.35, 0, H, { B: 'plaster' }, 'B'); cw(0, 5.2, .9, 5.35, 0, H, { B: 'white' }, 'B'); cw(4.6, 5.2, 6.15, 5.35, 0, H, { B: 'bathwall' }, 'B');
  cw(6.03, 4.63, 6.15, 5.2, 0, H, { L: 'bathwall', R: 'bathwall', B: 'bathwall' });
  cw(6.15, 4.9, 7.05, 5.02, 0, H, { B: 'bathwall' }, 'B');
  const bw = { F: 'bathwall', D: 'white', R: 'bathwall', L: 'bathwall' };
  cw(4.6, 3.68, 4.71, 3.83, 0, H, bw); W(4.71, 3.68, 5.39, 3.83, 2.1, H, bw); cw(5.39, 3.68, 7.05, 3.83, 0, H, bw);
  W(4.45, 2.8, 4.6, 3.65, 2.1, H, { D: 'white' }); cw(4.45, 3.65, 4.6, 5.2, 0, H, { R: 'bathwall' });
  cw(1.05, 2.68, 4.6, 2.8); 
  const sw = { L: 'white', D: 'white' };
  cw(.9, .15, 1.05, .71, 0, H, sw); W(.9, .71, 1.05, 2.67, 2.25, H, sw); cw(.9, 2.67, 1.05, 3.05, 0, H, sw); W(.9, 3.05, 1.05, 4.54, 2.25, H, sw); cw(.9, 4.54, 1.05, 5.2, 0, H, sw);
  cw(4.01, .15, 4.16, .85);
  const wh = { R: 'white', L: 'white', F: 'white', B: 'white', D: 'white' };
  cw(0, .15, .15, .7, 0, H, wh); cw(0, 4.79, .15, 5.2, 0, H, wh); W(0, .7, .12, 4.79, 2.38, H, wh); W(.15, 4.65, .9, 5.2, 2.33, H, wh, 'BD');
  // pisos e tetos
  const floor = (m, x0, z0, x1, z1, y = 0) => quad(m, V(x0, y, z1), V(x1 - x0, 0, 0), V(0, 0, z0 - z1), { res: 45 });
  const ceil = (m, x0, z0, x1, z1, y = H, res = 32) => quad(m, V(x0, y, z0), V(x1 - x0, 0, 0), V(0, 0, z1 - z0), { res });
  floor('floor', 1.05, .15, 7.2, 2.8); floor('floor', 4.6, 2.8, 7.2, 3.68); floor('floor', 1.05, 2.8, 4.6, 5.2); floor('floor', 4.71, 3.68, 5.39, 3.83, .001); floor('bathfloor', 4.6, 3.83, 6.1, 5.2); floor('bathfloor', 6.1, 3.83, 7.05, 4.95); floor('deck', -.02, .15, 1.05, 5.2, 0);
  ceil('ceilwhite', 1.05, .15, 4.08, 2.74); ceil('concrete', 4.08, .15, 7.05, 2.74); ceil('concrete', 4.5, 2.74, 7.05, 3.7); ceil('ceilwhite', 1.05, 2.74, 4.5, 5.2); ceil('ceilwhite', 4.6, 3.83, 7.05, 5.2, 2.5); ceil('white', 0, .15, .95, 5.2);
  // forro rebaixado com sanca de luz indireta
  const drop = (m, x0, z0, x1, z1) => box(m, x0, 2.47, z0, x1, 2.505, z1, { mats: { T: 'ceilwhite' }, res: 40 });
  drop('ceilwhite', 1.05, .37, 4.05, 2.68); led([1.15, 2.515, .39], [3.98, 2.515, .39], [0, .35, -.94], 10, false);
  drop('concrete', 4.05, .62, 6.6, 2.7); drop('concrete', 4.5, 2.7, 6.6, 3.68); drop('concrete', 6.6, 2.5, 7.05, 3.68); led([4.2, 2.515, .64], [6.58, 2.515, .64], [0, .35, -.94], 11, false); led([6.58, 2.515, .66], [6.58, 2.515, 2.48], [.94, .35, 0], 11, false);
  drop('ceilwhite', 1.05, 2.8, 4.45, 4.98); led([1.2, 2.515, 4.96], [3.85, 2.515, 4.96], [0, .35, .94], 7, false);
  // rodapés
  const sk = (x0, z0, x1, z1) => box('white', x0, 0, z0, x1, .07, z1);
  sk(1.05, 2.668, 1.2, 2.68); sk(3.9, 2.668, 4.6, 2.68); sk(1.05, 2.8, 4.45, 2.812); sk(1.05, 2.8, 1.062, 3.05); sk(4.438, 3.65, 4.45, 3.7); sk(5.44, 3.668, 5.5, 3.68); sk(4.16, .84, 4.172, .85); sk(4.0, .85, 4.172, .862); 

  // ---------- esquadrias ----------
  function slider(z0, z1, open) {
    const y1 = 2.25, f = .045; const fr = (x, a, b) => { box('alu', x - .018, .02, a, x + .018, y1 - .03, a + f); box('alu', x - .018, .02, b - f, x + .018, y1 - .03, b); box('alu', x - .018, .02, a + f, x + .018, .02 + f * 1.4, b - f); box('alu', x - .018, y1 - .03 - f, a + f, x + .018, y1 - .03, b - f); box('glass', x - .003, .08, a + f, x + .003, y1 - .07, b - f, { faces: 'RL' }); };
    box('alu', .91, 0, z0, 1.04, .02, z1); box('alu', .91, y1 - .03, z0, 1.04, y1, z1); box('alu', .91, .02, z0, 1.04, y1 - .03, z0 + .025); box('alu', .91, .02, z1 - .025, 1.04, y1 - .03, z1);
    const m = (z0 + z1) / 2; if (open) { fr(.945, z0 + .03, m + .03); fr(1.0, z0 + .07, m + .07); colliders.push([.92, z0, 1.03, m + .07]); } else { fr(.945, m - .03, z1 - .03); fr(1.0, m - .07, z1 - .07); colliders.push([.92, m - .07, 1.03, z1]); }
  }
  slider(.71, 2.67, false); slider(3.05, 4.54, false);
  // fechamento da sacada
  { const x = .06; box('alu', x - .04, 1.03, .7, x + .06, 1.09, 4.79); box('alu', x - .03, 0, .7, x + .03, .06, 4.79); box('alu', x - .035, 2.32, .7, x + .035, 2.38, 4.79);
    for (let i = 0; i <= 3; i++) { const z = .7 + i * 4.09 / 3, a = Math.min(4.74, Math.max(.7, z - .025)); box('alu', x - .03, .06, a, x + .03, 2.32, a + .05); }
    box('glass', x - .004, .06, .75, x + .004, 1.03, 4.74, { faces: 'RL' }); box('glass', x - .004, 1.09, .75, x + .004, 2.32, 4.74, { faces: 'RL' }); colliders.push([-.2, .7, .12, 4.79, 1]); }
  // portas
  const lever = (x, y, z, dir, s, ax = 'z') => { // maçaneta preta
    if (ax === 'z') { box('black', x - .025, y - .07, z, x + .025, y + .03, z + s * .006 + (s < 0 ? 0 : 0)); tube('black', [[x, y, z], [x, y, z + s * .045], [x + dir * .12, y, z + s * .045]], .009, { fillet: .012 }); }
    else { box('black', Math.min(x, x + s * .006), y - .07, z - .025, Math.max(x, x + s * .006), y + .03, z + .025); tube('black', [[x, y, z], [x + s * .045, y, z], [x + s * .045, y, z + dir * .12]], .009, { fillet: .012 }); } };
  const jambX = (x0, x1, za, zb) => { for (const [a, b] of [[x0 - .05, x0 + .015], [x1 - .015, x1 + .05]]) box('door', a, 0, za - .012, b, 2.1, zb + .012); box('door', x0 - .05, 2.085, za - .012, x1 + .05, 2.15, zb + .012); };
  const jambZ = (z0, z1, xa, xb) => { for (const [a, b] of [[z0 - .05, z0 + .015], [z1 - .015, z1 + .05]]) box('door', xa - .012, 0, a, xb + .012, 2.1, b); box('door', xa - .012, 2.085, z0 - .05, xb + .012, 2.15, z1 + .05); };
  jambX(4.71, 5.39, 3.68, 3.83); jambZ(2.78, 3.59, 7.05, 7.2); jambZ(2.86, 3.6, 4.45, 4.6);
  inGroup('porta-banheiro', { pivot: [4.728, 0, 3.82], swing: -1.5, name: 'Porta do banheiro', near: [5.05, 3.75] }, () => { box('door', 4.728, .008, 3.785, 5.372, 2.082, 3.82); lever(5.31, 1.02, 3.785, -1, -1); lever(5.31, 1.02, 3.82, -1, 1); });
  inGroup('porta-entrada', { pivot: [7.07, 0, 3.572], swing: 1.35, name: 'Porta de entrada' }, () => { box('door', 7.07, .008, 2.798, 7.11, 2.082, 3.572); lever(7.07, 1.02, 2.86, 1, -1, 'x'); box('black', 7.064, 1.18, 2.84, 7.07, 1.3, 2.89); });
  colliders.push([7.05, 2.78, 7.2, 3.59, 1]);

  // ---------- sala ----------
  // painel da TV
  { const z = .15, cuts = [1.05, 1.38, 1.6, 3.12, 3.33, 4.01]; for (let i = 0; i < cuts.length - 1; i++) box('greige', cuts[i] + .002, .1, z, cuts[i + 1] - .002, 2.24, z + .03, { faces: 'RLFT' });
    box('tv', 1.62, 1.02, z + .045, 2.86, 1.72, z + .075); box('black', 2.0, 1.2, z + .03, 2.5, 1.55, z + .045); box('black', 2.14, 1.005, z + .05, 2.34, 1.02, z + .07);
    // rack ripado suspenso
    box('oak', 1.07, .12, z + .03, 4.0, .5, z + .4, { grain: 'h' }); slats('oak', 'x', 1.07, 4.0, .125, .495, z + .4, .022, 92); led([1.2, .112, z + .1], [3.9, .112, z + .1], [0, -1, 0], 3); led([1.2, .506, z + .036], [3.3, .506, z + .036], [0, 1, 0], 4);
    colliders.push([1.05, .15, 4.01, .6]);
    [[.86], [1.21], [1.57], [1.92]].forEach(([y]) => box('taupe', 3.36, y, z + .03, 4.01, y + .025, z + .25));
    pot(3.72, .885, z + .15, .055, .09); plant(3.72, .97, z + .15, { vines: 10, len: .2, spread: .13, leaf: .055 }); pot(3.66, 1.595, z + .15, .055, .1); plant(3.66, 1.69, z + .15, { vines: 11, len: .42, spread: .12, leaf: .05 });
    books(3.72, 1.235, z + .15, [['paper', .3, .2, .03], ['white', .28, .19, .025], ['terra', .24, .17, .02]]);
    for (let i = 0; i < 3; i++) lathe('ceramic', 3.55 + i * .15, 1.945, z + .14, [[0, .005], [.03, 0], [.075, .055], [.07, .055], [.028, .01], [0, .012]], 28);
    // vasos e livros do rack
    lathe('clay', 1.5, .5, z + .24, [[0, 0], [.05, 0], [.075, .09], [.05, .2], [.032, .26], [.045, .31], [.036, .31], [.025, .26], [0, .2]], 36);
    books(1.86, .5, z + .24, [['white', .3, .22, .028], ['paper', .27, .2, .024], ['clay', .25, .18, .02]]); lathe('ceramic', 1.84, .572, z + .24, [[0, 0], [.035, 0], [.05, .05], [.03, .1], [.02, .13], [.026, .15], [.018, .15], [0, .1]], 28);
    at(1.84, .72, z + .24, .5, () => tube('ceramic', [[-.045, -.09, 0], [-.06, 0, 0], [0, .05, 0], [.06, 0, 0], [.045, -.09, 0]], .012, { fillet: .05 })); }
  curtain(1.13, .2, .74, .015, 2.46, 9); curtain(1.13, 2.36, 2.66, .015, 2.46, 5, .03);
  box('rug', 1.38, .001, .64, 3.86, .016, 1.86, { res: 45 });
  // sofá
  { const x0 = 1.24, x1 = 3.88, z0 = 1.76, z1 = 2.66, soft = a => (P, N) => { const k = Math.sin(P.x * 5.1 + a) * Math.sin(P.z * 6.3 + a * 2); P.addScaledVector(N, .008 * k); if (N.y > .6) P.y += .02 * Math.cos(P.x * 2.2) * Math.cos(P.z * 2.6); };
    rbox('sofa', (x0 + x1) / 2, .17, (z0 + z1) / 2, x1 - x0, .2, z1 - z0 - .04, .03, { seg: 14 }); for (const x of [x0 + .1, x1 - .1]) for (const z of [z0 + .1, z1 - .1]) cyl('black', x, .035, z, .015, .02, .07, { seg: 12 });
    for (const x of [x0 + .1, x1 - .1]) rbox('sofa', x, .37, (z0 + z1) / 2, .2, .5, z1 - z0, .06, { seg: 8, def: soft(x) });
    rbox('sofa', (x0 + x1) / 2, .46, z1 - .1, x1 - x0 - .4, .6, .2, .06, { seg: 14 });
    const w = (x1 - x0 - .4) / 2; for (let i = 0; i < 2; i++) { const c = x0 + .2 + w * (i + .5); rbox('sofa', c, .355, z0 + .35, w - .008, .19, .7, .05, { seg: 14, def: soft(i * 3) }); rbox('sofa', c, .62, z1 - .27, w - .02, .42, .17, .075, { seg: 12, rx: -.16, def: soft(i * 2 + 1) }); }
    const pil = (m, x, z, s, ry, rz) => rbox(m, x, .63, z, s, s, .15, .07, { seg: 10, rx: -.3, ry, rz, def: P => { const q = Math.min(1, (Math.abs(P.x) / (s / 2)) ** 3 + (Math.abs(P.y) / (s / 2)) ** 3); P.z *= 1.15 - .75 * q; } });
    pil('leatherCloth', 1.66, 2.16, .44, .25, .06); pil('linenPillow', 3.42, 2.17, .46, -.25, -.05); pil('leatherCloth', 3.16, 2.1, .36, -.1, .1);
    colliders.push([1.2, 1.74, 3.9, 2.68]); }
  // mesa lateral redonda (planta)
  cyl('oakTop', 1.4, .5, 1.5, .2, .2, .03, { seg: 40 }); cyl('black', 1.4, .25, 1.5, .012, .012, .48); cyl('black', 1.4, .012, 1.5, .13, .13, .02, { seg: 36 }); lathe('ceramic', 1.36, .515, 1.52, [[0, 0], [.035, 0], [.045, .05], [.025, .11], [.03, .13], [.02, .13], [0, .08]], 28); books(1.47, .515, 1.46, [['clay', .15, .11, .018]], .6); colliders.push([1.22, 1.32, 1.58, 1.7]);
  // trilho com spots
  [[3.35, 1.15], [3.6, 1.15]].forEach(([x, z]) => { cyl('white', x, 2.45, z, .008, .008, .05, { seg: 10 }); cyl('white', x, 2.38, z, .028, .028, .11, { seg: 24 }); cyl('bulb', x, 2.323, z, .022, .022, .004, { seg: 20 }); lights.push({ t: 'spot', p: [x, 2.31, z], n: [0, -1, 0], I: 6 }); });
  [[1.9, 1.15], [2.5, 1.15], [1.9, 2.1], [3.1, 2.1]].forEach(p => spotAt(p[0], 2.47, p[1], 6.5, 'white'));
  // ---------- cozinha ----------
  { const z = .15, X = 7.05, fz = .75, fx = 6.45;
    // azulejo vertical
    quad('tile', V(4.93, .0, z + .008), V(X - 4.93, 0, 0), V(0, 1.52, 0)); quad('tile', V(X - .008, 0, z), V(0, 0, 2.63 - z), V(0, 1.52, 0), {}); box('white', X - .009, 0, 2.625, X, 1.525, 2.635, { faces: 'LF' });
    // geladeira
    rbox('steel', 4.545, .9, z + .32, .7, 1.7, .6, .012, { seg: 6, k: 2 }); rbox('steel', 4.545, 1.485, z + .655, .7, .53, .06, .012, { seg: 8, k: 2 }); rbox('steel', 4.545, .635, z + .655, .7, 1.14, .06, .012, { seg: 8, k: 2 });
    box('black', 4.215, 1.27, z + .686, 4.24, 1.6, z + .7); box('black', 4.215, .8, z + .686, 4.24, 1.17, z + .7); box('tv', 4.62, 1.222, z + .67, 4.88, 1.25, z + .688); cyl('black', 4.28, .025, z + .55, .03, .03, .05); cyl('black', 4.81, .025, z + .55, .03, .03, .05);
    colliders.push([4.16, .15, 4.92, .88, 1]);
    // nicho de vidro canelado acima da geladeira
    box('greige', 4.17, 1.8, z, 4.92, 1.82, z + .6); box('greige', 4.17, 2.34, z, 4.92, 2.36, z + .6); box('greige', 4.17, 1.82, z, 4.19, 2.34, z + .6); box('greige', 4.9, 1.82, z, 4.92, 2.34, z + .6); box('greige', 4.19, 1.82, z, 4.9, 2.34, z + .012, { faces: 'F' });
    for (const a of [4.172, 4.547]) { const b = a + .371, y0 = 1.802, y1 = 2.358, q = z + .6; box('greigeD', a, y0, q, a + .03, y1, q + .02); box('greigeD', b - .03, y0, q, b, y1, q + .02); box('greigeD', a + .03, y0, q, b - .03, y0 + .03, q + .02); box('greigeD', a + .03, y1 - .03, q, b - .03, y1, q + .02); box('reeded', a + .03, y0 + .03, q + .006, b - .03, y1 - .03, q + .012, { faces: 'F' }); }
    for (let i = 0; i < 4; i++) bottle('ceramic', 4.33 + i * .15, 1.82, z + .4, .045, .28);
    // máquina de lavar
    rbox('washer', 5.245, .455, z + .3, .6, .85, .58, .012, { seg: 6, k: 2 }); cyl('black', 5.245, .43, z + .592, .235, .235, .02, { axis: 'z', seg: 56 }); { const g = new THREE.TorusGeometry(.215, .025, 14, 64); g.translate(5.245, .43, z + .605); mesh('chromeD', g); }
    { const g = new THREE.SphereGeometry(.2, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2); g.rotateX(Math.PI / 2); g.scale(1, 1, .22); g.translate(5.245, .43, z + .602); mesh('blackglass', g); } box('blackglass', 4.96, .77, z + .588, 5.53, .87, z + .594); cyl('chromeD', 5.245, .82, z + .605, .028, .028, .025, { axis: 'z', seg: 32 }); box('white', 5.33, .81, z + .594, 5.4, .83, z + .5945, { faces: 'F' });
    // gabinetes baixos
    const door = (a, b, y0 = .1, y1 = .84) => box('oak', a + .002, y0, fz - .018, b - .002, y1, fz, { off: rr(0, 3) }); box('oak', 5.56, .1, z, fx, .88, fz - .02, { faces: 'LF', mats: { F: 'shadow' } }); door(5.56, 6.0); door(6.0, 6.45); box('shadow', 5.56, 0, z, fx + .06, .1, fz - .06, { faces: 'F' });
    const dx = (a, b, y0, y1) => box('oak', fx, y0, a + .002, fx + .018, y1, b - .002, { off: rr(0, 3) }); box('shadow', fx + .02, .1, fz - .02, X, .88, 2.2, { mats: { F: 'oak' }, faces: 'LF' }); box('shadow', fx + .06, 0, fz, X, .1, 2.18, { faces: 'LF' });
    dx(.75, .79, .1, .84); dx(1.4, 2.2, .1, .34); dx(1.4, 2.2, .345, .59); dx(1.4, 2.2, .595, .84);
    // forno
    box('steel', fx - .004, .12, .79, fx + .02, .84, 1.4); box('blackglass', fx - .012, .14, .8, fx - .004, .68, 1.39); box('blackglass', fx - .012, .7, .8, fx - .004, .83, 1.39); tube('chromeD', [[fx - .012, .63, .86], [fx - .05, .63, .86], [fx - .05, .63, 1.33], [fx - .012, .63, 1.33]], .008, { fillet: .012 }); for (const q of [.88, 1.31]) cyl('chromeD', fx - .022, .765, q, .02, .02, .022, { axis: 'x', seg: 28 }); box('clock', fx - .013, .745, 1.04, fx - .012, .785, 1.15, { faces: 'L', fit: true });
    // bancada em L + península
    const y0 = .88, y1 = .92, s = [5.7, .27, 6.2, .62]; const st = (a, b, c, d, f) => box('stone', a, y0, b, c, y1, d, { faces: f, res: 60 });
    st(4.93, z, s[0], fz + .02, 'TFLRD'); st(s[2], z, X, fz + .02, 'TLFD'); st(s[0], z, s[2], s[1], 'TF'); st(s[0], s[3], s[2], fz + .02, 'TFBD'); st(fx - .02, fz + .02, X, 1.62, 'TLD'); st(5.42, 1.62, X, 2.24, 'TLFBDR');
    box('stone', 4.93, y1, z + .008, X, y1 + .06, z + .024, { faces: 'TFL' }); box('stone', X - .024, y1, z + .024, X - .008, y1 + .06, 2.24, { faces: 'TLF' });
    const [a, b, c, d] = s, yb = .74; quad('inox', V(a, yb, d), V(c - a, 0, 0), V(0, 0, b - d), { res: 60 }); quad('inox', V(a, yb, b), V(c - a, 0, 0), V(0, y1 - yb - .01, 0), { res: 60 }); quad('inox', V(c, yb, d), V(a - c, 0, 0), V(0, y1 - yb - .01, 0), { res: 60 }); quad('inox', V(a, yb, d), V(0, 0, b - d), V(0, y1 - yb - .01, 0), { res: 60 }); quad('inox', V(c, yb, b), V(0, 0, d - b), V(0, y1 - yb - .01, 0), { res: 60 }); cyl('chromeD', (a + c) / 2, yb + .003, (b + d) / 2, .04, .04, .006);
    cyl('black', 5.95, y1 + .02, .22, .025, .025, .04); tube('black', [[5.95, y1, .22], [5.95, y1 + .4, .22], [5.95, y1 + .4, .42], [5.95, y1 + .24, .42]], .012, { fillet: .1 }); cyl('black', 5.95, y1 + .2, .42, .019, .016, .09); tube('black', [[5.95, y1 + .05, .22], [6.02, y1 + .07, .22]], .007);
    // cooktop
    rbox('blackglass', 6.76, y1 + .004, 1.1, .5, .01, .58, .004, { seg: 6, k: 1 }); for (const [px, pz, r] of [[6.64, .96, .09], [6.64, 1.25, .075], [6.88, .96, .075], [6.88, 1.25, .1]]) { const g = new THREE.RingGeometry(r - .002, r, 48); g.rotateX(-Math.PI / 2); g.translate(px, y1 + .0105, pz); mesh('ring', g); }
    // itens
    lathe('blackwire', 5.2, y1, .47, [[0, .004], [.06, 0], [.15, .1], [.145, .1], [.055, .01], [0, .012]], 26); for (const [ox, oz, m] of [[-.04, .02, 'terra'], [.05, .03, 'leaf2'], [0, -.05, 'terra']]) { const g = new THREE.SphereGeometry(.043, 20, 14); g.translate(5.2 + ox, y1 + .06, .47 + oz); mesh(m, g); }
    cyl('ceramic', 6.4, y1 + .06, .32, .05, .05, .12, { hs: 2 }); cyl('oakTop', 6.4, y1 + .126, .32, .052, .052, .012); cyl('ceramic', 6.52, y1 + .045, .33, .04, .04, .09, { hs: 2 }); cyl('oakTop', 6.52, y1 + .096, .33, .042, .042, .012);
    at(6.72, y1, .235, .0, () => { rbox('oakTop', 0, .17, 0, .22, .34, .018, .008, { rx: -.16, seg: 4, k: 2 }); });
    // armários superiores
    const q = .37, U0 = 1.52, U1 = 2.26, uf = z + q, ux = X - q; const udo = (a, b, y0 = U0, y1 = U1) => box('greige', a + .002, y0, uf - .018, b - .002, y1, uf); const udx = (a, b) => box('greige', ux, U0, a + .002, ux + .018, U1, b - .002);
    box('greige', 4.93, 1.9, z, 5.56, U1, uf - .02, { faces: 'LTD' }); box('greige', 5.56, U0, z, X, U1, uf - .02, { faces: 'LTD' }); udo(4.93, 5.56, 1.9); udo(5.56, 6.12); udo(6.12, ux); box('greige', ux + .02, U0, z, X, U1, 1.7, { faces: 'TDF' }); udx(uf, .95); udx(.95, 1.33); udx(1.33, 1.7);
    box('greige', 4.93, U0, z + .008, 5.56, U0 + .02, uf); box('greige', 4.93, U0 + .02, z + .008, 4.95, 1.9, uf); 
    // micro-ondas
    rbox('white', 5.255, 1.68, z + .19, .52, .27, .34, .008, { seg: 5, k: 2 }); box('blackglass', 5.01, 1.56, z + .36, 5.37, 1.8, z + .366); box('white', 5.03, 1.585, z + .366, 5.35, 1.6, z + .368); box('steel', 5.385, 1.56, z + .36, 5.5, 1.8, z + .364); cyl('chromeD', 5.44, 1.62, z + .37, .018, .018, .014, { axis: 'z' }); box('clock', 5.4, 1.74, z + .364, 5.485, 1.78, z + .3645, { faces: 'F', fit: true });
    led([5.0, U0 - .006, z + .1], [X - .1, U0 - .006, z + .1], [0, -1, 0], 6); led([X - .1, U0 - .006, z + .15], [X - .1, U0 - .006, 1.68], [0, -1, 0], 6);
    // estante vazada preta com plantas
    { const x0 = ux, x1 = X - .01, z0 = 1.72, z1 = 2.26, a0 = 1.5, a1 = 2.36, t = .02; for (const px of [x0, x1 - t]) for (const pz of [z0, z1 - t]) box('black', px, a0, pz, px + t, a1, pz + t); for (const y of [a0, 1.92, a1 - t]) { box('black', x0, y, z0, x1, y + t, z0 + t); box('black', x0, y, z1 - t, x1, y + t, z1); box('black', x0, y, z0, x0 + t, y + t, z1); box('black', x1 - t, y, z0, x1, y + t, z1); } for (const y of [a0 + .012, 1.932]) box('reededClear', x0 + t, y, z0 + t, x1 - t, y + .006, z1 - t);
      pot(6.86, a0 + .02, 1.99, .08, .12, 'black'); plant(6.86, a0 + .14, 1.99, { vines: 15, len: .3, spread: .19, leaf: .06, up: .14 }); pot(6.86, 1.94, 1.98, .08, .12, 'black'); plant(6.86, 2.06, 1.98, { vines: 20, len: .5, spread: .21, leaf: .06, up: .1 }); }
    // trilho com utensílios
    tube('black', [[X - .008, 1.36, 1.74], [X - .045, 1.36, 1.74], [X - .045, 1.36, 2.22], [X - .008, 1.36, 2.22]], .007, { fillet: .01 }); [[1.82, 0], [1.93, 1], [2.04, 2], [2.15, 0]].forEach(([k, t]) => { tube('black', [[X - .045, 1.355, k], [X - .045, 1.17, k]], .005); t === 0 ? rbox('black', X - .045, 1.12, k, .006, .1, .06, .003, { seg: 2, k: 1 }) : t === 1 ? lathe('black', X - .05, 1.09, k, [[0, 0], [.03, .012], [.036, .04], [.033, .04], [0, .008]], 20) : rbox('oakTop', X - .045, 1.12, k, .008, .11, .05, .004, { seg: 2, k: 2 }); });
    rbox('ceramic', X - .03, 1.17, 1.76, .012, .26, .1, .005, { seg: 4, k: 2 }); tube('black', [[X - .045, 1.36, 1.76], [X - .036, 1.29, 1.76]], .003, { seg: 5 });
    box('white', 5.2, 2.44, 2.86, 6.1, 2.47, 2.9); for (const px of [5.4, 5.65, 5.9]) { cyl('white', px, 2.41, 2.88, .008, .008, .06, { seg: 10 }); cyl('white', px, 2.335, 2.88, .03, .03, .11, { seg: 26 }); cyl('bulb', px, 2.279, 2.88, .023, .023, .003, { seg: 20 }); lights.push({ t: 'spot', p: [px, 2.265, 2.88], n: [0, -1, 0], I: 2.4 }); }
    for (const [px, py] of [[5.58, 1.5], [5.66, 1.38], [5.58, 1.26]]) { cyl('clay', px, py, 3.64, .032, .026, .03, { axis: 'z', seg: 28 }); } rbox('cloth2', 5.66, 1.13, 3.632, .13, .5, .03, .013, { seg: 9, k: 2, def: P => { P.z += .007 * Math.sin(P.x * 60); P.x *= 1 - .35 * Math.max(0, P.y * 2.4); } });
    for (const k of [1.52, 2.42]) box('black', X - .016, 1.08, k - .04, X - .008, 1.2, k + .04);
    // pé metálico da península
    box('bronze', 5.45, .0, 1.66, 5.5, .88, 1.71); box('bronze', 5.45, 0, 2.15, 5.5, .88, 2.2); box('bronze', 5.45, 0, 1.71, 5.5, .05, 2.15); box('bronze', 5.45, .83, 1.71, 5.5, .88, 2.15);
    colliders.push([4.93, .15, 7.05, .77], [6.43, .7, 7.05, 2.24], [5.42, 1.62, 7.05, 2.24]);
    // banquetas
    const stool = (x, zz, ry) => { at(x, 0, zz, ry, () => {
      rbox('leather', 0, .665, 0, .42, .05, .39, .022, { seg: 10, def: P => { P.y += .35 * P.x * P.x + (P.z > .1 ? (P.z - .1) * .25 : 0); } }); rbox('leather', 0, .82, .2, .42, .2, .035, .016, { seg: 10, rx: .14, def: P => { P.z -= 1.0 * P.x * P.x; } });
      for (const s of [-1, 1]) { tube('black', [[s * .23, .0, .21], [s * .185, .645, .15], [s * .185, .645, -.15], [s * .22, 0, -.2]], .0085, { fillet: .04 }); tube('black', [[s * .19, .6, .16], [s * .2, .85, .19]], .0085); }
      tube('black', [[-.21, .24, .186], [.21, .24, .186], [.206, .24, -.175], [-.206, .24, -.175]], .008, { closed: true, fillet: .02 }); }); colliders.push([x - .2, zz - .2, x + .2, zz + .2]); };
    stool(5.82, 2.4, .08); stool(6.4, 2.43, -.1);
    [[4.7, 1.25], [4.86, 1.25], [5.7, 1.1], [5.86, 1.1], [4.7, 2.9], [4.86, 2.9], [5.9, 2.0], [6.4, 2.0], [6.2, 3.0], [6.36, 3.0]].forEach(p => spotAt(p[0], 2.47, p[1], 5));
    // espelho da entrada
    mirrors.push({ id: 'entrada', x0: 5.5, x1: 7.04, y0: .02, y1: 2.44, z: 3.672, dir: -1 }); box('shadow', 5.5, .02, 3.674, 7.04, 2.44, 3.68, { faces: 'BLRTD' });
  }
  // ---------- quarto ----------
  { const zw = 5.2;
    slats('walnut', 'x', 1.43, 3.89, .0, 1.13, zw - .012, -.018, 88, 'walnut'); box('walnut', 1.43, 1.13, zw - .035, 3.89, 1.145, zw, { grain: 'h' }); led([1.46, 1.152, zw - .02], [3.87, 1.152, zw - .02], [0, .9, .1], 5);
    // quadros
    const pic = (m, x0, y0, x1, y1, d = .03) => { const t = .014; box('black', x0, y0, zw - d, x0 + t, y1, zw); box('black', x1 - t, y0, zw - d, x1, y1, zw); box('black', x0 + t, y0, zw - d, x1 - t, y0 + t, zw); box('black', x0 + t, y1 - t, zw - d, x1 - t, y1, zw); box(m, x0 + t, y0 + t, zw - d + .008, x1 - t, y1 - t, zw - .001, { faces: 'B', fit: true, res: 50 }); };
    pic('art1', 2.55, 1.36, 3.08, 2.12); pic('art2', 2.12, 1.38, 2.67, 1.85, .05); pic('art3', 3.02, 1.36, 3.24, 1.62, .045);
    // cama
    const bx = 1.97, bX = 3.35, bz = 3.3; box('bedbase', bx + .02, .08, bz + .03, bX - .02, .3, 5.16); box('shadow', bx + .1, 0, bz + .15, bX - .1, .08, 5.1); rbox('sheet', 2.66, .42, 4.23, 1.37, .25, 1.86, .06, { seg: 26 });
    const wave = (x, z) => .5 * Math.sin(x * 7 + 3 * Math.sin(z * 3)) + .5 * Math.sin(z * 9 + 2.5 * Math.sin(x * 4 + 1)) + .35 * Math.sin((x + z) * 15);
    rbox('duvet', 2.66, .47, 3.98, 1.5, .24, 1.42, .07, { seg: 34, k: 3, def: (P, N) => { const w = wave(P.x, P.z); if (N.y > .3) P.y += .011 * w + .012; else P.addScaledVector(N, .012 * Math.sin(P.x * 22 + P.z * 20) * (P.y < 0 ? 1.4 : .4)); if (P.y < -.02) P.y -= .05; } });
    rbox('leatherCloth', 2.66, .47, 3.66, 1.56, .272, .46, .07, { seg: 34, def: (P, N) => { if (N.y > .3) P.y += .011 * wave(P.x, P.z - .32) + .014 + .004 * Math.sin(P.z * 45); else P.x += Math.sign(P.x) * .012 * Math.abs(Math.sin(P.z * 24)); if (P.y < -.02) P.y -= .06; } });
    const pil = (m, x, y, z, w, h, rx, ry = 0) => rbox(m, x, y, z, w, h, .17, .08, { seg: 12, rx, ry, def: P => { const q = Math.min(1, (Math.abs(P.x) / (w / 2)) ** 3 + (Math.abs(P.y) / (h / 2)) ** 3); P.z *= 1.15 - .8 * q; P.x *= 1 - .06 * (Math.abs(P.y) / (h / 2)) ** 2; } });
    pil('pillow', 2.32, .74, 5.03, .64, .44, .3); pil('pillow', 3.0, .74, 5.03, .64, .44, .3, .03); pil('linenPillow', 2.38, .7, 4.88, .56, .38, .45, .06); pil('linenPillow', 2.94, .7, 4.88, .56, .38, .45, -.05); pil('leatherCloth', 2.66, .67, 4.74, .42, .28, .6);
    colliders.push([1.93, 3.25, 3.39, 5.2]);
    // mesinhas de apoio
    const tb = (x, z, w, d, h) => { rbox('walnutTop', x, h, z, w, .02, d, .009, { seg: 4, k: 2 }); tube('black', [[x - w / 2 + .03, h - .01, z + d / 2 - .03], [x - w / 2 + .03, .008, z + d / 2 - .03], [x - w / 2 + .03, .008, z - d / 2 + .03], [x - w / 2 + .03, h - .01, z - d / 2 + .03]], .008, { fillet: .02 }); }; tb(3.62, 4.95, .36, .3, .5); tb(3.58, 4.82, .28, .26, .44); lathe('ceramic', 3.68, .51, 4.99, [[0, 0], [.03, 0], [.045, .04], [.02, .09], [.025, .12], [.018, .12], [0, .08]], 26); tb(1.7, 4.98, .36, .3, .5); books(1.68, .51, 4.98, [['clay', .2, .14, .025], ['paper', .18, .13, .02]], .3);
    colliders.push([3.4, 4.65, 3.9, 5.2], [1.5, 4.8, 1.93, 5.2]);
    box('rug', 1.55, .001, 2.95, 3.72, .014, 4.5, { res: 40 });
    // guarda-roupa aberto
    { const x0 = 3.9, x1 = 4.45, z0 = 3.7, z1 = 5.2, t = .02, m = (z0 + z1) / 2, L = 'lacquer'; box(L, x0, 0, z0, x1, 2.46, z0 + .03); box(L, x0, 0, z1 - .03, x1, 2.46, z1); box(L, x0, .08, m - .015, x1, 2.05, m + .015); box(L, x1 - .012, .0, z0, x1, 2.46, z1, { faces: 'L' }); box(L, x0 + .03, 0, z0, x1, .08, z1, { faces: 'LT' }); box(L, x0 + .01, 2.05, z0, x1, 2.07, z1); box(L, x0 + .01, 1.78, z0 + .03, x1, 1.8, z1 - .03); box(L, x0, 2.44, z0, x1, 2.46, z1);
      slats(L, 'z', z0 + .03, z1 - .03, 2.05, 2.44, x0 + .02, -.018, 40, L); box(L, x0 + .01, .92, z0 + .03, x1, .945, z1 - .03);
      for (const [a, b] of [[z0 + .03, m - .015], [m + .015, z1 - .03]]) { for (let i = 0; i < 4; i++) box(L, x0, .09 + i * .207, a + .003, x0 + .018, .09 + (i + 1) * .207 - .012, b - .003); box('shadow', x0 + .02, .08, a, x0 + .024, .92, b, { faces: 'L' }); tube('chromeD', [[x0 + .27, 1.72, a], [x0 + .27, 1.72, b]], .012);
        const cs = ['linenPillow', 'cloth1', 'duvet', 'cloth2', 'leatherCloth', 'cloth3', 'pillow', 'cloth1']; const n = a < 4 ? 7 : 5; for (let i = 0; i < n; i++) { const zz = a + .07 + i * (a < 4 ? .085 : .1), l = rr(.5, .68), c = cs[(i * 3 + (a < 4 ? 0 : 1)) % 8]; tube('black', [[x0 + .27, 1.735, zz], [x0 + .27, 1.67, zz], [x0 + .1, 1.62, zz]], .003, { fillet: .01, seg: 5 }); rbox(c, x0 + .27, 1.645 - l / 2, zz, .4, l, .045, .02, { seg: 9, k: 2, def: P => { const u = (P.y + l / 2) / l; P.x *= u > .85 ? 1 - (u - .85) * 2.6 : 1; P.z += .01 * Math.sin(P.x * 34 + i) * (1 - u); } }); }
        led([x0 + .06, 1.772, a + .03], [x0 + .06, 1.772, b - .03], [.3, -.95, 0], 2.2, true, .004); }
      basket('wicker', 4.18, 1.8, 4.05, .3, .2, .36); foldStack(4.18, 1.8, 4.75, .32, .4, ['cloth2', 'duvet', 'cloth1'], .055);
      colliders.push([3.88, 3.68, 4.45, 5.2, 1]); }
    caps.push([3.9, 3.7, 4.45, 5.2, 2.47, 0xe6e1d8], [1.05, 4.6, 1.41, 5.2, 2.47, 0xe6e1d8], [6.15, 5.02, 7.05, 5.5, 2.601, 0x4a433c], [6.03, 5.2, 7.2, 5.5, 2.6005, 0x8d8378]);
    // estante alta
    { const x0 = 1.05, x1 = 1.41, z0 = 4.6, z1 = 5.2, L = 'lacquer'; box(L, x0, 0, z0, x1, 2.46, z0 + .02); box(L, x0, 0, z1 - .02, x1, 2.46, z1); box(L, x0, 0, z0, x0 + .01, 2.46, z1, { faces: 'R' }); for (const y of [.08, .5, .86, 1.24, 1.6, 1.96, 2.44]) box(L, x0, y, z0 + .02, x1 - .005, y + .02, z1 - .02); box(L, x0, 0, z0 + .02, x1 - .03, .08, z1 - .02, { faces: 'R' });
      basket('wicker', 1.23, .1, 4.9, .28, .24, .42); foldStack(1.23, .52, 4.78, .26, .22, ['cloth1', 'duvet', 'cloth2', 'linenPillow'], .045); foldStack(1.23, .52, 5.03, .26, .22, ['pillow', 'cloth3', 'leatherCloth'], .045); books(1.23, .88, 4.78, [['clay', .2, .15, .03], ['paper', .19, .14, .025], ['terra', .17, .13, .02]]); pot(1.23, .88, 5.03, .06, .1, 'ceramic'); plant(1.23, .97, 5.03, { vines: 9, len: .12, spread: .1, leaf: .045, up: .1 }); foldStack(1.23, 1.26, 4.9, .27, .3, ['duvet', 'cloth3', 'pillow'], .05); lathe('clay', 1.23, 1.62, 4.8, [[0, 0], [.045, 0], [.065, .08], [.03, .16], [.04, .2], [.03, .2], [0, .12]], 30); basket('wicker', 1.23, 1.98, 4.9, .28, .2, .44);
      colliders.push([1.05, 4.6, 1.43, 5.2, 1]); }
    curtain(1.13, 2.84, 3.16, .015, 2.46, 5, .03); curtain(1.13, 4.36, 4.58, .015, 2.46, 6, .03);
    [[1.75, 3.5], [3.4, 3.5], [2.6, 4.75]].forEach(p => spotAt(p[0], 2.47, p[1], 5.5, 'white'));
  }
  // ---------- banheiro ----------
  { const zw = 5.2, x0 = 4.6, vz = 4.72, v1 = 5.3;
    box('walnut', x0, .48, vz + .02, v1, .8, zw, { faces: 'RFBTD' }); slats('walnut', 'x', x0 + .005, v1, .48, .8, vz + .02, -.018, 26); box('stone2', x0, .8, vz - .01, v1 + .02, .84, zw, { res: 60 }); box('stone2', x0, .84, zw - .015, v1 + .02, .9, zw); box('stone2', x0, .84, vz, x0 + .015, .9, zw - .015);
    { const a = 4.7, b = 5.16, c = 4.8, d = 5.08, y = .84, h = .075, t = .014; box('ceramicB', a, y, c, a + t, y + h, d, { res: 70 }); box('ceramicB', b - t, y, c, b, y + h, d, { res: 70 }); box('ceramicB', a + t, y, c, b - t, y + h, c + t, { res: 70 }); box('ceramicB', a + t, y, d - t, b - t, y + h, d, { res: 70 }); box('ceramicB', a + t, y, c + t, b - t, y + .02, d - t, { faces: 'T', res: 70 }); cyl('black', 4.93, y + .022, 4.94, .018, .018, .006); }
    cyl('black', 4.93, .97, 5.14, .014, .014, .26); tube('black', [[4.93, 1.08, 5.14], [4.93, 1.08, 5.0]], .012); cyl('black', 4.93, 1.11, 5.14, .02, .02, .03);
    box('stone2', 5.17, .84, 5.07, 5.29, .85, 5.17); bottle('amber', 5.23, .85, 5.12, .032, .17); 
    mirrors.push({ id: 'banho', x0: 4.61, x1: 6.02, y0: 1.12, y1: 2.0, z: 5.19, dir: -1 }); box('shadow', 4.61, 1.12, 5.192, 6.02, 2.0, zw, { faces: 'BLRTD' });
    box('walnut', 4.602, 2.07, zw - .15, 6.028, 2.11, zw, { grain: 'h' }); led([4.65, 2.064, zw - .1], [5.98, 2.064, zw - .1], [0, -1, 0], 6); pot(5.78, 2.11, 5.12, .05, .08, 'ceramic'); plant(5.78, 2.19, 5.11, { vines: 9, len: .22, spread: .1, leaf: .045, up: .08 }); bottle('amber', 5.02, 2.11, 5.13, .025, .13); cyl('ceramic', 4.88, 2.14, 5.13, .028, .028, .06);
    // vaso sanitário
    const cx = 5.66; loft('ceramic', [[.0, cx, 4.9, .0, .0, .0], [.0, cx, 4.88, .125, .2, .2, 3], [.1, cx, 4.88, .13, .22, .21, 3], [.24, cx, 4.86, .155, .2, .27, 2.6], [.36, cx, 4.82, .182, .2, .3, 2.3], [.4, cx, 4.8, .186, .22, .3, 2.2], [.405, cx, 4.8, .15, .19, .26, 2.2]]); loft('ceramic', [[.402, cx, 4.8, .186, .2, .3, 2.2], [.404, cx, 4.8, .19, .2, .305, 2.2], [.425, cx, 4.8, .19, .2, .305, 2.2], [.437, cx, 4.8, .18, .19, .295, 2.2], [.44, cx, 4.8, .1, .1, .18, 2.2], [.441, cx, 4.8, 0, 0, 0]]);
    rbox('ceramic', cx, .57, 5.1, .37, .36, .17, .03, { seg: 6 }); rbox('ceramic', cx, .765, 5.1, .385, .035, .185, .014, { seg: 6 }); cyl('chromeD', cx, .786, 5.1, .022, .022, .008); rbox('ceramic', cx, .2, 5.02, .25, .4, .3, .03, { seg: 6 });
    rbox('white', 5.93, .15, 5.02, .15, .28, .22, .02, { seg: 4 }); rbox('chromeD', 5.93, .3, 5.02, .152, .03, .222, .012, { seg: 4 });
    // ducha higiênica e papel
    box('black', 5.95, .82, 5.185, 6.0, .92, zw); tube('black', [[5.975, .85, 5.18], [5.975, .55, 5.14], [5.99, .4, 5.15], [5.985, .7, 5.17]], .005, { fillet: .08 }); cyl('black', 5.975, .87, 5.16, .012, .014, .14); tube('black', [[6.03, .72, 4.92], [5.96, .72, 4.92], [5.96, .72, 4.78]], .008, { fillet: .012 }); cyl('paperroll', 5.96, .72, 4.85, .05, .05, .1, { axis: 'z' });
    // box de vidro
    const gx = 6.09; box('glass', gx - .004, .03, 4.3, gx + .004, 2.05, 4.62, { faces: 'RL' }); for (const [y, h] of [[0, .03], [2.05, .03]]) box('black', gx - .015, y, 3.83, gx + .015, y + h, 4.63); box('black', gx - .012, .03, 4.28, gx + .012, 2.05, 4.3); box('black', gx - .012, .03, 4.605, gx + .012, 2.05, 4.63); tube('black', [[gx - .004, .9, 4.36], [gx - .045, .9, 4.36], [gx - .045, 1.3, 4.36], [gx - .004, 1.3, 4.36]], .008, { fillet: .012 }); box('stone2', gx - .04, 0, 3.83, gx + .04, .012, 4.63);
    tube('black', [[7.05, 2.1, 4.35], [6.72, 2.1, 4.35], [6.72, 2.04, 4.35]], .01, { fillet: .03 }); cyl('black', 6.72, 2.03, 4.35, .12, .12, .014, { seg: 48 }); cyl('black', 7.03, 1.1, 4.35, .035, .035, .03, { axis: 'x' }); tube('black', [[7.045, 1.35, 4.52], [7.0, 1.35, 4.52], [7.0, 1.9, 4.52]], .009, { fillet: .012 });
    box('stone2', 6.5, 1.0, 4.82, 7.045, 1.02, 4.9); bottle('amber', 6.65, 1.02, 4.86, .028, .17); bottle('ceramic', 6.76, 1.02, 4.86, .028, .19); bottle('ceramic', 6.87, 1.02, 4.86, .026, .16);
    box('alu', 6.4, 1.6, 4.885, 6.95, 2.05, 4.9); box('frost', 6.43, 1.63, 4.88, 6.92, 2.02, 4.886, { faces: 'B' });
    box('chromeD', 6.56, .001, 4.28, 6.68, .004, 4.4); 
    [[5.2, 4.35], [5.66, 4.55], [6.6, 4.3]].forEach(p => spotAt(p[0], 2.5, p[1], 4, 'white'));
    colliders.push([4.6, 4.7, 5.32, 5.2], [5.46, 4.56, 6.03, 5.2], [6.05, 4.28, 6.13, 4.63]);
    cyl('black', 5.62, 1.72, 3.85, .02, .02, .04, { axis: 'z', seg: 20 }); rbox('cloth1', 5.62, 1.4, 3.87, .24, .62, .035, .015, { seg: 8, k: 2, def: P => { P.z += .008 * Math.sin(P.x * 40); } });
  }
  // ---------- churrasqueira pequena na ponta da sala ----------
  { const z = .15, f = .56, a = .15, b = .9; box('plaster', a, 0, z, b, .84, f); box('shadow', .3, .1, f, .75, .7, f + .002, { faces: 'F' }); box('greige', .305, .105, f, .522, .695, f + .016); box('greige', .528, .105, f, .745, .695, f + .016); for (const x of [.5, .55]) tube('black', [[x, .5, f + .016], [x, .5, f + .035], [x, .62, f + .035], [x, .62, f + .016]], .005, { fillet: .006 });
    rbox('black', .525, .862, z + .215, .75, .04, .45, .006, { seg: 6, k: 2 });
    // caixa de fogo revestida de tijolinho
    const x0 = .29, x1 = .76, y0 = .882, y1 = 1.34, fz0 = .5; box('concrete', x0, y0, z, x0 + .05, y1, fz0); box('concrete', x1 - .05, y0, z, x1, y1, fz0); box('concrete', x0, y1, z, x1, y1 + .05, fz0); box('concrete', x0 + .05, y0, z, x1 - .05, y1, z + .03, { faces: 'F' });
    for (let r = 0; r < 9; r++) { const y = y0 + .004 + r * .0505; for (let i = 0; i < 4; i++) { const w = .094, p = x0 + .05 + i * w - (r % 2) * w / 2, l = Math.max(p, x0 + .05), q = Math.min(p + w - .004, x1 - .05); if (q - l > .01) box('clay', l, y, z + .03, q, y + .046, z + .036); } if (r % 2) box('clay', x1 - .05 - .043, y, z + .03, x1 - .05, y + .046, z + .036); for (let i = 0; i < 3; i++) { const p = z + .04 + i * .1; box('clay', x0 + .05, y, p, x0 + .056, y + .046, p + .096); box('clay', x1 - .056, y, p, x1 - .05, y + .046, p + .096); } }
    for (let i = 0; i < 46; i++) rbox('black', rr(x0 + .09, x1 - .09), y0 + rr(.012, .04), rr(z + .07, fz0 - .06), rr(.03, .05), rr(.02, .035), rr(.025, .04), .007, { seg: 1, k: 1, ry: rr(0, 3) });
    for (let i = 0; i <= 12; i++) { const x = x0 + .065 + i * (x1 - x0 - .13) / 12; tube('steel', [[x, 1.07, z + .045], [x, 1.07, fz0 - .02]], .0028, { seg: 5 }); } for (const k of [z + .045, fz0 - .02]) tube('steel', [[x0 + .058, 1.066, k], [x1 - .058, 1.066, k]], .004, { seg: 6 });
    for (const x of [.44, .61]) { tube('steel', [[x, 1.16, z + .05], [x, 1.16, fz0 + .06]], .003, { seg: 5 }); cyl('oakTop', x, 1.16, fz0 + .11, .011, .013, .1, { axis: 'z', seg: 14 }); }
    // coifa e duto até o teto
    box('steel', x0 - .01, y1 + .05, z, x1 + .01, y1 + .1, fz0 + .02); box('plaster', x0 + .04, y1 + .1, z, x1 - .04, H, z + .26);
    rbox('oakTop', .835, .892, z + .25, .1, .016, .26, .006, { seg: 3, k: 2 }); colliders.push([0, .15, .9, .6, 1]); }
  // ---------- armário da sacada: 90 cm = 15 + 75 ----------
  // esta ponta não é refletida: o armário fica do lado do quarto
  const k0 = [pieces.length, lights.length, colliders.length];
  { const x0 = .15, x1 = .9, z0 = .15, z1 = .68, t = .018, dv = .485, top = 2.33, o = 'oakW'; const b = (...a) => box(o, ...a);
    b(x0, 0, z0, x0 + t, top, z1); b(x1 - t, 0, z0, x1, top, z1); box(o, x0, .1, z0, x1, top, z0 + .012, { faces: 'F', res: 60 }); b(x0 + t, .1, z0, x1 - t, .1 + t, z1); b(x0 + t, 0, z0, x1 - t, .1, z1 - .02); b(x0 + t, top - t, z0, x1 - t, top, z1); b(x0 + t, 1.9, z0, x1 - t, 1.9 + t, z1); b(dv, .1 + t, z0, dv + t, 1.9, z1);
    const sh = [.43, .75, 1.07, 1.4]; sh.forEach(y => b(dv + t, y, z0, x1 - t, y + t, z1 - .02)); const L = (a, c, y) => led([a + .02, y - .005, z0 + .03], [c - .02, y - .005, z0 + .03], [0, -.95, .3], 2.6, true, .004); L(x0 + t, x1 - t, top - t); L(x0 + t, dv, 1.9); [...sh, 1.9].forEach(y => L(dv + t, x1 - t, y));
    handleBasket('wicker', .33, 1.918, .42, .26, .2, .3); bottle('ceramic', .535, 1.918, .42, .036, .2); bottle('ceramic', .62, 1.918, .42, .036, .2); cyl('linenPillow', .76, 2.01, .42, .085, .085, .18, { hs: 3 });
    spray(.585, 1.418, .44); pump(.69, 1.418, .42, .038, .2); pump(.79, 1.418, .42, .038, .21); foldStack(.69, 1.088, .42, .26, .3, ['cloth2', 'cloth2', 'cloth2'], .05); handleBasket('perf', .69, .768, .42, .28, .14, .3); bottle('ceramic', .64, .775, .42, .032, .2); bottle('ceramic', .73, .775, .42, .032, .2); wireBasket(.69, .449, .42, .3, .15, .3); for (const x of [.6, .682]) lathe('paperroll', x, .455, .47, [[.012, .15], [.012, 0], [.038, 0], [.04, .004], [.04, .15], [.038, .155], [.012, .155]], 26); foldStack(.785, .455, .42, .08, .24, ['cloth2', 'cloth2', 'cloth2'], .04); handleBasket('wicker', .69, .118, .42, .28, .2, .34); rbox('cloth2', .69, .29, .42, .24, .07, .28, .03);
    // aspirador, vassoura e mop
    { const x = .245, z = .46; rbox('black', x, .145, z, .14, .05, .12, .015, { seg: 4 }); cyl('blackglass', x, .32, z, .035, .042, .28, { hs: 3 }); cyl('black', x, .53, z, .045, .03, .16, { hs: 2 }); cyl('chromeD', x, .9, z, .013, .013, .62, { hs: 5 }); rbox('black', x, 1.33, z, .038, .28, .05, .018, { seg: 4 }); cyl('chromeD', x, .47, z, .044, .044, .012); cyl('chromeD', x, .19, z, .04, .04, .01); rbox('chromeD', x, 1.36, z + .026, .014, .05, .006, .003, { seg: 2, k: 1 }); rbox('blackglass', x, .118, z + .035, .19, .045, .085, .012, { seg: 6 }); rbox('black', x, .125, z - .02, .19, .05, .06, .012, { seg: 6 }); }
    for (const [x, m] of [[.345, 'blackwire'], [.425, 'pillow']]) { const z = .27; cyl('chromeD', x, .95, z, .009, .009, 1.15, { hs: 8, seg: 14 }); cyl('black', x, 1.58, z, .012, .012, .14); rbox('black', x, 1.02, z - .06, .05, .05, .06, .008, { seg: 2, k: 1 }); if (m === 'pillow') { for (let a = 0; a < 34; a++) { const q = a / 34 * 6.283, r = .012 + .02 * rnd(); tube('pillow', [[x + Math.cos(q) * .01, .4, z + Math.sin(q) * .01], [x + Math.cos(q) * r * 1.2, .28, z + Math.sin(q) * r * 1.2], [x + Math.cos(q) * r * 1.5, .135 + rnd() * .03, z + Math.sin(q) * r * 1.5]], .0045, { seg: 5, fillet: .03 }); } cyl('black', x, .4, z, .018, .014, .05); } else { rbox('white', x, .35, z, .06, .07, .035, .012, { seg: 3 }); for (let a = 0; a < 60; a++) { const u = (a % 15) / 14 - .5, w = (a / 15 | 0) / 3 - .5; tube('black', [[x + u * .055, .32, z + w * .025], [x + u * .085 + rr(-.002, .002), .135, z + w * .05]], .0018, { seg: 4 }); } } }
    const leaf = (id, px, s) => inGroup(id, { pivot: [px, 0, z1 + .012], swing: s * Math.PI / 2, name: 'Armário da sacada', near: null, startOpen: true }, () => { const a = s > 0 ? [px, px + .018] : [px - .018, px]; box(o, a[0], .1, z1 + .012, a[1], top, z1 + .012 + .372); const hx = s > 0 ? a[0] - .0 : a[1]; tube('chromeD', [[hx, 1.0, z1 + .34], [hx - s * .035, 1.0, z1 + .34], [hx - s * .035, 1.32, z1 + .34], [hx, 1.32, z1 + .34]], .006, { fillet: .008 }); for (const hy of [.35, 1.2, 2.1]) box('chromeD', s > 0 ? a[1] : a[0] - .012, hy, z1 + .02, s > 0 ? a[1] + .012 : a[0], hy + .05, z1 + .075); });
    leaf('arm-e', x0, 1); leaf('arm-d', x1, -1); colliders.push([0, .15, .9, .72, 1]); [pieces, lights, colliders].forEach((l, i) => l.slice(k0[i]).forEach(o => o.keep = true)); groups['arm-e'].keep = groups['arm-d'].keep = true;
    // poltrona-puf e planta
    pot(.3, 0, 2.05, .13, .26, 'clay'); for (let i = 0; i < 15; i++) { const a = i * 2.4, r = .015 + .075 * (i / 15), L = rr(.42, .78), tw = rr(0, 6), le = .05 + r * 1.3, g = new THREE.PlaneGeometry(1, 1, 4, 14), p = g.attributes.position; for (let q = 0; q < p.count; q++) { const u = p.getX(q) * 2, t = p.getY(q) + .5, wd = .032 * Math.pow(Math.max(0, 1 - t ** 3.2), .8) * (.75 + .5 * t), an = tw + .5 * t, cup = .010 * u * u, X = u * wd; p.setXYZ(q, .3 + Math.cos(a) * (r + le * t * t) + X * Math.cos(an) - cup * Math.sin(an), .2 + L * t, 2.05 + Math.sin(a) * (r + le * t * t) + X * Math.sin(an) + cup * Math.cos(an)); g.attributes.uv.setXY(q, u * .5 + .5, t); } g.computeVertexNormals(); mesh('sansev', g, { two: true }); } colliders.push([.12, 1.9, .42, 2.2]);
    [[.5, 1.4], [.5, 2.8], [.5, 4.2]].forEach(p => spotAt(p[0], 2.6, p[1], 3, 'white'));
  }
  // ---------- reflexão ----------
  const fz = v => [v[0], v[1], mz(v[2])], nz = v => [v[0], v[1], -v[2]], fr = c => { const [a, b] = [mz(c[3]), mz(c[1])]; c[1] = a; c[3] = b; };
  for (const p of pieces) { if (p.keep) continue; for (let i = 2; i < p.pos.length; i += 3) { p.pos[i] = mz(p.pos[i]); p.nor[i] = -p.nor[i]; } for (let i = 0; i < p.idx.length; i += 3) { const t = p.idx[i + 1]; p.idx[i + 1] = p.idx[i + 2]; p.idx[i + 2] = t; } if (p.fit) for (let i = 0; i < p.uv.length; i += 2) p.uv[i] = 1 - p.uv[i]; if (p.chart) { const c = p.chart; c.o = fz(c.o); c.du = nz(c.du); c.dv = nz(c.dv); c.n = nz(c.n); } }
  for (const l of lights) { if (l.keep) continue; l.n = nz(l.n); if (l.p) l.p = fz(l.p); else { l.a = fz(l.a); l.b = fz(l.b); } } colliders.filter(c => !c.keep).forEach(fr); caps.forEach(fr); for (const m of mirrors) m.z = mz(m.z);
  for (const g of Object.values(groups)) { if (g.keep) continue; g.pivot = fz(g.pivot); g.swing *= -1; if (g.near) g.near = [g.near[0], mz(g.near[1])]; }
  return { pieces, lights, colliders, groups, mirrors, caps };
}
