'use strict';
const M = window.MAP, $ = id => document.getElementById(id);
const V3 = THREE.Vector3, rnd = Math.random, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hyp = Math.hypot;

/* ---------- renderer ---------- */
const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.setSize(innerWidth, innerHeight); document.body.prepend(R.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.5, 9000);
const sky = new THREE.Color(0xa9cbe8); scene.background = sky; scene.fog = new THREE.Fog(sky, 500, 2600);
const hemi = new THREE.HemisphereLight(0xdfefff, 0x6b5f4a, 0.75), sun = new THREE.DirectionalLight(0xfff2d6, 0.7);
sun.position.set(300, 500, 200); scene.add(hemi, sun);
onresize = () => { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); R.setSize(innerWidth, innerHeight); };

/* ---------- mesh batching: one mesh per 500 m tile ---------- */
const lam = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const tiles = new Map(), col = new THREE.Color();
function bucket(x, z) { const k = Math.floor(x / 500) + ',' + Math.floor(z / 500); if (!tiles.has(k)) tiles.set(k, { p: [], c: [] }); return tiles.get(k); }
function tri(b, a, c, d, color) { col.set(color); for (const v of [a, c, d]) { b.p.push(v[0], v[1], v[2]); b.c.push(col.r, col.g, col.b); } }
function quad(b, a, c, d, e, color) { tri(b, a, c, d, color); tri(b, a, d, e, color); }
function flush() {
  for (const t of tiles.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(t.c, 3));
    g.computeVertexNormals(); scene.add(new THREE.Mesh(g, lam));
  }
  tiles.clear();
}
const pairs = f => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
function flat(ring, y, color) {
  const pts = ring.map(p => new THREE.Vector2(p[0], p[1]));
  for (const f of THREE.ShapeUtils.triangulateShape(pts, [])) {
    const [a, b, c] = f.map(i => ring[i]);
    tri(bucket(a[0], a[1]), [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], color);
  }
}
function ribbon(a, b, w, ya, yb, color, off = 0) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = hyp(dx, dz) || 1, nx = dz / l, nz = -dx / l;
  const p = (q, s, y) => [q[0] + nx * (off + s), y, q[1] + nz * (off + s)];
  quad(bucket(a[0], a[1]), p(a, -w / 2, ya), p(a, w / 2, ya), p(b, w / 2, yb), p(b, -w / 2, yb), color);
}

/* ---------- spatial hash ---------- */
class Hash {
  constructor(s) { this.s = s; this.m = new Map(); }
  add(x0, z0, x1, z1, v) {
    const s = this.s;
    for (let i = Math.floor(Math.min(x0, x1) / s); i <= Math.floor(Math.max(x0, x1) / s); i++)
      for (let j = Math.floor(Math.min(z0, z1) / s); j <= Math.floor(Math.max(z0, z1) / s); j++) {
        const k = i + ',' + j; if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(v);
      }
  }
  get(x, z, r = 0) {
    const s = this.s, out = new Set();
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++)
        for (const v of this.m.get(i + ',' + j) || []) out.add(v);
    return out;
  }
}

