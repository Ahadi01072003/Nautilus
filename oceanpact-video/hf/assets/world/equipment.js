// Equipamentos da operação de flexíveis — modelos procedurais detalhados: guindaste treliçado de esteiras,
// SPMT (Scheuerle/Kamag), carreta prancha, under roller, cavalete de roletes, escavadeira com tesoura de demolição,
// operário com EPI, giroflex e reel driver.
// Convenções: metros; eixo local +x = frente; repetições em InstancedMesh (Batch); peças pequenas com
// userData.noEdges e contornos ocultos ("proxy") só nos volumes principais, para o look wireframe de K.edgesOf.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as K from './kit.js';
import { person } from './figure.js';
import { lib } from './materials.js';

// =====================================================================================================
// utilitários
// =====================================================================================================
const PI = Math.PI, HALF = PI / 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const YUP = V(0, 1, 0), XAX = V(1, 0, 0);
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = V(), _d = V(), _s = V(), _e = new THREE.Euler();
const GEO = new Map();
const cached = (k, f) => { if (!GEO.has(k)) GEO.set(k, f()); return GEO.get(k); };
const unitCyl = (seg = 8, open = true) => cached(`ucyl${seg}${open}`, () => new THREE.CylinderGeometry(1, 1, 1, seg, 1, open));
const unitBox = () => cached('ubox', () => new THREE.BoxGeometry(1, 1, 1));
const HIDDEN = new THREE.MeshBasicMaterial({ color: 0x000000 });

const shade = (o, cast = true, recv = true) => { o.castShadow = cast; o.receiveShadow = recv; return o; };
function mesh(geo, mat, noEdges = false) { const m = shade(new THREE.Mesh(geo, mat)); if (noEdges) m.userData.noEdges = true; return m; }
function place(parent, o, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); parent.add(o); return o; }
const arcPts = (cx, cy, r, a0, a1, n) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return p; };
const interp = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) { const u = (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[i - 1] + (ys[i] - ys[i - 1]) * u; } return ys[ys.length - 1]; };

// geometrias para fundir
const bxG = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function cyG(r1, r2, h, seg, x = 0, y = 0, z = 0, axis = 'y', open = false) {
  const g = new THREE.CylinderGeometry(r1, r2, h, seg, 1, open);
  if (axis === 'x') g.rotateZ(-HALF); else if (axis === 'z') g.rotateX(HALF);
  return g.translate(x, y, z);
}
function merge(list) { const non = list.some(g => !g.index); return mergeGeometries(non ? list.map(g => g.index ? g.toNonIndexed() : g) : list); }
// torno: perfil [r, y] orientado de baixo para cima (normais para fora) — inverte se vier de cima para baixo
function lathe(profile, seg) { const p = profile[profile.length - 1][1] < profile[0][1] ? profile.slice().reverse() : profile; return new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), seg); }

// contornos ocultos: só geram arestas no wireframe (K.edgesOf percorre malhas invisíveis também)
function hide(m) { m.visible = false; m.castShadow = m.receiveShadow = false; return m; }
function proxyBox(w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = hide(new THREE.Mesh(unitBox(), HIDDEN)); m.scale.set(w, h, d); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m; }
function proxyLines(pairs) {   // pares de Vector3 [a0, b0, a1, b1, ...] → triângulos finíssimos (bordas livres = linhas)
  const pos = [], t = V(), p = V();
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    const a = pairs[i], b = pairs[i + 1]; t.subVectors(b, a); const L = t.length(); if (L < 1e-4) continue;
    p.crossVectors(t, Math.abs(t.y) < 0.9 * L ? YUP : XAX).setLength(0.004);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, a.x + p.x, a.y + p.y, a.z + p.z);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return hide(new THREE.Mesh(g, HIDDEN));
}

