// people.js — pessoas e manutenção externa (Task 8; spec 0:40–0:44 e 1:08–1:17).
//   • person(): figura de ~1,75 m montada por pose — pélvis, tronco inclinado, pernas e braços por IK de duas barras.
//     Corpo estático mesclado por material; braços em segmentos rígidos que seguem as mãos (ferramentas animadas sem
//     refazer geometria). Cada peça de EPI é uma malha com nome (capacete, mascara, respirador, cinto, detector...).
//   • 1.1 solda no convés de ré, bombordo: soldador ajoelhado com máscara, cordão avançando na chapa nova da borda falsa,
//     faíscas e luz do arco; vigia de fogo com extintor, manta, etiqueta de PT e zona de trabalho a quente (safety['1.1']).
//     A cena é sempre real no raio-X (userData.xraySkip): a peça em reparo se destaca no navio translúcido.
//   • 2.3/2.1 plataforma elevatória de lança no cais: pintor com cinto e talabarte preso ao cesto, pistola airless com névoa
//     (primer cinza no tratamento, tinta azul na pintura) acompanhando as frentes do costado (s.hullCoat; vessels.js).
//   • 2.4 convés: piso, base, escada e defensa passam de gastos a recuperados em sequência (varredura com linha neon).
//   • 6.2 técnico de espaço confinado e vigia de escotilha nas vagas do tanque (interior.js), no lugar dos bonecos do kit.
//   • mergulhador com capacete comercial e umbilical (a Task 9 posiciona e anima; fica oculto aqui).
// Coordenadas: as cenas do navio ficam no grupo do navio (x = proa, y = cima, z = boreste); a plataforma fica no mundo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as K from './kit.js';
import * as fx from './fx.js';
import { SPOTS, BERTH, QUAY, COAT, shipToWorld, toShipLocal, stateAt } from './director.js';
import { rel, beat } from './timeline.js';
import { parcelDosReis } from './vessels.js';
import { interior as interiorModule } from './interior.js';
import { xray as xrayModule } from './xray.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const YUP = V(0, 1, 0);
const ACCENT = 0xff6a1a;
const r3 = (v) => Math.round(v * 1000) / 1000;
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- geometria
function merge(list) {
  const norm = list.filter(Boolean).map(g => { let h = g.index ? g.toNonIndexed() : g; if (!h.attributes.normal) h.computeVertexNormals(); if (!h.attributes.uv) h.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2)); ['color', 'uv1', 'uv2'].forEach(a => h.deleteAttribute(a)); return h; });
  return norm.length ? mergeGeometries(norm, false) : null;
}
const qFrom = (d) => new THREE.Quaternion().setFromUnitVectors(YUP, d.clone().normalize());
function capsule(r, a, b, seg = 8) {   // cápsula entre dois pontos
  const d = b.clone().sub(a), L = d.length(), g = new THREE.CapsuleGeometry(r, Math.max(0.001, L), 2, seg);
  g.applyQuaternion(qFrom(L > 1e-6 ? d : YUP)); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g;
}
function cylAt(r, a, b, seg = 10, open = false, r2 = r) {   // cilindro entre dois pontos
  const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(r2, r, Math.max(0.001, L), seg, 1, open);
  g.applyQuaternion(qFrom(d)); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g;
}
const boxAt = (w, h, d, p, q = null) => { const g = new THREE.BoxGeometry(w, h, d); if (q) g.applyQuaternion(q); g.translate(p.x, p.y, p.z); return g; };
const tube = (pts, r, seg = 24, rad = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : V(...p))), seg, r, rad, false);
function mesh(g, m, name, cast = true) { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = true; o.userData.noEdges = true; return o; }

