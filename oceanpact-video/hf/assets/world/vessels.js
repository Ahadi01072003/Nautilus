// Navios da frota OceanPact, modelados a partir das fotos enviadas.
// Eixos locais: x = proa (+x vante), y = cima (y = 0 linha d'água, quilha ≈ −4,5), z = través (+z boreste).
// Casco gerado por seções (bojo, alargamento da proa, tosado, X-BOW / proa lançada, popa de espelho),
// superestrutura em conveses escalonados com chanfros, passadiço com vidro inclinado, mastros, heliponto,
// guindastes e equipamentos de convés. As peças são mescladas por material (poucas chamadas de desenho) e
// as repetidas (balaústres, vigias, pneus, balsas) são instanciadas. Só os volumes principais geram arestas
// para o look "blueprint" (o resto leva userData.noEdges).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './kit.js';

const PI = Math.PI, HP = PI / 2, TAU = 2 * PI;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = V3(), _s = V3(), UPV = V3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const levels = (a, b, d, extra = []) => { const o = [...extra]; for (let y = a; y <= b + 1e-6; y += d) if (extra.every(e => Math.abs(e - y) > 0.12)) o.push(+y.toFixed(4)); return o.sort((p, q) => p - q); };

// ---------- geometria básica ----------
function xf(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _q.setFromEuler(_e.set(rx, ry, rz)); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); return g.applyMatrix4(_m);
}
const gBox = (w, h, d, x, y, z, rx, ry, rz) => xf(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
const gCyl = (rt, rb, h, seg, x, y, z, rx, ry, rz, open = false) => xf(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), x, y, z, rx, ry, rz);
const gSph = (r, x, y, z, ws = 14, hs = 9, thLen = PI) => xf(new THREE.SphereGeometry(r, ws, hs, 0, TAU, 0, thLen), x, y, z);
// cilindro entre dois pontos (tubos, escoras, cabos)
function gRod(a, b, r, seg = 6, open = true, r2 = r) {
  const A = V3(...a), D = V3(...b).sub(A), L = D.length();
  const g = new THREE.CylinderGeometry(r2, r, L, seg, 1, open); g.translate(0, L / 2, 0);
  _q.setFromUnitVectors(UPV, D.normalize()); _m.compose(A, _q, _s.set(1, 1, 1)); return g.applyMatrix4(_m);
}
// viga retangular (opcionalmente afunilada) de a até b; h segue o vetor "up"
function gBeam(a, b, w, h, up = [0, 1, 0], taper = null) {
  const A = V3(...a), X = V3(...b).sub(A), L = X.length(); X.normalize();
  const Y = V3(...up); Y.addScaledVector(X, -Y.dot(X)); if (Y.lengthSq() < 1e-8) { Y.set(1, 0, 0); Y.addScaledVector(X, -X.x); } Y.normalize();
  const Z = V3().crossVectors(X, Y);
  const g = new THREE.BoxGeometry(L, h, w); g.translate(L / 2, 0, 0);
  if (taper) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getX(i) / L; p.setY(i, p.getY(i) * lerp(1, taper[1] / h, t)); p.setZ(i, p.getZ(i) * lerp(1, taper[0] / w, t)); } g.computeVertexNormals(); }
  _m.makeBasis(X, Y, Z).setPosition(A); return g.applyMatrix4(_m);
}
const gTube = (pts, r, seg = 8, tseg = 12) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V3(...p))), tseg, r, seg, false);
const at4 = (g, M4, dz = 0) => { if (dz) g.translate(0, 0, dz); return g.applyMatrix4(M4); };
// prisma entre duas plantas (mesma contagem de vértices) — faces planas, orientação corrigida para fora
function gPrism(pb, y0, pt, y1, top = true, bottom = false) {
  const n = pb.length, pos = []; let cx = 0, cz = 0; pb.forEach(p => { cx += p[0]; cz += p[1]; }); cx /= n; cz /= n;
  const tri = (a, b, c, o) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * o[0] + ny * o[1] + nz * o[2] < 0) pos.push(...a, ...c, ...b); else pos.push(...a, ...b, ...c);
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = [pb[i][0], y0, pb[i][1]], b = [pb[j][0], y0, pb[j][1]], c = [pt[j][0], y1, pt[j][1]], d = [pt[i][0], y1, pt[i][1]];
    if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 1e-5 && Math.hypot(c[0] - d[0], c[2] - d[2]) < 1e-5) continue;
    const o = [(pb[i][0] + pb[j][0]) / 2 - cx, 0, (pb[i][1] + pb[j][1]) / 2 - cz];
    tri(a, b, c, o); tri(a, c, d, o);
  }
  const cap = (p, y, s) => THREE.ShapeUtils.triangulateShape(p.map(q => new THREE.Vector2(q[0], q[1])), []).forEach(([i, j, k]) => tri([p[i][0], y, p[i][1]], [p[j][0], y, p[j][1]], [p[k][0], y, p[k][1]], [0, s, 0]));
  if (top) cap(pt, y1, 1); if (bottom) cap(pb, y0, -1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
// superfície suave por anéis fechados (casco de baleeira, carenagens), extremidades fechadas em leque
function gLoftRings(rings) {
  const R = rings[0].length, pos = [], idx = [];
  rings.forEach(r => r.forEach(p => pos.push(...p)));
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < R; k++) { const a = i * R + k, b = i * R + (k + 1) % R, c = a + R, d = b + R; idx.push(a, b, c, b, d, c); }
  [0, rings.length - 1].forEach((i, e) => {
    const c0 = pos.length / 3, ctr = rings[i].reduce((s, p) => [s[0] + p[0] / R, s[1] + p[1] / R, s[2] + p[2] / R], [0, 0, 0]); pos.push(...ctr);
    const b0 = pos.length / 3; rings[i].forEach(p => pos.push(...p));
    for (let k = 0; k < R; k++) e ? idx.push(c0, b0 + k, b0 + (k + 1) % R) : idx.push(c0, b0 + (k + 1) % R, b0 + k);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function cleanGeo(g) {
  for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.index) { const n = g.attributes.position.count, a = []; for (let i = 0; i < n; i++) a.push(i); g.setIndex(a); }
  return g;
}

// ---------- acumulador: mescla por material, instancia repetições ----------
class Parts {
  constructor() { this.b = new Map(); this.i = new Map(); }
  add(mat, g, o = {}) {
    if (!g) return; if (Array.isArray(g)) { g.forEach(x => this.add(mat, x, o)); return; }
    const k = mat.uuid + (o.edges ? '|e' : '') + (o.cast === false ? '|n' : '');
    if (!this.b.has(k)) this.b.set(k, { mat, edges: !!o.edges, cast: o.cast !== false, list: [] });
    this.b.get(k).list.push(cleanGeo(g));
  }
  line(pts, w = [0, 0.02, 0]) { (this.l || (this.l = [])).push({ pts, w }); }   // traço só para as arestas "blueprint"
  loop(pts) { (this.l || (this.l = [])).push({ pts, loop: true }); }              // contorno plano fechado (uma linha só)
  inst(key, geo, mat, m4, o = {}) {
    const k = key + mat.uuid;
    if (!this.i.has(k)) this.i.set(k, { geo, mat, cast: o.cast !== false, list: [] });
    this.i.get(k).list.push(m4.clone());
  }
  build(group) {
    this.b.forEach(B => {
      const mesh = new THREE.Mesh(mergeGeometries(B.list, false), B.mat);
      mesh.castShadow = B.cast; mesh.receiveShadow = true; mesh.userData.noEdges = !B.edges; group.add(mesh);
    });
    this.i.forEach(I => {
      const im = new THREE.InstancedMesh(I.geo, I.mat, I.list.length); I.list.forEach((m, k) => im.setMatrixAt(k, m));
      im.castShadow = I.cast; im.receiveShadow = true; im.userData.noEdges = true; im.computeBoundingSphere(); group.add(im);
    });
    if (this.l) {   // fitas invisíveis: não são desenhadas no look realista, só alimentam K.edgesOf (linhas do desenho técnico)
      const pos = [], idx = [];
      this.l.forEach(({ pts, w, loop }) => {
        const b = pos.length / 3, n = pts.length; pts.forEach(p => pos.push(...p));
        if (loop) { for (let i = 1; i < n - 1; i++) idx.push(b, b + i, b + i + 1); return; }   // leque plano: só o contorno vira aresta
        pts.forEach(p => pos.push(p[0] + w[0], p[1] + w[1], p[2] + w[2])); for (let i = 0; i < n - 1; i++) idx.push(b + i, b + i + 1, b + n + i + 1, b + i, b + n + i + 1, b + n + i);
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, K.mat(0x000000, { rough: 1 })); m.visible = false; m.castShadow = false; m.userData.drawLines = true; group.add(m);
    }
    return group;
  }
}
const E = { edges: true }, NS = { cast: false };
const T4 = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));

// ---------- casco por seções ----------
// D: B2 (meia-boca), xa (espelho), xf (proa), ym (altura do ponto mais avante da roda), stem(y) (perfil da roda),
//    entry(y) -> [x início do afinamento, a, b] (forma da linha d'água em cada altura), aft(x,y) (afinamento da popa),
//    keel(x), bilge(x) (raio do bojo), sheer(x, sd) (topo do costado; sd escolhe o lado de um degrau), edgeR(x, sd) (raio
//    do canto do convés), boot (linha da pintura vermelha), levels (alturas das linhas d'água), spacing(x), breaks (degraus), rake
function hullDef(D) {
  const zs = (x, y) => {
    const xs = D.stem(y), [x0, a, b] = D.entry(y);
    let k = 1;
    if (x > x0) { const t = (x - x0) / Math.max(1e-3, xs - x0); k = t >= 1 ? 0 : Math.pow(1 - Math.pow(t, a), 1 / b); }
    return D.B2 * k * (D.aft ? D.aft(x, y) : 1);
  };
  const ylo = x => { if (D.stem(D.y0) >= x) return -1e9; let lo = D.y0, hi = D.ym; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (D.stem(m) >= x) hi = m; else lo = m; } return hi; };
  const yhi = x => { if (D.stem(D.ytop) >= x) return 1e9; let lo = D.ym, hi = D.ytop; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (D.stem(m) >= x) lo = m; else hi = m; } return lo; };
  const top = (x, sd = 0) => Math.min(D.sheer(x, sd), yhi(x));
  const keelAt = x => Math.max(D.keel(x), ylo(x));
  const edge = (x, sd = 0) => { const xe = D.stem(D.sheer(x, sd)); return D.edgeR(x, sd) * sstep(xe, xe - 2.5, x); };
  // meia seção (boreste), da quilha (z=0) ao canto do convés: fundo chato, bojo, linhas d'água, canto arredondado
  const section = (x, sd = 0) => {
    const yt = top(x, sd), yk = Math.min(keelAt(x), yt);
    const r = Math.min(edge(x, sd), (yt - yk) * 0.3), R = Math.max(0.02, Math.min(D.bilge(x), (yt - yk) * 0.35));
    const yb = Math.min(yk + R, yt - r), A = zs(x, yb), Rh = Math.min(R, A), out = [];
    for (let k = 0; k < 3; k++) out.push([(A - Rh) * k / 3, yk]);
    for (let j = 0; j <= 6; j++) { const f = j / 6 * HP; out.push([A - Rh + Rh * Math.sin(f), yb - (yb - yk) * Math.cos(f)]); }
    for (const h of D.levels) { const y = clamp(h, yb, yt - r); out.push([zs(x, y), y]); }
    const ze = zs(x, yt - r);
    for (let j = 1; j <= 5; j++) { const t = j / 5 * HP; out.push([Math.max(0, ze - r + r * Math.cos(t)), yt - r + r * Math.sin(t)]); }
    return out;
  };
  const xs = []; for (let x = D.xa; x < D.xf - 1e-6; x += D.spacing(x)) xs.push(x); xs.push(D.xf);
  const st = [];
  xs.forEach(x => { if (!(D.breaks || []).some(b => Math.abs(b - x) < 0.3)) st.push({ x, sd: 0 }); });
  (D.breaks || []).forEach(b => st.push({ x: b, sd: -1 }, { x: b, sd: 1 }));
  st.sort((p, q) => p.x - q.x || p.sd - q.sd);
  // fim do convés na proa (onde a roda alcança o tosado)
  let lo = 0, hi = D.xf; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (D.stem(D.sheer(m)) > m) lo = m; else hi = m; }
  const deckW = x => Math.max(0, zs(x, top(x) - edge(x)) - edge(x));
  return { ...D, zs, top, keelAt, edge, section, st, deckEnd: lo, deckW };
}
const fullPoly = h => [...h, ...h.slice(1).reverse().map(([z, y]) => [-z, y])];
function clipY(poly, yc, above) {
  const out = [], n = poly.length, ins = p => above ? p[1] >= yc - 1e-7 : p[1] <= yc + 1e-7;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], ia = ins(a), ib = ins(b);
    if (ia) out.push(a);
    if (ia !== ib) { const t = (yc - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, yc]); }
  }
  return out;
}
const dedupe2 = (p, e = 2e-4) => { const o = []; p.forEach(q => { const l = o[o.length - 1]; if (!l || Math.abs(l[0] - q[0]) + Math.abs(l[1] - q[1]) > e) o.push(q); }); while (o.length > 2 && Math.abs(o[0][0] - o[o.length - 1][0]) + Math.abs(o[0][1] - o[o.length - 1][1]) <= e) o.pop(); return o; };
// face plana num plano transversal (espelho de popa, degraus do casco); poly em (z, y)
function gPlaneFace(poly, xOf, facing) {
  const p = dedupe2(poly); if (p.length < 3) return null;
  const pos = [];
  THREE.ShapeUtils.triangulateShape(p.map(q => new THREE.Vector2(q[0], q[1])), []).forEach(([a, b, c]) => {
    const A = [xOf(p[a][1]), p[a][1], p[a][0]], B = [xOf(p[b][1]), p[b][1], p[b][0]], C = [xOf(p[c][1]), p[c][1], p[c][0]];
    const nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
    if (nx * facing < 0) pos.push(...A, ...C, ...B); else pos.push(...A, ...B, ...C);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function hullMesh(H, mTop, mBoot) {
  const rows = H.st.map(s => H.section(s.x, s.sd)), M = rows[0].length, W = 2 * M - 1, pos = [];
  H.st.forEach((s, i) => {
    const h = rows[i], yt = h[h.length - 1][1], rk = y => (i === 0 && H.rake) ? H.rake * (yt - y) : 0;
    for (let k = M - 1; k >= 1; k--) pos.push(s.x + rk(h[k][1]), h[k][1], -h[k][0]);
    for (let k = 0; k < M; k++) pos.push(s.x + rk(h[k][1]), h[k][1], h[k][0]);
  });
  const top = [], bot = [];
  for (let i = 0; i < H.st.length - 1; i++) {
    if (H.st[i].sd === -1 && H.st[i + 1].sd === 1) continue;   // degrau: as duas cópias da estação não se ligam
    for (let k = 0; k < W - 1; k++) {
      const a = i * W + k, b = a + 1, c = a + W, d = c + 1, yc = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1] + pos[d * 3 + 1]) / 4;
      (yc < H.boot ? bot : top).push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([...top, ...bot]); g.addGroup(0, top.length, 0); g.addGroup(top.length, bot.length, 1); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, [mTop, mBoot]); mesh.castShadow = true; mesh.receiveShadow = true;
  // espelho de popa (com caimento) em duas cores
  const h0 = rows[0], yt0 = h0[h0.length - 1][1], poly = fullPoly(h0), xOf = y => H.xa + (H.rake || 0) * (yt0 - y);
  return { mesh, transomTop: gPlaneFace(clipY(poly, H.boot, true), xOf, -1), transomBot: gPlaneFace(clipY(poly, H.boot, false), xOf, -1), xOf };
}
// face do degrau do costado no ponto de quebra x (parte alta acima de yMin)
function stepFace(H, x, yMin) {
  const a = H.section(x, -1), b = H.section(x, 1), hiFwd = b[b.length - 1][1] > a[a.length - 1][1];
  return gPlaneFace(clipY(fullPoly(hiFwd ? b : a), yMin, true), () => x, hiFwd ? -1 : 1);
}
// convés: faixa transversal por estação, com abaulamento
function gDeck(H, x0, x1, yf, wf, camber = 0, nz = 6) {
  const X = [x0, ...H.st.map(s => s.x).filter(x => x > x0 + 0.08 && x < x1 - 0.08), x1], pos = [], idx = [];
  X.forEach(x => { const y = yf(x), w = Math.max(0, wf(x)); for (let k = 0; k <= nz; k++) { const u = k / nz * 2 - 1; pos.push(x, y + camber * (1 - u * u), u * w); } });
  for (let i = 0; i < X.length - 1; i++) for (let k = 0; k < nz; k++) { const a = i * (nz + 1) + k, b = a + 1, c = a + nz + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// remendo que acompanha o costado (faixas pintadas, decalques); u segue o sentido de leitura do lado
function hullPatch(H, x0, x1, y0, y1, side, off = 0.03, nx = 16, ny = 3, inner = false, uvm = null) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny, x = side > 0 ? lerp(x0, x1, u) : lerp(x1, x0, u), y = lerp(typeof y0 === 'function' ? y0(x) : y0, typeof y1 === 'function' ? y1(x) : y1, v);
    pos.push(x, y, side * (H.zs(x, y) + off)); uvm ? uv.push(side * x / uvm[0], y / uvm[1]) : uv.push(u, v);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; inner ? idx.push(a, d, b, a, c, d) : idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// referencial sobre o costado: z local = normal para fora, y local = para cima, x local = sentido de leitura
function hullFrame(H, x, y, side, off = 0) {
  const e = 0.05, z = H.zs(x, y), zx = (H.zs(x + e, y) - H.zs(x - e, y)) / (2 * e), zy = (H.zs(x, y + e) - H.zs(x, y - e)) / (2 * e);
  const N = V3(-zx, -zy, side).normalize(), X = V3(side, 0, zx).normalize(); X.addScaledVector(N, -X.dot(N)).normalize();
  const Y = V3().crossVectors(N, X);
  return new THREE.Matrix4().makeBasis(X, Y, N).setPosition(V3(x, y, side * z).addScaledVector(N, off));
}

// ---------- texturas de lona (canvas) ----------
const TEX = {};
const FONT = '"Montserrat","Inter","Helvetica Neue",Arial,sans-serif';
function cTex(key, w, h, draw, repeat = false) {
  if (TEX[key]) return TEX[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (TEX[key] = t);
}
function textTex(text, { weight = 700, color = '#ffffff', spacing = 0.06 } = {}) {
  const key = 'txt|' + text + weight + color + spacing;
  if (TEX[key]) return TEX[key];
  const Hh = 128, c = document.createElement('canvas'), x = c.getContext('2d'), font = `${weight} ${Math.round(Hh * 0.74)}px ${FONT}`;
  x.font = font; let w = 0; for (const ch of text) w += x.measureText(ch).width + spacing * Hh;
  c.width = Math.ceil(w + Hh * 0.3); c.height = Hh;
  x.font = font; x.fillStyle = color; x.textBaseline = 'middle';
  let px = Hh * 0.15; for (const ch of text) { x.fillText(ch, px, Hh * 0.55); px += x.measureText(ch).width + spacing * Hh; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.aspect = c.width / c.height;
  return (TEX[key] = t);
}
const DMAT = new Map();
function decalMat(tex, rough = 0.55) {
  const k = tex.uuid + rough;
  if (!DMAT.has(k)) DMAT.set(k, K.realize(new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: rough, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
  return DMAT.get(k);
}
// decalques que acompanham o costado (os dois bordos), mesclados por textura numa malha só
class Decals {
  constructor() { this.m = new Map(); }
  add(mat, g) { const k = mat.uuid; if (!this.m.has(k)) this.m.set(k, { mat, list: [] }); this.m.get(k).list.push(g); }
  build(group) { this.m.forEach(({ mat, list }) => { const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.userData.noEdges = true; m.renderOrder = 2; m.receiveShadow = true; group.add(m); }); }
}
function hullDecal(D, H, tex, xc, yc, w, h, sides = [-1, 1], off = 0.05, rough) {
  if (!tex) return;
  sides.forEach(s => D.add(decalMat(tex, rough), hullPatch(H, xc - w / 2, xc + w / 2, yc - h / 2, yc + h / 2, s, off, Math.max(4, Math.ceil(w / 1.2)), Math.max(2, Math.ceil(h / 1.5)))));
}
// costuras de chapeamento (solda) sobre o costado: material sem luz que só escurece as linhas
const seamTex = () => cTex('seam', 512, 160, (x, w, h) => {
  x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,0.55)'; x.fillRect(0, 0, w, 2.2); x.fillRect(0, 0, 2.2, h);
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(w / 2, 0, 1.2, h);
}, true);
let SEAM_M = null;
function seams(D, H, regions) {
  if (!SEAM_M) SEAM_M = K.realize(new THREE.MeshBasicMaterial({ color: 0x0a1016, map: seamTex(), transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  regions.forEach(([x0, x1, y0, y1]) => [-1, 1].forEach(s => D.add(SEAM_M, hullPatch(H, x0, x1, y0, y1, s, 0.012, Math.ceil((x1 - x0) / 1.6), 4, false, [8, 2.5]))));
}
function tintTex(src, color, key) {
  if (!src || !src.image || !src.image.width) return null;
  return cTex('tint|' + key, src.image.width, src.image.height, (x, w, h) => { x.drawImage(src.image, 0, 0, w, h); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, w, h); });
}
// decalque plano numa parede (z local = normal da parede)
function wallDecal(D, tex, M4, w, h, off = 0.04) { if (tex) D.add(decalMat(tex, 0.6), new THREE.PlaneGeometry(w, h).translate(0, 0, off).applyMatrix4(M4)); }
// symbol-white.png traz o começo do "Oc" do logotipo no canto inferior direito: apaga essa região e fica só o símbolo
const SYM_ONLY = new Map();
function symbolOnly(t) {
  if (!t?.image) return t;
  if (!SYM_ONLY.has(t.uuid)) {
    const cv = document.createElement('canvas'), W = cv.width = t.image.width, Hh = cv.height = t.image.height, x = cv.getContext('2d');
    x.drawImage(t.image, 0, 0); x.clearRect(Math.floor(W * 0.645), Math.floor(Hh * 0.69), W, Hh);
    const out = new THREE.CanvasTexture(cv); out.colorSpace = THREE.SRGBColorSpace; out.anisotropy = 8; out.userData.aspect = W / Hh;
    SYM_ONLY.set(t.uuid, out);
  }
  return SYM_ONLY.get(t.uuid);
}
const aspectOf = (t, d = 1) => t?.userData?.aspect || (t?.image ? t.image.width / t.image.height : d);
const thrusterTex = () => cTex('thr', 128, 128, (x, w) => {
  x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(64, 64, 52, 0, TAU); x.stroke();
  for (let k = 0; k < 4; k++) { x.save(); x.translate(64, 64); x.rotate(k * HP + 0.4); x.beginPath(); x.ellipse(0, -22, 11, 22, 0, 0, TAU); x.fill(); x.restore(); }
  x.beginPath(); x.arc(64, 64, 9, 0, TAU); x.fill();
});
const draftTex = () => cTex('draft', 64, 512, (x) => {   // 0..4 m em 512 px; números a cada 1 m (marcas romanas simplificadas)
  x.fillStyle = '#fff'; x.font = `700 40px ${FONT}`; x.textAlign = 'left'; x.textBaseline = 'bottom';
  for (let m = 0; m <= 4; m++) { const y = 512 - m * 128; x.fillRect(0, y - 4, 22, 4); if (m) x.fillText(`${m + 4}M`.slice(0, 2), 26, y + 2); x.fillRect(0, y - 68, 12, 3); }
});
const plimsollTex = () => cTex('plim', 256, 128, (x) => {
  x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.arc(70, 64, 46, 0, TAU); x.stroke(); x.fillRect(10, 61, 120, 7);
  x.fillRect(150, 10, 7, 108); [12, 40, 64, 92].forEach(y => x.fillRect(150, y, 70, 6));
});
const streakTex = () => cTex('streak', 64, 256, (x) => {   // escorrido de ferrugem/sujeira
  const r = K.rng(77);
  for (let i = 0; i < 26; i++) {
    const cx = 32 + (r() - 0.5) * 36, w = 1 + r() * 4, len = 80 + r() * 170, g = x.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, `rgba(96,52,28,${0.35 + r() * 0.3})`); g.addColorStop(1, 'rgba(96,52,28,0)'); x.fillStyle = g; x.fillRect(cx, 0, w, len);
  }
});
const netTex = () => cTex('net', 64, 64, (x) => {
  x.strokeStyle = 'rgba(40,44,48,1)'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64); x.moveTo(-32, 32); x.lineTo(32, -32); x.stroke();
  x.strokeRect(0, 0, 64, 64);
}, true);
const gridTex = () => cTex('grid', 128, 128, (x) => {   // olhal de peação a cada 1,2 m + cordões de solda
  x.fillStyle = 'rgba(30,34,38,0.55)'; x.fillRect(0, 0, 128, 3); x.fillRect(0, 0, 3, 128);
  x.fillStyle = 'rgba(25,28,31,0.9)'; x.beginPath(); x.arc(64, 64, 10, 0, TAU); x.fill();
  x.strokeStyle = 'rgba(170,175,180,0.5)'; x.lineWidth = 2.5; x.beginPath(); x.arc(64, 64, 13, 0, TAU); x.stroke();
}, true);
function helideckTex(S, D, label) {
  return cTex('heli|' + label, 1024, 1024, (x, n) => {
    const k = n / (2 * S), P = (u, v) => [n / 2 + u * k, n / 2 + v * k];
    x.fillStyle = '#3c4a44'; x.fillRect(0, 0, n, n);
    const r = K.rng(5); for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.05 * r()})`; x.fillRect(r() * n, r() * n, 2, 2); }
    const oct = (rad) => { x.beginPath(); for (let i = 0; i < 8; i++) { const a = (i + 0.5) * PI / 4, [u, v] = P(rad * Math.cos(a), rad * Math.sin(a)); i ? x.lineTo(u, v) : x.moveTo(u, v); } x.closePath(); };
    x.strokeStyle = '#f4f4f0'; x.lineWidth = 0.32 * k; oct(S - 0.35); x.stroke();
    x.strokeStyle = '#f2c21b'; x.lineWidth = 1.0 * k; x.beginPath(); x.arc(n / 2, n / 2, (D * 0.25 + 0.5) * k, 0, TAU); x.stroke();
    x.fillStyle = '#f4f4f0'; const hw = 1.5, hh = 2.0, s = 0.6;   // "H" com a travessa ao longo do eixo do navio
    [[-hw, -hh, s, 2 * hh], [hw - s, -hh, s, 2 * hh], [-hw, -s / 2, 2 * hw, s]].forEach(([u, v, w, h]) => { const [a, b] = P(v, u); x.fillRect(a, b, h * k, w * k); });
    x.save(); x.translate(...P(-(S * 0.92 - 1.8), 0)); x.fillStyle = '#f4f4f0'; x.beginPath(); x.moveTo(0, -1.4 * k); x.lineTo(1.2 * k, 0); x.lineTo(0, 1.4 * k); x.lineTo(0.35 * k, 0); x.closePath(); x.fill(); x.restore();
    x.save(); x.translate(...P(S * 0.62, -S * 0.18)); x.rotate(HP); x.fillStyle = '#f4f4f0'; x.font = `700 ${1.1 * k}px ${FONT}`; x.textAlign = 'center'; x.fillText(label, 0, 0); x.restore();
  });
}

// ---------- materiais compartilhados ----------
function pal() {
  return {
    glass: K.mat(0x182833, { rough: 0.08, metal: 0.75, emissive: 0xffd9a0, ei: 0, night: 1.2 }),
    frame: K.mat(0x8a9094, { rough: 0.45, metal: 0.5 }),
    steel: K.mat(0x4a545f, { tri: 'painted', rough: 0.5, metal: 0.5, aS: 0.4 }),
    dark: K.mat(0x23292f, { rough: 0.6, metal: 0.4 }),
    black: K.mat(0x141618, { rough: 0.8, metal: 0.2 }),
    rubber: K.mat(0x161616, { rough: 0.95 }),
    galv: K.mat(0xa3abb1, { rough: 0.45, metal: 0.7 }),
    white: K.mat(0xf1f1ec, { rough: 0.5, metal: 0.1 }),
    yellow: K.mat(0xf2b705, { tri: 'painted', rough: 0.5, metal: 0.2, aS: 0.25 }),
    orange: K.mat(0xf08a12, { rough: 0.5 }),
    lamp: K.mat(0xfff4d6, { rough: 0.3, emissive: 0xffeac0, ei: 0, night: 2.4 }),
    green: K.mat(0x2fd06a, { rough: 0.3, emissive: 0x2fff7a, ei: 0, night: 2.0 }),
    deck: K.mat(0x5a6168, { tri: 'hull', rough: 0.88, aS: 0.65 }),
    interior: K.mat(0x1a1f24, { rough: 0.9 }),
    chain: K.mat(0x3a3430, { tri: 'painted', rough: 0.7, metal: 0.5 }),
  };
}

// ---------- superestrutura ----------
const centroid2 = p => { let x = 0, z = 0; p.forEach(q => { x += q[0]; z += q[1]; }); return [x / p.length, z / p.length]; };
function offsetPlan(p, d) {
  const n = p.length; let A = 0; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; }
  const s = A > 0 ? 1 : -1, out = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const n1 = [(b[1] - a[1]) / l1 * s, -(b[0] - a[0]) / l1 * s], n2 = [(c[1] - b[1]) / l2 * s, -(c[0] - b[0]) / l2 * s];
    let m = [n1[0] + n2[0], n1[1] + n2[1]]; const ml = Math.hypot(m[0], m[1]) || 1; m = [m[0] / ml, m[1] / ml];
    const k = d / Math.max(0.4, m[0] * n1[0] + m[1] * n1[1]); out.push([b[0] + m[0] * k, b[1] + m[1] * k]);
  }
  return out;
}
// planta de um convés: retângulo x0..x1 de meia-boca hw, limitado pelo costado (wAt) menos margem, cantos de vante chanfrados
function hullPlan(wAt, x0, x1, hw, mg, ch, n = 6, chA = 0) {
  const w = x => Math.max(0.8, Math.min(hw, wAt(x) - mg)), s = [];
  if (chA > 0) s.push([x0, w(x0) - chA]);
  for (let i = 0; i <= n; i++) { const x = lerp(x0 + chA, x1 - ch, i / n); s.push([x, w(x)]); }
  if (ch > 0) s.push([x1, Math.max(0.8, Math.min(w(x1), w(x1 - ch) - ch * 0.9))]);
  return [...s, ...s.slice().reverse().map(([x, z]) => [x, -z])];
}
// retângulo de cantos arredondados (planta)
function rrect(x0, x1, hw, r, seg = 3) {
  const o = [], c = [[x1 - r, hw - r, 0], [x1 - r, -hw + r, -HP], [x0 + r, -hw + r, PI], [x0 + r, hw - r, HP]];
  c.forEach(([cx, cz, a0]) => { for (let k = 0; k <= seg; k++) { const a = a0 + k / seg * HP; o.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); } });
  return o.reverse();
}
const rakeP = (p, x1, zone, dx) => p.map(([x, z]) => [x + dx * clamp((x - (x1 - zone)) / zone, 0, 1), z]);
// referencial numa parede de um "tier" (plantas pb em y0 e pt em y1), aresta i, posição s ao longo da aresta, altura y
function wallFrame(T, i, s, y) {
  const n = T.pb.length, j = (i + 1) % n, f = (y - T.y0) / (T.y1 - T.y0), cen = centroid2(T.pb);
  const A = [lerp(T.pb[i][0], T.pt[i][0], f), lerp(T.pb[i][1], T.pt[i][1], f)], B = [lerp(T.pb[j][0], T.pt[j][0], f), lerp(T.pb[j][1], T.pt[j][1], f)];
  const p = V3(lerp(A[0], B[0], s), y, lerp(A[1], B[1], s)), Ed = V3(B[0] - A[0], 0, B[1] - A[1]).normalize();
  const U = V3((T.pt[i][0] + T.pt[j][0]) / 2 - (T.pb[i][0] + T.pb[j][0]) / 2, T.y1 - T.y0, (T.pt[i][1] + T.pt[j][1]) / 2 - (T.pb[i][1] + T.pb[j][1]) / 2).normalize();
  const N = V3().crossVectors(Ed, U).normalize();
  if (N.x * (p.x - cen[0]) + N.z * (p.z - cen[1]) < 0) { N.negate(); Ed.negate(); }
  return new THREE.Matrix4().makeBasis(Ed, V3().crossVectors(N, Ed), N).setPosition(p);
}
const edgeInfo = (T, i, y) => {
  const n = T.pb.length, j = (i + 1) % n, f = (y - T.y0) / (T.y1 - T.y0), cen = centroid2(T.pb);
  const A = [lerp(T.pb[i][0], T.pt[i][0], f), lerp(T.pb[i][1], T.pt[i][1], f)], B = [lerp(T.pb[j][0], T.pt[j][0], f), lerp(T.pb[j][1], T.pt[j][1], f)];
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]); let nx = (B[1] - A[1]) / (L || 1), nz = -(B[0] - A[0]) / (L || 1);
  if (nx * ((A[0] + B[0]) / 2 - cen[0]) + nz * ((A[1] + B[1]) / 2 - cen[1]) < 0) { nx = -nx; nz = -nz; }
  return { L, nx, nz, A, B };
};
function tier(P, mat, pb, y0, pt, y1, o = {}) {
  const T = { pb, y0, pt: pt || pb, y1 };
  P.add(mat, gPrism(T.pb, y0, T.pt, y1, o.top !== false), o.edges === false ? {} : E);
  if (o.lip) P.add(o.lipMat || mat, gPrism(offsetPlan(T.pt, o.lip), y1 - 0.04, offsetPlan(T.pt, o.lip), y1 + 0.16, true, true));
  return T;
}
// janelas ao longo das paredes do tier; faces(nx, nz) escolhe as paredes
function windowsOn(P, T, y, glass, frame, { step = 1.9, w = 1.1, h = 0.85, margin = 0.7, faces = () => true, fr = 0.07 } = {}) {
  const g0 = new THREE.BoxGeometry(w, h, 0.06), f0 = frame ? new THREE.BoxGeometry(w + 2 * fr, h + 2 * fr, 0.04) : null;
  for (let i = 0; i < T.pb.length; i++) {
    const e = edgeInfo(T, i, y); if (!faces(e.nx, e.nz, e)) continue;
    const cnt = Math.floor((e.L - 2 * margin - w) / step) + 1; if (cnt < 1 || e.L < w + 2 * margin) continue;
    const span = (cnt - 1) * step;
    for (let k = 0; k < cnt; k++) {
      const M4 = wallFrame(T, i, (e.L / 2 - span / 2 + k * step) / e.L, y);
      P.add(glass, at4(g0.clone(), M4, 0.03)); if (f0) P.add(frame, at4(f0.clone(), M4, 0.015));
    }
  }
}
function doorOn(P, T, i, s, y, mat, frame) {
  const M4 = wallFrame(T, i, s, y + 1.05);
  P.add(mat, at4(new THREE.BoxGeometry(0.9, 2.0, 0.06), M4, 0.04));
  if (frame) { P.add(frame, at4(new THREE.BoxGeometry(1.04, 2.14, 0.04), M4, 0.02)); P.add(frame, at4(new THREE.BoxGeometry(0.35, 0.45, 0.04), M4.clone().multiply(T4(0, 0.45, 0.075)), 0)); }
}
// balaustrada ao longo de uma poligonal (balaústres instanciados, corrimões mesclados)
const POST = new THREE.BoxGeometry(0.055, 1, 0.055).translate(0, 0.5, 0);
function railPath(P, pts, y, mat, { h = 1.05, step = 1.5, closed = false, mid = true, r = 0.026 } = {}) {
  const n = pts.length, segs = closed ? n : n - 1, yy = typeof y === 'function' ? y : () => y;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.08) continue;
    const ya = yy(a[0]), yb = yy(b[0]), k = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < k + (closed || i < segs - 1 ? 0 : 1); j++) { const t = j / k; P.inst('post' + h, POST, mat, T4(lerp(a[0], b[0], t), lerp(ya, yb, t), lerp(a[1], b[1], t), 0, 1, h, 1), NS); }
    P.add(mat, gRod([a[0], ya + h, a[1]], [b[0], yb + h, b[1]], r, 5), NS);
    if (mid) P.add(mat, gRod([a[0], ya + h * 0.52, a[1]], [b[0], yb + h * 0.52, b[1]], r * 0.8, 4), NS);
  }
}
// balaustrada em volta de um tier (recuada da borda), pulando arestas por filtro
function railTier(P, plan, y, mat, skip = () => false, o = {}) {
  const p = offsetPlan(plan, -(o.inset ?? 0.12)), n = p.length;
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; if (!skip(a, b)) railPath(P, [a, b], y, mat, o); }
}
// escada inclinada com corrimões
function stairs(P, a, b, wd, mat) {
  const A = V3(...a), B = V3(...b), D = B.clone().sub(A), hor = V3(D.x, 0, D.z).normalize(), sd = V3().crossVectors(UPV, hor).normalize();
  [-1, 1].forEach(s => {
    const o = sd.clone().multiplyScalar(s * wd / 2), A1 = A.clone().add(o), B1 = B.clone().add(o);
    P.add(mat, gBeam(A1.toArray(), B1.toArray(), 0.05, 0.2), NS);
    P.add(mat, gRod(A1.clone().setY(A1.y + 0.95).toArray(), B1.clone().setY(B1.y + 0.95).toArray(), 0.025, 5), NS);
    [A1, B1].forEach(Q => P.add(mat, gRod(Q.toArray(), [Q.x, Q.y + 0.95, Q.z], 0.025, 5), NS));
  });
  const n = Math.max(3, Math.round(D.y / 0.23));
  for (let i = 1; i < n; i++) { const p = A.clone().lerp(B, i / n); P.add(mat, gBeam(p.clone().addScaledVector(sd, -wd / 2).toArray(), p.clone().addScaledVector(sd, wd / 2).toArray(), 0.22, 0.035), NS); }
}
// escada de marinheiro vertical
function ladder(P, x, y0, y1, z, mat, ry = 0, w = 0.45) {
  const c = Math.cos(ry), s = Math.sin(ry), off = (u) => [x - s * u, z - c * u];   // u ao longo da largura
  [-w / 2, w / 2].forEach(u => { const [px, pz] = off(u); P.add(mat, gRod([px, y0, pz], [px, y1, pz], 0.025, 4), NS); });
  for (let y = y0 + 0.3; y < y1; y += 0.3) { const [ax, az] = off(-w / 2), [bx, bz] = off(w / 2); P.add(mat, gRod([ax, y, az], [bx, y, bz], 0.016, 4), NS); }
}
// ventilação tipo cogumelo, pescoço de ganso, caixas de venezianas e condensadoras
function mushroom(P, x, y, z, mat, r = 0.32) { P.add(mat, gCyl(r * 0.55, r * 0.55, 0.9, 10, x, y + 0.45, z)); P.add(mat, gCyl(r * 0.3, r, 0.28, 12, x, y + 1.0, z)); }
function goose(P, x, y, z, mat, ry = 0, r = 0.16) { P.add(mat, gTube([[x, y, z], [x, y + 0.7, z], [x + 0.18 * Math.cos(ry), y + 0.95, z - 0.18 * Math.sin(ry)], [x + 0.32 * Math.cos(ry), y + 0.75, z - 0.32 * Math.sin(ry)]], r, 6, 6)); }
function louvreBox(P, x, y, z, w, h, d, mat, dark, ry = 0) {
  P.add(mat, gBox(w, h, d, x, y + h / 2, z, 0, ry));
  for (let k = 0; k < 4; k++) { const yy = y + h * (0.25 + k * 0.17); P.add(dark, gBox(w * 0.8, 0.05, d + 0.02, x, yy, z, 0, ry)); }
}
function acUnit(P, x, y, z, mat, dark, ry = 0) {
  P.add(mat, gBox(1.6, 0.9, 0.9, x, y + 0.45, z, 0, ry));
  [-0.4, 0.4].forEach(u => P.add(dark, gCyl(0.3, 0.3, 0.04, 14, x + u * Math.cos(ry), y + 0.92, z - u * Math.sin(ry))));
}
// holofote de convés (lente acende ao anoitecer)
function floodlight(P, M, x, y, z, ry = 0, tilt = 0.5) {
  const T = T4(x, y, z, ry, 1, 1, 1, 0, -tilt);
  P.add(M.dark, gBox(0.36, 0.28, 0.42, 0, 0, 0).applyMatrix4(T), NS);
  P.add(M.lamp, gBox(0.04, 0.22, 0.34, 0.19, 0, 0).applyMatrix4(T), NS);
}
// cabeço duplo de amarração
const BITT = (() => { const a = gCyl(0.2, 0.2, 0.75, 10, -0.35, 0.45, 0), b = gCyl(0.2, 0.2, 0.75, 10, 0.35, 0.45, 0), c = gCyl(0.28, 0.28, 0.06, 10, -0.35, 0.83, 0), d = gCyl(0.28, 0.28, 0.06, 10, 0.35, 0.83, 0), e = gBox(1.3, 0.1, 0.55, 0, 0.05, 0); return mergeGeometries([a, b, c, d, e].map(cleanGeo)); })();
function bitt(P, mat, x, y, z, ry = 0) { P.inst('bitt', BITT, mat, T4(x, y, z, ry)); }
// guincho de tambor (amarração/rebocador)
function winch(P, M, x, y, z, ry = 0, L = 2.2, r = 0.55, col = null) {
  const T = T4(x, y, z, ry), add = (m, g) => P.add(m, g.applyMatrix4(T));
  add(col || M.steel, gBox(L + 1.2, 0.35, 1.6, 0, 0.175, 0));
  [-L / 2, L / 2].forEach(u => add(col || M.steel, gBox(0.12, 1.5, 1.4, u, 0.95, 0)));
  add(M.dark, gCyl(r, r, L - 0.15, 18, 0, 1.0, 0, 0, 0, HP));
  add(M.galv, gCyl(r + 0.02, r + 0.02, L * 0.7, 18, 0, 1.0, 0, 0, 0, HP));
  add(col || M.steel, gBox(0.8, 0.8, 0.9, L / 2 + 0.6, 0.75, 0));
}
// balsa salva-vidas (casulo branco) em berço inclinado
const RAFT = (() => { const c = new THREE.CapsuleGeometry(0.36, 0.95, 4, 10); c.rotateX(HP); return cleanGeo(c); })();
const RAFT_BAND = (() => cleanGeo(mergeGeometries([-0.32, 0.32].map(z => cleanGeo(gCyl(0.375, 0.375, 0.07, 12, 0, 0, z, HP))))))();
function raftRack(P, M, x, y, z, n, side) {
  for (let i = 0; i < n; i++) {
    const xx = x + (i - (n - 1) / 2) * 0.95, T = T4(xx, y + 0.62, z, 0, 1, 1, 1, -side * 0.18);
    P.inst('raft', RAFT, M.white, T); P.inst('raftb', RAFT_BAND, M.dark, T);
    [-0.45, 0.45].forEach(u => P.add(M.galv, gBeam([xx - 0.3, y, z + u], [xx + 0.3, y, z + u], 0.06, 0.5, [0, 1, 0]), NS));
  }
  P.add(M.galv, gBox(n * 0.95, 0.08, 0.08, x, y + 0.25, z - side * 0.55), NS); P.add(M.galv, gBox(n * 0.95, 0.08, 0.08, x, y + 0.1, z + side * 0.55), NS);
}
// baleeira fechada (casco + capota) — geometria única, origem na quilha, eixo x
let LB_GEO = null;
const LB_L = 8.2, LB_B = 2.75;
const lbHalf = t => t > 0 ? Math.pow(Math.max(0, 1 - Math.pow(t, 1.8)), 0.62) : Math.pow(Math.max(0, 1 - Math.pow(-t, 4)), 0.32);   // proa fina, popa cheia
function lifeboatGeo() {
  if (LB_GEO) return LB_GEO;
  const N = 26, R = 22, rings = [];
  for (let i = 0; i <= N; i++) {
    const t = -1 + 2 * i / N, x = t * LB_L / 2, f = Math.max(0.03, lbHalf(t));
    const yk = 0.55 * t * t + (t > 0 ? 0.25 * t : 0), yg = 1.25 + 0.25 * t * t, yt = 3.05 - 0.55 * t * t - (t > 0 ? 0.75 * t * t : 0), ring = [];
    for (let k = 0; k < R; k++) {
      const th = k / R * TAU, c = Math.cos(th), sn = Math.sin(th);
      if (sn < 0) { const e = Math.pow(-sn, 2 / 1.8); ring.push([x, yg - (yg - yk) * e, (LB_B / 2) * f * Math.sign(c) * Math.pow(Math.abs(c), 2 / 2.6)]); }   // casco em V arredondado
      else { const e = Math.pow(sn, 2 / 2.4), nar = 1 - 0.3 * Math.pow(sn, 1.3); ring.push([x, yg + (yt - yg) * e, nar * (LB_B / 2) * f * Math.sign(c) * Math.pow(Math.abs(c), 2 / 2.6)]); }   // capota
    }
    rings.push(ring);
  }
  return (LB_GEO = gLoftRings(rings));
}
function lifeboat(P, M, bodyM, x, y, z, side, davitM) {
  P.add(bodyM, lifeboatGeo().clone().translate(x, y, z), E);
  P.add(M.white, gBox(1.5, 0.55, 1.25, x - 1.7, y + 3.05, z)); P.add(M.glass, gBox(1.52, 0.25, 1.27, x - 1.7, y + 3.12, z), NS);   // posto do timoneiro
  P.add(bodyM, gBox(0.9, 0.12, 0.9, x + 1.6, y + 2.92, z), NS);                     // escotilha de vante
  [-2.3, 2.3].forEach(u => P.add(davitM, gBox(0.35, 0.75, 1.5, x + u, y - 0.05, z), NS));   // berços de estiva
  [-1, 1].forEach(q => { for (let k = -2; k <= 1; k++) P.add(M.glass, gBox(0.5, 0.22, 0.08, x + k * 1.05 - 0.2, y + 2.1, z + q * 1.12, q * 0.42, 0, 0), NS); });   // vigias da capota
  { const band = []; for (let k = 0; k <= 32; k++) { const a = k / 32 * TAU, t = Math.cos(a) * 0.99; band.push([x + t * LB_L / 2, y + 1.25 + 0.25 * t * t, z + Math.sign(Math.round(Math.sin(a) * 1e6)) * ((LB_B / 2) * lbHalf(t) + 0.04)]); }
    P.add(M.white, gTube(band, 0.07, 6, 64), NS); }
  [-2.9, 2.9].forEach(u => {   // turcos de braço (pivotados no convés, por dentro) com tiradores e gatos
    const bx = x + u, zi = z - side * 2.1;
    P.add(davitM, gBeam([bx, y - 0.4, zi], [bx, y + 3.7, zi - side * 0.3], 0.3, 0.4, [side, 0, 0]));
    P.add(davitM, gBeam([bx, y + 3.7, zi - side * 0.3], [bx, y + 4.0, z], 0.26, 0.34, [0, 1, 0]));
    P.add(M.dark, gRod([bx, y + 3.95, z], [bx * 0.9 + x * 0.1, y + 3.1, z], 0.03, 4), NS);
  });
}
// bote de resgate (FRC) laranja sobre berço
function rescueBoat(P, M, x, y, z) {
  const rings = [];
  for (let i = 0; i <= 14; i++) { const t = -1 + 2 * i / 14, f = Math.max(0.05, t > 0 ? Math.pow(1 - t * t, 0.6) : Math.pow(1 - Math.pow(-t, 4), 0.3)), ring = []; for (let k = 0; k < 14; k++) { const th = k / 14 * TAU; ring.push([x + t * 3.0, y + 0.55 + 0.5 * Math.sin(th) * (Math.sin(th) < 0 ? 1 : 0.6) + 0.15 * t * t, z + 1.15 * f * Math.cos(th)]); } rings.push(ring); }
  P.add(M.orange, gLoftRings(rings));
  P.add(M.dark, gBox(0.9, 0.7, 0.7, x - 1.6, y + 1.2, z)); P.add(M.steel, gBox(4.2, 0.25, 1.6, x, y + 0.1, z), NS);
}
// guindaste offshore de lança articulada (knuckle boom) — pedestal, giro, casa de máquinas, cabine, lança, jib, cilindros, moitão
function knuckleCrane(P, M, o) {
  const [bx, by, bz] = o.pos, R = o.pedR || 1.2, H = o.pedH, mat = o.mat, acc = o.acc || M.yellow;
  P.add(mat, gCyl(R, R * 1.12, H, 20, bx, by + H / 2, bz), E);
  P.add(mat, gCyl(R * 1.25, R * 1.25, 0.12, 20, bx, by + H * 0.55, bz), NS);
  if (o.band) P.add(o.band, gCyl(R * 1.01, R * 1.01, 0.35, 20, bx, by + H - 0.6, bz), NS);
  P.add(M.steel, gCyl(R * 1.7, R * 1.7, 0.14, 24, bx, by + H - 0.25, bz), NS);   // plataforma
  const ring = []; for (let k = 0; k <= 16; k++) { const a = k / 16 * TAU; ring.push([bx + R * 1.62 * Math.cos(a), bz + R * 1.62 * Math.sin(a)]); }
  railPath(P, ring, by + H - 0.18, acc, { step: 1.1 });
  P.add(M.dark, gCyl(R * 1.06, R * 1.06, 0.35, 24, bx, by + H + 0.15, bz), NS);   // rolamento de giro
  const T = new THREE.Matrix4().makeRotationY(o.slew).setPosition(bx, by + H + 0.32, bz), add = (m, g, op) => P.add(m, g.applyMatrix4(T), op);
  const hl = o.houseL || 4.2, hh = o.houseH || 2.4, hw = o.houseW || 2.9;
  if (o.small) {   // guindaste compacto de coluna (sem casa de máquinas): coluna giratória, posto de comando lateral
    add(mat, gCyl(R * 0.75, R * 0.85, hh, 14, 0, hh / 2, 0), E); add(M.dark, gBox(0.5, 0.9, 0.5, 0.2, 0.6, (o.cab || 1) * (R + 0.35)), NS);
  } else {
  add(mat, gPrism([[-hl * 0.6, -hw / 2], [hl * 0.4, -hw / 2], [hl * 0.4, hw / 2], [-hl * 0.6, hw / 2]], 0, [[-hl * 0.6, -hw / 2], [hl * 0.25, -hw / 2], [hl * 0.25, hw / 2], [-hl * 0.6, hw / 2]], hh), E);
  add(M.dark, gBox(0.08, hh * 0.5, hw * 0.7, -hl * 0.6 - 0.04, hh * 0.5, 0), NS);   // grelha de ventilação
  if (o.roofRail) {   // teto da casa de máquinas com guarda-corpo (plataforma de manutenção)
    const rp = [[-hl * 0.6 + 0.1, -hw / 2 + 0.1], [hl * 0.2, -hw / 2 + 0.1], [hl * 0.2, hw / 2 - 0.1], [-hl * 0.6 + 0.1, hw / 2 - 0.1]].map(([x, z]) => { const v = V3(x, hh, z).applyMatrix4(T); return [v.x, v.z]; });
    railPath(P, rp, by + H + 0.32 + hh, o.roofRail, { closed: true, step: 1.2, h: 0.9 });
  }
  const cs = o.cab || 1, cz = cs * (hw / 2 + 0.85);
  add(mat, gBox(1.9, 2.0, 1.5, hl * 0.15, 1.3, cz), E);
  add(M.glass, gBox(0.06, 1.0, 1.3, hl * 0.15 + 0.96, 1.65, cz), NS); add(M.glass, gBox(1.6, 1.0, 0.06, hl * 0.15, 1.65, cz + cs * 0.76), NS);
  }
  // lança principal e jib (no plano x-y local)
  const L1 = o.boomL, a1 = o.boomA, L2 = o.jibL, a2 = a1 + o.jibRel, foot = o.small ? [0, hh + 0.1, 0] : [hl * 0.32, hh + 0.2, 0];
  const kn = [foot[0] + L1 * Math.cos(a1), foot[1] + L1 * Math.sin(a1), 0], tip = [kn[0] + L2 * Math.cos(a2), kn[1] + L2 * Math.sin(a2), 0];
  const bw = o.boomW || 1.0;
  add(mat, gBeam(foot, kn, bw, bw * 1.25, [-Math.sin(a1), Math.cos(a1), 0], [bw * 0.75, bw * 0.85]), E);
  add(mat, gBeam(kn, tip, bw * 0.75, bw * 0.85, [-Math.sin(a2), Math.cos(a2), 0], [bw * 0.55, bw * 0.6]), E);
  add(M.dark, gCyl(bw * 0.55, bw * 0.55, bw * 1.05, 14, kn[0], kn[1], 0, HP), NS);
  add(M.dark, gCyl(bw * 0.5, bw * 0.5, bw * 1.1, 14, foot[0], foot[1], 0, HP), NS);
  const along = (p, d, a, s, up = 0) => [p[0] + d * Math.cos(a) - up * Math.sin(a), p[1] + d * Math.sin(a) + up * Math.cos(a), s];
  [-1, 1].forEach(s => {   // cilindros de levantamento (par), sob a lança
    const c0 = o.small ? [R * 0.8, hh * 0.35, s * bw * 0.42] : [hl * 0.36, 0.55, s * bw * 0.42], c1 = along(foot, L1 * 0.38, a1, s * bw * 0.42, -bw * 0.65);
    const mid = [lerp(c0[0], c1[0], 0.62), lerp(c0[1], c1[1], 0.62), c0[2]];
    add(M.dark, gRod(c0, mid, 0.2, 10, false)); add(M.galv, gRod(mid, c1, 0.1, 8));
  });
  { const c0 = along(foot, L1 * 0.62, a1, 0, bw * 0.7), c1 = along(kn, L2 * 0.12, a2, 0, bw * 0.55), mid = [lerp(c0[0], c1[0], 0.6), lerp(c0[1], c1[1], 0.6), 0]; add(M.dark, gRod(c0, mid, 0.16, 10, false)); add(M.galv, gRod(mid, c1, 0.08, 8)); }
  // moitão com gancho pendurado na ponta do jib
  const hookY = o.hookY != null ? o.hookY - (by + H + 0.32) : tip[1] - 2.2;
  add(M.dark, gRod([tip[0], tip[1] - 0.3, 0], [tip[0], hookY + 0.6, 0], 0.03, 4), NS);
  add(acc, gBox(0.6, 0.8, 0.4, tip[0], hookY + 0.3, 0)); add(M.dark, new THREE.TorusGeometry(0.22, 0.06, 6, 10, PI * 1.4).rotateZ(-0.6).translate(tip[0], hookY - 0.2, 0), NS);
  if (o.lights) add(M.lamp, gBox(0.3, 0.25, 0.3, kn[0], kn[1] + bw * 0.7, 0), NS);
  const hook = V3(tip[0], hookY - 0.42, 0).applyMatrix4(T).toArray();   // fundo da curva do gancho (onde a manilha encaixa)
  return { kn, tip, T, hook };
}
// cúpula de satélite (radome) sobre pedestal
function dome(P, M, x, y, z, r, postH = 0.8) {
  P.add(M.white, gSph(r, x, y + postH + r * 0.45, z, 16, 10));
  P.add(M.white, gCyl(r * 0.92, r * 0.92, r * 0.5, 16, x, y + postH + r * 0.2, z), NS);
  P.add(M.steel, gCyl(0.12, 0.16, postH, 8, x, y + postH / 2, z), NS);
}
// radar de antena aberta (barra) sobre unidade de giro
function radar(P, M, x, y, z, len = 4.2, ry = HP) {
  P.add(M.dark, gBox(0.55, 0.6, 0.55, x, y + 0.3, z), NS);
  P.add(M.white, gBox(len, 0.34, 0.26, x, y + 0.85, z, 0, ry), NS);
  P.add(M.dark, gBox(0.3, 0.2, 0.3, x, y + 0.65, z), NS);
}

// linhas de desenho do casco: linha d'água pintada, perfil de quilha/roda e algumas cavernas
function hullLines(P, H, stations, xOf) {
  { const sb = [[xOf(H.boot), H.boot, H.zs(H.xa, H.boot)]]; H.st.forEach(({ x, sd }) => { if (x > H.xa + 0.05 && sd <= 0 && H.keelAt(x) < H.boot && H.top(x) > H.boot) sb.push([x, H.boot, H.zs(x, H.boot)]); });
    P.loop([...sb, ...sb.slice().reverse().map(([x, y, z]) => [x, y, -z])]); }
  const prof = []; H.st.forEach(({ x }) => prof.push([x === H.xa ? xOf(H.keelAt(x)) : x, H.keelAt(x), 0]));
  for (let y = H.ym; y <= H.top(H.deckEnd) + 1e-3; y += 0.4) prof.push([H.stem(y), y, 0]);
  P.line(prof, [0, 0, 0.03]);
  stations.forEach(x => { const h = dedupe2(H.section(x)); P.loop([...h.slice().reverse().map(([z, y]) => [x, y, -z]), ...h.slice(1).map(([z, y]) => [x, y, z])]); });
}
// detalhes de parede: boia salva-vidas, caixa de incêndio, veneziana
const LRING = new THREE.TorusGeometry(0.36, 0.075, 6, 16);
function lifeRing(P, M, M4) { P.inst('lring', LRING, M.orange, M4.clone().multiply(T4(0, 0, 0.12))); }
function hoseBox(P, M, M4) { P.add(K.mat(0xb3261e, { rough: 0.5 }), at4(new THREE.BoxGeometry(0.6, 0.8, 0.22), M4, 0.11), NS); }
function wallVent(P, M, M4) { P.add(M.dark, at4(new THREE.BoxGeometry(0.9, 0.55, 0.06), M4, 0.03), NS); for (let k = 0; k < 4; k++) P.add(M.steel, at4(new THREE.BoxGeometry(0.86, 0.04, 0.08), M4.clone().multiply(T4(0, -0.2 + k * 0.13, 0)), 0.05), NS); }
function wallKit(P, M, T, y, picks) { picks.forEach(([kind, i, s, dy = 0]) => { const M4 = wallFrame(T, i, s, y + dy); (kind === 'ring' ? lifeRing : kind === 'hose' ? hoseBox : wallVent)(P, M, M4); }); }

// ---------- luzes de navegação: bombordo vermelho, boreste verde, mastro branco (acendem ao entardecer) ----------
export function navLights(g, xWing, yWing, zWing, mastPos) {
  const mk = (c) => K.realize(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0, roughness: 0.3 }));
  const out = [], box = K.mat(0x111315, { rough: 0.6, metal: 0.3 }), P = new Parts();
  [[0xff2a2a, -1], [0x2aff6a, 1]].forEach(([c, s]) => {
    const m = mk(c), b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 12), m); b.position.set(xWing, yWing, s * zWing); b.userData.noEdges = true; g.add(b); out.push(m);
    P.add(box, gBox(0.7, 0.55, 0.05, xWing - 0.05, yWing + 0.02, s * (zWing - 0.2)), NS);                 // anteparo (lado de dentro)
    P.add(box, gBox(0.12, 0.08, 0.06, xWing, yWing + 0.21, s * zWing), NS);                                 // tampa
    P.add(box, gBox(0.12, 0.1, 1.0, xWing - 0.05, yWing - 0.27, s * (zWing - 0.65)), NS);                 // suporte até a asa
  });
  const mw = mk(0xffffff), w = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.36, 12), mw); w.position.set(...mastPos); w.userData.noEdges = true; g.add(w); out.push(mw);
  P.add(box, gBox(0.12, 0.08, 0.12, mastPos[0], mastPos[1] + 0.22, mastPos[2]), NS);
  P.add(box, gBox(0.9, 0.08, 0.1, mastPos[0] - 0.45, mastPos[1] - 0.22, mastPos[2]), NS);
  P.build(g);
  return out;
}

// balaustrada simples nos dois bordos (compatibilidade)
export function railing(g, x0, x1, y, z, color = 0xd9dde1) {
  const P = new Parts(), m = K.mat(color, { rough: 0.5, metal: 0.4 });
  [-1, 1].forEach(s => railPath(P, [[x0, s * z], [x1, s * z]], y, m));
  P.build(g);
}

// =====================================================================================================
// RSV Parcel dos Reis / Parcel das Paredes (Ulstein SX130, 98,6 × 19 m): X-BOW, heliponto sobre a proa
// =====================================================================================================
function parcelHull() {
  const xf = 49.3, ym = 3.0;
  const sheer = (x, sd = 0) => { const q = x + sd * 1e-4; return q < -12 ? 4.9 : q < 1.2 ? 8.6 : 12.5 + Math.pow(Math.max(0, q - 22), 2) * 0.00137; };
  return hullDef({
    B2: 9.5, xa: -49.3, xf, ym, y0: -4.5, ytop: 15.5,
    stem: y => y < ym ? xf - 0.094 * (ym - y) ** 2 : xf - 0.027 * (y - ym) ** 2,
    entry: y => { const u = clamp((y + 4.5) / 18, 0, 1); return [lerp(8, 21, Math.pow(u, 0.8)), lerp(1.45, 2.3, u), lerp(0.95, 2.0, Math.pow(u, 1.3))]; },
    aft: (x, y) => { const s = clamp((-40 - x) / 9.3, 0, 1); return 1 - s * s * lerp(0.13, 0.03, clamp((y + 1) / 6, 0, 1)); },
    keel: x => x > -24 ? -4.5 : -4.5 + 3.6 * Math.pow((-24 - x) / 25.3, 1.8),
    bilge: x => x > 26 ? lerp(2.2, 0.35, clamp((x - 26) / 14, 0, 1)) : x < -30 ? lerp(2.2, 1.2, clamp((-30 - x) / 19.3, 0, 1)) : 2.2,
    sheer, edgeR: (x, sd = 0) => { const q = x + sd * 1e-4; return q < -12 ? 0.05 : q < 1.2 ? 0.15 : 0.8; },
    boot: 1.25, levels: levels(-4.5, 14.5, 0.5, [1.25]),
    spacing: x => x < -40 ? 0.8 : x < 20 ? 2.0 : x < 44 ? 0.7 : x < 47.5 ? 0.45 : 0.22,
    breaks: [-12, 1.2], rake: 0.06,
  });
}

// ---------- camada do costado (2.3 e 2.1): ferrugem → primer → pintura nova, acima da linha d'água, nos dois bordos ----------
// Cascas finas sobre o costado (deslocadas em z), cortadas por planos próprios em x local do navio — não usa K.setSweep,
// que é global. s.hullCoat = { treat, paint }: ferrugem onde x > treat; primer onde paint < x < treat; casco azul onde x < paint.
// Os planos ficam no espaço do mundo e são refeitos a cada quadro pela pose do navio (s.ship, s.bob), como em world.placeShip.
const wrapX = (w, cx, fn) => [cx - w, cx, cx + w].forEach(fn);   // desenha três vezes: textura contínua em u
const rustTex = () => cTex('rust-coat', 1024, 512, (x, w, h) => {
  const r = K.rng(4041), rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
  const DARK = [86, 42, 20], MID = [128, 62, 26], ORANGE = [164, 84, 36], CHALK = [168, 180, 184];
  const blob = (cx, cy, rx, ry, c, a) => wrapX(w, cx, X => { const g = x.createRadialGradient(X, cy, 0, X, cy, Math.max(rx, ry)); g.addColorStop(0, rgba(c, a)); g.addColorStop(0.6, rgba(c, a * 0.55)); g.addColorStop(1, rgba(c, 0)); x.save(); x.translate(X, cy); x.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry)); x.translate(-X, -cy); x.fillStyle = g; x.fillRect(X - Math.max(rx, ry), cy - Math.max(rx, ry), 2 * Math.max(rx, ry), 2 * Math.max(rx, ry)); x.restore(); });
  const streak = (cx, y0, len, wd, c, a) => wrapX(w, cx, X => { const g = x.createLinearGradient(0, y0, 0, y0 + len); g.addColorStop(0, rgba(c, a)); g.addColorStop(0.35, rgba(c, a * 0.6)); g.addColorStop(1, rgba(c, 0)); x.fillStyle = g; x.fillRect(X - wd / 2, y0, wd, len); });
  x.clearRect(0, 0, w, h);
  for (let i = 0; i < 240; i++) blob(r() * w, r() * h, 40 + r() * 110, 25 + r() * 60, CHALK, 0.05 + 0.07 * r());          // tinta velha, calcária
  for (let i = 0; i < 34; i++) {                                                                                       // escorridos a partir do convés (topo)
    const cx = r() * w, c = r() < 0.5 ? MID : ORANGE; blob(cx, 4 + r() * 8, 5 + r() * 8, 3 + r() * 4, DARK, 0.75);
    const n = 3 + Math.floor(r() * 6); for (let k = 0; k < n; k++) streak(cx + (r() - 0.5) * 14, 4, 60 + r() * 290, 1 + r() * 3.5, c, 0.35 + 0.35 * r());
  }
  for (let i = 0; i < 18; i++) {                                                                                       // pontos de corrosão em acessórios
    const cx = r() * w, cy = h * (0.15 + 0.55 * r()); blob(cx, cy, 6 + r() * 10, 5 + r() * 8, MID, 0.7); blob(cx, cy, 2 + r() * 3, 2 + r() * 3, DARK, 0.9);
    for (let k = 0; k < 3; k++) streak(cx + (r() - 0.5) * 8, cy, 40 + r() * 140, 1 + r() * 2.5, MID, 0.3 + 0.3 * r());
  }
  for (let i = 0; i < 130; i++) blob(r() * w, h * (0.84 + 0.16 * r()), 6 + r() * 36, 3 + r() * 12, r() < 0.5 ? MID : DARK, 0.3 + 0.4 * r());   // faixa junto da linha d'água
  for (let i = 0; i < 46; i++) { const y = h * (0.8 + 0.15 * r()), x0 = r() * w, len = 40 + r() * 200; wrapX(w, x0, X => { x.fillStyle = rgba([196, 192, 180], 0.12 + 0.12 * r()); x.fillRect(X, y, len, 1 + r() * 2); }); }   // riscos das defensas
  for (let i = 0; i < 700; i++) { const px = r() * w, py = r() * h; x.fillStyle = rgba(DARK, 0.35 + 0.4 * r()); x.fillRect(px, py, 1 + r() * 1.6, 1 + r() * 1.6); if (r() < 0.25) streak(px + 0.8, py, 6 + r() * 26, 1, MID, 0.35); }
}, true);
const primerTex = () => cTex('primer-coat', 256, 256, (x, w, h) => {
  const r = K.rng(515); x.fillStyle = 'rgb(240,240,240)'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { const v = r() < 0.5 ? 200 + r() * 30 : 250; x.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},${(0.15 + 0.25 * r()).toFixed(2)})`; x.beginPath(); x.arc(r() * w, r() * h, 0.6 + r() * 2.2, 0, 6.283); x.fill(); }
}, true);
const frontTex = () => cTex('coat-front', 128, 4, (x, w, h) => {   // linha da frente: rastro suave e núcleo brilhante na borda (u = 1)
  const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.18)'); g.addColorStop(0.9, 'rgba(255,255,255,0.55)'); g.addColorStop(0.95, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0.2)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
});
// trechos do costado (os degraus em −12 e 1,2 mudam a altura do topo); topo abaixo do arredondamento da borda
const COAT_RUNS = [[-49.0, -12.03], [-11.97, 1.17], [1.23, 44.0]];
const coatTop = (H, x) => H.top(x) - H.edgeR(x) - 0.05;
function coatGeometry(H, off) {
  const list = [];
  for (const side of [-1, 1]) for (const [x0, x1] of COAT_RUNS) {
    const nx = Math.ceil((x1 - x0) / 0.8), ny = 10, pos = [], uv = [], idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = side > 0 ? lerp(x0, x1, i / nx) : lerp(x1, x0, i / nx), yt = coatTop(H, x), y = lerp(H.boot, yt, j / ny);
      pos.push(x, y, side * (H.zs(x, y) + off)); uv.push(x / 14, (y - H.boot) / (yt - H.boot));
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); list.push(g);
  }
  return mergeGeometries(list, false);
}
function hullCoat(ship, H) {
  const L = { rust: new THREE.Plane(), lo: new THREE.Plane(), hi: new THREE.Plane() };
  const layer = (mat, off, order) => { const m = new THREE.Mesh(coatGeometry(H, off), mat); m.receiveShadow = true; m.renderOrder = order; Object.assign(m.userData, { noEdges: true, noXrayTwin: true }); ship.add(m); return m; };
  const primerM = K.realize(new THREE.MeshStandardMaterial({ color: 0x8f979a, map: primerTex(), roughness: 0.8, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  primerM.map.repeat.set(7, 3); primerM.clippingPlanes = [K.PLANES.real, L.lo, L.hi];
  const rustM = K.realize(new THREE.MeshStandardMaterial({ map: rustTex(), transparent: true, depthWrite: false, roughness: 0.92, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 }));
  rustM.clippingPlanes = [K.PLANES.real, L.rust];
  const primer = layer(primerM, 0.008, 1), rust = layer(rustM, 0.012, 1);
  // escorridos do casco (decalques) somem com a ferrugem: cópia do material só no Parcel
  let streaks = null;
  ship.traverse(o => { if (!streaks && o.isMesh && o.material && o.material.map === streakTex()) streaks = o; });
  if (streaks) { streaks.material = streaks.material.clone(); streaks.material.clippingPlanes = [...(streaks.material.clippingPlanes || []), L.rust]; }
  // linhas das frentes (neon da marca): faixa estreita refeita no lugar a cada quadro, nos dois bordos
  const NCOL = 3, NROW = 12, COLS = [-0.6, -0.22, 0.03];
  const frontLine = () => {
    const n = 2 * NCOL * (NROW + 1), pos = new Float32Array(n * 3), uv = [], idx = [];
    for (let sd = 0; sd < 2; sd++) for (let j = 0; j <= NROW; j++) for (let i = 0; i < NCOL; i++) { uv.push((COLS[i] - COLS[0]) / (COLS[NCOL - 1] - COLS[0]), j / NROW); }
    for (let sd = 0; sd < 2; sd++) for (let j = 0; j < NROW; j++) for (let i = 0; i < NCOL - 1; i++) { const o = sd * NCOL * (NROW + 1), a = o + j * NCOL + i, b = a + 1, c = a + NCOL, d = c + 1; idx.push(a, b, d, a, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: frontTex(), color: new THREE.Color(K.BRAND.neon).multiplyScalar(2.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
    m.renderOrder = 4; m.frustumCulled = false; m.visible = false; m.userData.noEdges = true; ship.add(m);
    let key = null;
    m.userData.place = (f) => {
      if (f === key) return; key = f; const a = g.attributes.position.array; let k = 0;
      for (const side of [-1, 1]) for (let j = 0; j <= NROW; j++) for (let i = 0; i < NCOL; i++) {
        const x = THREE.MathUtils.clamp(f + COLS[i], -49.0, 44.0), y = lerp(H.boot, coatTop(H, x), j / NROW);
        a[k++] = x; a[k++] = y; a[k++] = side * (H.zs(x, y) + 0.02);
      }
      g.attributes.position.needsUpdate = true; g.computeBoundingSphere();
    };
    return m;
  };
  const tLine = frontLine(), pLine = frontLine();
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), Pv = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const NX = new THREE.Vector3(1, 0, 0), NXN = new THREE.Vector3(-1, 0, 0);
  const setLocal = (pl, n, c) => { pl.normal.copy(n); pl.constant = c; pl.applyMatrix4(M4); };
  const inHull = (f) => f > -49 && f < 44;
  let last = {};
  const minY = (() => { const a = rust.geometry.attributes.position.array; let m = Infinity; for (let i = 1; i < a.length; i += 3) m = Math.min(m, a[i]); return Math.round(m * 1000) / 1000; })();
  function update(s) {
    const sh = s.ship || { x: 12, z: 0, ry: Math.PI / 2 }, k = s.bob || { roll: 0, pitch: 0, heave: 0 };
    E.set(k.roll, sh.ry, k.pitch, 'YXZ'); Q.setFromEuler(E); Pv.set(sh.x, k.heave, sh.z); M4.compose(Pv, Q, ONE);
    const { treat = -1e4, paint = -1e4 } = s.hullCoat || {};
    setLocal(L.rust, NX, -treat); setLocal(L.lo, NX, -paint); setLocal(L.hi, NXN, treat);
    rust.visible = treat < 44; primer.visible = Math.max(paint, -49) < Math.min(treat, 44);
    tLine.visible = inHull(treat); if (tLine.visible) tLine.userData.place(treat);
    pLine.visible = inHull(paint); if (pLine.visible) pLine.userData.place(paint);
    last = { treat, paint, rust: rust.visible, primer: primer.visible, treatLine: tLine.visible, paintLine: pLine.visible, sides: 2, minY,
      streaksClipped: !!streaks && streaks.material.clippingPlanes.includes(L.rust) };
  }
  update({});
  return { update, status: () => last, planes: L, layers: { rust, primer, tLine, pLine } };
}

export function parcelDosReis(tex, name = 'PARCEL DOS REIS') {
  const ship = new THREE.Group(), P = new Parts(), D = new Decals(), M = pal(), H = parcelHull();
  const hullM = K.mat(0x0f4b6c, { tri: 'painted', triScale: 16, aS: 0.13, nS: 0.04, rS: 0.3, rough: 0.46, metal: 0.25, side: THREE.DoubleSide }), bootM = K.mat(0x9c2a23, { tri: 'painted', triScale: 8, aS: 0.25, nS: 0.06, rough: 0.6, metal: 0.15, side: THREE.DoubleSide });
  const sup = K.mat(0xe5dcc2, { tri: 'painted', triScale: 5, rough: 0.6, aS: 0.1, nS: 0.08 }), sup2 = K.mat(0xd8cfb5, { tri: 'painted', triScale: 4, rough: 0.6, aS: 0.16, nS: 0.12 });
  const fcDeck = K.mat(0x55605a, { tri: 'painted', rough: 0.85, aS: 0.45 }), lining = K.mat(0x8f979c, { tri: 'painted', rough: 0.7, aS: 0.4 });
  const girder = K.mat(0x262c33, { tri: 'painted', rough: 0.6, metal: 0.4, aS: 0.3 }), pipeM = K.mat(0x5c3631, { rough: 0.55, metal: 0.4 }), boatM = K.mat(0xf3b10f, { rough: 0.45 });
  const railC = K.mat(0xf0ece2, { rough: 0.45, metal: 0.3 });

  // ---- casco, espelho, degraus e conveses
  const hm = hullMesh(H, hullM, bootM); ship.add(hm.mesh);
  P.add(hullM, hm.transomTop, E); P.add(bootM, hm.transomBot);
  P.add(hullM, stepFace(H, -12, 3.4), E); P.add(hullM, stepFace(H, 1.2, 8.6), E);
  const xa0 = hm.xOf(3.4);
  P.add(M.deck, gDeck(H, xa0, -12, () => 3.4, x => H.zs(x, 3.4) - 0.02), E);
  P.add(M.deck, gDeck(H, -12, 1.2, () => 8.6, x => H.deckW(x), 0.06), E);
  P.add(fcDeck, gDeck(H, 1.2, H.deckEnd, x => H.top(x), x => H.deckW(x), 0.12), E);
  const tie = new THREE.Mesh(new THREE.PlaneGeometry(36, 16).rotateX(-HP), K.realize(new THREE.MeshStandardMaterial({ map: gridTex().clone(), transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 })));
  tie.material.map.repeat.set(36 / 1.2, 16 / 1.2); tie.material.map.needsUpdate = true; tie.position.set(-30.5, 3.41, 0); tie.userData.noEdges = true; tie.receiveShadow = true; ship.add(tie);
  [-1, 1].forEach(s => P.add(M.yellow, gBox(36.5, 0.012, 0.14, -30.5, 3.41, s * 7.6), NS));   // faixas de passagem

  // ---- borda falsa de ré: forro interno, capa, cantoneiras, faixas coloridas e saídas d'água
  [-1, 1].forEach(s => {
    P.add(lining, hullPatch(H, xa0 + 0.05, -12, 3.4, 4.88, s, -0.03, 24, 2, true), NS);
    const cap = []; for (let x = xa0; x <= -12.01; x += 1.5) cap.push([x, s * (H.zs(x, 4.9) - 0.06)]); cap.push([-12, s * (H.zs(-12, 4.9) - 0.06)]);
    for (let i = 0; i < cap.length - 1; i++) P.add(M.dark, gBox(cap[i + 1][0] - cap[i][0] + 0.02, 0.08, 0.22, (cap[i][0] + cap[i + 1][0]) / 2, 4.94, (cap[i][1] + cap[i + 1][1]) / 2), NS);
    for (let x = -47.5; x < -12.5; x += 1.6) P.add(lining, gBox(0.04, 1.3, 0.32, x, 4.1, s * (H.zs(x, 4.1) - 0.2)), NS);
    [[-49.4, -37.5, 0x52ad60], [-37.5, -25.2, 0xe9a922], [-25.2, -12.03, 0xcd4b27]].forEach(([a, b, c]) => P.add(K.mat(c, { tri: 'painted', rough: 0.6, aS: 0.3, nS: 0.5 }), hullPatch(H, Math.max(a, xa0 + 0.02), b, 3.42, 4.88, s, 0.025, 12, 2)));
    for (let x = -46; x < -13; x += 3.4) P.inst('fport', new THREE.BoxGeometry(0.85, 0.32, 0.05), M.black, hullFrame(H, x, 3.6, s, 0.05));
  });
  { const w = H.zs(xa0, 4.9); P.add(lining, gBox(0.04, 1.48, 2 * w - 0.1, xa0 + 0.04, 4.15, 0), NS); P.add(M.dark, gBox(0.24, 0.08, 2 * w, xa0 + 0.08, 4.94, 0), NS);
    P.add(K.mat(0x52ad60, { tri: 'painted', rough: 0.6, aS: 0.3 }), gBox(0.03, 1.4, 2 * w - 0.4, hm.xOf(4.15) - 0.02, 4.15, 0), NS);
    [-5.5, 5.5].forEach(z => P.add(M.black, gBox(0.08, 0.5, 1.0, hm.xOf(4.3) - 0.03, 4.3, z), NS)); }   // buzinas de amarração

  // ---- marcas do casco: nome, símbolo, logo, propulsores, calados, escorridos
  const sym = tex.symbolWhite, sa = aspectOf(sym, 482 / 420);
  // logo corporativa horizontal branca na proa (assets/brand/hull-logo.png, pendência 1 do spec); sem ela, só o símbolo
  if (tex.hullLogo) hullDecal(D, H, tex.hullLogo, 25, 8.6, 15.5, 15.5 / aspectOf(tex.hullLogo, 8.15));
  else { const so = symbolOnly(sym); hullDecal(D, H, so, 26.5, 9.4, 4.6, 4.6 / aspectOf(so, sa)); }   // acima do nome
  const nt = textTex(name, { weight: 600, spacing: 0.1 }); hullDecal(D, H, nt, 26.5, 6.55, 7.4, 7.4 / aspectOf(nt));
  const sx = textTex('SX130', { weight: 600 }); hullDecal(D, H, sx, 3.4, 11.7, 2.0, 2.0 / aspectOf(sx), [1]);
  [37.5, 40.0].forEach(x => hullDecal(D, H, thrusterTex(), x, 2.2, 0.85, 0.85));
  hullDecal(D, H, thrusterTex(), -44, 2.2, 0.85, 0.85);
  [[45.6, 0.04], [-47.4, 0.04], [-1.5, 0.04]].forEach(([x]) => hullDecal(D, H, draftTex(), x, 2.1, 0.5, 4.0));
  hullDecal(D, H, plimsollTex(), -6, 2.6, 1.6, 0.8);
  [44.6, 41.2, 12, 34].forEach((x, i) => hullDecal(D, H, streakTex(), x, i < 1 ? 1.9 : 6.0, i < 1 ? 0.9 : 0.5, i < 1 ? 2.6 : 2.2, [-1, 1], 0.045, 0.7));

  // ---- aberturas no costado: portas laterais, vigias, janelas, escovém
  [-1, 1].forEach(s => {
    if (s > 0) {   // porta do hangar de ROV (boreste), aberta
      P.add(K.mat(0x2a3036, { tri: 'painted', rough: 0.8, aS: 0.5 }), hullPatch(H, 1.7, 5.1, 4.3, 11.0, s, 0.015, 4, 3), NS);
      [[1.7, 5.1, 10.95, 11.15], [1.7, 5.1, 4.15, 4.35]].forEach(([a, b, y0, y1]) => P.add(sup2, hullPatch(H, a, b, y0, y1, s, 0.06, 4, 1), NS));
      [1.6, 5.2].forEach(x => P.add(sup2, gBox(0.2, 7.0, 0.12, x, 7.65, s * (H.zs(x, 7.6) + 0.05)), NS));
      [2.6, 4.2].forEach(x => P.add(K.mat(0xb8962e, { rough: 0.6 }), gBox(0.09, 6.2, 0.04, x, 7.6, s * (H.zs(x, 7.6) + 0.025)), NS));
      P.add(K.mat(0xb8962e, { rough: 0.6 }), gBox(3.0, 0.08, 0.04, 3.4, 7.4, s * (H.zs(3.4, 7.4) + 0.025)), NS);
    }
    P.add(M.frame, hullPatch(H, -9.6, -8.6, 4.0, 6.0, s, 0.03, 2, 2), NS);   // porta estanque do bloco
    const PORT = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14).rotateX(HP), RIM = new THREE.CylinderGeometry(0.29, 0.29, 0.04, 14).rotateX(HP);
    [6.5, 8.6, 11, 13.4, 15.8, 18.2, 32.5, 35, 37.5, 40, 42.3].forEach(x => { P.inst('vig', PORT, M.glass, hullFrame(H, x, 7.6, s, 0.03)); P.inst('vigr', RIM, M.galv, hullFrame(H, x, 7.6, s, 0.015)); });
    const WIN = new THREE.BoxGeometry(0.55, 0.62, 0.06), WFR = new THREE.BoxGeometry(0.67, 0.74, 0.04);
    [6, 6.75, 9.5, 10.25, 14.5, 15.25, 18, 18.75, 36.5, 37.25, 40.2].forEach(x => { P.inst('hw', WIN, M.glass, hullFrame(H, x, 9.9, s, 0.03)); P.inst('hwf', WFR, M.frame, hullFrame(H, x, 9.9, s, 0.015)); });
    [-10.5, -7.5].forEach(x => P.inst('hw', WIN, M.glass, hullFrame(H, x, 7.4, s, 0.03)));
    anchorPocket(P, M, H, 44.6, 4.3, s, hullM);
  });

  // ---- superestrutura creme (conveses A, B e passadiço)
  const wD = x => H.deckW(x);
  const TA = tier(P, sup, hullPlan(wD, 3.0, 37.6, 8.7, 0.6, 2.8, 8), 12.35, null, 15.4, { lip: 0.3, lipMat: sup2 });
  const TB = tier(P, sup, hullPlan(wD, 10.5, 37.2, 8.3, 1.0, 3.0, 8), 15.4, null, 18.3, { lip: 0.3, lipMat: sup2 });
  const bp = hullPlan(() => 8.6, 22.5, 37.6, 8.6, 0, 3.2, 2), b1 = rakeP(bp, 37.6, 3.6, 0.14), b2 = rakeP(bp, 37.6, 3.6, 0.66);
  const TC0 = tier(P, sup, bp, 18.3, b1, 19.2, { top: false });
  const TCg = { pb: b1, y0: 19.2, pt: b2, y1: 21.1 }; P.add(M.glass, gPrism(b1, 19.2, b2, 21.1, false), NS);
  tier(P, sup, b2, 21.1, b2, 21.6, { lip: 0.55, lipMat: sup2 });
  for (let i = 0; i < b1.length; i++) {   // montantes das janelas do passadiço
    const e = edgeInfo(TCg, i, 20.15), cnt = Math.max(1, Math.round(e.L / 1.35));
    for (let k = 0; k < cnt; k++) P.add(M.dark, at4(new THREE.BoxGeometry(0.1, 2.0, 0.08), wallFrame(TCg, i, k / cnt, 20.15), 0.03), NS);
  }
  windowsOn(P, TA, 13.95, M.glass, M.frame, { step: 2.1, faces: (nx, nz, e) => (Math.abs(nz) > 0.6 || nx > 0.6) && !((e.A[0] + e.B[0]) / 2 > 19 && (e.A[0] + e.B[0]) / 2 < 27) });
  { const lt = tex.logoCboDark, la = aspectOf(lt, 3.65); [5, 13].forEach(i => wallDecal(D, lt, wallFrame(TA, i, i === 5 ? 0 : 1, 13.95), 5.8, 5.8 / la)); }
  windowsOn(P, TB, 16.85, M.glass, M.frame, { step: 2.1, faces: (nx, nz) => Math.abs(nz) > 0.6 || nx > 0.6 });
  windowsOn(P, TA, 13.95, M.glass, M.frame, { step: 2.4, w: 0.9, faces: (nx) => nx < -0.9 });
  windowsOn(P, TB, 16.85, M.glass, M.frame, { step: 2.4, w: 0.9, faces: (nx) => nx < -0.9 });
  [[TA, 12.35], [TB, 15.4]].forEach(([T, y]) => { const n = T.pb.length; doorOn(P, T, n - 1, 0.3, y, M.steel, M.frame); doorOn(P, T, 1, 0.05, y, M.steel, M.frame); doorOn(P, T, n / 2 + 1, 0.92, y, M.steel, M.frame); });
  stepDoor(P, M, 1.2, 8.6, 3.0);
  // asas do passadiço
  [-1, 1].forEach(s => {
    P.add(sup, gBox(6.2, 0.2, 1.95, 33, 18.2, s * 9.57), E);
    P.add(sup, gBox(6.2, 1.0, 0.08, 33, 18.8, s * 10.5), NS); P.add(sup, gBox(0.08, 1.0, 1.95, 29.94, 18.8, s * 9.57), NS);
    P.add(sup2, gBox(6.3, 0.08, 0.16, 33, 19.32, s * 10.48), NS);
    [30.6, 35.4].forEach(x => P.add(sup2, gBeam([x, 16.7, s * 6.9], [x, 18.1, s * 10.3], 0.16, 0.24, [0, 0, s]), NS));
  });
  // balaustradas dos conveses
  railTier(P, TA.pt, 15.56, railC, (a, b) => Math.min(a[0], b[0]) > 10.2 && Math.abs(a[1] - b[1]) < 0.5 && Math.abs(a[1]) < 8.1);
  railTier(P, TB.pt, 18.46, railC, (a, b) => Math.min(a[0], b[0]) > 22.3 && !(Math.abs(a[1]) < 0.01 && Math.abs(b[1]) < 0.01));
  railTier(P, b2, 21.76, railC, () => false, { inset: 0.0 });
  railPath(P, [[1.4, -8.6], [1.4, 8.6]], 12.5, railC);
  // escadas externas
  [-1, 1].forEach(s => { stairs(P, [1.6, 12.5, s * 6.4], [4.4, 15.5, s * 6.4], 0.8, railC); stairs(P, [8.6, 15.5, s * 6.8], [11.4, 18.4, s * 6.8], 0.8, railC); });
  // chaminé com três descargas curvadas
  const fp = rrect(5.2, 9.8, 2.4, 0.9, 3);
  P.add(sup2, gPrism(fp, 15.4, fp, 21.0, true), E);
  P.add(M.dark, gPrism(offsetPlan(fp, -0.25), 21.0, offsetPlan(fp, -0.25), 21.06, true), NS);
  [-1, 1].forEach(s => { for (let k = 0; k < 5; k++) P.add(M.dark, gBox(2.6, 0.06, 0.04, 7.5, 18.6 + k * 0.32, s * 2.42), NS); });
  [-1.15, 0, 1.15].forEach((z, i) => { const h = 23.3 + i * 0.25 - Math.abs(z) * 0.1; P.add(pipeM, gTube([[7.6, 20.8, z], [7.6, h - 0.5, z], [7.45, h, z], [6.9, h + 0.25, z]], 0.3, 10, 10)); P.add(M.black, gCyl(0.31, 0.31, 0.12, 10, 6.9, h + 0.25, z, 0, 0, HP)); });
  // botes, balsas, ventilação, condensadoras, holofotes
  [-1, 1].forEach(s => {
    lifeboat(P, M, boatM, -5.0, 9.05, s * 7.0, s, sup2);
    raftRack(P, M, 4.2, 15.4, s * 6.9, 2, s); raftRack(P, M, 12.5, 12.5, s * 8.6, 3, s);
    mushroom(P, -10.2, 8.6, s * 3.5, sup2); mushroom(P, -1.2, 8.6, s * 4.8, sup2); goose(P, -9, 8.6, s * 6.4, sup2);
    louvreBox(P, 3.2, 15.4, s * 3.8, 1.6, 1.4, 1.2, sup2, M.dark); acUnit(P, 11.6, 18.3, s * 3.4, sup2, M.dark);
    floodlight(P, M, 37.75, 14.9, s * 3.0, 0, 0.6); floodlight(P, M, 2.9, 14.9, s * 5, PI, 0.7); floodlight(P, M, -12.1, 8.2, s * 6.5, PI, 0.6);
    goose(P, 44.5, H.top(44.5), s * 1.8, sup2, 0);
  });
  // equipamentos do castelo de proa
  [-1, 1].forEach(s => { bitt(P, M.dark, 41.5, H.top(41.5), s * 4.6, 0.3 * s); winch(P, M, 38.8, H.top(38.8), s * 3.0, 0, 1.6, 0.42); });
  // mastro (atrás do heliponto) com radar, verga, cúpula e antenas
  P.add(M.steel, gCyl(0.2, 0.3, 9.6, 12, 25.6, 26.4, 0), E);
  P.add(M.steel, gBox(0.9, 0.12, 2.2, 25.6, 26.4, 0), NS); radar(P, M, 25.6, 26.46, 0, 3.6);
  P.add(M.steel, gBox(0.18, 0.18, 4.6, 25.6, 28.7, 0), NS); [-2.1, 2.1].forEach(z => P.add(M.lamp, gBox(0.2, 0.2, 0.2, 25.6, 28.55, z), NS));
  dome(P, M, 25.6, 31.2, 0, 0.62, 0.15);
  [[-1.2, 4.2], [1.2, 3.6]].forEach(([z, h]) => P.add(M.galv, gRod([25.6, 28.8, z], [25.6, 28.8 + h, z], 0.03, 4), NS));
  P.add(M.steel, gBox(2.4, 0.9, 1.8, 24.0, 22.05, 0), NS); radar(P, M, 24.0, 22.5, 0, 5.2);
  dome(P, M, 16.5, 18.3, -4.2, 1.15, 0.9); dome(P, M, 18.6, 18.3, 4.4, 0.7, 0.7);
  [[17.5, 1.5, 4.5], [19.5, -1.5, 3.8], [21, 2.8, 5]].forEach(([x, z, h]) => P.add(M.galv, gRod([x, 18.3, z], [x, 18.3 + h, z], 0.035, 4), NS));
  P.add(M.steel, gBox(0.15, 0.15, 3.2, 23.2, 21.9, 0), NS);
  // heliponto octogonal sobre a proa (D 21,2 m), estrutura, rede de proteção, luzes de perímetro
  heliDeck(ship, P, M, { cx: 38.2, y: 24.3, flat: 9.6, sup: sup2, girder, label: name.includes('PAREDES') ? 'PDP' : 'PDR' });
  // pernas do heliponto
  [-1, 1].forEach(s => {
    const f0 = [43.1, H.top(43.1), s * 3.6], f1 = [45.6, 23.4, s * 5.6], m0 = [40.0, H.top(40), s * 5.3], m1 = [40.4, 23.4, s * 7.9];
    P.add(sup2, gRod(f0, f1, 0.42, 14, false), E); P.add(sup2, gRod(m0, m1, 0.42, 14, false), E);
    P.add(sup2, gRod([lerp(f0[0], f1[0], 0.2), lerp(f0[1], f1[1], 0.2), lerp(f0[2], f1[2], 0.2)], [lerp(m0[0], m1[0], 0.75), lerp(m0[1], m1[1], 0.75), lerp(m0[2], m1[2], 0.75)], 0.2, 8));
    P.add(sup2, gRod([lerp(m0[0], m1[0], 0.2), lerp(m0[1], m1[1], 0.2), lerp(m0[2], m1[2], 0.2)], [lerp(f0[0], f1[0], 0.75), lerp(f0[1], f1[1], 0.75), lerp(f0[2], f1[2], 0.75)], 0.2, 8));
    [[f0, f1], [m0, m1]].forEach(([a]) => P.add(sup2, gCyl(0.75, 0.75, 0.12, 14, a[0], a[1] + 0.05, a[2]), NS));
    [31.6, 34.6, 37.4].forEach(x => P.add(sup2, gCyl(0.22, 0.22, 2.0, 10, x, 22.6, s * 5.8), NS));
    stairs(P, [26.1, 21.6, s * 3.0], [28.7, 24.28, s * 3.0], 0.7, railC);
  });
  P.add(sup2, gRod([43.4, 19.0, -4.5], [43.4, 19.0, 4.5], 0.2, 8));
  [-1, 1].forEach(s => { P.line([[43.1, H.top(43.1), s * 3.6], [45.6, 23.4, s * 5.6]], [0.03, 0, 0]); P.line([[40.0, H.top(40), s * 5.3], [40.4, 23.4, s * 7.9]], [0.03, 0, 0]); });
  hullLines(P, H, [-30, 1.2 + 0.01, 24, 40], hm.xOf);
  wallKit(P, M, TA, 12.35, [['ring', 3, 0.5, 1.5], ['hose', 6, 0.3, 1.2], ['vent', 1, 0.7, 2.2], ['ring', 15, 0.5, 1.5], ['hose', 12, 0.6, 1.2], ['vent', 17, 0.4, 2.2]]);
  wallKit(P, M, TB, 15.4, [['ring', 5, 0.5, 1.5], ['vent', 2, 0.5, 2.2], ['ring', 13, 0.5, 1.5], ['vent', 16, 0.5, 2.2], ['hose', 19, 0.25, 1.2]]);
  // guindaste offshore de ré (creme) e convés de trabalho
  const aftCrane = knuckleCrane(P, M, { pos: [-20.5, 3.4, 5.2], pedH: 3.8, pedR: 1.35, slew: 0.12, boomL: 8.6, boomA: 0.4, jibL: 6.8, jibRel: -2.72, mat: sup2, band: K.mat(0xe0742c, { rough: 0.55 }), cab: -1, boomW: 1.05, lights: true, houseH: 2.7, houseL: 4.6, houseW: 3.2, roofRail: railC });
  [[-41, -5.4, 0x2f7a4f], [-41, -2.75, 0x2c5f86], [-33.5, -5.4, 0xc98a1f]].forEach(([x, z, c]) => container(P, M, x, 3.4, z, c));
  P.add(M.steel, gBox(3.0, 1.2, 2.0, -27.8, 4.0, -5.2)); P.add(M.galv, gBox(2.9, 0.06, 1.9, -27.8, 4.62, -5.2), NS);   // cesta de carga
  [-1, 1].forEach(s => {
    winch(P, M, -46.2, 3.4, s * 5.4, HP * s, 1.8, 0.5);
    [-47.6, -36.5, -24.5, -14.5].forEach(x => bitt(P, M.dark, x, 3.4, s * 8.2));
    P.add(M.steel, gCyl(0.35, 0.42, 0.9, 12, -47.8, 3.85, s * 2.5)); P.add(M.dark, gCyl(0.42, 0.42, 0.1, 12, -47.8, 4.35, s * 2.5), NS);
    floodlight(P, M, -12.1, 7.6, s * 2.5, PI, 0.55);
  });
  seams(D, H, [[xa0 + 0.1, -12.05, 0.72, 3.4], [-11.95, 1.15, 0.72, 8.45], [1.25, 45.5, 0.72, x => H.top(x) - H.edge(x) - 0.05]]);
  { const tt = textTex(name, { weight: 600, spacing: 0.1 }), w = 8.4; wallDecal(D, tt, new THREE.Matrix4().makeRotationY(-HP).setPosition(hm.xOf(2.45) - 0.03, 2.45, 0), w, w / aspectOf(tt), 0); }
  P.build(ship); D.build(ship);
  ship.userData.coat = hullCoat(ship, H);   // ferrugem, primer e frentes do costado (2.3, 2.1)
  // forma do casco (people.js apoia peças no costado; underwater.js assenta túneis, caixas de mar, hélices e lemes e
  // projeta as cáusticas sobre a própria malha do casco)
  ship.userData.hull = { zs: (x, y) => H.zs(x, y), top: (x) => H.top(x), boot: H.boot, keelAt: (x) => H.keelAt(x), mesh: hm.mesh };
  ship.userData.crane = { hook: aftCrane.hook };   // gancho do guindaste de ré (ndt.js pendura o peso de teste do 5.2)
  return ship;
}
// nicho da âncora: moldura, fundo escuro, âncora tipo Hall alojada e escorrido
function anchorPocket(P, M, H, x, y, s, hullM) {
  P.add(K.mat(0x1c2730, { tri: 'painted', rough: 0.8, aS: 0.5 }), hullPatch(H, x - 0.95, x + 0.95, y - 0.75, y + 0.75, s, 0.02, 3, 2), NS);
  [[x - 1.05, x + 1.05, y + 0.72, y + 0.86], [x - 1.05, x + 1.05, y - 0.86, y - 0.72]].forEach(([a, b, c, d]) => P.add(hullM, hullPatch(H, a, b, c, d, s, 0.07, 3, 1), NS));
  const T = hullFrame(H, x, y - 0.2, s, 0.12);
  P.add(M.chain, at4(new THREE.BoxGeometry(0.28, 1.0, 0.22), T.clone().multiply(T4(0, 0.15, 0))), NS);
  P.add(M.chain, at4(new THREE.BoxGeometry(1.25, 0.32, 0.3), T.clone().multiply(T4(0, -0.38, 0))), NS);
  [-1, 1].forEach(u => P.add(M.chain, at4(new THREE.BoxGeometry(0.3, 0.5, 0.26), T.clone().multiply(T4(u * 0.55, -0.22, 0, 0, 1, 1, 1, 0, u * 0.5))), NS));
}
function stepDoor(P, M, x, y, z) { [-1, 1].forEach(s => { P.add(M.steel, gBox(0.06, 2.0, 0.9, x - 0.04, y + 1.05, s * z)); P.add(M.frame, gBox(0.04, 2.14, 1.04, x - 0.02, y + 1.05, s * z)); }); }
function container(P, M, x, y, z, c, L = 6.06) {
  const m = K.mat(c, { tri: 'container', rough: 0.6, metal: 0.3 });
  P.add(m, gBox(L, 2.59, 2.44, x, y + 1.295, z), E);
  [-1, 1].forEach(a => [-1, 1].forEach(b => P.add(M.dark, gBox(0.18, 2.6, 0.18, x + a * (L / 2 - 0.09), y + 1.3, z + b * 1.13), NS)));
  P.add(M.dark, gBox(0.04, 2.3, 2.2, x + L / 2 + 0.01, y + 1.3, z), NS);
}
// heliponto: chapa octogonal, pintura (textura), viga de borda, vigas radiais, rede de proteção e luzes
function heliDeck(g, P, M, o) {
  const { cx, y, flat } = o, S = flat / Math.cos(PI / 8), D = 2 * flat, oct = [];
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * PI / 4; oct.push([cx + S * Math.cos(a), S * Math.sin(a)]); }
  P.add(M.dark, gPrism(oct, y - 0.3, oct, y - 0.02, true, true), E);
  // superfície pintada
  const pos = [cx, y, 0], uv = [0.5, 0.5], idx = [];
  oct.forEach(([x, z]) => { pos.push(x, y, z); uv.push((x - cx) / (2 * S) + 0.5, 0.5 - z / (2 * S)); });
  for (let i = 0; i < 8; i++) idx.push(0, 1 + (i + 1) % 8, 1 + i);
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals();
  const top = new THREE.Mesh(tg, K.mat(0xffffff, { map: helideckTex(S, D, o.label), rough: 0.8 })); top.position.y = 0.005; top.receiveShadow = true; top.userData.noEdges = true; g.add(top);
  // viga de borda e calha
  for (let i = 0; i < 8; i++) { const a = oct[i], b = oct[(i + 1) % 8]; P.add(o.girder, gBeam([a[0], y - 0.45, a[1]], [b[0], y - 0.45, b[1]], 0.25, 0.55), NS); P.add(M.dark, gBeam([a[0], y + 0.06, a[1]], [b[0], y + 0.06, b[1]], 0.12, 0.12), NS); }
  // vigas radiais e anel interno
  oct.forEach(([x, z]) => P.add(o.girder, gBeam([cx, y - 0.65, 0], [x, y - 0.65, z], 0.3, 0.75), NS));
  for (let i = 0; i < 8; i++) { const a = oct[i], b = oct[(i + 1) % 8]; P.add(o.girder, gBeam([lerp(cx, a[0], 0.55), y - 0.6, a[1] * 0.55], [lerp(cx, b[0], 0.55), y - 0.6, b[1] * 0.55], 0.25, 0.6), NS); }
  [-6, -2, 2, 6].forEach(z => { const L = Math.sqrt(Math.max(0, flat * flat - z * z * 0.2)); P.add(o.girder, gBeam([cx - L + 0.6, y - 0.55, z], [cx + L - 0.6, y - 0.55, z], 0.22, 0.45), NS); });
  // prateleira de rede (inclinada para cima), tubo de borda e suportes
  const out = o.out ?? 0.95, netPos = [], netUv = [], netIdx = [];
  for (let i = 0; i < 8; i++) {
    const a = oct[i], b = oct[(i + 1) % 8], k = (S + out) / S, A2 = [cx + (a[0] - cx) * k, a[1] * k], B2 = [cx + (b[0] - cx) * k, b[1] * k], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n0 = netPos.length / 3;
    netPos.push(a[0], y - 0.05, a[1], b[0], y - 0.05, b[1], B2[0], y + 0.22, B2[1], A2[0], y + 0.22, A2[1]); netUv.push(0, 0, L / 0.5, 0, L / 0.5, out / 0.5, 0, out / 0.5);
    netIdx.push(n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3);
    P.add(M.galv, gRod([A2[0], y + 0.22, A2[1]], [B2[0], y + 0.22, B2[1]], 0.05, 6), NS);
    [0, 0.5].forEach(t => { const p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)], q = [lerp(A2[0], B2[0], t), lerp(A2[1], B2[1], t)]; P.add(M.galv, gRod([p[0], y - 0.3, p[1]], [q[0], y + 0.22, q[1]], 0.035, 4), NS); });
    for (let t = 0.17; t < 1; t += 0.33) { const p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; P.inst('hlight', new THREE.BoxGeometry(0.16, 0.12, 0.16), M.green, T4(p[0], y + 0.08, p[1]), NS); }
  }
  const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(netPos, 3)); ng.setAttribute('uv', new THREE.Float32BufferAttribute(netUv, 2)); ng.setIndex(netIdx); ng.computeVertexNormals();
  const net = new THREE.Mesh(ng, K.realize(new THREE.MeshStandardMaterial({ map: netTex(), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8, metalness: 0.2 })));
  net.userData.noEdges = true; net.castShadow = true; g.add(net);
}

// =====================================================================================================
// PSV Ilha do Mosqueiro (~87 × 18,8 m) com duas bobinas de flexível no convés de carga
// =====================================================================================================
function mosqHull() {
  const xf = 43.5, ym = 0.6;
  const sheer = (x, sd = 0) => { const q = x + sd * 1e-4; return q < 14.2 ? 6.1 : 9.8 + 0.8 * Math.pow(clamp((q - 14.2) / 29.3, 0, 1), 1.6); };
  return hullDef({
    B2: 9.4, xa: -43.5, xf, ym, y0: -4.5, ytop: 13,
    stem: y => y < ym ? xf - 0.16 * (ym - y) ** 2 : xf - 0.0095 * (y - ym) ** 2,
    entry: y => { const u = clamp((y + 4.5) / 15, 0, 1); return [lerp(5, 18, Math.pow(u, 0.8)), lerp(1.5, 2.05, u), lerp(0.95, 1.55, Math.pow(u, 1.2))]; },
    aft: (x, y) => { const s = clamp((-37 - x) / 6.5, 0, 1); return 1 - s * s * lerp(0.14, 0.025, clamp((y + 1) / 6, 0, 1)); },
    keel: x => x > -18 ? -4.5 : -4.5 + 2.9 * Math.pow((-18 - x) / 25.5, 1.7),
    bilge: x => x > 22 ? lerp(2.0, 0.35, clamp((x - 22) / 14, 0, 1)) : x < -28 ? lerp(2.0, 1.2, clamp((-28 - x) / 15.5, 0, 1)) : 2.0,
    sheer, edgeR: () => 0.1,
    boot: 2.85, levels: levels(-4.5, 11.5, 0.5, [2.85]),
    spacing: x => x < -36 ? 0.8 : x < 14 ? 2.2 : x < 38 ? 0.75 : x < 42 ? 0.45 : 0.22,
    breaks: [14.2], rake: 0.05,
  });
}

export function ilhaDoMosqueiro(tex) {
  const ship = new THREE.Group(), P = new Parts(), D = new Decals(), M = pal(), H = mosqHull();
  const blue = K.mat(0x0a548a, { tri: 'painted', triScale: 16, aS: 0.13, nS: 0.04, rS: 0.3, rough: 0.46, metal: 0.25, side: THREE.DoubleSide }), red = K.mat(0x9a2c27, { tri: 'painted', triScale: 8, aS: 0.25, nS: 0.06, rough: 0.6, metal: 0.15, side: THREE.DoubleSide });
  const white = K.mat(0xeef0ee, { tri: 'painted', triScale: 5, rough: 0.6, aS: 0.1, nS: 0.08 }), white2 = K.mat(0xe2e5e4, { tri: 'painted', triScale: 4, rough: 0.6, aS: 0.16, nS: 0.12 });
  const redRail = K.mat(0xc8302a, { rough: 0.5, metal: 0.3 }), navy = K.mat(0x1d2c44, { tri: 'painted', rough: 0.5, metal: 0.4, aS: 0.35 });
  const cradleM = K.mat(0x334155, { tri: 'painted', rough: 0.6, metal: 0.4 }), lining = K.mat(0x7f8a92, { tri: 'painted', rough: 0.7, aS: 0.4 });
  const fcDeck = K.mat(0x4d5a63, { tri: 'painted', rough: 0.85, aS: 0.45 });

  // ---- casco, espelho, degrau do castelo e conveses
  const hm = hullMesh(H, blue, red); ship.add(hm.mesh);
  P.add(blue, hm.transomTop, E); P.add(red, hm.transomBot);
  P.add(white, stepFace(H, 14.2, 5.0), E);
  const xa0 = hm.xOf(5.0), fcY = x => H.top(x) - 1.0;
  P.add(M.deck, gDeck(H, xa0, 14.2, () => 5.0, x => H.zs(x, 5.0) - 0.02), E);
  P.add(fcDeck, gDeck(H, 14.2, H.deckEnd - 0.4, fcY, x => H.zs(x, fcY(x)) - 0.12, 0.1), E);
  const tie = new THREE.Mesh(new THREE.PlaneGeometry(56, 17).rotateX(-HP), K.realize(new THREE.MeshStandardMaterial({ map: gridTex().clone(), transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 })));
  tie.material.map.repeat.set(56 / 1.2, 17 / 1.2); tie.material.map.needsUpdate = true; tie.position.set(-14.8, 5.01, 0); tie.userData.noEdges = true; tie.receiveShadow = true; ship.add(tie);
  // borda falsa: forro interno, faixas coloridas, verdugo (defensa) e pneus
  [-1, 1].forEach(s => {
    P.add(lining, hullPatch(H, xa0 + 0.05, 14.15, 5.0, 6.08, s, -0.03, 26, 1, true), NS);
    [[-43.6, -28, 0x55a35a], [-28, -6, 0xeba61f], [-6, 14.16, 0xd04a27]].forEach(([a, b, c]) => P.add(K.mat(c, { tri: 'painted', rough: 0.6, aS: 0.3, nS: 0.5 }), hullPatch(H, Math.max(a, xa0 + 0.02), b, 5.0, 6.08, s, 0.025, 12, 1)));
    const cap = []; for (let x = xa0; x <= 14.19; x += 2.0) cap.push(x); cap.push(14.2);
    for (let i = 0; i < cap.length - 1; i++) { const a = cap[i], b = cap[i + 1]; P.add(M.dark, gBeam([a, 6.13, s * (H.zs(a, 6.1) - 0.05)], [b, 6.13, s * (H.zs(b, 6.1) - 0.05)], 0.2, 0.07), NS); P.add(navy, gBeam([a, 4.72, s * (H.zs(a, 4.7) + 0.1)], [b, 4.72, s * (H.zs(b, 4.7) + 0.1)], 0.22, 0.26), NS); }
    for (let x = -40.5; x < 13; x += 4.6) { const T = hullFrame(H, x, 3.95, s, 0.32); P.inst('tyre', new THREE.TorusGeometry(0.42, 0.2, 8, 14), M.rubber, T); P.add(M.chain, gRod([x, 4.6, s * (H.zs(x, 4.6) + 0.15)], [x, 4.35, s * (H.zs(x, 4.3) + 0.3)], 0.025, 4), NS); }
    for (let x = -42; x < 13.5; x += 2.0) P.add(lining, gBox(0.04, 0.95, 0.3, x, 5.5, s * (H.zs(x, 5.5) - 0.18)), NS);
  });
  { const w = H.zs(xa0, 6.1); P.add(lining, gBox(0.04, 1.06, 2 * w - 0.1, xa0 + 0.04, 5.55, 0), NS); P.add(K.mat(0x55a35a, { tri: 'painted', rough: 0.6, aS: 0.3 }), gBox(0.03, 1.05, 2 * w - 0.3, hm.xOf(5.55) - 0.02, 5.55, 0), NS); P.add(M.dark, gBox(0.22, 0.07, 2 * w, xa0 + 0.08, 6.13, 0), NS); }
  // bulwark do castelo com corrimão vermelho
  [-1, 1].forEach(s => { const pts = []; for (let x = 14.4; x < H.deckEnd - 0.3; x += 1.6) pts.push([x, s * (H.zs(x, H.top(x)) - 0.08)]); for (let i = 0; i < pts.length - 1; i++) P.add(redRail, gBeam([pts[i][0], H.top(pts[i][0]) + 0.05, pts[i][1]], [pts[i + 1][0], H.top(pts[i + 1][0]) + 0.05, pts[i + 1][1]], 0.16, 0.08), NS); });
  // ---- marcas do casco
  const sym = tex.symbolWhite, sa = aspectOf(sym, 482 / 420);
  if (tex.hullLogo) hullDecal(D, H, tex.hullLogo, 30.8, 6.9, 10.5, 10.5 / aspectOf(tex.hullLogo, 8.15));   // logo horizontal na proa
  else hullDecal(D, H, sym, 32.3, 6.75, 4.7, 4.7 / sa);
  const nt = textTex('ILHA DO MOSQUEIRO', { weight: 700, spacing: 0.12 }); hullDecal(D, H, nt, 33.6, 9.62, 7.0, 7.0 / aspectOf(nt));
  hullDecal(D, H, nt, -36, 5.55, 5.4, 5.4 / aspectOf(nt), [-1, 1], 0.06);
  [34, 36.2, 38.4].forEach(x => hullDecal(D, H, thrusterTex(), x, 4.0, 0.75, 0.75));
  [[41.2], [-42], [-2]].forEach(([x]) => hullDecal(D, H, draftTex(), x, 2.6, 0.45, 3.6));
  hullDecal(D, H, plimsollTex(), -8, 3.6, 1.5, 0.75);
  [40.6, 22].forEach((x, i) => hullDecal(D, H, streakTex(), x, i ? 6.2 : 5.8, 0.7, 2.6, [-1, 1], 0.045, 0.7));
  [-1, 1].forEach(s => {
    const PORT = new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14).rotateX(HP), RIM = new THREE.CylinderGeometry(0.27, 0.27, 0.04, 14).rotateX(HP);
    [17, 19.2, 21.4, 23.6, 26, 28.4, 37.5, 39.5].forEach(x => { P.inst('vig', PORT, M.glass, hullFrame(H, x, 7.8, s, 0.03)); P.inst('vigr', RIM, M.galv, hullFrame(H, x, 7.8, s, 0.015)); });
    const WIN = new THREE.BoxGeometry(0.9, 0.7, 0.06); [15.4, 16.6].forEach(x => P.inst('hw', WIN, M.glass, hullFrame(H, x, 6.6, s, 0.03)));
    anchorPocket(P, M, H, 41.2, 7.8, s, blue);
  });

  // ---- superestrutura branca à vante (frente inclinada, passadiço envidraçado de 360°)
  const wF = x => H.zs(x, fcY(x)) - 0.12;
  const AFT = tier(P, white, rrect(15.0, 22.2, 5.6, 0.5, 2), 8.6, null, 15.4, { lip: 0.25, lipMat: white2 });
  const p1 = hullPlan(wF, 22.0, 36.6, 8.9, 0.45, 3.0, 8), T1 = tier(P, white, p1, 8.6, rakeP(p1, 36.6, 4.0, -0.7), 12.1, { lip: 0.28, lipMat: white2 });
  const p2 = hullPlan(wF, 22.0, 35.6, 8.6, 0.9, 3.0, 8), T2 = tier(P, white, p2, 12.1, rakeP(p2, 35.6, 4.0, -0.7), 15.4, { lip: 0.28, lipMat: white2 });
  const bp = hullPlan(() => 8.4, 18.0, 33.6, 8.4, 0, 3.0, 2), b1 = rakeP(bp, 33.6, 3.4, 0.12), b2 = rakeP(bp, 33.6, 3.4, 0.6);
  tier(P, white, bp, 15.4, b1, 16.1, { top: false });
  const TCg = { pb: b1, y0: 16.1, pt: b2, y1: 17.85 }; P.add(M.glass, gPrism(b1, 16.1, b2, 17.85, false), NS);
  tier(P, white, b2, 17.85, b2, 18.3, { lip: 0.45, lipMat: white2 });
  for (let i = 0; i < b1.length; i++) {   // molduras pretas largas: janelas individuais
    const e = edgeInfo(TCg, i, 17.0), cnt = Math.max(1, Math.round(e.L / 1.25));
    for (let k = 0; k <= cnt; k++) P.add(M.black, at4(new THREE.BoxGeometry(0.32, 1.8, 0.08), wallFrame(TCg, i, k / cnt, 17.0), 0.03), NS);
  }
  P.add(white2, gPrism(offsetPlan(bp, 0.02), 15.4, offsetPlan(bp, 0.02), 15.42, true, true), NS);
  windowsOn(P, T1, 10.6, M.glass, M.black, { step: 1.9, w: 0.9, h: 0.9, faces: (nx, nz) => Math.abs(nz) > 0.6 });
  windowsOn(P, T2, 13.8, M.glass, M.black, { step: 1.8, w: 0.9, h: 0.9, faces: (nx, nz) => Math.abs(nz) > 0.6 || nx > 0.6 });
  windowsOn(P, AFT, 10.6, M.glass, M.black, { step: 2.2, w: 0.8, h: 0.8, faces: (nx, nz) => Math.abs(nz) > 0.6 });
  windowsOn(P, AFT, 14.1, M.glass, M.black, { step: 2.2, w: 0.8, h: 0.8, margin: 0.4, faces: (nx, nz) => nx < -0.9 });
  { const lt = tex.logoCboDark, la = aspectOf(lt, 3.65); [-1, 1].forEach(s => wallDecal(D, lt, T4(18.6, 13.6, s * 5.6, s > 0 ? 0 : PI), 4.0, 4.0 / la)); }
  [[T1, 8.6], [T2, 12.1]].forEach(([T, y]) => { const n = T.pb.length; doorOn(P, T, n - 1, 0.25, y, M.steel, M.frame); doorOn(P, T, 1, 0.1, y, M.steel, M.frame); });
  doorOn(P, AFT, 5, 0.5, 8.6, M.steel, M.frame);
  stepDoor(P, M, 14.2, 5.0, 4.0);
  // pilares do passadiço em balanço e asas
  [-1, 1].forEach(s => {
    [18.6, 20.6].forEach(x => P.add(white2, gCyl(0.2, 0.2, 3.3, 10, x, 13.75, s * 7.6), NS));
    P.add(white, gBox(3.9, 0.2, 2.5, 31.5, 15.3, s * 9.65), E); P.add(white, gBox(3.9, 0.9, 0.08, 31.5, 15.85, s * 10.88), NS);
    P.add(white, gBox(0.08, 0.9, 2.5, 29.56, 15.85, s * 9.65), NS);
    P.add(redRail, gBox(4.0, 0.08, 0.14, 31.5, 16.33, s * 10.86), NS);
    [30.1, 32.9].forEach(x => P.add(white2, gBeam([x, 14.0, s * 7.2], [x, 15.15, s * 10.6], 0.16, 0.24, [0, 0, s]), NS));
  });
  // balaustradas vermelhas, escadas amarelas
  railTier(P, T1.pt, 12.26, redRail, (a, b) => Math.min(a[0], b[0]) > 22.5 && Math.max(a[0], b[0]) < 34.5 && Math.abs(Math.abs(a[1]) - 7.7) < 0.6);
  railTier(P, T2.pt, 15.56, redRail, (a, b) => Math.min(a[0], b[0]) > 19 && Math.max(a[0], b[0]) < 33);
  railTier(P, b2, 18.46, redRail, () => false, { inset: 0.0 });
  railTier(P, AFT.pt, 15.56, redRail, (a, b) => Math.min(a[0], b[0]) > 17.9);
  [-1, 1].forEach(s => { const pts = []; for (let x = 14.6; x < 22; x += 1.5) pts.push([x, s * (H.zs(x, 8.8) - 0.3)]); railPath(P, pts, 8.75, redRail); });
  stairs(P, [14.6, 8.85, -4.4], [14.6, 15.45, 0.8], 0.75, M.yellow); stairs(P, [19.0, 12.15, 6.6], [21.4, 15.45, 6.6], 0.8, M.yellow);
  P.add(M.steel, gBox(2.6, 0.12, 1.1, 18.0, 12.1, 6.6), NS); railPath(P, [[16.7, 7.15], [19.3, 7.15]], 12.16, M.yellow);
  stairs(P, [15.2, 8.85, 7.2], [17.4, 12.15, 7.2], 0.8, M.yellow);
  // mastro treliçado preto com plataformas, vergas, radares e cúpulas
  latticeMast(P, M, 27.0, 18.3, 29.4, redRail);
  P.add(M.black, gRod([27.2, 24.5, 0], [31.6, 18.3, 0], 0.09, 6));
  dome(P, M, 29.6, 18.3, -3.4, 0.75, 1.1); dome(P, M, 31.2, 18.3, 3.0, 0.62, 1.5); dome(P, M, 24.6, 18.3, 3.4, 0.55, 1.6); dome(P, M, 30.6, 18.3, 5.8, 0.45, 0.9);
  [[25.5, -2.6, 5.5], [24.2, 1.5, 4.6], [32.3, -5.6, 3.6]].forEach(([x, z, h]) => P.add(M.galv, gRod([x, 18.3, z], [x, 18.3 + h, z], 0.035, 4), NS));
  [-1, 1].forEach(s => { P.add(M.black, gCyl(0.38, 0.38, 3.8, 12, 20.4, 20.2, s * 2.2)); P.add(M.black, gCyl(0.42, 0.42, 0.25, 12, 20.4, 22.1, s * 2.2), NS); });
  // balsas, bote de resgate, guindaste branco (Palfinger), equipamentos do castelo
  [-1, 1].forEach(s => { floodlight(P, M, 22.0, 11.6, s * 6.2, PI, 0.7); floodlight(P, M, 36.0, 11.6, s * 3, 0, 0.7); });
  raftRack(P, M, 21.0, 8.8, 7.9, 3, 1); raftRack(P, M, 16.3, 15.4, -4.0, 2, -1); raftRack(P, M, 16.3, 15.4, 4.0, 2, 1);
  rescueBoat(P, M, 18.6, 8.8, -7.3);
  [16.2, 21.0].forEach(x => { P.add(white2, gBeam([x, 8.8, -5.5], [x, 12.6, -6.1], 0.22, 0.3, [1, 0, 0])); P.add(white2, gBeam([x, 12.6, -6.1], [x, 12.8, -7.3], 0.2, 0.26, [0, 1, 0])); P.add(M.dark, gRod([x, 12.7, -7.3], [x, 10.1, -7.3], 0.025, 4), NS); });
  knuckleCrane(P, M, { pos: [15.8, 8.8, 7.0], pedH: 1.4, pedR: 0.6, slew: PI + 0.06, boomL: 7.5, boomA: 0.1, jibL: 4.2, jibRel: -0.25, mat: white2, cab: -1, boomW: 0.55, houseH: 1.3, small: true, hookY: 9.4 });
  [-1, 1].forEach(s => { bitt(P, M.dark, 39.5, fcY(39.5), s * 3.4); winch(P, M, 36.9, fcY(36.9), s * 2.4, 0, 1.4, 0.38); });
  P.add(M.black, gRod([42.2, fcY(42.2), 0], [42.2, fcY(42.2) + 3.0, 0], 0.06, 6)); P.add(M.lamp, gBox(0.2, 0.2, 0.2, 42.2, fcY(42.2) + 3.0, 0), NS);
  // ---- convés de carga: grades de carga, bobinas e berços, plataformas amarelas, guindastes de ré
  [-1, 1].forEach(s => {
    const z = s * 8.55, pts = []; for (let x = -42.5; x < 13.6; x += 2.0) pts.push([x, z]);
    pts.forEach(([x]) => P.inst('cr', new THREE.BoxGeometry(0.22, 2.2, 0.22).translate(0, 1.1, 0), navy, T4(x, 5.0, z)));
    P.add(navy, gBox(56.2, 0.24, 0.3, -14.5, 7.12, z)); P.add(navy, gBox(56.2, 0.16, 0.22, -14.5, 6.1, z), NS);
  });
  const reels = [];
  [-4, -18].forEach(x => {
    [-1, 1].forEach(s => {   // berços: vigas de base e selas côncavas sob as flanges (topo central em 6,65)
      P.add(cradleM, gBox(8.4, 0.6, 0.5, x, 5.3, s * 2.42), E);
      const sh = new THREE.Shape(); sh.moveTo(-2.2, 0); sh.lineTo(2.2, 0); sh.lineTo(2.2, 7.08 - 5.6);
      for (let k = 0; k <= 10; k++) { const u = 2.2 - 4.4 * k / 10; sh.lineTo(u, 11.6 - Math.sqrt(25.0 - u * u) + 0.02 - 5.6); }
      sh.lineTo(-2.2, 0);
      const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.46, bevelEnabled: false }); sg.translate(x, 5.6, s * 2.42 - 0.23); P.add(cradleM, sg, E);
      [-3.4, 3.4].forEach(u => P.add(cradleM, gBox(0.4, 0.6, 5.4, x + u, 5.3, 0), NS));
      // plataformas laterais com guarda-corpo amarelo (fora do prisma da bobina)
      const zc = s * 4.2;
      [-2.6, 2.6].forEach(u => [-0.7, 0.7].forEach(v => P.add(cradleM, gBox(0.22, 3.0, 0.22, x + u, 6.5, zc + v), NS)));
      P.add(M.steel, gBox(5.6, 0.14, 1.7, x, 8.05, zc), NS);
      railPath(P, [[x - 2.8, zc - s * 0.85], [x + 2.8, zc - s * 0.85], [x + 2.8, zc + s * 0.85], [x - 2.8, zc + s * 0.85]], 8.12, M.yellow, { step: 1.2 });
      ladder(P, x + 2.95, 5.0, 8.1, zc, M.yellow, HP);
      P.add(M.yellow, gBox(1.2, 1.0, 0.9, x - 1.8, 5.5, s * 3.6));
    });
    const r = reelMesh(10, 5, 0x1e2a3a, 0x24364a); r.position.set(x, 11.6, 0); ship.add(r); reels.push(r);
  });
  // guindastes de ré (azul-marinho) com descansos de lança treliçados
  knuckleCrane(P, M, { pos: [-37.2, 5.0, 6.1], pedH: 4.4, pedR: 1.0, slew: 0.0, boomL: 8.5, boomA: 0.05, jibL: 3.2, jibRel: -0.15, mat: navy, cab: -1, boomW: 0.85, hookY: 7.6 });
  knuckleCrane(P, M, { pos: [-31.0, 5.0, -6.1], pedH: 4.4, pedR: 1.0, slew: PI, boomL: 7.9, boomA: 0.05, jibL: 2.5, jibRel: -0.15, mat: navy, cab: 1, boomW: 0.85, hookY: 7.6 });
  [[-28.0, 6.1], [-40.2, -6.1]].forEach(([x, z]) => latticeTower(P, M, x, 5.0, z, 4.6, navy));
  hullLines(P, H, [-25, 0, 14.21, 30], hm.xOf);
  wallKit(P, M, T1, 8.6, [['ring', 4, 0.5, 1.5], ['hose', 2, 0.4, 1.2], ['ring', 14, 0.5, 1.5], ['vent', 16, 0.5, 2.2]]);
  wallKit(P, M, T2, 12.1, [['ring', 3, 0.5, 1.5], ['vent', 5, 0.5, 2.2], ['ring', 15, 0.5, 1.5], ['hose', 13, 0.5, 1.2]]);
  wallKit(P, M, AFT, 8.6, [['ring', 2, 0.5, 1.6], ['ring', 9, 0.5, 1.6], ['hose', 5, 0.8, 1.2]]);
  [-1, 1].forEach(s => { winch(P, M, -40.8, 5.0, s * 3.2, HP * s, 1.6, 0.45); bitt(P, M.dark, -42.4, 5.0, s * 6.8); floodlight(P, M, 14.0, 9.4, s * 5, PI, 0.6); });
  seams(D, H, [[xa0 + 0.1, 14.15, 0.72, 4.95], [14.25, 41.0, 0.72, x => H.top(x) - 0.15]]);
  { const tt = textTex('ILHA DO MOSQUEIRO', { weight: 700, spacing: 0.12 }), w = 7.6; wallDecal(D, tt, new THREE.Matrix4().makeRotationY(-HP).setPosition(hm.xOf(3.9) - 0.03, 3.9, 0), w, w / aspectOf(tt), 0); }
  P.build(ship); D.build(ship);
  return { group: ship, reels };
}
// mastro treliçado (4 montantes afunilados, travessas, plataformas, vergas e radares)
function latticeMast(P, M, x, y0, y1, plat) {
  const leg = (t) => lerp(0.85, 0.3, t), H = y1 - y0, corner = (t, a, b) => [x + a * leg(t), y0 + t * H, b * leg(t)];
  [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => P.add(M.black, gRod(corner(0, a, b), corner(1, a, b), 0.07, 6), E));
  for (let t = 0.1; t < 1; t += 0.12) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => corner(t, a, b)); for (let i = 0; i < 4; i++) P.add(M.black, gRod(c[i], c[(i + 1) % 4], 0.04, 4), NS); }
  [[0.3, 2.4], [0.58, 1.8]].forEach(([t, w]) => { const yy = y0 + t * H; P.add(plat, gBox(w + 0.6, 0.1, w, x, yy, 0), NS); railPath(P, [[x - w / 2, -w / 2], [x + w / 2, -w / 2], [x + w / 2, w / 2], [x - w / 2, w / 2]], yy, plat, { closed: true, step: 0.9, h: 0.9 }); });
  radar(P, M, x + 0.3, y0 + 0.3 * H + 0.05, 0, 3.4); radar(P, M, x, y0 + 0.58 * H + 0.05, 0, 2.6);
  const yy = y0 + 0.78 * H; P.add(M.black, gBox(0.14, 0.14, 4.6, x, yy, 0), NS); [-2.2, 2.2].forEach(z => P.add(M.lamp, gBox(0.18, 0.18, 0.18, x, yy - 0.15, z), NS));
  P.add(M.black, gRod([x, y1, 0], [x, y1 + 2.4, 0], 0.05, 5), NS);
}
function latticeTower(P, M, x, y, z, h, mat) {
  const c = [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]];
  c.forEach(([a, b]) => P.add(mat, gRod([x + a, y, z + b], [x + a * 0.7, y + h, z + b * 0.7], 0.07, 6)));
  for (let t = 0; t < 1; t += 0.25) for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], k0 = lerp(1, 0.7, t), k1 = lerp(1, 0.7, t + 0.25); P.add(mat, gRod([x + a[0] * k0, y + t * h, z + a[1] * k0], [x + b[0] * k1, y + (t + 0.25) * h, z + b[1] * k1], 0.04, 4), NS); }
  P.add(mat, gBox(1.2, 0.3, 1.2, x, y + h + 0.15, z), E); P.add(M.rubber, gBox(0.9, 0.12, 0.9, x, y + h + 0.36, z), NS);
}