/* ---------- world ---------- */
const N = M.nodes, roadHash = new Hash(60), wallHash = new Hash(40);
const segs = M.segs.map(([a, b, w, one, type, name]) => ({ a, b, w, one, type, name, len: hyp(N[b][0] - N[a][0], N[b][1] - N[a][1]) || 0.1 }));
const out = N.map(() => []);   // directed graph
for (const s of segs) {
  const A = N[s.a], B = N[s.b];
  roadHash.add(A[0] - s.w, A[1] - s.w, B[0] + s.w * Math.sign(B[0] - A[0] || 1), B[1] + s.w * Math.sign(B[1] - A[1] || 1), s);
  out[s.a].push({ to: s.b, s }); if (!s.one) out[s.b].push({ to: s.a, s });
}
// ground + outline
{
  const g = new THREE.Mesh(new THREE.PlaneGeometry(26000, 30000), new THREE.MeshLambertMaterial({ color: 0x8d8a78 }));
  g.rotation.x = -Math.PI / 2; g.position.y = -0.4; scene.add(g);
}
for (const w of M.water) flat(pairs(w).slice(0, -1), -0.22, 0x3f6f8f);
for (const w of M.green) flat(pairs(w).slice(0, -1), -0.3, 0x4f7a45);
for (const w of M.streams) { const p = pairs(w); for (let i = 1; i < p.length; i++) ribbon(p[i - 1], p[i], 6, -0.18, -0.18, 0x4a7a99); }
segs.forEach((s, i) => {
  const A = N[s.a], B = N[s.b], lift = (i % 7) * 0.004 + s.type * 0.03;
  const ya = A[2] + lift, yb = B[2] + lift;
  ribbon(A, B, s.w, ya, yb, s.type === 2 ? 0x33363b : 0x45484d);
  if (s.type === 2 && s.w >= 7) ribbon(A, B, 0.2, ya + 0.04, yb + 0.04, s.one ? 0xdddddd : 0xe8c547);
  const up = Math.max(A[2], B[2]);
  if (up > 1.5) {
    for (const side of [-1, 1]) {
      const dx = B[0] - A[0], dz = B[1] - A[1], l = s.len, ox = dz / l * side * s.w / 2, oz = -dx / l * side * s.w / 2;
      quad(bucket(A[0], A[1]), [A[0] + ox, ya, A[1] + oz], [B[0] + ox, yb, B[1] + oz], [B[0] + ox, yb + 0.9, B[1] + oz], [A[0] + ox, ya + 0.9, A[1] + oz], 0xbfb8a8);
    }
    if (up > 4 && i % 3 === 0) ribbon([A[0], A[1]], [A[0] + 1.5, A[1]], 1.5, 0, ya - 0.3, 0x9a958a);
  }
  // round off joints
  for (const P of [A, B]) if ((i + (P === B)) % 2 === 0) {
    const r = s.w / 2, b = bucket(P[0], P[1]), y = P[2] + lift - 0.006;
    for (let k = 0; k < 8; k++) tri(b, [P[0], y, P[1]], [P[0] + r * Math.cos(k * .785), y, P[1] + r * Math.sin(k * .785)], [P[0] + r * Math.cos((k + 1) * .785), y, P[1] + r * Math.sin((k + 1) * .785)], s.type === 2 ? 0x33363b : 0x45484d);
  }
});
const walls = [0xd8c7a6, 0xc9b59a, 0xe4ddcf, 0xb9c4c9, 0xd7a98c, 0xa8b5a2, 0xcfcfd4, 0xe0c37e];
M.bld.forEach(([h, f], n) => {
  const p = pairs(f), c = walls[n % walls.length];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], bk = bucket(a[0], a[1]);
    quad(bk, [a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]], c);
    for (let y = 2.2; y < Math.min(h - 1, 24); y += 3.2) {   // window bands
      const dx = b[0] - a[0], dz = b[1] - a[1], l = hyp(dx, dz) || 1, o = 0.06;
      for (const side of [o, -o]) { const ox = dz / l * side, oz = -dx / l * side;
        quad(bk, [a[0] + dx * .08 + ox, y, a[1] + dz * .08 + oz], [b[0] - dx * .08 + ox, y, b[1] - dz * .08 + oz], [b[0] - dx * .08 + ox, y + 1.1, b[1] - dz * .08 + oz], [a[0] + dx * .08 + ox, y + 1.1, a[1] + dz * .08 + oz], 0x59687a); }
    }
    wallHash.add(a[0], a[1], b[0], b[1], [a, b]);
  }
  flat(p, h, 0x8c8780);
});
for (const r of [...M.rails, ...M.metro]) {
  const p = pairs(r), isMetro = M.metro.includes(r), y = isMetro ? 11 : 0.14;
  for (let i = 1; i < p.length; i++) {
    ribbon(p[i - 1], p[i], isMetro ? 4 : 3, y - 0.06, y - 0.06, isMetro ? 0xaaaaaa : 0x6e5f50);
    for (const o of [-0.8, 0.8]) ribbon(p[i - 1], p[i], 0.14, y, y, 0x22201e, o);
    if (isMetro && i % 3 === 0) ribbon(p[i], [p[i][0] + 2, p[i][1]], 2, 0, 10.8, 0x99948a);
  }
}
function box(x, y, z, w, h, d, ang, color) {
  const c = Math.cos(ang), s = Math.sin(ang), b = bucket(x, z);
  const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + (i * w / 2) * c + (j * d / 2) * s, z - (i * w / 2) * s + (j * d / 2) * c]);
  for (let i = 0; i < 4; i++) { const p = v[i], q = v[(i + 1) % 4]; quad(b, [p[0], y, p[1]], [q[0], y, q[1]], [q[0], y + h, q[1]], [p[0], y + h, p[1]], color); }
  quad(b, ...v.map(p => [p[0], y + h, p[1]]), color);
}
function sign(text, x, y, z, ang, bg = '#f5c518', fg = '#111', width = 12) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 112;
  const g = cv.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 512, 112); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 62; do { g.font = `bold ${fs}px sans-serif`; fs -= 3; } while (g.measureText(text).width > 490);
  g.fillText(text, 256, 58);
  const tex = new THREE.CanvasTexture(cv), geo = new THREE.PlaneGeometry(width, width * 112 / 512), mat = new THREE.MeshBasicMaterial({ map: tex });
  for (const a of [ang, ang + Math.PI]) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = a; scene.add(m); }
  box(x, 0, z, 0.3, y - width * 0.11, 0.3, ang, 0x555555);
}
/* stations: platforms beside the tracks */
function trackAngle(x, z) {
  let best = 1e9, ang = 0;
  for (const [, r] of M.trains) for (let i = 2; i < r.length; i += 2) {
    const d = hyp(r[i] - x, r[i + 1] - z); if (d < best) { best = d; ang = Math.atan2(r[i] - r[i - 2], r[i + 1] - r[i - 1]); }
  }
  return ang;
}
for (const [name, x, z] of M.stations) {
  const a = trackAngle(x, z), fx = Math.sin(a), fz = Math.cos(a);
  for (const side of [-1, 1]) {
    const px = x + fz * 17 * side, pz = z - fx * 17 * side;
    box(px, 0, pz, 5, 1, 190, a, 0xc9c2b4);
    box(px, 4.6, pz, 6, 0.3, 90, a, 0x8a3b2f);
    for (let k = -40; k <= 40; k += 20) box(px + fx * k, 1, pz + fz * k, 0.3, 3.6, 0.3, a, 0x444444);
    for (const k of [-60, 60]) sign(name.toUpperCase(), px + fx * k, 5.8, pz + fz * k, a + Math.PI / 2);
  }
}
for (const [x, z, y, a] of M.barr) { if (y < 1) { box(x, 0, z, 9, 1.1, 0.8, a, 0xd8452f); box(x, 0.45, z, 9.1, 0.25, 0.85, a, 0xffffff); } }

/* ---------- road queries ---------- */
function project(s, x, z) {
  const A = N[s.a], B = N[s.b], dx = B[0] - A[0], dz = B[1] - A[1];
  const t = clamp(((x - A[0]) * dx + (z - A[1]) * dz) / (s.len * s.len), 0, 1);
  const px = A[0] + dx * t, pz = A[1] + dz * t;
  return { s, t, px, pz, y: A[2] + (B[2] - A[2]) * t, d: hyp(x - px, z - pz), ang: Math.atan2(dx, dz) };
}
function nearest(x, z, y, r = 30, maxDy = 2.5, filter) {
  let best = null, score = 1e9;
  for (const s of roadHash.get(x, z, r)) {
    if (filter && !filter(s)) continue;
    const p = project(s, x, z), dy = Math.abs(p.y - y); if (dy > maxDy) continue;
    const sc = Math.max(0, p.d - s.w / 2) * 10 + dy * 3 + p.d * 0.1;
    if (sc < score) { score = sc; best = p; }
  }
  return best;
}
function nearestAnywhere(x, z, filter) { for (let r = 60; r < 4000; r *= 2) { const p = nearest(x, z, 0, r, 99, filter); if (p) return p; } }

