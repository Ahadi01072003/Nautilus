// figure.js — pessoas v2 (Task 5): figura articulada de ~1,75 m com formas contínuas e fechadas — passa no portão de
// integridade (openEdges === 0, volume com sinal positivo = normais para fora), sem caixa de quina viva e sem rosto
// detalhado (cabeça é um ovoide liso: o EPI conta a história, não o rosto).
//   figure(o) — construtor de baixo nível dos personagens das cenas (people.js). Tronco por revolução (perfil de baixo
//     para cima: anti-horário no plano raio × altura), membros em segmentos rígidos de comprimento fixo presos às juntas:
//       setPose(o)      pélvis, inclinação do tronco, cabeça e pernas (IK de duas barras, polo do joelho, direção do pé)
//       setHands({l,r}) braços por IK até os pulsos (referencial da pessoa); grip = erro do IK (m)
//       pts             juntas atuais (hips, knees, ankles, head, headQ, torsoQ, pelvis, T(), HC(), dring)
//       body, head      grupos do tronco e da cabeça (para prender peças que acompanham a pose)
//     o: { suit: {top, bottom}, suitName, helmet: 'white'|'yellow'|'blue', head: 'helmet'|'welder'|'diver', gear: [...],
//          gauntlets, fins, bailout, goggles, fullFace, detectorInHand, bands, skin, pelvis, pitch, yaw, roll,
//          headPitch, headYaw, ankles: {l, r}, knees: {l, r}, foot: {l: {dir, up}}, elbows: {l, r} }
//   person({ ppe, seed }) — pessoa pronta por tipo de EPI ('weld'|'paint'|'inspect'|'diver'|'lookout'|'crew'):
//     { group, rig, pose(name, u), height }. Poses: 'idle' | 'walk' | 'work' (u = fase do ciclo, período 1) e
//     'kneel' | 'reach' | 'carry' | 'point' (u = progresso 0 → 1 a partir de 'idle').
// Pessoa olha para +z; a esquerda dela fica em +x; pés no plano y = 0 em pé. Determinístico (seed escolhe tom de pele e
// uma variação de ±2% na estatura).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as K from './kit.js';
import { hoseAlong } from './parts.js';
import { lib } from './materials.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const YUP = V(0, 1, 0);
export const BONE = { thigh: 0.40, shin: 0.37, upper: 0.29, fore: 0.25 };
// tronco: (raio, altura acima da pélvis), de baixo para cima; seção elíptica (profundidade = TORSO_Z × largura)
export const TORSO = [[0, -0.085], [0.1, -0.078], [0.152, -0.05], [0.166, 0.0], [0.162, 0.07], [0.152, 0.14], [0.156, 0.22], [0.17, 0.3],
  [0.183, 0.38], [0.19, 0.44], [0.185, 0.49], [0.16, 0.53], [0.105, 0.565], [0.06, 0.583], [0, 0.59]];
export const TORSO_Z = 0.64;
const SIDES = { l: 1, r: -1 };
const SKINS = [0x8a5a3c, 0xc08a64, 0x5e3b27, 0xa87250];

// ---------------------------------------------------------------- materiais (cache: kit + biblioteca v2)
let LIB = null; const L = () => (LIB ||= lib({}));
export const MAT = {
  orange: () => L().canvas(0xff6a00),
  navy: () => L().canvas(0x1f2f45),
  white: () => L().canvas(0xd6dad9),              // macacão descartável do pintor
  fr: () => K.mat(0x5e4634, { rough: 0.9 }),      // raspa antichama do soldador
  frPants: () => L().canvas(0x27313b),
  dry: () => K.mat(0x15181b, { rough: 0.55, metal: 0.05 }),
  dryPatch: () => K.mat(0x4a5157, { rough: 0.6 }),
  refl: () => K.mat(0xdfe3e6, { rough: 0.25, metal: 0.6, emissive: 0x555555, ei: 0.4 }),
  skin: (c = SKINS[0]) => K.mat(c, { rough: 0.62 }),
  boots: () => L().rubber(),
  gloves: () => K.mat(0x3b3f45, { rough: 0.9 }),
  leather: () => K.mat(0x8a6a44, { rough: 0.85 }),
  helmetWhite: () => L().hdpe(0xf3f3f3),
  helmetYellow: () => L().hdpe(0xf2c200),
  helmetBlue: () => L().hdpe(0x1f5fa8),
  dark: () => K.mat(0x1d2024, { rough: 0.5 }),
  rubber: () => K.mat(0x2b2e31, { rough: 0.8 }),
  glass: () => K.mat(0x1a2a30, { rough: 0.08, metal: 0.6 }),
  chrome: () => K.mat(0xc9ced2, { rough: 0.2, metal: 0.95 }),
  harness: () => K.mat(0xf2c200, { rough: 0.7 }),
  red: () => K.mat(0xc22a1f, { rough: 0.35, metal: 0.2 }),
  accent: () => K.mat(0xff6a1a, { rough: 0.5 }),
  filter: () => K.mat(0xb03068, { rough: 0.6 }),
  diveYellow: () => K.mat(0xf2b705, { rough: 0.3, metal: 0.1 }),
  vest: () => L().canvas(0xff7a00),
};

