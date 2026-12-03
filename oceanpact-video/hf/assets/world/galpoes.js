// Galpões da Base Açu: o galpão principal (existente, estrutura metálica com pontes rolantes) e o galpão de
// 5.000 m² (projeto, pré-moldado com pórtico rolante 50 t), ambos com as árvores de natal molhadas (ANM).
// Coordenadas LOCAIS: origem no centro da projeção, no chão (y = 0); x = eixo longo, z = eixo curto.
// Tudo determinístico (nada de Math.random) e animado como função pura do tempo.
//
// API
//  mainWarehouse(opts) → { group, interior, shell, setCutaway(k), animate(t), cameraPath, lights, cranes }
//    posição no mundo: group.position.set(92.4, 0, 71.0). Piso interno em y = 0,3. opts.nearSide = +1 (sul, padrão) | −1.
//    setCutaway(k 0..1): módulos do telhado sobem e se afastam de leste para oeste e somem; a parede alta do lado
//      próximo rebate para fora. animate(t): ponte rolante leva uma ANM de A para B e volta (ciclo de 40 s),
//      semipórticos, empilhadeira e pessoas (ciclos próprios). Tudo função pura de t.
//  warehouse5000(opts) → { group, setBuild(p), setCutaway(k), gantry: { set({ x, trolley, hook, load }) }, anmSlots,
//    exchangeSlots, occupied, floorTree, animate(t), cameraPath, lights, axes, lines, floorY }
//    posição no mundo: group.position.set(−167.0, 0, 16.4). Piso em y = 0,6. opts.nearSide = −1 (fachada A, padrão) | +1.
//    animate(t): ciclo de 36 s (recebe a ANM da área de troca 2 e guarda no pátio 16; depois expede de volta).
//  cameraPath: [{ t, pos, target, fov }] em coordenadas locais; t em segundos desde o início da tomada,
//    a mesma base de tempo de animate(t). lights: refletores sem sombra, visible = false até a tomada interna.
//  xmasTree(opts) → Group (opts.variant 'xt' | 'tubing' | 'base', opts.tint) · xmasTreeInstances(items) → Group instanciado.
//  Arestas (look wireframe): só a casca externa e a estrutura gera arestas; interior, guindastes e árvores têm noEdges.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './kit.js';

const PI = Math.PI, TAU = PI * 2;
const { smooth, range, clamp01 } = K;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UX = new THREE.Vector3(1, 0, 0), UY = new THREE.Vector3(0, 1, 0);
const ease = t => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const wrap = (t, T) => ((t % T) + T) % T;
// trilha por chaves [[t, v], ...] com interpolação suave entre chaves
function track(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (t <= t1) return v0 + (v1 - v0) * ease((t - t0) / ((t1 - t0) || 1));
  }
  return keys[keys.length - 1][1];
}

// ---------------------------------------------------------------- geometria
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
function xf(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) { _e.set(rx, ry, rz); g.applyMatrix4(_m.makeRotationFromEuler(_e)); }
  return g.translate(x, y, z);
}
const gBox = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => xf(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
function gCyl(r1, r2, h, seg, x = 0, y = 0, z = 0, axis = 'y') {
  const g = new THREE.CylinderGeometry(r1, r2, h, seg);
  if (axis === 'x') g.rotateZ(PI / 2); else if (axis === 'z') g.rotateX(PI / 2);
  return g.translate(x, y, z);
}
// barra de seção w × d entre dois pontos
function gBeam(a, b, w, d = w) {
  const dir = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = dir.length(); dir.normalize();
  const g = new THREE.BoxGeometry(L, w, d);
  _q.setFromUnitVectors(UX, dir);
  _m.compose(V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, V(1, 1, 1));
  return g.applyMatrix4(_m);
}
function merge(list) {
  const gs = list.map(g => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!n.attributes.normal) n.computeVertexNormals();
    if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    return n;
  });
  return mergeGeometries(gs, false);
}
// UV em metros pela orientação da face (para texturas que não podem esticar)
function uvMeters(g, su = 1, sv = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay > ax && ay > az) uv.setXY(i, p.getX(i) / su, p.getZ(i) / sv);
    else if (ax > az) uv.setXY(i, p.getZ(i) / su, p.getY(i) / sv);
    else uv.setXY(i, p.getX(i) / su, p.getY(i) / sv);
  }
  return g;
}
// lote estático: junta todas as peças do mesmo material numa única malha
class Batch {
  constructor() { this.map = new Map(); }
  add(mat, g, cast = true) {
    const k = mat.uuid + (cast ? 'c' : 'n');
    if (!this.map.has(k)) this.map.set(k, { mat, cast, list: [] });
    this.map.get(k).list.push(g); return this;
  }
  build(parent, { noEdges = true, receive = true } = {}) {
    this.map.forEach(({ mat, cast, list }) => {
      const m = new THREE.Mesh(merge(list), mat);
      m.castShadow = cast; m.receiveShadow = receive; m.userData.noEdges = noEdges; parent.add(m);
    });
    return parent;
  }
}
const M4 = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(UY, ry), V(sx, sy, sz));
function inst(geo, mat, mats, { cast = true, noEdges = true, colors = null } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
  mats.forEach((m, i) => im.setMatrixAt(i, m));
  im.count = mats.length;
  if (colors) colors.forEach((c, i) => im.setColorAt(i, c));
  im.castShadow = cast; im.receiveShadow = true; im.userData.noEdges = noEdges;
  im.computeBoundingSphere(); im.computeBoundingBox?.();
  return im;
}
const mesh = (geo, mat, { cast = true, noEdges = true } = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; m.userData.noEdges = noEdges; return m; };
const allNoEdges = (o) => { o.traverse(c => { c.userData.noEdges = true; }); return o; };

// prisma de parede: base A→B, espessura t, topo inclinado (ya em A, yb em B)
function wallPiece(ax, az, bx, bz, y0, ya, yb, t) {
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), nx = -dz / L * t / 2, nz = dx / L * t / 2;
  const P = [[ax + nx, y0, az + nz], [bx + nx, y0, bz + nz], [bx + nx, yb, bz + nz], [ax + nx, ya, az + nz],
    [ax - nx, y0, az - nz], [bx - nx, y0, bz - nz], [bx - nx, yb, bz - nz], [ax - nx, ya, az - nz]];
  const pos = [];
  [[0, 1, 2, 3], [5, 4, 7, 6], [3, 2, 6, 7], [4, 5, 1, 0], [4, 0, 3, 7], [1, 5, 6, 2]].forEach(q => [[0, 1, 2], [0, 2, 3]].forEach(tr => tr.forEach(i => pos.push(...P[q[i]]))));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const uv = new Float32Array(pos.length / 3 * 2);
  for (let i = 0; i < pos.length / 3; i++) { const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2]; uv[2 * i] = ((x - ax) * dx + (z - az) * dz) / L / 2; uv[2 * i + 1] = y / 2; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function canvasTex(w, h, draw, { repeat = false, aniso = 8 } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- materiais
let _M = null;
function M() {
  if (_M) return _M;
  const P = (c, o = {}) => K.mat(c, { tri: 'painted', rough: 0.5, metal: 0.25, aS: 0.22, nS: 0.5, ...o });
  const hazard = canvasTex(64, 64, (c) => {
    c.fillStyle = '#f2b90f'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#1b1b1b';
    for (let i = -64; i < 128; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 16, 0); c.lineTo(i + 16 + 64, 64); c.lineTo(i + 64, 64); c.closePath(); c.fill(); }
  }, { repeat: true });
  const blocks = canvasTex(256, 256, (c) => {   // blocos de concreto 40 × 20 cm (textura = 2 × 2 m)
    const r = K.rng(5); c.fillStyle = '#bdbbb4'; c.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 10; j++) for (let i = -1; i < 6; i++) {
      const v = 150 + r() * 26 | 0, x = i * 51.2 + (j % 2) * 25.6;
      c.fillStyle = `rgb(${v},${v - 1},${v - 5})`; c.fillRect(x + 1.5, j * 25.6 + 1.5, 48.2, 22.6);
    }
  }, { repeat: true });
  _M = {
    steel: P(0x3a424a, { rough: 0.55, metal: 0.35 }),
    truss: P(0x2f353c, { rough: 0.6, metal: 0.3, aS: 0.15 }),
    orange: K.mat(0xe0561c, { tri: 'concrete', rough: 0.42, metal: 0.15, aS: 0.18, nS: 0.12, rS: 0.3 }),
    yellow: K.mat(0xf0ac0c, { tri: 'concrete', rough: 0.45, metal: 0.15, aS: 0.2, nS: 0.12, rS: 0.3 }),
    yellowDk: K.mat(0xd99400, { tri: 'concrete', rough: 0.48, metal: 0.2, aS: 0.2, nS: 0.12, rS: 0.3 }),
    black: K.mat(0x1d2023, { rough: 0.55, metal: 0.35 }),
    rail: K.mat(0x7a8087, { rough: 0.3, metal: 0.85 }),
    cladding: K.mat(0xd3d9de, { tri: 'sheet', rough: 0.5, metal: 0.4 }),
    roof: K.mat(0xc9ced3, { tri: 'sheet', rough: 0.45, metal: 0.5 }),
    ceiling: K.mat(0x2c3137, { rough: 0.85, metal: 0.2 }),
    linerWhite: K.mat(0xeef1f2, { tri: 'sheet', rough: 0.7, metal: 0.05, aS: 0.1, nS: 0.3 }),
    concrete: K.mat(0xb3afa6, { tri: 'concrete', rough: 0.9 }),
    precast: K.mat(0xa8a59c, { tri: 'concrete', rough: 0.85, aS: 0.4, nS: 0.6 }),
    earth: K.mat(0x8a6846, { tri: 'concrete', rough: 0.97, aS: 0.6, nS: 1.0 }),
    glass: K.mat(0x2a3e4e, { rough: 0.08, metal: 0.7 }),
    frame: K.mat(0xe4e7e9, { rough: 0.5, metal: 0.3 }),
    sky: K.mat(0xe9f0f3, { rough: 0.3, metal: 0.0, opacity: 0.78, side: THREE.DoubleSide }),
    shutter: K.mat(0x9aa3ad, { tri: 'shutter', rough: 0.5, metal: 0.4 }),
    gutter: K.mat(0xa7aeb5, { rough: 0.4, metal: 0.6 }),
    red: K.mat(0xc0281e, { rough: 0.45, metal: 0.2 }),
    white: K.mat(0xf0f2f3, { tri: 'container', rough: 0.55, metal: 0.15, aS: 0.12, nS: 0.35 }),
    grey: K.mat(0x8c939a, { tri: 'sheet', rough: 0.55, metal: 0.3, aS: 0.3 }),
    fabric: K.mat(0x8c877d, { rough: 0.92, metal: 0.0, side: THREE.DoubleSide }),
    wood: K.mat(0x9b774c, { rough: 0.85 }),
    blue: K.mat(0x2f5f9e, { rough: 0.5, metal: 0.3 }),
    led: K.mat(0xffffff, { rough: 0.4, emissive: 0xfff3df, ei: 4.0 }),
    ledHouse: K.mat(0x30353a, { rough: 0.5, metal: 0.5 }),
    suit: K.mat(0xf06a1c, { rough: 0.8 }),
    skin: K.mat(0xb48466, { rough: 0.7 }),
    helmet: K.mat(0xf4f4f2, { rough: 0.35 }),
    aluzinc: K.mat(0xb9c2ca, { tri: 'sheet', rough: 0.36, metal: 0.65 }),
    hazard: K.mat(0xffffff, { map: hazard, rough: 0.5, metal: 0.1 }),
    masonry: K.mat(0xffffff, { map: blocks, rough: 0.92 }),
    socket: K.mat(0x26282a, { rough: 0.95 }),
  };
  return _M;
}

