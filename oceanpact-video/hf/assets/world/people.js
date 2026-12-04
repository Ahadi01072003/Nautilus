// people.js — pessoas e manutenção externa (Task 8; v2 Task 12, spec §9.6: tudo gradual).
//   • person({ ppe, seed }) e figure(o) vêm de figure.js (v2, Task 5): figura articulada de ~1,75 m, formas contínuas e
//     fechadas, tronco por revolução, pernas e braços por IK de duas barras em segmentos rígidos. Cada peça de EPI é uma
//     malha com nome (capacete, mascara, respirador, cinto, detector...).
//   • 1.1 solda e 2.4 troca de chapa do convés: hotwork.js (soldador e vigia de fogo chegam pelo portaló, montam manta,
//     extintor e PT; o cordão nasce atrás do arco; o corte avança pelo contorno, o pórtico troca a chapa, esmerilhadeira e
//     antiderrapante com rolo, pelo pintor do convés).
//   • 2.3/2.1 costado: painting.js (plataforma elevatória chega e sai andando, pintor embarca, jato/primer/tinta só onde o
//     leque toca; as camadas do costado são o campo de cobertura no tempo de coat.js, desenhado por vessels.js).
//   • 6.2 técnico de espaço confinado e vigia de escotilha: pessoas animadas do interior (interior.crew), só indexadas aqui.
//   • mergulhador com capacete comercial e umbilical (underwater.js posiciona e anima; fica oculto aqui).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as K from './kit.js';
import { SPOTS, stateAt } from './director.js';
import { rel } from './timeline.js';
import { parcelDosReis } from './vessels.js';
import { interior as interiorModule } from './interior.js';
import { xray as xrayModule } from './xray.js';
import { figure, person, MAT, torsoShell } from './figure.js';
import { hoseAlong } from './parts.js';
import { painting } from './painting.js';
import { hotwork, welderPose, fireWatchPose } from './hotwork.js';
export { person } from './figure.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const YUP = V(0, 1, 0);
const r3 = (v) => Math.round(v * 1000) / 1000;

// ---------------------------------------------------------------- geometria
const qFrom = (d) => new THREE.Quaternion().setFromUnitVectors(YUP, d.clone().normalize());
function cylAt(r, a, b, seg = 10, open = false, r2 = r) {   // cilindro entre dois pontos
  const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(r2, r, Math.max(0.001, L), seg, 1, open);
  g.applyQuaternion(qFrom(d)); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g;
}
const tube = (pts, r) => hoseAlong(pts.map(p => p.isVector3 ? p : V(...p)), r, null).geometry;   // mangueira fechada (pontas tampadas)
function mesh(g, m, name, cast = true) { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = true; o.userData.noEdges = true; return o; }
// EPI e ferramentas da pessoa: malhas com nome (as ferramentas soltas — userData.loose — contam como equipamento que ela leva)
const gearOf = (g) => { const s = new Set(); g.traverse(o => { if (o.isMesh && o.name) s.add(o.name); }); return [...s]; };
// caixa do corpo: sem as ferramentas soltas (tocha pendurada no corrimão, extintor no posto, rolo encostado na bandeja)
function bodyBox(o, box) {
  box.makeEmpty(); o.updateWorldMatrix(true, true); const tmp = new THREE.Box3();
  const walk = (n) => {
    if (n.userData.loose || !n.visible) return;
    if (n.isMesh && n.geometry) { if (!n.geometry.boundingBox) n.geometry.computeBoundingBox(); box.union(tmp.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld)); }
    n.children.forEach(walk);
  };
  walk(o); return box;
}