// ---------------------------------------------------------------- geometria fechada
const qFrom = (d) => new THREE.Quaternion().setFromUnitVectors(YUP, d.clone().normalize());
// sólido de revolução: perfil [[r, y], ...] anti-horário no plano r × y (de baixo para cima pelo lado de fora)
const lathe = (prof, seg = 16) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);
// anel de seção retangular (faixa, aba, colar)
const ring = (rIn, rOut, y0, y1, seg = 20) => lathe([[rIn, y0], [rOut, y0], [rOut, y1], [rIn, y1], [rIn, y0]], seg);
// membro: tronco de cone de y = 0 (raio r0) a y = len (raio r1) com calotas esféricas nas duas pontas
function limb(r0, r1, len, seg = 12) {
  const p = [];
  for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + (i / 4) * (Math.PI / 2); p.push([Math.cos(a) * r0, Math.sin(a) * r0]); }
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * (Math.PI / 2); p.push([Math.cos(a) * r1, len + Math.sin(a) * r1]); }
  p[0][0] = 0; p[p.length - 1][0] = 0;
  return lathe(p, seg);
}
const ellipsoid = (rx, ry, rz, ws = 16, hs = 12) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz);
function cylAt(r, a, b, seg = 12, r2 = r) {   // cilindro fechado entre dois pontos
  const d = b.clone().sub(a), len = d.length(), g = new THREE.CylinderGeometry(r2, r, Math.max(0.001, len), seg);
  g.applyQuaternion(qFrom(len > 1e-9 ? d : YUP)); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g;
}
function capsuleAt(r, a, b, seg = 10) {
  const d = b.clone().sub(a), len = d.length(), g = new THREE.CapsuleGeometry(r, Math.max(0.001, len), 3, seg);
  g.applyQuaternion(qFrom(len > 1e-9 ? d : YUP)); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g;
}
const rbox = (w, h, d, r, seg = 1) => new RoundedBoxGeometry(w, h, d, seg, Math.max(1e-4, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)));
const hose = (pts, r) => hoseAlong(pts, r, null).geometry;
// raio do tronco na altura y (perfil interpolado)
export function torsoR(y) {
  if (y <= TORSO[0][1]) return TORSO[0][0];
  for (let i = 1; i < TORSO.length; i++) if (y <= TORSO[i][1]) { const [r0, y0] = TORSO[i - 1], [r1, y1] = TORSO[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); }
  return 0;
}
// casca fechada que acompanha o tronco entre y0 e y1 (faixas refletivas, colete): dOut por fora, dIn por dentro
export function torsoShell(y0, y1, dOut, dIn = 0.006, n = 6, seg = 22) {
  const ys = Array.from({ length: n + 1 }, (_, i) => y0 + (y1 - y0) * i / n);
  const prof = [[Math.max(0.001, torsoR(y0) - dIn), y0], ...ys.map(y => [torsoR(y) + dOut, y]), ...ys.slice().reverse().map(y => [Math.max(0.001, torsoR(y) - dIn), y])];
  return lathe(prof, seg).scale(1, 1, TORSO_Z);
}
function merge(list) {
  const norm = list.filter(Boolean).map(g => {
    const h = g.index ? g.toNonIndexed() : g.clone();
    if (!h.attributes.normal) h.computeVertexNormals();
    if (!h.attributes.uv) h.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2));
    for (const a of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(a)) h.deleteAttribute(a);
    return h;
  });
  return norm.length ? mergeGeometries(norm, false) : null;
}
function mesh(g, m, name) { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = true; o.receiveShadow = true; o.userData.noEdges = true; o.userData.solid = true; return o; }