// ================================================================ ÁRVORE DE NATAL (ANM)
// Módulo XT ≈ 5,0 (x) × 4,0 (z) × 4,26 m; origem no centro da base. Partes agrupadas por material.
const TREE_GEO = {};
function buildXT(P) {
  const Y = P.yellow, O = P.orange, R = P.red, D = P.dark, I = P.inner;
  const lx = 2.5, lz = 2.0, top = 3.0, t = 0.2, h0 = 0.3;
  [-1, 1].forEach(s => Y.push(gBox(2 * lx, h0, 0.26, 0, h0 / 2, s * (lz - 0.13))));
  [-2.37, -0.8, 0.8, 2.37].forEach(x => Y.push(gBox(0.26, h0 - 0.02, 2 * lz - 0.52, x, h0 / 2, 0)));
  [-1, 1].forEach(a => [-1, 1].forEach(b => Y.push(gBox(t, top - h0, t, a * (lx - t / 2), (top + h0) / 2, b * (lz - t / 2)))));
  [1.55, top - t / 2].forEach(y => {
    [-1, 1].forEach(s => Y.push(gBox(2 * lx, t, t, 0, y, s * (lz - t / 2))));
    [-1, 1].forEach(s => Y.push(gBox(t, t, 2 * lz - 2 * t, s * (lx - t / 2), y, 0)));
  });
  [-0.8, 0.8].forEach(x => [-1, 1].forEach(s => Y.push(gBox(0.16, top - h0, 0.16, x, (top + h0) / 2, s * (lz - 0.08)))));
  Y.push(gBox(2 * lx - 0.3, 0.06, 2 * lz - 0.3, 0, top + 0.03, 0));            // convés superior
  const plate = (x0, x1, y0, y1, z) => Y.push(gBox(x1 - x0, y1 - y0, 0.04, (x0 + x1) / 2, (y0 + y1) / 2, z));
  plate(-2.3, 0.7, 1.65, 2.9, lz - 0.04); plate(-2.3, -0.9, 0.32, 1.45, lz - 0.04);
  plate(-0.7, 2.3, 1.65, 2.9, -lz + 0.04); plate(0.9, 2.3, 0.32, 1.45, -lz + 0.04);
  Y.push(gBox(0.04, 1.25, 3.6, lx - 0.04, 2.275, 0));
  // painéis ROV (laranja) com manoplas e receptáculos de hot-stab
  O.push(gBox(2.9, 1.05, 0.05, 0.8, 0.9, lz - 0.03));
  O.push(gBox(0.05, 1.05, 2.0, -lx + 0.03, 0.9, -0.7));
  O.push(gBox(1.1, 0.5, 0.9, -1.8, top + 0.31, -1.1));                          // módulo de controle no topo
  [0.0, 0.55, 1.1].forEach(x => { D.push(gCyl(0.07, 0.07, 0.14, 8, x, 1.08, lz + 0.07, 'z')); D.push(gBox(0.32, 0.05, 0.05, x, 1.08, lz + 0.16)); });
  [[1.65, 0.72], [2.0, 0.72], [1.65, 1.1], [2.0, 1.1]].forEach(([x, y]) => R.push(gCyl(0.12, 0.1, 0.14, 10, x, y, lz + 0.07, 'z')));
  [[-1.25, 0.72], [-0.8, 0.72], [-1.25, 1.12], [-0.8, 1.12]].forEach(([z, y]) => R.push(gCyl(0.12, 0.1, 0.14, 10, -lx - 0.07, y, z, 'x')));
  [[-2.0, 1.15], [-1.62, 1.15], [-2.0, 1.52], [-1.62, 1.52]].forEach(([x, z]) => R.push(gCyl(0.12, 0.1, 0.14, 10, x, top + 0.13, z)));
  [-1, 1].forEach(a => [-1, 1].forEach(b => Y.push(gBox(0.06, 0.34, 0.3, a * 2.3, top + 0.2, b * 1.8))));   // olhais de içamento
  // mandril/hub escuro no topo, sobre flange amarela
  Y.push(gCyl(0.82, 0.82, 0.14, 18, 0.9, top + 0.13, 0));
  D.push(gCyl(0.55, 0.55, 1.0, 16, 0.9, top + 0.7, 0));
  D.push(gCyl(0.38, 0.42, 0.06, 16, 0.9, top + 1.23, 0));
  // miolo (blocos de válvula e tubulação, visto pelas aberturas) e atuadores
  I.push(gBox(4.5, 2.55, 3.5, 0, 1.62, 0));
  Y.push(gCyl(0.24, 0.24, 0.45, 12, 1.6, 2.27, 1.75, 'z'));
  Y.push(gCyl(0.24, 0.24, 0.45, 12, -1.0, 0.9, -1.75, 'z'));
  Y.push(gCyl(0.24, 0.24, 0.45, 12, -1.5, 2.27, -1.75, 'z'));
  Y.push(gCyl(0.22, 0.22, 0.5, 12, -2.25, 2.3, -0.8, 'x'));
  D.push(gBox(0.5, 0.5, 0.4, -0.15, 0.9, -1.65)); D.push(gBox(0.4, 0.8, 1.2, -2.2, 2.3, 0.7));
  D.push(gBox(0.6, 0.6, 0.4, 2.0, 2.27, 1.7));
  // tubulação aparente nas aberturas e alças laranja no convés
  Y.push(gCyl(0.11, 0.11, 1.25, 8, 1.0, 2.27, 1.82)); Y.push(gCyl(0.11, 0.11, 1.25, 8, -2.0, 2.27, -1.82)); Y.push(gCyl(0.11, 0.11, 1.25, 8, -1.05, 2.27, -1.82));
  Y.push(gCyl(0.1, 0.1, 3.0, 8, -0.7, 1.22, -1.84, 'x')); Y.push(gCyl(0.1, 0.1, 3.4, 8, 2.38, 1.05, 0, 'z'));
  [-0.9, 0.9].forEach(z => Y.push(gCyl(0.2, 0.2, 0.35, 10, 2.33, 0.75, z, 'x')));
  [-1.2, 1.2].forEach(z => { O.push(gBox(0.05, 0.4, 0.05, 2.1, top + 0.26, z)); O.push(gBox(0.05, 0.4, 0.05, 1.7, top + 0.26, z)); O.push(gBox(0.45, 0.05, 0.05, 1.9, top + 0.45, z)); });
  O.push(gBox(0.05, 0.05, 2.6, -2.37, top + 0.22, 0.3)); O.push(gBox(0.05, 0.05, 2.6, 2.37, 1.58, 0.0));
}
function buildTubing(P) {   // cabeça de produção / tubing head: corpo cilíndrico grande sobre base com braços
  const Y = P.yellow, O = P.orange, R = P.red, D = P.dark, s = 1.75;
  [-1, 1].forEach(a => { Y.push(gBox(3.5, 0.3, 0.28, 0, 0.15, a * s)); Y.push(gBox(0.28, 0.3, 3.5, a * s, 0.15, 0)); });
  Y.push(gBox(3.3, 0.24, 0.24, 0, 0.14, 0)); Y.push(gBox(0.24, 0.24, 3.3, 0, 0.14, 0));
  const prof = [[0, 0.3], [1.05, 0.3], [1.05, 0.62], [0.8, 0.7], [0.74, 1.75], [0.95, 1.82], [0.95, 2.12], [0.62, 2.2], [0.56, 2.3], [0, 2.3]];
  Y.push(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 20));
  [-1, 1].forEach(a => [-1, 1].forEach(b => Y.push(gBeam([a * s, 0.3, b * s], [a * 0.62, 1.2, b * 0.62], 0.16))));
  Y.push(gCyl(0.22, 0.22, 1.3, 12, 1.3, 1.3, 0, 'x')); Y.push(gCyl(0.4, 0.4, 0.14, 14, 1.95, 1.3, 0, 'x'));
  D.push(gCyl(0.52, 0.52, 0.85, 16, 0, 2.72, 0)); D.push(gCyl(0.32, 0.36, 0.05, 14, 0, 3.17, 0));
  O.push(gBox(0.6, 0.5, 0.6, -1.05, 1.35, 0.2));
  [0.15, -0.15].forEach(y => R.push(gCyl(0.1, 0.09, 0.12, 8, 2.06, 1.3 + y, 0, 'x')));
}
function buildBase(P) {     // base-guia (PGB): quadro baixo com diagonais e funil central
  const Y = P.yellow, O = P.orange, R = P.red, D = P.dark, s = 2.2;
  [-1, 1].forEach(a => { Y.push(gBox(4.4, 0.35, 0.3, 0, 0.175, a * s)); Y.push(gBox(0.3, 0.35, 4.4, a * s, 0.175, 0)); });
  [-1, 1].forEach(a => [-1, 1].forEach(b => Y.push(gBeam([a * s, 0.2, b * s], [a * 0.82, 0.3, b * 0.82], 0.26, 0.3))));
  Y.push(new THREE.LatheGeometry([[0.75, 0], [1.0, 0], [1.0, 0.6], [0.75, 0.6], [0.75, 0]].map(([r, y]) => new THREE.Vector2(r, y)), 16));
  [-1, 1].forEach(a => { Y.push(gBeam([a * s, 0.35, -1.3], [a * s, 1.5, 0], 0.2)); Y.push(gBeam([a * s, 0.35, 1.3], [a * s, 1.5, 0], 0.2)); Y.push(gBox(0.3, 0.12, 0.5, a * s, 1.52, 0)); });
  D.push(gCyl(0.72, 0.55, 0.7, 14, 0, 0.35, 0));
  O.push(gBox(0.8, 0.06, 0.8, -1.2, 0.38, 1.2));
  R.push(gCyl(0.12, 0.1, 0.14, 10, -1.0, 0.48, 1.0)); R.push(gCyl(0.12, 0.1, 0.14, 10, -1.4, 0.48, 1.4));
}
function treeGeo(variant = 'xt') {
  if (TREE_GEO[variant]) return TREE_GEO[variant];
  const P = { yellow: [], orange: [], red: [], dark: [], inner: [] };
  ({ tubing: buildTubing, base: buildBase }[variant] || buildXT)(P);
  const out = {}; for (const k in P) if (P[k].length) out[k] = merge(P[k]);
  return (TREE_GEO[variant] = out);
}
const TREE_TINTS = [0xd88a0c, 0xe0950f, 0xcc800a, 0xe39d18, 0xc67b0b, 0xdb900e];
function treeMats(tint) {   // tint = null → instanciado (cor por instância no amarelo)
  return {
    yellow: K.mat(tint ?? 0xffffff, { tri: 'concrete', rough: 0.5, metal: 0.1, aS: 0.22, nS: 0.12, rS: 0.3 }),
    orange: K.mat(0xe0521a, { tri: 'concrete', rough: 0.5, metal: 0.1, aS: 0.18, nS: 0.12, rS: 0.3 }),
    red: K.mat(0xc9361c, { rough: 0.45, metal: 0.1 }),
    dark: K.mat(0x36322e, { rough: 0.38, metal: 0.7 }),
    inner: K.mat(0x5e4f37, { rough: 0.8, metal: 0.2 }),
  };
}
export const XT_SIZE = { x: 5.0, z: 4.0, y: 4.26, padeyeY: 3.2, slingTop: 5.2 };

// árvore individual (as que se movem): ~1,4k triângulos (xt), ~0,8k (tubing), ~0,5k (base)
export function xmasTree(opts = {}) {
  const geo = treeGeo(opts.variant || 'xt'), mt = treeMats(opts.tint ?? TREE_TINTS[0]), g = new THREE.Group();
  for (const k in geo) g.add(mesh(geo[k], mt[k], { cast: true, noEdges: true }));
  g.userData.kind = 'anm';
  return g;
}
// muitas árvores com geometria compartilhada: items = [{ x, z, y = 0, rot = 0, variant = 'xt', tint }]
export function xmasTreeInstances(items, { cast = true } = {}) {
  const g = new THREE.Group(), mt = treeMats(null), byV = new Map();
  items.forEach((it, i) => { const v = it.variant || 'xt'; if (!byV.has(v)) byV.set(v, []); byV.get(v).push({ ...it, i }); });
  byV.forEach((list, v) => {
    const geo = treeGeo(v), mats = list.map(it => M4(it.x, it.y || 0, it.z, it.rot || 0));
    const cols = list.map(it => new THREE.Color(it.tint ?? TREE_TINTS[it.i % TREE_TINTS.length]));
    for (const k in geo) g.add(inst(geo[k], mt[k], mats, { cast, noEdges: true, colors: k === 'yellow' ? cols : null }));
  });
  g.userData.count = items.length;
  return g;
}

// ---------------------------------------------------------------- pessoas e veículos
let WORKER_GEO = null;
function workerGeo() {
  if (WORKER_GEO) return WORKER_GEO;
  WORKER_GEO = {
    suit: merge([gBox(0.36, 0.82, 0.22, 0, 0.41, 0), gBox(0.44, 0.62, 0.26, 0, 1.13, 0), gBox(0.1, 0.58, 0.12, -0.28, 1.12, 0), gBox(0.1, 0.58, 0.12, 0.28, 1.12, 0)]),
    skin: merge([new THREE.SphereGeometry(0.11, 8, 6).translate(0, 1.57, 0)]),
    helmet: merge([new THREE.SphereGeometry(0.14, 8, 4, 0, TAU, 0, PI / 2).translate(0, 1.61, 0), gCyl(0.17, 0.17, 0.02, 10, 0, 1.61, 0)]),
  };
  return WORKER_GEO;
}
// trabalhadores instanciados; set(i, x, z, ry) move um deles
function workers(list) {
  const g = new THREE.Group(), m = M(), wg = workerGeo(), mats = list.map(([x, y, z, r]) => M4(x, y, z, r));
  const parts = [inst(wg.suit, m.suit, mats, { cast: false }), inst(wg.skin, m.skin, mats, { cast: false }), inst(wg.helmet, m.helmet, mats, { cast: false })];
  parts.forEach(p => { p.frustumCulled = false; g.add(p); });
  g.userData.set = (i, x, y, z, ry) => { const mm = M4(x, y, z, ry); parts.forEach(p => { p.setMatrixAt(i, mm); p.instanceMatrix.needsUpdate = true; }); };
  return g;
}
function forklift() {
  const g = new THREE.Group(), m = M(), B = new Batch(), body = K.mat(0xf2a900, { tri: 'painted', rough: 0.45, metal: 0.2, aS: 0.2, nS: 0.4 });
  B.add(body, gBox(2.1, 0.9, 1.15, 0, 0.7, 0)); B.add(body, gBox(0.7, 0.75, 1.15, -0.95, 1.5, 0));
  B.add(m.black, gBox(0.5, 0.5, 0.45, -0.1, 1.4, 0));
  [[-0.55, -0.5], [-0.55, 0.5], [0.6, -0.5], [0.6, 0.5]].forEach(([x, z]) => B.add(m.black, gBox(0.06, 1.15, 0.06, x, 1.72, z)));
  B.add(m.black, gBox(1.3, 0.06, 1.1, 0.02, 2.3, 0));
  [-0.36, 0.36].forEach(z => B.add(m.black, gBox(0.1, 2.5, 0.12, 1.2, 1.35, z)));
  B.add(m.black, gBox(0.1, 0.1, 0.84, 1.2, 2.55, 0)); B.add(m.black, gBox(0.08, 0.6, 0.95, 1.3, 0.62, 0));
  [-0.3, 0.3].forEach(z => B.add(m.black, gBox(1.1, 0.05, 0.12, 1.88, 0.34, z)));
  [[-0.7, -0.52], [-0.7, 0.52], [0.7, -0.52], [0.7, 0.52]].forEach(([x, z]) => B.add(m.black, gCyl(0.3, 0.3, 0.24, 12, x, 0.3, z, 'z')));
  B.add(m.wood, gBox(1.1, 0.9, 1.0, 1.95, 0.82, 0)); B.add(m.wood, gBox(1.15, 0.12, 1.05, 1.95, 0.4, 0));
  B.add(K.mat(0xff7a00, { rough: 0.4, emissive: 0xff7a00, ei: 2.0 }), gCyl(0.07, 0.07, 0.12, 8, -0.3, 2.39, 0), false);
  return B.build(g);
}
// logotipo em texto (decalque) — a identidade OceanPact substitui a marca do fabricante nas fotos
function brandDecal(w, h, color = '#14313f') { const d = K.decal('OCEANPACT LOG', w, h, { color, size: 0.6, weight: 800 }); d.userData.noEdges = true; return d; }
function capDecal(text, w, h, color = '#14313f') { const d = K.decal(text, w, h, { color, size: 0.66, weight: 800 }); d.userData.noEdges = true; return d; }