// IK de duas barras: raiz A, alvo C, comprimentos l1, l2, direção do joelho/cotovelo (pole)
function ik(A, C, l1, l2, pole) {
  const d = C.clone().sub(A), L = d.length(), u = d.clone().divideScalar(Math.max(L, 1e-6));
  const Lc = THREE.MathUtils.clamp(L, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  const a = (l1 * l1 - l2 * l2 + Lc * Lc) / (2 * Lc), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const v = pole.clone().addScaledVector(u, -pole.dot(u)); if (v.lengthSq() < 1e-8) v.set(0, 0, 1); v.normalize();
  const B = A.clone().addScaledVector(u, a).addScaledVector(v, h), Cr = A.clone().addScaledVector(u, Lc);
  return { B, C: Cr, err: Cr.distanceTo(C) };
}

// ---------------------------------------------------------------- materiais (cache do kit)
const MAT = {
  orange: () => K.mat(0xff6a00, { rough: 0.75, emissive: 0x331100, ei: 0.4 }),
  navy: () => K.mat(0x1f2f45, { rough: 0.85 }),
  fr: () => K.mat(0x5e4634, { rough: 0.9 }),            // couro/lona antichama do soldador
  frPants: () => K.mat(0x27313b, { rough: 0.9 }),
  white: () => K.mat(0xd6dad9, { rough: 0.85 }),         // macacão descartável do pintor
  dry: () => K.mat(0x15181b, { rough: 0.55, metal: 0.05 }),
  dryPatch: () => K.mat(0x4a5157, { rough: 0.6 }),
  refl: () => K.mat(0xdfe3e6, { rough: 0.25, metal: 0.6, emissive: 0x555555, ei: 0.4 }),
  skin: () => K.mat(0x8a5a3c, { rough: 0.7 }),
  boots: () => K.mat(0x1b1c1e, { rough: 0.8 }),
  gloves: () => K.mat(0x3b3f45, { rough: 0.9 }),
  leather: () => K.mat(0x8a6a44, { rough: 0.85 }),
  helmetWhite: () => K.mat(0xf3f3f3, { rough: 0.35 }),
  helmetYellow: () => K.mat(0xf2c200, { rough: 0.35 }),
  helmetBlue: () => K.mat(0x1f5fa8, { rough: 0.35 }),
  dark: () => K.mat(0x1d2024, { rough: 0.5 }),
  rubber: () => K.mat(0x2b2e31, { rough: 0.8 }),
  glass: () => K.mat(0x1a2a30, { rough: 0.08, metal: 0.6 }),
  chrome: () => K.mat(0xc9ced2, { rough: 0.2, metal: 0.95 }),
  harness: () => K.mat(0xf2c200, { rough: 0.7 }),
  red: () => K.mat(0xc22a1f, { rough: 0.35, metal: 0.2 }),
  accent: () => K.mat(ACCENT, { rough: 0.5 }),
  filter: () => K.mat(0xb03068, { rough: 0.6 }),
  diveYellow: () => K.mat(0xf2b705, { rough: 0.3, metal: 0.1 }),
};

// ---------------------------------------------------------------- pessoa
const BONE = { thigh: 0.40, shin: 0.37, upper: 0.29, fore: 0.25 };
const TORSO = [[0.001, 0.82], [0.15, 0.84], [0.175, 0.93], [0.158, 1.03], [0.17, 1.16], [0.19, 1.29], [0.2, 1.38], [0.165, 1.45], [0.065, 1.49], [0.001, 1.5]];
const SIDES = { l: 1, r: -1 };   // pessoa olha para +z: a esquerda dela fica em +x
// o: { suit: {top, bottom}, suitName, helmet: 'white'|'yellow'|'blue'|null, head: 'helmet'|'welder'|'diver', gear: [...],
//      pelvis, pitch, yaw, headPitch, headYaw, ankles: {l, r}, knees: {l, r}, foot: {l: {dir, up}}, elbows: {l, r}, gauntlets }
function person(o) {
  const group = new THREE.Group(), parts = new Map();
  const add = (name, mat, g) => { if (!g) return; const k = name + '|' + mat.uuid; if (!parts.has(k)) parts.set(k, { name, mat, list: [] }); parts.get(k).list.push(g); };
  const top = o.suit?.top || MAT.orange(), bottom = o.suit?.bottom || top, suitName = o.suitName || 'macacao';
  const P = V(...(o.pelvis || [0, 0.905, 0]));
  const Rt = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.pitch || 0, o.yaw || 0, o.roll || 0, 'YXZ'));
  const Rh = Rt.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.headPitch || 0, o.headYaw || 0, 0, 'YXZ')));
  const T = (x, y, z) => V(x, y, z).applyQuaternion(Rt).add(P);          // ponto no referencial do tronco
  const Hd = V(), HC = (x, y, z) => V(x, y, z).applyQuaternion(Rh).add(Hd);   // ponto no referencial da cabeça
  const onTorso = (g) => g.applyQuaternion(Rt).translate(P.x, P.y, P.z);
  const onHead = (g) => g.applyQuaternion(Rh).translate(Hd.x, Hd.y, Hd.z);
  // tronco (perfil do worker do kit), quadril e faixas refletivas
  const lath = (prof, seg = 14) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  add(suitName, top, onTorso(lath(TORSO.map(([r, y]) => [r, y - 0.9]).reverse()).scale(1, 1, 0.62)));
  [0.14, 0.37].forEach(y => add('faixas', MAT.refl(), onTorso(new THREE.CylinderGeometry(0.168 + y * 0.07, 0.168 + y * 0.07, 0.05, 14, 1, true).scale(1, 1, 0.63).translate(0, y, 0))));
  const hips = { l: P.clone().add(V(0.095, -0.02, 0)), r: P.clone().add(V(-0.095, -0.02, 0)) };
  add(suitName, bottom, capsule(0.105, hips.l, hips.r));
  // pernas por IK e botas
  const knees = {}, ankles = {};
  for (const [s, sg] of Object.entries(SIDES)) {
    const A = V(...(o.ankles?.[s] || [sg * 0.11, 0.12, 0])), sol = ik(hips[s], A, BONE.thigh, BONE.shin, V(...(o.knees?.[s] || [sg * 0.05, 0, 1])));
    knees[s] = sol.B; ankles[s] = sol.C;
    add(suitName, bottom, capsule(0.083, hips[s], sol.B)); add(suitName, bottom, capsule(0.064, sol.B, sol.C));
    const sd = sol.C.clone().sub(sol.B).normalize();
    [0.55, 0.75].forEach(t => { const c = sol.B.clone().lerp(sol.C, t); add('faixas', MAT.refl(), new THREE.CylinderGeometry(0.068, 0.068, 0.045, 8, 1, true).applyQuaternion(qFrom(sd)).translate(c.x, c.y, c.z)); });
    const f = V(...(o.foot?.[s]?.dir || [0, 0, 1])).normalize(), u0 = V(...(o.foot?.[s]?.up || [0, 1, 0]));
    const up = u0.addScaledVector(f, -u0.dot(f)).normalize(), side = V().crossVectors(up, f);
    const Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, f));
    const c = sol.C.clone().addScaledVector(up, -0.065).addScaledVector(f, 0.045);
    if (o.fins) { add('nadadeiras', MAT.dark(), new THREE.BoxGeometry(0.2, 0.015, 0.55).translate(0, -0.05, 0.36).applyQuaternion(Q).translate(c.x, c.y, c.z)); }
    add(o.fins ? 'roupa-seca' : 'botas', o.fins ? MAT.dry() : MAT.boots(), new RoundedBoxGeometry(0.12, 0.11, 0.27, 1, 0.04).applyQuaternion(Q).translate(c.x, c.y, c.z));
  }
  // pescoço e cabeça
  Hd.copy(T(0, 0.58, 0)).add(V(0, 0.11, 0.01).applyQuaternion(Rh));
  add('pele', MAT.skin(), cylAt(0.05, T(0, 0.55, 0), HC(0, -0.06, 0), 8));
  add('pele', MAT.skin(), onHead(new THREE.SphereGeometry(0.1, 12, 9).scale(0.88, 1.1, 0.98)));
  const head = o.head || 'helmet';
  if (head === 'helmet') {
    const hm = o.helmet === 'yellow' ? MAT.helmetYellow() : o.helmet === 'blue' ? MAT.helmetBlue() : MAT.helmetWhite();
    add('capacete', hm, onHead(new THREE.SphereGeometry(0.118, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.92, 1.1).translate(0, 0.035, 0)));
    add('capacete', hm, onHead(new THREE.CylinderGeometry(0.13, 0.135, 0.015, 14).scale(1, 1, 1.12).translate(0, 0.035, 0.018)));
    add('capacete', MAT.dark(), onHead(new THREE.TorusGeometry(0.1, 0.006, 4, 16, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI).scale(0.95, 1.1, 1).translate(0, -0.005, 0)));   // jugular
  } else if (head === 'welder') {
    add('capuz', MAT.fr(), onHead(new THREE.SphereGeometry(0.112, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(1, 1.05, 1.05).translate(0, 0.01, -0.005)));
    add('mascara', MAT.dark(), onHead(new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI, 0.18 * Math.PI, 0.72 * Math.PI).scale(1.0, 1.18, 0.92).translate(0, -0.012, 0.02)));
    add('mascara', MAT.dark(), onHead(new THREE.TorusGeometry(0.112, 0.012, 5, 20).rotateX(Math.PI / 2).translate(0, 0.06, 0)));
  } else if (head === 'diver') {
    const y = MAT.diveYellow();
    add('capacete-mergulho', y, onHead(new THREE.SphereGeometry(0.16, 18, 14).scale(1.0, 1.06, 1.12).translate(0, 0.02, 0.005)));
    add('capacete-mergulho', MAT.glass(), onHead(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 20).rotateX(Math.PI / 2).translate(0, 0.0, 0.168)));
    add('capacete-mergulho', MAT.chrome(), onHead(new THREE.TorusGeometry(0.08, 0.012, 6, 20).translate(0, 0.0, 0.17)));
    add('capacete-mergulho', MAT.chrome(), onHead(new THREE.BoxGeometry(0.06, 0.09, 0.1).translate(-0.165, 0.0, 0.02)));            // bloco lateral (gás)
    add('capacete-mergulho', MAT.dark(), onHead(new THREE.TorusGeometry(0.115, 0.035, 8, 20).rotateX(Math.PI / 2).translate(0, -0.15, 0)));   // colar de vedação
    add('capacete-mergulho', MAT.chrome(), onHead(cylAt(0.018, V(0.13, -0.05, 0.08), V(0.17, -0.09, 0.12), 8)));                  // válvula de fluxo livre
  }
  const pts = { hips, knees, ankles, head: Hd.clone(), headQ: Rh.clone(), torsoQ: Rt.clone(), pelvis: P.clone(), T, HC };
  // EPI do rosto e do tronco
  const gear = new Set(o.gear || []);
  if (gear.has('oculos')) add('oculos', MAT.glass(), onHead(new RoundedBoxGeometry(0.15, o.goggles ? 0.055 : 0.035, o.goggles ? 0.035 : 0.014, 1, 0.008).translate(0, 0.025, 0.098)));
  if (gear.has('oculos') && o.goggles) add('oculos', MAT.dark(), onHead(new THREE.TorusGeometry(0.108, 0.008, 4, 18).rotateX(Math.PI / 2).scale(1, 1, 1.1).translate(0, 0.025, 0)));
  if (gear.has('respirador')) {
    if (o.fullFace) {
      add('respirador', MAT.rubber(), onHead(new RoundedBoxGeometry(0.16, 0.2, 0.06, 2, 0.025).translate(0, -0.015, 0.085)));
      add('respirador', MAT.glass(), onHead(new RoundedBoxGeometry(0.13, 0.1, 0.02, 1, 0.01).translate(0, 0.02, 0.118)));
      add('respirador', MAT.filter(), onHead(cylAt(0.04, V(0, -0.075, 0.11), V(0, -0.1, 0.16), 14)));
    } else {
      add('respirador', MAT.rubber(), onHead(new RoundedBoxGeometry(0.09, 0.075, 0.06, 1, 0.02).translate(0, -0.05, 0.088)));
      [-1, 1].forEach(s => add('respirador', MAT.filter(), onHead(cylAt(0.028, V(s * 0.045, -0.06, 0.105), V(s * 0.075, -0.065, 0.12), 12))));
    }
  }
  if (gear.has('lanterna')) {
    add('lanterna', MAT.dark(), onHead(cylAt(0.02, V(0, 0.075, 0.12), V(0, 0.075, 0.15), 10)));
    add('lanterna', K.realize(new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xfff1d0, emissiveIntensity: 2.2 })), onHead(new THREE.CircleGeometry(0.017, 12).translate(0, 0.075, 0.151)));
  }
  if (gear.has('cinto')) {   // cinto paraquedista: alças, peitoral, cintura, pernas e argola dorsal
    const hz = MAT.harness();
    [-1, 1].forEach(s => { add('cinto', hz, onTorso(new THREE.BoxGeometry(0.045, 0.5, 0.012).translate(s * 0.085, 0.27, 0.115).rotateX(0.0))); add('cinto', hz, onTorso(new THREE.BoxGeometry(0.045, 0.5, 0.012).translate(s * 0.085, 0.3, -0.118))); });
    add('cinto', hz, onTorso(new THREE.BoxGeometry(0.2, 0.04, 0.012).translate(0, 0.36, 0.12)));
    add('cinto', hz, onTorso(new THREE.TorusGeometry(0.168, 0.018, 5, 22).rotateX(Math.PI / 2).scale(1, 0.62, 1).translate(0, 0.05, 0)));
    for (const s of ['l', 'r']) { const a = hips[s].clone().lerp(knees[s], 0.18), d = knees[s].clone().sub(hips[s]).normalize(); add('cinto', hz, new THREE.TorusGeometry(0.09, 0.016, 5, 16).rotateX(Math.PI / 2).applyQuaternion(qFrom(d)).translate(a.x, a.y, a.z)); }
    add('cinto', MAT.chrome(), onTorso(new THREE.TorusGeometry(0.03, 0.007, 5, 12).translate(0, 0.42, -0.132)));
    pts.dring = T(0, 0.42, -0.14);
  }
  if (gear.has('detector') && !o.detectorInHand) { add('detector', MAT.accent(), onTorso(new RoundedBoxGeometry(0.065, 0.11, 0.035, 1, 0.01).translate(0.0, 0.35, 0.13))); add('detector', MAT.glass(), onTorso(new THREE.PlaneGeometry(0.045, 0.035).translate(0.0, 0.37, 0.149))); }
  if (gear.has('jaqueta-fr')) add('jaqueta-fr', MAT.leather(), onTorso(new THREE.BoxGeometry(0.3, 0.42, 0.02).translate(0, 0.08, 0.125)));   // avental de raspa
  if (o.bailout) { add('cilindro', MAT.diveYellow(), onTorso(new THREE.CylinderGeometry(0.085, 0.085, 0.5, 14).translate(0, 0.3, -0.2))); add('cilindro', MAT.chrome(), onTorso(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8).translate(0, 0.58, -0.2))); }
  for (const { name, mat, list } of parts.values()) group.add(mesh(merge(list), mat, name));
  // braços: segmentos rígidos (comprimento fixo) posicionados por IK a cada chamada de setHands
  const arms = {};
  for (const [s, sg] of Object.entries(SIDES)) {
    const S = T(sg * 0.205, 0.485, -0.01), up = new THREE.Group(), fore = new THREE.Group();
    up.add(mesh(new THREE.CapsuleGeometry(0.056, BONE.upper, 2, 8).translate(0, BONE.upper / 2, 0), top, suitName));
    up.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8, 1, true).translate(0, BONE.upper * 0.62, 0), MAT.refl(), 'faixas', false));
    fore.add(mesh(new THREE.CapsuleGeometry(0.047, BONE.fore, 2, 8).translate(0, BONE.fore / 2, 0), top, suitName));
    const gl = o.gauntlets ? new THREE.CapsuleGeometry(0.056, 0.2, 2, 8).translate(0, BONE.fore + 0.02, 0) : new THREE.CapsuleGeometry(0.047, 0.09, 2, 8).translate(0, BONE.fore + 0.045, 0);
    fore.add(mesh(gl, o.gauntlets ? MAT.leather() : o.fins ? MAT.dry() : MAT.gloves(), o.fins ? 'roupa-seca' : 'luvas'));
    group.add(up, fore); arms[s] = { S, up, fore, pole: V(...(o.elbows?.[s] || [sg * 0.6, -0.4, -0.7])), wrist: V() };
  }
  let grip = 0;
  const setHands = (h) => {   // h: { l: Vector3, r: Vector3 } (pulsos, no referencial da pessoa)
    grip = 0;
    for (const s of ['l', 'r']) {
      const a = arms[s], W = h[s]; if (!W) continue;
      const sol = ik(a.S, W, BONE.upper, BONE.fore, a.pole); grip = Math.max(grip, sol.err);
      a.up.position.copy(a.S); a.up.quaternion.copy(qFrom(sol.B.clone().sub(a.S)));
      a.fore.position.copy(sol.B); a.fore.quaternion.copy(qFrom(sol.C.clone().sub(sol.B))); a.wrist.copy(sol.C);
    }
  };
  setHands({ l: T(0.23, -0.05, 0.03), r: T(-0.23, -0.05, 0.03) });   // braços pendentes
  return { group, pts, arms, setHands, get grip() { return grip; } };
}
const gearOf = (g) => { const s = new Set(); g.traverse(o => { if (o.isMesh && o.name) s.add(o.name); }); return [...s]; };