// IK de duas barras: raiz A, alvo C, comprimentos l1, l2, direção do joelho/cotovelo (pole)
export function ik(A, C, l1, l2, pole) {
  const d = C.clone().sub(A), len = d.length(), u = d.clone().divideScalar(Math.max(len, 1e-6));
  const Lc = THREE.MathUtils.clamp(len, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  const a = (l1 * l1 - l2 * l2 + Lc * Lc) / (2 * Lc), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const v = pole.clone().addScaledVector(u, -pole.dot(u)); if (v.lengthSq() < 1e-8) v.set(0, 0, 1); v.normalize();
  const B = A.clone().addScaledVector(u, a).addScaledVector(v, h), Cr = A.clone().addScaledVector(u, Lc);
  return { B, C: Cr, err: Cr.distanceTo(C) };
}

// ---------------------------------------------------------------- figura articulada
export function figure(o = {}) {
  const group = new THREE.Group(); group.userData.figure = true; if (o.actor) group.userData.actor = o.actor;   // portão "nada do nada" (spec §9.6)
  const body = new THREE.Group(); body.name = 'tronco'; group.add(body);
  const head = new THREE.Group(); head.name = 'cabeca'; head.position.set(0, 0.58, 0); body.add(head);
  const top = o.suit?.top || MAT.orange(), bottom = o.suit?.bottom || top, suitName = o.suitName || 'macacao';
  const diver = suitName === 'roupa-seca', bands = o.bands ?? !diver;
  const skin = MAT.skin(o.skin), gear = new Set(o.gear || []);
  // peças agrupadas por (suporte, nome, material) e fundidas numa malha cada; userData.types guarda os tipos de origem
  const bins = new Map();
  const add = (holder, name, mat, g) => {
    if (!g) return; const k = holder.uuid + '|' + name + '|' + mat.uuid;
    if (!bins.has(k)) bins.set(k, { holder, name, mat, list: [], types: new Set() });
    const b = bins.get(k); b.list.push(g); b.types.add(g.type);
  };
  const C = (x, y, z) => V(x, y + 0.11, z + 0.01);   // centro da cabeça no grupo da cabeça
  // ---- tronco (referencial da pélvis)
  add(body, suitName, top, lathe(TORSO, 26).scale(1, 1, TORSO_Z));
  [-1, 1].forEach(s => add(body, suitName, top, ellipsoid(0.066, 0.062, 0.06).translate(s * 0.198, 0.476, -0.01)));   // ombros
  add(body, suitName, bottom, capsuleAt(0.098, V(0.095, -0.03, 0), V(-0.095, -0.03, 0)));                          // quadril
  add(body, suitName, top, new THREE.TorusGeometry(0.07, 0.017, 8, 20).rotateX(Math.PI / 2).scale(1, 1, 0.86).translate(0, 0.566, 0.004));   // gola
  if (!diver) {
    add(body, suitName, MAT.dark(), torsoShell(0.075, 0.108, 0.009));                                              // cinto do macacão
    add(body, suitName, top, rbox(0.085, 0.095, 0.014, 0.005).translate(0.075, 0.355, torsoR(0.355) * TORSO_Z + 0.004));   // bolso do peito
  }
  if (bands) [0.15, 0.37].forEach(y => add(body, 'faixas', MAT.refl(), torsoShell(y - 0.024, y + 0.024, 0.009, 0.006, 2)));
  // ---- cabeça (ovoide liso, sem rosto detalhado) e pescoço
  add(head, 'pele', skin, cylAt(0.048, V(0, -0.04, 0), V(0, 0.085, 0.006), 12));
  add(head, 'pele', skin, ellipsoid(0.086, 0.108, 0.097, 18, 14).translate(...C(0, 0, 0).toArray()));
  add(head, 'pele', skin, ellipsoid(0.068, 0.052, 0.07, 14, 10).translate(...C(0, -0.058, 0.022).toArray()));   // queixo e mandíbula
  const hk = o.head || 'helmet';
  if (hk === 'helmet') {
    const hm = o.helmet === 'yellow' ? MAT.helmetYellow() : o.helmet === 'blue' ? MAT.helmetBlue() : MAT.helmetWhite();
    const dome = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; dome.push([Math.sin(a) * 0.104, Math.cos(a) * 0.096]); }   // dentro, do topo à borda
    for (let i = 8; i >= 0; i--) { const a = (i / 8) * Math.PI / 2; dome.push([Math.sin(a) * 0.118, Math.cos(a) * 0.109]); }   // fora, da borda ao topo
    dome[0][0] = 0; dome[dome.length - 1][0] = 0;
    add(head, 'capacete', hm, lathe(dome, 24).scale(1, 1, 1.1).translate(...C(0, 0.035, 0).toArray()));
    add(head, 'capacete', hm, ring(0.11, 0.137, -0.004, 0.008, 28).scale(1, 1, 1.13).translate(...C(0, 0.035, 0.018).toArray()));   // aba
    add(head, 'capacete', hm, ellipsoid(0.014, 0.012, 0.1, 10, 6).translate(...C(0, 0.141, 0).toArray()));                     // nervura
    add(head, 'capacete', MAT.dark(), hose([C(0.088, 0.03, 0.0), C(0.075, -0.07, 0.03), C(0, -0.118, 0.045), C(-0.075, -0.07, 0.03), C(-0.088, 0.03, 0.0)], 0.0045));   // jugular
  } else if (hk === 'welder') {
    add(head, 'capuz', MAT.fr(), ellipsoid(0.112, 0.118, 0.118, 16, 12).translate(...C(0, 0.012, -0.012).toArray()));
    add(head, 'mascara', MAT.dark(), ellipsoid(0.12, 0.148, 0.092, 18, 14).translate(...C(0, -0.012, 0.048).toArray()));
    add(head, 'mascara', MAT.dark(), new THREE.TorusGeometry(0.112, 0.012, 6, 22).rotateX(Math.PI / 2).translate(...C(0, 0.06, 0).toArray()));
  } else if (hk === 'diver') {
    const y = MAT.diveYellow();
    add(head, 'capacete-mergulho', y, ellipsoid(0.16, 0.17, 0.179, 20, 16).translate(...C(0, 0.02, 0.005).toArray()));
    add(head, 'capacete-mergulho', MAT.glass(), new THREE.CylinderGeometry(0.075, 0.075, 0.03, 22).rotateX(Math.PI / 2).translate(...C(0, 0, 0.168).toArray()));
    add(head, 'capacete-mergulho', MAT.chrome(), new THREE.TorusGeometry(0.08, 0.012, 8, 22).translate(...C(0, 0, 0.17).toArray()));
    add(head, 'capacete-mergulho', MAT.chrome(), rbox(0.06, 0.09, 0.1, 0.014).translate(...C(-0.165, 0, 0.02).toArray()));     // bloco lateral (gás)
    add(head, 'capacete-mergulho', MAT.dark(), new THREE.TorusGeometry(0.115, 0.035, 10, 22).rotateX(Math.PI / 2).translate(...C(0, -0.15, 0).toArray()));   // colar
    add(head, 'capacete-mergulho', MAT.chrome(), cylAt(0.018, C(0.13, -0.05, 0.08), C(0.17, -0.09, 0.12), 10));                // válvula de fluxo livre
  }
  // ---- EPI do rosto e do tronco
  if (gear.has('oculos')) {
    add(head, 'oculos', MAT.glass(), o.goggles ? rbox(0.15, 0.055, 0.035, 0.012).translate(...C(0, 0.025, 0.098).toArray()) : rbox(0.15, 0.035, 0.014, 0.006).translate(...C(0, 0.025, 0.1).toArray()));
    if (o.goggles) add(head, 'oculos', MAT.dark(), new THREE.TorusGeometry(0.106, 0.007, 5, 22).rotateX(Math.PI / 2).scale(1, 1, 1.1).translate(...C(0, 0.025, 0).toArray()));
  }
  if (gear.has('respirador')) {
    if (o.fullFace) {
      add(head, 'respirador', MAT.rubber(), rbox(0.16, 0.2, 0.06, 0.025).translate(...C(0, -0.015, 0.085).toArray()));
      add(head, 'respirador', MAT.glass(), rbox(0.13, 0.1, 0.02, 0.009).translate(...C(0, 0.02, 0.118).toArray()));
      add(head, 'respirador', MAT.filter(), cylAt(0.04, C(0, -0.075, 0.11), C(0, -0.1, 0.16), 16));
    } else {
      add(head, 'respirador', MAT.rubber(), rbox(0.09, 0.075, 0.06, 0.02).translate(...C(0, -0.05, 0.088).toArray()));
      [-1, 1].forEach(s => add(head, 'respirador', MAT.filter(), cylAt(0.028, C(s * 0.045, -0.06, 0.105), C(s * 0.075, -0.065, 0.12), 14)));
    }
  }
  if (gear.has('lanterna')) {
    add(head, 'lanterna', MAT.dark(), cylAt(0.02, C(0, 0.075, 0.12), C(0, 0.075, 0.15), 12));
    add(head, 'lanterna', K.realize(new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xfff1d0, emissiveIntensity: 2.2 })), cylAt(0.017, C(0, 0.075, 0.149), C(0, 0.075, 0.153), 14));
  }
  const thighs = {}, shins = {}, feet = {}, ups = {}, fores = {};
  for (const s of Object.keys(SIDES)) {
    thighs[s] = new THREE.Group(); shins[s] = new THREE.Group(); feet[s] = new THREE.Group(); ups[s] = new THREE.Group(); fores[s] = new THREE.Group();
    group.add(thighs[s], shins[s], feet[s], ups[s], fores[s]);
  }
  if (gear.has('cinto')) {   // cinto paraquedista: alças, peitoral, cintura, pernas e argola dorsal
    const hz = MAT.harness();
    [-1, 1].forEach(s => { add(body, 'cinto', hz, rbox(0.045, 0.5, 0.014, 0.006).translate(s * 0.085, 0.27, 0.118)); add(body, 'cinto', hz, rbox(0.045, 0.5, 0.014, 0.006).translate(s * 0.085, 0.3, -0.12)); });
    add(body, 'cinto', hz, rbox(0.2, 0.04, 0.014, 0.006).translate(0, 0.36, 0.124));
    add(body, 'cinto', hz, new THREE.TorusGeometry(0.168, 0.018, 6, 26).rotateX(Math.PI / 2).scale(1, 1, TORSO_Z).translate(0, 0.05, 0));
    for (const s of Object.keys(SIDES)) add(thighs[s], 'cinto', hz, new THREE.TorusGeometry(0.09, 0.016, 6, 18).rotateX(Math.PI / 2).translate(0, 0.07, 0));
    add(body, 'cinto', MAT.chrome(), new THREE.TorusGeometry(0.03, 0.007, 6, 14).translate(0, 0.42, -0.132));
  }
  if (gear.has('detector') && !o.detectorInHand) { add(body, 'detector', MAT.accent(), rbox(0.065, 0.11, 0.035, 0.01).translate(0, 0.35, 0.13)); add(body, 'detector', MAT.glass(), rbox(0.045, 0.035, 0.004, 0.0015).translate(0, 0.37, 0.149)); }
  if (gear.has('jaqueta-fr')) add(body, 'jaqueta-fr', MAT.leather(), rbox(0.3, 0.42, 0.02, 0.008).translate(0, 0.08, 0.125));   // avental de raspa
  if (gear.has('radio')) { add(body, 'radio', MAT.dark(), rbox(0.05, 0.09, 0.032, 0.008).translate(0.1, 0.4, 0.13)); add(body, 'radio', MAT.dark(), cylAt(0.005, V(0.112, 0.44, 0.13), V(0.112, 0.54, 0.13), 6)); }
  if (gear.has('colete')) add(body, 'colete', MAT.vest(), torsoShell(0.06, 0.5, 0.032, 0.004, 8));
  if (o.bailout) { add(body, 'cilindro', MAT.diveYellow(), lathe([[0, -0.25], [0.06, -0.248], [0.085, -0.22], [0.085, 0.2], [0.06, 0.245], [0, 0.25]], 18).translate(0, 0.3, -0.2)); add(body, 'cilindro', MAT.chrome(), cylAt(0.03, V(0, 0.54, -0.2), V(0, 0.6, -0.2), 10)); }
  // ---- pernas: coxa e canela (segmentos ao longo de +y a partir da junta), bota no referencial do pé (x lado, y cima, z frente)
  for (const s of Object.keys(SIDES)) {
    add(thighs[s], suitName, bottom, limb(0.085, 0.07, BONE.thigh, 14));
    add(shins[s], suitName, bottom, limb(0.066, 0.05, BONE.shin, 14));
    if (bands) [0.55, 0.75].forEach(t => { const r = 0.066 + (0.05 - 0.066) * t + 0.006; add(shins[s], 'faixas', MAT.refl(), ring(r - 0.012, r, BONE.shin * t - 0.022, BONE.shin * t + 0.022, 14)); });
    const bootName = diver ? 'roupa-seca' : 'botas', bootM = diver ? MAT.dry() : MAT.boots();
    add(feet[s], bootName, bootM, new THREE.CylinderGeometry(0.066, 0.068, 0.15, 16).translate(0, 0.0, 0));
    add(feet[s], bootName, bootM, rbox(0.112, 0.095, 0.26, 0.04, 2).translate(0, -0.07, 0.05));
    add(feet[s], bootName, bootM, rbox(0.122, 0.028, 0.278, 0.012, 2).translate(0, -0.106, 0.05));
    if (o.fins) add(feet[s], 'nadadeiras', MAT.dark(), rbox(0.2, 0.016, 0.55, 0.007).translate(0, -0.05, 0.36));
  }
  // ---- braços: braço e antebraço (segmentos ao longo de +y a partir do ombro / cotovelo), luva na ponta do antebraço
  for (const s of Object.keys(SIDES)) {
    add(ups[s], suitName, top, limb(0.058, 0.05, BONE.upper, 12));
    if (bands) add(ups[s], 'faixas', MAT.refl(), ring(0.048, 0.06, BONE.upper * 0.62 - 0.022, BONE.upper * 0.62 + 0.022, 14));
    add(fores[s], suitName, top, limb(0.05, 0.042, BONE.fore, 12));
    const gName = diver ? 'roupa-seca' : 'luvas', gM = o.gauntlets ? MAT.leather() : diver ? MAT.dry() : MAT.gloves();
    if (o.gauntlets) add(fores[s], gName, gM, limb(0.056, 0.054, 0.12, 12).translate(0, BONE.fore - 0.1, 0));
    add(fores[s], gName, gM, limb(0.046, 0.04, 0.075, 12).scale(1, 1, 0.68).translate(0, BONE.fore + 0.012, 0));                 // mão (luva)
    add(fores[s], gName, gM, capsuleAt(0.017, V(SIDES[s] * 0.032, BONE.fore + 0.02, 0.01), V(SIDES[s] * 0.05, BONE.fore + 0.07, 0.02), 8));   // polegar
  }
  for (const b of bins.values()) { const m = mesh(merge(b.list), b.mat, b.name); m.userData.types = [...b.types]; b.holder.add(m); }

  // ---- pose
  const P = V(), Rt = new THREE.Quaternion(), Rh = new THREE.Quaternion(), Hd = V();
  const poles = { l: V(0.6, -0.4, -0.7), r: V(-0.6, -0.4, -0.7) };
  const pts = { hips: {}, knees: {}, ankles: {}, head: Hd, headQ: Rh, torsoQ: Rt, pelvis: P,
    T: (x, y, z) => V(x, y, z).applyQuaternion(Rt).add(P), HC: (x, y, z) => V(x, y, z).applyQuaternion(Rh).add(Hd) };
  const vec = (a, d) => a ? (a.isVector3 ? a.clone() : V(...a)) : d;
  function setPose(p = {}) {
    P.copy(vec(p.pelvis, V(0, 0.905, 0)));
    Rt.setFromEuler(new THREE.Euler(p.pitch || 0, p.yaw || 0, p.roll || 0, 'YXZ'));
    body.position.copy(P); body.quaternion.copy(Rt);
    head.quaternion.setFromEuler(new THREE.Euler(p.headPitch || 0, p.headYaw || 0, 0, 'YXZ'));
    Rh.copy(Rt).multiply(head.quaternion); Hd.copy(pts.T(0, 0.58, 0)).add(V(0, 0.11, 0.01).applyQuaternion(Rh));
    for (const [s, sg] of Object.entries(SIDES)) {
      if (p.elbows?.[s]) poles[s].copy(vec(p.elbows[s]));
      const hip = pts.T(sg * 0.095, -0.03, 0), A = vec(p.ankles?.[s], V(sg * 0.11, 0.12, 0));
      const sol = ik(hip, A, BONE.thigh, BONE.shin, vec(p.knees?.[s], V(sg * 0.05, 0, 1)));
      pts.hips[s] = hip; pts.knees[s] = sol.B; pts.ankles[s] = sol.C;
      thighs[s].position.copy(hip); thighs[s].quaternion.copy(qFrom(sol.B.clone().sub(hip)));
      shins[s].position.copy(sol.B); shins[s].quaternion.copy(qFrom(sol.C.clone().sub(sol.B)));
      const f = vec(p.foot?.[s]?.dir, V(0, 0, 1)).normalize(), u0 = vec(p.foot?.[s]?.up, V(0, 1, 0));
      const up = u0.addScaledVector(f, -u0.dot(f)).normalize(), side = V().crossVectors(up, f);
      feet[s].position.copy(sol.C); feet[s].quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, f));
    }
    if (gear.has('cinto')) pts.dring = pts.T(0, 0.42, -0.14);
  }
  let grip = 0;
  const wrists = { l: V(), r: V() };
  function setHands(h) {   // h: { l, r } pulsos no referencial da pessoa
    grip = 0;
    for (const [s, sg] of Object.entries(SIDES)) {
      const W = h[s]; if (!W) continue;
      const S = pts.T(sg * 0.205, 0.485, -0.01), sol = ik(S, vec(W), BONE.upper, BONE.fore, poles[s]); grip = Math.max(grip, sol.err);
      ups[s].position.copy(S); ups[s].quaternion.copy(qFrom(sol.B.clone().sub(S)));
      fores[s].position.copy(sol.B); fores[s].quaternion.copy(qFrom(sol.C.clone().sub(sol.B))); wrists[s].copy(sol.C);
    }
  }
  setPose(o);
  setHands({ l: pts.T(0.23, -0.05, 0.03), r: pts.T(-0.23, -0.05, 0.03) });   // braços pendentes
  const arms = Object.fromEntries(Object.keys(SIDES).map(s => [s, { up: ups[s], fore: fores[s], pole: poles[s], wrist: wrists[s] }]));
  const legs = Object.fromEntries(Object.keys(SIDES).map(s => [s, { thigh: thighs[s], shin: shins[s], foot: feet[s] }]));
  return { group, body, head, pts, arms, legs, setPose, setHands, get grip() { return grip; } };
}