// ================================================================ GALPÃO PRINCIPAL (existente)
// Planta 144,2 × 30,2 m, beiral 11,55 m, duas águas. Pórticos metálicos a cada ~6 m (colunas treliçadas),
// vigas de rolamento laranja dos dois lados (ponte rolante no alto e semipórticos 5 t mais abaixo).
export function mainWarehouse(opts = {}) {
  const m = M();
  // v5c: altura da fachada de projeto (oitão de 30,75 m com beiral ≈ 23 m e cumeeira ≈ 25,4 m, medidos no desenho enviado)
  const L = 144.2, B = 30.2, hx = L / 2, hz = B / 2, FL = 0.3, EAVE = 23.0, RIDGE = 25.4;
  const NB = 24, bay = L / NB, TB = 22.2, RWU = 14.6, RWL = 9.2;
  const zO = hz - 0.5, zI = hz - 2.0, zRL = zI - 0.55, DW = 7.2, DH = 7.1;   // v5c: portão da fachada de projeto (7,2 × 7,1 m)
  const near = opts.nearSide ?? 1;                       // lado do corte: +1 = sul (z+), −1 = norte
  const tanA = (RIDGE - EAVE) / hz, slopeA = Math.atan(tanA);
  const group = new THREE.Group(); group.name = 'galpaoPrincipal';
  const shell = new THREE.Group(), interior = new THREE.Group(); shell.name = 'casca'; interior.name = 'interior';
  group.add(shell, interior);
  const SB = new Batch(), SD = new Batch(), IB = new Batch();   // SB: volumes da casca (arestas) · SD: detalhes da casca · IB: interior
  const frameX = i => i === 0 ? -hx + 0.75 : i === NB ? hx - 0.75 : -hx + i * bay;
  const winU = [19.6, 21.6], winL = [2.45, 3.65], WALL_SPLIT = 4.2;

  // ---------- texturas ----------
  const liner = linerTextures(bay, FL, EAVE, winU, winL);
  const linerMat = K.realize(new THREE.MeshStandardMaterial({ map: liner.map, emissiveMap: liner.emis, emissive: 0xffffff, emissiveIntensity: 1.15, roughness: 0.75, metalness: 0.05 }));

  // ---------- embasamento e fechamentos laterais ----------
  [-1, 1].forEach(s => SB.add(m.concrete, gBox(L, 1.5, 0.25, 0, 0.75, s * (hz - 0.125))));
  [-1, 1].forEach(e => [-1, 1].forEach(s => SB.add(m.concrete, gBox(0.25, 1.5, hz - DW / 2, e * (hx - 0.125), 0.75, s * (DW / 2 + (hz - DW / 2) / 2)))));
  [-1, 1].forEach(s => SB.add(m.cladding, gBox(L, WALL_SPLIT - 1.5, 0.12, 0, (1.5 + WALL_SPLIT) / 2, s * (hz - 0.06))));
  const linerPlane = (x0, x1, y0, y1, z, face) => {
    const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0); if (face < 0) g.rotateY(PI);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, z);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + hx) / bay, (p.getY(i) - FL) / (EAVE - FL));
    return g;
  };
  const winGeo = (x0, x1, yA, yB) => {    // janelas externas de um trecho de parede (vidro + caixilho + montantes)
    const G = [], F = [];
    [-1, 1].forEach(s => {
      for (let i = 0; i < NB; i++) {
        const xc = -hx + (i + 0.5) * bay; if (xc < x0 || xc > x1) continue;
        [[winU, bay - 0.9], [winL, 3.0]].forEach(([w, ww]) => {
          if (w[0] < yA || w[1] > yB) return;
          const yc = (w[0] + w[1]) / 2, hh = w[1] - w[0];
          G.push(gBox(ww, hh, 0.06, xc, yc, s * (hz + 0.02)));
          F.push(gBox(ww + 0.2, hh + 0.2, 0.04, xc, yc, s * (hz + 0.005)));
          const nm = Math.round(ww / 1.3); for (let k = 1; k < nm; k++) F.push(gBox(0.06, hh, 0.09, xc - ww / 2 + k * ww / nm, yc, s * (hz + 0.03)));
        });
      }
    });
    return { G, F };
  };
  { const w = winGeo(-hx, hx, 1.5, WALL_SPLIT); w.G.forEach(g => SD.add(m.glass, g, false)); w.F.forEach(g => SD.add(m.frame, g, false)); }
  [-1, 1].forEach(s => IB.add(linerMat, linerPlane(-hx + 0.25, hx - 0.25, FL, WALL_SPLIT, s * (hz - 0.27), -s), false));
  // portas de pessoal nas fachadas longas
  [[3, -1], [15, -1], [8, 1], [20, 1]].forEach(([i, s]) => SD.add(m.steel, gBox(1.2, 2.3, 0.08, -hx + i * bay + 0.95, FL + 1.15, s * (hz + 0.03)), false));

  // trechos altos das fachadas longas (somem no corte do lado próximo)
  const NS = 12, segL = L / NS, wallSegs = [];
  [-1, 1].forEach(s => {
    for (let j = 0; j < NS; j++) {
      const x0 = -hx + j * segL, x1 = x0 + segL, pv = new THREE.Group(), body = new THREE.Group();
      pv.position.set((x0 + x1) / 2, WALL_SPLIT, s * hz); pv.add(body); body.position.set(-(x0 + x1) / 2, -WALL_SPLIT, -s * hz);
      const cl = mesh(gBox(segL, EAVE - WALL_SPLIT, 0.12, (x0 + x1) / 2, (WALL_SPLIT + EAVE) / 2, s * (hz - 0.06)), m.cladding, { cast: true, noEdges: false });
      body.add(cl);
      const lp = mesh(linerPlane(x0 + (j === 0 ? 0.25 : 0), x1 - (j === NS - 1 ? 0.25 : 0), WALL_SPLIT, EAVE, s * (hz - 0.27), -s), linerMat, { cast: false }); body.add(lp);
      const w = winGeo(x0, x1, WALL_SPLIT, EAVE), wb = new Batch(); w.G.forEach(g => wb.add(m.glass, g, false)); w.F.forEach(g => wb.add(m.frame, g, false)); wb.build(body);
      shell.add(pv);
      wallSegs.push({ g: pv, s, o: (NS - 1 - j) / (NS - 1) });
    }
  });

  // ---------- oitões com portões (os dois abertos; o leste, voltado ao cais, é a entrada da câmera) ----------
  const gable = (yBase) => { const s = new THREE.Shape(); s.moveTo(-hz, yBase); s.lineTo(-DW / 2, yBase); s.lineTo(-DW / 2, FL + DH); s.lineTo(DW / 2, FL + DH); s.lineTo(DW / 2, yBase); s.lineTo(hz, yBase); s.lineTo(hz, EAVE); s.lineTo(0, RIDGE); s.lineTo(-hz, EAVE); s.closePath(); return s; };
  const gableGeo = (yBase, d, xFace) => { const g = new THREE.ExtrudeGeometry(gable(yBase), { depth: d, bevelEnabled: false }); g.rotateY(-PI / 2); g.translate(xFace, 0, 0); return g; };
  [-1, 1].forEach(e => {
    const xo = e > 0 ? hx : -hx + 0.12;                                   // face externa (a extrusão vai para −x)
    SB.add(m.cladding, gableGeo(1.5, 0.12, xo));
    IB.add(m.linerWhite, gableGeo(FL, 0.04, e > 0 ? hx - 0.27 : -hx + 0.31), false);
    const xs = e * (hx + 0.1);
    [-1, 1].forEach(s => SD.add(m.steel, gBox(0.25, DH + 0.3, 0.35, xs, FL + DH / 2, s * (DW / 2 + 0.18))));
    SD.add(m.steel, gBox(0.25, 0.4, DW + 0.7, xs, FL + DH + 0.2, 0));
    SD.add(m.shutter, gBox(0.8, 0.85, DW + 0.6, e * (hx + 0.5), FL + DH + 0.85, 0));
    SD.add(m.steel, gBox(0.3, 0.05, DW, e * (hx - 0.15), FL + DH - 0.025, 0), false);
    [-1, 1].forEach(s => SD.add(m.steel, gBox(0.3, DH, 0.05, e * (hx - 0.15), FL + DH / 2, s * DW / 2), false));
    [-1, 1].forEach(s => SD.add(m.hazard, gCyl(0.12, 0.12, 1.1, 10, e * (hx + 0.5), 0.55, s * (DW / 2 + 0.6)), false));
    SD.add(m.concrete, gBox(6, FL, DW + 2, e * (hx + 3), FL / 2, 0), false);     // rampa/calçada do portão
  });
  // v5b: portões de enrolar (lâminas sobem para dentro da caixa acima do vão); 0 = fechado, 1 = aberto
  const doors = [-1, 1].map(e => { const c = mesh(new THREE.BoxGeometry(0.1, DH + 0.45, DW + 0.3).translate(0, -(DH + 0.45) / 2, 0), m.shutter, { cast: true, noEdges: true }); c.position.set(e * (hx + 0.3), FL + DH + 0.45, 0); shell.add(c); return c; });
  function setDoors(w = 1, e = 1) { [w, e].forEach((o, i) => { const c = doors[i], k = 1 - smooth(clamp01(o)); c.scale.y = Math.max(1e-3, k); c.visible = k > 0.002; }); }
  // v5c: fachada de projeto nos dois oitões — OceanPact LOG à esquerda, Equinor à direita, "Subsea Base" sobre o portão (proporções do desenho, no oitão de 11,55 m)
  if (opts.facade) {
    const F = opts.facade;
    const fMat = (t) => K.realize(new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.55, metalness: 0, emissive: 0x000000, emissiveIntensity: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
    const items = [[F.op, -8.74, 16.6, 9.9], [F.eq, 8.3, 17.3, 9.8], [F.sb, 0, 11.5, 6.0]];   // [textura, u (direita de quem olha), base, largura] — cotas do desenho
    [-1, 1].forEach(e => items.forEach(([t, u, v0, w]) => {
      if (!t || !t.image) return;
      const h = w * t.image.height / t.image.width, mm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), fMat(t));
      mm.userData.noEdges = true; mm.castShadow = false; mm.receiveShadow = true;
      mm.rotation.y = e < 0 ? -PI / 2 : PI / 2;
      mm.position.set(e * (hx + 0.07), v0 + h / 2, e < 0 ? u : -u); shell.add(mm);
    }));
  }

  // ---------- cobertura em módulos (o corte os levanta e afasta, de leste para oeste) ----------
  const NR = 12, rL = (L + 0.6) / NR, ovh = 0.35, slopeLen = (hz + ovh) / Math.cos(slopeA), SW = 1.4, roofSegs = [];
  const roofFaces = [m.roof, m.roof, m.roof, m.ceiling, m.roof, m.roof];
  [-1, 1].forEach(s => {
    for (let j = 0; j < NR; j++) {
      const xc = -hx - 0.3 + (j + 0.5) * rL, zc = s * (hz + ovh) / 2, yc = RIDGE - ((hz + ovh) / 2) * tanA + 0.06;
      const pv = new THREE.Group(); pv.position.set(xc, yc, zc); pv.rotation.x = s * slopeA;
      const half = (rL - SW) / 2;
      [-1, 1].forEach(k => { const pm = new THREE.Mesh(new THREE.BoxGeometry(half, 0.12, slopeLen).translate(k * (SW / 2 + half / 2), 0, 0), roofFaces); pm.castShadow = true; pm.receiveShadow = true; pv.add(pm); });
      const sk = mesh(new THREE.BoxGeometry(SW, 0.05, slopeLen - 0.1), m.sky, { cast: false }); sk.position.y = 0.02; pv.add(sk);
      if (s < 0) { const rv = mesh(new THREE.BoxGeometry(rL, 0.75, 1.7), m.roof, { cast: true, noEdges: false }); rv.position.set(0, 0.45, slopeLen / 2 - 0.2); rv.rotation.x = slopeA; pv.add(rv); }
      shell.add(pv);
      roofSegs.push({ g: pv, s, o: (NR - 1 - j) / (NR - 1), p0: pv.position.clone(), r0: pv.rotation.x });
    }
  });
  // calhas e condutores
  [-1, 1].forEach(s => {
    SD.add(m.gutter, gBox(L + 0.6, 0.35, 0.45, 0, EAVE - 0.2, s * (hz + 0.5)));
    [-hx + 0.4, -hx + 6 * bay, 0, hx - 6 * bay, hx - 0.4].forEach(x => SD.add(m.gutter, gCyl(0.1, 0.1, EAVE - 0.4, 8, x, (EAVE - 0.4) / 2 + 0.1, s * (hz + 0.18)), false));
  });

  // ---------- interior: piso ----------
  const trees = mainTreeLayout(hx, hz);
  const floorTex = mainFloorTexture(L, B, trees);
  IB.add(m.concrete, gBox(L - 0.3, FL - 0.02, B - 0.3, 0, (FL - 0.02) / 2, 0), false);
  const floor = mesh(new THREE.PlaneGeometry(L - 0.5, B - 0.5).rotateX(-PI / 2).translate(0, FL + 0.003, 0), K.mat(0xffffff, { map: floorTex, rough: 0.4, metal: 0.0 }), { cast: false });
  interior.add(floor);

  // ---------- colunas treliçadas (instanciadas: 25 pórticos × 2 lados) ----------
  const D = zO - zI, yIn = RWU - 1.1;
  const CG = [];
  const iSec = (z, y0, y1, w, d) => { const h = y1 - y0, yc = (y0 + y1) / 2; return [gBox(w, h, 0.035, 0, yc, z - d / 2 + 0.018), gBox(w, h, 0.035, 0, yc, z + d / 2 - 0.018), gBox(0.025, h, d - 0.07, 0, yc, z)]; };
  CG.push(...iSec(0, FL, EAVE - 0.05, 0.42, 0.36), ...iSec(D, FL, yIn, 0.42, 0.4));
  const nYs = Math.max(4, Math.round((yIn - FL) / 1.9)), ys = Array.from({ length: nYs + 1 }, (_, k) => FL + 0.45 + (yIn - 0.15 - FL - 0.45) * k / nYs);
  ys.forEach(y => CG.push(gBox(0.16, 0.12, D - 0.36, 0, y, D / 2)));
  for (let k = 0; k < ys.length - 1; k++) { CG.push(gBeam([0, ys[k], 0.2], [0, ys[k + 1], D - 0.22], 0.09)); CG.push(gBeam([0, ys[k], D - 0.22], [0, ys[k + 1], 0.2], 0.09)); }
  CG.push(gBox(0.6, 0.06, 0.6, 0, yIn + 0.03, D));
  CG.push(gBox(0.3, 0.35, 0.62, 0, RWL - 0.6 - 0.18, D + 0.42));
  CG.push(gBeam([0, EAVE - 1.2, 0.15], [0, TB - 0.05, 1.4], 0.1));                // mísula até a tesoura
  const colMats = [];
  for (let i = 0; i <= NB; i++) { colMats.push(M4(frameX(i), 0, -zO, 0)); colMats.push(M4(frameX(i), 0, zO, PI)); }
  interior.add(inst(merge(CG), m.steel, colMats, { cast: true }));
  // protetores zebrados no pé das colunas internas
  interior.add(inst(new THREE.BoxGeometry(0.62, 1.0, 0.58).translate(0, FL + 0.5, 0), m.hazard, colMats.map((mm, i) => M4(frameX(i >> 1), 0, (i % 2 ? 1 : -1) * zI)), { cast: false }));
  // contraventamentos em X no plano das fachadas
  [1, 12, 22].forEach(i => [-1, 1].forEach(s => {
    const x0 = frameX(i), x1 = frameX(i + 1), z = s * (zO - 0.05);
    [[FL + 0.4, yIn], [yIn, EAVE - 0.4]].forEach(([y0, y1]) => { IB.add(m.steel, gBeam([x0, y0, z], [x1, y1, z], 0.08)); IB.add(m.steel, gBeam([x0, y1, z], [x1, y0, z], 0.08)); });
  }));
  // pilares de oitão (laterais dos portões)
  [-1, 1].forEach(e => [-DW / 2 - 0.3, DW / 2 + 0.3, -10.5, 10.5].forEach(z => IB.add(m.steel, gBox(0.36, (Math.abs(z) < 7 ? RIDGE - 1.2 : EAVE) - FL, 0.42, e * (hx - 0.55), (FL + (Math.abs(z) < 7 ? RIDGE - 1.2 : EAVE)) / 2, z))));

  // ---------- vigas de rolamento laranja ----------
  const Lr = L - 1.0;
  [-1, 1].forEach(s => {
    const z = s * zI;
    IB.add(m.orange, gBox(Lr, 0.05, 0.52, 0, RWU - 0.025, z)); IB.add(m.orange, gBox(Lr, 0.05, 0.52, 0, RWU - 1.075, z)); IB.add(m.orange, gBox(Lr, 1.0, 0.035, 0, RWU - 0.55, z));
    IB.add(m.black, gBox(Lr, 0.12, 0.09, 0, RWU + 0.06, z), false);
    const zl = s * zRL;
    IB.add(m.orange, gBox(Lr, 0.04, 0.32, 0, RWL - 0.02, zl)); IB.add(m.orange, gBox(Lr, 0.04, 0.32, 0, RWL - 0.58, zl)); IB.add(m.orange, gBox(Lr, 0.52, 0.03, 0, RWL - 0.3, zl));
    IB.add(m.black, gBox(Lr, 0.08, 0.07, 0, RWL + 0.04, zl), false);
  });
  { // enrijecedores das almas (o desenho característico das vigas nas fotos)
    const st = [];
    [-1, 1].forEach(s => { for (let x = -Lr / 2 + 0.75; x < Lr / 2; x += 1.5) [-1, 1].forEach(k => st.push(M4(x, RWU - 0.55, s * zI + k * 0.13))); });
    interior.add(inst(new THREE.BoxGeometry(0.025, 1.0, 0.23), m.orange, st, { cast: false }));
  }
  // passarela com guarda-corpo amarelo sobre a viga sul
  IB.add(m.truss, gBox(Lr, 0.05, 0.75, 0, RWU - 0.02, zI + 0.85), false);
  [0.55, 1.1].forEach(y => IB.add(m.yellow, gBox(Lr, 0.05, 0.05, 0, RWU + y, zI + 1.2), false));
  { const posts = []; for (let x = -Lr / 2; x <= Lr / 2; x += 2) posts.push(M4(x, RWU + 0.55, zI + 1.2)); interior.add(inst(new THREE.BoxGeometry(0.05, 1.1, 0.05), m.yellow, posts, { cast: false })); }

  // ---------- tesouras, terças e luminárias LED ----------
  const zE = zO, yTop = z => EAVE - 0.22 + (RIDGE - EAVE) * (1 - Math.abs(z) / hz);
  const TG = [gBeam([0, TB, -zE], [0, TB, zE], 0.2, 0.16), gBeam([0, yTop(-zE), -zE], [0, yTop(0), 0], 0.2, 0.16), gBeam([0, yTop(0), 0], [0, yTop(zE), zE], 0.2, 0.16)];
  const NP = 12, zk = k => -zE + 2 * zE * k / NP;
  for (let k = 0; k <= NP; k++) {
    TG.push(gBox(0.08, yTop(zk(k)) - TB, 0.08, 0, (yTop(zk(k)) + TB) / 2, zk(k)));
    if (k < NP) TG.push(k < NP / 2 ? gBeam([0, TB, zk(k)], [0, yTop(zk(k + 1)), zk(k + 1)], 0.08) : gBeam([0, yTop(zk(k)), zk(k)], [0, TB, zk(k + 1)], 0.08));
  }
  interior.add(inst(merge(TG), m.truss, Array.from({ length: NB + 1 }, (_, i) => M4(frameX(i), 0, 0)), { cast: true }));
  for (let k = 0; k <= NP; k++) IB.add(m.truss, gBox(L - 0.6, 0.16, 0.08, 0, yTop(zk(k)) + 0.1, zk(k)));
  [-7.3, 0, 7.3].forEach(z => IB.add(m.truss, gBox(L - 1, 0.1, 0.1, 0, TB, z), false));
  {
    const lm = [];
    [-10.2, -5.1, 0, 5.1, 10.2].forEach(z => { for (let x = -hx + 1.5; x < hx; x += 3.0) lm.push(M4(x, TB - 0.12, z)); });
    interior.add(inst(new THREE.CylinderGeometry(0.2, 0.26, 0.16, 6), m.ledHouse, lm, { cast: false }));
    interior.add(inst(new THREE.CircleGeometry(0.21, 8).rotateX(PI / 2).translate(0, -0.085, 0), m.led, lm, { cast: false }));
  }

  // ---------- trilhos dos semipórticos, corredor central com pedestais ----------
  [-1, 1].forEach(s => IB.add(m.rail, gBox(L - 2, 0.06, 0.12, 0, FL + 0.03, s * 2.6), false));
  {
    const pg = merge([gCyl(0.17, 0.17, 0.05, 8, 0, FL + 0.025, 0), gCyl(0.03, 0.03, 0.95, 6, 0, FL + 0.5, 0), gCyl(0.045, 0.045, 0.07, 6, 0, FL + 0.99, 0)]);
    const pm = [];
    [-1, 1].forEach(s => { let n = 0; for (let x = -60; x <= 62; x += 2.4, n++) { pm.push(M4(x, 0, s * 2.0)); if (n % 6 !== 5 && x + 2.4 <= 62) IB.add(m.black, gBox(2.3, 0.04, 0.03, x + 1.2, FL + 0.86, s * 2.0), false); } });
    interior.add(inst(pg, m.black, pm, { cast: false }));
  }

  // ---------- árvores de natal, cabeças de produção e bases ----------
  interior.add(xmasTreeInstances(trees.static.map(t => ({ ...t, y: FL }))));
  const movingTree = xmasTree({ tint: 0xf0ae1f }); movingTree.position.set(trees.A[0], FL, trees.A[1]); interior.add(movingTree);

  // ---------- cabine de teste (cinza, cobertura em lona) ----------
  const bx0 = -4, bx1 = 40, bz0 = 4.6, bz1 = 11.8, bh = 3.4, bzc = (bz0 + bz1) / 2;
  [bz0, bz1].forEach(z => IB.add(m.grey, gBox(bx1 - bx0, bh, 0.12, (bx0 + bx1) / 2, FL + bh / 2, z)));
  [bx0, bx1].forEach(x => IB.add(m.grey, gBox(0.12, bh, bz1 - bz0, x, FL + bh / 2, bzc)));
  for (let x = bx0; x < bx1 - 0.1; x += 4) {
    IB.add(m.fabric, gBeam([x, FL + bh + 0.3, bzc], [x + 2, FL + bh - 0.05, bzc], 0.03, bz1 - bz0 - 0.1), false);
    IB.add(m.fabric, gBeam([x + 2, FL + bh - 0.05, bzc], [x + 4, FL + bh + 0.3, bzc], 0.03, bz1 - bz0 - 0.1), false);
    IB.add(m.frame, gBox(0.1, 0.1, bz1 - bz0 + 0.2, x, FL + bh + 0.32, bzc), false);
    [bz0, bz1].forEach(z => IB.add(m.frame, gBeam([x, FL + bh, z], [x + 0.9, FL + bh + 0.8, z + (z === bz0 ? -0.6 : 0.6)], 0.06), false));
  }
  IB.add(m.frame, gBox(0.1, 0.1, bz1 - bz0 + 0.2, bx1, FL + bh + 0.32, bzc), false);
  [bz0, bz1].forEach(z => IB.add(m.frame, gBox(bx1 - bx0, 0.1, 0.1, (bx0 + bx1) / 2, FL + bh + 0.05, z), false));
  [[bx1 + 1.2, 6.2], [bx1 + 1.2, 8.4], [bx1 + 2.6, 7.3]].forEach(([x, z], i) => { IB.add(m.blue, gCyl(0.45, 0.45, 0.9, 12, x, FL + 0.55, z, 'x')); IB.add(m.steel, gBox(1.4, 0.15, 0.8, x, FL + 0.08, z), false); });
  IB.add(m.grey, gCyl(0.45, 0.45, 9, 12, bx1 - 3.5, FL + bh + 1.4, bzc, 'x'));

  // ---------- salas brancas, condensadoras, rede de incêndio, paletes ----------
  const room = (x0, x1, z0, z1, h, winFace) => {
    IB.add(m.white, gBox(x1 - x0, h, z1 - z0, (x0 + x1) / 2, FL + h / 2, (z0 + z1) / 2));
    const zf = winFace > 0 ? z1 + 0.02 : z0 - 0.02;
    for (let x = x0 + 1.4; x < x1 - 1.0; x += 2.6) { IB.add(m.glass, gBox(1.3, 0.9, 0.04, x, FL + h * 0.62, zf), false); IB.add(m.frame, gBox(1.45, 1.05, 0.03, x, FL + h * 0.62, zf - winFace * 0.01), false); }
    IB.add(m.steel, gBox(0.9, 2.1, 0.04, x1 - 0.8, FL + 1.05, zf), false);
    IB.add(m.frame, gBox(x1 - x0 + 0.1, 0.12, z1 - z0 + 0.1, (x0 + x1) / 2, FL + h + 0.06, (z0 + z1) / 2), false);
  };
  room(-70.6, -65.2, -12.8, -10.4, 2.7, 1); room(-65.0, -59.6, -12.8, -10.4, 2.7, 1);
  room(44, 66, 10.6, 12.8, 3.1, -1); room(-70.4, -64.4, 9.6, 12.8, 2.8, -1);
  {
    const ac = [];
    [-1, 1].forEach(s => { for (let i = 1; i < NB; i += 3) ac.push(M4(-hx + (i + 0.5) * bay, FL + 4.3, s * (hz - 0.68), s > 0 ? PI : 0)); });
    interior.add(inst(new THREE.BoxGeometry(1.9, 1.1, 0.8), m.white, ac, { cast: false }));
    interior.add(inst(new THREE.BoxGeometry(1.5, 0.75, 0.04).translate(0, 0, 0.41), m.black, ac, { cast: false }));
  }
  [-1, 1].forEach(s => {
    IB.add(m.red, gCyl(0.08, 0.08, L - 1, 8, 0, FL + 3.1, s * (hz - 0.85), 'x'), false);
    for (let i = 2; i < NB; i += 4) { IB.add(m.red, gCyl(0.06, 0.06, 3.1, 6, -hx + i * bay + 0.6, FL + 1.55, s * (hz - 0.85)), false); IB.add(m.red, gBox(0.7, 0.9, 0.25, -hx + i * bay + 1.3, FL + 1.3, s * (hz - 0.9)), false); }
  });
  {
    const r = K.rng(31), pal = [];
    [[-68, -8.6], [-68, -6.8], [-62, 13.2], [62, -13.0], [64, -13.0], [-50, 13.4], [30, 13.3], [20, -13.3], [5, 13.3], [-30, -13.3], [-20, 13.4], [52.2, 3.7]].forEach(([x, z]) => pal.push(M4(x + r() * 0.6, FL, z, r() * 0.3, 1, 0.6 + r() * 0.8, 1)));
    interior.add(inst(new THREE.BoxGeometry(1.2, 1.0, 1.0).translate(0, 0.5, 0), m.wood, pal, { cast: true }));
  }

  // ---------- ponte rolante (dupla viga, amarela) ----------
  const eot = eotCrane(2 * zI, RWU); interior.add(eot.group);
  // ---------- semipórticos 5 t (perna no trilho do corredor, outra ponta na viga laranja baixa) ----------
  const semiN = semiGantry(-1, 2.6, zRL, RWL, FL), semiS = semiGantry(1, 2.6, zRL, RWL, FL); interior.add(semiN.group, semiS.group);
  // ---------- empilhadeira e pessoas ----------
  const fork = forklift(); fork.position.y = FL; interior.add(fork);
  const crew = workers([
    [-36, FL, -2.9, 0.4], [-34.8, FL, -3.1, -2.2], [12, FL, 3.2, 1.2], [26, FL, -8.0, 2.4], [48, FL, 3.4, -0.6], [-12, FL, -12.6, 0.2],
    [-50, FL, 3.6, 2.8], [56, FL, 10.0, 3.6], [41, FL, 7.6, 1.6], [3, FL, -12.7, 1.0], [0, FL, 1.3, PI / 2], [0, FL, -1.3, -PI / 2],
  ]);
  interior.add(crew);

  SB.build(shell, { noEdges: false }); SD.build(shell); IB.build(interior);
  allNoEdges(interior);

  // ---------- luzes (2 refletores altos, sem sombra, sem decaimento; ligar só nas tomadas internas) ----------
  const lights = [-1, 1].map(s => {
    const sp = new THREE.SpotLight(0xfff4e4, 1.5, 0, 0.56, 0.55, 0);
    sp.position.set(s * hx / 2, 75, 0); sp.target.position.set(s * hx / 2, 0, 0); sp.castShadow = false; sp.visible = false;
    group.add(sp, sp.target); return sp;
  });

  // ---------- corte (telhado e parede alta do lado próximo) ----------
  function setCutaway(k) {
    k = clamp01(k);
    roofSegs.forEach(r => {
      const p = clamp01((k - 0.5 * r.o) / 0.5), e = ease(p), sc = 1 - smooth(range(p, 0.55, 1));
      r.g.position.set(r.p0.x, r.p0.y + 15 * e, r.p0.z + r.s * 9 * e);
      r.g.rotation.x = r.r0 + r.s * 0.9 * e; r.g.rotation.z = 0.25 * e * (r.o - 0.5);
      r.g.scale.setScalar(Math.max(1e-3, sc)); r.g.visible = sc > 0.002;
    });
    wallSegs.forEach(w => {
      if (w.s !== near) { w.g.visible = true; return; }
      const p = clamp01((k - 0.08 - 0.45 * w.o) / 0.47), e = ease(p), sc = 1 - smooth(range(p, 0.6, 1));
      w.g.rotation.x = w.s * 1.35 * e; w.g.scale.set(1, Math.max(1e-3, sc), 1); w.g.visible = sc > 0.002;
    });
  }

  // ---------- animação (função pura de t) ----------
  const A = trees.A, Bp = trees.B, HUP = 9.0, HENG = FL + XT_SIZE.slingTop, HCAR = 7.6;
  const jobX = [[0, A[0]], [6.4, A[0]], [11.4, Bp[0]], [20, Bp[0]]];
  const jobZ = [[0, A[1]], [4.6, A[1]], [6.4, 0], [11.4, 0], [13.2, Bp[1]], [17.6, Bp[1]], [19.6, Bp[1] * 0.5], [20, Bp[1] * 0.5]];
  const jobH = [[0, HUP], [2.2, HENG], [2.8, HENG], [4.6, HCAR], [13.2, HCAR], [15.0, HENG], [15.6, HENG], [17.6, HUP], [20, HUP]];
  function eotAt(t) {
    const T = wrap(t, 40), u = T < 20 ? T : 40 - T;   // ida (A→B) e volta (B→A) espelhada: laço contínuo
    return { x: track(u, jobX), z: track(u, jobZ), h: track(u, jobH), load: u > 2.5 && u < 15.3, atB: u >= 15.3 };
  }
  function animate(t) {
    const s = eotAt(t);
    eot.set(s.x, s.z, s.h);
    if (s.load) { movingTree.position.set(s.x, s.h - XT_SIZE.slingTop, s.z); eot.slings(true); }
    else { const P = s.atB ? Bp : A; movingTree.position.set(P[0], FL, P[1]); eot.slings(false); }
    semiN.set(28 + 11 * Math.sin(TAU * t / 36), -7.5 + 3.5 * Math.sin(TAU * t / 23 + 1), FL + 4.6 + 0.18 * Math.sin(TAU * t / 9));
    semiS.set(50 + 5 * Math.sin(TAU * t / 44 + 1.3), 7.0 + 2.5 * Math.sin(TAU * t / 29), FL + 4.25 + 0.35 * Math.sin(TAU * t / 11 + 0.5));
    const fx = 30 + 28 * Math.cos(TAU * t / 40); fork.position.set(fx, FL, -0.3); fork.rotation.y = 0;
    const w1 = 14 + 10 * Math.sin(TAU * t / 30), w2 = 20 - 12 * Math.sin(TAU * t / 34 + 2);
    crew.userData.set(10, w1, FL, 1.3, Math.cos(TAU * t / 30) > 0 ? PI / 2 : -PI / 2);
    crew.userData.set(11, w2, FL, -1.35, Math.cos(TAU * t / 34 + 2) < 0 ? PI / 2 : -PI / 2);
  }
  setCutaway(0); animate(0); setDoors(0, 0);

  // ---------- câmera interna sugerida (~10 s): entra pelo portão leste a 6 m, sobe pelo corredor e termina olhando o galpão ----------
  const cameraPath = [
    { t: 0.0, pos: [86, 6.0, 0.0], target: [40, 4.0, 0.0], fov: 46 },
    { t: 2.0, pos: [64, 6.2, 0.0], target: [30, 3.6, -1.5], fov: 48 },
    { t: 4.5, pos: [38, 7.0, 0.4], target: [8, 2.4, -4.0], fov: 50 },
    { t: 7.0, pos: [14, 8.0, 0.2], target: [-10, 1.2, -5.5], fov: 52 },
    { t: 10.0, pos: [-4, 8.3, 0.0], target: [-58, 4.0, 0.0], fov: 50 },
  ];
  return { group, interior, shell, setCutaway, setDoors, animate, cameraPath, lights, cranes: { eot, semiN, semiS }, trees: trees.static.length + 1 };
}