// ---------------------------------------------------------------- ferramentas
// extintor de pó (carregado pela alça): origem na alça, corpo pendurado abaixo
function extinguisher() {
  const g = new THREE.Group(), red = MAT.red();
  g.add(mesh(merge([new THREE.CylinderGeometry(0.085, 0.085, 0.44, 16).translate(0, -0.33, 0), new THREE.SphereGeometry(0.085, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(0, -0.11, 0)]), red, 'extintor'));
  g.add(mesh(merge([new THREE.CylinderGeometry(0.03, 0.035, 0.07, 10).translate(0, -0.075, 0), new THREE.BoxGeometry(0.03, 0.02, 0.14).translate(0, -0.02, 0.03), new THREE.BoxGeometry(0.03, 0.015, 0.12).translate(0, 0.005, 0.02).rotateX(-0.25)]), MAT.chrome(), 'extintor'));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.004).translate(0, -0.3, 0.086), K.mat(0xf2f2f2, { rough: 0.6 }), 'extintor'));   // rótulo
  return g;
}
// pistola airless: origem na empunhadura; +z = cano; bico em (0, 0.06, 0.24)
function sprayGun() {
  const g = new THREE.Group();
  g.add(mesh(merge([new THREE.BoxGeometry(0.03, 0.12, 0.04).translate(0, -0.02, 0).rotateX(0.25), new THREE.BoxGeometry(0.035, 0.04, 0.2).translate(0, 0.055, 0.07)]), MAT.dark(), 'pistola'));
  g.add(mesh(merge([new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8).rotateX(Math.PI / 2).translate(0, 0.055, 0.2), new THREE.BoxGeometry(0.045, 0.02, 0.02).translate(0, 0.06, 0.235)]), MAT.chrome(), 'pistola'));
  g.add(mesh(new THREE.BoxGeometry(0.008, 0.05, 0.03).translate(0, 0.02, 0.035), MAT.accent(), 'pistola'));   // gatilho
  const nozzle = new THREE.Group(); nozzle.position.set(0, 0.06, 0.245); g.add(nozzle);
  return { group: g, nozzle };
}
// tocha MIG: origem na empunhadura, +z = bico; ponta em (0, 0, 0.26)
function torch() {
  const g = new THREE.Group();
  g.add(mesh(merge([new THREE.CylinderGeometry(0.018, 0.02, 0.14, 10).rotateX(Math.PI / 2).translate(0, 0, 0.02), cylAt(0.012, V(0, 0, 0.09), V(0, -0.02, 0.2), 8)]), MAT.dark(), 'tocha'));
  g.add(mesh(cylAt(0.014, V(0, -0.02, 0.2), V(0, -0.03, 0.26), 10, false, 0.009), MAT.chrome(), 'tocha'));
  return g;
}

// ---------------------------------------------------------------- personagens (montados por pose; as cenas só posicionam)
// soldador ajoelhado, tocha MIG na mão direita, mão esquerda no joelho; placeTorch(u) leva a ponta pelo cordão (u 0 → 1)
function welderRig() {
  const W = person({ suit: { top: MAT.fr(), bottom: MAT.frPants() }, head: 'welder', gauntlets: true, gear: ['jaqueta-fr'],
    pelvis: [0, 0.5, -0.06], pitch: 0.5, headPitch: 0.25,
    ankles: { l: [0.16, 0.12, 0.42], r: [-0.12, 0.17, -0.4] }, knees: { l: [0.05, 1, 0.5], r: [0, -0.3, 1] },
    foot: { r: { dir: [0, -0.85, -0.5], up: [0, 0, 1] } }, elbows: { l: [0.7, -0.5, -0.3], r: [-0.8, -0.4, -0.2] } });
  W.group.name = 'soldador';
  const lensM = K.realize(new THREE.MeshStandardMaterial({ color: 0x0c2a1a, roughness: 0.05, metalness: 0.6, emissive: 0xff7a20, emissiveIntensity: 0 }));
  W.group.add(mesh(new THREE.BoxGeometry(0.1, 0.045, 0.012).applyQuaternion(W.pts.headQ).translate(...W.pts.HC(0, 0.02, 0.15).toArray()), lensM, 'mascara'));
  const tch = torch(); W.group.add(tch);
  const D = V(0.15, -0.35, 0.92).normalize();      // direção da tocha no referencial da pessoa
  const tipLocal = (u) => { const x = THREE.MathUtils.lerp(0.05, -0.4, u); return V(x, 0.565 + 0.004, 0.70); };   // ponta (pessoa)
  const placeTorch = (u) => {
    const tip = tipLocal(u), grip = tip.clone().addScaledVector(D, -0.26);
    tch.position.copy(grip); tch.quaternion.setFromUnitVectors(V(0, 0, 1), D);
    const kl = W.pts.knees.l;
    W.setHands({ r: grip.clone().addScaledVector(D, -0.05), l: V(kl.x + 0.02, kl.y + 0.12, kl.z + 0.06) });
    return tip;
  };
  placeTorch(0);
  return { W, lensM, tch, placeTorch };
}
// vigia de fogo em pé: extintor na mão esquerda (pela alça), esguicho apontado na direita
function fireWatchRig() {
  const F = person({ helmet: 'white', gear: ['oculos'], pelvis: [0, 0.905, 0], ankles: { l: [0.13, 0.12, 0.08], r: [-0.13, 0.12, -0.05] },
    elbows: { l: [0.7, -0.3, -0.5], r: [-0.6, -0.5, -0.4] } });
  F.group.name = 'vigia-de-fogo';
  const ext = extinguisher(); ext.position.set(0.24, 0.84, 0.1); F.group.add(ext);
  const nz = V(-0.1, 1.02, 0.36);
  F.group.add(mesh(tube([[0.24, 0.79, 0.15], [0.18, 0.62, 0.25], [0.02, 0.8, 0.34], [nz.x + 0.02, nz.y - 0.02, nz.z + 0.02]], 0.012, 20, 6), MAT.dark(), 'extintor'));
  F.group.add(mesh(cylAt(0.016, nz.clone().add(V(0, -0.01, 0)), nz.clone().add(V(0.0, -0.06, 0.14)), 8, false, 0.024), MAT.dark(), 'extintor'));
  F.setHands({ l: V(0.24, 0.9, 0.1), r: nz.clone().add(V(0, 0.02, -0.06)) });
  return F;
}
// pintor: macacão descartável, óculos ampla visão, respirador, cinto paraquedista e talabarte até anchor (referencial dele);
// pose(w, active): golpes verticais da pistola airless (as mãos e a mangueira seguem a pistola)
function painterRig(anchor) {
  const Pn = person({ suit: { top: MAT.white() }, helmet: 'white', gear: ['oculos', 'respirador', 'cinto'], goggles: true,
    pelvis: [0, 0.905, -0.02], pitch: 0.08, ankles: { l: [0.13, 0.12, 0.02], r: [-0.14, 0.12, -0.08] }, elbows: { l: [0.6, -0.6, -0.3], r: [-0.8, -0.5, -0.4] } });
  Pn.group.name = 'pintor';
  const dr = Pn.pts.dring;
  const lanyardPts = [dr, dr.clone().lerp(anchor, 0.35).add(V(0, -0.25, 0)), dr.clone().lerp(anchor, 0.75).add(V(0, -0.12, 0)), anchor];
  Pn.group.add(mesh(tube(lanyardPts, 0.014, 24, 6), K.mat(0x1f5fa8, { rough: 0.7 }), 'talabarte'));
  Pn.group.add(mesh(new THREE.BoxGeometry(0.05, 0.11, 0.04).translate(...lanyardPts[1].clone().lerp(lanyardPts[2], 0.5).toArray()), MAT.dark(), 'talabarte'));   // absorvedor de energia
  const lanyard = Math.max(lanyardPts[0].distanceTo(dr), lanyardPts[3].distanceTo(anchor));
  const gun = sprayGun(); Pn.group.add(gun.group);
  let hose = null; const hoseM = K.mat(0x22262a, { rough: 0.7 }), q = new THREE.Quaternion();
  const pose = (w, active) => {
    const G = V(-0.07, 1.2 + 0.07 * w * active, 0.36), pitch = 0.1 - 0.16 * w * active;
    gun.group.position.copy(G); gun.group.rotation.set(pitch, 0, 0); q.copy(gun.group.quaternion);
    Pn.setHands({ r: G.clone().add(V(0, -0.05, -0.055).applyQuaternion(q)), l: G.clone().add(V(0.035, 0.03, 0.1).applyQuaternion(q)) });
    const hk = (w * active).toFixed(2);   // mangueira refeita só quando a pistola anda
    if (hose?.userData.key !== hk) {
      const g0 = G.clone().add(V(0, -0.1, 0.02).applyQuaternion(q));
      const pts = [g0, g0.clone().add(V(0.05, -0.25, -0.05)), V(0.12, 0.4, -0.15), V(0.2, 0.08, -0.3)];
      if (hose) { hose.geometry.dispose(); Pn.group.remove(hose); }
      hose = mesh(tube(pts, 0.012, 20, 6), hoseM, 'mangueira', false); hose.userData.key = hk; Pn.group.add(hose);
    }
  };
  pose(0, 0);
  return { rig: Pn, gun, lanyard, pose };
}
// técnico de espaço confinado: máscara facial inteira, lanterna de capacete, detector no peito, cinto; lança de sucção nas duas mãos
function techRig() {
  const T = person({ helmet: 'white', gear: ['respirador', 'lanterna', 'detector', 'cinto'], fullFace: true,
    pelvis: [0, 0.9, 0.0], pitch: 0.12, headPitch: 0.15, ankles: { l: [0.13, 0.12, 0.1], r: [-0.13, 0.12, -0.08] }, elbows: { l: [0.7, -0.5, -0.3], r: [-0.7, -0.5, -0.3] } });
  T.group.name = 'tecnico-tanque';
  // lança de sucção (bico no fundo, à frente)
  const wTop = V(-0.02, 1.15, 0.30), wBot = V(0.06, 0.07, 0.55);
  T.group.add(mesh(cylAt(0.022, wBot, wTop, 10), K.mat(0x8c9196, { rough: 0.4, metal: 0.7 }), 'succao'));
  T.setHands({ r: wBot.clone().lerp(wTop, 0.97).add(V(-0.03, 0, 0)), l: wBot.clone().lerp(wTop, 0.86).add(V(0.03, 0, 0)) });
  return { T, wTop };
}
// vigia de escotilha: detector de gás na mão esquerda, rádio na direita, cabeça baixa para a abertura
function watchRig() {
  const Wt = person({ helmet: 'yellow', gear: [], detectorInHand: true, pelvis: [0, 0.905, 0], headPitch: 0.4, ankles: { l: [0.12, 0.12, 0.05], r: [-0.12, 0.12, -0.04] },
    elbows: { l: [0.6, -0.6, -0.4], r: [-0.4, -1, 0.2] } });
  Wt.group.name = 'vigia-escotilha';
  const det = new THREE.Group(); det.position.set(0.09, 1.13, 0.33); det.rotation.x = -0.9; Wt.group.add(det);
  det.add(mesh(new RoundedBoxGeometry(0.065, 0.12, 0.035, 1, 0.01), MAT.accent(), 'detector'));
  det.add(mesh(new THREE.PlaneGeometry(0.045, 0.04).translate(0, 0.02, 0.0185), K.realize(new THREE.MeshStandardMaterial({ color: 0x0b1a10, emissive: 0x39ff88, emissiveIntensity: 0.9 })), 'detector'));
  const radio = new THREE.Group(); radio.position.set(-0.11, 1.47, 0.14); radio.rotation.set(-0.2, 0, 0.25); Wt.group.add(radio);
  radio.add(mesh(new RoundedBoxGeometry(0.055, 0.1, 0.035, 1, 0.01), MAT.dark(), 'radio'));
  radio.add(mesh(cylAt(0.006, V(0.015, 0.05, 0), V(0.015, 0.16, 0), 6), MAT.dark(), 'radio'));
  Wt.setHands({ l: V(0.09, 1.07, 0.29), r: V(-0.11, 1.4, 0.12) });
  return Wt;
}