// =====================================================================================================
// Rebocador portuário ASD (escolta do 3º navio), ~30 × 10,4 m
// =====================================================================================================
function tugHull() {
  const xf = 14.6, ym = 4.4;
  return hullDef({
    B2: 4.95, xa: -14.4, xf, ym, y0: -2.8, ytop: 4.8,
    stem: y => y < ym ? xf - 0.166 * (ym - y) ** 2 : xf - 2 * (y - ym) ** 2,
    entry: y => { const u = clamp((y + 2.8) / 7, 0, 1); return [lerp(-1, 2.5, u), lerp(1.6, 2.1, u), lerp(1.1, 1.9, u)]; },
    aft: (x, y) => { const s = clamp((-9.5 - x) / 4.9, 0, 1); return Math.sqrt(Math.max(0, 1 - Math.pow(s, 2.4) * lerp(0.6, 0.32, clamp((y + 1) / 4, 0, 1)))); },
    keel: x => x > -4 ? -2.8 : -2.8 + 2.2 * Math.pow(clamp((-4 - x) / 10.4, 0, 1), 1.5),
    bilge: x => x > 6 ? lerp(1.2, 0.3, clamp((x - 6) / 6, 0, 1)) : 1.2,
    sheer: x => 3.2 + 1.2 * Math.pow(clamp((x + 2) / 16.6, 0, 1), 1.8), edgeR: () => 0.08,
    boot: 1.0, levels: levels(-2.8, 5.0, 0.35, [1.0]),
    spacing: x => x < -10 ? 0.45 : x < 6 ? 1.2 : x < 12 ? 0.5 : 0.2,
    breaks: [], rake: 0,
  });
}
export function tug() {
  const g = new THREE.Group(), P = new Parts(), M = pal(), H = tugHull();
  const hull = K.mat(0x163a5c, { tri: 'painted', triScale: 10, aS: 0.15, nS: 0.04, rough: 0.5, metal: 0.2, side: THREE.DoubleSide }), red = K.mat(0xa8281f, { tri: 'painted', triScale: 6, aS: 0.25, nS: 0.06, rough: 0.6, side: THREE.DoubleSide });
  const white = K.mat(0xe9ecef, { tri: 'painted', triScale: 4.5, rough: 0.6, aS: 0.1, nS: 0.08 }), white2 = K.mat(0xdfe3e6, { tri: 'painted', triScale: 4, rough: 0.6, aS: 0.16, nS: 0.12 }), lining = K.mat(0x8b949b, { tri: 'painted', rough: 0.7, aS: 0.4 });
  const orange = K.mat(0xe2621b, { tri: 'painted', rough: 0.55, aS: 0.3 });
  const hm = hullMesh(H, hull, red); g.add(hm.mesh); P.add(hull, hm.transomTop, E); P.add(red, hm.transomBot);
  const dY = x => H.top(x) - 0.9;
  P.add(M.deck, gDeck(H, hm.xOf(dY(-14.4)) + 0.05, H.deckEnd - 0.3, dY, x => H.zs(x, dY(x)) - 0.03, 0.06), E);
  [-1, 1].forEach(s => P.add(lining, hullPatch(H, -14.2, H.deckEnd - 0.4, dY, x => H.top(x) - 0.1, s, -0.03, 30, 1, true), NS));
  // defensas: verdugo de borracha (perfil D) em todo o contorno, defensa cilíndrica de proa, pneus
  [-1, 1].forEach(s => {
    const pts = []; for (let x = -14.2; x <= 13.6; x += 0.8) pts.push(x);
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], ya = H.top(a) - 0.35, yb = H.top(b) - 0.35; P.add(M.rubber, gBeam([a, ya, s * (H.zs(a, ya) + 0.12)], [b, yb, s * (H.zs(b, yb) + 0.12)], 0.32, 0.38), NS); }
    for (let x = -11; x < 9; x += 2.2) P.inst('tyre', new THREE.TorusGeometry(0.45, 0.2, 8, 14), M.rubber, hullFrame(H, x, 1.95, s, 0.3));
    const cap = []; for (let x = -14.2; x <= H.deckEnd - 0.3; x += 1.2) cap.push(x);
    for (let i = 0; i < cap.length - 1; i++) { const a = cap[i], b = cap[i + 1]; P.add(M.dark, gBeam([a, H.top(a) + 0.04, s * (H.zs(a, H.top(a)) - 0.05)], [b, H.top(b) + 0.04, s * (H.zs(b, H.top(b)) - 0.05)], 0.18, 0.07), NS); }
  });
  { // defensa cilíndrica de proa contornando o bico (segue o costado logo abaixo do tosado) e defensa de popa
    const yb = x => H.top(x) - 0.45, ring = [];
    for (let x = 10.0; x < H.deckEnd - 0.05; x += 0.6) ring.push([x, yb(x), H.zs(x, yb(x)) + 0.4]);
    const xn = H.stem(yb(H.deckEnd)) + 0.32; ring.push([xn, yb(H.deckEnd), 0]);
    const full = [...ring.slice(0, -1).map(([x, y, z]) => [x, y, -z]), ring[ring.length - 1], ...ring.slice(0, -1).reverse()];
    P.add(M.rubber, gTube(full, 0.55, 10, 40)); P.line(full.map(([x, y, z]) => [x, y + 0.55, z]));
    const ys = H.top(-14.2) - 0.45, ws = H.zs(-14.2, ys);
    P.add(M.rubber, gTube([[-13.2, ys, -ws - 0.2], [-14.4, ys, -ws * 0.6], [-14.7, ys, 0], [-14.4, ys, ws * 0.6], [-13.2, ys, ws + 0.2]], 0.42, 8, 16), NS);
    // almofadas de borracha na roda (abaixo da defensa)
  }
  [-1, 1].forEach(s => { [11.4, 12.4].forEach(x => P.add(M.rubber, at4(new THREE.BoxGeometry(0.55, 2.1, 0.34), hullFrame(H, x, 2.6, s, 0.17)), NS)); });   // defensas de empurrar (proa)
  // casaria, timoneira com janelas em 360°, mastro, descargas
  const dp = rrect(-5.0, 5.4, 3.7, 0.8, 2), T1 = tier(P, white, dp, 2.4, null, 5.1, { lip: 0.22, lipMat: white2 });
  const wp = rrect(-0.6, 4.6, 3.05, 0.9, 2), w1 = rakeP(wp, 4.6, 2.0, 0.1), w2 = rakeP(offsetPlan(wp, 0.18), 4.78, 2.0, 0.45);
  tier(P, white, wp, 5.1, w1, 5.9, { top: false });
  P.add(M.glass, gPrism(w1, 5.9, w2, 7.25, false), NS);
  const TW = { pb: w1, y0: 5.9, pt: w2, y1: 7.25 };
  for (let i = 0; i < w1.length; i++) { const e = edgeInfo(TW, i, 6.6), cnt = Math.max(1, Math.round(e.L / 1.0)); for (let k = 0; k < cnt; k++) P.add(M.dark, at4(new THREE.BoxGeometry(0.09, 1.4, 0.07), wallFrame(TW, i, k / cnt, 6.6), 0.03), NS); }
  tier(P, white, w2, 7.25, w2, 7.6, { lip: 0.35, lipMat: white2 });
  windowsOn(P, T1, 3.9, M.glass, M.frame, { step: 1.6, w: 0.7, h: 0.6, faces: (nx, nz) => Math.abs(nz) > 0.7 });
  doorOn(P, T1, 5, 0.5, 2.4, M.steel, M.frame);
  railTier(P, offsetPlan(dp, 0.1), 5.25, white2, (a, b) => Math.min(a[0], b[0]) > -0.4 && Math.max(a[0], b[0]) < 4.4 && Math.abs(a[1]) < 3.3);
  railTier(P, w2, 7.75, white2, () => false, { inset: 0.05, h: 0.8 });
  P.add(M.white, gBeam([2.0, 7.6, -1.4], [2.6, 11.2, 0], 0.18, 0.18), E); P.add(M.white, gBeam([2.0, 7.6, 1.4], [2.6, 11.2, 0], 0.18, 0.18), E);
  P.add(M.white, gBox(0.2, 0.2, 2.4, 2.45, 10.2, 0), NS); radar(P, M, 2.2, 8.0, 0, 2.2); P.add(M.lamp, gCyl(0.15, 0.15, 0.3, 10, 2.6, 11.4, 0), NS);
  dome(P, M, 0.6, 7.6, -1.8, 0.35, 0.4); floodlight(P, M, 4.3, 7.8, 1.8, 0, 0.4); floodlight(P, M, 4.3, 7.8, -1.8, 0, 0.4); floodlight(P, M, -0.5, 7.7, 0, PI, 0.5);
  [-1, 1].forEach(s => { P.add(white2, gPrism(rrect(-3.6, -1.6, 0.6, 0.3, 2).map(([x, z]) => [x, z + s * 1.6]), 5.1, rrect(-3.5, -1.8, 0.5, 0.25, 2).map(([x, z]) => [x, z + s * 1.6]), 8.0, true), E); P.add(M.black, gCyl(0.22, 0.22, 0.6, 10, -2.6, 8.25, s * 1.6), NS); });
  // guincho de reboque na proa, gato de reboque, cabeços
  winch(P, M, 7.4, dY(7.4), 0, 0, 2.6, 0.7, orange);
  P.add(M.steel, gTube([[11.6, dY(11.6), -0.9], [11.9, dY(11.6) + 1.0, 0], [11.6, dY(11.6), 0.9]], 0.16, 6, 8));
  [-1, 1].forEach(s => { bitt(P, M.dark, 10.0, dY(10), s * 2.6, 0); bitt(P, M.dark, -11.5, dY(-11.5), s * 2.8, 0); });
  hullLines(P, H, [-8, 0, 8], hm.xOf);
  wallKit(P, M, T1, 2.4, [['ring', 1, 0.5, 1.5], ['ring', 8, 0.5, 1.5], ['hose', 10, 0.5, 1.2]]);
  P.add(M.steel, gBox(0.6, 1.2, 0.6, -9.0, dY(-9) + 0.6, 0)); P.add(M.dark, gBeam([-9.0, dY(-9) + 1.1, 0], [-11.0, dY(-9) + 0.9, 0], 0.2, 0.25), NS);
  P.build(g);
  return g;
}