// ---------------------------------------------------------------- pessoa por EPI, com poses
const PPE = {
  weld: { suit: ['fr', 'frPants'], head: 'welder', gauntlets: true, gear: ['jaqueta-fr'] },
  paint: { suit: ['white'], helmet: 'white', gear: ['oculos', 'respirador', 'cinto'], goggles: true },
  inspect: { suit: ['navy'], helmet: 'white', gear: ['oculos', 'detector'] },
  diver: { suit: ['dry'], suitName: 'roupa-seca', head: 'diver', bailout: true, gear: ['cinto'] },
  lookout: { suit: ['orange'], helmet: 'yellow', gear: ['oculos', 'radio'] },
  crew: { suit: ['navy'], helmet: 'white', gear: ['colete'] },
  // Task 11: espaço confinado (máscara facial inteira, lanterna, detector de 4 gases, cinto com argola dorsal),
  // vigia da boca de visita (rádio e detector) e brigadista (roupa antichama com capacete)
  confined: { suit: ['navy'], helmet: 'white', gear: ['respirador', 'lanterna', 'detector', 'cinto'], fullFace: true },
  hatch: { suit: ['orange'], helmet: 'yellow', gear: ['radio', 'detector'] },
  brigade: { suit: ['fr', 'frPants'], helmet: 'yellow', gear: ['oculos'] },
};
export const PPE_TYPES = Object.freeze(Object.keys(PPE));
const IDLE = {
  pelvis: [0, 0.905, 0], pitch: 0, yaw: 0, roll: 0, headPitch: 0, headYaw: 0,
  ankles: { l: [0.11, 0.12, 0.01], r: [-0.11, 0.12, -0.01] }, knees: { l: [0.05, 0, 1], r: [-0.05, 0, 1] },
  foot: { l: { dir: [0.08, 0, 1], up: [0, 1, 0] }, r: { dir: [-0.08, 0, 1], up: [0, 1, 0] } },
  hands: { l: [0.23, 0.857, 0.035], r: [-0.23, 0.857, 0.035] }, elbows: { l: [0.6, -0.4, -0.7], r: [-0.6, -0.4, -0.7] },
};
const TAU = Math.PI * 2;
export const POSES = {
  idle: () => IDLE,
  // caminhada no lugar (o grupo é deslocado por quem usa): passo de 0,4 m, pé de balanço erguido, braços em oposição
  walk: (u) => {
    const ph = TAU * u, s = Math.sin(ph), c = Math.cos(ph);
    return { ...IDLE, pelvis: [0.012 * s, 0.892 + 0.011 * Math.cos(2 * ph), 0], pitch: 0.05, yaw: 0.06 * s,
      ankles: { l: [0.1, 0.12 + 0.075 * Math.max(0, c) ** 1.5, 0.2 * s], r: [-0.1, 0.12 + 0.075 * Math.max(0, -c) ** 1.5, -0.2 * s] },
      foot: { l: { dir: [0.06, -0.25 * Math.max(0, c) * s, 1], up: [0, 1, 0] }, r: { dir: [-0.06, 0.25 * Math.max(0, -c) * s, 1], up: [0, 1, 0] } },
      hands: { l: [0.22, 0.87 + 0.03 * Math.abs(s), -0.16 * s + 0.03], r: [-0.22, 0.87 + 0.03 * Math.abs(s), 0.16 * s + 0.03] } };
  },
  // trabalho de bancada: mãos à frente do peito com um vaivém curto, cabeça baixa olhando as mãos
  work: (u) => {
    const ph = TAU * u, s = Math.sin(ph), c = Math.cos(ph);
    return { ...IDLE, pitch: 0.12, headPitch: 0.38, ankles: { l: [0.13, 0.12, 0.04], r: [-0.13, 0.12, -0.06] },
      hands: { l: [0.12, 1.1 + 0.02 * s, 0.34], r: [-0.1 + 0.04 * s, 1.12 + 0.03 * c, 0.36] }, elbows: { l: [0.7, -0.5, -0.3], r: [-0.7, -0.5, -0.3] } };
  },
  // ajoelhado sobre o joelho direito, mão esquerda no joelho esquerdo, direita à frente, no chão de trabalho
  kneel: () => ({ ...IDLE, pelvis: [0, 0.5, -0.06], pitch: 0.35, headPitch: 0.25,
    ankles: { l: [0.16, 0.12, 0.42], r: [-0.12, 0.17, -0.4] }, knees: { l: [0.05, 1, 0.5], r: [0, -0.3, 1] },
    foot: { l: { dir: [0.05, 0, 1], up: [0, 1, 0] }, r: { dir: [0, -0.85, -0.5], up: [0, 0, 1] } },
    hands: { l: [0.18, 0.66, 0.36], r: [-0.14, 0.42, 0.55] }, elbows: { l: [0.7, -0.5, -0.3], r: [-0.8, -0.4, -0.2] } }),
  // alcançar acima da cabeça (válvula alta, cabo de guindaste), olhando para cima
  reach: () => ({ ...IDLE, pelvis: [0, 0.9, 0.02], pitch: -0.06, headPitch: -0.4, ankles: { l: [0.13, 0.12, 0.06], r: [-0.13, 0.12, -0.06] },
    hands: { l: [0.15, 1.84, 0.22], r: [-0.15, 1.85, 0.2] }, elbows: { l: [0.8, 0.2, -0.3], r: [-0.8, 0.2, -0.3] } }),
  // carregar uma caixa à frente da cintura, tronco levemente para trás
  carry: () => ({ ...IDLE, pelvis: [0, 0.895, -0.02], pitch: -0.05, headPitch: 0.1, ankles: { l: [0.13, 0.12, 0.03], r: [-0.13, 0.12, -0.03] },
    hands: { l: [0.19, 1.02, 0.32], r: [-0.19, 1.02, 0.32] }, elbows: { l: [0.7, -0.6, -0.2], r: [-0.7, -0.6, -0.2] } }),
  // apontar com o braço direito estendido, cabeça acompanhando
  point: () => ({ ...IDLE, yaw: -0.1, headYaw: -0.3, headPitch: -0.05, hands: { l: [0.23, 0.857, 0.035], r: [-0.36, 1.42, 0.5] }, elbows: { l: [0.6, -0.4, -0.7], r: [-0.4, -0.8, -0.2] } }),
  // gestos do sinaleiro de içamento (ASME B30.5; handling.js): içar = antebraço direito vertical, dedo para cima em círculos
  // pequenos; girar = braço direito estendido apontando; baixar = braço direito para baixo e para fora, dedo em círculos;
  // parar = os dois braços abertos na horizontal. Ombro a 1,39 m (pelve 0,905 + 0,485); alcance do braço 0,54 m.
  sigHoist: (u) => { const a = TAU * u; return { ...IDLE, headPitch: -0.32, ankles: { l: [0.14, 0.12, 0.03], r: [-0.14, 0.12, -0.03] },
    hands: { l: [0.23, 0.857, 0.035], r: [-0.27 + 0.035 * Math.cos(a), 1.86, 0.06 + 0.035 * Math.sin(a)] }, elbows: { l: [0.6, -0.4, -0.7], r: [-0.95, 0.05, 0.1] } }; },
  sigSwing: () => ({ ...IDLE, yaw: -0.08, headYaw: -0.55, headPitch: -0.1, ankles: { l: [0.14, 0.12, 0.03], r: [-0.14, 0.12, -0.03] },
    hands: { l: [0.23, 0.857, 0.035], r: [-0.72, 1.43, 0.14] }, elbows: { l: [0.6, -0.4, -0.7], r: [-0.3, -0.6, -0.3] } }),
  sigLower: (u) => { const a = TAU * u; return { ...IDLE, headPitch: 0.05, ankles: { l: [0.14, 0.12, 0.03], r: [-0.14, 0.12, -0.03] },
    hands: { l: [0.23, 0.857, 0.035], r: [-0.52 + 0.03 * Math.cos(a), 1.0, 0.14 + 0.03 * Math.sin(a)] }, elbows: { l: [0.6, -0.4, -0.7], r: [-0.8, 0.3, -0.2] } }; },
  sigStop: () => ({ ...IDLE, headPitch: -0.05, ankles: { l: [0.15, 0.12, 0.02], r: [-0.15, 0.12, -0.02] },
    hands: { l: [0.73, 1.41, 0.08], r: [-0.73, 1.41, 0.08] }, elbows: { l: [0.3, -0.6, -0.3], r: [-0.3, -0.6, -0.3] } }),
};
const CYCLIC = new Set(['idle', 'walk', 'work', 'sigHoist', 'sigLower']);
// mistura de duas poses (vetores por lerp, ângulos por lerp; direções do pé renormalizadas no setPose)
export function blend(a, b, w) {
  const mix = (x, y) => Array.isArray(x) ? x.map((v, i) => v + (y[i] - v) * w) : typeof x === 'number' ? x + (y - x) * w : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).map(k => [k, mix(x[k], y?.[k] ?? x[k])])) : x;
  return mix(a, b);
}
export function person({ ppe = 'crew', seed = 0, actor = null } = {}) {
  const cfg = PPE[ppe]; if (!cfg) throw new Error(`EPI desconhecido: ${ppe}`);
  const h = (n) => { const s = Math.sin((seed + 1) * 127.1 + n * 311.7) * 43758.5453; return s - Math.floor(s); };
  const rig = figure({ ...cfg, actor, suit: { top: MAT[cfg.suit[0]](), bottom: MAT[cfg.suit[1] || cfg.suit[0]]() }, skin: SKINS[Math.floor(h(1) * SKINS.length)] });
  const group = rig.group; group.name = 'pessoa-' + ppe;
  group.scale.setScalar(0.98 + 0.04 * h(2));
  const pose = (name = 'idle', u = 0) => {
    const f = POSES[name]; if (!f) throw new Error(`pose desconhecida: ${name}`);
    const p = CYCLIC.has(name) ? f(u) : blend(IDLE, f(1), THREE.MathUtils.clamp(u, 0, 1));
    rig.setPose(p); rig.setHands({ l: V(...p.hands.l), r: V(...p.hands.r) });
    return rig;
  };
  pose('idle');
  group.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(group, true);
  return { group, rig, pose, height: Math.round((bb.max.y - bb.min.y) * 1000) / 1000, ppe };
}

// vitrine (model_shot): os seis tipos de EPI lado a lado e as sete poses, de frente para +z
export function figureLineup() {
  const group = new THREE.Group();
  PPE_TYPES.forEach((k, i) => { const p = person({ ppe: k, seed: i }); p.group.position.set(-2.5 + i * 1.0, 0, 0.8); group.add(p.group); });
  Object.keys(POSES).forEach((n, i) => { const p = person({ ppe: 'crew', seed: 10 + i }); p.pose(n, CYCLIC.has(n) ? 0.25 : 1); p.group.position.set(-3 + i * 1.0, 0, -0.8); group.add(p.group); });
  return { group, update() {}, status: () => ({}) };
}