// ---------------------------------------------------------------- 1.1 solda
// cartão da permissão de trabalho (canvas)
function ptCard() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 384; const x = c.getContext('2d');
  x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 512, 384); x.fillStyle = '#ff6a1a'; x.fillRect(0, 0, 512, 92);
  x.fillStyle = '#ffffff'; x.font = 'bold 34px Montserrat, Arial, sans-serif'; x.fillText('PERMISSÃO DE TRABALHO', 22, 44); x.font = 'bold 28px Montserrat, Arial, sans-serif'; x.fillText('TRABALHO A QUENTE', 22, 80);
  x.fillStyle = '#16202a'; x.font = '600 24px Montserrat, Arial, sans-serif'; x.fillText('PT Nº 0412  ·  VÁLIDA 08:00–17:00', 22, 130);
  x.font = '600 26px Montserrat, Arial, sans-serif';
  ['Vigia de fogo', 'Extintor no local', 'Manta antichama', 'Gás: 0% LIE'].forEach((t, i) => { x.fillStyle = '#1e9e57'; x.fillText('✓', 30, 182 + i * 50); x.fillStyle = '#16202a'; x.fillText(t, 70, 182 + i * 50); });
  x.strokeStyle = '#16202a'; x.lineWidth = 6; x.strokeRect(3, 3, 506, 378);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function weldScene(ship, hull) {
  const g = new THREE.Group(); g.name = 'solda'; g.userData.xraySkip = true; ship.add(g);
  const DECK = 3.41, [wx] = toShipLocal(BERTH, SPOTS.weld), zIn = -(hull.zs(wx, 4.1) - 0.03);   // face interna da borda falsa
  const team = new THREE.Group(); g.add(team);
  // chapa nova na borda falsa (0,95 × 0,55) e cordão na aresta de baixo
  const plateY = DECK + 0.565, plate = new THREE.Group(); g.add(plate);
  plate.add(mesh(new THREE.BoxGeometry(0.95, 0.55, 0.014).translate(wx, plateY + 0.275, zIn + 0.009), K.mat(0x9aa2a5, { rough: 0.45, metal: 0.55 }), 'chapa'));
  // cordão de topo na aresta de baixo da chapa, atravessando a espessura (penetração total: aparece dos dois lados)
  const seam = [V(wx - 0.05, plateY + 0.004, zIn + 0.009), V(wx + 0.4, plateY + 0.004, zIn + 0.009)];   // destro: a tocha puxa para a direita dele
  const seamG = new THREE.TubeGeometry(new THREE.LineCurve3(...seam), 40, 0.012, 6, false);
  const bead = mesh(seamG, K.mat(0x3c3f42, { rough: 0.7, metal: 0.6 }), 'cordao'); plate.add(bead);
  const hotM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff8a2a).multiplyScalar(3.0), toneMapped: false });
  const hot = mesh(seamG, hotM, 'cordao-quente', false); plate.add(hot);
  // soldador ajoelhado de frente para a borda falsa (olha para −z do navio)
  const { W, lensM, tch, placeTorch } = welderRig();
  W.group.position.set(wx, DECK, zIn + 0.72); W.group.rotation.y = Math.PI; team.add(W.group);
  // faíscas (sem luz própria: a luz do arco fica sempre na cena, para não recompilar shaders), luz do arco
  const sp = fx.sparks({ seed: 11, origin: [0, 0, 0], floorY: -(plateY - DECK) - 0.01, count: 170, speed: 3.0, cone: 1.0, dir: [0, 0.35, 1], light: false });
  g.add(sp.group);
  const arc = new THREE.PointLight(0xffb070, 0, 9, 2); g.add(arc);
  // vigia de fogo em pé, de frente para a solda, com o extintor
  const F = fireWatchRig(); team.add(F.group);
  const fwPos = V(wx + 1.1, DECK, zIn + 1.75), fwTo = V(wx - 0.15, DECK, zIn + 0.7).sub(fwPos);
  F.group.position.copy(fwPos); F.group.rotation.y = Math.atan2(fwTo.x, fwTo.z);
  // manta antichama no convés, máquina de solda e cabos
  const blanketG = new THREE.PlaneGeometry(1.5, 1.1, 14, 10).rotateX(-Math.PI / 2); { const a = blanketG.attributes.position.array, R = K.rng(9); for (let i = 1; i < a.length; i += 3) a[i] += 0.012 * R(); blanketG.computeVertexNormals(); }
  const blanket = mesh(blanketG.translate(wx - 0.05, DECK + 0.012, zIn + 0.62), K.mat(0xa59a80, { rough: 0.95 }), 'manta', false); team.add(blanket);
  team.add(mesh(merge([new THREE.BoxGeometry(0.55, 0.42, 0.32).translate(wx - 1.3, DECK + 0.21, zIn + 1.05)]), K.mat(0x1f5fa8, { rough: 0.45, metal: 0.3 }), 'maquina-de-solda'));
  team.add(mesh(merge([new THREE.BoxGeometry(0.4, 0.26, 0.01).translate(wx - 1.3, DECK + 0.24, zIn + 0.885), cylAt(0.012, V(wx - 1.5, DECK + 0.45, zIn + 1.05), V(wx - 1.1, DECK + 0.45, zIn + 1.05))]), MAT.dark(), 'maquina-de-solda'));
  const cableM = MAT.dark(); let cable = null;
  // etiqueta de PT num cavalete virado para fora (câmera do lado do cais) e zona de trabalho a quente
  const tagM = K.realize(new THREE.MeshStandardMaterial({ map: ptCard(), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0, roughness: 0.7 }));
  tagM.emissiveMap = tagM.map;
  const tag = new THREE.Group(); tag.position.set(wx + 1.5, DECK, zIn + 0.35); { const c = toShipLocal(BERTH, stateAt(rel('s1.1', 1.5)).cam.pos); tag.rotation.y = Math.atan2(c[0] - tag.position.x, c[2] - tag.position.z); }   // de frente para a câmera do 1.1
  team.add(tag);
  tag.add(mesh(new THREE.PlaneGeometry(0.42, 0.315).translate(0, 0.92, 0.012), tagM, 'etiqueta-pt', false));
  tag.add(mesh(merge([new THREE.BoxGeometry(0.46, 0.355, 0.02).translate(0, 0.92, 0), cylAt(0.015, V(-0.18, 0, -0.12), V(-0.18, 0.8, 0)), cylAt(0.015, V(0.18, 0, -0.12), V(0.18, 0.8, 0)), cylAt(0.015, V(0, 0, 0.14), V(0, 0.8, 0))]), MAT.accent(), 'etiqueta-pt'));
  const zone = fx.perimeter([[wx - 1.75, zIn + 0.15], [wx + 1.75, zIn + 0.15], [wx + 1.75, zIn + 2.45], [wx - 1.75, zIn + 2.45]], ACCENT, { width: 0.07, y: 0, fill: 0.05 });
  zone.group.position.y = DECK + 0.015; team.add(zone.group);
  let last = {};
  const B11 = [beat('s1.1').t0, beat('s1.1').t1];
  const inScene = (o) => { for (let p = o; p; p = p.parent) { if (p === g) return true; if (!p.visible) return false; } return false; };   // pendurado na cena de solda e visível
  function update(s, t) {
    const safe = s.safety?.['1.1'] || 0, u = s.svc?.['1.1'] || 0, on = safe > 0.001;
    team.visible = on; plate.visible = on || t >= rel('s2.3', 1.2);
    const p = K.clamp01(K.range(t, B11[0] + 0.3, B11[1] - 0.3));
    const tipP = placeTorch(p);
    // ponta da tocha no navio (para faíscas, luz e cordão): pessoa → navio
    W.group.updateMatrix(); const toG = (v) => v.clone().applyMatrix4(W.group.matrix);   // pessoa → navio (a equipe fica na origem do grupo)
    const tipShip = toG(tipP);
    sp.group.position.copy(tipShip); sp.update(u > 0.02 ? u : 0, t);
    const flick = 0.55 + 0.45 * hash(Math.floor(t * 24) + 11);
    arc.position.copy(tipShip).add(V(0, 0.08, 0.2)); arc.intensity = u > 0.02 ? 28 * u * flick : 0;
    lensM.emissiveIntensity = u > 0.02 ? 1.6 * u * flick : 0;
    const per = seamG.parameters.radialSegments * 6, n = seamG.parameters.tubularSegments, k = Math.round(p * n);
    bead.geometry.setDrawRange(0, (t >= B11[1] ? n : k) * per);
    hot.visible = u > 0.02;
    hotDraw.start = Math.max(0, k - 3) * per; hotDraw.count = Math.min(3, k) * per;
    tagM.emissiveIntensity = 0.4 * safe; zone.update(safe, t);
    // cabo da máquina até a tocha (refeito só quando a tocha anda)
    if (on) {
      const key = p.toFixed(3);
      if (cable?.userData.key !== key) {
        const rear = toG(tch.position.clone().add(V(0, 0, -0.06).applyQuaternion(tch.quaternion)));
        const pts = [V(wx - 1.3, DECK + 0.3, zIn + 0.88), V(wx - 0.9, DECK + 0.03, zIn + 0.95), V(wx - 0.3, DECK + 0.03, zIn + 1.2), V(rear.x + 0.15, DECK + 0.25, rear.z + 0.35), rear];
        if (cable) { cable.geometry.dispose(); team.remove(cable); }
        cable = mesh(tube(pts, 0.011, 30, 6), cableM, 'cabo-solda', false); cable.userData.key = key; team.add(cable);
      }
    }
    last = { sparks: r3(u > 0.02 ? u : 0), arc: r3(arc.intensity), blanket: blanket.visible && team.visible, tag: r3(inScene(tag) ? safe : 0), zone: r3(inScene(zone.group) ? safe : 0) };
  }
  // cordão quente: uma segunda malha com a mesma geometria e janela própria
  const hotG = new THREE.TubeGeometry(new THREE.LineCurve3(...seam), 40, 0.0135, 6, false); hot.geometry = hotG; const hotDraw = hotG.drawRange;
  return { group: g, team, plate, welder: W, fireWatch: F, update, status: () => last };
}