// textura das paredes internas (um vão de pórtico): painéis brancos, faixa de janelas alta e janelas baixas (emissivas)
function linerTextures(bay, FL, EAVE, winU, winL) {
  const W = 256, H = 512, H0 = EAVE - FL, px = x => x / bay * W, py = y => (1 - (y - FL) / H0) * H;
  const draw = (emis) => (c) => {
    c.fillStyle = emis ? '#000' : '#eef0f1'; c.fillRect(0, 0, W, H);
    if (!emis) {
      c.fillStyle = '#b9bdbf'; c.fillRect(0, py(FL + 1.2), W, H - py(FL + 1.2));
      c.strokeStyle = 'rgba(150,158,163,0.55)'; c.lineWidth = 1.5;
      for (let y = FL + 2.2; y < EAVE; y += 1.0) { c.beginPath(); c.moveTo(0, py(y)); c.lineTo(W, py(y)); c.stroke(); }
      const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(0,0,0,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, py(FL + 1.2));
    }
    const win = (x0, x1, y0, y1, nm) => {
      if (!emis) { c.fillStyle = '#f7f8f8'; c.fillRect(px(x0) - 4, py(y1) - 4, px(x1 - x0) + 8, py(y0) - py(y1) + 8); }
      const g = c.createLinearGradient(0, py(y1), 0, py(y0));
      g.addColorStop(0, emis ? '#dfeaf2' : '#d6e6f1'); g.addColorStop(1, emis ? '#b9cfdf' : '#bcd3e3');
      c.fillStyle = g; c.fillRect(px(x0), py(y1), px(x1 - x0), py(y0) - py(y1));
      c.fillStyle = emis ? '#000' : '#f2f4f5';
      for (let k = 1; k < nm; k++) c.fillRect(px(x0 + k * (x1 - x0) / nm) - 2, py(y1), 4, py(y0) - py(y1));
      c.fillRect(px(x0), py((y0 + y1) / 2) - 1.5, px(x1 - x0), 3);
    };
    win(0.45, bay - 0.45, winU[0], winU[1], 4);
    win(bay / 2 - 1.5, bay / 2 + 1.5, winL[0], winL[1], 2);
  };
  const map = canvasTex(W, H, draw(false)), emis = canvasTex(W, H, draw(true));
  [map, emis].forEach(t => { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; });
  return { map, emis };
}