/* ---------- vehicle models (simple original shapes) ---------- */
function geom(parts) {
  const pos = [], nor = [], cl = [];
  for (const [w, h, d, x, y, z, color, taper] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), p = g.attributes.position;
    if (taper) for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * taper); p.setZ(i, p.getZ(i) * taper); }
    g.translate(x, y, z); g.computeVertexNormals(); col.set(color);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < p.count; i++) cl.push(col.r, col.g, col.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  return g;
}
const wheels = (tw, z, r = 0.36) => [[-tw, z], [tw, z], [-tw, -z], [tw, -z]].map(([x, zz]) => [0.3, r * 2, r * 2, x, r, zz, 0x111111]);
function carShape(k) {
  const glass = 0x1a2430;
  if (k === 0) return [[2, .38, 5.2, 0, .5, 0, 0x0b0d14], [1.1, .3, 2, 0, .42, 2.4, 0x0b0d14, .5], [1.3, .45, 2, 0, .9, -.4, glass, .55], [.12, .06, 4.6, -1, .58, 0, 0x19c8ff], [.12, .06, 4.6, 1, .58, 0, 0x19c8ff], [2.3, .07, .6, 0, 1.25, -2.4, 0x19c8ff], [.1, .5, .4, -.8, .95, -2.4, 0x0b0d14], [.1, .5, .4, .8, .95, -2.4, 0x0b0d14], [.5, .4, .2, 0, .55, -2.65, 0x44e5ff], ...wheels(1.02, 1.7)];
  if (k === 1) return [[2, .4, 4.8, 0, .52, 0, 0xa30f1d], [1.5, .25, 1.5, 0, .8, 1.3, 0xa30f1d, .7], [1.4, .48, 1.9, 0, .96, -.5, glass, .6], [.14, .45, 1.4, -.75, 1, -1.9, 0xa30f1d, .4], [.14, .45, 1.4, .75, 1, -1.9, 0xa30f1d, .4], [1.8, .08, .1, 0, .65, -2.45, 0xff5533], [1.8, .06, .1, 0, .6, 2.45, 0xffd0c0], ...wheels(1, 1.6)];
  if (k === 2) return [[2, .5, 4.5, 0, .6, 0, 0xc9ced8], [.7, .52, 4.52, 0, .61, 0, 0x1c2a55], [1.6, .5, 2.1, 0, 1.08, -.2, glass, .65], [1.3, .1, 1.1, 0, 1.33, -.3, 0xc9ced8], ...wheels(.98, 1.45, .38)];
  if (k === 3) return [[1.9, .55, 4.7, 0, .65, 0, 0x6d4bd0], [1.65, .55, 2.2, 0, 1.18, -.35, glass, .72], [1.3, .08, 1.3, 0, 1.47, -.4, 0x6d4bd0], [1.8, .08, .45, 0, 1.2, -2.2, 0x222222], [.12, .2, .2, -.6, 1, -2.2, 0x222222], [.12, .2, .2, .6, 1, -2.2, 0x222222], ...wheels(.95, 1.5, .38)];
  return [[1.55, .65, 4, 0, .72, 0, 0x151515], [1.45, .7, 2.1, 0, 1.38, -.2, glass, .85], [1.45, .14, 1.8, 0, 1.78, -.2, 0xf2c12e], [1.5, .1, .1, 0, .65, 2.03, 0xcccccc], ...wheels(.75, 1.3, .33)];
}
const CARS = [
  { name: 'Runaka', sub: 'custom hypercar', top: 1250, t100: 1.8, circle: 16, grip: 3, horn: [220, 277], tone: 55 },
  { name: 'Kurenai', sub: 'custom hypercar', top: 800, t100: 2.0, circle: 14, grip: 3, horn: [330, 415], tone: 62 },
  { name: 'Shirogane', sub: 'Veyron-class', top: 400, t100: 2.5, circle: 12, grip: 1.3, horn: [392, 494], tone: 48 },
  { name: 'Raijū', sub: 'GT-R-class, limited', top: 200, t100: 2.9, circle: 11.5, grip: 1.1, horn: [440, 554], tone: 70 },
  { name: 'Komorebi', sub: 'Padmini-style kaali-peeli', top: 120, t100: 25, circle: 10.5, grip: 0.65, horn: [587, 740], tone: 90 },
];
for (const c of CARS) {   // solve the launch acceleration that gives the listed 0-100 time
  c.vmax = c.top / 3.6; const power = c.top === 200 ? 1.35 : 1;   // limiter car keeps pulling until the cut
  let lo = 0.5, hi = 80;
  for (let k = 0; k < 50; k++) { const a = (lo + hi) / 2; let v = 0, t = 0; while (v < 100 / 3.6 && t < 200) { v += a * (1 - (v / (c.vmax * power)) ** 2) * 0.005; t += 0.005; } t > c.t100 ? lo = a : hi = a; }
  c.a0 = lo; c.pv = c.vmax * power;
}

/* ---------- player ---------- */
const P = { x: 0, z: 0, y: 0, h: 0, v: 0, slip: 0, car: 3, steer: 0, mesh: null };
const carMat = new THREE.MeshLambertMaterial({ vertexColors: true });
function setCar(i) {
  if (P.mesh) scene.remove(P.mesh);
  P.car = i; P.mesh = new THREE.Mesh(geom(carShape(i)), carMat); P.mesh.rotation.order = 'YXZ'; scene.add(P.mesh);
  P.v = clamp(P.v, -10, CARS[i].vmax); $('carname').textContent = CARS[i].name + ' · ' + CARS[i].sub;
}
function place(x, z) {
  const roomy = s => s.type > 0 && s.len > 14 && Math.max(N[s.a][2], N[s.b][2]) < 1;
  const p = nearestAnywhere(x, z, roomy);
  const off = p.s.one ? 0 : p.s.w / 4;
  P.h = p.ang; P.x = p.px + Math.cos(p.ang) * off; P.z = p.pz - Math.sin(p.ang) * off; P.y = p.y; P.v = 0; P.slip = 0;
  camPos.set(P.x - Math.sin(P.h) * 9, P.y + 4, P.z - Math.cos(P.h) * 9);
}
const keys = {};
let note = '', noteT = 0;
function say(t, s = 2.5) { $('msg').textContent = t; $('msg').style.display = 'block'; noteT = s; }