// ---------------------------------------------------------------- 2.3 / 2.1 plataforma elevatória e pintor
function mewp(ship) {
  const root = new THREE.Group(); root.name = 'plataforma';
  const X0 = -3.5, yel = K.mat(0xe0a21a, { rough: 0.5, metal: 0.2 }), dk = MAT.dark(), tire = K.mat(0x18191b, { rough: 0.9 }), steel = K.mat(0x8c9196, { rough: 0.4, metal: 0.7 });
  root.position.set(X0, QUAY.topY, 0);
  // chassi, rodas, giro e contrapeso (frente do chassi ao longo do cais)
  root.add(mesh(merge([new RoundedBoxGeometry(1.6, 0.62, 2.5, 2, 0.06).translate(0, 0.56, 0)]), yel, 'chassi'));
  [[-0.72, -0.9], [0.72, -0.9], [-0.72, 0.9], [0.72, 0.9]].forEach(([x, z]) => { root.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 18).rotateZ(Math.PI / 2).translate(x, 0.36, z), tire, 'roda')); root.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.31, 12).rotateZ(Math.PI / 2).translate(x, 0.36, z), steel, 'roda')); });
  const turn = new THREE.Group(); turn.position.set(0, 0.87, 0); root.add(turn);
  turn.add(mesh(merge([new RoundedBoxGeometry(1.35, 0.6, 1.3, 2, 0.05).translate(-0.05, 0.3, 0), new THREE.BoxGeometry(0.5, 0.62, 1.25).translate(-0.6, 0.33, 0)]), yel, 'giro'));
  turn.add(mesh(merge([new THREE.BoxGeometry(0.02, 0.3, 0.9).translate(-0.86, 0.35, 0), new THREE.BoxGeometry(0.3, 0.22, 0.22).translate(0.45, 0.62, 0)]), dk, 'giro'));
  const PIV = V(0.35, 0.87 + 0.68, 0);   // pino da lança (referencial da plataforma)
  // lança telescópica: três seções encaixadas, do pino ao suporte do cesto
  const secs = [[0.34, 0.38, 2.3], [0.27, 0.31, 2.3], [0.21, 0.25, 2.3]].map(([w, h, L]) => { const m = mesh(new THREE.BoxGeometry(w, h, L).translate(0, 0, L / 2), yel, 'lanca'); root.add(m); return m; });
  const cyl = mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 10).rotateX(Math.PI / 2).translate(0, 0, 0.5), steel, 'lanca'); root.add(cyl);
  // cesto: piso 0,8 × 1,8, corrimão a 1,1 m, travessa intermediária, rodapé, caixa de comando e ponto de ancoragem
  const basket = new THREE.Group(); root.add(basket);
  const rail = K.mat(0xe0a21a, { rough: 0.45, metal: 0.3 });
  const posts = [[0, -0.9], [0, 0.9], [0.8, -0.9], [0.8, 0.9], [0.8, 0], [0, 0]];
  basket.add(mesh(new THREE.BoxGeometry(0.8, 0.05, 1.8).translate(0.4, 0.025, 0), K.mat(0x3a3f44, { rough: 0.8, metal: 0.4 }), 'cesto'));
  basket.add(mesh(merge([...posts.map(([x, z]) => new THREE.CylinderGeometry(0.022, 0.022, 1.1, 8).translate(x, 0.6, z)),
    ...[0.6, 1.12].flatMap(y => [cylAt(0.022, V(0, y, -0.9), V(0.8, y, -0.9)), cylAt(0.022, V(0, y, 0.9), V(0.8, y, 0.9)), cylAt(0.022, V(0, y, -0.9), V(0, y, 0.9)), cylAt(0.022, V(0.8, y, -0.9), V(0.8, y, 0.9))]),
    new THREE.BoxGeometry(0.8, 0.15, 0.01).translate(0.4, 0.125, -0.9), new THREE.BoxGeometry(0.8, 0.15, 0.01).translate(0.4, 0.125, 0.9), new THREE.BoxGeometry(0.01, 0.15, 1.8).translate(0, 0.125, 0), new THREE.BoxGeometry(0.01, 0.15, 1.8).translate(0.8, 0.125, 0)]), rail, 'cesto'));
  basket.add(mesh(merge([new RoundedBoxGeometry(0.32, 0.26, 0.14, 1, 0.02).translate(0.8, 1.0, 0.55)]), dk, 'comando'));
  basket.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06).translate(0.83, 1.05, 0.48), K.realize(new THREE.MeshStandardMaterial({ color: 0xd22020, emissive: 0x500000 })), 'comando'));   // botão de emergência
  basket.add(mesh(merge([new THREE.BoxGeometry(0.4, 0.3, 0.12).translate(-0.06, 0.28, 0), new THREE.BoxGeometry(0.12, 0.6, 0.16).translate(-0.15, 0.3, 0)]), yel, 'suporte'));
  const ANCHOR = V(0.07, 0.16, -0.3);
  basket.add(mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 14).rotateY(Math.PI / 2).translate(ANCHOR.x, ANCHOR.y, ANCHOR.z), MAT.chrome(), 'ancoragem'));
  // pintor em pé no cesto, de frente para o costado (+x); talabarte até o ponto de ancoragem do cesto
  const pm = new THREE.Matrix4().compose(V(0.38, 0.05, 0.15), new THREE.Quaternion().setFromAxisAngle(YUP, Math.PI / 2), V(1, 1, 1));
  const PR = painterRig(ANCHOR.clone().applyMatrix4(pm.clone().invert())), Pn = PR.rig, gun = PR.gun, lanyard = PR.lanyard;
  Pn.group.position.set(0.38, 0.05, 0.15); Pn.group.rotation.y = Math.PI / 2; basket.add(Pn.group);
  const mists = { primer: fx.paintMist({ seed: 21, origin: [0, 0, 0], dir: [0, 0, 1], color: 0xb9c1c4, count: 280, length: 0.62, spread: 0.45 }),
                  tinta: fx.paintMist({ seed: 22, origin: [0, 0, 0], dir: [0, 0, 1], color: 0x2a6f9a, count: 280, length: 0.62, spread: 0.45 }) };
  Object.values(mists).forEach(m => gun.nozzle.add(m.group));
  const basketLx = (t) => {
    const T = COAT.treat, P = COAT.paint;
    if (t < T.slow[0]) return T.x[0];
    if (t < T.slow[1]) return K.lerp(T.x[0], T.x[1], K.range(t, ...T.slow));
    if (t < P.slow[0]) return K.lerp(T.x[1], P.x[0], K.smooth(K.range(t, T.slow[1], P.slow[0])));
    if (t < P.slow[1]) return K.lerp(P.x[0], P.x[1], K.range(t, ...P.slow));
    return P.x[1];
  };
  const raiseAt = (t) => K.smooth(K.range(t, rel('s6.4', 2.6), rel('s2.3', 0.8))) * (1 - K.smooth(K.range(t, rel('s2.4'), rel('s2.4', 1))));
  let last = {};
  const tmp = V(), dir = V();
  function update(s, t) {
    const lx = basketLx(t), r = raiseAt(t), rs = K.smooth(r);
    const [, , zc] = shipToWorld(lx, 0, 0);   // berço (a plataforma trabalha com o navio atracado)
    root.position.z = zc;
    // cesto: recolhido junto ao chassi → trabalhando (piso a 6,2 m, frente a 0,7 m do costado)
    const rearX = K.lerp(2.75, 3.45, rs), floorY = K.lerp(0.95, 6.2 - QUAY.topY, rs);   // recolhido: lança deitada sobre o chassi
    basket.position.set(rearX, floorY, 0);
    const R = V(rearX - 0.12, floorY + 0.28, 0), d = R.clone().sub(PIV), L = d.length(), a = Math.atan2(d.y, d.x);
    secs.forEach((m, i) => { m.position.copy(PIV); m.rotation.set(0, Math.PI / 2, 0); m.rotateX(-a); m.position.addScaledVector(d.clone().normalize(), i === 0 ? 0 : (L - 2.3) * i / 2); });
    const cv = V(d.x / L * 1.1 - 0.25, d.y / L * 1.1 + 0.3, 0);   // cilindro de elevação: do giro até 1,1 m da lança
    cyl.position.copy(PIV).add(V(0.25, -0.3, 0)); cyl.rotation.set(0, Math.PI / 2, 0); cyl.rotateX(-Math.atan2(cv.y, cv.x)); cyl.scale.set(1, 1, cv.length());
    // pistola: golpes verticais enquanto pinta; as mãos seguem a pistola
    const spray = { primer: (s.svc?.['2.3'] || 0) * K.smooth(K.range(t, COAT.treat.slow[0], COAT.treat.slow[0] + 0.25)) * (1 - K.smooth(K.range(t, COAT.treat.slow[1] - 0.2, COAT.treat.slow[1]))),
                    tinta: (s.svc?.['2.1'] || 0) * K.smooth(K.range(t, COAT.paint.slow[0], COAT.paint.slow[0] + 0.25)) * (1 - K.smooth(K.range(t, COAT.paint.slow[1] - 0.2, COAT.paint.slow[1]))) };
    const active = Math.max(spray.primer, spray.tinta), w = Math.sin(t * 4.8);
    PR.pose(w, active);
    mists.primer.update(spray.primer > 0.02 ? spray.primer : 0, t); mists.tinta.update(spray.tinta > 0.02 ? spray.tinta : 0, t);
    // onde o jato toca o costado (coordenadas locais do navio)
    root.updateMatrixWorld(true);
    gun.nozzle.getWorldPosition(tmp); dir.set(0, 0, 1).applyQuaternion(gun.nozzle.getWorldQuaternion(new THREE.Quaternion()));
    const hullX = shipToWorld(lx, tmp.y, -ship.userData.hull.zs(lx, Math.max(1.3, tmp.y)))[0], k = (hullX - tmp.x) / Math.max(1e-3, dir.x);
    const hit = tmp.clone().addScaledVector(dir, k), hl = toShipLocal(s.ship || BERTH, hit.toArray());
    const mist = spray.primer > 0.02 ? spray.primer : spray.tinta > 0.02 ? spray.tinta : 0;
    last = { basketLx: r3(lx), floorY: r3(floorY + QUAY.topY), raise: r3(r), mist: r3(mist), mistColor: spray.primer > 0.02 ? 'primer' : spray.tinta > 0.02 ? 'tinta' : null,
      lanyard: r3(lanyard), nozzleHit: [r3(hl[0]), r3(hl[1])] };
  }
  return { group: root, painter: Pn, basket, update, status: () => last };
}