// disposição das árvores no galpão principal (determinística)
function mainTreeLayout(hx, hz) {
  const r = K.rng(77), out = [], A = [-43.6, -5.6], B = [-25.0, 5.6];
  const tint = () => TREE_TINTS[(r() * TREE_TINTS.length) | 0];
  for (let k = 0; k < 18; k++) {                                  // norte: duas filas de XT ao longo do corredor
    const x = -56 + 6.2 * k;
    if (Math.abs(x - A[0]) > 0.1) out.push({ x, z: -5.6, rot: r() < 0.5 ? 0 : PI, variant: k >= 16 ? 'tubing' : 'xt', tint: tint() });
    if (k !== 9) out.push({ x, z: -10.4, rot: r() < 0.5 ? 0 : PI, variant: k === 0 || k === 13 ? 'base' : 'xt', tint: tint() });
  }
  for (let k = 0; k < 8; k++) {                                   // sul-oeste: XT junto ao corredor, cabeças e bases junto à parede
    const x = -56 + 6.2 * k;
    if (Math.abs(x - B[0]) > 0.1 && k !== 3) out.push({ x, z: 5.6, rot: r() < 0.5 ? 0 : PI, variant: 'xt', tint: tint() });
    out.push({ x: x + (r() - 0.5) * 0.6, z: 10.0, rot: r() * TAU, variant: k % 3 === 2 ? 'base' : 'tubing', tint: tint() });
  }
  [[44.5, 5.0], [49.5, 5.2], [54.5, 5.0], [44.8, 8.65], [59.5, 5.4]].forEach(([x, z]) => out.push({ x, z, rot: r() * TAU, variant: 'tubing', tint: tint() }));
  [[61, -5.6], [67, -5.6], [66, 6.0]].forEach(([x, z], i) => out.push({ x, z, rot: 0, variant: i === 2 ? 'base' : 'xt', tint: tint() }));
  return { static: out, A, B };
}