// círculo (contorno) de raio r no plano perpendicular ao eixo 'x' | 'y' | 'z', na posição c ao longo do eixo
function circlePairs(r, c, axis = 'z', n = 24, out = []) {
  const P = a => axis === 'z' ? V(r * Math.cos(a), r * Math.sin(a), c) : axis === 'x' ? V(c, r * Math.cos(a), r * Math.sin(a)) : V(r * Math.cos(a), c, r * Math.sin(a));
  for (let i = 0; i < n; i++) out.push(P(i * 2 * PI / n), P((i + 1) * 2 * PI / n));
  return out;
}
// caixa de cantos arredondados (destaque especular nas quinas) com contorno de caixa simples
function rbox(w, h, d, r, mat, { seg = 2, edges = true } = {}) {
  r = Math.max(0.002, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
  const g = cached(`rb${w}|${h}|${d}|${r}|${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, r));
  const m = mesh(g, mat, true); if (edges) m.add(proxyBox(w, h, d)); return m;
}
// perfil 2D no plano xy extrudado ao longo de z (centrado em z), com chanfro arredondado que não aumenta a silhueta
function extrudeXY(pts, depth, mat, { bevel = 0, bseg = 2, curve = 10, holes = null, edges = true, z = 0 } = {}) {
  const s = pts instanceof THREE.Shape ? pts : new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  if (holes) holes.forEach(h => s.holes.push(h instanceof THREE.Path ? h : new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1])))));
  const b = Math.min(bevel, depth * 0.45);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: bseg, curveSegments: curve });
  g.translate(0, 0, -(depth - 2 * b) / 2);
  const m = mesh(g, mat, true); m.position.z = z;
  if (edges) { const pg = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: Math.min(curve, 5) }); pg.translate(0, 0, -depth / 2); m.add(hide(new THREE.Mesh(pg, HIDDEN))); }
  return m;
}
// planta (x, z) extrudada na vertical, de y0 a y0 + h
function extrudeXZ(pts, h, y0, mat, opt = {}) { const m = extrudeXY(pts, h, mat, opt); m.rotation.x = HALF; m.position.y = y0 + h / 2; return m; }
const oct = (rx, rz, c) => [[-rx + c, -rz], [rx - c, -rz], [rx, -rz + c], [rx, rz - c], [rx - c, rz], [-rx + c, rz], [-rx, rz - c], [-rx, -rz + c]];

// lote de instâncias por (geometria, material): uma InstancedMesh por par no build()
class Batch {
  constructor() { this.L = new Map(); }
  add(geo, mat, matrix, edges = false) {
    const k = geo.uuid + mat.uuid + edges; let e = this.L.get(k);
    if (!e) this.L.set(k, e = { geo, mat, edges, ms: [] });
    e.ms.push(matrix.clone()); return this;
  }
  at(geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, edges = false) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _m4.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)); return this.add(geo, mat, _m4, edges);
  }
  box(mat, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, edges = false) { return this.at(unitBox(), mat, x, y, z, w, h, d, rx, ry, rz, edges); }
  cylZ(mat, x, y, z, r, len, seg = 12) { return this.at(unitCyl(seg, false), mat, x, y, z, r, len, r, HALF, 0, 0); }
  cylX(mat, x, y, z, r, len, seg = 12) { return this.at(unitCyl(seg, false), mat, x, y, z, r, len, r, 0, 0, HALF); }
  cylY(mat, x, y, z, r, len, seg = 12) { return this.at(unitCyl(seg, false), mat, x, y, z, r, len, r); }
  tube(mat, a, b, r, seg = 6, edges = false, geo = null) {
    _d.subVectors(b, a); const L = _d.length(); if (L < 1e-6) return this;
    _q.setFromUnitVectors(YUP, _d.multiplyScalar(1 / L)); _m4.compose(_v.addVectors(a, b).multiplyScalar(0.5), _q, _s.set(r, L, r));
    return this.add(geo || unitCyl(seg), mat, _m4, edges);
  }
  build(parent) {
    this.L.forEach(e => {
      const im = new THREE.InstancedMesh(e.geo, e.mat, e.ms.length);
      e.ms.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true;
      shade(im); if (!e.edges) im.userData.noEdges = true; im.computeBoundingSphere(); parent.add(im);
    });
    this.L.clear(); return parent;
  }
}

// funde as malhas estáticas filhas diretas de `parent` por (material, arestas, sombra, indexação): menos draw calls.
// Instâncias são expandidas; contornos ocultos (proxy) são preservados; objetos com userData.keep ficam intactos.
const KEEP_ATTR = ['position', 'normal', 'uv'];
function flatten(parent) {
  parent.updateMatrixWorld(true);
  const inv = parent.matrixWorld.clone().invert(), groups = new Map(), drop = [], m4 = new THREE.Matrix4(), im = new THREE.Matrix4();
  const bake = (geo, mtx) => {
    const g2 = new THREE.BufferGeometry();
    KEEP_ATTR.forEach(k => { if (geo.attributes[k]) g2.setAttribute(k, geo.attributes[k].clone()); });
    if (!g2.attributes.uv) g2.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (geo.index) g2.setIndex(geo.index.clone());
    if (!g2.attributes.normal) g2.computeVertexNormals();
    return g2.applyMatrix4(mtx);
  };
  parent.children.slice().forEach(o => {
    if (!o.isMesh || !o.visible || o.userData.keep || Array.isArray(o.material) || o.children.some(c => c.visible)) return;
    o.children.slice().forEach(c => { const mm = inv.clone().multiply(c.matrixWorld); o.remove(c); mm.decompose(c.position, c.quaternion, c.scale); parent.add(c); });
    m4.multiplyMatrices(inv, o.matrixWorld);
    const key = `${o.material.uuid}|${!!o.userData.noEdges}|${o.castShadow}|${o.receiveShadow}|${o.geometry.index ? 1 : 0}`;
    let e = groups.get(key); if (!e) groups.set(key, e = { o, list: [] });
    if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); e.list.push(bake(o.geometry, m4.clone().multiply(im))); }
    else e.list.push(bake(o.geometry, m4));
    drop.push(o);
  });
  drop.forEach(o => parent.remove(o));
  groups.forEach(({ o, list }) => {
    const m = new THREE.Mesh(list.length > 1 ? mergeGeometries(list) : list[0], o.material);
    m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; if (o.userData.noEdges) m.userData.noEdges = true; parent.add(m);
  });
  return parent;
}

// barra viva (cabos, pendentes): cilindro unitário esticado de a até b a cada quadro
function spanTo(o, a, b) {
  _d.subVectors(b, a); const L = Math.max(1e-4, _d.length());
  o.position.addVectors(a, b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(YUP, _d.multiplyScalar(1 / L)); o.scale.y = L; return o;
}
function liveRod(mat, r, seg = 6) { const m = mesh(unitCyl(seg), mat, true); m.scale.set(r, 1, r); m.userData.keep = true; return m; }
// cilindro hidráulico: camisa presa em a, haste presa em b (comprimentos fixos que se sobrepõem)
function hydCyl(mBody, mRod, rB, rR, lB, lR) {
  const grp = new THREE.Group();
  const body = mesh(cached(`hb${rB}|${lB}`, () => merge([cyG(rB, rB, lB, 12, 0, lB / 2), cyG(rB * 1.16, rB * 1.16, 0.1, 12, 0, lB - 0.05), cyG(rB * 1.16, rB * 1.16, 0.08, 12, 0, 0.12), cyG(rB * 0.75, rB * 0.75, rB * 2.6, 10, 0, 0, 0, 'z')])), mBody, true);
  const rod = mesh(cached(`hr${rR}|${lR}`, () => merge([cyG(rR, rR, lR, 10, 0, -lR / 2), cyG(rR * 1.6, rR * 1.6, rR * 3.4, 10, 0, 0, 0, 'z')])), mRod, true);
  grp.add(body, rod);
  return { grp, set(a, b) { _d.subVectors(b, a).normalize(); _q.setFromUnitVectors(YUP, _d); body.position.copy(a); body.quaternion.copy(_q); rod.position.copy(b); rod.quaternion.copy(_q); } };
}

// pneus, aros, polias
function tyreG(R, W, seg = 16) {
  return cached(`tyre${R}|${W}|${seg}`, () => {
    const h = W / 2, ri = R * 0.62;
    return lathe([[ri, h * 0.92], [R * 0.86, h], [R * 0.965, h * 0.84], [R, h * 0.5], [R, -h * 0.5], [R * 0.965, -h * 0.84], [R * 0.86, -h], [ri, -h * 0.92]], seg).rotateX(HALF);
  });
}
function rimG(R, W, seg = 14) {   // disco voltado para +z
  return cached(`rim${R}|${W}|${seg}`, () => merge([
    new THREE.CylinderGeometry(R, R, W * 0.86, seg, 1, true).rotateX(HALF),
    new THREE.CircleGeometry(R, seg).translate(0, 0, W * 0.3),
    cyG(R * 0.36, R * 0.44, W * 0.22, 10, 0, 0, W * 0.38, 'z'),
  ]));
}
function sheaveG(r, w, seg = 18) {
  return cached(`shv${r}|${w}|${seg}`, () => lathe([[r * 0.22, w / 2], [r, w / 2], [r, w * 0.25], [r * 0.84, 0], [r, -w * 0.25], [r, -w / 2], [r * 0.22, -w / 2]], seg).rotateX(HALF));
}

// faixas zebradas amarelo/preto (adesivo de advertência)
let HAZ = null;
function hazardTex() {
  if (HAZ) return HAZ;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#f2b705'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#16181b';
  for (let i = -64; i < 128; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 16, 0); x.lineTo(i + 80, 64); x.lineTo(i + 64, 64); x.closePath(); x.fill(); }
  HAZ = new THREE.CanvasTexture(c); HAZ.colorSpace = THREE.SRGBColorSpace; HAZ.wrapS = HAZ.wrapT = THREE.RepeatWrapping; HAZ.anisotropy = 4;
  return HAZ;
}
function hazardPlate(w, h) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / h);
  const m = new THREE.Mesh(g, K.mat(0xffffff, { map: hazardTex(), rough: 0.55, metal: 0.1 })); m.userData.noEdges = true; m.receiveShadow = true; return m;
}

// guarda-corpo ao longo de uma polilinha [[x, z], ...] na altura y
function guard(B, mat, pts, y, { h = 1.1, step = 1.2, r = 0.024 } = {}) {
  const P = pts.map(([x, z]) => V(x, y, z));
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], n = Math.max(1, Math.round(a.distanceTo(b) / step));
    for (let k = (i ? 1 : 0); k <= n; k++) { const p = a.clone().lerp(b, k / n); B.tube(mat, p, p.clone().setY(y + h), r, 6); }
    B.tube(mat, a.clone().setY(y + h), b.clone().setY(y + h), r, 6); B.tube(mat, a.clone().setY(y + h * 0.5), b.clone().setY(y + h * 0.5), r * 0.85, 6);
  }
}
// escada de marinheiro vertical; 'along' = eixo da largura ('x' ou 'z')
function ladder(B, mat, x, z, y0, y1, { w = 0.45, along = 'x', step = 0.3, r = 0.022 } = {}) {
  const o = s => along === 'x' ? [x + s * w / 2, z] : [x, z + s * w / 2];
  [-1, 1].forEach(s => { const [a, b] = o(s); B.tube(mat, V(a, y0, b), V(a, y1, b), r * 1.5, 6); });
  const [a0, b0] = o(-1), [a1, b1] = o(1);
  for (let y = y0 + step; y < y1 - 0.08; y += step) B.tube(mat, V(a0, y, b0), V(a1, y, b1), r, 6);
}
// venezianas numa face vertical: face 'x+','x-','z+','z-'
function louvre(B, mBack, mSlat, cx, cy, cz, w, h, face, n = 0) {
  const nS = n || Math.max(3, Math.round(h / 0.1)), sg = face[1] === '+' ? 1 : -1, dy = h / nS;
  if (face[0] === 'z') {
    B.box(mBack, cx, cy, cz, w, h, 0.02);
    for (let i = 0; i < nS; i++) B.box(mSlat, cx, cy - h / 2 + (i + 0.5) * dy, cz + sg * 0.025, w * 0.97, 0.022, dy * 1.05, sg * 0.75, 0, 0);
    [-1, 1].forEach(s => B.box(mSlat, cx + s * w / 2, cy, cz + sg * 0.02, 0.04, h + 0.04, 0.05));
  } else {
    B.box(mBack, cx, cy, cz, 0.02, h, w);
    for (let i = 0; i < nS; i++) B.box(mSlat, cx + sg * 0.025, cy - h / 2 + (i + 0.5) * dy, cz, dy * 1.05, 0.022, w * 0.97, 0, 0, -sg * 0.75);
    [-1, 1].forEach(s => B.box(mSlat, cx + sg * 0.02, cy, cz + s * w / 2, 0.05, h + 0.04, 0.04));
  }
}
// caixa alinhada a um segmento p0→p1 do perfil (vidros inclinados), afastada para fora pela normal à direita
function segBox(B, mat, p0, p1, z, depth, thick, { off = 0.01, trim = 0.06 } = {}) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy), nx = dy / L, ny = -dx / L;
  B.box(mat, (p0[0] + p1[0]) / 2 + nx * off, (p0[1] + p1[1]) / 2 + ny * off, z, L - 2 * trim, thick, depth, 0, 0, Math.atan2(dy, dx));
}
// esteira: ponto da linha primitiva a uma distância s → [x, y, ângulo da normal externa]
function loopAt(x0, x1, yc, r, s) {
  const S = x1 - x0, A = PI * r, L = 2 * S + 2 * A; s = ((s % L) + L) % L;
  if (s < S) return [x0 + s, yc - r, -HALF];
  s -= S; if (s < A) { const a = -HALF + s / r; return [x1 + r * Math.cos(a), yc + r * Math.sin(a), a]; }
  s -= A; if (s < S) return [x1 - s, yc + r, HALF];
  s -= S; const a = HALF + s / r; return [x0 + r * Math.cos(a), yc + r * Math.sin(a), a];
}
// treliça de 4 cordas ao longo de x com seção variável hh(s) × hw(s); J = juntas entre seções. Retorna pares p/ contorno.
function lattice(B, mC, mL, hh, hw, J, { chordR = 0.11, laceR = 0.045, panel = 2.0 } = {}) {
  const segs = [], P = (s, a, b) => V(s, a * hh(s), b * hw(s)), C4 = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const st = new Set(J); for (let s = J[0]; s < J[J.length - 1]; s += 2.5) st.add(+s.toFixed(3));
  const S = [...st].sort((a, b) => a - b);
  C4.forEach(([a, b]) => {
    for (let i = 0; i < S.length - 1; i++) B.tube(mC, P(S[i], a, b), P(S[i + 1], a, b), chordR, 8);
    for (let i = 0; i < J.length - 1; i++) segs.push(P(J[i], a, b), P(J[i + 1], a, b));
  });
  const frame = s => {
    [[1, -1, 1, 1], [-1, -1, -1, 1], [-1, 1, 1, 1], [-1, -1, 1, -1]].forEach(([a0, b0, a1, b1]) => { B.tube(mL, P(s, a0, b0), P(s, a1, b1), laceR * 1.3); segs.push(P(s, a0, b0), P(s, a1, b1)); });
    B.tube(mL, P(s, -1, -1), P(s, 1, 1), laceR);
  };
  for (let j = 0; j < J.length - 1; j++) {
    const s0 = J[j], s1 = J[j + 1], n = Math.max(1, Math.round((s1 - s0) / panel)), dl = (s1 - s0) / n;
    frame(s0); if (j === J.length - 2) frame(s1);
    for (let k = 0; k < n; k++) {
      const a = s0 + k * dl, b = a + dl, e = k % 2 ? 1 : -1;
      [-1, 1].forEach(sz => { const d0 = P(a, e, sz), d1 = P(b, -e, sz); B.tube(mL, d0, d1, laceR); segs.push(d0, d1); });
      [-1, 1].forEach(sy => { B.tube(mL, P(a, sy, e * sy), P(b, sy, -e * sy), laceR); if (k > 0) B.tube(mL, P(a, sy, -1), P(a, sy, 1), laceR * 0.9); });
    }
  }
  return segs;
}

// =====================================================================================================
// guindaste treliçado sobre esteiras (classe 300 t): giro (slew), ângulo da lança (boom) e cabo do gancho (drop)
// Cinemática idêntica à versão anterior: superestrutura em y = 2,8; pino da lança em (2,2; 3,2; 0) local da
// superestrutura; lança de 52 m até a polia da ponta; moitão pendurado `drop` m abaixo da ponta.
// Mastro vivo + pórtico traseiro: os pendentes (comprimento fixo) ligam a cabeça do mastro à ponta da lança.
// =====================================================================================================
function craneMats() {
  return {
    yel: K.mat(0xe0a800, { tri: 'painted', rough: 0.42, metal: 0.3, aS: 0.12, nS: 0.25, rS: 0.45 }),
    yel2: K.mat(0xc79500, { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.3, nS: 0.4 }),
    dark: K.mat(0x2b3036, { tri: 'painted', rough: 0.72, metal: 0.35, aS: 0.45, nS: 0.6 }),
    shoe: K.mat(0x33373c, { tri: 'painted', rough: 0.85, metal: 0.45, aS: 0.7, nS: 0.9 }),
    grey: K.mat(0x59616a, { tri: 'painted', rough: 0.6, metal: 0.45, aS: 0.3 }),
    cw: K.mat(0x3a4047, { tri: 'painted', rough: 0.7, metal: 0.3, aS: 0.35, nS: 0.5 }),
    cw2: K.mat(0x434a52, { tri: 'painted', rough: 0.7, metal: 0.3, aS: 0.35, nS: 0.5 }),
    steel: K.mat(0x9aa4ae, { rough: 0.35, metal: 0.8 }),
    rope: K.mat(0x3a3d41, { rough: 0.45, metal: 0.75 }),
    glass: K.mat(0x1a2a36, { rough: 0.06, metal: 0.85, emissive: 0xffd49a, ei: 0, night: 0.8 }),
    black: K.mat(0x17191c, { rough: 0.7, metal: 0.25 }),
    grate: K.mat(0x4a5058, { tri: 'shutter', rough: 0.7, metal: 0.5, aS: 0.5 }),
    sling: K.mat(0xe8590c, { rough: 0.75 }),
    red: K.mat(0xff2a1a, { emissive: 0xff2a1a, ei: 0, night: 4, rough: 0.4 }),
  };
}

export function crawlerCrane(opts = {}) {
  const g = new THREE.Group(), upper = new THREE.Group(), boomG = new THREE.Group(), mastG = new THREE.Group();
  const C = craneMats(), BL = new Batch(), BU = new Batch(), BB = new Batch(), BM = new Batch(), BK = new Batch(), BH = new Batch();
  const upSegs = [];

  // ---------- material rodante: 2 esteiras de 11 m, bitola ±3,2 m, sapatas de 1,2 m ----------
  const TX = 4.75, TY = 0.8, TR = 0.66, TW = 1.2, TZ = 3.2;
  const shoeG = cached('crShoe', () => merge([bxG(0.3, 0.1, TW), bxG(0.07, 0.08, TW, 0, -0.085, 0), bxG(0.27, 0.12, 0.11, 0, 0.1, 0.34), bxG(0.27, 0.12, 0.11, 0, 0.1, -0.34)]));
  const rollG = cached('crRoll', () => lathe([[0.07, 0.44], [0.2, 0.44], [0.2, 0.36], [0.16, 0.32], [0.16, -0.32], [0.2, -0.36], [0.2, -0.44], [0.07, -0.44]], 14).rotateX(HALF));
  const sprG = cached('crSpr', () => merge([cyG(0.56, 0.56, 0.36, 22, 0, 0, 0, 'z'), cyG(0.3, 0.3, 0.62, 14, 0, 0, 0, 'z')]));
  const idlG = cached('crIdl', () => lathe([[0.18, 0.36], [0.52, 0.36], [0.55, 0.12], [0.62, 0.06], [0.62, -0.06], [0.55, -0.12], [0.52, -0.36], [0.18, -0.36]], 22).rotateX(HALF));
  const loopL = 4 * TX + 2 * PI * TR, nShoe = Math.round(loopL / 0.32), dsh = loopL / nShoe;
  [-1, 1].forEach(s => {
    const z = s * TZ;
    for (let i = 0; i < nShoe; i++) { const [x, y, a] = loopAt(-TX, TX, TY, TR, i * dsh); BL.at(shoeG, C.shoe, x, y, z, 1, 1, 1, 0, 0, a + HALF); }
    g.add(extrudeXY([[-4.05, 0.38], [4.05, 0.38], [4.42, 0.76], [4.05, 1.15], [-4.05, 1.15], [-4.42, 0.76]], 0.84, C.dark, { bevel: 0.04, z, edges: false }));
    for (let k = 0; k < 9; k++) BL.at(rollG, C.grey, -3.6 + k * 0.9, 0.43, z);
    [-2.2, 2.2].forEach(x => BL.at(rollG, C.grey, x, 1.2, z, 0.72, 0.72, 0.9));
    BL.at(sprG, C.dark, -TX, TY, z);
    for (let k = 0; k < 15; k++) { const a = k * 2 * PI / 15; BL.box(C.dark, -TX + 0.58 * Math.cos(a), TY + 0.58 * Math.sin(a), z, 0.17, 0.13, 0.34, 0, 0, a); }
    BL.at(idlG, C.grey, TX, TY, z);
    BL.cylZ(C.dark, -TX, TY, z - s * 0.66, 0.5, 0.42, 18);                 // redutor de translação (lado interno)
    BL.cylZ(C.grey, -TX + 0.05, TY + 0.05, z - s * 1.02, 0.22, 0.34, 12);  // motor hidráulico
    BL.tube(C.black, V(-TX + 0.05, TY + 0.28, z - s * 1.02), V(-3.6, 1.55, z - s * 1.2), 0.035);
    BL.box(C.dark, 0, 1.17, z, 7.6, 0.06, 0.95);                            // chapa superior do chassi lateral
    g.add(proxyBox(2 * TX + 1.58, 1.58, TW, 0, 0.79, z));
  });
  // carbody octogonal + vigas transversais + coroa de giro
  g.add(extrudeXZ(oct(2.05, 2.05, 0.65), 1.55, 0.8, C.yel, { bevel: 0.05 }));
  [-1, 1].forEach(s => [-1.5, 1.5].forEach(x => place(g, rbox(0.95, 0.85, 1.0, 0.06, C.yel, { edges: false }), x, 1.3, s * 2.35)));
  [-1, 1].forEach(sx => [-1, 1].forEach(sz => BL.cylY(C.grey, sx * 1.55, 1.2, sz * 1.55, 0.13, 0.9, 10)));   // macacos de montagem
  g.add(mesh(cached('crSlew', () => cyG(1.95, 1.95, 0.45, 40, 0, 2.575)), C.dark, true));
  for (let k = 0; k < 64; k++) { const a = k * 2 * PI / 64; BL.box(C.grey, 2.0 * Math.cos(a), 2.47, 2.0 * Math.sin(a), 0.09, 0.16, 0.08, 0, -a, 0); }

  // ---------- superestrutura ----------
  upper.position.y = 2.8; g.add(upper);
  place(upper, rbox(8.0, 0.6, 4.6, 0.06, C.yel), -1.0, 0.3, 0);
  // casa de máquinas (perfil lateral extrudado), venezianas, radiador, portas
  upper.add(extrudeXY([[-5.0, 0.6], [-0.9, 0.6], [-0.9, 3.3], [-4.45, 3.3], [-5.0, 2.75]], 4.6, C.yel, { bevel: 0.07 }));
  [-1, 1].forEach(s => {
    const zf = s * 2.305, f = s > 0 ? 'z+' : 'z-';
    if (s > 0) { louvre(BU, C.black, C.dark, -3.9, 2.0, zf, 1.0, 1.3, f); louvre(BU, C.black, C.dark, -2.65, 2.0, zf, 1.0, 1.3, f); }
    else louvre(BU, C.black, C.dark, -3.45, 1.95, zf, 2.1, 1.9, f, 18);
    [-4.5, -3.25, -2.0, -1.35].forEach(x => BU.box(C.black, x, 1.95, zf, 0.025, 2.5, 0.012));
    [-2.15, -1.5].forEach(x => BU.box(C.steel, x, 1.7, zf + s * 0.01, 0.05, 0.18, 0.025));
  });
  louvre(BU, C.black, C.dark, -0.895, 2.1, 1.2, 1.3, 1.1, 'x+');
  // teto: escapamento, silencioso, tomada de ar, guarda-corpo
  BU.cylX(C.dark, -3.7, 3.58, -1.25, 0.22, 1.0, 14); BU.tube(C.dark, V(-3.25, 3.6, -1.25), V(-3.25, 4.55, -1.25), 0.1, 10);
  BU.box(C.black, -3.25, 4.58, -1.25, 0.28, 0.03, 0.28, 0, 0, 0.35);
  place(upper, rbox(0.9, 0.35, 0.65, 0.06, C.yel, { edges: false }), -2.2, 3.47, 1.2);
  [-1, 1].forEach(s => guard(BU, C.yel, [[-4.35, s * 2.15], [-1.05, s * 2.15]], 3.3, { h: 1.0, step: 1.1 }));
  // passarelas laterais com guarda-corpo e escada até o teto
  [-1, 1].forEach(s => {
    BU.box(C.grate, -2.95, 0.575, s * 2.58, 3.9, 0.05, 0.55);
    BU.box(C.yel, -2.95, 0.53, s * 2.865, 3.9, 0.14, 0.03);
    for (let x = -4.6; x < -1.1; x += 1.15) BU.box(C.yel, x, 0.45, s * 2.58, 0.06, 0.22, 0.55);
    guard(BU, C.yel, [[-4.9, s * 2.84], [-1.0, s * 2.84]], 0.6, { step: 1.3 });
  });
  ladder(BU, C.yel, -1.25, 2.38, 0.6, 4.3, { along: 'x' });
  // contrapeso em placas empilhadas, com olhais e faixas de advertência
  for (let i = 0; i < 6; i++) place(upper, rbox(1.58, 0.53, 4.56, 0.05, i % 2 ? C.cw : C.cw2, { edges: false }), -5.8, -0.66 + 0.265 + i * 0.565, 0);
  upper.add(proxyBox(1.6, 3.38, 4.6, -5.8, 1.03, 0));
  [-1.6, 1.6].forEach(z => BU.at(cached('crEye', () => new THREE.TorusGeometry(0.11, 0.03, 6, 12)), C.steel, -5.8, 2.8, z));
  [-1, 1].forEach(s => { const hp = hazardPlate(0.5, 3.1); hp.position.set(-6.592, 1.03, s * 2.0); hp.rotation.y = -HALF; upper.add(hp); });
  // cabine do operador (lado direito, à frente), com vidros e degrau
  const cabP = [[0.7, 0.75], [2.85, 0.75], [3.12, 1.55], [2.95, 2.85], [0.85, 2.85], [0.7, 2.6]], cabZ = 2.13, cabW = 1.05, zo = cabZ + cabW / 2;
  upper.add(extrudeXY(cabP, cabW, C.yel, { bevel: 0.05, z: cabZ }));
  segBox(BU, C.glass, [3.12, 1.55], [2.95, 2.85], cabZ, cabW - 0.14, 0.02, { off: 0.008, trim: 0.06 });
  segBox(BU, C.glass, [2.85, 0.75], [3.12, 1.55], cabZ, cabW - 0.14, 0.02, { off: 0.008, trim: 0.12 });
  upper.add(extrudeXY([[0.95, 1.05], [2.78, 1.05], [2.98, 1.6], [2.84, 2.68], [1.0, 2.68]], 0.012, C.glass, { edges: false, z: zo + 0.006 }));
  upper.add(extrudeXY([[1.9, 1.7], [2.9, 1.7], [2.84, 2.68], [1.9, 2.68]], 0.012, C.glass, { edges: false, z: cabZ - cabW / 2 - 0.006 }));
  BU.box(C.glass, 2.2, 2.862, cabZ, 1.15, 0.012, cabW - 0.2); BU.box(C.glass, 0.695, 2.15, cabZ, 0.012, 0.65, cabW - 0.25);
  BU.box(C.black, 1.85, 1.86, zo + 0.014, 0.06, 1.65, 0.012); BU.box(C.black, 1.4, 1.15, zo + 0.02, 0.04, 0.16, 0.03);
  BU.box(C.black, 3.07, 1.95, cabZ + 0.1, 0.02, 0.8, 0.025, 0, 0, -0.13);
  BU.box(C.dark, 1.85, 0.67, cabZ, 2.0, 0.14, 0.9);
  BU.box(C.grate, 0.35, 0.62, 2.2, 0.7, 0.04, 1.0); guard(BU, C.yel, [[0.0, 2.7], [0.7, 2.7]], 0.6, { step: 0.7 });
  // olhais do pé da lança, pino, guincho principal
  const lugP = [[0.75, 0.6], [3.05, 0.6], [2.98, 2.9], ...arcPts(2.2, 3.2, 0.52, -0.4, PI + 0.9, 8), [1.25, 2.3]];
  [-1, 1].forEach(s => upper.add(extrudeXY(lugP, 0.12, C.yel, { bevel: 0.02, z: s * 1.46 })));
  BU.cylZ(C.steel, 2.2, 3.2, 0, 0.22, 3.15, 16);
  BU.cylZ(C.grey, 1.45, 1.42, 0, 0.55, 2.2, 20); BU.cylZ(C.rope, 1.45, 1.42, 0, 0.66, 1.95, 20);
  [-1, 1].forEach(s => BU.cylZ(C.yel2, 1.45, 1.42, s * 1.04, 0.8, 0.07, 20));
  BU.box(C.yel2, 1.45, 0.72, 0, 1.4, 0.24, 2.3);
  // suportes do mastro vivo
  const MPX = -0.4, MPY = 3.5;
  const mbP = [[-1.05, 0.6], [0.25, 0.6], [0.05, 3.3], ...arcPts(MPX, MPY, 0.42, -0.3, PI + 0.4, 7), [-0.95, 3.0]];
  [-1, 1].forEach(s => upper.add(extrudeXY(mbP, 0.1, C.yel, { bevel: 0.02, z: s * 1.2 })));
  BU.cylZ(C.steel, MPX, MPY, 0, 0.18, 2.6, 14);
  // pórtico (A-frame) traseiro com moitão fixo da talha da lança
  const GA = V(-5.3, 7.2, 0);
  [-1, 1].forEach(s => {
    const ap = V(GA.x, GA.y, s * 1.15), f0 = V(-2.8, 3.3, s * 1.7), r0 = V(-4.4, 3.3, s * 1.7);
    BU.tube(C.yel, f0, ap, 0.13, 10); BU.tube(C.yel, r0, ap, 0.13, 10); upSegs.push(f0, ap, r0, ap);
    BU.box(C.yel2, f0.x, 3.36, f0.z, 0.42, 0.14, 0.32); BU.box(C.yel2, r0.x, 3.36, r0.z, 0.42, 0.14, 0.32);
    BU.tube(C.yel, f0.clone().lerp(ap, 0.45), r0.clone().lerp(ap, 0.45), 0.07, 8);
  });
  [0.45, 0.8].forEach(t => BU.tube(C.yel, V(-2.8, 3.3, -1.7).lerp(V(GA.x, GA.y, -1.15), t), V(-2.8, 3.3, 1.7).lerp(V(GA.x, GA.y, 1.15), t), 0.07, 8));
  BU.cylZ(C.yel, GA.x, GA.y, 0, 0.15, 2.6, 12);
  for (let k = 0; k < 5; k++) BU.at(sheaveG(0.42, 0.09), C.steel, GA.x, GA.y, -0.4 + k * 0.2);
  [-1, 1].forEach(s => BU.box(C.yel2, GA.x, GA.y, s * 0.56, 0.95, 0.95, 0.05));
  upper.add(proxyLines(upSegs));
  // giroflex no teto
  const cbc = beacon(); cbc.position.set(-1.5, 3.47, 1.85); upper.add(cbc);
  BU.cylY(C.dark, -1.5, 3.33, 1.85, 0.06, 0.07, 8);

  // ---------- lança treliçada de 52 m: pé afunilado, insertos com juntas pinadas, ponta afunilada ----------
  const L = 52;
  boomG.position.set(2.2, 3.2, 0); upper.add(boomG);
  const bhh = s => s < 7 ? 0.36 + 0.64 * s / 7 : s < 45 ? 1.0 : 1.0 - 0.5 * (s - 45) / 6.6;
  const bhw = s => s < 7 ? 1.3 - 0.2 * s / 7 : s < 45 ? 1.1 : 1.1 - 0.3 * (s - 45) / 6.6;
  const bJ = [0, 7, 13, 25, 37, 45, 51.6];
  boomG.add(proxyLines(lattice(BB, C.yel, C.yel, bhh, bhw, bJ, { chordR: 0.11, laceR: 0.048, panel: 2.0 })));
  [7, 13, 25, 37, 45].forEach(s => [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => BB.box(C.yel2, s, a * bhh(s), b * bhw(s), 0.44, 0.3, 0.3)));
  [-1, 1].forEach(s => { BB.cylZ(C.yel, 0, 0, s * 1.3, 0.21, 0.3, 14); boomG.add(extrudeXY([[0, -0.36], [1.7, -0.6], [1.7, 0.6], [0, 0.36]], 0.06, C.yel, { z: s * 1.3, edges: false })); });
  // cabeça da ponta: chapas laterais, 5 polias, olhais dos pendentes, luz de obstáculo e anemômetro
  const headP = [[50.9, -0.62], [52.05, -0.78], [52.75, -0.25], [52.78, 0.32], [52.25, 0.78], [50.9, 0.62]];
  [-1, 1].forEach(s => boomG.add(extrudeXY(headP, 0.06, C.yel, { bevel: 0.012, z: s * 0.8 })));
  for (let k = 0; k < 5; k++) BB.at(sheaveG(0.62, 0.11), C.steel, L, 0, -0.5 + k * 0.25);
  BB.cylZ(C.steel, L, 0, 0, 0.1, 1.75, 12);
  const PB = { x: 50.9, y: 0.58 }, PM = { x: 13.9, y: 0.25 };
  [-1, 1].forEach(s => BB.box(C.yel2, PB.x, PB.y + 0.04, s * 0.75, 0.5, 0.16, 0.08));
  BB.cylY(C.dark, 52.2, 0.9, 0, 0.025, 0.25, 6); BB.cylY(C.red, 52.2, 1.06, 0, 0.06, 0.09, 10);
  BB.cylY(C.dark, 51.6, 0.95, 0.3, 0.02, 0.4, 6); BB.box(C.dark, 51.6, 1.16, 0.3, 0.3, 0.02, 0.02);
  // cabo de elevação: guia no pé da lança até as polias da ponta (fixo na lança)
  BB.at(sheaveG(0.35, 0.08), C.steel, 3.5, 0.6, 0); BB.tube(C.rope, V(3.5, 0.95, 0), V(L - 0.05, 0.63, 0), 0.03, 6);
  const tip = new THREE.Object3D(); tip.position.set(L, 0, 0); boomG.add(tip);

  // ---------- mastro vivo (treliçado, 14 m) ----------
  mastG.position.set(MPX, MPY, 0); upper.add(mastG);
  const mhh = s => s < 2.5 ? 0.32 + 0.33 * s / 2.5 : s < 11 ? 0.65 : 0.65 - 0.3 * (s - 11) / 2.9;
  const mhw = s => s < 2.5 ? 1.08 - 0.13 * s / 2.5 : s < 11 ? 0.95 : 0.95 - 0.3 * (s - 11) / 2.9;
  mastG.add(proxyLines(lattice(BM, C.yel, C.yel, mhh, mhw, [0, 2.5, 7, 11, 13.9], { chordR: 0.09, laceR: 0.04, panel: 1.6 })));
  [-1, 1].forEach(s => { BM.cylZ(C.yel, 0, 0, s * 1.08, 0.17, 0.22, 12); mastG.add(extrudeXY([[13.4, -0.48], [14.3, -0.55], [14.55, -0.1], [14.4, 0.45], [13.4, 0.42]], 0.05, C.yel, { z: s * 0.66, edges: false })); });
  for (let k = 0; k < 5; k++) BM.at(sheaveG(0.4, 0.09), C.steel, 14.0, -0.1, -0.4 + k * 0.2);
  BM.cylZ(C.steel, 14.0, -0.1, 0, 0.09, 1.45, 10);
  [-1, 1].forEach(s => BM.box(C.yel2, PM.x, PM.y + 0.05, s * 0.75, 0.4, 0.16, 0.08));

  // ---------- cabos vivos: pendentes, talha da lança, cabo do guincho ----------
  const pend = [-1, 1].map(() => { const r = liveRod(C.rope, 0.05); upper.add(r); return r; });
  const bhRopes = new THREE.Group(); for (let k = 0; k < 6; k++) { const r = mesh(unitCyl(5), C.rope, true); r.scale.set(0.022, 1, 0.022); r.position.z = -0.375 + k * 0.15; bhRopes.add(r); } upper.add(bhRopes);
  const hoistIn = liveRod(C.rope, 0.03); upper.add(hoistIn);
  const boomPt = (x, y, b) => [2.2 + x * Math.cos(b) - y * Math.sin(b), 3.2 + x * Math.sin(b) + y * Math.cos(b)];
  const mastPt = (x, y, a) => [MPX + x * Math.cos(a) - y * Math.sin(a), MPY + x * Math.sin(a) + y * Math.cos(a)];
  const rM = Math.hypot(PM.x, PM.y), dM = Math.atan2(PM.y, PM.x);
  const T0 = boomPt(PB.x, PB.y, 0.95), M0 = mastPt(PM.x, PM.y, THREE.MathUtils.degToRad(112)), PL = Math.hypot(T0[0] - M0[0], T0[1] - M0[1]);
  function solveMast(T) {   // cabeça do mastro a PL da ponta: interseção de círculos, solução para trás/para cima
    const dx = T[0] - MPX, dy = T[1] - MPY, d = Math.hypot(dx, dy), a = (rM * rM - PL * PL + d * d) / (2 * d), h = Math.sqrt(Math.max(0, rM * rM - a * a));
    return Math.atan2(a * dy / d + h * dx / d, a * dx / d - h * dy / d) - dM;
  }

  // ---------- moitão (gira com a lança), gancho, balancim e lingas (alinhados ao eixo da bobina = x) ----------
  const hook = new THREE.Group(), blockG = new THREE.Group(); hook.add(blockG); g.add(hook);
  hook.userData.prop = 'gancho-guindaste'; hook.userData.vmax = 7;   // leva a carga do 4.1 (portão §9.6): limite declarado = giro + lança a 30–45 m de raio (≈ 1,5 rpm)
  const plate = new THREE.Shape(); plate.moveTo(-0.72, 0.35); plate.lineTo(0.72, 0.35); plate.lineTo(0.72, 1.4); plate.absarc(0, 1.4, 0.72, 0, PI, false); plate.lineTo(-0.72, 0.35);
  [-1, 1].forEach(s => blockG.add(extrudeXY(plate, 0.09, C.yel, { bevel: 0.02, z: s * 0.36, curve: 14 })));
  [-0.13, 0.13].forEach(z => BK.at(sheaveG(0.52, 0.12), C.steel, 0, 1.4, z));
  BK.cylZ(C.steel, 0, 1.4, 0, 0.1, 0.86, 10); BK.box(C.black, 0, 0.72, 0, 1.25, 0.5, 0.62);
  [[-0.5, 0.55], [0.5, 0.55], [-0.5, 1.8], [0.5, 1.8]].forEach(([x, y]) => BK.cylZ(C.steel, x, y, 0, 0.05, 0.86, 8));
  BK.box(C.dark, 0, 0.24, 0, 1.25, 0.24, 0.8);
  BH.cylY(C.dark, 0, -0.05, 0, 0.27, 0.32, 16); BH.cylY(C.steel, 0, -0.38, 0, 0.15, 0.34, 12);
  const hookCurve = new THREE.CatmullRomCurve3([V(0, -0.5, 0), V(0.05, -0.75, 0), V(0.32, -0.98, 0), V(0.36, -1.28, 0), V(0.12, -1.5, 0), V(-0.2, -1.44, 0), V(-0.36, -1.2, 0), V(-0.33, -0.98, 0)]);
  hook.add(mesh(cached('crHook', () => new THREE.TubeGeometry(hookCurve, 28, 0.12, 10)), C.dark, true));
  // amarrações: 'reel' = balancim de 6 m + lingas verticais até as pontas do eixo da bobina (eixo da bobina = x do mundo);
  // 'bridle' = lingada de 4 pernas até os olhais do topo de uma ANM (gira com a carga: π/2 + giro)
  const shackleG = cached('crShackle', () => new THREE.TorusGeometry(0.16, 0.035, 6, 12));
  const rigReel = new THREE.Group(), rigBridle = new THREE.Group(), BR = new Batch(), BW = new Batch(); hook.add(rigReel, rigBridle);
  BR.box(C.yel, 0, -3.6, 0, 6.0, 0.42, 0.34);
  [-1, 1].forEach(s => {
    BR.box(C.yel2, s * 2.7, -3.33, 0, 0.14, 0.16, 0.06); BR.box(C.yel2, s * 2.85, -3.86, 0, 0.14, 0.14, 0.06);
    BR.tube(C.sling, V(0, -1.36, 0), V(s * 2.7, -3.36, 0), 0.055, 6);
    BR.tube(C.rope, V(s * 2.85, -3.9, 0), V(s * 2.85, -8.95, 0), 0.035, 6);
    BR.at(shackleG, C.steel, s * 2.85, -9.1, 0, 1, 1, 1, 0, HALF, 0);
  });
  BW.at(cached('crMaster', () => new THREE.TorusGeometry(0.2, 0.045, 6, 14)), C.steel, 0, -1.5, 0);
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => { BW.tube(C.rope, V(0, -1.62, 0), V(a * 1.5, -4.25, b * 1.2), 0.032, 6); BW.at(shackleG, C.steel, a * 1.5, -4.32, b * 1.2, 0.7, 0.7, 0.7, 0, Math.atan2(b, a), 0); });
  BR.build(rigReel); BW.build(rigBridle);
  let rig = 'reel';
  const setRig = (name) => { rig = name; rigReel.visible = name === 'reel'; rigBridle.visible = name === 'bridle'; };
  setRig(opts.rig || 'reel');
  const falls = new THREE.Group();
  [[-0.56, -0.13], [-0.56, 0.13], [0.56, -0.13], [0.56, 0.13]].forEach(([x, z]) => { const r = mesh(unitCyl(5), C.rope, true); r.scale.set(0.028, 1, 0.028); r.position.set(x, 0, z); falls.add(r); });
  g.add(falls);

  BL.build(g); BU.build(upper); BB.build(boomG); BM.build(mastG); BK.build(blockG); BH.build(hook);
  [g, upper, boomG, mastG, blockG, hook, rigReel, rigBridle].forEach(flatten);
  // operador sentado na cabine (tabela §9.6: operadores visíveis nas cabines), olhando para a lança (+x); entra depois do
  // flatten para o boneco articulado não ser fundido nas malhas estáticas
  if (opts.operator) {
    const op = opts.operator; op.position.set(1.72, 0.74, 2.13); op.rotation.y = HALF; upper.add(op);
    op.userData.cab = () => { upper.updateMatrixWorld(true); return new THREE.Vector3(1.9, 1.8, 2.13).applyMatrix4(upper.matrixWorld).toArray(); };
  }

  const state = { slew: 0, boom: 0.95, drop: 12, sway: 0 };
  const v = V(), hp = V(), dir = V(), top = V(), tA = V(), tB = V(), qS = new THREE.Quaternion();
  function apply() {
    upper.rotation.y = state.slew; boomG.rotation.z = state.boom;
    const T = boomPt(PB.x, PB.y, state.boom), a = solveMast(T); mastG.rotation.z = a;
    const Mp = mastPt(PM.x, PM.y, a);
    pend.forEach((r, i) => { const z = (i ? 1 : -1) * 0.75; spanTo(r, tA.set(Mp[0], Mp[1], z), tB.set(T[0], T[1], z)); });
    const Mh = mastPt(14.0, -0.1, a); spanTo(bhRopes, tA.set(GA.x, GA.y, 0), tB.set(Mh[0], Mh[1], 0));
    const Gs = boomPt(3.5, 0.95, state.boom); spanTo(hoistIn, tA.set(1.45, 2.08, 0), tB.set(Gs[0], Gs[1], 0));
    g.updateMatrixWorld(true);
    tip.getWorldPosition(v); g.worldToLocal(v);
    hp.copy(v); hp.y -= state.drop;
    hp.x += Math.sin(state.slew) * state.sway; hp.z += Math.cos(state.slew) * state.sway;   // balanço tangencial
    hook.position.copy(hp);
    dir.subVectors(v, hp).normalize();
    hook.quaternion.setFromUnitVectors(YUP, dir);
    blockG.rotation.y = state.slew; rigBridle.rotation.y = HALF + state.slew;
    top.copy(hp).addScaledVector(dir, 1.4);
    spanTo(falls, top, v); falls.quaternion.multiply(qS.setFromAxisAngle(YUP, state.slew));
  }
  apply();
  return {
    group: g, hook, beacon: cbc,
    set(s) { Object.assign(state, s); apply(); },
    setRig(name) { setRig(name); apply(); }, get rig() { return rig; },
    // ponto de pega das lingas (abaixo do moitão), em coordenadas do mundo
    hookWorld(out = new THREE.Vector3()) { hook.updateMatrixWorld(true); return out.set(0, -4.2, 0).applyMatrix4(hook.matrixWorld); },
    tipLocal() { g.updateMatrixWorld(true); tip.getWorldPosition(v); return g.worldToLocal(v.clone()); },
    boomLength: L, boomFoot: new THREE.Vector3(2.2, 6.0, 0),
  };
}

// =====================================================================================================
// SPMT (Scheuerle/Kamag): 4 módulos (2 × 2) vermelhos, 12 linhas de eixos pendulares (4 pneus por módulo e linha),
// suspensão hidráulica, power pack (PPU) amarelo na frente (+x) e berço de bobina no topo (deckTop = 2,4 m).
// =====================================================================================================
function spmtMats() {
  return {
    red: K.mat(0xb52222, { tri: 'painted', rough: 0.62, metal: 0.2, aS: 0.12, nS: 0.2, rS: 0.3 }),
    ppu: K.mat(0xe0a800, { tri: 'painted', rough: 0.42, metal: 0.25, aS: 0.12, nS: 0.25, rS: 0.45 }),
    dark: K.mat(0x22272d, { tri: 'painted', rough: 0.7, metal: 0.4, aS: 0.4 }),
    cradle: K.mat(0x6b7682, { tri: 'painted', rough: 0.55, metal: 0.45, aS: 0.25, nS: 0.4 }),
    steel: K.mat(0x9aa4ae, { rough: 0.35, metal: 0.8 }),
    chrome: K.mat(0xd8dde2, { rough: 0.16, metal: 0.95 }),
    tyre: K.mat(0x141518, { rough: 0.92, metal: 0.0 }),
    rim: K.mat(0xc9c4b5, { rough: 0.45, metal: 0.5 }),
    black: K.mat(0x121417, { rough: 0.75, metal: 0.2 }),
    rubber: K.mat(0x1a1b1d, { rough: 0.9 }),
    wood: K.mat(0x6e4b2a, { tri: 'concrete', rough: 0.95, aS: 0.5, nS: 0.6 }),
    tail: K.mat(0xb3121b, { emissive: 0xff2010, ei: 0, night: 2.5, rough: 0.3 }),
    estop: K.mat(0xd7261e, { rough: 0.4 }),
  };
}

export function spmt() {
  const g = new THREE.Group(), S = spmtMats(), B = new Batch();
  const Lm = 17.2, Wm = 4.86, h = 1.5, deckTop = 2.4;
  // plataforma: 4 módulos com juntas visíveis, saias laterais, olhais de amarração, acoplamentos
  [-1, 1].forEach(i => [-1, 1].forEach(j => place(g, rbox(Lm / 2 - 0.05, 0.55, Wm / 2 - 0.04, 0.035, S.red), i * Lm / 4, h - 0.275, j * Wm / 4)));
  [-1, 1].forEach(j => {
    [-1, 1].forEach(i => B.box(S.red, i * Lm / 4, 0.84, j * (Wm / 2 - 0.025), Lm / 2 - 0.14, 0.24, 0.035));
    for (let x = -7.8; x < 8; x += 1.4) B.at(cached('spEye', () => new THREE.TorusGeometry(0.07, 0.016, 5, 10)), S.steel, x, 1.43, j * 2.445);
    B.box(S.dark, 0, 1.2, j * 2.44, 0.36, 0.44, 0.05); [-0.1, 0.1].forEach(dx => [1.08, 1.32].forEach(y => B.cylZ(S.steel, dx, y, j * 2.47, 0.035, 0.03, 8)));
    [-6.45, -2.15, 2.15, 6.45].forEach(x => B.box(S.dark, x, 1.12, j * 2.432, 1.6, 0.16, 0.02));
  });
  [-1, 1].forEach(e => { const hp = hazardPlate(4.6, 0.32); hp.position.set(e * (Lm / 2 + 0.006), 1.22, 0); hp.rotation.y = e * HALF; g.add(hp); });
  [-1, 1].forEach(j => B.box(S.tail, -Lm / 2 - 0.012, 1.34, j * 2.1, 0.02, 0.1, 0.22));
  // por baixo: longarina central e feixe de mangueiras hidráulicas
  B.box(S.dark, 0, 0.885, 0, Lm - 0.4, 0.12, 0.42);
  [-1.2, -0.3, 0.3, 1.2].forEach(z => B.tube(S.black, V(-8.3, 0.9, z), V(8.3, 0.9, z), 0.025, 5));
  // 12 linhas de eixos × 4 bogies pendulares (mesa de giro, braço, cilindro de suspensão, eixo) × 2 pneus
  const ax = Math.atan2(0.34, 0.28);
  const bogG = cached('spBog', () => merge([
    cyG(0.34, 0.34, 0.08, 12, 0, 0.91, 0), bxG(0.7, 0.12, 0.56, 0, 0.83, 0),
    new THREE.BoxGeometry(0.44, 0.13, 0.3).rotateZ(ax).translate(0.1, 0.67, 0),
    cyG(0.11, 0.11, 0.17, 8, -0.22, 0.715, 0), bxG(0.34, 0.2, 0.3, -0.04, 0.47, 0), bxG(0.18, 0.15, 0.62, -0.04, 0.43, 0),
  ]));
  const spTyre = cached('spTyre', () => lathe([[0.27, 0.15], [0.37, 0.16], [0.415, 0.11], [0.42, 0.0], [0.415, -0.11], [0.37, -0.16], [0.27, -0.15]], 12).rotateX(HALF));
  const rodG = cached('spRod', () => cyG(0.055, 0.055, 0.14, 8, -0.22, 0.57, 0));
  for (let i = 0; i < 12; i++) {
    const x = (i - 5.5) * 1.4;
    [-1.835, -0.595, 0.595, 1.835].forEach(zc => {
      B.at(bogG, S.dark, x, 0, zc); B.at(rodG, S.chrome, x, 0, zc);
      [-1, 1].forEach(t => { B.at(spTyre, S.tyre, x - 0.04, 0.43, zc + t * 0.2); B.at(rimG(0.25, 0.3, 10), S.rim, x - 0.04, 0.43, zc + t * 0.2, 1, 1, 1, 0, t > 0 ? 0 : PI, 0); });
    });
  }
  // power pack (PPU) na frente: carenagem, grade do radiador, venezianas, escapamento, botão de emergência
  place(g, rbox(2.25, 1.95, 2.4, 0.1, S.ppu), 9.93, 1.78, 0);
  B.box(S.dark, 9.9, 0.74, 0, 2.1, 0.12, 2.0); [-0.8, 0.8].forEach(z => B.box(S.dark, 8.72, 1.15, z, 0.34, 0.5, 0.26));
  B.box(S.black, 11.06, 1.95, 0, 0.03, 1.15, 1.9);
  for (let k = 0; k < 14; k++) B.box(S.dark, 11.085, 1.43 + k * 0.077, 0, 0.05, 0.024, 1.86, 0, 0, 0.5);
  [-1, 1].forEach(s => B.box(S.ppu, 11.08, 1.95, s * 0.97, 0.06, 1.2, 0.06));
  [-1, 1].forEach(s => {
    louvre(B, S.black, S.dark, 9.5, 2.05, s * 1.205, 0.95, 0.85, s > 0 ? 'z+' : 'z-');
    B.box(S.black, 10.35, 1.75, s * 1.205, 0.02, 1.55, 0.012); B.box(S.chrome, 10.2, 1.8, s * 1.215, 0.04, 0.16, 0.03);
    B.box(S.tail, 11.0, 2.55, s * 1.21, 0.12, 0.08, 0.02);
  });
  B.cylX(S.dark, 10.0, 2.92, -0.75, 0.16, 0.9, 12); B.tube(S.dark, V(10.55, 2.92, -0.75), V(10.6, 3.3, -0.75), 0.065, 10);
  B.box(S.black, 10.6, 3.32, -0.75, 0.2, 0.02, 0.2, 0, 0, 0.3);
  B.cylZ(S.ppu, 8.92, 2.2, 1.22, 0.1, 0.06, 10); B.cylZ(S.estop, 8.92, 2.2, 1.26, 0.06, 0.05, 10);
  B.cylY(S.dark, 9.4, 2.8, 0.7, 0.06, 0.08, 10); B.box(S.dark, 11.25, 0.78, 0, 0.5, 0.14, 0.3);
  // berço da bobina: calços de madeira, longarinas-sela curvas (raio do flange) com borracha, travessas
  [-1.9, -0.65, 0.65, 1.9].forEach(x => B.box(S.wood, x, 1.575, 0, 0.3, 0.15, 4.5));
  const top = []; for (let k = 0; k <= 16; k++) { const x = 2.3 - k * 4.6 / 16; top.push([x, deckTop + 5 - Math.sqrt(25 - x * x)]); }
  const girder = [[-2.3, 1.65], [2.3, 1.65], ...top.map(([x, y]) => [x, y - 0.04])];
  const pad = [...top, ...top.slice().reverse().map(([x, y]) => [x, y - 0.045])];
  [-1, 1].forEach(s => {
    g.add(extrudeXY(girder, 0.4, S.cradle, { bevel: 0.02, z: s * 2.25, holes: [[-1.55, 2.12, 0.24], [0, 2.0, 0.2], [1.55, 2.12, 0.24]].map(([x, y, r]) => new THREE.Path().absarc(x, y, r, 0, PI * 2, true)) }));
    g.add(extrudeXY(pad, 0.42, S.rubber, { z: s * 2.25, edges: false }));
    for (let x = -1.8; x <= 1.81; x += 0.6) B.box(S.cradle, x, 1.82, s * 2.48, 0.04, 0.3, 0.08);
  });
  [-1.6, 0, 1.6].forEach(x => B.box(S.cradle, x, 1.8, 0, 0.3, 0.3, 4.1));
  const bc = beacon(); bc.position.set(9.9, 2.86, 0); g.add(bc);
  B.build(g); flatten(g);
  g.userData.beacon = bc;
  g.userData.deckTop = deckTop;
  return g;
}

// =====================================================================================================
// Carreta (v2 Task 8): cavalo mecânico 6x4 de cabine avançada + chassi de semirreboque de 3 eixos (≈18,2 m × 2,55 m),
// feita só de peças fechadas e de quina arredondada (RoundedBox, cilindros, toros e lathes com pontas no eixo), unidas por
// material numa malha cada — passa no portão de integridade (openEdges === 0) e não tem caixa de quina viva. O semirreboque
// é o chassi (longarinas, travessas, pés de apoio, proteção lateral, para-choque e rodado); quem usa monta a carga em cima
// (o caminhão-tanque do cais põe o tanque sobre berços a y ≈ 1,43). Convenção: +x = frente, rodas no chão (y = 0).
// =====================================================================================================
export function truck(color = 0xf8fafc) {
  const g = new THREE.Group(); g.name = 'carreta';
  const T = {
    cab: K.mat(color, { rough: 0.3, metal: 0.4 }),
    black: K.mat(0x15171a, { rough: 0.7, metal: 0.3 }),
    dark: K.mat(0x2a2f35, { tri: 'painted', rough: 0.65, metal: 0.4, aS: 0.35 }),
    chrome: K.mat(0xd8dde2, { rough: 0.15, metal: 0.95 }),
    alu: K.mat(0xb8bec4, { rough: 0.3, metal: 0.85 }),
    glass: K.mat(0x152330, { rough: 0.05, metal: 0.85, emissive: 0xffd49a, ei: 0, night: 0.5 }),
    lamp: K.mat(0xdfe6ea, { rough: 0.1, metal: 0.6, emissive: 0xfff1d0, ei: 0, night: 3 }),
    tail: K.mat(0xb3121b, { emissive: 0xff2010, ei: 0, night: 2.5, rough: 0.3 }),
    amber: K.mat(0xd98a0b, { emissive: 0xffa000, ei: 0, night: 2, rough: 0.3 }),
    tyre: K.mat(0x141518, { rough: 0.92 }),
    rim: K.mat(0xc9ccd0, { rough: 0.35, metal: 0.7 }),
    trl: K.mat(0x3f4650, { tri: 'painted', rough: 0.55, metal: 0.4, aS: 0.3 }),
  };
  // coletor por material: cada peça é uma geometria fechada posta no lugar; no fim, uma malha por material
  const bins = new Map();
  const put = (m, geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    if (!bins.has(m)) bins.set(m, []); bins.get(m).push(geo);
  };
  const rb = (m, x, y, z, w, h, d, r = 0.03, rx = 0, ry = 0, rz = 0) => put(m, new RoundedBoxGeometry(w, h, d, 2, Math.max(1e-3, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3))), x, y, z, rx, ry, rz);
  const cx = (m, x, y, z, r, len, seg = 16) => put(m, new THREE.CylinderGeometry(r, r, len, seg), x, y, z, 0, 0, Math.PI / 2);   // eixo x
  const cy = (m, x, y, z, r, len, seg = 16) => put(m, new THREE.CylinderGeometry(r, r, len, seg), x, y, z);                        // eixo y
  const cz = (m, x, y, z, r, len, seg = 16) => put(m, new THREE.CylinderGeometry(r, r, len, seg), x, y, z, Math.PI / 2);          // eixo z
  const rod = (m, a, b, r, seg = 10) => {   // barra cilíndrica fechada de a até b
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), geo = new THREE.CylinderGeometry(r, r, d.length(), seg);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); geo.translate(...A.clone().add(B).multiplyScalar(0.5).toArray());
    if (!bins.has(m)) bins.set(m, []); bins.get(m).push(geo);
  };

  // ---- cabine avançada (frente em x ≈ 9,0) ----
  rb(T.cab, 7.86, 2.47, 0, 2.26, 2.64, 2.48, 0.16);                                   // caixa da cabine
  rb(T.cab, 7.42, 3.98, 0, 1.5, 0.36, 2.3, 0.12, 0, 0, 0.1);                          // defletor de teto
  rb(T.glass, 8.97, 3.05, 0, 0.06, 0.95, 2.22, 0.03, 0, 0, 0.06);                     // para-brisa
  rb(T.black, 8.99, 3.6, 0, 0.12, 0.08, 2.3, 0.03);                                   // pala de sol
  rb(T.black, 8.98, 2.0, 0, 0.06, 0.82, 1.62, 0.03);                                  // grade
  for (let k = 0; k < 5; k++) rb(T.chrome, 9.015, 1.72 + k * 0.14, 0, 0.03, 0.04, 1.56, 0.012);
  rb(T.dark, 9.03, 1.05, 0, 0.3, 0.44, 2.46, 0.08);                                   // para-choque
  rb(T.cab, 8.62, 1.0, 0, 0.56, 0.36, 2.46, 0.06);                                    // saia frontal entre o para-choque e a roda
  [-1, 1].forEach(s => {
    rb(T.glass, 8.3, 3.0, s * 1.245, 1.05, 0.72, 0.03, 0.02);                         // janela lateral
    rb(T.black, 7.62, 2.3, s * 1.245, 0.03, 1.9, 0.02, 0.008);                        // vão da porta
    rb(T.chrome, 7.86, 2.32, s * 1.255, 0.2, 0.05, 0.04, 0.015);                      // maçaneta
    rod(T.black, [8.82, 3.12, s * 1.2], [8.95, 3.02, s * 1.34], 0.022); rod(T.black, [8.82, 2.5, s * 1.2], [8.95, 2.62, s * 1.34], 0.022);
    rb(T.black, 8.97, 2.82, s * 1.38, 0.08, 0.52, 0.18, 0.03);                        // retrovisor
    rb(T.dark, 6.98, 0.98, s * 1.12, 0.46, 0.05, 0.3, 0.02); rb(T.dark, 6.98, 0.62, s * 1.12, 0.46, 0.05, 0.3, 0.02);   // degraus, atrás da roda dianteira
    rb(T.dark, 6.98, 0.8, s * 1.255, 0.5, 0.5, 0.03, 0.012);                          // espelho dos degraus
    rb(T.lamp, 9.05, 1.42, s * 0.92, 0.05, 0.2, 0.42, 0.02); rb(T.amber, 9.04, 1.42, s * 1.2, 0.05, 0.18, 0.1, 0.02);
    rb(T.amber, 8.6, 4.16, s * 0.7, 0.08, 0.06, 0.12, 0.02);
    rb(T.black, 7.75, 1.13, s * 1.06, 1.25, 0.08, 0.42, 0.03);                        // para-lama dianteiro
  });
  // ---- chassi do cavalo: longarinas, tanque, bateria, escape, tomada de ar, quinta roda, para-lamas traseiros ----
  [-0.45, 0.45].forEach(z => rb(T.black, 5.2, 1.0, z, 7.4, 0.3, 0.1, 0.03));
  cx(T.alu, 5.55, 0.95, -1.0, 0.33, 1.5, 24); [5.05, 6.05].forEach(x => cx(T.black, x, 0.95, -1.0, 0.345, 0.05, 24));
  rb(T.dark, 5.5, 0.95, 1.0, 1.0, 0.55, 0.45, 0.05);
  cy(T.chrome, 6.58, 2.62, 0.95, 0.075, 2.75, 14); rb(T.chrome, 6.66, 2.95, 0.95, 0.06, 1.0, 0.2, 0.03);
  rb(T.dark, 6.62, 3.05, -0.92, 0.16, 1.4, 0.3, 0.05);
  rb(T.dark, 3.5, 1.24, 0, 1.3, 0.16, 1.9, 0.05); cy(T.black, 3.5, 1.33, 0, 0.62, 0.04, 28);
  [-1, 1].forEach(s => { rb(T.black, 3.5, 1.12, s * 0.95, 2.7, 0.05, 0.66, 0.02); rb(T.black, 2.12, 0.72, s * 0.95, 0.03, 0.6, 0.62, 0.01); });
  rod(T.black, [6.6, 2.2, 0.3], [4.6, 1.5, 0.3], 0.025); rod(T.amber, [6.6, 2.1, 0.0], [4.6, 1.45, 0.0], 0.025);
  // ---- semirreboque: longarinas, travessas, pino-rei, pés de apoio, proteções, para-choque, lanternas ----
  [-0.5, 0.5].forEach(z => rb(T.trl, -1.9, 1.2, z, 14.0, 0.46, 0.14, 0.04));
  [-1, 1].forEach(s => rb(T.trl, -1.9, 1.36, s * 1.2, 14.2, 0.2, 0.08, 0.03));
  for (let x = -8.4; x < 5.0; x += 1.2) rb(T.trl, x, 1.3, 0, 0.1, 0.12, 2.36, 0.03);
  cy(T.dark, 3.5, 1.4, 0, 0.5, 0.06, 24);
  [-1, 1].forEach(s => { rb(T.dark, 2.0, 0.86, s * 0.85, 0.14, 0.92, 0.14, 0.03); rb(T.dark, 2.0, 0.33, s * 0.85, 0.3, 0.06, 0.3, 0.02); });
  rod(T.dark, [2.0, 0.65, -0.85], [2.0, 0.65, 0.85], 0.04); rod(T.dark, [2.0, 1.1, 0.95], [1.9, 1.1, 1.2], 0.02);
  [-1, 1].forEach(s => { [0.55, 0.92].forEach(y => rb(T.alu, -1.0, y, s * 1.2, 5.2, 0.1, 0.04, 0.015)); [-3.5, -1.0, 1.5].forEach(x => rb(T.dark, x, 0.95, s * 1.15, 0.06, 0.8, 0.06, 0.02)); });
  [-4.0, -5.4].forEach(x => cx(T.dark, x, 0.98, 0, 0.17, 0.9, 16));                  // reservatórios de ar
  rb(T.dark, -8.95, 0.55, 0, 0.12, 0.16, 2.3, 0.04); [-0.8, 0.8].forEach(z => rb(T.dark, -8.9, 0.95, z, 0.1, 0.7, 0.1, 0.03));
  [-1, 1].forEach(s => { rb(T.tail, -9.03, 1.25, s * 1.0, 0.04, 0.12, 0.3, 0.015); rb(T.black, -8.15, 0.68, s * 0.92, 0.02, 0.55, 0.6, 0.008); });
  // ---- rodado: pneu em lathe fechado (pontas no eixo), aro e cubo; eixo dianteiro simples, tandem e 3 do reboque duplos ----
  const R = 0.52, W = 0.31;
  const tyreProf = [[0, -W / 2], [0.3, -W / 2], [0.47, -W / 2 + 0.02], [R, -W / 2 + 0.08], [R, W / 2 - 0.08], [0.47, W / 2 - 0.02], [0.3, W / 2], [0, W / 2]].map(([r, y]) => new THREE.Vector2(r, y));
  const tyre = (x, z) => put(T.tyre, new THREE.LatheGeometry(tyreProf, 28), x, R, z, Math.PI / 2);
  const rim = (x, z, s) => { cz(T.rim, x, R, z + s * (W / 2 + 0.004), 0.3, 0.012, 24); cz(T.rim, x, R, z + s * (W / 2 + 0.03), 0.12, 0.06, 16);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; cz(T.chrome, x + Math.cos(a) * 0.17, R + Math.sin(a) * 0.17, z + s * (W / 2 + 0.018), 0.018, 0.03, 6); } };
  [-1, 1].forEach(s => { tyre(7.75, s * 1.03); rim(7.75, s * 1.03, s); });
  [4.15, 2.85, -4.9, -6.2, -7.5].forEach(x => { [-1, 1].forEach(s => { tyre(x, s * 0.72); tyre(x, s * 1.06); rim(x, s * 1.06, s); }); cz(T.black, x, R, 0, 0.07, 1.8, 10); });
  [4.15, 2.85].forEach(x => cx(T.black, x, R, 0, 0.22, 0.42, 14));
  cz(T.black, 7.75, R, 0, 0.07, 1.7, 10);
  [-4.9, -6.2, -7.5].forEach(x => [-1, 1].forEach(s => { rb(T.black, x, 0.98, s * 0.6, 0.12, 0.3, 0.1, 0.03); cy(T.black, x - 0.42, 1.02, s * 0.6, 0.15, 0.24, 12); }));
  [-1, 1].forEach(s => rb(T.black, -6.2, 1.12, s * 0.95, 4.0, 0.03, 0.66, 0.012));
  // uma malha por material
  for (const [m, geos] of bins) {
    const mesh = new THREE.Mesh(mergeGeometries(geos.map(q => q.index ? q.toNonIndexed() : q), false), m);   // RoundedBox é não indexada: tudo não indexado
    mesh.name = 'carreta'; mesh.castShadow = mesh.receiveShadow = true; mesh.userData.noEdges = true; mesh.userData.solid = true; g.add(mesh);
  }
  // placa de segurança traseira (decalque)
  const hz = hazardPlate(2.3, 0.1); hz.position.set(-9.03, 0.55, 0); hz.rotation.y = -HALF; hz.userData.open = true; g.add(hz);
  return g;
}

// =====================================================================================================
// zona de corte
// under roller: duas vigas-canal azuis paralelas, cada uma com dois rolos revestidos de poliuretano, mancais e
// motorredutor hidráulico. A bobina apoia nos quatro rolos (eixo da bobina = eixo local x).
// =====================================================================================================
export function underRoller(reelW = 4, span = 4.2) {
  const g = new THREE.Group(), B = new Batch();
  const blue = K.mat(0x1f4fbf, { tri: 'painted', rough: 0.45, metal: 0.3, aS: 0.12, nS: 0.3 }), blue2 = K.mat(0x2a63d4, { tri: 'painted', rough: 0.4, metal: 0.4, aS: 0.1, nS: 0.25 });
  const pu = K.mat(0x1b1d21, { rough: 0.65 }), dark = K.mat(0x22272d, { tri: 'painted', rough: 0.6, metal: 0.4 }), steel = K.mat(0x9aa4ae, { rough: 0.35, metal: 0.8 });
  const hoseM = K.mat(0x121316, { rough: 0.6 }), yel = K.mat(0xe7b416, { rough: 0.5 }), grey = K.mat(0xc9ccc4, { tri: 'painted', rough: 0.5, metal: 0.2, aS: 0.2 });
  const rollers = [], BL = span + 2.4;
  const coreG = cached('urCore', () => merge([lathe([[0.1, 0.275], [0.5, 0.275], [0.56, 0.25], [0.56, -0.25], [0.5, -0.275], [0.1, -0.275]], 28), cyG(0.16, 0.16, 0.62, 14)]).rotateZ(-HALF));
  const treadG = cached('urTread', () => lathe([[0.555, 0.2], [0.598, 0.185], [0.61, 0.1], [0.61, -0.1], [0.598, -0.185], [0.555, -0.2]], 28).rotateZ(-HALF));
  const boltG = cached('urBolts', () => { const l = []; for (let k = 0; k < 8; k++) { const a = k * PI / 4; [-1, 1].forEach(s => l.push(cyG(0.035, 0.035, 0.03, 8, s * 0.285, 0.36 * Math.cos(a), 0.36 * Math.sin(a), 'x'))); } return merge(l); });
  [-1, 1].forEach(s => {
    const x = s * (reelW / 2 - 0.15);
    // viga-canal: alma dupla, mesa inferior, enrijecedores
    B.box(blue, x, 0.03, 0, 0.82, 0.06, BL, 0, 0, 0, true);
    [-1, 1].forEach(w => { B.box(blue, x + w * 0.37, 0.33, 0, 0.04, 0.56, BL, 0, 0, 0, true); B.box(blue, x + w * 0.37, 0.62, 0, 0.12, 0.03, BL); });
    for (let z = -BL / 2 + 0.3; z < BL / 2; z += 0.6) B.box(blue, x, 0.33, z, 0.7, 0.5, 0.03);
    [-1, 1].forEach(e => {
      const z = e * span / 2, r = new THREE.Group(); r.position.set(x, 0.9, z);
      r.add(mesh(coreG, blue2, true), mesh(treadG, pu, true), mesh(boltG, steel, true), proxyLines([...circlePairs(0.6, 0.27, 'x', 20), ...circlePairs(0.6, -0.27, 'x', 20)]));
      g.add(r); rollers.push(r);
      // pedestais + mancais (pillow blocks) dos dois lados do rolo
      [-1, 1].forEach(w => { B.box(blue, x + w * 0.37, 0.72, z, 0.05, 0.36, 0.6); place(g, rbox(0.16, 0.3, 0.42, 0.03, dark, { seg: 1, edges: false }), x + w * 0.4, 0.92, z); });
      // motorredutor hidráulico no lado externo + mangueiras
      place(g, rbox(0.3, 0.42, 0.42, 0.04, blue, { seg: 1 }), x + s * 0.6, 0.9, z);
      B.cylX(dark, x + s * 0.88, 0.9, z, 0.14, 0.32, 14); B.cylX(steel, x + s * 1.05, 0.9, z, 0.08, 0.05, 10);
      [-0.06, 0.06].forEach(dz => { const c = new THREE.CatmullRomCurve3([V(x + s * 0.95, 1.02, z + dz), V(x + s * 1.1, 0.95, z + dz + 0.2), V(x + s * 0.95, 0.3, z + dz + 0.5), V(x + s * 0.5, 0.1, z + dz + 0.6)]); g.add(mesh(new THREE.TubeGeometry(c, 12, 0.025, 5), hoseM, true)); });
    });
    [-1, 1].forEach(e => B.box(dark, x, 0.75, e * (BL / 2 - 0.05), 0.5, 0.3, 0.08));
  });
  // travessas de ligação, caixa de comando com painel, esteira de mangueiras até o comando
  B.box(blue, 0, 0.2, 0, reelW - 0.4, 0.25, 0.4, 0, 0, 0, true); B.box(blue, 0, 0.2, span / 2 + 0.9, reelW - 0.4, 0.2, 0.25);
  place(g, rbox(1.4, 1.1, 0.6, 0.05, blue), 0, 0.85, span / 2 + 1.6);
  B.box(dark, 0, 0.15, span / 2 + 1.6, 1.2, 0.3, 0.5);
  B.box(dark, 0.0, 0.85, span / 2 + 1.902, 0.015, 1.0, 0.012); B.box(steel, 0.08, 0.85, span / 2 + 1.915, 0.04, 0.16, 0.03);
  B.box(grey, -0.38, 1.0, span / 2 + 1.905, 0.42, 0.3, 0.012); B.box(K.mat(0x0d1a12, { rough: 0.2, emissive: 0x33ff88, ei: 0, night: 1.5 }), -0.38, 1.03, span / 2 + 1.913, 0.24, 0.1, 0.01);
  [0.82, 0.66, 0.5].forEach((y, i) => B.cylZ(i === 0 ? K.mat(0xd7261e, { rough: 0.4 }) : i === 1 ? K.mat(0x2e9e44, { rough: 0.4 }) : yel, 0.45, y, span / 2 + 1.92, 0.04, 0.04, 10));
  [-1, 1].forEach(s => B.tube(hoseM, V(s * 0.6, 0.12, span / 2 + 1.3), V(s * 1.5, 0.12, span / 2 + 0.6), 0.04));
  B.build(g); flatten(g);
  // altura do centro da bobina apoiada nos rolos (raio externo do flange R)
  g.userData.reelY = (R) => 0.9 + Math.sqrt(Math.max(0, (R + 0.6) ** 2 - (span / 2) ** 2));
  g.userData.spin = (a) => rollers.forEach(r => { r.rotation.x = a; });
  return g;
}

// cavalete de roletes em V para o tramo esticado (tubo de 0,42–0,48 m com centro a 1,46 m; tubo ao longo de z)
export function pipeStand() {
  const g = new THREE.Group(), B = new Batch();
  const steel = K.mat(0xd9a400, { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.14, nS: 0.3 }), roll = K.mat(0x2a2e33, { rough: 0.45, metal: 0.6 }), dark = K.mat(0x22272d, { rough: 0.6, metal: 0.4 });
  B.box(steel, 0, 0.05, 0, 1.15, 0.1, 0.16, 0, 0, 0, true);
  [-0.5, 0.5].forEach(x => { B.box(steel, x, 0.035, 0, 0.18, 0.07, 0.62, 0, 0, 0, true); [-0.22, 0.22].forEach(z => B.cylY(dark, x, 0.08, z, 0.025, 0.04, 6)); });
  [-1, 1].forEach(s => {
    B.box(steel, s * 0.36, 0.6, 0, 0.1, 1.0, 0.1, 0, 0, 0, true);
    B.tube(steel, V(s * 0.52, 0.08, 0.24), V(s * 0.36, 0.7, 0.0), 0.022); B.tube(steel, V(s * 0.52, 0.08, -0.24), V(s * 0.36, 0.7, 0.0), 0.022);
    // rolete inclinado 25° (V): eixo a 0,315 m do centro do tubo
    const c = V(s * 0.287, 1.247, 0);
    B.at(cached('psRoll', () => merge([cyG(0.075, 0.075, 0.48, 14), cyG(0.02, 0.02, 0.56, 6)])), roll, c.x, c.y, 0, 1, 1, 1, 0, 0, -s * 1.1345);
    B.box(steel, s * 0.535, 1.25, 0, 0.04, 0.24, 0.16); B.box(steel, s * 0.45, 1.13, 0, 0.2, 0.05, 0.16);
  });
  B.box(steel, 0, 1.1, 0, 0.95, 0.1, 0.16, 0, 0, 0, true); B.box(steel, 0, 1.17, 0, 0.08, 0.08, 0.16);
  B.build(g); flatten(g);
  return g;
}

// =====================================================================================================
// Escavadeira de ~25 t com tesoura hidráulica de demolição. Eixo local +x = frente do braço.
// pose(alvo Vector3 local do grupo, mandíbula 0..1): IK de duas seções (lança 7,0 + braço 5,2), tesoura vertical;
// pino da lança em (1,1; 1,3; 0,4) da superestrutura (y = 1,4); pulso 2,45 m acima das pontas das mandíbulas.
// Os cilindros (lança ×2, braço, tesoura + articulação) acompanham a pose.
// =====================================================================================================
function excMats() {
  return {
    yel: K.mat(0xd8a91a, { tri: 'painted', rough: 0.45, metal: 0.25, aS: 0.12, nS: 0.25, rS: 0.45 }),
    yel2: K.mat(0xbf9216, { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.3 }),
    dark: K.mat(0x1d2126, { tri: 'painted', rough: 0.75, metal: 0.35, aS: 0.45, nS: 0.6 }),
    shoe: K.mat(0x2e3237, { tri: 'painted', rough: 0.85, metal: 0.45, aS: 0.7, nS: 0.9 }),
    grey: K.mat(0x4d555e, { tri: 'painted', rough: 0.6, metal: 0.45, aS: 0.3 }),
    steel: K.mat(0x8c939b, { tri: 'painted', rough: 0.4, metal: 0.65, aS: 0.3 }),
    blade: K.mat(0xb8c0c8, { rough: 0.3, metal: 0.85 }),
    chrome: K.mat(0xdde2e7, { rough: 0.14, metal: 0.95 }),
    glass: K.mat(0x14222d, { rough: 0.05, metal: 0.85, emissive: 0xffd49a, ei: 0, night: 0.8 }),
    black: K.mat(0x141619, { rough: 0.7, metal: 0.25 }),
    hose: K.mat(0x101113, { rough: 0.6 }),
    lamp: K.mat(0xdfe6ea, { rough: 0.1, metal: 0.6, emissive: 0xfff1d0, ei: 0, night: 3 }),
  };
}

export function excavatorShear() {
  const g = new THREE.Group(), upper = new THREE.Group(), boom = new THREE.Group(), stick = new THREE.Group(), tool = new THREE.Group();
  const E = excMats(), BL = new Batch(), BU = new Batch(), BB = new Batch(), BS = new Batch(), BT = new Batch(), BA = new Batch(), BJ = new Batch();
  // ---------- esteiras: chassi, roletes, roda motriz, roda-guia, 52 sapatas por lado ----------
  const TX = 1.85, TY = 0.465, TR = 0.4, TZ = 1.3, TW = 0.7;
  const shoeG = cached('exShoe', () => merge([bxG(0.18, 0.06, TW), bxG(0.04, 0.04, TW, 0, -0.045, 0), bxG(0.17, 0.08, 0.07, 0, 0.065, 0.17), bxG(0.17, 0.08, 0.07, 0, 0.065, -0.17)]));
  const rollG = cached('exRoll', () => lathe([[0.04, 0.26], [0.12, 0.26], [0.12, 0.2], [0.09, 0.17], [0.09, -0.17], [0.12, -0.2], [0.12, -0.26], [0.04, -0.26]], 12).rotateX(HALF));
  const wheelG = cached('exWheel', () => lathe([[0.1, 0.24], [0.33, 0.24], [0.35, 0.08], [0.39, 0.04], [0.39, -0.04], [0.35, -0.08], [0.33, -0.24], [0.1, -0.24]], 20).rotateX(HALF));
  const loopL = 4 * TX + 2 * PI * TR, nShoe = Math.round(loopL / 0.19), dsh = loopL / nShoe;
  [-1, 1].forEach(s => {
    const z = s * TZ;
    for (let i = 0; i < nShoe; i++) { const [x, y, a] = loopAt(-TX, TX, TY, TR, i * dsh); BL.at(shoeG, E.shoe, x, y, z, 1, 1, 1, 0, 0, a + HALF); }
    g.add(extrudeXY([[-1.5, 0.3], [1.5, 0.3], [1.74, 0.47], [1.5, 0.64], [-1.5, 0.64], [-1.74, 0.47]], 0.5, E.dark, { bevel: 0.03, z, edges: false }));
    for (let k = 0; k < 7; k++) BL.at(rollG, E.grey, -1.29 + k * 0.43, 0.29, z);
    [-0.6, 0.6].forEach(x => BL.at(rollG, E.grey, x, 0.665, z, 0.75, 0.75, 0.8));
    BL.at(wheelG, E.dark, -TX, TY, z); BL.at(wheelG, E.grey, TX, TY, z);
    for (let k = 0; k < 11; k++) { const a = k * 2 * PI / 11; BL.box(E.dark, -TX + 0.37 * Math.cos(a), TY + 0.37 * Math.sin(a), z, 0.1, 0.09, 0.2, 0, 0, a); }
    BL.cylZ(E.dark, -TX, TY, z - s * 0.4, 0.3, 0.3, 16); BL.cylZ(E.grey, -TX, TY, z - s * 0.57, 0.16, 0.08, 10);
    BL.box(E.dark, 0.0, 0.645, z, 2.4, 0.03, 0.56);
    g.add(proxyBox(2 * TX + 0.93, 0.93, TW, 0, 0.465, z));
  });
  place(g, rbox(1.7, 0.42, 2.2, 0.06, E.dark), 0, 0.62, 0);
  g.add(extrudeXZ(oct(1.0, 0.85, 0.32), 0.25, 0.83, E.dark, { bevel: 0.03, edges: false }));
  g.add(mesh(cached('exSlew', () => cyG(0.95, 0.95, 0.32, 32, 0, 1.24)), E.black, true));

  // ---------- superestrutura: chassi, contrapeso curvo, capô, compartimentos, cabine ROPS ----------
  upper.position.y = 1.4; g.add(upper);
  place(upper, rbox(3.85, 0.3, 2.9, 0.05, E.dark), -0.12, 0.15, 0);
  place(upper, rbox(0.6, 0.34, 1.15, 0.05, E.dark, { edges: false }), 1.88, 0.2, 0.4);
  const cwP = [[-1.75, -1.45]]; for (let k = 0; k <= 12; k++) { const z = -1.45 + k * 2.9 / 12; cwP.push([-Math.sqrt(2.9 * 2.9 - z * z), z]); } cwP.push([-1.75, 1.45]);
  upper.add(extrudeXZ(cwP, 1.2, -0.15, E.yel, { bevel: 0.1, bseg: 3 }));
  BU.box(E.black, -2.62, 0.5, 0, 0.3, 0.12, 1.4, 0, 0, 0);
  place(upper, rbox(1.75, 0.78, 2.9, 0.12, E.yel), -0.88, 0.69, 0);
  [-0.55, 0.55].forEach(z => { BU.box(E.black, -1.15, 1.083, z, 0.9, 0.012, 0.8); for (let k = 0; k < 8; k++) BU.box(E.dark, -1.55 + k * 0.11 + 0.05, 1.09, z, 0.05, 0.015, 0.78, 0, 0, 0.6); });
  louvre(BU, E.black, E.dark, -1.0, 0.7, 1.455, 0.9, 0.48, 'z+');
  [-1, 1].forEach(s => { BU.box(E.black, -0.35, 0.69, s * 1.455, 0.015, 0.7, 0.012); BU.box(E.chrome, -0.5, 0.75, s * 1.462, 0.03, 0.1, 0.02); });
  BU.tube(E.dark, V(-0.7, 1.08, 1.0), V(-0.7, 1.52, 1.0), 0.06, 10); BU.box(E.black, -0.7, 1.53, 1.0, 0.16, 0.015, 0.16, 0, 0, 0.35);
  BU.cylY(E.black, -0.3, 1.18, 0.95, 0.09, 0.22, 10);
  place(upper, rbox(1.3, 0.75, 0.66, 0.06, E.yel), 0.65, 0.675, 1.12);
  guard(BU, E.yel, [[0.1, 1.38], [1.25, 1.38]], 1.05, { h: 0.55, step: 0.6, r: 0.02 });
  BU.box(E.dark, 1.42, 0.25, 1.2, 0.25, 0.04, 0.4); BU.box(E.dark, 1.42, 0.55, 1.2, 0.25, 0.04, 0.4);
  // cabine (perfil lateral), vidros, ROPS/FOPS, grade frontal, espelho
  const cabP = [[-0.15, 0.3], [1.66, 0.3], [1.66, 0.85], [1.47, 1.6], [1.25, 1.66], [-0.05, 1.66], [-0.15, 1.55]], cabZ = -0.96, cabW = 1.0, zo = cabZ - cabW / 2, zi = cabZ + cabW / 2;
  upper.add(extrudeXY(cabP, cabW, E.yel, { bevel: 0.04, z: cabZ }));
  segBox(BU, E.glass, [1.66, 0.85], [1.47, 1.6], cabZ, cabW - 0.12, 0.015, { off: 0.008, trim: 0.05 });
  segBox(BU, E.glass, [1.66, 0.3], [1.66, 0.85], cabZ, cabW - 0.12, 0.015, { off: 0.008, trim: 0.1 });
  upper.add(extrudeXY([[0.05, 0.62], [1.55, 0.62], [1.55, 0.9], [1.38, 1.56], [0.0, 1.56]], 0.012, E.glass, { edges: false, z: zo - 0.006 }));
  upper.add(extrudeXY([[0.3, 0.9], [1.55, 0.9], [1.38, 1.56], [0.3, 1.56]], 0.012, E.glass, { edges: false, z: zi + 0.006 }));
  BU.box(E.glass, -0.156, 1.12, cabZ, 0.012, 0.7, 0.82);
  [zo - 0.012, zi + 0.012].forEach(z => {
    BU.tube(E.black, V(1.665, 0.32, z), V(1.665, 0.86, z), 0.03); BU.tube(E.black, V(1.665, 0.86, z), V(1.475, 1.61, z), 0.03);
    BU.tube(E.black, V(1.475, 1.61, z), V(-0.06, 1.665, z), 0.03); BU.tube(E.black, V(-0.16, 0.32, z), V(-0.16, 1.56, z), 0.035);
  });
  BU.box(E.black, 0.75, 1.08, zo - 0.012, 0.035, 0.95, 0.02);
  [-0.05, 0.6, 1.25].forEach(x => BU.tube(E.black, V(x, 1.72, zo + 0.02), V(x, 1.72, zi - 0.02), 0.022));
  [zo + 0.05, cabZ, zi - 0.05].forEach(z => BU.tube(E.black, V(-0.05, 1.72, z), V(1.3, 1.72, z), 0.02));
  [[-0.05, zo + 0.05], [1.3, zo + 0.05], [-0.05, zi - 0.05], [1.3, zi - 0.05]].forEach(([x, z]) => BU.tube(E.black, V(x, 1.65, z), V(x, 1.72, z), 0.02));
  for (let k = 0; k < 6; k++) { const z = cabZ - 0.4 + k * 0.16; BU.tube(E.black, V(1.78, 0.86, z), V(1.59, 1.63, z), 0.016); }
  [0.95, 1.4].forEach(t => BU.tube(E.black, V(1.78 - (t - 0.86) * 0.25, t, cabZ - 0.45), V(1.78 - (t - 0.86) * 0.25, t, cabZ + 0.45), 0.016));
  BU.tube(E.black, V(1.6, 1.0, zo), V(1.78, 1.25, zo - 0.18), 0.015); place(upper, rbox(0.05, 0.28, 0.16, 0.02, E.black, { seg: 1, edges: false }), 1.8, 1.3, zo - 0.2);
  BU.box(E.lamp, 1.2, 1.7, zo + 0.15, 0.08, 0.06, 0.12);
  // suportes do pé da lança e olhais dos cilindros da lança
  const bfP = [[0.55, 0.3], [1.75, 0.3], [1.62, 1.05], ...arcPts(1.1, 1.3, 0.3, -0.5, PI + 0.6, 7), [0.65, 0.8]];
  [-1, 1].forEach(s => upper.add(extrudeXY(bfP, 0.08, E.yel, { bevel: 0.015, z: 0.4 + s * 0.34 })));
  BU.cylZ(E.steel, 1.1, 1.3, 0.4, 0.1, 0.84, 12);
  const BCB = [1.95, 0.45];
  [-1, 1].forEach(s => BU.box(E.yel2, BCB[0], BCB[1], 0.4 + s * 0.38, 0.32, 0.3, 0.06));
  BU.cylZ(E.steel, BCB[0], BCB[1], 0.4, 0.06, 1.0, 10);
  const bcn = beacon(); bcn.position.set(0.1, 1.77, cabZ - 0.3); upper.add(bcn);

  // ---------- lança "banana" em caixão (loft de seções chanfradas) ----------
  const L1 = 7.0, L2 = 5.2;
  boom.position.set(1.1, 1.3, 0.4); upper.add(boom);
  const bX = [0, 0.6, 1.5, 2.6, 3.3, 4.2, 5.5, 6.4, 7.0], bC = [0, 0.25, 0.55, 0.78, 0.8, 0.62, 0.3, 0.1, 0], bH = [0.27, 0.3, 0.36, 0.42, 0.42, 0.38, 0.32, 0.28, 0.26], bW = [0.27, 0.28, 0.29, 0.29, 0.29, 0.28, 0.26, 0.25, 0.24];
  const bc = x => interp(bX, bC, x), bh = x => interp(bX, bH, x), bw = x => interp(bX, bW, x);
  const sec = (x, c, h, w, ch) => ({ x, pts: [[c - h, -w + ch], [c - h, w - ch], [c - h + ch, w], [c + h - ch, w], [c + h, w - ch], [c + h, -w + ch], [c + h - ch, -w], [c - h + ch, -w]] });
  const bxs = []; for (let i = 0; i <= 18; i++) bxs.push(i * L1 / 18);
  const bm = K.loft(bxs.map(x => sec(x, bc(x), bh(x), bw(x), 0.05)), E.yel); bm.userData.noEdges = true; boom.add(bm);
  boom.add(hide(K.loft(bxs.filter((_, i) => i % 3 === 0).map(x => ({ x, pts: [[bc(x) - bh(x), -bw(x)], [bc(x) - bh(x), bw(x)], [bc(x) + bh(x), bw(x)], [bc(x) + bh(x), -bw(x)]] })), HIDDEN)));
  BB.cylZ(E.yel, 0, 0, 0, 0.28, 0.56, 18); BB.cylZ(E.yel, L1, 0, 0, 0.25, 0.62, 18); BB.cylZ(E.steel, L1, 0, 0, 0.09, 0.74, 10);
  const BCR = [2.65, 0.28], SCB = [3.3, 1.3];
  [-1, 1].forEach(s => BB.box(E.yel2, BCR[0], BCR[1] + 0.03, s * 0.32, 0.36, 0.3, 0.06));
  BB.cylZ(E.steel, BCR[0], BCR[1], 0, 0.065, 0.92, 10);
  BB.box(E.yel2, SCB[0], SCB[1] - 0.04, 0, 0.42, 0.22, 0.3); BB.cylZ(E.steel, SCB[0], SCB[1], 0, 0.06, 0.4, 10);
  BB.box(E.lamp, 2.0, bc(2) + bh(2) + 0.06, -0.18, 0.12, 0.1, 0.12); BB.box(E.black, 2.0, bc(2) + bh(2) + 0.02, -0.18, 0.06, 0.06, 0.06);
  const hoses = []; [-0.2, -0.08, 0.08, 0.2].forEach(z => hoses.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0.3, 1.5, 3.0, 4.5, 6.0, 6.9].map(x => V(x, bc(x) + bh(x) + 0.05, z))), 30, 0.032, 5)));
  boom.add(mesh(merge(hoses), E.hose, true));

  // ---------- braço (stick): perfil lateral com cauda para o cilindro do braço ----------
  stick.position.set(L1, 0, 0); boom.add(stick);
  stick.add(extrudeXY([[-0.78, 0.6], [-0.42, 0.72], [0.5, 0.5], [4.85, 0.25], [5.38, 0.13], [5.42, -0.12], [4.9, -0.2], [0.45, -0.32], [-0.25, -0.33], [-0.72, 0.15]], 0.44, E.yel, { bevel: 0.03 }));
  const SCR = [-0.6, 0.6], TCB = [0.55, 0.5], GL = [4.6, 0.3];
  BS.cylZ(E.yel, 0, 0, 0, 0.22, 0.5, 16); BS.cylZ(E.yel, L2, 0, 0, 0.17, 0.5, 14); BS.cylZ(E.steel, SCR[0], SCR[1], 0, 0.06, 0.56, 10);
  BS.box(E.yel2, TCB[0], TCB[1] - 0.02, 0, 0.35, 0.18, 0.26); BS.cylZ(E.steel, TCB[0], TCB[1], 0, 0.055, 0.32, 10);
  BS.cylZ(E.steel, GL[0], GL[1], 0, 0.07, 0.66, 10);
  stick.add(mesh(merge([-0.1, 0.1].map(z => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.3, 0.76, z), V(0.6, 0.56, z), V(2.5, 0.42, z), V(4.3, 0.33, z), V(5.0, 0.26, z)]), 24, 0.03, 5))), E.hose, true));

  // ---------- tesoura de demolição: acoplador, rotador, corpo, mandíbulas com lâminas ----------
  tool.position.set(L2, 0, 0); stick.add(tool);
  const TLP = [0.42, 0.05];
  [-1, 1].forEach(s => tool.add(extrudeXY([[-0.32, -0.42], [0.58, -0.42], [0.62, 0.12], [0.34, 0.22], [-0.18, 0.18], [-0.34, 0.0]], 0.06, E.dark, { z: s * 0.3, bevel: 0.01, edges: false })));
  BT.box(E.dark, 0.12, -0.4, 0, 0.92, 0.06, 0.66); BT.cylZ(E.steel, 0, 0, 0, 0.085, 0.72, 10); BT.cylZ(E.steel, TLP[0], TLP[1], 0, 0.075, 0.72, 10);
  BT.cylY(E.dark, 0, -0.53, 0, 0.44, 0.18, 24); BT.cylY(E.steel, 0, -0.63, 0, 0.47, 0.05, 24); BT.cylY(E.dark, 0.36, -0.5, 0.26, 0.1, 0.22, 10);
  tool.add(extrudeXY([[-0.48, -0.66], [0.48, -0.66], [0.42, -1.0], [0.3, -1.36], [-0.3, -1.36], [-0.42, -1.0]], 0.62, E.yel, { bevel: 0.04 }));
  [-1, 1].forEach(s => { BT.cylZ(E.dark, 0, -1.2, s * 0.33, 0.26, 0.1, 20); BT.cylZ(E.steel, 0, -1.2, s * 0.39, 0.12, 0.04, 12); });
  BT.box(E.black, 0.0, -0.95, 0.312, 0.5, 0.3, 0.01);
  [-1, 1].forEach(s => tool.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.2, 0.05, s * 0.12), V(-0.45, -0.25, s * 0.18), V(-0.3, -0.6, s * 0.2)]), 10, 0.03, 5), E.hose, true)));
  const jawA = new THREE.Group(), jawB = new THREE.Group(); jawA.position.set(0, -1.2, 0); jawB.position.set(0, -1.2, 0); tool.add(jawA, jawB);
  const jA = [[-0.14, 0.1], [0.18, 0.14], [0.4, -0.12], [0.42, -0.55], [0.3, -0.98], [0.12, -1.22], [0.03, -1.25], [-0.02, -1.08], [-0.04, -0.6], [-0.08, -0.22]];
  const bl = [[-0.085, -0.24], [-0.045, -0.62], [-0.025, -1.06], [0.035, -1.04], [0.015, -0.6], [-0.025, -0.24]];
  jawA.add(extrudeXY(jA, 0.22, E.yel, { bevel: 0.03 })); jawA.add(extrudeXY(bl, 0.236, E.blade, { edges: false }));
  const mir = p => p.map(([x, y]) => [-x, y]);
  [-1, 1].forEach(s => { jawB.add(extrudeXY(mir(jA), 0.11, E.dark, { bevel: 0.02, z: s * 0.175 })); jawB.add(extrudeXY(mir(bl), 0.122, E.blade, { z: s * 0.175, edges: false })); });
  BJ.box(E.dark, 0.17, 0.02, 0, 0.22, 0.2, 0.46);
  BT.cylZ(E.steel, 0, -1.2, 0, 0.11, 0.74, 12);

  // ---------- cilindros hidráulicos e articulação da tesoura (atualizados em pose) ----------
  const boomCyl = [-1, 1].map(() => { const c = hydCyl(E.yel, E.chrome, 0.105, 0.06, 1.9, 1.7); upper.add(c.grp); return c; });
  const stickCyl = hydCyl(E.yel, E.chrome, 0.1, 0.058, 2.3, 2.1); upper.add(stickCyl.grp);
  const toolCyl = hydCyl(E.yel, E.chrome, 0.085, 0.05, 2.1, 1.9); upper.add(toolCyl.grp);
  const linkG = [-1, 1].map(() => { const m = mesh(unitBox(), E.dark, true); m.scale.set(1, 0.14, 0.045); upper.add(m); return m; });
  const linkH = [-1, 1].map(() => { const m = mesh(unitBox(), E.yel2, true); m.scale.set(1, 0.16, 0.05); upper.add(m); return m; });
  BS.build(stick); BB.build(boom); BU.build(upper); BL.build(g); BT.build(tool); BJ.build(jawB); BA.build(jawA);
  linkG.concat(linkH).forEach(m => { m.userData.keep = true; });
  [g, upper, boom, stick, tool, jawA, jawB].forEach(flatten);

  const pA = V(), pB = V(), LG = 0.55, LH = 0.62;
  const setLink = (m, a, b, z) => { m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); m.rotation.set(0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])); m.scale.x = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.12; };
  return {
    group: g, upper, beacon: bcn, L1, L2,
    pose(target, jaw) {
      // alvo no espaço do grupo: girar a parte superior para o alvo e resolver a IK no plano vertical
      const yaw = Math.atan2(-target.z, target.x); upper.rotation.y = yaw;
      const px = 1.1, py = 1.4 + 1.3;                 // pino da lança
      const d = Math.hypot(target.x, target.z) - px, h = target.y + 2.45 - py;   // pulso fica 2,45 m acima da ponta das mandíbulas
      const D = Math.min(L1 + L2 - 0.01, Math.hypot(d, h));
      const a2 = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2))));
      const a1 = Math.atan2(h, d) + Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
      boom.rotation.z = a1; stick.rotation.z = -(Math.PI - a2); tool.rotation.z = -(boom.rotation.z + stick.rotation.z); // tesoura sempre vertical
      const open = 0.55 * (1 - jaw); jawA.rotation.x = 0; jawA.rotation.z = open; jawB.rotation.z = -open;
      // cadeia cinemática no plano da superestrutura (x, y); z constante por peça
      const b = boom.rotation.z, st = stick.rotation.z, tr = tool.rotation.z, cb = Math.cos(b), sb = Math.sin(b);
      const BP = (x, y) => [1.1 + x * cb - y * sb, 1.3 + x * sb + y * cb];
      const SP = (x, y) => BP(L1 + x * Math.cos(st) - y * Math.sin(st), x * Math.sin(st) + y * Math.cos(st));
      const TP = (x, y) => SP(L2 + x * Math.cos(tr) - y * Math.sin(tr), x * Math.sin(tr) + y * Math.cos(tr));
      const rE = BP(...BCR);
      boomCyl.forEach((c, i) => { const z = 0.4 + (i ? 1 : -1) * 0.4; c.set(pA.set(BCB[0], BCB[1], z), pB.set(rE[0], rE[1], z)); });
      const s0 = BP(...SCB), s1 = SP(...SCR); stickCyl.set(pA.set(s0[0], s0[1], 0.4), pB.set(s1[0], s1[1], 0.4));
      // articulação: biela-guia (no braço) + biela H (na tesoura) unidas no olhal da haste
      const G = SP(...GL), Tt = TP(...TLP), dx = Tt[0] - G[0], dy = Tt[1] - G[1], dd = Math.max(1e-4, Math.hypot(dx, dy));
      let R;
      if (dd >= LG + LH) R = [G[0] + dx * LG / dd, G[1] + dy * LG / dd];
      else {
        const aa = (LG * LG - LH * LH + dd * dd) / (2 * dd), hh = Math.sqrt(Math.max(0, LG * LG - aa * aa)), bx = G[0] + aa * dx / dd, by = G[1] + aa * dy / dd;
        const n = [-Math.sin(b + st), Math.cos(b + st)], r1 = [bx - hh * dy / dd, by + hh * dx / dd], r2 = [bx + hh * dy / dd, by - hh * dx / dd];
        R = ((r1[0] - G[0]) * n[0] + (r1[1] - G[1]) * n[1]) > ((r2[0] - G[0]) * n[0] + (r2[1] - G[1]) * n[1]) ? r1 : r2;
      }
      const t0 = SP(...TCB); toolCyl.set(pA.set(t0[0], t0[1], 0.4), pB.set(R[0], R[1], 0.4));
      linkG.forEach((m, i) => setLink(m, G, R, 0.4 + (i ? 1 : -1) * 0.27));
      linkH.forEach((m, i) => setLink(m, R, Tt, 0.4 + (i ? 1 : -1) * 0.33));
    },
  };
}

// =====================================================================================================
// operário com EPI (v2, Task 5): a pessoa articulada de figure.js — tripulante com macacão de faixas refletivas, colete,
// capacete branco, luvas e botas (~1,75 m, malhas fechadas). Origem nos pés, olhando para +z girado de rot.
// =====================================================================================================
export function worker(rot = 0, actor = null) {
  const p = person({ ppe: 'crew', seed: 7, actor });
  p.group.rotation.y = rot; p.group.name = 'operario';
  return p.group;
}

// giroflex âmbar (pisca de forma determinística a partir do tempo)
export function beacon(color = 0xffa000) {
  const m = K.realize(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1, roughness: 0.3 }));
  const lens = cached('beaconLens', () => lathe([[0.135, -0.06], [0.135, 0.02], [0.12, 0.09], [0.075, 0.125], [0.001, 0.135]], 14));
  const b = new THREE.Mesh(lens, m); b.userData.noEdges = true; b.userData.keep = true;
  const base = mesh(cached('beaconBase', () => merge([cyG(0.16, 0.17, 0.05, 14, 0, -0.085, 0), cyG(0.145, 0.145, 0.012, 14, 0, -0.05, 0)])), K.mat(0x15171a, { rough: 0.6 }), true); b.add(base);
  b.userData.blink = (t, phase, dusk) => { const p = Math.max(0, Math.sin((t * 2.2 + phase) * Math.PI * 2)); m.emissiveIntensity = (0.4 + 0.6 * dusk) * (0.4 + 4.0 * Math.pow(p, 6)); };
  return b;
}

// =====================================================================================================
// Reel driver (torre de acionamento de bobina): base com passarelas (rdL × rdW × rdH), duas torres em A nos lados ±z
// com mancais, eixo da bobina = eixo local z, motorredutor hidráulico no lado +z, escada com plataforma, painel.
// userData.reel (Group no centro da bobina) gira em torno de z: userData.spin(a) → reel.rotation.z = a.
// userData.setLoaded(bool) mostra/oculta a bobina montada (e o tramo que sai dela).
// O tramo sai tangente pela parte de baixo da bobina, rumo a −x (userData.payout / userData.payoutExit).
// =====================================================================================================
// opções do reel driver / bobina: aceita também as chaves do layout (cor, corBobina, bDiam, bLarg, bNucleo, bEnch %, tramoDiam)
function reelOpts(A = {}) {
  A = A || {};
  return {
    rdL: A.rdL ?? 7.95, rdW: A.rdW ?? 9.23, rdH: A.rdH ?? 1.5, color: A.color ?? A.cor ?? 0xf2b705, d: A.d ?? A.bDiam ?? 9, w: A.w ?? A.bLarg ?? 5.2,
    core: A.core ?? A.bNucleo ?? 4, reelColor: A.reelColor ?? A.corBobina ?? 0x1d4ed8, fill: A.fill ?? (A.bEnch != null ? A.bEnch / 100 : 0.85),
    pipeD: A.pipeD ?? A.tramoDiam ?? 0.42, clear: A.clear ?? 0.4,
  };
}
// bobina de flexível (flanges com furos de alívio e nervuras, cubo, eixo-árvore, camadas de tubo): origem no centro,
// eixo = z local; shaftHalf = meio comprimento do eixo-árvore; coupling = acoplamento do acionamento em +z
function buildFlexReel(o, shaftHalf, coupling = null) {
  const reel = new THREE.Group(), BR = new Batch(), R = o.d / 2, hw = o.w / 2;
  const reelM = K.mat(o.reelColor, { tri: 'painted', rough: 0.45, metal: 0.35, aS: 0.12, nS: 0.3 }), pipeM = K.mat(0x1d2024, { rough: 0.55, metal: 0.05 });
  const dark = K.mat(0x22272d, { tri: 'painted', rough: 0.65, metal: 0.4, aS: 0.35 }), steel = K.mat(0x9aa4ae, { rough: 0.35, metal: 0.8 });
  const rc = o.core / 2, rOut = rc + (R - rc) * o.fill, pr = o.pipeD / 2, ft = 0.07;
  const fl = new THREE.Shape(); fl.absarc(0, 0, R, 0, PI * 2, false);
  const holes = [new THREE.Path().absarc(0, 0, 0.32, 0, PI * 2, true)];
  for (let k = 0; k < 8; k++) { const a = k * PI / 4 + PI / 8, rr = (rc + R) / 2 + 0.1; holes.push(new THREE.Path().absarc(rr * Math.cos(a), rr * Math.sin(a), Math.min(0.68, (R - rc) * 0.28), 0, PI * 2, true)); }
  fl.holes.push(...holes);
  const flG = cached(`rdFl${R}|${rc}`, () => { const gg = new THREE.ExtrudeGeometry(fl, { depth: ft, bevelEnabled: false, curveSegments: 40 }); gg.translate(0, 0, -ft / 2); return gg; });
  const flPx = cached(`rdFlP${R}`, () => { const sh = new THREE.Shape(); sh.absarc(0, 0, R, 0, PI * 2, false); const gg = new THREE.ExtrudeGeometry(sh, { depth: ft, bevelEnabled: false, curveSegments: 16 }); gg.translate(0, 0, -ft / 2); return gg; });
  [-1, 1].forEach(s => {
    const zf = s * (hw - ft / 2), f = mesh(flG, reelM, true); f.position.z = zf; reel.add(f); const fp = hide(new THREE.Mesh(flPx, HIDDEN)); fp.position.z = zf; reel.add(fp);
    BR.at(unitCyl(56, true), reelM, 0, 0, s * (hw - 0.14), R, 0.28, R, HALF, 0, 0);   // aro periférico
    for (let k = 0; k < 8; k++) { const a = k * PI / 4, rm = (0.95 + R - 0.15) / 2; BR.box(reelM, rm * Math.cos(a), rm * Math.sin(a), s * (hw + 0.07), R - 0.15 - 0.95, 0.07, 0.14, 0, 0, a); }
    BR.cylZ(reelM, 0, 0, s * (hw + 0.12), 0.95, 0.24, 24); BR.cylZ(dark, 0, 0, s * (hw + 0.26), 0.45, 0.06, 18);
    for (let k = 0; k < 12; k++) { const a = k * PI / 6; BR.cylZ(steel, 0.7 * Math.cos(a), 0.7 * Math.sin(a), s * (hw + 0.25), 0.035, 0.04, 6); }
    const ring = mesh(cached(`rdRing${rc}|${rOut}`, () => new THREE.RingGeometry(rc, rOut, 48)), pipeM, true); ring.position.z = s * (hw - ft - 0.003); ring.rotation.y = s > 0 ? PI : 0; reel.add(ring);
  });
  BR.cylZ(steel, 0, 0, 0, 0.3, 2 * shaftHalf, 16); if (coupling != null) BR.cylZ(dark, 0, 0, coupling, 0.36, 0.2, 16);
  // camadas de tubo: perfil ondulado (uma volta por diâmetro de tubo) girado em torno do eixo z
  const inner = hw - ft, nW = Math.max(1, Math.floor(2 * inner / o.pipeD)), z0 = -nW * pr, rb = rOut - pr, prof = [[rc, -inner], [rb, -inner]];
  for (let k = 0; k < nW; k++) { const zc = z0 + pr + k * 2 * pr; for (let j = 0; j <= 6; j++) { const th = PI - j * PI / 6; prof.push([rb + pr * Math.sin(th), zc + pr * Math.cos(th)]); } }
  prof.push([rb, inner], [rc, inner]);
  const wrapG = cached(`rdWrap${rc}|${rOut}|${inner}|${o.pipeD}`, () => lathe(prof.map(([r, z]) => [r, -z]), 64).rotateX(HALF));
  reel.add(mesh(wrapG, pipeM, true), proxyLines([...circlePairs(rOut, -inner + 0.05, 'z', 40), ...circlePairs(rOut, inner - 0.05, 'z', 40)]));
  BR.build(reel); flatten(reel);
  return { reel, rb, pr, z0, nW, pipeM };
}
// bobina avulsa idêntica à do reel driver (para o guindaste entregá-la): origem no centro, eixo = z local (como reelMesh)
export function flexReel(opts = {}) {
  const o = reelOpts(opts), { reel } = buildFlexReel(o, o.w / 2 + 0.9);
  reel.userData.radius = o.d / 2; reel.userData.width = o.w;
  return reel;
}

export function reelDriver(opts = {}) {
  const o = reelOpts(opts);
  const g = new THREE.Group(), B = new Batch();
  const hx = o.rdL / 2, hz = o.rdW / 2, H = o.rdH, R = o.d / 2, hw = o.w / 2, cy = H + o.clear + R;
  const Y = K.mat(o.color, { tri: 'painted', rough: 0.45, metal: 0.3, aS: 0.12, nS: 0.3 });
  const Y2 = K.mat(new THREE.Color(o.color).multiplyScalar(0.82).getHex(), { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.3 });
  const dark = K.mat(0x22272d, { tri: 'painted', rough: 0.65, metal: 0.4, aS: 0.35 }), grate = K.mat(0x50565e, { tri: 'shutter', rough: 0.7, metal: 0.5, aS: 0.5 });
  const steel = K.mat(0x9aa4ae, { rough: 0.35, metal: 0.8 }), hoseM = K.mat(0x101113, { rough: 0.6 }), grey = K.mat(0xc9ccc4, { tri: 'painted', rough: 0.5, metal: 0.2, aS: 0.2 });
  // ---------- base: vigas de perímetro (inferior e superior), montantes, longarinas sob as torres, travessas ----------
  const bh = 0.36;
  [bh / 2, H - bh / 2].forEach(y => {
    [-1, 1].forEach(s => { B.box(Y, 0, y, s * (hz - 0.18), o.rdL, bh, 0.36, 0, 0, 0, true); B.box(Y, s * (hx - 0.18), y, 0, 0.36, bh, o.rdW - 0.72, 0, 0, 0, true); });
    [-1, 1].forEach(s => B.box(Y, 0, y, s * 2.95, o.rdL - 0.72, bh, 0.3, 0, 0, 0, true));
  });
  [-1, 1].forEach(sx => [-1, 1].forEach(sz => [hz - 0.18, 2.95].forEach(zz => B.box(Y, sx * (hx - 0.18), H / 2, sz * zz, 0.3, H - 2 * bh, 0.3))));
  [-1, 1].forEach(sz => [-1.3, 1.3].forEach(x => B.box(Y, x, H / 2, sz * (hz - 0.18), 0.26, H - 2 * bh, 0.26)));
  [-1.4, 1.4].forEach(x => B.box(Y2, x, H - 0.15, 0, 0.3, 0.3, 5.6));
  [-1, 1].forEach(sz => [-1, 1].forEach(sx => B.tube(Y2, V(sx * (hx - 0.3), bh, sz * (hz - 0.18)), V(sx * 1.4, H - bh, sz * (hz - 0.18)), 0.06, 6)));
  // passarelas em grade (lados ±z) e guarda-corpos
  [-1, 1].forEach(s => {
    B.box(grate, 0, H + 0.025, s * (2.8 + hz) / 2, o.rdL - 0.05, 0.05, hz - 2.8);
    guard(B, Y, [[-hx + 0.05, s * (hz - 0.06)], [hx - 0.05, s * (hz - 0.06)]], H, { step: 1.3 });
    guard(B, Y, [[-hx + 0.05, s * 2.86], [hx - 0.05, s * 2.86]], H, { step: 1.3 });
    [-1, 1].forEach(e => guard(B, Y, [[e * (hx - 0.06), s * 2.86], [e * (hx - 0.06), s * (hz - 0.06)]], H, { step: 1.0 }));
  });
  ladder(B, Y, -hx + 0.65, -hz - 0.02, 0.0, H + 1.0, { along: 'x' });
  // ---------- torres em A (pernas em caixão), mancais com tampa aparafusada ----------
  const tz = hw + 0.75, legs = [];
  [-1, 1].forEach(s => {
    const z = s * tz;
    [-1, 1].forEach(e => {
      const a = V(e * (hx - 0.55), H, z), b = V(e * 0.42, cy - 0.62, z), d = b.clone().sub(a), L = d.length();
      const m = mesh(cached(`rdLeg${L.toFixed(3)}`, () => new THREE.BoxGeometry(0.42, L, 0.46)), Y); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(YUP, d.normalize()); g.add(m); legs.push(m);
      B.box(Y2, e * (hx - 0.55), H + 0.04, z, 0.9, 0.08, 0.7);
    });
    const yt = H + (cy - 0.62 - H) * 0.45, xt = (hx - 0.55) - ((hx - 0.55) - 0.42) * 0.45;
    B.box(Y, 0, yt, z, 2 * xt, 0.3, 0.36, 0, 0, 0, true);
    B.tube(Y2, V(-xt, yt, z), V(0, cy - 0.7, z), 0.07, 6); B.tube(Y2, V(xt, yt, z), V(0, cy - 0.7, z), 0.07, 6);
    place(g, rbox(1.3, 0.3, 0.7, 0.04, Y2), 0, cy - 0.62, z);
    place(g, rbox(1.0, 0.5, 0.62, 0.06, dark, { seg: 2 }), 0, cy - 0.3, z);
    B.cylZ(dark, 0, cy, z, 0.5, 0.6, 24); B.box(dark, 0, cy + 0.42, z, 0.8, 0.12, 0.6);
    [-0.4, 0.4].forEach(x => [-0.2, 0.2].forEach(dz => B.cylY(steel, x, cy + 0.5, z + dz, 0.035, 0.1, 6)));
  });
  // plataforma de inspeção do mancal (lado −z) com escada gaiola
  const pz = -(tz + 0.75), py = cy - 0.95;
  B.box(grate, 0, py, pz, 1.6, 0.05, 0.9); B.box(Y, 0, py - 0.08, pz, 1.6, 0.12, 0.9);
  [-0.75, 0.75].forEach(x => B.tube(Y2, V(x, py - 0.1, pz + 0.4), V(x * 1.3, py - 1.2, -tz - 0.15), 0.05, 6));
  guard(B, Y, [[-0.78, -tz - 0.3], [-0.78, pz - 0.42], [0.78, pz - 0.42], [0.78, -tz - 0.3]], py, { step: 0.8 });
  ladder(B, Y, 1.2, pz, H, py + 1.0, { along: 'x' });
  for (let y = H + 2.2; y < py + 0.9; y += 0.7) B.at(cached('rdHoop', () => new THREE.TorusGeometry(0.38, 0.018, 4, 12, PI)), Y, 1.2, y, pz - 0.05, 1, 1, 1, HALF, 0, 0);
  // motorredutor hidráulico no lado +z: redutor planetário, 2 motores, braço de reação, mangueiras até a base
  const dz = tz + 0.62;
  B.cylZ(dark, 0, cy, dz, 0.58, 0.5, 24); B.cylZ(dark, 0, cy, dz + 0.3, 0.42, 0.14, 20);
  [-1, 1].forEach(s => { B.cylX(dark, s * 0.78, cy - 0.15, dz, 0.17, 0.42, 14); B.cylX(steel, s * 1.0, cy - 0.15, dz, 0.09, 0.06, 10); });
  B.box(Y2, 0, cy - 1.0, dz - 0.05, 0.24, 1.2, 0.18);
  [-1, 1].forEach((s, i) => [-0.05, 0.05].forEach(dd => {
    const c = new THREE.CatmullRomCurve3([V(s * 1.05, cy - 0.1, dz + dd), V(s * 1.25, cy - 0.6, dz + dd + 0.1), V(s * 1.6, H + 1.2, dz + 0.25 + dd), V(s * 1.8 + i * 0.4, H + 0.15, hz - 0.35 + dd)]);
    g.add(mesh(new THREE.TubeGeometry(c, 20, 0.03, 5), hoseM, true));
  }));
  // painel de comando na passarela (+x, −z), com porta, visor e botoeiras
  place(g, rbox(0.9, 1.7, 0.45, 0.04, grey), hx - 0.85, H + 0.9, -(hz - 0.6));
  B.box(dark, hx - 0.85, H + 0.04, -(hz - 0.6), 1.0, 0.08, 0.5);
  B.box(K.mat(0x0d1a12, { rough: 0.2, emissive: 0x33ff88, ei: 0, night: 1.5 }), hx - 0.85, H + 1.3, -(hz - 0.6) + 0.228, 0.3, 0.18, 0.01);
  B.box(dark, hx - 0.85 + 0.3, H + 0.9, -(hz - 0.6) + 0.235, 0.03, 0.2, 0.03);
  [-0.15, 0.15].forEach((dx, i) => B.cylZ(i ? K.mat(0xd7261e, { rough: 0.4 }) : K.mat(0x2e9e44, { rough: 0.4 }), hx - 0.85 + dx, H + 1.0, -(hz - 0.6) + 0.235, 0.045, 0.04, 10));
  B.tube(hoseM, V(hx - 0.85, H + 0.1, -(hz - 0.6) + 0.2), V(hx - 0.3, H + 0.1, 0), 0.03);
  // ---------- bobina montada (filha userData.reel, gira em torno de z) ----------
  const { reel, rb, pr, z0, nW, pipeM } = buildFlexReel(o, tz + 0.35, tz + 0.45); reel.position.set(0, cy, 0); g.add(reel);
  // tramo saindo tangente pela parte de baixo, rumo a −x, sobre o rolete-guia
  const zp = z0 + pr + Math.floor(nW / 2 - 1) * 2 * pr, yp = cy - rb, xEnd = -hx - 0.3;
  const payout = mesh(new THREE.CylinderGeometry(pr, pr, -xEnd, 14).rotateZ(HALF).translate(xEnd / 2, yp, zp), pipeM, false); g.add(payout);
  const ry = yp - pr - 0.12;
  B.cylZ(dark, -hx + 0.25, ry, zp, 0.12, 0.8, 14); [-1, 1].forEach(s => { B.box(Y, -hx + 0.25, (ry + H) / 2, zp + s * 0.45, 0.12, ry - H + 0.15, 0.1); B.cylY(dark, -hx + 0.25, ry + 0.3, zp + s * (pr + 0.09), 0.08, 0.36, 10); });
  B.box(Y, -hx + 0.25, H + 0.02, zp, 0.36, 0.06, 1.1);
  payout.userData.keep = true;
  B.build(g); flatten(g);
  g.userData.reel = reel;
  g.userData.reelCenter = V(0, cy, 0);
  g.userData.payout = V(0, yp, zp);
  g.userData.payoutExit = V(xEnd, yp, zp);
  g.userData.spin = (a) => { reel.rotation.z = a; };
  g.userData.setLoaded = (on) => { reel.visible = !!on; payout.visible = !!on; };
  return g;
}

// =====================================================================================================
// Movimentação (4.1–4.4): guincho de convés, lingada viva, módulo conteinerizado de 20 pés, reach stacker,
// empilhadeira contrabalançada e palete de sobressalentes. Origens no chão; +x = frente / comprimento.
// =====================================================================================================
const HM = () => ({
  yel: K.mat(0xe2a400, { tri: 'painted', rough: 0.48, metal: 0.3, aS: 0.14, nS: 0.28, rS: 0.35 }),
  dark: K.mat(0x2a2f35, { tri: 'painted', rough: 0.62, metal: 0.42, aS: 0.32, nS: 0.4 }),
  black: K.mat(0x16181b, { rough: 0.7, metal: 0.25 }),
  steel: K.mat(0x9aa4ae, { rough: 0.35, metal: 0.85 }),
  chrome: K.mat(0xd8dde2, { rough: 0.14, metal: 0.95 }),
  rope: K.mat(0x77736a, { rough: 0.5, metal: 0.65 }),
  tyre: K.mat(0x141518, { rough: 0.92 }),
  rim: K.mat(0xc9c4b5, { rough: 0.45, metal: 0.5 }),
  glass: K.mat(0x1a2a36, { rough: 0.05, metal: 0.85, emissive: 0xffd9a0, ei: 0, night: 0.5 }),
  lamp: K.mat(0xe6ecef, { rough: 0.1, metal: 0.6, emissive: 0xfff1d0, ei: 0.2, night: 3 }),
  tail: K.mat(0xb3121b, { emissive: 0xff2010, ei: 0.2, night: 2.5, rough: 0.3 }),
  amber: K.mat(0xd98a0b, { emissive: 0xffa000, ei: 0.3, night: 2, rough: 0.3 }),
  rubber: K.mat(0x121314, { rough: 0.9 }),
});

// guincho de convés (1,7 × 1,25 × 1,3 m): tambor no eixo x entre duas laterais, protetor curvo por cima (onde o anel mestre
// descansa), motor hidráulico e redutor em +x, freio de cinta em −x, base de vigas I com 4 olhais de içamento nos cantos
export const WINCH_PADEYES = [[0.8, 0.22, 0.56], [0.8, 0.22, -0.56], [-0.8, 0.22, 0.56], [-0.8, 0.22, -0.56]];
export function deckWinch() {
  const g = new THREE.Group(), B = new Batch(), C = HM(), DY = 0.72;   // DY: eixo do tambor
  const paint = K.mat(0x1f6fa8, { tri: 'painted', rough: 0.45, metal: 0.3, aS: 0.1, nS: 0.14, rS: 0.3 });   // azul de máquina de convés
  const guardM = K.mat(0x1f6fa8, { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.16, nS: 0.2, side: THREE.DoubleSide });
  [-0.55, 0.55].forEach(z => { B.box(C.dark, 0, 0.015, z, 1.7, 0.03, 0.2); B.box(C.dark, 0, 0.095, z, 1.7, 0.13, 0.024); B.box(C.dark, 0, 0.175, z, 1.7, 0.03, 0.2); });
  [-0.8, -0.27, 0.27, 0.8].forEach(x => B.box(C.dark, x, 0.095, 0, 0.1, 0.13, 1.06));
  [-0.7, -0.35, 0.35, 0.7].forEach(x => [-0.55, 0.55].forEach(z => [-0.06, 0.06].forEach(dz => B.cylY(C.steel, x, 0.2, z + dz, 0.02, 0.03, 8))));
  const side = [[-0.48, 0.19], [0.48, 0.19], [0.44, 0.95], [0.26, 1.25], [-0.26, 1.25], [-0.44, 0.95]];
  [-0.47, 0.47].forEach(x => { const m = extrudeXY(side, 0.05, paint, { bevel: 0.012 }); m.rotation.y = HALF; m.position.x = x; g.add(m); });
  B.box(paint, 0, 0.21, 0, 0.9, 0.04, 0.86);
  // tambor com cabo enrolado (camada + espiras), flanges, eixo e mancais
  B.cylX(paint, 0, DY, 0, 0.25, 0.86, 24);
  B.cylX(C.rope, 0, DY, 0, 0.35, 0.78, 28);
  const turn = cached('wTurn2', () => new THREE.TorusGeometry(0.353, 0.016, 5, 28));
  for (let i = 0; i < 13; i++) B.at(turn, C.rope, -0.37 + i * 0.0617, DY, 0, 1, 1, 1, 0, HALF, 0);
  [-0.42, 0.42].forEach(x => { B.cylX(paint, x, DY, 0, 0.46, 0.035, 28); B.cylX(C.steel, x * 1.16, DY, 0, 0.07, 0.12, 12); });
  B.tube(C.rope, V(0.12, DY - 0.3, 0.2), V(0.18, 0.22, 0.6), 0.016);   // ponta do cabo saindo por baixo, presa na base
  // protetor curvo sobre o tambor (topo em 1,25)
  B.at(cached('wGuard', () => new THREE.CylinderGeometry(0.53, 0.53, 0.89, 22, 1, true, -PI * 0.3, PI * 0.6).rotateX(-HALF).rotateY(HALF)), guardM, 0, DY, 0);
  [-0.3, 0, 0.3].forEach(x => B.at(cached('wGuardRib', () => new THREE.TorusGeometry(0.54, 0.012, 4, 16, PI * 0.6).rotateZ(PI * 0.2).rotateY(HALF)), C.dark, x, DY, 0));
  // redutor, motor hidráulico e mangueiras (+x)
  place(g, rbox(0.24, 0.5, 0.5, 0.04, paint), 0.64, DY, 0);
  B.cylX(C.steel, 0.86, DY, 0.0, 0.12, 0.22, 16); B.cylX(C.dark, 0.98, DY, 0, 0.08, 0.04, 12);
  [-0.07, 0.07].forEach(z => B.tube(C.black, V(0.92, DY + 0.08, z), V(0.95, 0.24, z * 3), 0.022, 6));
  // freio de cinta e cilindro do freio (−x)
  B.at(cached('wBand2', () => new THREE.TorusGeometry(0.47, 0.025, 5, 24, PI * 1.4)), C.black, -0.42, DY, 0, 1, 1, 1, 0, HALF, -0.2);
  B.tube(C.steel, V(-0.62, 0.25, 0.32), V(-0.62, 0.62, 0.42), 0.035); B.box(C.dark, -0.64, 0.22, 0.32, 0.14, 0.06, 0.14);
  // olhais e plaqueta
  WINCH_PADEYES.forEach(([x, y, z]) => { B.box(paint, x, y + 0.02, z, 0.16, 0.12, 0.025); B.cylZ(C.steel, x, y + 0.04, z, 0.025, 0.05, 8); });
  const plate = K.decal('SWL 10 t', 0.3, 0.1, { color: '#f2f2f2', size: 0.6, weight: 700, bg: '#14476e' }); plate.position.set(0.497, 0.5, 0); plate.rotation.y = HALF; plate.userData.noEdges = true; g.add(plate);
  g.add(proxyBox(1.7, 1.25, 1.3, 0, 0.625, 0));
  B.build(g); flatten(g);
  return g;
}

// lingada de 4 pernas viva: anel mestre + pernas de cabo de aço com manilhas nos olhais. set(ring, k): ring no referencial da
// carga; k = 1 esticada (anel em pé no gancho, pernas retas) … 0 frouxa (anel deitado sobre o protetor, pernas caídas pelos
// cantos do guincho até os olhais)
export function slingSet(padeyes, topY) {
  const g = new THREE.Group(), C = HM(), N = 6;
  const ring = mesh(cached('slRing', () => new THREE.TorusGeometry(0.17, 0.04, 8, 20)), C.steel, true); ring.userData.keep = true; g.add(ring);
  const legs = padeyes.map(() => Array.from({ length: N }, () => { const r = liveRod(C.rope, 0.022); g.add(r); return r; }));
  const shackle = cached('slShk', () => new THREE.TorusGeometry(0.06, 0.016, 6, 12, PI * 1.3));
  padeyes.forEach(([x, y, z]) => { const s = mesh(shackle, C.steel, true); s.position.set(x, y + 0.1, z); s.rotation.set(0, Math.atan2(z, -x), 0); g.add(s); });
  const a = V(), b = V(), e = V(), p = V(), q = V(), s1 = V(), s2 = V();
  function set(r, k) {
    k = Math.min(1, Math.max(0, k));
    ring.position.set(...r); ring.rotation.set(HALF * (1 - k), Math.atan2(r[2], r[0]), 0);
    padeyes.forEach(([x, y, z], i) => {
      const h = Math.hypot(x, z);
      a.set(r[0] + (1 - k) * 0.15 * x / h, r[1] - 0.14 * k, r[2] + (1 - k) * 0.15 * z / h); b.set(x, y + 0.14, z);
      e.set(x * 0.6, topY - 0.2, z * 0.75);   // canto por onde a perna frouxa escorrega
      const la = a.distanceTo(e), lb = e.distanceTo(b), lt = la + lb;
      const pt = (u, o) => {
        o.lerpVectors(a, b, u);                                                     // perna esticada
        const d = u * lt; if (d < la) s1.lerpVectors(a, e, d / la); else s1.lerpVectors(e, b, (d - la) / lb);   // perna frouxa
        return o.lerp(s1, 1 - k);
      };
      for (let j = 0; j < N; j++) spanTo(legs[i][j], pt(j / N, p), pt((j + 1) / N, q));
    });
  }
  return { group: g, set };
}

// módulo conteinerizado de 20 pés (6,06 × 2,59 × 2,44 m): x = comprimento, portas em −x, porta de pessoal e venezianas na
// lateral, cantos ISO (onde o spreader trava), marca OCEANPACT
export const BOX20 = [6.06, 2.59, 2.44];
export const ISO20 = [2.259, 5.853];   // centros das aberturas dos cantos ISO (largura × comprimento): onde os twistlocks entram
export function containerModule() {
  const g = new THREE.Group(), B = new Batch(), C = HM(), [L, H, W] = BOX20;
  const body = K.mat(0x01435d, { tri: 'container', rough: 0.55, metal: 0.35, aS: 0.4, nS: 1.1 });
  const box = K.box(L - 0.2, H - 0.2, W - 0.06, body); box.position.y = H / 2; g.add(box);
  // quadro: colunas, longarinas e cantos ISO (com furos ovais escuros)
  [-1, 1].forEach(a => [-1, 1].forEach(b => B.box(C.dark, a * (L / 2 - 0.09), H / 2, b * (W / 2 - 0.09), 0.18, H - 0.3, 0.18)));
  [0.085, H - 0.085].forEach(y => { [-1, 1].forEach(b => B.box(C.dark, 0, y, b * (W / 2 - 0.08), L - 0.3, 0.17, 0.16)); [-1, 1].forEach(a => B.box(C.dark, a * (L / 2 - 0.08), y, 0, 0.16, 0.17, W - 0.3)); });
  [-1, 1].forEach(a => [-1, 1].forEach(b => [0.09, H - 0.09].forEach(y => { B.box(C.dark, a * (L / 2 - 0.09), y, b * (W / 2 - 0.09), 0.18, 0.18, 0.18); B.box(C.black, a * ISO20[1] / 2, y + (y > 1 ? 0.091 : -0.091), b * ISO20[0] / 2, 0.1, 0.005, 0.05); })));
  // portas (−x): duas folhas, 4 barras de travamento com manoplas, dobradiças
  B.box(body, -L / 2 + 0.02, H / 2, 0, 0.04, H - 0.32, W - 0.32);
  B.box(C.dark, -L / 2, H / 2, 0, 0.02, H - 0.34, 0.03);
  [-0.85, -0.3, 0.3, 0.85].forEach(z => { B.cylY(C.steel, -L / 2 - 0.04, H / 2, z, 0.022, H - 0.4, 8); B.box(C.steel, -L / 2 - 0.08, 1.05, z + 0.08, 0.04, 0.04, 0.2); B.box(C.steel, -L / 2 - 0.05, 1.05, z + 0.17, 0.06, 0.12, 0.03); });
  [-1, 1].forEach(b => [0.45, 1.3, 2.15].forEach(y => B.box(C.steel, -L / 2 - 0.02, y, b * 1.12, 0.05, 0.14, 0.06)));
  // lateral +z: porta de pessoal, venezianas, placa de dados, bolsões de empilhadeira
  B.box(C.steel, 1.4, 1.1, W / 2 - 0.02, 0.9, 2.0, 0.03); B.box(C.dark, 1.4, 1.1, W / 2, 0.86, 1.96, 0.012); B.box(C.steel, 1.05, 1.05, W / 2 + 0.03, 0.04, 0.16, 0.04);
  for (let k = 0; k < 7; k++) B.box(C.dark, -0.6, 1.6 + k * 0.08, W / 2 + 0.01, 0.9, 0.02, 0.04, -0.6, 0, 0);
  B.box(C.steel, -0.6, 1.85, W / 2 - 0.01, 0.96, 0.66, 0.02);
  [-1.0, 1.0].forEach(x => [-1, 1].forEach(b => B.box(C.black, x, 0.1, b * (W / 2 - 0.01), 0.36, 0.11, 0.02)));
  const tag = K.decal('OCEANPACT', 2.4, 0.42, { color: '#f4f6f6', size: 0.8, weight: 800 }); tag.position.set(-1.9, 1.9, W / 2 + 0.02); tag.userData.noEdges = true; g.add(tag);
  const tag2 = K.decal('OCEANPACT', 2.4, 0.42, { color: '#f4f6f6', size: 0.8, weight: 800 }); tag2.position.set(1.9, 1.9, -W / 2 - 0.02); tag2.rotation.y = PI; tag2.userData.noEdges = true; g.add(tag2);
  const data = K.decal('MÓDULO ROV · MGW 24 t', 0.9, 0.12, { color: '#f4f6f6', size: 0.42, weight: 600 }); data.position.set(-2.6, 0.55, W / 2 + 0.02); data.userData.noEdges = true; g.add(data);
  g.add(proxyBox(L, H, W, 0, H / 2, 0));
  B.build(g); flatten(g);
  return g;
}

// reach stacker (≈ 11 m, 4,2 m de largura): eixo dianteiro de tração com rodado duplo em x = 0, eixo traseiro direcional em
// x = −6; contrapeso traseiro, capô do motor, cabine central sob a lança, torres do pivô em (−5,6; 4,0). Lança telescópica em
// duas seções com dois cilindros de elevação; rotator pendente sob a cabeça e spreader de 20 pés (eixo longo em z local).
// D = STACKER do diretor (pivot, hang, wheelR, cyl, cab). set({ angle, len, spreader: [x, y] (base do spreader no referencial
// da máquina), twist, t, dusk })
export function reachStacker(D, { operator = null } = {}) {
  const g = new THREE.Group(), B = new Batch(), ML = lib(), C = { ...HM(), tyre: ML.rubber() };
  const body = ML.paint(0xd9a300, 0.35);   // tinta industrial do kit (spec v2 §5.1): ruído de rugosidade e borda gasta nos chanfros
  const glassT = ML.glass();          // vidro da cabine (o operador aparece)
  const R = D.wheelR, [PX, PY] = D.pivot, CY = D.cyl;
  // rodas: dianteiras duplas (tração), traseiras simples (direção)
  const tG = tyreG(R, 0.6, 20), rG = rimG(0.5, 0.56, 16);
  [[0, 1.28], [0, 1.92], [0, -1.28], [0, -1.92], [-6, 1.55], [-6, -1.55]].forEach(([x, z]) => { B.at(tG, C.tyre, x, R, z); B.at(rG, C.rim, x, R, z + (z > 0 ? 0.01 : -0.01), 1, 1, 1, 0, z > 0 ? 0 : PI, 0); });
  B.cylZ(C.dark, 0, R, 0, 0.2, 2.9, 14); place(g, rbox(0.7, 0.6, 0.8, 0.08, C.dark), 0, R, 0);
  B.box(C.dark, -6, R + 0.1, 0, 0.3, 0.28, 2.6); [-1.55, 1.55].forEach(z => B.cylY(C.dark, -6, R + 0.3, z * 0.82, 0.12, 0.4, 10));
  // chassi, para-lamas, degraus
  place(g, rbox(8.1, 0.9, 1.4, 0.08, body), -3.3, 1.25, 0);
  [-1, 1].forEach(s => {
    B.box(C.dark, -3.0, 1.0, s * 0.8, 6.4, 0.32, 0.12);
    const fend = [...arcPts(0, R, R + 0.2, PI * 0.95, PI * 0.05, 14), ...arcPts(0, R, R + 0.32, PI * 0.05, PI * 0.95, 14)];
    g.add(extrudeXY(fend, 1.45, C.dark, { z: s * 1.6, bevel: 0.02, edges: false }));
    const rf = [...arcPts(-6, R, R + 0.18, PI * 0.95, PI * 0.05, 12), ...arcPts(-6, R, R + 0.3, PI * 0.05, PI * 0.95, 12)];
    g.add(extrudeXY(rf, 0.8, C.dark, { z: s * 1.55, bevel: 0.02, edges: false }));
    [0.55, 0.95, 1.35].forEach((y, k) => B.box(C.steel, -1.6 - k * 0.05, y, s * 0.98, 0.42, 0.04, 0.26));
  });
  place(g, rbox(0.4, 0.5, 2.6, 0.06, C.dark), 1.05, 1.05, 0);   // para-choque dianteiro
  [-1, 1].forEach(s => { B.box(C.dark, CY.mount[0], CY.mount[1] - 0.05, s * CY.z, 0.5, 0.2, 0.42); [-1, 1].forEach(k => B.box(C.dark, CY.mount[0], CY.mount[1] + 0.08, s * (CY.z + k * 0.13), 0.3, 0.3, 0.04)); B.cylZ(C.steel, CY.mount[0], CY.mount[1] + 0.1, s * CY.z, 0.05, 0.34, 8); });
  // capô do motor com grelhas, escapamento, tanque hidráulico
  place(g, rbox(3.3, 1.0, 2.3, 0.12, body), -5.05, 2.15, 0);
  [-1, 1].forEach(s => { for (let k = 0; k < 9; k++) B.box(C.black, -6.2 + k * 0.28, 2.15, s * 1.155, 0.16, 0.6, 0.02); });
  B.tube(C.dark, V(-3.9, 2.6, -0.95), V(-3.9, 3.7, -0.95), 0.08, 10); B.cylY(C.black, -3.9, 3.72, -0.95, 0.09, 0.06, 10);
  place(g, rbox(1.1, 0.8, 0.5, 0.05, body), -3.0, 2.05, 1.0);
  // contrapeso
  place(g, rbox(1.6, 2.05, 3.3, 0.16, body), -7.5, 1.58, 0);
  B.box(C.dark, -7.5, 0.62, 0, 1.64, 0.14, 3.34);   // faixa inferior do contrapeso
  const hz = hazardPlate(3.0, 0.3); hz.position.set(-8.31, 0.85, 0); hz.rotation.y = -HALF; g.add(hz);
  [-1.3, 1.3].forEach(z => { B.box(C.tail, -8.31, 1.6, z, 0.03, 0.18, 0.32); B.box(C.amber, -8.31, 1.85, z, 0.03, 0.12, 0.32); });
  // torres do pivô
  const tower = [[-6.4, 1.6], [-4.6, 1.6], [-5.2, 4.25], [-6.0, 4.25]];
  [-0.6, 0.6].forEach(z => g.add(extrudeXY(tower, 0.12, body, { z, bevel: 0.02 })));
  B.cylZ(C.steel, PX, PY, 0, 0.16, 1.5, 14);
  // cabine (vidros em todo o perímetro, teto, porta, assento) sob a lança
  const [cx0, cx1] = D.cab.x, cy0 = 1.75, cy1 = D.cab.roof - 0.12, cz = 0.75;
  [[cx0, -cz], [cx0, cz], [cx1, -cz], [cx1, cz]].forEach(([x, z]) => B.box(C.dark, x, (cy0 + cy1) / 2, z, 0.07, cy1 - cy0, 0.07));
  place(g, rbox(cx1 - cx0 + 0.16, 0.12, 2 * cz + 0.16, 0.04, C.dark), (cx0 + cx1) / 2, cy1 + 0.04, 0);
  B.box(C.dark, (cx0 + cx1) / 2, cy0 + 0.05, 0, cx1 - cx0 + 0.1, 0.1, 2 * cz + 0.1);
  B.box(glassT, cx1 + 0.01, (cy0 + cy1) / 2 + 0.15, 0, 0.02, cy1 - cy0 - 0.45, 2 * cz - 0.08);
  B.box(glassT, cx0 - 0.01, (cy0 + cy1) / 2 + 0.2, 0, 0.02, cy1 - cy0 - 0.6, 2 * cz - 0.08);
  [-1, 1].forEach(s => B.box(glassT, (cx0 + cx1) / 2, (cy0 + cy1) / 2 + 0.1, s * (cz + 0.01), cx1 - cx0 - 0.08, cy1 - cy0 - 0.35, 0.02));
  B.box(C.dark, (cx0 + cx1) / 2, cy0 + 0.35, -cz + 0.02, cx1 - cx0 - 0.1, 0.5, 0.03); B.box(C.dark, (cx0 + cx1) / 2, cy0 + 0.35, cz - 0.02, cx1 - cx0 - 0.1, 0.5, 0.03);   // painéis baixos
  B.box(C.steel, -1.85, 2.6, cz + 0.04, 0.03, 0.18, 0.04);   // maçaneta
  B.box(C.black, cx1 + 0.03, cy1 - 0.25, 0, 0.02, 0.04, 1.2);   // limpador
  [-1, 1].forEach(s => { B.tube(C.black, V(cx1 - 0.1, cy1 - 0.2, s * cz), V(cx1 + 0.3, cy1 - 0.1, s * (cz + 0.35)), 0.02); place(g, rbox(0.06, 0.32, 0.2, 0.02, C.black, { edges: false }), cx1 + 0.32, cy1 - 0.3, s * (cz + 0.38)); });
  B.box(C.lamp, cx1 + 0.02, cy1 + 0.12, 0.5, 0.06, 0.1, 0.2); B.box(C.lamp, cx1 + 0.02, cy1 + 0.12, -0.5, 0.06, 0.1, 0.2);
  [-1, 1].forEach(s => B.box(C.lamp, 1.2, 1.35, s * 1.0, 0.04, 0.14, 0.3));
  B.box(C.dark, -2.05, 2.08, 0, 0.5, 0.36, 0.5); B.box(C.dark, -2.32, 2.55, 0, 0.1, 0.62, 0.5);   // assento (topo 2,26)
  B.box(C.dark, -1.05, 2.05, 0, 0.3, 0.5, 1.2);   // painel
  B.tube(C.black, V(-1.15, 2.2, 0), V(-1.55, 2.6, 0), 0.03); B.at(cached('stWheel', () => new THREE.TorusGeometry(0.17, 0.02, 6, 18)), C.black, -1.58, 2.63, 0, 1, 1, 1, 0, HALF, -0.75);
  if (operator) {   // cab(): centro do volume da cabine no mundo (teste de operador no posto)
    operator.position.set(-1.98, 1.84, 0); operator.rotation.y = HALF; g.add(operator);
    operator.userData.cab = () => { g.updateMatrixWorld(true); return g.localToWorld(new THREE.Vector3((cx0 + cx1) / 2, (cy0 + cy1) / 2, 0)).toArray(); };
  }
  const beac = beacon(0xffa000); beac.position.set(-1.8, cy1 + 0.1, 0.55); g.add(beac);
  // mangueiras do chassi até a lança
  [-0.2, 0.2].forEach(z => B.tube(C.black, V(-4.2, 2.65, z), V(-5.4, 3.9, z), 0.03, 6));
  g.add(proxyBox(9.6, 2.2, 4.2, -3.7, 1.5, 0));
  B.build(g); flatten(g);

  // ---------- partes vivas: lança, cilindros, rotator e spreader ----------
  const boom = new THREE.Group(); boom.position.set(PX, PY, 0); g.add(boom);
  const BB = new Batch();
  place(boom, rbox(8.8, 0.92, 0.74, 0.05, body), 4.2, 0, 0);
  BB.cylZ(C.steel, 0, 0, 0, 0.3, 0.86, 16);
  // travessa dos cilindros sob a lança, com orelhas
  BB.cylZ(C.steel, CY.at[0], CY.at[1], 0, 0.09, 2 * CY.z + 0.3, 12);
  [-1, 1].forEach(s => { BB.box(body, CY.at[0], CY.at[1] + 0.3, s * 0.33, 0.6, 0.62, 0.06); [-1, 1].forEach(k => BB.box(body, CY.at[0], CY.at[1] + 0.05, s * (CY.z + k * 0.11), 0.36, 0.3, 0.04)); });
  [-0.12, 0.12].forEach(z => BB.tube(C.black, V(0.4, 0.5, z), V(8.4, 0.5, z), 0.028, 6));
  BB.box(C.dark, 8.62, 0, 0, 0.06, 0.96, 0.78);
  BB.build(boom);
  const inner = new THREE.Group(); boom.add(inner);
  const BI = new Batch();
  place(inner, rbox(7.4, 0.74, 0.58, 0.04, body), -3.7, 0, 0);
  BI.box(C.dark, -0.1, -0.1, 0, 0.5, 0.9, 0.76); BI.cylZ(C.steel, 0, -0.4, 0, 0.12, 0.9, 12);
  BI.build(inner);
  const cyls = [-1, 1].map(() => { const h = hydCyl(C.dark, C.chrome, CY.r, CY.r * 0.68, CY.body, CY.rod); g.add(h.grp); return h; });
  const rot = new THREE.Group(); g.add(rot);
  const BR = new Batch(), hang = D.hang;
  BR.box(C.dark, 0, -0.45, 0, 0.36, 0.7, 0.36); BR.cylY(C.steel, 0, -0.9, 0, 0.5, 0.16, 20); BR.box(C.dark, 0, -1.02, 0, 1.0, 0.1, 1.2);
  BR.build(rot);
  const spr = new THREE.Group(); rot.add(spr); spr.position.y = -hang;
  const BS = new Batch(), sy = ML.paint(0xe8b100, 0.35), LX = ISO20[0] / 2, LZ = ISO20[1] / 2;   // twistlocks nas aberturas ISO do contêiner de 20 pés
  BS.box(C.dark, 0, 0.28, 0, 0.56, 0.42, 5.9); [-1, 1].forEach(s => { BS.box(sy, 0, 0.22, s * 2.95, 2.36, 0.3, 0.3); BS.box(C.black, 0, 0.08, s * 2.95, 2.4, 0.06, 0.24); });
  [-1, 1].forEach(a => [-1, 1].forEach(b => { BS.box(C.dark, a * LX, 0.06, b * LZ, 0.22, 0.12, 0.22); BS.cylY(C.steel, a * LX, -0.03, b * LZ, 0.05, 0.08, 8); }));
  [-1, 1].forEach(s => BS.tube(C.black, V(0, 0.5, s * 0.3), V(0, 0.5, s * 2.6), 0.03, 6));
  BS.build(spr);
  const lockLamp = [-1, 1].map(s => { const m = mesh(cached('lkLamp', () => new THREE.SphereGeometry(0.05, 8, 6)), K.mat(0x30ff6a, { emissive: 0x30ff6a, ei: 3, rough: 0.3 }), true); m.position.set(0.3, 0.45, s * 2.95); spr.add(m); return m; });
  const lampOn = K.mat(0x30ff6a, { emissive: 0x30ff6a, ei: 3, rough: 0.3 }), lampOff = K.mat(0xff5a2a, { emissive: 0xff5a2a, ei: 3, rough: 0.3 });
  const a = V(), b = V(), mnt = [-1, 1].map(s => V(CY.mount[0], CY.mount[1], s * CY.z)), cur = { len: 0, angle: 0 };
  const LOCKS = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, k]) => V(i * LX, 0, k * LZ));
  // sonda (tools/test_handling.cjs): comprimento da lança (pivô → cabeça) e os 4 twistlocks no mundo
  const probe = () => { spr.updateMatrixWorld(true); return { len: cur.len, angle: cur.angle, locks: LOCKS.map(p => p.clone().applyMatrix4(spr.matrixWorld).toArray()) }; };
  function set({ angle, len, spreader, twist = 1, t = 0, dusk = 0 }) {
    cur.len = len; cur.angle = angle;
    boom.rotation.z = angle; inner.position.x = len;
    boom.updateMatrixWorld(true); g.updateMatrixWorld(true);
    cyls.forEach((c, i) => { b.set(CY.at[0], CY.at[1], mnt[i].z).applyMatrix4(boom.matrix); c.set(a.copy(mnt[i]), b); });
    rot.position.set(PX + len * Math.cos(angle), PY + len * Math.sin(angle), 0);
    spr.position.set(spreader[0] - rot.position.x, spreader[1] - rot.position.y, 0);
    lockLamp.forEach(m => { m.material = twist > 0.5 ? lampOn : lampOff; });
    beac.userData.blink?.(t, 0.41, dusk);
  }
  set({ angle: 0.09, len: 9.0, spreader: [3.4, 3.2] });
  return { group: g, set, probe };
}

// empilhadeira contrabalançada (3 t): origem no chão, no meio do entre-eixos (1,5 m); torre em x = 1,0; garfos de 1,2 m;
// contrapeso com OCEANPACT LOG; giroflex e "blue spot" no chão à frente. set({ lift, t, dusk })
// Torre duplex (spec v2 Task 14): o estágio externo é fixo; o interno sobe lift/2 empurrado pelo cilindro central e as
// correntes (2:1) levam o carro porta-garfos a lift, de 0 a 1,85 m. probe() devolve as alturas no mundo para o teste.
export const FORK_LIFT_MAX = 1.85;
export function forkliftTruck({ operator = null } = {}) {
  const g = new THREE.Group(), B = new Batch(), ML = lib(), C = { ...HM(), tyre: ML.rubber() }, CLOSED6 = unitCyl(6, false);   // tubos com tampa (malha fechada)
  const body = ML.paint(0xe8a300, 0.35);   // tinta industrial do kit (spec v2 §5.1), com borda gasta e textura leve
  const fG = tyreG(0.36, 0.26, 16), rG = tyreG(0.29, 0.2, 14), fR = rimG(0.22, 0.24, 12), rR = rimG(0.17, 0.18, 12);
  [-1, 1].forEach(s => { B.at(fG, C.tyre, 0.75, 0.36, s * 0.5); B.at(fR, C.rim, 0.75, 0.36, s * 0.51, 1, 1, 1, 0, s > 0 ? 0 : PI, 0); B.at(rG, C.tyre, -0.75, 0.29, s * 0.46); B.at(rR, C.rim, -0.75, 0.29, s * 0.47, 1, 1, 1, 0, s > 0 ? 0 : PI, 0); });
  // chassi, para-lamas, degrau, capô, contrapeso
  place(g, rbox(2.0, 0.5, 1.06, 0.06, C.dark), -0.1, 0.5, 0);
  [-1, 1].forEach(s => { g.add(extrudeXY([...arcPts(0.75, 0.36, 0.44, PI, 0, 10), [1.19, 0.86], [0.31, 0.86]], 0.3, body, { z: s * 0.5, bevel: 0.015, edges: false })); B.box(C.black, 0.25, 0.42, s * 0.56, 0.4, 0.05, 0.16); });
  place(g, rbox(0.85, 0.36, 1.06, 0.08, body), -0.56, 0.93, 0);   // capô do motor (o assento vai em cima)
  B.box(C.black, 0.17, 0.79, 0, 0.66, 0.04, 0.9);   // piso do operador
  place(g, rbox(0.62, 0.95, 1.12, 0.18, body), -1.12, 0.78, 0);
  place(g, rbox(0.25, 0.5, 1.0, 0.1, body), -1.4, 0.56, 0);
  const logo = K.decal('OCEANPACT LOG', 0.9, 0.13, { color: '#14313f', size: 0.7, weight: 800 }); logo.position.set(-1.435, 0.95, 0); logo.rotation.y = -HALF; logo.userData.noEdges = true; g.add(logo);
  [-1, 1].forEach(s => { const l2 = K.decal('OCEANPACT LOG', 0.55, 0.08, { color: '#14313f', size: 0.7, weight: 800 }); l2.position.set(-1.05, 0.95, s * 0.565); l2.rotation.y = s > 0 ? 0 : PI; l2.userData.noEdges = true; g.add(l2); });
  [-1, 1].forEach(s => { B.box(C.tail, -1.44, 1.15, s * 0.42, 0.03, 0.08, 0.12); B.box(C.amber, -1.44, 1.05, s * 0.42, 0.03, 0.06, 0.12); });
  // assento, volante, painel, alavancas
  B.box(C.black, -0.5, 1.17, 0, 0.45, 0.12, 0.48); B.box(C.black, -0.71, 1.45, 0, 0.1, 0.5, 0.46);   // assento (topo 1,23)
  B.box(C.dark, 0.42, 1.0, 0, 0.16, 0.42, 0.8);   // painel
  B.tube(C.black, V(0.38, 1.15, 0), V(0.0, 1.52, 0), 0.03, 6, false, CLOSED6); B.at(cached('flWheel', () => new THREE.TorusGeometry(0.15, 0.018, 6, 18)), C.black, -0.04, 1.55, 0, 1, 1, 1, 0, HALF, 0.75);
  [-0.12, -0.04, 0.04].forEach(z => B.tube(C.black, V(0.44, 1.2, 0.25 + z), V(0.36, 1.45, 0.25 + z), 0.012, 6, false, CLOSED6));
  if (operator) {   // cab(): centro do posto sob o protetor do operador, no mundo
    operator.position.set(-0.46, 0.78, 0); operator.rotation.y = HALF; g.add(operator);
    operator.userData.cab = () => { g.updateMatrixWorld(true); return g.localToWorld(new THREE.Vector3(-0.3, 1.55, 0)).toArray(); };
  }
  // protetor do operador (4 colunas, teto em grelha), faróis
  [[0.52, 0.48, 0.9], [0.52, -0.48, 0.9], [-0.98, 0.45, 1.25], [-0.98, -0.45, 1.25]].forEach(([x, z, y0]) => B.box(C.black, x, (y0 + 2.3) / 2, z, 0.07, 2.3 - y0, 0.07));
  B.box(C.black, -0.23, 2.3, 0.47, 1.6, 0.06, 0.06); B.box(C.black, -0.23, 2.3, -0.47, 1.6, 0.06, 0.06);
  for (let k = 0; k < 7; k++) B.box(C.black, 0.5 - k * 0.24, 2.31, 0, 0.05, 0.04, 0.96);
  [-1, 1].forEach(s => B.box(C.lamp, 0.56, 2.18, s * 0.44, 0.05, 0.1, 0.1));
  const beac = beacon(0xffa000); beac.position.set(-0.85, 2.36, 0.3); beac.scale.setScalar(0.7); g.add(beac);
  // estágio externo da torre (fixo): perfis em C, travessas de topo e base, camisa do cilindro de elevação e âncora das correntes
  [-0.36, 0.36].forEach(z => B.box(C.dark, 1.0, 1.15, z, 0.1, 2.1, 0.07));
  B.box(C.dark, 1.0, 2.17, 0, 0.1, 0.1, 0.78); B.box(C.dark, 1.0, 0.18, 0, 0.12, 0.12, 0.78);
  B.cylY(C.dark, 0.95, 0.62, 0, 0.055, 1.0, 12);   // camisa 0,12–1,12 m
  [-0.12, 0.12].forEach(z => B.box(C.black, 0.995, 0.47, z, 0.05, 0.06, 0.06));   // âncoras fixas das correntes
  B.tube(C.dark, V(0.62, 0.62, 0.2), V(0.95, 0.45, 0.3), 0.04, 6, false, CLOSED6);   // pivô de inclinação
  g.add(proxyBox(2.9, 2.33, 1.12, -0.25, 1.165, 0));
  B.build(g); flatten(g);
  // estágio interno (sobe lift/2): trilhos dentro dos perfis externos, travessa de topo com as polias e a haste cromada
  const inner = new THREE.Group(); g.add(inner);
  const BI = new Batch(), INNER_TOP = 2.23;
  [-0.295, 0.295].forEach(z => BI.box(C.dark, 1.0, 1.17, z, 0.08, 2.08, 0.05));
  BI.box(C.dark, 1.0, 2.18, 0, 0.09, 0.1, 0.64); BI.box(C.dark, 1.0, 0.2, 0, 0.08, 0.06, 0.64);
  BI.cylY(ML.inox(), 0.95, 1.135, 0, 0.034, 2.03, 10);   // haste 0,12–2,15 m: com lift 1,85 ainda fica 7 cm dentro da camisa
  [-0.12, 0.12].forEach(z => BI.at(cached('flSheave', () => new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14).rotateX(HALF)), C.steel, 1.03, 2.27, z));
  BI.build(inner);
  // correntes de folha (2:1): da âncora fixa sobe até a polia e desce até o carro; comprimento total constante
  const chainG = new THREE.BoxGeometry(0.02, 1, 0.035), chains = [];
  [-0.12, 0.12].forEach(z => [0.995, 1.065].forEach(x => { const c = new THREE.Mesh(chainG, C.black); c.name = 'corrente'; c.position.set(x, 0, z); c.castShadow = true; g.add(c); chains.push(c); }));
  // carro porta-garfos (sobe com lift): placa, encosto em grelha, 2 garfos em L
  const car = new THREE.Group(); g.add(car);
  const BC = new Batch();
  BC.box(C.dark, 1.1, 0.25, 0, 0.06, 0.4, 0.98); for (let k = 0; k < 5; k++) BC.box(C.dark, 1.1, 0.55 + k * 0.16, 0, 0.04, 0.03, 0.96);
  [-0.47, 0.47].forEach(z => BC.box(C.dark, 1.1, 0.85, z, 0.04, 1.1, 0.04));
  [-0.3, 0.3].forEach(z => { BC.box(C.steel, 1.17, 0.3, z, 0.05, 0.6, 0.12); BC.box(C.steel, 1.77, 0.03, z, 1.2, 0.045, 0.12); });
  BC.build(car);
  // blue spot: elipse azul no chão, 3,2 m à frente
  const spotM = new THREE.MeshBasicMaterial({ color: 0x2f7bff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const spot = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), spotM); spot.rotation.x = -HALF; spot.scale.set(1.6, 1, 1); spot.position.set(3.2, 0.02, 0); spot.userData.noEdges = true; g.add(spot);
  B.box(K.mat(0x2f7bff, { emissive: 0x2f7bff, ei: 4, rough: 0.3 }), 0.56, 2.13, 0, 0.04, 0.06, 0.08); B.build(g);
  const seg = (m, y0, y1) => { m.position.y = (y0 + y1) / 2; m.scale.y = Math.max(0.01, y1 - y0); };
  let cur = 0;
  function set({ lift = 0, t = 0, dusk = 0, moving = 1 }) {
    cur = Math.min(FORK_LIFT_MAX, Math.max(0, lift));
    car.position.y = cur; inner.position.y = cur / 2;
    const ys = 2.27 + cur / 2;   // eixo das polias
    chains.forEach((c, i) => (i % 2 ? seg(c, 0.62 + cur, ys) : seg(c, 0.5, ys)));
    spotM.opacity = 0.6 * moving; spot.visible = moving > 0.02; beac.userData.blink?.(t, 0.33, dusk);
  }
  set({});
  // alturas no mundo: garfo (origem do carro), topo do estágio interno e do externo fixo
  const wy = (o, y) => o.localToWorld(new THREE.Vector3(1.0, y, 0)).y;
  function probe() { g.updateMatrixWorld(true); return { lift: cur, forkY: car.getWorldPosition(new THREE.Vector3()).y, innerTop: wy(inner, INNER_TOP), outerTop: wy(g, 2.22) }; }
  return { group: g, set, probe };
}

// palete PBR (1,2 × 1,0 m) com caixas de sobressalentes envoltas em filme e cintadas; origem na base
export function sparesPallet() {
  const g = new THREE.Group(), B = new Batch();
  const wood = K.mat(0xb48a58, { rough: 0.85 }), ply = K.mat(0xc79f6a, { rough: 0.8 }), card = K.mat(0xa77d4e, { rough: 0.9 }), strap = K.mat(0x16181b, { rough: 0.6 });
  [-0.45, 0, 0.45].forEach(z => B.box(wood, 0, 0.06, z, 1.2, 0.1, 0.1));
  for (let k = 0; k < 7; k++) B.box(wood, -0.54 + k * 0.18, 0.125, 0, 0.12, 0.024, 1.0);
  [-0.54, 0, 0.54].forEach(x => B.box(wood, x, 0.006, 0, 0.12, 0.012, 1.0));
  // caixas: duas de madeira compensada embaixo, duas de papelão em cima
  B.box(ply, -0.28, 0.42, 0, 0.6, 0.56, 0.96); B.box(ply, 0.31, 0.37, -0.2, 0.56, 0.46, 0.56); B.box(card, 0.31, 0.37, 0.29, 0.54, 0.46, 0.4);
  B.box(card, -0.25, 0.86, -0.18, 0.62, 0.32, 0.56); B.box(ply, 0.3, 0.78, 0, 0.56, 0.36, 0.9);
  [-0.3, 0.3].forEach(x => B.box(strap, x, 0.55, 0, 0.03, 0.9, 1.02));
  const film = new THREE.Mesh(new THREE.BoxGeometry(1.21, 0.92, 1.03), K.mat(0xdfeef4, { rough: 0.08, metal: 0.1, transparent: true, opacity: 0.18 }));
  film.position.y = 0.6; film.userData.noEdges = true; film.material.depthWrite = false; g.add(film);
  const lb = K.decal('SOBRESSALENTES', 0.5, 0.09, { color: '#14313f', size: 0.5, weight: 800, bg: '#f4f4f0' }); lb.position.set(0.59, 0.56, 0.0); lb.rotation.y = HALF; lb.userData.noEdges = true; g.add(lb);
  const lb2 = K.decal('SOBRESSALENTES', 0.5, 0.09, { color: '#14313f', size: 0.5, weight: 800, bg: '#f4f4f0' }); lb2.position.set(-0.28, 0.5, 0.485); lb2.userData.noEdges = true; g.add(lb2);
  g.add(proxyBox(1.2, 1.06, 1.0, 0, 0.53, 0));
  B.build(g); flatten(g);
  return g;
}