// 2.4: a etiqueta acompanha a peça em recuperação (piso → base → escada), deslizando entre elas
const DECK_ITEMS = [[rel('s2.4', 1.1), [-36, 3.45, -2]], [rel('s2.4', 1.9), [-32, 3.85, 2]], [Infinity, [-22.05, 5.3, 5.2]]];
function deckAnchor(s) {
  let p = DECK_ITEMS[0][1];
  for (let i = 1; i < DECK_ITEMS.length; i++) { const u = K.smooth(K.range(s.t, DECK_ITEMS[i - 1][0] - 0.1, DECK_ITEMS[i - 1][0] + 0.15)); p = p.map((v, k) => K.lerp(v, DECK_ITEMS[i][1][k], u)); }
  return shipToWorld(...p);
}
// ---------------------------------------------------------------- 2.4 convés: peças gastas → recuperadas
function deckScene(ship, hull) {
  const g = new THREE.Group(); g.name = 'conves-2.4'; ship.add(g);
  const DECK = 3.41, items = [];
  const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(K.BRAND.neon).multiplyScalar(2.6), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  // item: center/size do volume (navio), eixo da varredura, janela de tempo, malhas gasta e nova
  const item = (id, axis, t0, t1, box, worn, fresh) => {
    const planes = { worn: new THREE.Plane(), fresh: new THREE.Plane() };
    const wg = new THREE.Group(), fg = new THREE.Group(); wg.name = id + '-gasto'; fg.name = id + '-novo'; g.add(wg, fg);
    worn.forEach(([geo, m]) => { const mm = m.clone(); mm.onBeforeCompile = m.onBeforeCompile; mm.customProgramCacheKey = m.customProgramCacheKey; mm.clippingPlanes = [K.PLANES.real, planes.worn]; wg.add(mesh(geo, mm, id)); });
    fresh.forEach(([geo, m]) => { const mm = m.clone(); mm.onBeforeCompile = m.onBeforeCompile; mm.customProgramCacheKey = m.customProgramCacheKey; mm.clippingPlanes = [K.PLANES.real, planes.fresh]; const o = mesh(geo, mm, id); o.userData.noXrayTwin = true; fg.add(o); });
    const n = V(...axis).normalize(), c = V(...box.c), e = Math.abs(V(...box.s).dot(n)) / 2 + 0.05;
    // lâmina de luz na frente da varredura, do tamanho do corte da peça
    const i0 = [0, 1, 2].find(i => Math.abs(n.getComponent(i)) > 0.5), i1 = (i0 + 1) % 3, i2 = (i0 + 2) % 3, ax = (i) => V().setComponent(i, 1);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), neon);   // base (a1, a2, n) destra: plano perpendicular ao eixo da varredura
    sheet.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax(i1), ax(i2), ax(i0))); sheet.scale.set(box.s[i1] + 0.12, box.s[i2] + 0.12, 1);
    sheet.renderOrder = 4; sheet.visible = false; sheet.userData.noEdges = true; g.add(sheet);
    items.push({ id, n, c, e, t0, t1, planes, wg, fg, sheet, k: 0 });
  };
  const rustT = (c) => K.mat(c, { tri: 'painted', triScale: 2.2, aS: 0.95, nS: 1.5, rough: 0.95, metal: 0.25 });
  // piso: chapa do convés 3 × 2 m (gasta e amassada → nova com faixa amarela)
  { const c = [-36, DECK + 0.007, -2], wG = new THREE.PlaneGeometry(3, 2, 12, 8).rotateX(-Math.PI / 2); { const a = wG.attributes.position.array, R = K.rng(31); for (let i = 1; i < a.length; i += 3) a[i] += -0.012 * R(); wG.computeVertexNormals(); }
    item('piso', [1, 0, 0], rel('s2.4', 0.4), rel('s2.4', 1.0), { c, s: [3, 0.04, 2] },
      [[wG.translate(...c), rustT(0x7b5338)], [boxAt(3.04, 0.01, 0.04, V(c[0], c[1] + 0.003, c[2] - 1.0)), rustT(0x4a3324)], [boxAt(3.04, 0.01, 0.04, V(c[0], c[1] + 0.003, c[2] + 1.0)), rustT(0x4a3324)]],
      [[boxAt(3, 0.012, 2, V(c[0], c[1] + 0.003, c[2])), K.mat(0x5b6763, { tri: 'painted', triScale: 6, aS: 0.12, nS: 0.08, rough: 0.6 })],
       [merge([boxAt(3, 0.014, 0.1, V(c[0], c[1] + 0.006, c[2] - 0.95)), boxAt(3, 0.014, 0.1, V(c[0], c[1] + 0.006, c[2] + 0.95))]), MAT.helmetYellow()]]); }
  // base: fundação de equipamento (berço do guincho) 1,6 × 0,45 × 1,2 com flange e parafusos
  { const c = [-32, DECK + 0.23, 2], fb = (dy = 0) => merge([boxAt(1.6, 0.06, 1.2, V(c[0], DECK + 0.03, c[2])), boxAt(1.5, 0.34, 0.06, V(c[0], DECK + 0.23, c[2] - 0.55)), boxAt(1.5, 0.34, 0.06, V(c[0], DECK + 0.23, c[2] + 0.55)), boxAt(0.06, 0.34, 1.1, V(c[0] - 0.72, DECK + 0.23, c[2])), boxAt(0.06, 0.34, 1.1, V(c[0] + 0.72, DECK + 0.23, c[2])), boxAt(1.6, 0.04, 1.2, V(c[0], DECK + 0.42 + dy, c[2]))]);
    const bolts = (miss) => merge([-0.6, -0.2, 0.2, 0.6].flatMap((x, i) => [-0.5, 0.5].filter((_, j) => !(miss && (i + j) % 3 === 0)).map(z => cylAt(0.028, V(c[0] + x, DECK + 0.44, c[2] + z), V(c[0] + x, DECK + 0.49, c[2] + z), 6))));
    item('base', [0, 1, 0], rel('s2.4', 1.2), rel('s2.4', 1.8), { c, s: [1.6, 0.5, 1.2] },
      [[fb(-0.015), rustT(0x6f4a33)], [bolts(true), rustT(0x3e2a1d)]],
      [[fb(), K.mat(0x2f5f86, { tri: 'painted', triScale: 5, aS: 0.12, nS: 0.08, rough: 0.5, metal: 0.25 })], [bolts(false), MAT.chrome()]]); }
  // escada vertical de acesso ao guindaste (no pedestal, face de ré), 3,7 m, com degraus a cada 0,3 m
  { const x = -20.5 - 1.35 - 0.2, z = 5.2, y0 = DECK, y1 = 7.15, c = [x, (y0 + y1) / 2, z];
    const ladder = (bent) => merge([cylAt(0.025, V(x, y0, z - 0.22), V(x, y1, z - 0.22), 8), cylAt(0.025, V(x, y0, z + 0.22), V(x, y1, z + 0.22), 8),
      ...Array.from({ length: 12 }, (_, i) => y0 + 0.3 + i * 0.3).filter((_, i) => !(bent && i === 7)).map((y, i) => bent && i === 4 ? cylAt(0.016, V(x, y, z - 0.22), V(x - 0.08, y - 0.06, z + 0.22), 6) : cylAt(0.016, V(x, y, z - 0.22), V(x, y, z + 0.22), 6)),
      ...[0, 1].map(i => cylAt(0.02, V(x, y0 + 0.02, z + (i ? 0.22 : -0.22)), V(x + 0.18, y0 + 0.02, z + (i ? 0.22 : -0.22)), 6))]);
    item('escada', [0, 1, 0], rel('s2.4', 2.0), rel('s2.4', 2.6), { c, s: [0.12, y1 - y0, 0.5] }, [[ladder(true), rustT(0x7a5236)]], [[ladder(false), MAT.helmetYellow()]]); }
  // defensa de borracha (perfil D) no costado de bombordo, 6 m, na altura do convés principal
  { const x0 = -27, x1 = -21, y = 3.45, zO = -(hull.zs(-24, y)), c = [(x0 + x1) / 2, y, zO - 0.1];
    const prof = (gaps) => merge((gaps ? [[x0, -25.4], [-24.6, -23.3], [-22.7, x1]] : [[x0, x1]]).map(([a, b]) => new THREE.CylinderGeometry(0.17, 0.17, b - a, 12, 1, false, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).translate((a + b) / 2, y, zO - 0.01)));
    item('defensa', [1, 0, 0], rel('s2.4', 2.05), rel('s2.4', 2.65), { c, s: [x1 - x0, 0.34, 0.2] }, [[prof(true), K.mat(0x5a5d5f, { rough: 1 })]], [[prof(false), K.mat(0x111214, { rough: 0.85 })]]); }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), Pv = new THREE.Vector3(), ONE = V(1, 1, 1);
  const nn = V();
  function update(s, t) {
    const sh = s.ship || { x: 12, z: 0, ry: Math.PI / 2 }, kb = s.bob || { roll: 0, pitch: 0, heave: 0 };
    E.set(kb.roll, sh.ry, kb.pitch, 'YXZ'); Q.setFromEuler(E); Pv.set(sh.x, kb.heave, sh.z); M4.compose(Pv, Q, ONE);
    for (const it of items) {
      const k = K.clamp01(K.range(t, it.t0, it.t1)); it.k = k;
      const f = it.n.dot(it.c) + K.lerp(-it.e, it.e, K.smooth(k));
      // novo onde n·p ≤ f; gasto onde n·p ≥ f (planos do navio → mundo)
      it.planes.fresh.normal.copy(nn.copy(it.n).negate()); it.planes.fresh.constant = f; it.planes.fresh.applyMatrix4(M4);
      it.planes.worn.normal.copy(it.n); it.planes.worn.constant = -f; it.planes.worn.applyMatrix4(M4);
      it.wg.visible = k < 1; it.fg.visible = k > 0;
      it.sheet.visible = k > 0 && k < 1; it.sheet.position.copy(it.c).addScaledVector(it.n, f - it.n.dot(it.c));
    }
  }
  const status = () => Object.fromEntries(items.map(i => [i.id, r3(i.k)]));
  return { group: g, items, update, status };
}