/* ---------- sound ---------- */
let AC, eng, engGain;
function audio() {
  if (AC) return AC.resume();
  AC = new AudioContext(); eng = AC.createOscillator(); eng.type = 'sawtooth';
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
  engGain = AC.createGain(); engGain.gain.value = 0; eng.connect(f).connect(engGain).connect(AC.destination); eng.start();
}
function beep(freqs, dur, vol = 0.09, type = 'square') {
  if (!AC) return;
  for (const f of freqs) { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, AC.currentTime); g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur); o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur); }
}
function boom() {
  if (!AC) return;
  const b = AC.createBuffer(1, AC.sampleRate, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * Math.exp(-i / 9000);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = 220; s.connect(f).connect(AC.destination); s.start();
}

/* ---------- traffic ---------- */
const KINDS = [
  { n: 'car', len: 4.2, v: 12, color: null, parts: [[1.7, .6, 4, 0, .7, 0, 0xffffff], [1.5, .55, 2.1, 0, 1.25, -.2, 0x8899aa, .75], ...wheels(.85, 1.3)] },
  { n: 'auto', len: 2.8, v: 9, color: 0xffffff, parts: [[1.35, .7, 2.6, 0, .7, 0, 0x151515], [1.3, .7, 1.7, 0, 1.4, -.3, 0x222222], [1.36, .15, 1.8, 0, 1.8, -.3, 0xf2c12e], [.25, .6, .6, 0, .3, 1.1, 0x111111], ...wheels(.65, .8, .28).slice(2)] },
  { n: 'bus', len: 11, v: 9, color: 0xffffff, parts: [[2.6, 2.6, 10.8, 0, 1.9, 0, 0xc0241c], [2.64, .9, 9.6, 0, 2.3, 0, 0x22303f], ...wheels(1.25, 3.6, .5)] },
  { n: 'bike', len: 2, v: 13, color: null, parts: [[.35, .5, 1.6, 0, .7, 0, 0xffffff], [.5, .8, .4, 0, 1.35, -.1, 0x333333], [.35, .35, .35, 0, 1.93, -.05, 0xffffff], [.18, .65, .65, 0, .33, .7, 0x111111], [.18, .65, .65, 0, .33, -.7, 0x111111]] },
];
const COUNTS = [70, 45, 10, 35], traffic = [], meshes = [], dummy = new THREE.Object3D();
KINDS.forEach((k, i) => {
  const m = new THREE.InstancedMesh(geom(k.parts), carMat, COUNTS[i]); m.frustumCulled = false; scene.add(m); meshes.push(m);
  for (let j = 0; j < COUNTS[i]; j++) {
    const t = { k, m, j, e: null, x: 0, z: 0, y: -50, h: 0, v: 0, cruise: k.v * (0.8 + rnd() * 0.5), stun: 0, honk: 0 };
    m.setColorAt(j, col.set(k.color ?? [0xffffff, 0x9aa3ad, 0x30343c, 0xb23b3b, 0x3b62b2, 0xd9d2c0][j % 6])); traffic.push(t);
  }
});
let spawnList = [], spawnAt = [1e9, 1e9];
function refreshSpawns() {
  if (hyp(P.x - spawnAt[0], P.z - spawnAt[1]) < 150) return;
  spawnAt = [P.x, P.z];
  spawnList = [...roadHash.get(P.x, P.z, 550)].filter(s => s.type > 0 && s.len > 3);
}
function respawn(t, minD) {
  for (let k = 0; k < 12 && spawnList.length; k++) {
    const s = spawnList[rnd() * spawnList.length | 0], A = N[s.a], d = hyp(A[0] - P.x, A[1] - P.z);
    if (d < minD || d > 550) continue;
    const rev = !s.one && rnd() < 0.5;
    t.e = { from: rev ? s.b : s.a, to: rev ? s.a : s.b, s }; t.d = rnd() * s.len; t.v = t.cruise; return;
  }
  t.e = null; t.y = -50;
}
function updateTraffic(dt) {
  refreshSpawns();
  const grid = new Hash(30); for (const t of traffic) if (t.e) grid.add(t.x, t.z, t.x, t.z, t);
  for (const t of traffic) {
    if (!t.e || hyp(t.x - P.x, t.z - P.z) > 650) respawn(t, t.e ? 250 : 60);
    if (t.e) {
      const fx = Math.sin(t.h), fz = Math.cos(t.h);
      let want = t.cruise;
      const look = o => { const dx = o.x - t.x, dz = o.z - t.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (ahead > 0 && ahead < 6 + t.v * 1.3 + t.k.len && side < 1.8 && Math.abs(o.y - t.y) < 2) want = Math.min(want, Math.max(0, (ahead - t.k.len - 2) * 0.8)); };
      for (const o of grid.get(t.x, t.z, 30)) if (o !== t && Math.cos(o.h - t.h) > 0) look(o);
      look(P);
      if (t.stun > 0) { t.stun -= dt; want = 0; }
      t.honk -= dt;
      if (want < 1 && t.honk < 0 && hyp(t.x - P.x, t.z - P.z) < 15 && rnd() < 0.02) { beep([500, 630], 0.25, 0.03); t.honk = 4; }
      t.v += clamp(want - t.v, -9 * dt, 3 * dt);
      t.d += t.v * dt;
      while (t.d > t.e.s.len) {
        t.d -= t.e.s.len;
        const all = out[t.e.to].filter(o => o.s.type > 0), fwd = all.filter(o => o.to !== t.e.from), c = fwd.length ? fwd : all;
        if (!c.length) { respawn(t, 120); break; }
        const n = c[rnd() * c.length | 0]; t.e = { from: t.e.to, to: n.to, s: n.s };
      }
    }
    if (t.e) {
      const A = N[t.e.from], B = N[t.e.to], f = t.d / t.e.s.len, dx = (B[0] - A[0]) / t.e.s.len, dz = (B[1] - A[1]) / t.e.s.len;
      const off = t.e.s.one ? (t.j % 3 - 1) * t.e.s.w * 0.22 : t.e.s.w * 0.25;   // keep left
      t.x = A[0] + (B[0] - A[0]) * f + dz * off; t.z = A[1] + (B[1] - A[1]) * f - dx * off; t.y = A[2] + (B[2] - A[2]) * f + 0.1;
      const th = Math.atan2(dx, dz); t.h += Math.atan2(Math.sin(th - t.h), Math.cos(th - t.h)) * Math.min(1, dt * 10);
    }
    dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.h, 0); dummy.updateMatrix(); t.m.setMatrixAt(t.j, dummy.matrix);
  }
  for (const m of meshes) m.instanceMatrix.needsUpdate = true;
}