// ---------------------------------------------------------------- 6.2 personagens da vitrine (técnico e vigia de escotilha)
function techRig() {
  const T = figure({ helmet: 'white', gear: ['respirador', 'lanterna', 'detector', 'cinto'], fullFace: true,
    pelvis: [0, 0.9, 0.0], pitch: 0.12, headPitch: 0.15, ankles: { l: [0.13, 0.12, 0.1], r: [-0.13, 0.12, -0.08] }, elbows: { l: [0.7, -0.5, -0.3], r: [-0.7, -0.5, -0.3] } });
  T.group.name = 'tecnico-tanque'; T.group.userData.actor = 'tecnico-tanque';
  // lança de sucção (bico no fundo, à frente)
  const wTop = V(-0.02, 1.15, 0.30), wBot = V(0.06, 0.07, 0.55);
  T.group.add(mesh(cylAt(0.022, wBot, wTop, 10), K.mat(0x8c9196, { rough: 0.4, metal: 0.7 }), 'succao'));
  T.setHands({ r: wBot.clone().lerp(wTop, 0.97).add(V(-0.03, 0, 0)), l: wBot.clone().lerp(wTop, 0.86).add(V(0.03, 0, 0)) });
  return { T, wTop };
}
// vigia de escotilha: detector de gás na mão esquerda, rádio na direita, cabeça baixa para a abertura
function watchRig() {
  const Wt = figure({ helmet: 'yellow', gear: [], detectorInHand: true, pelvis: [0, 0.905, 0], headPitch: 0.4, ankles: { l: [0.12, 0.12, 0.05], r: [-0.12, 0.12, -0.04] },
    elbows: { l: [0.6, -0.6, -0.4], r: [-0.4, -1, 0.2] } });
  Wt.group.name = 'vigia-escotilha'; Wt.group.userData.actor = 'vigia-escotilha';
  const det = new THREE.Group(); det.position.set(0.09, 1.13, 0.33); det.rotation.x = -0.9; Wt.group.add(det);
  det.add(mesh(new RoundedBoxGeometry(0.065, 0.12, 0.035, 1, 0.01), MAT.accent(), 'detector'));
  det.add(mesh(new RoundedBoxGeometry(0.045, 0.04, 0.003, 1, 0.001).translate(0, 0.02, 0.0185), K.realize(new THREE.MeshStandardMaterial({ color: 0x0b1a10, emissive: 0x39ff88, emissiveIntensity: 0.9 })), 'detector'));
  const radio = new THREE.Group(); radio.position.set(-0.11, 1.47, 0.14); radio.rotation.set(-0.2, 0, 0.25); Wt.group.add(radio);
  radio.add(mesh(new RoundedBoxGeometry(0.055, 0.1, 0.035, 1, 0.01), MAT.dark(), 'radio'));
  radio.add(mesh(cylAt(0.006, V(0.015, 0.05, 0), V(0.015, 0.16, 0), 6), MAT.dark(), 'radio'));
  Wt.setHands({ l: V(0.09, 1.07, 0.29), r: V(-0.11, 1.4, 0.12) });
  return Wt;
}