// ---------------------------------------------------------------- 6.2 tanque: técnico e vigia de escotilha
function tankCrew(inner) {
  const tk = inner.tank, slots = inner.slots;
  (inner.placeholders || []).forEach(o => o.parent && o.parent.remove(o));
  const { T, wTop } = techRig();
  T.group.position.set(...slots.tankTech); T.group.rotation.y = Math.PI; tk.add(T.group);
  T.group.updateMatrix();
  const toTank = (p) => p.clone().applyMatrix4(T.group.matrix);
  const hatch = V(-1.2, 2.8, -0.6);
  tk.add(mesh(tube([toTank(wTop), toTank(wTop.clone().add(V(0, 0.25, -0.2))), V(hatch.x + 0.1, 1.9, hatch.z + 0.2), V(hatch.x + 0.08, 2.75, hatch.z + 0.12), V(hatch.x + 0.4, 3.25, hatch.z + 0.15)], 0.045, 40, 8), K.mat(0x1c1f22, { rough: 0.7 }), 'mangueira-succao'));
  // linha de resgate: argola dorsal → escotilha
  tk.add(mesh(tube([toTank(T.pts.dring), toTank(T.pts.dring.clone().add(V(0, 0.4, -0.1))), V(hatch.x - 0.05, 2.2, hatch.z - 0.1), V(hatch.x - 0.08, 3.3, hatch.z - 0.12)], 0.008, 30, 5), K.mat(0x1f5fa8, { rough: 0.7 }), 'linha-de-resgate'));
  // vigia na escotilha: detector na mão esquerda, rádio na direita, cabeça baixa para a abertura
  const Wt = watchRig();
  Wt.group.position.set(...slots.hatchWatch); Wt.group.rotation.y = Math.PI * 0.85; tk.add(Wt.group);
  return { tech: T, watch: Wt };
}

// ---------------------------------------------------------------- mergulhador (Task 9)
function diverModel() {
  const outer = new THREE.Group(); outer.name = 'mergulhador';
  const D = person({ suit: { top: MAT.dry() }, suitName: 'roupa-seca', head: 'diver', fins: true, bailout: true, gear: ['cinto'],
    pelvis: [0, 0.905, 0], headPitch: -0.5, ankles: { l: [0.12, 0.13, -0.1], r: [-0.12, 0.16, -0.2] }, knees: { l: [0.05, 0, 1], r: [-0.05, 0, 1] },
    foot: { l: { dir: [0, -1, -0.15], up: [0, 0, 1] }, r: { dir: [0, -1, -0.2], up: [0, 0, 1] } }, elbows: { l: [0.8, -0.2, -0.4], r: [-0.8, -0.2, -0.4] } });
  D.pts.hands = { l: V(0.2, 1.84, 0.2), r: V(-0.2, 1.84, 0.2) };
  D.setHands(D.pts.hands);
  // lanterna de inspeção na mão direita e umbilical saindo do bloco lateral do capacete, pelas costas, para trás
  // (pts.torch: base e lente da lanterna; pts.umb: dois últimos pontos do umbilical — a Task 9 continua dali até o bote)
  D.pts.torch = [V(-0.2, 1.9, 0.22), V(-0.2, 2.06, 0.25)]; D.pts.umb = [V(0.3, -2.2, -1.3), V(0.2, -3.4, -2.2)];
  D.group.add(mesh(cylAt(0.03, D.pts.torch[0], D.pts.torch[1], 12), MAT.dark(), 'lanterna-mergulho'));
  const hs = D.pts.HC(-0.19, 0.0, 0.02);
  D.group.add(mesh(tube([hs, hs.clone().add(V(-0.06, -0.1, -0.12)), D.pts.T(-0.1, 0.35, -0.24), D.pts.T(-0.05, 0.0, -0.26), V(-0.05, 0.2, -0.5), V(0.1, -0.8, -0.9), ...D.pts.umb], 0.024, 60, 8), MAT.diveYellow(), 'umbilical'));
  D.group.rotation.x = Math.PI / 2; D.group.position.y = 0.0;   // de bruços, nadando para +z
  outer.add(D.group); outer.visible = false;
  return { group: outer, person: D };
}

// auxiliar de mergulho no bote de apoio (Task 9): colete salva-vidas laranja, inclinado para a frente, segurando o umbilical
// com as duas mãos à frente do corpo (pessoa olhando para +z); hands = pulsos no referencial dela (o umbilical passa por eles)
// operador sentado (empilhadeira, reach stacker): origem no piso sob o assento, olhando para +z; pelve a 0,5 m, pés à frente,
// mãos no volante a 0,36 m à frente do tronco. Girar π/2 em y para olhar para +x.
export function seatedOperator({ helmet = 'white', suit = null } = {}) {
  const P = person({ suit: suit || { top: MAT.navy() }, helmet, gear: ['oculos'], pelvis: [0, 0.5, 0], pitch: -0.08, headPitch: 0.12,
    ankles: { l: [0.12, 0.1, 0.42], r: [-0.12, 0.1, 0.4] }, knees: { l: [0.08, 1, 1], r: [-0.08, 1, 1] },
    foot: { l: { dir: [0, -0.35, 1] }, r: { dir: [0, -0.35, 1] } }, elbows: { l: [0.5, -0.6, -0.2], r: [-0.5, -0.6, -0.2] } });
  P.group.name = 'operador';
  P.setHands({ l: P.pts.T(0.17, 0.27, 0.36), r: P.pts.T(-0.17, 0.27, 0.36) });
  return P.group;
}