/* ---------- trains ---------- */
function polyline(f) { const p = pairs(f), at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return { p, at, len: at[at.length - 1] }; }
function along(L, s) {
  s = clamp(s, 0, L.len); let i = 1; while (i < L.at.length - 1 && L.at[i] < s) i++;
  const a = L.p[i - 1], b = L.p[i], f = (s - L.at[i - 1]) / ((L.at[i] - L.at[i - 1]) || 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[0] - a[0], b[1] - a[1])];
}
const FAST_HALTS = ['Kurla', 'Ghatkopar', 'Vikhroli', 'Bhandup', 'Mulund'];
const trains = [];
function makeTrain(L, type, dir, start, y, cars, color, stripe, stops, vmax) {
  const g = geom([[3.2, 2.7, 20, 0, 2.5, 0, color], [3.24, .5, 20.02, 0, 2.0, 0, stripe], [3.26, .9, 17, 0, 3.0, 0, 0x1c2733], [2.6, .8, 18, 0, .7, 0, 0x222222]]);
  const list = []; for (let i = 0; i < cars; i++) { const m = new THREE.Mesh(g, carMat); scene.add(m); list.push(m); }
  trains.push({ L, type, dir, s: start, y, list, stops, vmax, v: 0, wait: 0, last: -1 });
}
M.trains.forEach(([type, f], i) => {
  const L = polyline(f), dir = i % 2 ? -1 : 1;
  const stops = M.stations.filter(s => type === 'slow' || FAST_HALTS.includes(s[0])).map(([, x, z]) => {
    let best = 1e9, at = 0; for (let s = 0; s < L.len; s += 8) { const q = along(L, s), d = hyp(q[0] - x, q[1] - z); if (d < best) { best = d; at = s; } } return at; });
  for (let n = 0; n < 2; n++) makeTrain(L, type, dir, (L.len * (n * 0.5 + i * 0.13)) % L.len, 0.1, 12, type === 'fast' ? 0xd9dde3 : 0xc7b8d8, type === 'fast' ? 0xc0241c : 0x6a2c91, stops, type === 'fast' ? 28 : 21);
});
if (M.metroPath) { const L = polyline(M.metroPath); makeTrain(L, 'metro', 1, 0, 11, Math.min(4, Math.floor(L.len / 40)), 0xeeeeee, 0x1478c8, [0], 18); }
function updateTrains(dt) {
  for (const t of trains) {
    if (t.wait > 0) t.wait -= dt;
    else {
      let brake = 1e9, idx = -1;
      t.stops.forEach((s, i) => { const mid = s + t.dir * t.list.length * 10, d = (mid - t.s) * t.dir; if (i !== t.last && d >= -2 && d < brake) { brake = d; idx = i; } });
      const want = Math.min(t.vmax, Math.sqrt(2 * 0.8 * Math.max(0, brake)) + 0.6);
      t.v += clamp(want - t.v, -1.2 * dt, 0.8 * dt); t.s += t.dir * t.v * dt;
      if (idx >= 0 && brake < 2.5 && t.v < 3) { t.wait = 15; t.v = 0; t.last = idx; }
      if (t.s > t.L.len + 250) { t.s = 0; t.last = -1; } if (t.s < -250) { t.s = t.L.len; t.last = -1; }
    }
    t.list.forEach((m, i) => { const s = t.s - t.dir * i * 20.6; const [x, z, h] = along(t.L, s); m.visible = s > 0 && s < t.L.len; m.position.set(x, t.y, z); m.rotation.y = h; });
  }
}