// ---------------------------------------------------------------- 6.2 tanque: técnico e vigia de escotilha
// v2 (Task 11): os dois são pessoas animadas do interior (interior.crew, coreografia em choreo.js); aqui só são indexados
// ---------------------------------------------------------------- mergulhador (Task 9)
function diverModel() {
  const outer = new THREE.Group(); outer.name = 'mergulhador'; outer.userData.actor = 'mergulhador';
  const D = figure({ suit: { top: MAT.dry() }, suitName: 'roupa-seca', head: 'diver', fins: true, bailout: true, gear: ['cinto'],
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
export function seatedOperator({ helmet = 'white', suit = null, actor = null } = {}) {
  const P = figure({ suit: suit || { top: MAT.navy() }, helmet, gear: ['oculos'], pelvis: [0, 0.5, 0], pitch: -0.08, headPitch: 0.12,
    ankles: { l: [0.12, 0.1, 0.42], r: [-0.12, 0.1, 0.4] }, knees: { l: [0.08, 1, 1], r: [-0.08, 1, 1] },
    foot: { l: { dir: [0, -0.35, 1] }, r: { dir: [0, -0.35, 1] } }, elbows: { l: [0.5, -0.6, -0.2], r: [-0.5, -0.6, -0.2] } });
  P.group.name = 'operador'; if (actor) P.group.userData.actor = actor;
  P.setHands({ l: P.pts.T(0.17, 0.27, 0.36), r: P.pts.T(-0.17, 0.27, 0.36) });
  return P.group;
}

// pessoa genérica para outros módulos (Task 11: técnicos de END e calibração, supervisor, inspetor): opções de person(),
// com suit: nome da paleta (ex.: 'orange', 'navy') e vest: cor do colete refletivo (opcional). Devolve { group, pts, setHands }.
export function worker(o = {}) {
  const suit = typeof o.suit === 'string' ? { top: MAT[o.suit]() } : o.suit;
  const W = figure({ ...o, suit });
  if (o.vest) {   // colete refletivo sobre o macacão, com faixa
    W.body.add(mesh(torsoShell(0.06, 0.52, 0.02, 0.004, 8), K.mat(o.vest, { rough: 0.6, emissive: o.vest, ei: 0.12 }), 'colete'));
    W.body.add(mesh(torsoShell(0.305, 0.34, 0.027, 0.0, 2), MAT.refl(), 'faixas'));
  }
  W.group.name = o.name || 'pessoa'; if (o.actor || o.name) W.group.userData.actor = o.actor || o.name;
  return W;
}

export function tenderRig() {
  const Tn = figure({ suit: { top: MAT.navy() }, helmet: 'white', gear: [], pelvis: [0, 0.9, 0], pitch: 0.2, headPitch: 0.3,
    ankles: { l: [0.15, 0.12, 0.12], r: [-0.15, 0.12, -0.14] }, elbows: { l: [0.7, -0.5, -0.2], r: [-0.7, -0.5, -0.2] } });
  Tn.group.name = 'auxiliar-mergulho'; Tn.group.userData.actor = 'auxiliar-mergulho';
  Tn.body.add(mesh(torsoShell(0.05, 0.52, 0.035, 0.004, 8), MAT.vest(), 'colete'));   // colete salva-vidas
  const hands = { l: V(0.1, 1.0, 0.44), r: V(-0.07, 1.1, 0.38) };
  Tn.setHands(hands);
  return { rig: Tn, group: Tn.group, hands };
}

// ---------------------------------------------------------------- módulo
export function people(tex = {}, { ship = null, interior = null } = {}) {
  const group = new THREE.Group(); group.name = 'pessoas';
  const paint = ship ? painting(ship) : null; if (paint) group.add(paint.group);
  const hot = ship ? hotwork(ship) : null; if (hot) group.add(hot.group);
  const crew = interior?.crew ? { tech: interior.crew.tankTech, watch: interior.crew.hatchWatch } : null;
  const dv = diverModel(); group.add(dv.group);
  const at = { welder: hot?.at.welder, fireWatch: hot?.at.fireWatch, deckPainter: hot?.at.deckPainter, painter: paint?.painter, tankTech: crew?.tech.group, hatchWatch: crew?.watch.group, diver: dv.group };
  const rigs = { welder: hot?.rigs.welder, fireWatch: hot?.rigs.fireWatch, deckPainter: hot?.rigs.deckPainter, painter: paint?.rig, tankTech: crew?.tech.rig, hatchWatch: crew?.watch.rig, diver: dv.person };
  let lastS = stateAt(0);
  function update(s) { lastS = s; paint?.update(s); hot?.update(s); }
  const bb = new THREE.Box3(), wp = V(), wd = V();
  const visibleNow = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  function obstacles() {
    const out = {};
    const add = (id, o, body = false) => {
      if (!o || !visibleNow(o)) return; o.updateWorldMatrix(true, true);
      if (body) bodyBox(o, bb); else bb.setFromObject(o);
      if (!bb.isEmpty()) out[id] = [bb.min.toArray().map(r3), bb.max.toArray().map(r3)];
    };
    Object.entries(at).forEach(([k, o]) => add(k, o, true));
    Object.entries(paint?.obstacles || {}).forEach(([k, o]) => add(k, o));
    Object.entries(hot?.obstacles || {}).forEach(([k, o]) => add(k, o));
    return out;
  }
  function status() {
    const A = {};
    for (const [k, o] of Object.entries(at)) {
      if (!o) continue; o.updateWorldMatrix(true, true); o.getWorldPosition(wp); o.getWorldDirection(wd);
      bodyBox(o, bb);
      A[k] = { pos: wp.toArray().map(r3), facing: [r3(wd.x), r3(wd.z)], height: r3(bb.max.y - bb.min.y), gear: gearOf(o), visible: visibleNow(o), grip: rigs[k] ? r3(rigs[k].grip) : null };
    }
    const ps = paint?.status() || {}, hs = hot?.status() || {};
    return { at: A, weld: hs.weld || {}, plate: hs.plate || {}, grinder: hs.grinder ?? 0, nonslip: hs.nonslip ?? 0, platform: ps, mist: ps.mist ?? 0, dust: ps.dust ?? 0, obstacles: obstacles() };
  }
  update(lastS);
  return { group, update, status, at, rigs, anchors: { '1.1': SPOTS.weld, '2.3': SPOTS.coat, '2.1': SPOTS.paint, '2.4': SPOTS.deckRepair } };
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
    let painterReal = true; P.at.painter?.traverse(m => { if (m.isMesh && (m.material.clippingPlanes || []).includes(X.planes.shipXray)) painterReal = false; });   // material compartilhado não herda o corte do interior
    let weldReal = true; ship.getObjectByName('solda')?.traverse(m => { if (m.isMesh && ((m.material.clippingPlanes || []).includes(X.planes.shipReal) || m.children.some(c => c.userData.xrayTwin || c.userData.xrayFar))) weldReal = false; });
    let deckXray = true, deckN = 0; ship.getObjectByName('conves-2.4')?.traverse(m => { if (m.isMesh && !m.userData.xrayFar && !m.userData.xrayTwin && m.material.isMeshStandardMaterial) { deckN++; if (!has(m, X.planes.shipReal)) deckXray = false; } });   // v2: a cópia da metade de lá tem os planos dela
    return { ...st, coat: ship.userData.coat.status(), tank: { tankTech: dist(P.at.tankTech, sl.tankTech), hatchWatch: dist(P.at.hatchWatch, sl.hatchWatch), placeholders: (inner.placeholders || []).filter(o => o.parent).length, clipped },
      xray: { weldReal, deckXray: deckXray && deckN > 0, painterReal } };
  };
  const set = ({ t = rel('s1.1', 1.5) } = {}) => update(stateAt(t));
  update(last);
  return { group, update, status, set, people: P };
}

// ---------------------------------------------------------------- vitrine (model_shot): os personagens lado a lado, de frente para +z
export function peopleLineup() {
  const group = new THREE.Group();
  group.add(mesh(new RoundedBoxGeometry(9, 0.04, 5, 2, 0.01).translate(0.4, -0.02, -0.4), K.mat(0x6d7275, { rough: 0.85 }), 'piso', false));
  const row = (o, x, z = 0) => { o.position.set(x, 0, z); group.add(o); return o; };
  row(welderPose().group, -3.2, -0.3);
  group.add(mesh(new RoundedBoxGeometry(0.7, 0.55, 0.014, 1, 0.003).translate(-3.2 + 0.15, 0.565 + 0.275, -0.3 + 0.715), K.mat(0x9aa2a5, { rough: 0.45, metal: 0.55 }), 'chapa'));
  row(fireWatchPose().group, -1.9);
  const pn = person({ ppe: 'paint', seed: 7, actor: 'pintor' }); pn.pose('reach', 1); row(pn.group, -0.6);
  row(techRig().T.group, 0.7);
  row(watchRig().group, 2.0);
  const d = diverModel(); d.group.visible = true; d.person.group.position.set(0, 0.35, -0.9); row(d.group, 3.6, 0);
  [['weld', 'kneel'], ['paint', 'reach'], ['inspect', 'point'], ['diver', 'idle'], ['lookout', 'walk'], ['crew', 'carry']].forEach(([k, p], i) => {
    const pp = person({ ppe: k, seed: i }); pp.pose(p, p === 'walk' ? 0.25 : 1); row(pp.group, -3.2 + i * 1.3, -1.4);
  });
  return { group, update() {}, status: () => ({ heights: group.children.filter(o => o.isGroup).map(o => r3(new THREE.Box3().setFromObject(o).getSize(V()).y)) }) };
}