// ---------- bobina de linha flexível (movida do site.js do kit) ----------
let REEL_GEO = null;
function reelGeoms() {
  if (REEL_GEO) return REEL_GEO;
  const parts = [];
  [-1, 1].forEach(s => {
    const disc = new THREE.CylinderGeometry(0.5, 0.5, 0.02, 40); disc.rotateX(Math.PI / 2); disc.translate(0, 0, s * 0.48); parts.push(disc);
    const rim = new THREE.TorusGeometry(0.49, 0.022, 6, 40); rim.translate(0, 0, s * 0.5); parts.push(rim);
    for (let k = 0; k < 8; k++) { const sp = new THREE.BoxGeometry(0.94, 0.04, 0.035); sp.rotateZ(k * Math.PI / 8); sp.translate(0, 0, s * 0.505); parts.push(sp); }
    const ring = new THREE.TorusGeometry(0.3, 0.018, 6, 32); ring.translate(0, 0, s * 0.505); parts.push(ring);
    const hub = new THREE.CylinderGeometry(0.11, 0.11, 0.07, 18); hub.rotateX(Math.PI / 2); hub.translate(0, 0, s * 0.51); parts.push(hub);
  });
  const axle = new THREE.CylinderGeometry(0.045, 0.045, 1.1, 10); axle.rotateX(Math.PI / 2); parts.push(axle);
  const flange = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
  const drum = new THREE.CylinderGeometry(0.43, 0.43, 0.94, 36, 1, false); drum.rotateX(Math.PI / 2);
  REEL_GEO = { flange, drum };
  return REEL_GEO;
}
let STRIPES = null;
function stripeTex() { // linha flexível enrolada no carretel (anéis)
  if (STRIPES) return STRIPES;
  const c = document.createElement('canvas'); c.width = 8; c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 64; i++) { const v = 0.78 + 0.22 * Math.cos((i / 64) * Math.PI * 2); x.fillStyle = `rgb(${255 * v | 0},${255 * v | 0},${255 * v | 0})`; x.fillRect(0, i, 8, 1); }
  STRIPES = new THREE.CanvasTexture(c); STRIPES.wrapS = STRIPES.wrapT = THREE.RepeatWrapping; STRIPES.repeat.set(1, 16); return STRIPES;
}
export class ReelBank {
  constructor() { this.items = []; }
  add(pos, yaw, d, w, drum, flange = 0x2a3038) { this.items.push({ pos, yaw, d, w, drum, flange }); }
  build() {
    const g = new THREE.Group(); if (!this.items.length) return g;
    const { flange, drum } = reelGeoms(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Mx = new THREE.Matrix4();
    const byFl = new Map(), byDr = new Map();
    this.items.forEach(it => { if (!byFl.has(it.flange)) byFl.set(it.flange, []); byFl.get(it.flange).push(it); if (!byDr.has(it.drum)) byDr.set(it.drum, []); byDr.get(it.drum).push(it); });
    const inst = (geo, mat, list, noEdges) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((it, i) => { q.setFromAxisAngle(Y, it.yaw); Mx.compose(it.pos, q, new THREE.Vector3(it.d, it.d, it.w)); im.setMatrixAt(i, Mx); });
      im.castShadow = true; im.receiveShadow = true; im.userData.noEdges = noEdges; g.add(im);
    };
    byFl.forEach((list, c) => inst(flange, M.painted(c, { rough: 0.5, metal: 0.45 }), list, true));
    byDr.forEach((list, c) => inst(drum, K.mat(c, { map: stripeTex(), rough: 0.55, metal: 0.05 }), list, false));
    return g;
  }
}
// bobina individual (as que entram na operação), com o mesmo desenho
export function reelMesh(d, w, drumC, flangeC = 0x2a3038) {
  const { flange, drum } = reelGeoms(), g = new THREE.Group();
  const f = new THREE.Mesh(flange, K.mat(flangeC, { tri: 'painted', rough: 0.5, metal: 0.45 })); f.scale.set(d, d, w); f.castShadow = true; f.receiveShadow = true; f.userData.noEdges = true; g.add(f);
  const r = new THREE.Mesh(drum, K.mat(drumC, { map: stripeTex(), rough: 0.55 })); r.scale.set(d, d, w); r.castShadow = true; r.receiveShadow = true; g.add(r);
  return g;
}