/* ---------- parking, no-parking zones, landmarks ---------- */
const bays = [], noPark = [], parked = [];
function parkingAt(x, z, label, n = 6) {
  const p = nearestAnywhere(x, z, s => s.type === 1 && s.len > 20 && Math.max(N[s.a][2], N[s.b][2]) < 1) || nearestAnywhere(x, z);
  const fx = Math.sin(p.ang), fz = Math.cos(p.ang), side = p.s.w / 2 + 1.6;
  for (let i = 0; i < n; i++) {
    const k = (i - (n - 1) / 2) * 6.2, bx = p.px + fx * k + fz * side, bz = p.pz + fz * k - fx * side;
    box(bx, 0.02, bz, 2.8, 0.04, 5.8, p.ang, 0xf0f0f0); box(bx, 0.03, bz, 2.55, 0.05, 5.55, p.ang, 0x394b63);
    const full = rnd() < 0.6 && i !== 2; bays.push({ x: bx, z: bz, a: p.ang, full });
    if (full) { const c = [0xb23b3b, 0xd9d2c0, 0x30343c, 0x3b62b2][i % 4]; box(bx, 0.35, bz, 1.7, 0.6, 3.9, p.ang, c); box(bx, 0.95, bz, 1.5, 0.5, 2, p.ang, 0x1a2430); parked.push({ x: bx, z: bz, a: p.ang }); }
  }
  sign('P  ' + label, p.px - fz * (p.s.w / 2 + 2), 3.4, p.pz + fx * (p.s.w / 2 + 2), p.ang, '#1457b8', '#fff', 6);
}
for (const [name, x, z] of M.stations) {
  parkingAt(x - 70, z + 30, name);
  const p = nearestAnywhere(x + 70, z, s => s.type > 0 && Math.max(N[s.a][2], N[s.b][2]) < 1);
  noPark.push([p.px, p.pz]); sign('NO PARKING', p.px + Math.cos(p.ang) * (p.s.w / 2 + 1.5), 3, p.pz - Math.sin(p.ang) * (p.s.w / 2 + 1.5), p.ang, '#c62828', '#fff', 4);
}
parkingAt(M.college[0], M.college[1], 'COLLEGE', 8);
{   // start on a proper main road
  const clear = s => {   // open road ahead: no building close to the next 90 m
    const A = N[s.a], B = N[s.b], dx = (B[0] - A[0]) / s.len, dz = (B[1] - A[1]) / s.len;
    for (let k = -10; k <= 90; k += 5) {
      const x = A[0] + dx * k, z = A[1] + dz * k;
      if (!nearest(x, z, 0, 8, 1)) return false;
      for (const [a, b] of wallHash.get(x, z, 9)) { const ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); if (hyp(x - a[0] - ex * t, z - a[1] - ez * t) < 9) return false; }
    }
    return true;
  };
  const p = nearestAnywhere(M.start[0], M.start[1], s => s.type === 2 && s.len > 25 && Math.max(N[s.a][2], N[s.b][2]) < 1 && clear(s));
  M.start = [p.px, p.pz];
}
parkingAt(M.start[0] + 40, M.start[1] + 40, 'MULUND WEST');
{
  const p = nearestAnywhere(M.college[0], M.college[1], s => s.len > 8);
  sign('KJ SOMAIYA · VIDYAVIHAR', p.px + Math.cos(p.ang) * (p.s.w / 2 + 3), 6, p.pz - Math.sin(p.ang) * (p.s.w / 2 + 3), p.ang, '#7a1f1f', '#fff', 14);
}
flush();

/* ---------- route to college ---------- */
let guide = false, route = null, routeMesh = null, routeT = 0, goal;
goal = nearestAnywhere(M.college[0], M.college[1], s => s.type > 0);
function findRoute() {
  const start = nearest(P.x, P.z, P.y, 80, 4) || nearestAnywhere(P.x, P.z);
  const D = new Map(), prev = new Map(), heap = [];
  const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[i], heap[k]] = [heap[k], heap[i]]; i = k; } } return top; };
  for (const n of start.s.one ? [start.s.b] : [start.s.a, start.s.b]) { D.set(n, hyp(N[n][0] - P.x, N[n][1] - P.z)); push(D.get(n), n); }
  const end = goal.s.a; let found = false;
  while (heap.length) {
    const [d, n] = pop(); if (n === end) { found = true; break; } if (d > D.get(n)) continue;
    for (const o of out[n]) { const nd = d + o.s.len * (o.s.type === 2 ? 1 : 1.3); if (nd < (D.get(o.to) ?? 1e18)) { D.set(o.to, nd); prev.set(o.to, n); push(nd, o.to); } }
  }
  if (routeMesh) { scene.remove(routeMesh); routeMesh.geometry.dispose(); routeMesh = null; }
  route = null; if (!found) return say('No route from here');
  const path = [end]; while (prev.has(path[0])) path.unshift(prev.get(path[0]));
  route = path.map(n => N[n]);
  const v = [];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], l = hyp(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l * 0.7, nz = -(b[0] - a[0]) / l * 0.7, ya = a[2] + 0.35, yb = b[2] + 0.35;
    v.push(a[0] - nx, ya, a[1] - nz, a[0] + nx, ya, a[1] + nz, b[0] + nx, yb, b[1] + nz, a[0] - nx, ya, a[1] - nz, b[0] + nx, yb, b[1] + nz, b[0] - nx, yb, b[1] - nz);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  routeMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x22d3ff, transparent: true, opacity: 0.65, side: THREE.DoubleSide })); scene.add(routeMesh);
}