function mainFloorTexture(L, B, trees) {
  const W = 4096, H = 1024, sx = W / L, sz = H / B;
  return canvasTex(W, H, (c) => {
    const X = x => (x + L / 2) * sx, Z = z => (z + B / 2) * sz, r = K.rng(11);
    c.fillStyle = '#a3a6a5'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 7000; i++) { const v = 150 + r() * 80 | 0; c.fillStyle = `rgba(${v},${v},${v - 3},${(0.03 + r() * 0.05).toFixed(3)})`; c.beginPath(); c.ellipse(r() * W, r() * H, 6 + r() * 42, 4 + r() * 24, r() * 3, 0, TAU); c.fill(); }
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(70,70,70,${(0.02 + r() * 0.035).toFixed(3)})`; c.fillRect(r() * W, Z(-1.4 + r() * 2.8), 40 + r() * 160, 2 + r() * 3); }
    c.strokeStyle = 'rgba(95,98,98,0.35)'; c.lineWidth = 1.2;
    for (let x = -L / 2; x <= L / 2 + 0.01; x += L / 24) { c.beginPath(); c.moveTo(X(x), 0); c.lineTo(X(x), H); c.stroke(); }
    [-10, -5, 5, 10].forEach(z => { c.beginPath(); c.moveTo(0, Z(z)); c.lineTo(W, Z(z)); c.stroke(); });
    const hline = (x0, x1, z, w, col) => { c.fillStyle = col; c.fillRect(X(x0), Z(z) - w * sz / 2, (x1 - x0) * sx, w * sz); };
    const vline = (x, z0, z1, w, col) => { c.fillStyle = col; c.fillRect(X(x) - w * sx / 2, Z(z0), w * sx, (z1 - z0) * sz); };
    [-1, 1].forEach(s => { hline(-L / 2 + 6, L / 2 - 2, s * 1.75, 0.11, '#2f9a4c'); hline(-L / 2 + 6, L / 2 - 2, s * 3.0, 0.1, '#e9731f'); hline(-L / 2 + 1, L / 2 - 1, s * 2.6, 0.16, '#5d6266'); });
    for (let x = -60; x < 64; x += 12) {            // setas verdes no corredor, apontando para o portão do cais
      c.fillStyle = '#2f9a4c'; c.beginPath();
      c.moveTo(X(x - 0.7), Z(-0.12)); c.lineTo(X(x + 0.2), Z(-0.12)); c.lineTo(X(x + 0.2), Z(-0.38)); c.lineTo(X(x + 0.85), Z(0)); c.lineTo(X(x + 0.2), Z(0.38)); c.lineTo(X(x + 0.2), Z(0.12)); c.lineTo(X(x - 0.7), Z(0.12)); c.closePath(); c.fill();
    }
    c.strokeStyle = '#e9731f'; c.lineWidth = 0.09 * sz;
    [...trees.static, { x: trees.A[0], z: trees.A[1], variant: 'xt' }, { x: trees.B[0], z: trees.B[1], variant: 'xt' }].forEach(t => {
      const w = t.variant === 'xt' ? 5.7 : 4.5, d = t.variant === 'xt' ? 4.6 : 4.5;
      c.strokeRect(X(t.x - w / 2), Z(t.z - d / 2), w * sx, d * sz);
    });
    for (let x = -66; x <= 66; x += 6.0) { vline(x, -14.2, -3.2, 0.08, '#e9731f'); }
    c.setLineDash([0.5 * sx, 0.5 * sx]);                // faixa zebrada em volta da cabine de teste
    [[-5, 41, 3.9], [-5, 41, 12.5]].forEach(([x0, x1, z]) => { hline(x0, x1, z, 0.22, '#f2b90f'); c.strokeStyle = '#1d1d1d'; c.lineWidth = 0.22 * sz; c.beginPath(); c.moveTo(X(x0), Z(z)); c.lineTo(X(x1), Z(z)); c.stroke(); });
    c.setLineDash([]);
    [[-L / 2 + 0.3, -5.5], [L / 2 - 6, -5.5]].forEach(([x0]) => { c.fillStyle = 'rgba(242,185,15,0.9)'; c.fillRect(X(x0), Z(-5.5), 5.6 * sx, 0.2 * sz); c.fillRect(X(x0), Z(5.3), 5.6 * sx, 0.2 * sz); });
  });
}

// ponte rolante dupla viga: set(x, zTrolley, yHook)
function eotCrane(span, RWU) {
  const m = M(), g = new THREE.Group(), trolley = new THREE.Group(), hook = new THREE.Group(), B = new Batch();
  const yG = RWU + 0.12 + 0.88;   // centro das vigas
  [-1.05, 1.05].forEach(x => B.add(m.yellow, gBox(0.62, 1.2, span + 0.5, x, yG, 0)));
  [-1, 1].forEach(s => {
    B.add(m.yellow, gBox(5.6, 0.72, 0.8, 0, RWU + 0.48, s * span / 2));
    [-2.2, 2.2].forEach(x => B.add(m.black, gCyl(0.3, 0.3, 0.22, 12, x, RWU + 0.3, s * span / 2, 'z')));
    [-1, 1].forEach(e => B.add(m.black, gBox(0.3, 0.3, 0.32, e * 2.95, RWU + 0.5, s * span / 2)));
  });
  B.add(m.white, gBox(0.55, 0.85, 6.0, 1.75, yG, span / 2 - 5.5)); B.add(m.white, gBox(0.55, 0.85, 3.0, -1.75, yG, -span / 2 + 3.2));
  B.add(m.yellow, gBox(2.9, 0.08, span - 1, 0, yG + 0.64, 0), false);
  B.build(g);
  [-1, 1].forEach(s => { const d = brandDecal(6.5, 0.8); d.position.set(s * (1.05 + 0.315), yG, -s * 3.5); d.rotation.y = s * PI / 2; g.add(d); });
  [-1, 1].forEach(s => { const d = capDecal('200 T', 2.4, 0.8); d.position.set(s * (1.05 + 0.315), yG, -s * 8.45); d.rotation.y = s * PI / 2; g.add(d); });   // v5c: capacidade ao lado da marca
  // carro: estrutura, tambor e motores
  const TBt = new Batch(), yT = yG + 0.6;
  TBt.add(m.yellowDk, gBox(2.9, 0.42, 2.5, 0, yT + 0.21, 0)); TBt.add(m.steel, gCyl(0.36, 0.36, 1.7, 14, 0, yT + 0.2, -0.1, 'x'));
  TBt.add(m.black, gBox(0.6, 0.38, 0.5, 1.05, yT + 0.45, 0.8)); TBt.add(m.white, gBox(0.8, 0.4, 0.5, -1.0, yT + 0.45, 0.8));
  TBt.build(trolley); g.add(trolley);
  // cabos e moitão (no espaço do carro)
  const ropeTop = yG - 0.6, ropes = [];
  [[-0.22, -0.12], [0.22, -0.12], [-0.22, 0.12], [0.22, 0.12]].forEach(([x, z]) => { const r = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 5).translate(0, -0.5, 0), m.black, { cast: false }); r.position.set(x, ropeTop, z); trolley.add(r); ropes.push(r); });
  const HB = new Batch(); HB.add(m.yellow, gBox(0.75, 0.62, 0.42, 0, 0.62, 0)); HB.add(m.black, gCyl(0.3, 0.3, 0.46, 12, 0, 0.75, 0, 'z')); HB.add(m.black, gBox(0.14, 0.32, 0.14, 0, 0.16, 0)); HB.add(m.black, gBox(0.32, 0.1, 0.14, 0.09, 0.02, 0));
  HB.build(hook); trolley.add(hook);
  const sl = new THREE.Group(); hook.add(sl); sl.visible = false;
  const sm = K.mat(0x3d6fbf, { rough: 0.7 });
  [[2.3, 1.8], [2.3, -1.8], [-2.3, 1.8], [-2.3, -1.8]].forEach(([x, z]) => { const a = V(0, 0, 0), b = V(x, -XT_SIZE.slingTop + XT_SIZE.padeyeY, z); const s = mesh(gBeam([a.x, a.y, a.z], [b.x, b.y, b.z], 0.05), sm, { cast: false }); sl.add(s); });
  allNoEdges(g);
  return {
    group: g,
    set(x, z, yHook) { g.position.x = x; trolley.position.z = z; hook.position.y = yHook; const len = Math.max(0.05, ropeTop - (yHook + 0.93)); ropes.forEach(r => { r.scale.y = len; }); },
    slings(on) { sl.visible = on; },
  };
}
// semipórtico: perna no trilho do piso em z = side·zLeg; a outra ponta corre na viga laranja baixa (z = side·zRun)
function semiGantry(side, zLeg, zRun, RWL, FL) {
  const m = M(), g = new THREE.Group(), trolley = new THREE.Group(), hook = new THREE.Group(), B = new Batch();
  const z0 = side * zLeg, z1 = side * zRun, yg = RWL + 0.12 + 0.32, len = Math.abs(z1 - z0) + 0.8, zc = (z0 + z1) / 2;
  B.add(m.yellow, gBox(0.5, 0.62, len, 0, yg, zc));
  B.add(m.yellow, gBox(2.1, 0.4, 0.5, 0, RWL + 0.2, z1));
  [-0.7, 0.7].forEach(x => B.add(m.black, gCyl(0.16, 0.16, 0.14, 10, x, RWL + 0.08, z1, 'z')));
  B.add(m.yellow, gBox(0.34, yg - 0.31 - (FL + 0.5), 0.34, 0, (yg - 0.31 + FL + 0.5) / 2, z0));
  B.add(m.yellow, gBox(2.6, 0.45, 0.48, 0, FL + 0.27, z0));
  [-0.95, 0.95].forEach(x => B.add(m.black, gCyl(0.2, 0.2, 0.16, 10, x, FL + 0.2, z0, 'z')));
  B.add(m.yellow, gBeam([0, yg - 2.0, z0], [0, yg - 0.31, z0 + side * 1.9], 0.18));
  [-1, 1].forEach(x => B.add(m.yellow, gBeam([x * 1.2, FL + 0.5, z0], [0, FL + 2.6, z0], 0.14)));
  B.build(g);
  const d = brandDecal(3.6, 0.42); d.position.set(0.26, yg, zc); d.rotation.y = PI / 2; g.add(d);
  const TB = new Batch(); TB.add(m.yellowDk, gBox(0.8, 0.42, 0.7, 0, yg - 0.52, 0)); TB.add(m.black, gBox(0.3, 0.3, 0.3, 0.45, yg - 0.5, 0)); TB.build(trolley); g.add(trolley);
  const rope = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 5).translate(0, -0.5, 0), m.black, { cast: false }); rope.position.y = yg - 0.73; trolley.add(rope);
  const HB = new Batch(); HB.add(m.yellow, gBox(0.3, 0.32, 0.22, 0, 0.32, 0)); HB.add(m.black, gBox(0.08, 0.18, 0.08, 0, 0.08, 0)); HB.build(hook); trolley.add(hook);
  allNoEdges(g);
  const zmin = Math.min(z0, z1) + 0.6, zmax = Math.max(z0, z1) - 0.6;
  return {
    group: g,
    set(x, z, yHook) { g.position.x = x; trolley.position.z = Math.max(zmin, Math.min(zmax, z)); hook.position.y = yHook; rope.scale.y = Math.max(0.05, (yg - 0.73) - (yHook + 0.48)); },
  };
}

// ================================================================ GALPÃO 5.000 m² (projeto)
// 15 eixos × 3 linhas (A norte, alta, 14 m · B 13 m · C sul, 12 m), uma água com 5 %, pilares pré-moldados 40 × 60,
// vigas I-80, telhas Aluzinc, alvenaria até 3 m. Pórtico monoviga 50 t em trilhos no piso (linhas B e C, vão 18 m),
// 42 posições de ANM no piso 25 t/m² (B–C) e área de troca com 3 posições na expansão externa após o eixo 15.
export function warehouse5000(opts = {}) {
  const m = M();
  const L5 = opts.length ?? 123.3, B5 = 41.6, FL = 0.6, GND = 0.3;   // v5b: no O11 da planta o comprimento é 97,4 m (largura mantida)
  const axisN = [0, 8.5, 17.5, 26.5, 35.5, 44.5, 53.5, 62.5, 71.5, 80.5, 89.5, 98.5, 107.5, 116.5, 125];
  const SX = (L5 - 0.4) / 125, AX = axisN.map(n => -(L5 - 0.4) / 2 + n * SX);   // eixos ajustados à projeção do layout
  const ZL = { A: -20.5, B: 0, C: 20.5 }, HL = { A: 14, B: 13, C: 12 }, LINES = ['A', 'B', 'C'];
  const xW = AX[0] - 0.2, xE = AX[14] + 0.2, zN = -20.8, zS = 20.8, XEXP = AX[14] + 10;
  const beamTop = z => FL + 14.8 - (z - ZL.A) * (2 / 41), roofBot = z => beamTop(z) + 0.2;
  const RB = 1.25, RC = 19.25, SPAN = 18;
  const NSL = Math.max(2, Math.min(21, Math.floor((AX[14] - AX[0] - 7.4) / 5.74) + 1)), PSL = Math.min(6.8, (AX[14] - AX[0] - 7.4) / (NSL - 1));
  const slotX = Array.from({ length: NSL }, (_, k) => (k - (NSL - 1) / 2) * (NSL === 21 ? 5.74 : PSL));
  const near = opts.nearSide ?? -1;                     // lado do corte: −1 = fachada A (norte), +1 = fachada C
  const group = new THREE.Group(); group.name = 'galpao5000';
  const build = { p: 1, k: 0 }, items = [];           // items: { st:[a,b], i, n, w, f(e) }
  const stage = (st, i, n, w, f) => items.push({ st, i, n, w, f });
  const ST = { earth: [0, 0.1], found: [0.08, 0.22], slab: [0.2, 0.35], cols: [0.33, 0.5], ties: [0.47, 0.56], beams: [0.54, 0.65], purl: [0.63, 0.75], walls: [0.73, 0.88], roof: [0.86, 1.0] };

  // ---------- 1 · terreno (plataforma de terra compactada) ----------
  const earth = mesh(new THREE.BoxGeometry(L5 + 14, GND, B5 + 3).translate(4, GND / 2, 0), m.earth, { cast: false }); group.add(earth);
  stage(ST.earth, 0, 1, 1, e => { earth.visible = e > 0.001; earth.scale.y = Math.max(0.01, e); earth.position.y = -0.3 * (1 - e) - 0.32 * smooth(range(build.p, 0.93, 1.0)); });

  // ---------- 0 · área demarcada (v5c): antes da obra só a locação no chão — contorno, eixos a giz e piquetes ----------
  const delim = new THREE.Group(); delim.name = 'locacao'; group.add(delim);
  const delimLine = K.realize(new THREE.MeshBasicMaterial({ color: 0xf2c12e, transparent: true, opacity: 0.95, depthWrite: false }));   // só no lado realista da varredura
  const delimChalk = K.realize(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
  {
    const Y = 0.34, strip = (ax, az, bx, bz, w, mt) => { const L = Math.hypot(bx - ax, bz - az), p = new THREE.Mesh(new THREE.PlaneGeometry(L + w, w).rotateX(-PI / 2), mt); p.position.set((ax + bx) / 2, Y, (az + bz) / 2); p.rotation.y = -Math.atan2(bz - az, bx - ax); p.renderOrder = 4; p.userData.noEdges = true; delim.add(p); };
    const o = 0.5, poly = [[xW - o, zN - o], [xE + o, zN - o], [xE + o, -o], [XEXP + o, -o], [XEXP + o, zS + o], [xW - o, zS + o]];
    poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; strip(a[0], a[1], b[0], b[1], 0.45, delimLine); });
    AX.forEach(x => strip(x, zN, x, zS, 0.14, delimChalk));
    Object.values(ZL).forEach(z => strip(xW, z, xE, z, 0.14, delimChalk));
    const st = []; poly.forEach(([x, z]) => st.push(M4(x, 0.3, z)));
    for (let x = xW + 12; x < XEXP - 4; x += 12) [zN - o, zS + o].forEach(z => st.push(M4(x, 0.3, z)));
    const stakes = inst(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 8).translate(0, 0.6, 0), m.hazard, st, { cast: true }); delim.add(stakes);
  }

  // ---------- 2 · fundações: sapatas isoladas com cálice + vigas baldrame ----------
  const footG = merge([gBox(2.5, 0.6, 2.5, 0, 0.3, 0), gBox(1.25, 1.0, 1.45, 0, 1.1, 0)]), holeG = gBox(0.55, 0.03, 0.75, 0, 1.6, 0);
  const cols = []; for (let i = 0; i < 15; i++) LINES.forEach(l => cols.push({ i, l, x: AX[i], z: ZL[l], h: HL[l] }));
  const footIM = inst(footG, m.precast, cols.map(() => new THREE.Matrix4()), { cast: true }), holeIM = inst(holeG, m.socket, cols.map(() => new THREE.Matrix4()), { cast: false });
  footIM.frustumCulled = holeIM.frustumCulled = false; group.add(footIM, holeIM);
  const tieList = []; LINES.forEach(l => { for (let i = 0; i < 14; i++) tieList.push({ i, ci: i * 3 + LINES.indexOf(l), x: (AX[i] + AX[i + 1]) / 2, z: ZL[l], len: AX[i + 1] - AX[i] - 1.25 }); });
  const tieIM = inst(new THREE.BoxGeometry(1, 0.5, 0.2), m.precast, tieList.map(() => new THREE.Matrix4()), { cast: false }); tieIM.frustumCulled = false; group.add(tieIM);
  const footState = new Float32Array(cols.length * 2);
  cols.forEach((c, j) => {
    stage(ST.found, c.i, 15, 0.35, e => { footState[2 * j] = e; });
    stage(ST.slab, c.i, 15, 0.3, e => { footState[2 * j + 1] = e; });
  });

  // ---------- 3 · piso industrial (placas por vão) com trilhos embutidos ----------
  const floorTex = floor5000Texture(AX, xW, XEXP, zN, zS, RB, RC, slotX);
  const floorM = K.mat(0xffffff, { map: floorTex, rough: 0.55, metal: 0.0 });
  const slabFaces = [m.concrete, m.concrete, floorM, m.concrete, m.concrete, m.concrete];
  const slabG = (x0, x1, z0, z1) => {
    const g = new THREE.BoxGeometry(x1 - x0, FL - GND, z1 - z0).translate((x0 + x1) / 2, (FL - GND) / 2, (z0 + z1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - xW) / (XEXP - xW), 1 - (p.getZ(i) - zN) / (zS - zN));
    return g;
  };
  const slabs = [];
  for (let i = 0; i < 14; i++) slabs.push({ x0: i === 0 ? xW : AX[i], x1: i === 13 ? xE : AX[i + 1], z0: zN, z1: zS });
  slabs.push({ x0: xE, x1: XEXP, z0: 0, z1: zS });
  slabs.forEach((s, i) => {
    const sm = new THREE.Mesh(slabG(s.x0, s.x1, s.z0, s.z1), slabFaces); sm.receiveShadow = true; sm.castShadow = false; sm.userData.noEdges = true; sm.position.y = GND; group.add(sm);
    stage(ST.slab, i, 15, 0.3, e => { sm.visible = e > 0.001; sm.scale.y = Math.max(0.01, e); });
  });
  const rails = [RB, RC].map(z => { const r = mesh(new THREE.BoxGeometry(XEXP - xW - 0.2, 0.05, 0.14).translate((XEXP - xW - 0.2) / 2, 0, 0), m.rail, { cast: false }); r.position.set(xW + 0.1, FL + 0.012, z); group.add(r); return r; });
  stage(ST.slab, 0, 1, 1, e => rails.forEach(r => { r.visible = e > 0.02; r.scale.x = Math.max(0.001, smooth(range(e, 0.2, 1))); }));

  // ---------- 4 · pilares pré-moldados 40 × 60 (sobem eixo a eixo) ----------
  const colIM = inst(new THREE.BoxGeometry(0.4, 1, 0.6).translate(0, 0.5, 0), m.precast, cols.map(() => new THREE.Matrix4()), { cast: true, noEdges: false });
  const capIM = inst(new THREE.BoxGeometry(0.5, 0.35, 0.9).translate(0, -0.175, 0), m.precast, cols.map(() => new THREE.Matrix4()), { cast: false });
  colIM.frustumCulled = capIM.frustumCulled = false; group.add(colIM, capIM);
  const colState = new Float32Array(cols.length);
  cols.forEach((c, j) => stage(ST.cols, c.i + (c.l === 'B' ? 0.25 : c.l === 'C' ? 0.5 : 0), 15.5, 0.22, e => { colState[j] = e; }));

  // ---------- 5 · vigas de travamento e vigas de cobertura I-80 ----------
  const ties = [];
  LINES.forEach(l => { for (let i = 0; i < 14; i++) ties.push({ i, x: (AX[i] + AX[i + 1]) / 2, z: ZL[l], y: FL + HL[l] - 0.25, len: AX[i + 1] - AX[i] - 0.4, h: 0.5 }); });
  [['A', 7.0], ['C', 6.0]].forEach(([l, y]) => { for (let i = 0; i < 14; i++) ties.push({ i, x: (AX[i] + AX[i + 1]) / 2, z: ZL[l], y: FL + y, len: AX[i + 1] - AX[i] - 0.4, h: 0.45 }); });
  const tieTopIM = inst(new THREE.BoxGeometry(1, 1, 0.3), m.precast, ties.map(() => new THREE.Matrix4()), { cast: true, noEdges: false }); tieTopIM.frustumCulled = false; group.add(tieTopIM);
  const tieState = new Float32Array(ties.length);
  ties.forEach((t, j) => stage(ST.ties, t.i, 14, 0.3, e => { tieState[j] = e; }));
  const IG = merge([gBox(0.42, 0.04, 1, 0, 0.78, 0.5), gBox(0.42, 0.04, 1, 0, 0.02, 0.5), gBox(0.025, 0.72, 1, 0, 0.4, 0.5)]);  // I-80 de comprimento unitário (z)
  const beams = []; for (let i = 0; i < 15; i++) [['A', 'B'], ['B', 'C']].forEach(([a, b]) => beams.push({ i, za: ZL[a], zb: ZL[b], ya: FL + HL[a], yb: FL + HL[b] }));
  const beamIM = inst(IG, m.precast, beams.map(() => new THREE.Matrix4()), { cast: true, noEdges: false }); beamIM.frustumCulled = false; group.add(beamIM);
  const beamState = new Float32Array(beams.length);
  beams.forEach((b, j) => stage(ST.beams, b.i, 15, 0.3, e => { beamState[j] = e; }));

  // ---------- 6 · terças, calha e condutores ----------
  const purl = [];
  for (let z = ZL.A + 0.4; z < ZL.C; z += 1.72) purl.push(z);
  purl.push(ZL.C - 0.1);
  purl.forEach((z, j) => {
    const pm = mesh(new THREE.BoxGeometry(xE - xW + 0.6, 0.2, 0.08).translate((xE - xW + 0.6) / 2, 0.1, 0), m.truss, { cast: false }); pm.position.set(xW - 0.3, beamTop(z), z); group.add(pm);
    stage(ST.purl, j, purl.length, 0.4, e => { pm.visible = e > 0.002; pm.scale.x = Math.max(0.001, e); });
  });
  const gut = mesh(new THREE.BoxGeometry(xE - xW + 1, 0.45, 0.5).translate((xE - xW + 1) / 2, 0, 0), m.gutter, { cast: false }); gut.position.set(xW - 0.5, roofBot(zS) - 0.15, zS + 0.3); group.add(gut);
  stage(ST.purl, 0, 1, 1, e => { gut.visible = e > 0.002; gut.scale.x = Math.max(0.001, smooth(range(e, 0.3, 1))); });
  for (let i = 0; i < 15; i += 2) {
    const dp = mesh(new THREE.CylinderGeometry(0.11, 0.11, 1, 8).translate(0, -0.5, 0), m.gutter, { cast: false }); dp.position.set(AX[i] + 0.5, roofBot(zS) - 0.2, zS + 0.3); group.add(dp);
    const hgt = roofBot(zS) - 0.2 - GND;
    stage(ST.purl, i, 15, 0.3, e => { dp.visible = e > 0.002; dp.scale.y = Math.max(0.001, hgt * e); });
  }

  // ---------- 7 · fechamentos: alvenaria até 3 m + Aluzinc até a cobertura ----------
  const doorBaysA = { 2: 11.4, 7: 11.4, 11: 11.4 };
  const wallItems = [];   // { g (pivô), kind, facade, j }
  const addWall = (ax, az, bx, bz, kind, facade, j, yTopA, yTopB, order) => {
    const pv = new THREE.Group(), y0 = kind === 'mas' ? FL : (typeof kind === 'number' ? kind : FL + 3);
    const t = kind === 'mas' ? 0.25 : 0.07;
    const g = wallPiece(ax, az, bx, bz, 0, (kind === 'mas' ? FL + 3 : yTopA) - y0, (kind === 'mas' ? FL + 3 : yTopB) - y0, t);
    const msh = mesh(g, kind === 'mas' ? m.masonry : m.aluzinc, { cast: true, noEdges: false }); pv.add(msh);
    // pivô na base, na face externa
    const cx = (ax + bx) / 2, cz = (az + bz) / 2; pv.position.set(cx, y0, cz); msh.position.set(-cx, 0, -cz);
    group.add(pv);
    const it = { g: pv, kind: kind === 'mas' ? 'mas' : 'alu', facade, j, e: 1, c: 0 };
    wallItems.push(it);
    stage(ST.walls, (kind === 'mas' ? 0 : 16) + order + 1, 34, 0.12, e => { it.e = e; });
  };
  for (let j = 0; j < 14; j++) {
    const a = AX[j] + (j === 0 ? -0.2 : 0), b = AX[j + 1] + (j === 13 ? 0.2 : 0);
    // fachada A (norte): portões nos vãos 3–4, 8–9, 12–13
    if (doorBaysA[j]) addWall(a, zN - 0.04, b, zN - 0.04, FL + doorBaysA[j], 'A', j, roofBot(zN), roofBot(zN), j);
    else { addWall(AX[j] + 0.2, zN + 0.2, AX[j + 1] - 0.2, zN + 0.2, 'mas', 'A', j, 0, 0, j); addWall(a, zN - 0.04, b, zN - 0.04, 'alu', 'A', j, roofBot(zN), roofBot(zN), j); }
    // fachada C (sul)
    addWall(AX[j] + 0.2, zS - 0.2, AX[j + 1] - 0.2, zS - 0.2, 'mas', 'C', j, 0, 0, j + 0.5);
    addWall(a, zS + 0.04, b, zS + 0.04, 'alu', 'C', j, roofBot(zS), roofBot(zS), j + 0.5);
  }
  // oitões: eixo 1 aberto entre A e B (19,40 × 12,20 m); eixo 15 aberto entre B e C (19,40 × 11,20 m)
  [['W', xW - 0.04, AX[0]], ['E', xE + 0.04, AX[14]]].forEach(([f, xs, xm]) => {
    [[ZL.A, ZL.B], [ZL.B, ZL.C]].forEach(([z0, z1], h) => {
      const open = (f === 'W' && h === 0) || (f === 'E' && h === 1), ord = f === 'W' ? -1 + h * 0.5 : 14 + h * 0.5;
      const za = z0 + (z0 === ZL.A ? -0.3 : 0.3), zb = z1 + (z1 === ZL.C ? 0.3 : -0.3);
      if (open) addWall(xs, z0 === ZL.A ? zN : z0, xs, z1 === ZL.C ? zS : z1, FL + 12.2, f, h, roofBot(z0 === ZL.A ? zN : z0), roofBot(z1 === ZL.C ? zS : z1), ord);   // v5b: vão do pórtico livre (topo do pórtico 11,0 m)
      else { addWall(xm, za, xm, zb, 'mas', f, h, 0, 0, ord); addWall(xs, z0 === ZL.A ? zN : z0, xs, z1 === ZL.C ? zS : z1, 'alu', f, h, roofBot(z0 === ZL.A ? zN : z0), roofBot(z1 === ZL.C ? zS : z1), ord); }
    });
  });

  // ---------- 7b · portões de enrolar (v5b): 3 na fachada A, oitão oeste (A–B) e oitão leste (B–C, passagem do pórtico) ----------
  const doorList = [], doorOpen = { a: [0, 0, 0], w: 0, e: 1 };
  const addDoor = (key, k, cx, cz, w, H, alongX) => {
    const geo = alongX ? new THREE.BoxGeometry(w, H, 0.1) : new THREE.BoxGeometry(0.1, H, w);
    const c = mesh(geo.translate(0, -H / 2, 0), m.shutter, { cast: true, noEdges: true }); c.position.set(cx, FL + H, cz); group.add(c);
    const box = mesh(alongX ? new THREE.BoxGeometry(w + 0.4, 0.8, 0.75) : new THREE.BoxGeometry(0.75, 0.8, w + 0.4), m.shutter, { cast: true, noEdges: true });
    box.position.set(cx + (alongX ? 0 : (cx < 0 ? -0.3 : 0.3)), FL + H + 0.4, cz + (alongX ? -0.3 : 0)); group.add(box);
    doorList.push({ key, k, c, box });
  };
  [2, 7, 11].forEach((j, k) => addDoor('a', k, (AX[j] + AX[j + 1]) / 2, zN - 0.2, AX[j + 1] - AX[j] - 0.5, 11.4, true));
  addDoor('w', 0, xW - 0.2, (ZL.A + ZL.B) / 2, ZL.B - ZL.A - 0.7, 12.2, false);
  addDoor('e', 0, xE + 0.2, (ZL.B + ZL.C) / 2, ZL.C - ZL.B - 0.7, 12.2, false);

  // ---------- 8 · telhas Aluzinc por vão (com faixa translúcida) ----------
  const roofSegs = [], slopeA = Math.atan(2 / 41), rLen = (zS + 0.4 - (zN - 0.3)) / Math.cos(slopeA), SWs = 1.2;
  for (let j = 0; j < 14; j++) {
    const x0 = (j === 0 ? xW - 0.3 : AX[j]), x1 = (j === 13 ? xE + 0.3 : AX[j + 1]), xc = (x0 + x1) / 2, w = x1 - x0, half = (w - SWs) / 2;
    const pv = new THREE.Group(); pv.position.set(xc, roofBot(zN - 0.3) + 0.04, zN - 0.3); pv.rotation.x = slopeA;
    const body = new THREE.Group(); pv.add(body);
    [-1, 1].forEach(k => { const pm = mesh(new THREE.BoxGeometry(half, 0.08, rLen).translate(k * (SWs / 2 + half / 2), 0, rLen / 2), m.aluzinc, { cast: true, noEdges: false }); body.add(pm); });
    body.add(mesh(new THREE.BoxGeometry(SWs, 0.04, rLen - 0.2).translate(0, 0.01, rLen / 2), m.sky, { cast: false }));
    group.add(pv);
    const it = { g: pv, body, j, e: 1, o: (13 - j) / 13, p0: pv.position.clone() };
    roofSegs.push(it);
    stage(ST.roof, j, 14, 0.3, e => { it.e = e; });
  }

  // ---------- operação: ANM, pórtico, marcações, luminárias ----------
  const ops = new THREE.Group(); ops.name = 'operacao'; group.add(ops);
  const anmSlots = [...slotX.map(x => [x, 4.6]), ...slotX.map(x => [x, 15.9])];
  const exchangeSlots = [[AX[14] + 5.0, 4.6], [AX[14] + 5.0, 10.25], [AX[14] + 5.0, 15.9]];
  const DEST = opts.dest ?? 15, SRC = 1;                  // quadrante de destino (fila junto à fachada C) ← área de troca 2
  const r5 = K.rng(2024), occ = anmSlots.map((_, i) => i !== DEST && r5() < 0.6);
  const occupied = anmSlots.map((s, i) => occ[i]);
  ops.add(xmasTreeInstances(anmSlots.filter((_, i) => occ[i]).map(([x, z], i) => ({ x, z, y: FL, rot: PI / 2 + (i % 3 === 0 ? PI : 0), tint: TREE_TINTS[i % TREE_TINTS.length] }))));
  ops.add(xmasTreeInstances([{ x: exchangeSlots[0][0], z: exchangeSlots[0][1], y: FL, rot: PI / 2, tint: TREE_TINTS[3] }]));
  const floorTree = xmasTree({ tint: TREE_TINTS[1] }); floorTree.rotation.y = PI / 2; ops.add(floorTree);
  const gan = gantry5000(SPAN, !!opts.mirror); gan.group.position.set(0, FL, RB); ops.add(gan.group);
  {
    const lm = []; for (let j = 0; j < 14; j++) for (let z = -17; z <= 18; z += 7) lm.push(M4((AX[j] + AX[j + 1]) / 2, beamTop(z) - 0.25, z));
    ops.add(inst(new THREE.CylinderGeometry(0.22, 0.28, 0.18, 6), m.ledHouse, lm, { cast: false }));
    ops.add(inst(new THREE.CircleGeometry(0.23, 8).rotateX(PI / 2).translate(0, -0.095, 0), m.led, lm, { cast: false }));
  }
  { // marcos de proteção nos cantos da área de troca e portões
    const bm = []; [[XEXP - 0.3, 0.3], [XEXP - 0.3, zS - 0.3], [xE + 0.6, zS - 0.3]].forEach(([x, z]) => bm.push(M4(x, FL, z)));
    [2, 7, 11].forEach(j => [AX[j] + 0.6, AX[j + 1] - 0.6].forEach(x => bm.push(M4(x, GND, zN - 0.6))));
    ops.add(inst(new THREE.CylinderGeometry(0.12, 0.12, 1.1, 10).translate(0, 0.55, 0), m.hazard, bm, { cast: false }));
  }
  const crew = workers([[XEXP + 1.6, FL, 8.0, -PI / 2], [XEXP + 1.2, FL, 12.6, -2.0], [40, FL, -6, 0.6], [-10, FL, -3.5, 2.2]]); ops.add(crew);
  allNoEdges(ops);

  // ---------- luz interna (1 refletor alto, sem sombra) ----------
  const sp = new THREE.SpotLight(0xfff4e4, 1.4, 0, 0.62, 0.55, 0); sp.position.set(0, 95, 0); sp.target.position.set(0, 0, 0); sp.visible = false; group.add(sp, sp.target);
  const lights = [sp];

  // ---------- aplicação de construção + corte ----------
  const mtx = new THREE.Matrix4(), qX = new THREE.Quaternion(), pos = V(), scl = V(), Q0 = new THREE.Quaternion();
  function apply() {
    const p = build.p, k = build.k;
    items.forEach(it => { const loc = range(p, it.st[0], it.st[1]), s0 = (it.i / it.n) * (1 - it.w); it.f(smooth(range(loc, s0, s0 + it.w))); });
    cols.forEach((c, j) => {   // sapata: sobe até aparecer (topo do cálice 1,6 m acima do terreno) e afunda sob o piso
      const up = footState[2 * j], down = footState[2 * j + 1], y = GND - 2.2 * (1 - up) - 1.65 * down;
      mtx.compose(pos.set(c.x, y, c.z), Q0, scl.set(1, 1, 1)); footIM.setMatrixAt(j, mtx); holeIM.setMatrixAt(j, mtx);
      const ch = colState[j];
      mtx.compose(pos.set(c.x, FL, c.z), Q0, scl.set(1, Math.max(1e-3, c.h * ch), 1)); colIM.setMatrixAt(j, mtx);
      mtx.compose(pos.set(c.x, FL + c.h * ch, c.z), Q0, scl.setScalar(ch > 0.98 ? 1 : 1e-3)); capIM.setMatrixAt(j, mtx);
    });
    tieList.forEach((t, j) => { const ci = t.ci; const up = footState[2 * ci], down = footState[2 * ci + 1]; mtx.compose(pos.set(t.x, GND + 0.25 - 2.2 * (1 - up) - 1.0 * down, t.z), Q0, scl.set(t.len, 1, 1)); tieIM.setMatrixAt(j, mtx); });
    ties.forEach((t, j) => { const e = tieState[j]; mtx.compose(pos.set(t.x, t.y + 4 * (1 - e), t.z), Q0, scl.set(e > 0.001 ? t.len : 1e-3, t.h, 1)); tieTopIM.setMatrixAt(j, mtx); });
    beams.forEach((b, j) => {
      const e = beamState[j], ang = Math.atan2(b.ya - b.yb, b.zb - b.za), len = Math.hypot(b.zb - b.za, b.ya - b.yb);
      qX.setFromAxisAngle(UX, ang);
      mtx.compose(pos.set(AX[b.i], b.ya + 6 * (1 - e), b.za), qX, scl.set(1, 1, e > 0.001 ? len : 1e-3)); beamIM.setMatrixAt(j, mtx);
    });
    [footIM, holeIM, colIM, capIM, tieIM, tieTopIM, beamIM].forEach(im => { im.instanceMatrix.needsUpdate = true; });
    footIM.visible = holeIM.visible = tieIM.visible = p > ST.found[0] && p < ST.slab[1] + 0.01;
    colIM.visible = capIM.visible = p > ST.cols[0]; tieTopIM.visible = p > ST.ties[0]; beamIM.visible = p > ST.beams[0];
    // paredes: construção (escala vertical) + corte (rebate para fora no lado próximo)
    wallItems.forEach(w => {
      const isNear = (near < 0 && w.facade === 'A') || (near > 0 && w.facade === 'C');
      const o = w.facade === 'A' || w.facade === 'C' ? (13 - w.j) / 13 : (w.facade === 'E' ? 0 : 1);
      const c = isNear && w.kind === 'alu' ? clamp01((k - 0.08 - 0.45 * o) / 0.47) : 0, ec = ease(c), sc = 1 - smooth(range(c, 0.6, 1));
      w.g.scale.set(1, Math.max(1e-3, w.e * sc), 1);
      w.g.rotation.x = (w.facade === 'A' ? -1 : 1) * 1.35 * ec;
      w.g.visible = w.e > 0.001 && sc > 0.002;
    });
    roofSegs.forEach(r => {
      const c = clamp01((k - 0.5 * r.o) / 0.5), ec = ease(c), sc = 1 - smooth(range(c, 0.55, 1));
      r.body.scale.set(1, 1, Math.max(1e-3, r.e));
      r.g.position.set(r.p0.x, r.p0.y + 18 * ec, r.p0.z - 10 * ec);
      r.g.rotation.x = slopeA - 0.8 * ec; r.g.rotation.z = 0.2 * ec * (r.o - 0.5);
      r.g.scale.setScalar(Math.max(1e-3, sc)); r.g.visible = r.e > 0.001 && sc > 0.002;
    });
    ops.visible = p >= 0.999;
    const dv = 1 - smooth(range(p, 0.18, 0.36)); delim.visible = dv > 0.002; delimLine.opacity = 0.95 * dv; delimChalk.opacity = 0.5 * dv;
    const bw = smooth(range(p, 0.8, 0.9));
    doorList.forEach(d => {
      const o = d.key === 'a' ? doorOpen.a[d.k] : doorOpen[d.key], closed = (1 - smooth(clamp01(o))) * bw;
      d.c.scale.y = Math.max(1e-3, closed); d.c.visible = closed > 0.002;
      d.box.visible = bw > 0.01; d.box.scale.setScalar(Math.max(1e-3, bw));
    });
  }
  function setBuild(p) { build.p = clamp01(p); apply(); }
  function setDoors(o = {}) { if (o.a) doorOpen.a = o.a; if (o.w != null) doorOpen.w = o.w; if (o.e != null) doorOpen.e = o.e; apply(); }
  function setCutaway(k) { build.k = clamp01(k); apply(); }

  // ---------- operação animada: recebe uma ANM da área de troca e guarda no pátio 16; depois expede de volta ----------
  const XE_ = exchangeSlots[SRC][0], XS_ = anmSlots[DEST][0], TS_ = anmSlots[DEST][1] - RB, TL = exchangeSlots[SRC][1] - RB;
  const HUP = 8.3, HENG = XT_SIZE.slingTop, HCAR = 7.6;
  const jx = [[0, XE_], [3.6, XE_], [8.6, XS_], [18, XS_]];
  const jt = [[0, TL], [8.6, TL], [10.2, TS_], [14.0, TS_], [17.5, TL], [18, TL]];
  const jh = [[0, HUP], [1.6, HENG], [2.2, HENG], [3.6, HCAR], [10.2, HCAR], [11.8, HENG], [12.4, HENG], [14.0, HUP], [18, HUP]];
  function jobAt(t) { const T = wrap(t, 36), u = T < 18 ? T : 36 - T; return { x: track(u, jx), trolley: track(u, jt), hook: track(u, jh), load: u > 2.0 && u < 12.1 ? 1 : 0, atDest: u >= 12.1 }; }
  function animate(t) {
    const s = jobAt(t);
    gan.set(s);
    floorTree.visible = !s.load;
    const P = s.atDest ? anmSlots[DEST] : exchangeSlots[SRC]; floorTree.position.set(P[0], FL, P[1]);
    crew.userData.set(0, XEXP + 1.6, FL, 8.0 + 1.2 * Math.sin(TAU * t / 14), -PI / 2);
  }
  // ---------- quadrante de destino demarcado (v5b): contorno que se desenha e pulsa; trava em amarelo quando a ANM pousa ----------
  const markG = new THREE.Group(); markG.position.set(anmSlots[DEST][0], FL + 0.035, anmSlots[DEST][1]); ops.add(markG);
  const markM = new THREE.MeshBasicMaterial({ color: 0x9be15d, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
  const fillM = new THREE.MeshBasicMaterial({ color: 0x9be15d, transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  const MW = 5.6, MD = 6.5, BW = 0.42;
  const bars = [[0, -MD / 2, MW, true], [0, MD / 2, MW, true], [-MW / 2, 0, MD, false], [MW / 2, 0, MD, false]].map(([x, z, len, ax]) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(ax ? len : BW, ax ? BW : len).rotateX(-PI / 2), markM); b.position.set(x, 0.01, z); b.renderOrder = 6; markG.add(b); return { b, ax };
  });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(MW - BW, MD - BW).rotateX(-PI / 2), fillM); fill.renderOrder = 5; markG.add(fill);
  const cGreen = new THREE.Color(0x9be15d).multiplyScalar(2.4), cLock = new THREE.Color(0xf2b134).multiplyScalar(2.0);   // HDR: o contorno brilha no bloom
  function markSet(mk, lock, t) {
    markG.visible = mk > 0.002;
    bars.forEach(({ b }) => { b.scale.set(Math.max(1e-3, smooth(mk)), 1, 1); });
    const pulse = 0.5 + 0.5 * Math.sin(TAU * t * 1.6);
    markM.color.copy(cGreen).lerp(cLock, lock); fillM.color.copy(markM.color);
    markM.opacity = 0.95 * smooth(mk); fillM.color.multiplyScalar(0.35); fillM.opacity = smooth(mk) * (0.25 + 0.35 * pulse * (1 - lock) + 0.15 * lock);
  }
  // tarefa vinda do diretor (v5b): { x, trolley, hook, load, atDest, mark, lock, t }
  function setJob(s) {
    gan.set(s);
    floorTree.visible = !!s.atDest && !(s.load > 0.5);
    floorTree.position.set(anmSlots[DEST][0], FL, anmSlots[DEST][1]);
    markSet(s.mark ?? 0, s.lock ?? 0, s.t ?? 0);
    crew.userData.set(0, XEXP + 1.6, FL, 8.0 + 1.2 * Math.sin(TAU * (s.t ?? 0) / 14), -PI / 2);
  }

  setBuild(1); animate(0); markSet(0, 0, 0);

  const cameraPath = [
    { t: 0.0, pos: [40, FL + 4.5, -15.0], target: [XE_ - 2, FL + 5.0, 9.0], fov: 44 },
    { t: 3.0, pos: [45, FL + 6.2, -15.5], target: [60, FL + 4.5, 9.0], fov: 46 },
    { t: 6.0, pos: [36, FL + 7.6, -14.5], target: [47, FL + 4.0, 9.0], fov: 48 },
    { t: 8.6, pos: [22, FL + 8.4, -11.5], target: [XS_ + 1, FL + 3.4, 7.5], fov: 48 },
    { t: 10.0, pos: [19, FL + 8.6, -9.5], target: [XS_, FL + 2.6, 5.5], fov: 48 },
  ];
  return {
    group, setBuild, setCutaway, setDoors, setJob, animate, cameraPath, lights, anmSlots, exchangeSlots, occupied, floorTree, ops, dest: DEST,
    gantry: { set: (s) => gan.set(s), group: gan.group, span: SPAN, rails: [RB, RC], hookMax: 8.3, treeBaseOffset: XT_SIZE.slingTop },
    axes: AX, lines: ZL, floorY: FL,
  };
}

// pórtico rolante monoviga 50 t: origem no trilho B (z' = 0 … 18 até o trilho C), no piso
function gantry5000(SPAN, mirror = false) {
  const m = M(), g = new THREE.Group(), trolley = new THREE.Group(), hook = new THREE.Group(), B = new Batch();
  [0, SPAN].forEach(z => {
    B.add(m.yellow, gBox(7.2, 0.9, 0.75, 0, 0.78, z));
    [-2.8, -0.95, 0.95, 2.8].forEach(x => B.add(m.black, gCyl(0.33, 0.33, 0.3, 14, x, 0.36, z, 'z')));
    [-1, 1].forEach(s => B.add(m.black, gBox(0.3, 0.35, 0.45, s * 3.75, 0.8, z)));
    [-1, 1].forEach(s => B.add(m.yellow, gBeam([s * 3.0, 1.2, z], [s * 0.6, 9.15, z], 0.7, 0.6)));
    B.add(m.yellow, gBox(4.4, 0.4, 0.5, 0, 4.6, z));
    B.add(m.yellow, gBox(2.4, 0.4, 1.2, 0, 9.2, z));
    B.add(m.grey, gBox(0.6, 1.4, 0.9, 2.1, 2.4, z + (z === 0 ? -0.75 : 0.75)));
  });
  B.add(m.yellow, gBox(1.5, 1.6, SPAN + 1.6, 0, 10.2, SPAN / 2));
  B.add(m.black, gBox(0.18, 0.1, SPAN + 1.6, 0, 9.36, SPAN / 2), false);
  B.build(g);
  [-1, 1].forEach(s => { const d = brandDecal(8.5, 0.95); d.position.set(s * 0.76, 10.2, SPAN / 2); d.rotation.y = s * PI / 2; if (mirror) d.scale.x = -1; g.add(d); });
  [-1, 1].forEach(s => { const d = capDecal('100 T', 2.6, 0.95); d.position.set(s * 0.76, 10.2, SPAN / 2 - s * 6.0 * (mirror ? -1 : 1)); d.rotation.y = s * PI / 2; if (mirror) d.scale.x = -1; g.add(d); });   // v5c: capacidade ao lado da marca
  const TB = new Batch();
  TB.add(m.yellowDk, gBox(2.0, 0.45, 1.7, 0, 9.12, 0)); TB.add(m.black, gBox(0.55, 0.4, 0.5, 0.95, 9.05, 0.55)); TB.add(m.steel, gCyl(0.25, 0.25, 1.3, 12, 0, 9.1, -0.45, 'x'));
  TB.build(trolley); g.add(trolley);
  const ropes = [];
  [[-0.25, -0.15], [0.25, -0.15], [-0.25, 0.15], [0.25, 0.15]].forEach(([x, z]) => { const r = mesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 5).translate(0, -0.5, 0), m.black, { cast: false }); r.position.set(x, 8.9, z); trolley.add(r); ropes.push(r); });
  const HB = new Batch(); HB.add(m.yellow, gBox(0.95, 0.5, 0.5, 0, 0.42, 0)); HB.add(m.black, gCyl(0.32, 0.32, 0.54, 14, 0, 0.5, 0, 'z')); HB.add(m.black, gBox(0.16, 0.26, 0.16, 0, 0.1, 0)); HB.add(m.black, gBox(0.34, 0.1, 0.16, 0.1, 0.0, 0));
  HB.build(hook); trolley.add(hook);
  const load = new THREE.Group(); hook.add(load); load.visible = false;
  const sm = K.mat(0x3d6fbf, { rough: 0.7 });
  [[1.8, 2.3], [1.8, -2.3], [-1.8, 2.3], [-1.8, -2.3]].forEach(([x, z]) => load.add(mesh(gBeam([0, 0, 0], [x, -XT_SIZE.slingTop + XT_SIZE.padeyeY, z], 0.06), sm, { cast: false })));
  const tree = xmasTree({ tint: 0xf0ae1f }); tree.rotation.y = PI / 2; tree.position.y = -XT_SIZE.slingTop; load.add(tree);
  allNoEdges(g);
  const st = { x: 0, trolley: 9, hook: 8.3, load: 0 };
  function set(s = {}) {
    Object.assign(st, s);
    g.position.x = st.x; trolley.position.z = Math.max(0, Math.min(SPAN, st.trolley));
    const h = Math.max(0, Math.min(8.3, st.hook)); hook.position.y = h;
    ropes.forEach(r => { r.scale.y = Math.max(0.03, 8.9 - (h + 0.67)); });
    load.visible = st.load > 0.5;
  }
  set();
  return { group: g, set };
}

function floor5000Texture(AX, xW, xX, zN, zS, RB, RC, slotX) {
  const W = 4096, H = 1280, Lx = xX - xW, Lz = zS - zN, sx = W / Lx, sz = H / Lz;
  return canvasTex(W, H, (c) => {
    const X = x => (x - xW) * sx, Z = z => (z - zN) * sz, r = K.rng(19);
    c.fillStyle = '#94928b'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#8b8982'; c.fillRect(0, Z(0), W, H - Z(0));
    for (let i = 0; i < 6000; i++) { const v = 150 + r() * 70 | 0; c.fillStyle = `rgba(${v},${v - 1},${v - 5},${(0.03 + r() * 0.05).toFixed(3)})`; c.beginPath(); c.ellipse(r() * W, r() * H, 5 + r() * 36, 4 + r() * 22, r() * 3, 0, TAU); c.fill(); }
    c.strokeStyle = 'rgba(92,92,88,0.4)'; c.lineWidth = 1.3;
    AX.forEach(x => { c.beginPath(); c.moveTo(X(x), 0); c.lineTo(X(x), H); c.stroke(); });
    for (let z = zN + 4.6; z < zS; z += 4.6) { c.beginPath(); c.moveTo(0, Z(z)); c.lineTo(W, Z(z)); c.stroke(); }
    c.fillStyle = '#5b5f62'; [RB, RC].forEach(z => c.fillRect(0, Z(z) - 0.12 * sz, W, 0.24 * sz));
    c.strokeStyle = '#e8b819'; c.lineWidth = 0.12 * sz;
    slotX.forEach(x => [4.6, 15.9].forEach(z => c.strokeRect(X(x - 2.35), Z(z - 2.8), 4.7 * sx, 5.6 * sz)));
    c.setLineDash([1.0 * sx, 0.8 * sx]); c.lineWidth = 0.1 * sz;
    [7.55, 12.95].forEach(z => { c.beginPath(); c.moveTo(X(AX[0]), Z(z)); c.lineTo(X(xX), Z(z)); c.stroke(); });
    c.setLineDash([]);
    const ex = AX[14] + 5.0;
    [4.6, 10.25, 15.9].forEach(z => {
      c.save(); c.beginPath(); c.rect(X(ex - 2.6), Z(z - 2.82), 5.2 * sx, 5.64 * sz); c.clip();
      c.fillStyle = 'rgba(242,185,15,0.85)'; c.fillRect(X(ex - 2.6), Z(z - 2.82), 5.2 * sx, 5.64 * sz);
      c.fillStyle = 'rgba(25,25,25,0.85)'; for (let d = -10; d < 14; d += 1.2) { c.beginPath(); c.moveTo(X(ex - 2.6 + d), Z(z - 3)); c.lineTo(X(ex - 2.0 + d), Z(z - 3)); c.lineTo(X(ex - 2.0 + d - 6), Z(z + 3)); c.lineTo(X(ex - 2.6 + d - 6), Z(z + 3)); c.closePath(); c.fill(); }
      c.fillStyle = '#8b8982'; c.fillRect(X(ex - 2.25), Z(z - 2.5), 4.5 * sx, 5.0 * sz);
      c.restore();
    });
    c.fillStyle = '#2f9a4c'; c.fillRect(X(AX[0]), Z(-19.6), (AX[14] - AX[0]) * sx, 0.12 * sz);
  });
}