// pessoa genérica para outros módulos (Task 11: técnicos de END e calibração, supervisor, inspetor): opções de person(),
// com suit: nome da paleta (ex.: 'orange', 'navy') e vest: cor do colete refletivo (opcional). Devolve { group, pts, setHands }.
export function worker(o = {}) {
  const suit = typeof o.suit === 'string' ? { top: MAT[o.suit]() } : o.suit;
  const W = person({ ...o, suit });
  if (o.vest) {
    const prof = TORSO.filter(([, y]) => y >= 0.95 && y <= 1.45).map(([r, y]) => new THREE.Vector2(r + 0.02, y - 0.9)).reverse();
    const vest = new THREE.LatheGeometry(prof, 14).scale(1, 1, 0.66).applyQuaternion(W.pts.torsoQ).translate(W.pts.pelvis.x, W.pts.pelvis.y, W.pts.pelvis.z);
    W.group.add(mesh(vest, K.mat(o.vest, { rough: 0.6, emissive: o.vest, ei: 0.12 }), 'colete'));
    const band = new THREE.CylinderGeometry(0.2, 0.2, 0.035, 14, 1, true).scale(1, 1, 0.68).translate(0, 0.32, 0).applyQuaternion(W.pts.torsoQ).translate(W.pts.pelvis.x, W.pts.pelvis.y, W.pts.pelvis.z);
    W.group.add(mesh(band, MAT.refl(), 'faixas'));
  }
  W.group.name = o.name || 'pessoa';
  return W;
}

export function tenderRig() {
  const Tn = person({ suit: { top: MAT.navy() }, helmet: 'white', gear: [], pelvis: [0, 0.9, 0], pitch: 0.2, headPitch: 0.3,
    ankles: { l: [0.15, 0.12, 0.12], r: [-0.15, 0.12, -0.14] }, elbows: { l: [0.7, -0.5, -0.2], r: [-0.7, -0.5, -0.2] } });
  Tn.group.name = 'auxiliar-mergulho';
  const prof = TORSO.filter(([, y]) => y >= 0.95 && y <= 1.45).map(([r, y]) => new THREE.Vector2(r + 0.035, y - 0.9)).reverse();
  const vest = new THREE.LatheGeometry(prof, 14).scale(1, 1, 0.68).applyQuaternion(Tn.pts.torsoQ).translate(Tn.pts.pelvis.x, Tn.pts.pelvis.y, Tn.pts.pelvis.z);
  Tn.group.add(mesh(vest, MAT.orange(), 'colete'));
  const hands = { l: V(0.1, 1.0, 0.44), r: V(-0.07, 1.1, 0.38) };
  Tn.setHands(hands);
  return { rig: Tn, group: Tn.group, hands };
}

// ---------------------------------------------------------------- módulo
export function people(tex = {}, { ship = null, interior = null } = {}) {
  const group = new THREE.Group(); group.name = 'pessoas';
  const hull = ship?.userData?.hull || { zs: () => 9.5, top: () => 4.9, boot: 1.25 };
  const weld = ship ? weldScene(ship, hull) : null;
  const deck = ship ? deckScene(ship, hull) : null;
  const lift = mewp(ship || { userData: { hull } }); group.add(lift.group);
  const crew = interior?.tank ? tankCrew(interior) : null;
  const dv = diverModel(); group.add(dv.group);
  const at = { welder: weld?.welder.group, fireWatch: weld?.fireWatch.group, painter: lift.painter.group, tankTech: crew?.tech.group, hatchWatch: crew?.watch.group, diver: dv.group };
  const rigs = { welder: weld?.welder, fireWatch: weld?.fireWatch, painter: lift.painter, tankTech: crew?.tech, hatchWatch: crew?.watch, diver: dv.person };
  let lastS = stateAt(0);
  function update(s) {
    lastS = s; const t = s.t;
    weld?.update(s, t); lift.update(s, t); deck?.update(s, t);
  }
  const bb = new THREE.Box3(), wp = V(), wd = V();
  const visibleNow = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  function obstacles() {
    const out = {};
    const add = (id, o) => { if (!o || !visibleNow(o)) return; o.updateWorldMatrix(true, true); bb.setFromObject(o); if (!bb.isEmpty()) out[id] = [bb.min.toArray().map(r3), bb.max.toArray().map(r3)]; };
    Object.entries(at).forEach(([k, o]) => add(k, o));
    add('chassi', lift.group.children.find(o => o.name === 'chassi')); lift.group.children.filter(o => o.name === 'lanca').forEach((o, i) => add('lanca' + i, o)); add('cesto', lift.basket);
    if (weld) { add('maquina', weld.team.children.find(o => o.name === 'maquina-de-solda')); add('chapa', weld.plate); }
    deck?.items.forEach(i => { add(i.id, i.fg.visible ? i.fg : i.wg); });
    return out;
  }
  function status() {
    const A = {};
    for (const [k, o] of Object.entries(at)) {
      if (!o) continue; o.updateWorldMatrix(true, true); o.getWorldPosition(wp); o.getWorldDirection(wd);
      bb.setFromObject(o);
      A[k] = { pos: wp.toArray().map(r3), facing: [r3(wd.x), r3(wd.z)], height: r3(bb.max.y - bb.min.y), gear: gearOf(o), visible: visibleNow(o), grip: rigs[k] ? r3(rigs[k].grip) : null };
    }
    return { at: A, weld: weld?.status() || {}, mewp: lift.status(), deck: deck?.status() || {}, obstacles: obstacles() };
  }
  update(lastS);
  return { group, update, status, at, rigs, anchors: { '1.1': SPOTS.weld, '2.3': SPOTS.coat, '2.1': SPOTS.paint, '2.4': deckAnchor } };
}

// ---------------------------------------------------------------- sonda (tools/test_people.cjs, model_shot)
export function peopleDemo(tex = {}) {
  const group = new THREE.Group();
  const ship = parcelDosReis(tex); group.add(ship);
  const inner = interiorModule(tex, { ship });
  const P = people(tex, { ship, interior: inner }); group.add(P.group);
  const X = xrayModule(ship, { interior: inner }); group.add(X.group);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(60, 80, 40); sun.castShadow = true; group.add(sun, sun.target);
  group.add(new THREE.HemisphereLight(0xdfeaf2, 0x6b6248, 0.6));
  const place = (s) => { const sh = s.ship, k = s.bob; ship.position.set(sh.x, k.heave, sh.z); ship.rotation.set(k.roll, sh.ry, k.pitch, 'YXZ'); };
  let last = stateAt(0);
  const update = (s) => { last = s; place(s); ship.userData.coat.update(s); inner.update(s); X.update(s); P.update(s); };
  const has = (o, pl) => (Array.isArray(o.material) ? o.material : [o.material]).every(m => (m.clippingPlanes || []).includes(pl));
  const status = () => {
    const st = P.status();
    const tk = inner.tank, sl = inner.slots;
    const dist = (o, s) => o ? r3(o.position.distanceTo(V(...s))) : 99;
    let clipped = true; [P.at.tankTech, P.at.hatchWatch].forEach(o => o?.traverse(m => { if ((m.isMesh || m.isSprite) && !has(m, X.planes.shipXray)) clipped = false; }));
    let weldReal = true; ship.getObjectByName('solda')?.traverse(m => { if (m.isMesh && ((m.material.clippingPlanes || []).includes(X.planes.shipReal) || m.children.some(c => c.userData.xrayTwin))) weldReal = false; });
    let deckXray = true, deckN = 0; ship.getObjectByName('conves-2.4')?.traverse(m => { if (m.isMesh && m.material.isMeshStandardMaterial) { deckN++; if (!has(m, X.planes.shipReal)) deckXray = false; } });
    return { ...st, coat: ship.userData.coat.status(), tank: { tankTech: dist(P.at.tankTech, sl.tankTech), hatchWatch: dist(P.at.hatchWatch, sl.hatchWatch), placeholders: (inner.placeholders || []).filter(o => o.parent).length, clipped },
      xray: { weldReal, deckXray: deckXray && deckN > 0 } };
  };
  const set = ({ t = rel('s1.1', 1.5) } = {}) => update(stateAt(t));
  update(last);
  return { group, update, status, set, people: P };
}

// ---------------------------------------------------------------- vitrine (model_shot): os seis personagens lado a lado, de frente para +z
export function peopleLineup() {
  const group = new THREE.Group();
  group.add(mesh(new THREE.BoxGeometry(9, 0.04, 3.4).translate(0.4, -0.02, 0.2), K.mat(0x6d7275, { rough: 0.85 }), 'piso', false));
  const row = (o, x, z = 0) => { o.position.set(x, 0, z); group.add(o); return o; };
  const w = welderRig(); w.placeTorch(0.5); row(w.W.group, -3.2, -0.3);
  group.add(mesh(new THREE.BoxGeometry(0.7, 0.55, 0.014).translate(-3.2 + 0.15, 0.565 + 0.275, -0.3 + 0.715), K.mat(0x9aa2a5, { rough: 0.45, metal: 0.55 }), 'chapa'));
  row(fireWatchRig().group, -1.9);
  const p = painterRig(V(0.15, -0.6, -0.4)); p.pose(0.6, 1); row(p.rig.group, -0.6);
  row(techRig().T.group, 0.7);
  row(watchRig().group, 2.0);
  const d = diverModel(); d.group.visible = true; d.person.group.position.set(0, 0.35, -0.9); row(d.group, 3.6, 0);
  return { group, update() {}, status: () => ({ heights: group.children.filter(o => o.isGroup).map(o => r3(new THREE.Box3().setFromObject(o).getSize(V()).y)) }) };
}