/* ---------- driving physics ---------- */
let fines = false, wallet = 5000, idle = 0, boomed = false;
function drive(dt) {
  const c = CARS[P.car], grip = c.grip * 9.81;
  const gas = keys.KeyW || keys.ArrowUp, back = keys.KeyS || keys.ArrowDown, hb = keys.Space;
  const steerIn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
  P.steer += clamp(steerIn - P.steer, -dt * 5, dt * 5);
  if (gas) P.v += (P.v < -0.3 ? grip : c.a0 * Math.max(0, 1 - (P.v / c.pv) ** 2)) * dt;
  if (back) { if (P.v > 0.3) P.v = Math.max(0, P.v - grip * dt); else P.v -= 4 * dt; }
  if (!gas && !back) P.v -= Math.sign(P.v) * Math.min(Math.abs(P.v), (0.4 + 0.00012 * P.v * P.v) * dt);
  if (hb) P.v -= Math.sign(P.v) * Math.min(Math.abs(P.v), grip * 0.55 * dt);
  P.v = clamp(P.v, -8, c.vmax);
  // yaw: tightest circle at low speed, grip-limited at high speed
  const curv = Math.min(2 / c.circle, grip / Math.max(1, P.v * P.v));
  const yaw = P.steer * curv * P.v * (hb ? 1.7 : 1);
  P.h += yaw * dt; if (hb && Math.abs(P.v) > 8) P.slip = clamp(P.slip - yaw * dt * 0.6, -0.7, 0.7); else P.slip *= Math.exp(-dt * 4);
  const dist = P.v * dt, steps = Math.max(1, Math.ceil(Math.abs(dist) / 1.5));
  for (let i = 0; i < steps; i++) step(dist / steps);
  const kmh = Math.abs(P.v) * 3.6;
  if (kmh > 1225 && !boomed) { boom(); say('SONIC BOOM'); boomed = true; } if (kmh < 1150) boomed = false;
}
function step(d) {
  const a = P.h + P.slip; let x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d;
  const p = nearest(x, z, P.y, 20, 2.5);
  if (p && p.d <= p.s.w / 2 + 1) P.y = p.y;
  else if (P.y > 1.2) {          // railing on flyovers
    if (p) { const k = (p.s.w / 2) / p.d; x = p.px + (x - p.px) * k; z = p.pz + (z - p.pz) * k; P.y = p.y; P.v *= 0.995; } else P.y = 0;
  } else P.y *= 0.8;
  const onRoad = p && p.d <= p.s.w / 2 + 0.5;
  if (!onRoad && P.y < 1.2) for (const [A, B] of wallHash.get(x, z, 3)) {
    const dx = B[0] - A[0], dz = B[1] - A[1], l2 = dx * dx + dz * dz || 1, t = clamp(((x - A[0]) * dx + (z - A[1]) * dz) / l2, 0, 1);
    const qx = x - A[0] - dx * t, qz = z - A[1] - dz * t, q = hyp(qx, qz);
    if (q < 1.3) { if (q > 0.01) { x += qx / q * (1.3 - q); z += qz / q * (1.3 - q); } if (Math.abs(P.v) > 8) beep([70], 0.2, 0.2, 'sawtooth'); P.v *= 0.6; }
  }
  for (const list of [parked, traffic]) for (const o of list) {
    if (list === traffic && (!o.e || Math.abs(o.y - P.y) > 2)) continue;
    const dx = x - o.x, dz = z - o.z, q = hyp(dx, dz), r = list === traffic ? 1.5 + o.k.len * 0.3 : 2.2;
    if (q < r && q > 0.01) { x = o.x + dx / q * r; z = o.z + dz / q * r; if (Math.abs(P.v) > 4) { beep([90], 0.15, 0.15, 'sawtooth'); if (list === traffic) o.stun = 3; if (fines) { wallet -= 200; say('Crash! ₹200'); } } P.v *= 0.5; }
  }
  if (!insidePoly(x, z)) { P.v *= -0.3; say('Edge of your map outline'); return; }
  P.x = x; P.z = z;
}
function insidePoly(x, z) {
  let c = false; const Q = M.poly;
  for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) if ((Q[i][1] > z) !== (Q[j][1] > z) && x < (Q[j][0] - Q[i][0]) * (z - Q[i][1]) / (Q[j][1] - Q[i][1]) + Q[i][0]) c = !c;
  return c;
}
function parking(dt) {
  if (Math.abs(P.v) < 0.5) idle += dt; else idle = 0;
  if (fines && idle > 8 && noPark.some(([x, z]) => hyp(P.x - x, P.z - z) < 30)) { wallet -= 500; idle = 0; place(P.x + 150, P.z + 150); say('TOWED! ₹500 fine', 4); beep([200, 150], 1); }
}
function tryPark() {
  if (Math.abs(P.v) > 0.5) return say('Stop first, then press P');
  const b = bays.find(b => !b.full && hyp(P.x - b.x, P.z - b.z) < 3);
  if (!b) return say('Not inside a free bay (look for a blue P sign)');
  const off = Math.abs(Math.asin(Math.sin(P.h - b.a))) * 57.3, d = hyp(P.x - b.x, P.z - b.z);
  const score = Math.round(clamp(100 - off * 2 - d * 18, 0, 100));
  say(score > 75 ? `Parked! ${score}/100. Clean.` : `${score}/100. The watchman is judging you.`, 3.5);
}

/* ---------- input ---------- */
let camMode = 0, night = false, bigMap = false, atCollege = false, started = false;
const menu = $('menu');
CARS.forEach((c, i) => {
  const b = document.createElement('button'); b.textContent = `${i + 1}. ${c.name} · ${c.sub} · ${c.top} km/h · 0–100 in ${c.t100} s`;
  b.onclick = () => { setCar(i); menu.style.display = 'none'; started = true; audio(); b.blur(); }; $('cars').appendChild(b);
});
function setNight(on) {
  night = on; sky.set(on ? 0x070b1a : 0xa9cbe8); hemi.intensity = on ? 0.35 : 0.75; sun.intensity = on ? 0.08 : 0.7; hemi.color.set(on ? 0x6677bb : 0xdfefff);
}
const lamp = new THREE.PointLight(0xfff0c0, 0, 60, 1.5); scene.add(lamp);
addEventListener('keydown', e => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  keys[e.code] = true; if (e.repeat) return; audio();
  const n = +e.key; if (n >= 1 && n <= 5) { setCar(n - 1); menu.style.display = 'none'; started = true; }
  if (e.code === 'Escape') menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
  if (e.code === 'KeyH') { beep(CARS[P.car].horn, 0.5); for (const t of traffic) { const dx = t.x - P.x, dz = t.z - P.z; if (dx * Math.sin(P.h) + dz * Math.cos(P.h) > 0 && hyp(dx, dz) < 30) t.cruise = Math.min(t.k.v * 1.8, t.cruise + 3); } }
  if (e.code === 'KeyC') camMode = (camMode + 1) % 3;
  if (e.code === 'KeyN') setNight(!night);
  if (e.code === 'KeyM') { bigMap = !bigMap; const s = bigMap ? Math.min(innerWidth, innerHeight) - 30 : 240; $('map').width = $('map').height = s; }
  if (e.code === 'KeyG') { guide = !guide; if (guide) { findRoute(); say('Guide to college on'); } else { if (routeMesh) scene.remove(routeMesh); routeMesh = null; route = null; say('Guide off'); } }
  if (e.code === 'KeyT') { atCollege = !atCollege; const q = atCollege ? M.college : M.start; place(q[0], q[1]); say(atCollege ? 'Vidyavihar' : 'Mulund West'); }
  if (e.code === 'KeyR') place(P.x, P.z);
  if (e.code === 'KeyP') tryPark();
  if (e.code === 'KeyF') { fines = !fines; say(fines ? 'Fines and towing ON' : 'Fines and towing OFF'); }
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

/* ---------- minimap ---------- */
const base = document.createElement('canvas'); base.width = base.height = 3000;
const bx = x => (x + 11000) * 0.125, bz = z => (z + 9500) * 0.125;
{
  const g = base.getContext('2d'); g.fillStyle = '#20252f'; g.fillRect(0, 0, 3000, 3000);
  g.beginPath(); M.poly.forEach(([x, z], i) => i ? g.lineTo(bx(x), bz(z)) : g.moveTo(bx(x), bz(z))); g.closePath(); g.fillStyle = '#343b48'; g.fill();
  for (const s of segs) { if (s.type === 0) continue; g.strokeStyle = s.type === 2 ? '#ffd166' : '#8b93a5'; g.lineWidth = s.type === 2 ? 2.2 : 1; g.beginPath(); g.moveTo(bx(N[s.a][0]), bz(N[s.a][1])); g.lineTo(bx(N[s.b][0]), bz(N[s.b][1])); g.stroke(); }
}
function minimap() {
  const cv = $('map'), g = cv.getContext('2d'), S = cv.width;
  const span = bigMap ? 2100 : 240, cx = bigMap ? bx(0) : bx(P.x), cz = bigMap ? bz(0) : bz(P.z), k = S / span;
  const X = x => (bx(x) - cx) * k + S / 2, Z = z => (bz(z) - cz) * k + S / 2;
  g.fillStyle = '#20252f'; g.fillRect(0, 0, S, S);
  g.setTransform(k, 0, 0, k, S / 2 - cx * k, S / 2 - cz * k); g.drawImage(base, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
  if (route) { g.strokeStyle = '#22d3ff'; g.lineWidth = 3; g.beginPath(); route.forEach((p, i) => i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1]))); g.stroke(); }
  g.fillStyle = '#ff5c5c'; g.font = '13px sans-serif';
  g.fillRect(X(M.college[0]) - 4, Z(M.college[1]) - 4, 8, 8); g.fillText('College', X(M.college[0]) + 6, Z(M.college[1]));
  for (const [n, x, z] of M.stations) { g.fillStyle = '#fff'; g.fillRect(X(x) - 2, Z(z) - 2, 4, 4); if (bigMap) g.fillText(n, X(x) + 5, Z(z) + 4); }
  g.save(); g.translate(X(P.x), Z(P.z)); g.rotate(Math.PI - P.h); g.fillStyle = '#3dff8b'; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(-6, 7); g.fill(); g.restore();
}

/* ---------- loop ---------- */
const camPos = new V3();
setCar(3); place(M.start[0], M.start[1]);
let last = performance.now(), hud = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const run = menu.style.display === 'none';
  if (run) { drive(dt); parking(dt); updateTrains(dt); }
  updateTraffic(run ? dt : 0);
  P.mesh.position.set(P.x, P.y + 0.08, P.z); P.mesh.rotation.y = P.h;
  const sp = Math.abs(P.v), fx = Math.sin(P.h), fz = Math.cos(P.h);
  if (camMode === 1) { cam.position.set(P.x + fx * 0.6, P.y + 1.7, P.z + fz * 0.6); cam.lookAt(P.x + fx * 20, P.y + 1.4, P.z + fz * 20); }
  else {
    const back = camMode === 2 ? 1 : 9 + Math.min(5, sp * 0.03), up = camMode === 2 ? 130 + sp : 3.6;
    const want = new V3(P.x - fx * back, P.y + up, P.z - fz * back);
    camPos.lerp(want, 1 - Math.exp(-dt * 8));
    const lag = camPos.distanceTo(want); if (lag > 6) camPos.lerp(want, 1 - 6 / lag);
    cam.position.copy(camPos); cam.lookAt(P.x + fx * 4, P.y + 1.2, P.z + fz * 4);
  }
  cam.fov = 68 + Math.min(28, sp * 0.08); cam.updateProjectionMatrix();
  lamp.intensity = night ? 1.6 : 0; lamp.position.set(P.x + fx * 8, P.y + 4, P.z + fz * 8);
  if (eng) { const g = Math.floor(sp / 22), rpm = sp / 22 - g; eng.frequency.value = CARS[P.car].tone * (1 + rpm * 1.6 + g * 0.12); engGain.gain.value = run ? 0.045 + Math.min(0.03, sp * 0.0004) : 0; }
  if (noteT > 0 && (noteT -= dt) <= 0) $('msg').style.display = 'none';
  if (guide && (routeT -= dt) <= 0) { routeT = 2; if (!route || !route.some(p => hyp(p[0] - P.x, p[1] - P.z) < 60)) findRoute(); }
  if ((hud += dt) > 0.08) {
    hud = 0; $('kmh').textContent = Math.round(sp * 3.6);
    const here = nearest(P.x, P.z, P.y, 25, 3), dc = hyp(P.x - goal.px, P.z - goal.pz);
    $('info').innerHTML = `<b>${(here && M.names[here.s.name]) || 'Unnamed road'}</b><br>College: ${dc < 80 ? 'you made it!' : (dc / 1000).toFixed(1) + ' km'}${fines ? '<br>Wallet: ₹' + wallet : ''}<br><small>Esc for controls</small>`;
    minimap();
  }
  R.render(scene, cam);
}
R.setAnimationLoop(frame);
window.DBG = { P, traffic, trains, CARS, keys, place, findRoute, get route() { return route; }, drive, updateTrains, start() { menu.style.display = 'none'; }, R };
