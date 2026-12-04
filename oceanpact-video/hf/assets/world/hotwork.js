// hotwork.js — trabalho a quente no convés de ré (spec §9.6, Task 12): solda da borda falsa (1.1) e troca da chapa do
// convés (2.4). Tudo segue chegada → preparação → execução → resultado → saída, sem nada surgir do nada:
//   1.1 soldador e vigia de fogo esperam no cais desde o começo do filme, sobem pelo portaló e andam até a borda falsa de
//       bombordo. O vigia leva a manta enrolada no ombro e o extintor: põe o extintor no posto, ajoelha, estende a manta (o
//       rolo encolhe enquanto ela cresce) e pendura a PT na alça da máquina de solda. O soldador pega a tocha no corrimão,
//       ajoelha e só então abre o arco (vigia, manta, extintor e PT presentes): o cordão nasce atrás da tocha e esfria de
//       laranja a cinza. No fim ele pendura a tocha e os dois seguem para o 2.4 (o vigia fica de guarda mais um pouco).
//   2.4 o soldador risca o contorno com giz e corta com a tocha plasma longa, em pé, em três posições, fora de quadro de
//       1.4 a 6.4 (a câmera chega no fim do contorno). O pórtico com dois guinchos magnéticos tira a chapa velha para
//       bombordo e assenta a nova no furo (o vigia aperta a botoeira); o soldador ponteia, ajoelha e passa a esmerilhadeira;
//       o pintor do convés passa o antiderrapante com rolo de cabo longo, em passadas, com brilho úmido que seca.
// Material só aparece onde a ferramenta toca: cordão, sangria do corte, giz e antiderrapante são linhas/planos com o instante
// em que a ferramenta passou por cada ponto (o shader descarta o que ainda não foi feito; nada troca de visibilidade).
// Pessoas no mundo (postas pelo matrixWorld do navio quando estão a bordo); ferramentas são filhas da pessoa (seguem a mão ou
// ficam onde foram deixadas, com userData.loose: não entram na caixa do corpo). Peças fixas: 'solda' (sempre real no raio-X)
// e 'conves-2.4' (seguem o raio-X do navio) no grupo do navio.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './kit.js';
import * as fx from './fx.js';
import { roundedBox, hoseAlong } from './parts.js';
import { person, MAT, blend } from './figure.js';
import { poseOf } from './crew.js';
import { Script, GANGWAY, shipW } from './choreo.js';
import { SPOTS, BERTH, toShipLocal } from './director.js';
import { rel } from './timeline.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const YAX = V(0, 1, 0), ZAX = V(0, 0, 1), ONE = V(1, 1, 1);
const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, v) => { const u = clamp01((v - a) / (b - a)); return u * u * (3 - 2 * u); };
const inW = (t, w) => clamp01((t - w[0]) / (w[1] - w[0]));
const win = (t, w, a = 0.12) => sstep(w[0], w[0] + a, t) * (1 - sstep(w[1] - a, w[1], t));
const L3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const solid = (m, name, cast = true) => { m.name = name; m.castShadow = cast; m.receiveShadow = true; m.userData.noEdges = true; return m; };
const rb = (w, h, d, r, mat, name) => solid(roundedBox(w, h, d, r, mat), name);
const cylM = (rt, rbt, h, seg, mat, name) => solid(new THREE.Mesh(new THREE.CylinderGeometry(rt, rbt, h, seg), mat), name);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
// cilindro de altura 1 (eixo y) esticado entre dois pontos do pai
const span = (o, a, b) => { const d = b.clone().sub(a), L = d.length(); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(YAX, d.normalize()); o.scale.set(1, Math.max(1e-3, L), 1); return o; };
const rod = (a, b, r, mat, name, seg = 10) => span(cylM(r, r, 1, seg, mat, name), a, b);
const qDir = (d, up = null) => {   // +z → d (com +y o mais perto possível de up)
  const z = d.clone().normalize(); if (!up) return new THREE.Quaternion().setFromUnitVectors(ZAX, z);
  const x = V().crossVectors(up, z).normalize(), y = V().crossVectors(z, x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
};

// ---------------------------------------------------------------- material com instante de passagem (cordão, sangria, giz)
// aS = comprimento de arco do vértice; segs = [[s0, s1, t0, t1], ...]: o ponto s é feito no instante interpolado; antes, descartado.
// hot: brilho do metal recém-feito (branco-laranja → vermelho → apagado em `cool` s)
function timedMaterial({ color, rough = 0.6, metal = 0.5, segs, hot = 1, cool = 2.5 }) {
  const U = { uT: { value: -1e4 }, uSeg: { value: segs.map(s => new THREE.Vector4(...s)) } };
  while (U.uSeg.value.length < 4) U.uSeg.value.push(new THREE.Vector4(1e9, 1e9, 1e9, 1e9));
  const m = K.realize(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = U.uT; sh.uniforms.uSeg = U.uSeg;
    sh.vertexShader = 'attribute float aS;\nvarying float vS;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vS = aS;');
    sh.fragmentShader = 'uniform float uT;\nuniform vec4 uSeg[4];\nvarying float vS;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float tp = 1e9;
  for (int i = 0; i < 4; i++) { vec4 g = uSeg[i]; if (vS >= g.x - 1e-4 && vS <= g.y + 1e-4) { tp = mix(g.z, g.w, clamp((vS - g.x) / max(1e-5, g.y - g.x), 0.0, 1.0)); break; } }
  if (tp > uT) discard;
  float age = uT - tp;
  vec3 hc = mix(vec3(1.0, 0.8, 0.5) * 7.0, vec3(1.0, 0.22, 0.04) * 2.4, smoothstep(0.0, 0.35, age));
  totalEmissiveRadiance += ${hot.toFixed(3)} * hc * (1.0 - smoothstep(0.25, ${cool.toFixed(3)}, age));`);
  };
  m.customProgramCacheKey = () => `timed-line-${hot}-${cool}`;
  return { m, U };
}
// tubo por uma polilinha (cilindros fechados e esferas nos cantos) com o atributo aS
function polyTube(pts, r, seg = 8) {
  const parts = []; let s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], L = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r, r, L, seg, 1, false), p = g.attributes.position, aS = new Float32Array(p.count);
    for (let k = 0; k < p.count; k++) aS[k] = s + p.getY(k) + L / 2;
    g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(YAX, b.clone().sub(a).normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(g); s += L;
    if (i < pts.length - 2) { const sp = new THREE.SphereGeometry(r, seg, 6); sp.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(sp.attributes.position.count).fill(s), 1)); sp.translate(b.x, b.y, b.z); parts.push(sp); }
  }
  return { geometry: mergeGeometries(parts, false), length: s };
}
// troca a geometria de uma malha (e da cópia "longe" do raio-X, se houver) sem trocar a malha nem o material
function setGeo(mesh, g) {
  const old = mesh.geometry; mesh.geometry = g;
  mesh.children.forEach(c => { if (c.userData.xrayFar || c.userData.xrayTwin) c.geometry = g; });
  if (old && old !== g) old.dispose();
}

// ---------------------------------------------------------------- ferramentas e peças (origem na empunhadura; +z = ponta)
function migTorch() {   // tocha MIG: ponta em (0, -0.03, 0.26); traseira (cabo) em (0, 0, -0.08)
  const g = new THREE.Group(); g.name = 'tocha';
  g.add(at(cylM(0.02, 0.018, 0.15, 12, MAT.dark(), 'tocha'), 0, 0, 0)); g.children[0].rotation.x = Math.PI / 2;
  g.add(rod(V(0, 0, 0.07), V(0, -0.02, 0.2), 0.012, MAT.dark(), 'tocha'));
  g.add(rod(V(0, -0.02, 0.2), V(0, -0.03, 0.26), 0.011, MAT.chrome(), 'tocha'));
  g.add(at(rb(0.012, 0.02, 0.03, 0.004, MAT.accent(), 'tocha'), 0, -0.022, 0.02));   // gatilho
  return { group: g, tip: V(0, -0.03, 0.26), rear: V(0, 0, -0.08), dir: V(0, -0.03, 0.26).normalize() };
}
function plasmaTorch() {   // tocha plasma de haste longa (corte em pé): empunhadura em 0, bico em (0, 0, 1.05)
  const g = new THREE.Group(); g.name = 'tocha-plasma';
  const prof = [[0, -0.1], [0.021, -0.1], [0.024, -0.07], [0.024, 0.11], [0.016, 0.14], [0.013, 0.16], [0.013, 0.95], [0.02, 0.97], [0.02, 1.01], [0.012, 1.05], [0, 1.05]];
  const body = solid(new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 14), MAT.dark()), 'tocha-plasma');
  body.rotation.x = Math.PI / 2; g.add(body);
  g.add(at(rb(0.012, 0.03, 0.05, 0.004, MAT.accent(), 'tocha-plasma'), 0, -0.026, 0.03));
  g.add(at(cylM(0.022, 0.022, 0.03, 12, MAT.chrome(), 'tocha-plasma'), 0, 0, 0.99)); g.children[2].rotation.x = Math.PI / 2;
  return { group: g, tip: V(0, 0, 1.05), rear: V(0, 0, -0.1), len: 1.05 };
}
function grinder() {   // esmerilhadeira angular: empunhadura traseira em 0, corpo ao longo de +z, disco no fim (eixo y)
  const g = new THREE.Group(); g.name = 'esmerilhadeira';
  const c = cylM(0.032, 0.03, 0.24, 14, K.mat(0x1f6a3a, { rough: 0.5 }), 'esmerilhadeira'); c.rotation.x = Math.PI / 2; c.position.z = 0.08; g.add(c);
  g.add(at(rb(0.07, 0.06, 0.07, 0.012, K.mat(0x55595d, { rough: 0.4, metal: 0.6 }), 'esmerilhadeira'), 0, -0.01, 0.23));
  g.add(at(cylM(0.062, 0.062, 0.006, 24, K.mat(0x3a3a3a, { rough: 0.8 }), 'disco'), 0, -0.05, 0.24));
  g.add(at(cylM(0.066, 0.066, 0.03, 24, K.mat(0x8c9196, { rough: 0.4, metal: 0.7 }), 'disco'), 0, -0.025, 0.215));   // capa (meia-lua simplificada)
  g.add(rod(V(0, 0, 0.2), V(0.12, 0.0, 0.2), 0.013, MAT.dark(), 'esmerilhadeira'));   // punho lateral
  return { group: g, disc: V(0, -0.055, 0.24), side: V(0.12, 0, 0.2) };
}
function longRoller() {   // rolo de cabo longo (1,8 m): empunhadura em 0, rolo (eixo x) na ponta
  const g = new THREE.Group(); g.name = 'rolo';
  g.add(rod(V(0, 0, -0.05), V(0, 0, 1.72), 0.012, K.mat(0xd8b21c, { rough: 0.5 }), 'rolo'));
  g.add(rod(V(0, 0, 1.72), V(0, -0.04, 1.8), 0.008, MAT.chrome(), 'rolo'));
  g.add(rod(V(-0.24, -0.04, 1.8), V(0.24, -0.04, 1.8), 0.006, MAT.chrome(), 'rolo'));
  const head = new THREE.Group(); head.position.set(0, -0.04, 1.8); g.add(head);
  const cyl = cylM(0.04, 0.04, 0.46, 18, K.mat(0x5b6763, { rough: 0.95 }), 'rolo'); cyl.rotation.z = Math.PI / 2; head.add(cyl);
  return { group: g, head, headAt: V(0, -0.04, 1.8), R: 0.04, len: 1.8 };
}
function extinguisher() {   // extintor de pó: origem na alça, corpo pendurado abaixo (fundo em y = −0,55)
  const g = new THREE.Group(); g.name = 'extintor';
  const body = [[0, -0.55], [0.078, -0.55], [0.085, -0.542], [0.085, -0.115], [0.077, -0.09], [0.055, -0.074], [0.03, -0.069], [0, -0.0675]];
  g.add(solid(new THREE.Mesh(new THREE.LatheGeometry(body.map(([r, y]) => new THREE.Vector2(r, y)), 20), MAT.red()), 'extintor'));
  g.add(at(cylM(0.03, 0.035, 0.07, 12, MAT.chrome(), 'extintor'), 0, -0.075, 0));
  g.add(at(rb(0.03, 0.02, 0.14, 0.006, MAT.chrome(), 'extintor'), 0, -0.02, 0.03));
  g.add(at(rb(0.1, 0.12, 0.006, 0.002, K.mat(0xf2f2f2, { rough: 0.6 }), 'extintor'), 0, -0.3, 0.085));   // rótulo
  g.add(solid(hoseAlong([V(0.02, -0.08, 0.04), V(0.07, -0.18, 0.07), V(0.09, -0.35, 0.03), V(0.088, -0.42, 0.0)], 0.011, MAT.dark()), 'extintor'));   // mangueira presa ao corpo
  return g;
}
function ptTexture() {   // cartão da permissão de trabalho (canvas)
  const c = document.createElement('canvas'); c.width = 512; c.height = 384; const x = c.getContext('2d');
  x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 512, 384); x.fillStyle = '#ff6a1a'; x.fillRect(0, 0, 512, 92);
  x.fillStyle = '#ffffff'; x.font = 'bold 34px Montserrat, Arial, sans-serif'; x.fillText('PERMISSÃO DE TRABALHO', 22, 44); x.font = 'bold 28px Montserrat, Arial, sans-serif'; x.fillText('TRABALHO A QUENTE', 22, 80);
  x.fillStyle = '#16202a'; x.font = '600 24px Montserrat, Arial, sans-serif'; x.fillText('PT Nº 0412  ·  VÁLIDA 08:00–17:00', 22, 130);
  x.font = '600 26px Montserrat, Arial, sans-serif';
  ['Vigia de fogo', 'Extintor no local', 'Manta antichama', 'Gás: 0% LIE'].forEach((t, i) => { x.fillStyle = '#1e9e57'; x.fillText('✓', 30, 182 + i * 50); x.fillStyle = '#16202a'; x.fillText(t, 70, 182 + i * 50); });
  x.strokeStyle = '#16202a'; x.lineWidth = 6; x.strokeRect(3, 3, 506, 378);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function ptCard() {   // origem no furo do cordão (topo), cartão pendurado abaixo, frente em +z
  const g = new THREE.Group(); g.name = 'etiqueta-pt';
  const tagM = K.realize(new THREE.MeshStandardMaterial({ map: ptTexture(), roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0 })); tagM.emissiveMap = tagM.map;
  g.add(at(rb(0.215, 0.165, 0.004, 0.0015, K.mat(0xf4f1ea, { rough: 0.7 }), 'etiqueta-pt'), 0, -0.1, 0));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.15), tagM); face.name = 'etiqueta-pt'; face.userData.open = true; face.userData.noEdges = true; face.position.set(0, -0.1, 0.0025); g.add(face);
  g.add(at(solid(new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.003, 6, 14), MAT.chrome()), 'etiqueta-pt'), 0, -0.012, 0));
  return { group: g, tagM };
}

// ---------------------------------------------------------------- pessoa do roteiro ('quay' = mundo; 'ship' = local do navio)
function actor(ppe, seed, id, ship, root, onShip = false, aboard = null) {   // onShip: root é um grupo preso ao navio (só quadro 'ship');
  // aboard: grupo preso ao navio que recebe a pessoa enquanto ela está no quadro 'ship' (anda com o navio, sem arrasto no mundo)
  const P = person({ ppe, seed, actor: id }); P.group.name = id; root.add(P.group);
  const Qs = new THREE.Quaternion(), Qy = new THREE.Quaternion(), W = V();
  const place = (c) => {
    if (onShip) { P.group.position.set(...c.pos); P.group.quaternion.setFromAxisAngle(YAX, c.ry); }
    else if (aboard) {
      const want = c.frame === 'ship' ? aboard : root; if (P.group.parent !== want) want.add(P.group);
      want.updateWorldMatrix(true, false);   // o navio pode ter andado neste quadro
      P.group.position.set(...c.pos); P.group.quaternion.setFromAxisAngle(YAX, c.ry);
    }
    else if (c.frame === 'ship') { W.set(...c.pos).applyMatrix4(ship.matrixWorld); ship.getWorldQuaternion(Qs); Qy.setFromAxisAngle(YAX, c.ry); P.group.quaternion.copy(Qs).multiply(Qy); P.group.position.copy(W); }
    else { P.group.position.set(...c.pos); P.group.quaternion.setFromAxisAngle(YAX, c.ry); }
    P.group.updateMatrixWorld(true);
  };
  const local = (wp) => P.group.worldToLocal(wp.clone());   // mundo → corpo
  const world = (bp) => bp.clone().applyMatrix4(P.group.matrixWorld);   // corpo → mundo
  const pose = (c) => { const P1 = poseOf(c.pose); return c.prev ? blend(poseOf(c.prev), P1, sstep(0, 1, c.w)) : P1; };
  return { P, rig: P.rig, group: P.group, place, local, world, pose };
}
// ferramenta solta (filha da pessoa): transformação no mundo → local do dono; não entra na caixa do corpo
const M4a = new THREE.Matrix4(), M4b = new THREE.Matrix4();
function putWorld(child, owner, wp, wq) { M4a.compose(wp, wq, ONE); M4b.copy(owner.matrixWorld).invert().multiply(M4a); M4b.decompose(child.position, child.quaternion, child.scale); }
const loose = (o) => { o.userData.loose = true; return o; };

// ---------------------------------------------------------------- o módulo
export function hotwork(ship) {
  const group = new THREE.Group(); group.name = 'trabalho-a-quente';
  const hull = ship.userData.hull || { zs: () => 9.5, top: () => 4.9 };
  const DECK = 3.41, DS = 3.4;                       // onde se pisa; topo da chapa do convés
  const wx = toShipLocal(BERTH, SPOTS.weld)[0], zIn = -(hull.zs(wx, 4.1) - 0.03), railY = hull.top(wx);
  const plateY = DECK + 0.565;
  const SL = (x, y, z) => V(x, y, z).applyMatrix4(ship.matrixWorld);           // local do navio → mundo
  const shipQ = () => ship.getWorldQuaternion(new THREE.Quaternion());
  const LOC = (q) => shipQ().multiply(q);                                       // rotação local do navio → mundo

  // ================================================================ 1.1 — peças fixas no navio ('solda', sempre real)
  const g11 = new THREE.Group(); g11.name = 'solda'; g11.userData.xraySkip = true; ship.add(g11);
  g11.add(at(rb(0.95, 0.55, 0.014, 0.003, K.mat(0x9aa2a5, { rough: 0.45, metal: 0.55 }), 'chapa'), wx, plateY + 0.275, zIn + 0.009));
  const SEAM = [V(wx - 0.05, plateY + 0.004, zIn + 0.009), V(wx + 0.4, plateY + 0.004, zIn + 0.009)];
  const ARC = [rel('s1.1', 1.4), rel('s1.1', 2.75)];
  const beadT = timedMaterial({ color: 0x3c3f42, rough: 0.7, metal: 0.6, segs: [[0, 0.45, ...ARC]], hot: 1, cool: 2.6 });
  const bead = solid(new THREE.Mesh(polyTube(SEAM, 0.012, 8).geometry, beadT.m), 'cordao', false); g11.add(bead);
  // máquina de solda num carrinho, de frente para dentro, alça em cima (a PT fica pendurada nela)
  // máquina a ré da junta (a vante fica a maleta do ultrassom do 5.1), com a alça de través para a câmera do 1.1
  const CAM11 = toShipLocal(BERTH, [-1.2, 0, 36.2]);
  const MACH = V(wx - 1.35, DECK, zIn + 0.5), cardYaw = Math.atan2(CAM11[0] - MACH.x, CAM11[2] - MACH.z), machYaw = cardYaw - Math.PI;
  const mach = new THREE.Group(); mach.name = 'maquina-de-solda'; mach.position.copy(MACH); mach.rotation.y = machYaw; g11.add(mach);
  const blue = K.mat(0x1f5fa8, { rough: 0.45, metal: 0.3 }), dark = MAT.dark();
  mach.add(at(rb(0.5, 0.42, 0.3, 0.02, blue, 'maquina-de-solda'), 0, 0.33, 0));
  mach.add(at(rb(0.36, 0.24, 0.012, 0.004, dark, 'maquina-de-solda'), 0, 0.36, 0.152));
  mach.add(at(cylM(0.025, 0.025, 0.012, 14, MAT.chrome(), 'maquina-de-solda'), -0.08, 0.38, 0.162)); mach.children[2].rotation.x = Math.PI / 2;
  mach.add(at(rb(0.52, 0.04, 0.34, 0.01, dark, 'maquina-de-solda'), 0, 0.1, 0));
  [-0.2, 0.2].forEach(x => { const w = cylM(0.06, 0.06, 0.04, 14, MAT.rubber(), 'maquina-de-solda'); w.rotation.z = Math.PI / 2; at(w, x, 0.06, -0.1); mach.add(w); });
  const HANDLE_Y = 0.68;
  mach.add(rod(V(-0.2, 0.54, 0), V(-0.2, HANDLE_Y, 0), 0.012, MAT.chrome(), 'maquina-de-solda'), rod(V(0.2, 0.54, 0), V(0.2, HANDLE_Y, 0), 0.012, MAT.chrome(), 'maquina-de-solda'),
    rod(V(-0.21, HANDLE_Y, 0), V(0.21, HANDLE_Y, 0), 0.014, MAT.chrome(), 'maquina-de-solda'));
  const SOCKET = V(0.12, 0.3, 0.16);   // saída do cabo (local da máquina)
  const machW = (p) => p.clone().applyEuler(new THREE.Euler(0, machYaw, 0)).add(MACH);   // local da máquina → local do navio
  const cableM = K.mat(0x17191b, { rough: 0.7 });
  const cable11 = solid(new THREE.Mesh(new THREE.BufferGeometry(), cableM), 'cabo-solda', false); g11.add(cable11);
  // manta antichama: a parte estendida cresce do lado de dentro (z0) para a borda falsa, junto com o rolo
  const BL = { x0: wx - 0.75, x1: wx + 0.75, z0: zIn + 1.17, z1: zIn + 0.07 };
  const blanketM = K.mat(0xb3a582, { rough: 0.95 });
  const blanket = solid(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.006, 1), blanketM), 'manta', false); g11.add(blanket);
  // zona de trabalho a quente (efeito) e luz do arco (sempre na cena, para não recompilar shaders)
  const zone = fx.perimeter([[wx - 1.75, zIn + 0.15], [wx + 1.75, zIn + 0.15], [wx + 1.75, zIn + 2.45], [wx - 1.75, zIn + 2.45]], 0xff6a1a, { width: 0.07, y: 0, fill: 0.05 });
  zone.group.position.y = DECK + 0.015; g11.add(zone.group);
  const arcLight = new THREE.PointLight(0xffb070, 0, 9, 2); group.add(arcLight);
  const sp11 = fx.sparks({ seed: 11, origin: [0, 0, 0], floorY: -(plateY - DECK) - 0.01, count: 170, speed: 3.0, cone: 1.0, dir: [0, 0.35, 1], light: false }); group.add(sp11.group);

  // ================================================================ 2.4 — peças fixas no navio ('conves-2.4', seguem o raio-X)
  const g24 = new THREE.Group(); g24.name = 'conves-2.4'; ship.add(g24);
  const PC = { x: -36, z: -2, hx: 0.3, hz: 0.5 };   // chapa: 0,6 (x) × 1,0 (z)
  const rustM = K.mat(0x7b5338, { tri: 'painted', triScale: 2.2, aS: 0.95, nS: 1.5, rough: 0.95, metal: 0.25 });
  const primerM = K.mat(0x8e9699, { rough: 0.6, metal: 0.3 });
  const steelM = K.mat(0x8e9499, { rough: 0.38, metal: 0.75 }), yel = K.mat(0xe2a417, { rough: 0.5, metal: 0.25 });
  g24.add(at(rb(0.6, 0.005, 1.0, 0.0015, K.mat(0x0b0c0d, { rough: 1 }), 'furo'), PC.x, DS + 0.0005, PC.z));   // furo (escondido sob a chapa velha)
  const oldPlate = rb(0.6, 0.012, 1.0, 0.003, rustM, 'chapa-velha'); oldPlate.userData.prop = 'chapa-velha'; oldPlate.userData.vmax = 4; oldPlate.userData.noXrayTwin = true; g24.add(oldPlate);
  const newPlate = rb(0.6, 0.012, 1.0, 0.003, primerM, 'chapa-nova'); newPlate.userData.prop = 'chapa-nova'; newPlate.userData.vmax = 4; newPlate.userData.noXrayTwin = true; g24.add(newPlate);
  // contorno (giz, riscado pelo soldador) e sangria do corte (incandescente atrás da tocha)
  const ring = (o, y) => [V(PC.x, y, PC.z + PC.hz + o), V(PC.x + PC.hx + o, y, PC.z + PC.hz + o), V(PC.x + PC.hx + o, y, PC.z - PC.hz - o), V(PC.x - PC.hx - o, y, PC.z - PC.hz - o), V(PC.x - PC.hx - o, y, PC.z + PC.hz + o), V(PC.x, y, PC.z + PC.hz + o)];
  const KERF = ring(0.003, DS + 0.002), CHALK = ring(0.03, DS + 0.001);
  const kerfPT = polyTube(KERF, 0.005, 6), kerfLen = kerfPT.length, chalkPT = polyTube(CHALK, 0.005, 6);
  // três trechos do contorno (em fração de 3,2 m: vante e metade de boreste | boreste até o canto de ré | ré e bombordo)
  const CUT = [[0, 1.3, rel('s1.4', 2.7), rel('s6.3', 1.0)], [1.3, 1.9, rel('s6.3', 2.8), rel('s6.4', 4.0)], [1.9, 3.2, rel('s6.4', 5.7), rel('s2.4', 0.95)]]   // 65,7–73 | 74,8–79 | 80,7–84,95
    .map(([a, b, t0, t1]) => [a * kerfLen / 3.2, b * kerfLen / 3.2, t0, t1]);
  const kerfT = timedMaterial({ color: 0x0e0f10, rough: 0.9, metal: 0.2, segs: CUT, hot: 1.2, cool: 3.0 });
  g24.add(solid(new THREE.Mesh(kerfPT.geometry, kerfT.m), 'sangria', false)); g24.children[g24.children.length - 1].userData.noXrayTwin = true;
  const CHALK_T = [rel('s1.4', 0.55), rel('s1.4', 1.05)];   // 63,55–64,05
  const chalkT = timedMaterial({ color: 0xe9e6dc, rough: 0.95, metal: 0, segs: [[0, chalkPT.length, ...CHALK_T]], hot: 0, cool: 1 });
  g24.add(solid(new THREE.Mesh(chalkPT.geometry, chalkT.m), 'giz', false)); g24.children[g24.children.length - 1].userData.noXrayTwin = true;
  // antiderrapante: plano sobre a chapa nova, coberto onde o rolo já passou (duas faixas de 0,46 m), brilho úmido que seca
  const PASS = [{ x0: -36.16, x1: -35.7, t: rel('s2.4', 2.4), d: 0.4 }, { x0: -36.3, x1: -35.84, t: rel('s2.4', 3.3), d: 0.4 }];   // empurra de z −1,5 a −2,5 em d s; volta
  const NS_U = { uT: { value: -1e4 }, uP: { value: PASS.map(p => new THREE.Vector4(p.x0, p.x1, p.t, p.d)) } };
  const nsM = K.realize(new THREE.MeshStandardMaterial({ color: 0x5b6763, roughness: 0.85, metalness: 0.05 }));
  nsM.onBeforeCompile = (sh) => {
    sh.uniforms.uT = NS_U.uT; sh.uniforms.uP = NS_U.uP;
    sh.vertexShader = 'varying vec2 vXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vXZ = position.xz;');
    sh.fragmentShader = 'uniform float uT;\nuniform vec4 uP[2];\nvarying vec2 vXZ;\nfloat nsWet = 0.0;\n' + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  float tp = 1e9;
  for (int i = 0; i < 2; i++) { vec4 p = uP[i]; if (vXZ.x >= p.x - 1e-4 && vXZ.x <= p.y + 1e-4) tp = min(tp, p.z + p.w * clamp((-1.5 - vXZ.y) / 1.0, 0.0, 1.0)); }
  if (tp > uT) discard;
  nsWet = 1.0 - smoothstep(0.0, 1.5, uT - tp);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.12, nsWet);');
  };
  nsM.customProgramCacheKey = () => 'antiderrapante-v1';
  { const gNS = new THREE.PlaneGeometry(0.6, 1.0).rotateX(-Math.PI / 2); gNS.translate(PC.x, DS + 0.0135, PC.z); const m = solid(new THREE.Mesh(gNS, nsM), 'antiderrapante', false); m.userData.open = true; m.userData.noXrayTwin = true; g24.add(m); }
  // pórtico: dois quadros (postes em x −36,6 e −35,4) nas pontas z −3,95 e 0 e a viga de rolamento em x −36, a 2,2 m
  const GZ = [-3.95, 0.0], BEAM_Y = DS + 2.2;
  g24.add(at(rb(0.1, 0.16, 4.1, 0.01, yel, 'portico'), PC.x, BEAM_Y + 0.08, (GZ[0] + GZ[1]) / 2));
  GZ.forEach(z => {
    g24.add(at(rb(1.32, 0.1, 0.1, 0.01, yel, 'portico'), PC.x, BEAM_Y - 0.05, z));
    [-36.6, -35.4].forEach(x => { g24.add(at(rb(0.08, 2.2, 0.08, 0.01, yel, 'portico'), x, DS + 1.1, z)); g24.add(at(rb(0.22, 0.03, 0.22, 0.006, steelM, 'portico'), x, DS + 0.015, z)); });
    g24.add(at(rb(1.2, 0.06, 0.06, 0.01, yel, 'portico'), PC.x, DS + 0.35, z));
  });
  const PENDANT = V(PC.x, DECK + 1.15, -0.2);
  g24.add(rod(V(PC.x, BEAM_Y, -0.2), V(PC.x, PENDANT.y + 0.1, -0.2), 0.006, dark, 'botoeira'));
  g24.add(at(rb(0.07, 0.2, 0.05, 0.012, yel, 'botoeira'), PENDANT.x, PENDANT.y, PENDANT.z));
  // carro do pórtico com balancim e dois guinchos de corrente com eletroímã (um para cada chapa)
  const trolley = new THREE.Group(); trolley.name = 'carro-portico'; trolley.userData.prop = 'carro-portico'; trolley.userData.vmax = 4; g24.add(trolley);
  trolley.add(at(rb(0.2, 0.12, 0.3, 0.015, yel, 'carro-portico'), 0, -0.06, 0));
  trolley.add(at(rb(0.08, 0.08, 1.32, 0.012, yel, 'carro-portico'), 0, -0.36, 0), rod(V(0, -0.12, 0), V(0, -0.32, 0), 0.02, steelM, 'carro-portico'));
  const HOIST = [-0.55, 0.55].map((dz, i) => {
    trolley.add(at(rb(0.14, 0.18, 0.14, 0.02, K.mat(0x2b2f33, { rough: 0.5, metal: 0.4 }), 'guincho'), 0, -0.5, dz));
    const chain = solid(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 6).translate(0, -0.5, 0), steelM), 'corrente'); chain.position.set(0, -0.59, dz); trolley.add(chain);
    const mag = new THREE.Group(); mag.name = 'eletroima'; trolley.add(mag);
    mag.add(at(rb(0.3, 0.08, 0.22, 0.012, K.mat(0x30343a, { rough: 0.5, metal: 0.5 }), 'eletroima'), 0, 0.04, 0));
    mag.add(at(rb(0.2, 0.03, 0.12, 0.008, MAT.red(), 'eletroima'), 0, 0.095, 0));
    const lampM = K.realize(new THREE.MeshStandardMaterial({ color: 0x2a0a0a, emissive: 0xff3a20, emissiveIntensity: 0 }));
    const lamp = solid(new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), lampM), 'eletroima', false); lamp.position.set(0.1, 0.1, 0); mag.add(lamp);
    return { dz, chain, mag, lampM };
  });
  // unidade multiprocesso (plasma) num carrinho; bandeja e lata do antiderrapante
  const UNIT = V(-34.4, DECK, -3.1);
  const unit = new THREE.Group(); unit.name = 'unidade-plasma'; unit.position.copy(UNIT); g24.add(unit);
  unit.add(at(rb(0.36, 0.5, 0.6, 0.02, K.mat(0xc8322a, { rough: 0.45, metal: 0.3 }), 'unidade-plasma'), 0, 0.42, 0));
  unit.add(at(rb(0.012, 0.3, 0.42, 0.004, dark, 'unidade-plasma'), -0.186, 0.45, 0));
  unit.add(at(rb(0.4, 0.04, 0.64, 0.01, dark, 'unidade-plasma'), 0, 0.15, 0));
  [-0.25, 0.25].forEach(z => { const w = cylM(0.07, 0.07, 0.04, 14, MAT.rubber(), 'unidade-plasma'); w.rotation.x = Math.PI / 2; at(w, 0.1, 0.07, z); unit.add(w); });
  unit.add(rod(V(0.17, 0.66, -0.25), V(0.17, 0.95, -0.25), 0.012, MAT.chrome(), 'unidade-plasma'), rod(V(0.17, 0.66, 0.25), V(0.17, 0.95, 0.25), 0.012, MAT.chrome(), 'unidade-plasma'),
    rod(V(0.17, 0.95, -0.26), V(0.17, 0.95, 0.26), 0.014, MAT.chrome(), 'unidade-plasma'));
  const UNIT_SOCKET = V(UNIT.x - 0.19, DECK + 0.32, UNIT.z + 0.12), UNIT_HOOK = V(UNIT.x + 0.17, DECK + 1.1, UNIT.z - 0.05);
  const cable24 = solid(new THREE.Mesh(new THREE.BufferGeometry(), cableM), 'cabo-plasma', false); cable24.userData.noXrayTwin = true; g24.add(cable24);
  const TRAY = V(-34.6, DS, 0.2);
  g24.add(at(rb(0.36, 0.06, 0.46, 0.01, K.mat(0x2a2d30, { rough: 0.6 }), 'bandeja'), TRAY.x, DS + 0.03, TRAY.z));
  g24.add(at(rb(0.3, 0.012, 0.3, 0.004, K.mat(0x5b6763, { rough: 0.3 }), 'bandeja'), TRAY.x, DS + 0.05, TRAY.z - 0.06));
  g24.add(at(cylM(0.12, 0.12, 0.28, 18, K.mat(0x5b6763, { rough: 0.5, metal: 0.4 }), 'lata'), TRAY.x + 0.33, DS + 0.14, TRAY.z + 0.1));
  // fundação do guincho (recuperada; o 4.2 assenta o guincho nela)
  { const c = [-32, 2], fb = []; const add = (w, h, d, x, y, z) => fb.push(at(rb(w, h, d, 0.008, K.mat(0x2f5f86, { tri: 'painted', triScale: 5, aS: 0.12, nS: 0.08, rough: 0.5, metal: 0.25 }), 'fundacao'), x, y, z));
    add(1.6, 0.06, 1.2, c[0], DS + 0.03, c[1]); add(1.5, 0.34, 0.06, c[0], DS + 0.23, c[1] - 0.55); add(1.5, 0.34, 0.06, c[0], DS + 0.23, c[1] + 0.55);
    add(0.06, 0.34, 1.1, c[0] - 0.72, DS + 0.23, c[1]); add(0.06, 0.34, 1.1, c[0] + 0.72, DS + 0.23, c[1]); add(1.6, 0.04, 1.2, c[0], DS + 0.42, c[1]);
    fb.forEach(m => g24.add(m));
    [-0.6, -0.2, 0.2, 0.6].forEach(x => [-0.5, 0.5].forEach(z => g24.add(at(cylM(0.028, 0.028, 0.05, 8, MAT.chrome(), 'fundacao'), c[0] + x, DS + 0.465, c[1] + z)))); }

  // ================================================================ efeitos do 2.4 (no mundo)
  const spCut = fx.sparks({ seed: 24, origin: [0, 0, 0], floorY: -0.004, count: 140, speed: 2.6, cone: 0.9, dir: [0, 1, 0], light: false }); group.add(spCut.group);
  const spGrind = fx.sparks({ seed: 25, origin: [0, 0, 0], floorY: -0.06, count: 160, speed: 4.2, cone: 0.35, dir: [0.45, 0.3, -1], light: false });   // para vante e bombordo: longe do soldador e da faixa recém-pintada group.add(spGrind.group);
  const spTack = fx.sparks({ seed: 26, origin: [0, 0, 0], floorY: -0.004, count: 80, speed: 2.2, cone: 1.1, dir: [0, 1, 0], light: false }); group.add(spTack.group);
  const TACKS = [{ p: V(-36.3, DS + 0.004, -2.3), t: [rel('s2.4', 1.88), rel('s2.4', 1.95)] }, { p: V(-36.3, DS + 0.004, -1.7), t: [rel('s2.4', 1.99), rel('s2.4', 2.06)] }];
  const tackT = timedMaterial({ color: 0x3c3f42, rough: 0.7, metal: 0.6, segs: TACKS.map((k, i) => [i, i, k.t[0], k.t[1]]), hot: 1, cool: 2.2 });
  { const parts = TACKS.map((k, i) => { const s = new THREE.SphereGeometry(0.011, 10, 6).scale(1.6, 0.6, 1.0); s.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(s.attributes.position.count).fill(i), 1)); s.translate(k.p.x, k.p.y, k.p.z); return s; });
    const m = solid(new THREE.Mesh(mergeGeometries(parts, false), tackT.m), 'pontos-de-solda', false); m.userData.noXrayTwin = true; g24.add(m); }

  // ================================================================ pessoas
  // soldador e vigia vêm do cais (quadro do mundo); o pintor do convés já está a bordo desde o começo (grupo preso ao navio, sempre
  // real no raio-X: o navio entra andando e ele vai junto, sem "saltar" no referencial do mundo)
  const aboard = new THREE.Group(); aboard.name = 'equipe-conves'; aboard.userData.xraySkip = true; ship.add(aboard);
  const W = actor('weld', 3, 'soldador', ship, group, false, aboard), F = actor('lookout', 5, 'vigia-de-fogo', ship, group, false, aboard), D = actor('paint', 11, 'pintor-conves', ship, aboard, true);
  // lente da máscara (filtro): acende com o arco
  const lensM = K.realize(new THREE.MeshStandardMaterial({ color: 0x0c2a1a, roughness: 0.05, metalness: 0.6, emissive: 0xff7a20, emissiveIntensity: 0 }));
  W.rig.head.add(at(rb(0.1, 0.045, 0.014, 0.005, lensM, 'mascara'), 0, 0.13, 0.152));
  const torch = migTorch(); W.group.add(loose(torch.group));
  const plasma = plasmaTorch(); W.group.add(loose(plasma.group));
  const grind = grinder(); W.group.add(loose(grind.group));
  const ext = extinguisher(); F.group.add(loose(ext));
  const card = ptCard(); F.rig.body.add(loose(card.group));   // no bolso do peito (acompanha o tronco) até ser preenchida e pendurada
  // a manta vem enrolada no ombro do soldador (ele prepara o próprio posto); o vigia cuida do extintor, da PT e do rádio
  const rollM = cylM(1, 1, 1.5, 20, blanketM, 'manta-rolo'); rollM.rotation.z = Math.PI / 2; const roll = new THREE.Group(); roll.name = 'manta-rolo'; roll.add(rollM); W.rig.body.add(loose(roll));
  const POCKET = V(0.075, 0.42, 0.135), SHOULDER = V(-0.17, 0.6, 0.0);   // no referencial do tronco
  const reparent = (o, parent) => { if (o.parent !== parent) parent.add(o); };
  const roller = longRoller(); D.group.add(loose(roller.group));

  // ---- referências do roteiro (local do navio)
  const LANDW = shipW(GANGWAY.land), CLIMB = Math.atan2(GANGWAY.land[0] - GANGWAY.hinge[0], GANGWAY.land[2] - GANGWAY.hinge[2]) + Math.PI;
  const HEAD = [GANGWAY.hinge[0] - 0.35, GANGWAY.hinge[1] + 0.08, GANGWAY.hinge[2] - 0.15], LADDER0 = [-45.8, DECK, -9.5];
  const P3 = (x, z) => [x, DECK, z];
  const WS = P3(wx, zIn + 0.62), WK = P3(wx, zIn + 0.72);                // soldador: em pé junto ao corrimão / ajoelhado
  const FK = P3(wx, zIn + 1.62);                                          // soldador ajoelhado estendendo a manta
  const E_SPOT = P3(wx - 0.95, zIn + 1.0), E_STAND = P3(wx - 1.45, zIn + 1.05);   // extintor no convés, a ré da manta
  const FM = P3(MACH.x - 0.62 * Math.sin(cardYaw), MACH.z - 0.62 * Math.cos(cardYaw));   // vigia diante da máquina (de frente para a câmera)
  const FWS = P3(wx - 1.0, zIn + 1.45);                                    // posto de vigia: ao lado e atrás do soldador
  const handleW = machW(V(0, HANDLE_Y, 0)), handleP = [handleW.x, DECK, handleW.z];
  const HOOK11 = V(wx + 0.35, railY - 0.15, zIn + 0.06);                 // tocha pendurada no corrimão (empunhadura)
  const B = P3(-35.1, -2.0), C = P3(-36.0, -3.08), Dp = P3(-36.88, -2.0), US = P3(-34.9, -3.1);
  const PATCH = P3(PC.x, PC.z), FW24 = P3(-37.4, -0.62), FP = P3(-36.38, -0.58), E24 = P3(-37.15, -1.0);
  const W0 = [-2.3, 2.5, 43.6], F0 = [-2.9, 2.5, 43.0];
  const DH = P3(-35.3, 2.6), DPICK = P3(-34.6, 2.42), D1 = P3(-35.93, -0.5), D2 = P3(-36.07, -0.5);
  const ROLL_REST = { head: V(TRAY.x, DS + 0.098, TRAY.z - 0.06), end: V(TRAY.x, DS + 0.025, TRAY.z + 1.74) };

  // ---- tempos
  const T11 = {
    // soldador: cais → portaló → convés com a manta no ombro; estende a manta; anda até a junta, pega a tocha, ajoelha
    w: { walk0: [rel('s3.1', 3.0), rel('s3.4', 1.4)], gang: [rel('s3.4', 1.4), rel('s3.3', 1.8)], head: [rel('s3.3', 1.8), rel('s3.3', 3.1)], deck: [rel('s3.3', 3.2), rel('section', 1.3)],
      unroll: [rel('section', 1.62), rel('section', 2.3)], rise: [rel('section', 2.3), rel('section', 2.65)], toWS: [rel('section', 2.75), rel('s1.1', 0.6)],
      take: [rel('s1.1', 0.65), rel('s1.1', 0.85)], kneel: [rel('s1.1', 0.85), rel('s1.1', 1.1)], rise2: [rel('s1.1', 3.05), rel('s1.1', 3.35)], hang: [rel('s1.1', 3.35), rel('s1.1', 3.55)] },
    // vigia: cais → portaló → extintor no posto → PT preenchida na máquina e pendurada → rádio (liberação) → posto de vigia
    f: { walk0: [rel('s3.1', 0.8), rel('s3.2', 2.6)], gang: [rel('s3.2', 2.6), rel('s3.4', 3.5)], head: [rel('s3.4', 3.5), rel('s3.3', 0.8)], deck: [rel('s3.3', 0.9), rel('s3.3', 4.0)],
      setExt: [rel('s3.3', 4.05), rel('s3.3', 4.45)], toMach: [rel('s3.3', 4.5), rel('s3.3', 5.0)], work: [rel('s3.3', 5.05), rel('section', 1.5)], hang: [rel('section', 1.55), rel('section', 1.9)],
      radio: [rel('section', 2.0), rel('s1.1', 0.55)], toWatch: [rel('s1.1', 0.65), rel('s1.1', 1.35)],
      pickExt: [rel('s1.2', 1.6), rel('s1.2', 1.9)], go: [rel('s1.2', 1.95), rel('s1.4', 1.4)], setExt2: [rel('s1.4', 1.45), rel('s1.4', 1.75)] },
  };
  const DROP = [rel('section', 1.62), rel('section', 1.95)], PUSH = [rel('section', 2.0), rel('section', 2.25)], ROLLOUT = [rel('section', 2.0), rel('section', 2.6)];
  const T24 = {
    go: [rel('s1.1', 3.6), rel('s1.4', 0.4)], chalk: CHALK_T, toUnit: [rel('s1.4', 1.15), rel('s1.4', 1.7)], take: [rel('s1.4', 1.7), rel('s1.4', 1.95)], toB: [rel('s1.4', 2.0), rel('s1.4', 2.55)],
    toC: [rel('s6.3', 1.2), rel('s6.3', 2.5)], toD: [rel('s6.4', 4.2), rel('s6.4', 5.4)],
    lower: [rel('s2.4', 0.95), rel('s2.4', 1.12)], lift: [rel('s2.4', 1.12), rel('s2.4', 1.32)], trav: [rel('s2.4', 1.32), rel('s2.4', 1.68)], land: [rel('s2.4', 1.68), rel('s2.4', 1.82)], up: [rel('s2.4', 1.86), rel('s2.4', 2.05)],
    putTorch: [rel('s2.4', 2.06), rel('s2.4', 2.16)], kneel: [rel('s2.4', 2.06), rel('s2.4', 2.24)], grind: [rel('s2.4', 2.25), rel('s2.4', 2.68)], putGrinder: [rel('s2.4', 2.7), rel('s2.4', 2.85)], rise: [rel('s2.4', 2.85), rel('s2.4', 3.15)],
    back: [rel('s2.4', 3.2), rel('s2.4', 3.8)],
    f: { toPend: [rel('s2.4', 0.1), rel('s2.4', 0.85)], pend: [rel('s2.4', 0.95), rel('s2.4', 1.86)], back: [rel('s2.4', 1.9), rel('s2.4', 2.7)] },
    d: { walk: [rel('s2.4', -1.1), rel('s2.4', -0.6)], pick: [rel('s2.4', -0.6), rel('s2.4', -0.3)], up: [rel('s2.4', -0.3), rel('s2.4', -0.1)], load: [rel('s2.4', -0.1), rel('s2.4', 0.5)], toD1: [rel('s2.4', 0.55), rel('s2.4', 2.35)],
      shift: [rel('s2.4', 3.2), rel('s2.4', 3.3)], toTray: [rel('s2.4', 4.2), rel('s2.4', 4.8)], drop: [rel('s2.4', 4.8), rel('s2.4', 5.1)], home: [rel('s2.4', 5.2), rel('s2.4', 6.6)] },
  };
  // posição da tocha plasma pelo comprimento cortado s (0 → 3,2 m)
  const sAt = (t) => { for (const [s0, s1, t0, t1] of CUT) { if (t < t0) return s0; if (t <= t1) return s0 + (s1 - s0) * (t - t0) / (t1 - t0); } return CUT[CUT.length - 1][1]; };
  const cutting = (t) => CUT.some(([, , t0, t1]) => t >= t0 && t <= t1);
  const kerfAt = (s) => { let d = s; for (let i = 0; i < KERF.length - 1; i++) { const L = KERF[i].distanceTo(KERF[i + 1]); if (d <= L || i === KERF.length - 2) return KERF[i].clone().lerp(KERF[i + 1], Math.min(1, d / L)); d -= L; } return KERF[0].clone(); };

  // ---- roteiros
  const SW = new Script('soldador', 'quay', W0, Math.PI / 2)
    .walk(T11.w.walk0[0], T11.w.walk0[1], [LANDW])
    .frame(T11.w.walk0[1], 'ship', GANGWAY.land, CLIMB)
    .walk(T11.w.gang[0], T11.w.gang[1], [HEAD])
    .walk(T11.w.head[0], T11.w.head[1], [LADDER0])
    .walk(T11.w.deck[0], T11.w.deck[1], [P3(-43.4, -7.4), P3(-41.3, -7.2), FK], { face: Math.PI })
    .stand(T11.w.unroll[0], T11.w.unroll[1], { pose: 'kneel', face: Math.PI, blend: 0.25 })
    .stand(T11.w.rise[0], T11.w.rise[1], { pose: 'idle', face: Math.PI, blend: 0.3 })
    .walk(T11.w.toWS[0], T11.w.toWS[1], [WS], { face: Math.PI })
    .stand(T11.w.take[0], T11.w.take[1], { face: Math.PI })
    .move(T11.w.kneel[0], T11.w.kneel[1], WK, { pose: 'kneel', face: Math.PI, blend: 0.25 })
    .stand(T11.w.kneel[1], T11.w.rise2[0], { pose: 'kneel', face: Math.PI, blend: 0.01 })
    .move(T11.w.rise2[0], T11.w.rise2[1], WS, { pose: 'idle', face: Math.PI, blend: 0.3 })
    .stand(T11.w.hang[0], T11.w.hang[1], { face: Math.PI })
    .walk(T24.go[0], T24.go[1], [P3(-38.6, -8.25), P3(-37.25, -7.3), P3(-37.25, -4.35), P3(-37.25, -3.1), P3(-35.0, -3.1), B], { face: PATCH })
    .stand(T24.chalk[0] - 0.05, T24.chalk[1] + 0.05, { pose: 'bend', face: PATCH, blend: 0.2 })
    .walk(T24.toUnit[0], T24.toUnit[1], [US], { face: [UNIT.x, DECK, UNIT.z] })
    .stand(T24.take[0], T24.take[1], { face: [UNIT.x, DECK, UNIT.z] })
    .walk(T24.toB[0], T24.toB[1], [B], { face: Math.PI * 1.5 })
    .stand(T24.toB[1], T24.toC[0], { face: Math.PI * 1.5 })
    .walk(T24.toC[0], T24.toC[1], [P3(-35.2, -3.0), C], { face: 0 })
    .stand(T24.toC[1], T24.toD[0], { face: 0 })
    .walk(T24.toD[0], T24.toD[1], [P3(-36.75, -2.9), Dp], { face: Math.PI / 2 })
    .stand(T24.toD[1], T24.kneel[0], { face: Math.PI / 2 })
    .stand(T24.kneel[0], T24.rise[0], { pose: 'kneel', face: Math.PI / 2, blend: 0.18 })
    .stand(T24.rise[0], T24.rise[1], { pose: 'idle', face: Math.PI / 2, blend: 0.3 })
    .walk(T24.back[0], T24.back[1], [P3(-37.3, -2.7)], { face: PATCH });
  const SF = new Script('vigia-de-fogo', 'quay', F0, Math.PI / 2)
    .walk(T11.f.walk0[0], T11.f.walk0[1], [LANDW])
    .frame(T11.f.walk0[1], 'ship', GANGWAY.land, CLIMB)
    .walk(T11.f.gang[0], T11.f.gang[1], [HEAD])
    .walk(T11.f.head[0], T11.f.head[1], [LADDER0])
    .walk(T11.f.deck[0], T11.f.deck[1], [P3(-43.6, -8.4), E_STAND], { face: E_SPOT })
    .stand(T11.f.setExt[0], T11.f.setExt[1], { pose: 'crouch', face: E_SPOT, blend: 0.15 })
    .walk(T11.f.toMach[0], T11.f.toMach[1], [FM], { face: handleP })
    .stand(T11.f.work[0], T11.f.work[1], { pose: 'work', face: handleP })
    .stand(T11.f.hang[0], T11.f.toWatch[0], { face: handleP })
    .walk(T11.f.toWatch[0], T11.f.toWatch[1], [FWS], { face: WK })
    .stand(T11.f.toWatch[1], T11.f.pickExt[0], { face: WK })
    .stand(T11.f.pickExt[0], T11.f.pickExt[1], { pose: 'crouch', face: E_SPOT, blend: 0.15 })
    .walk(T11.f.go[0], T11.f.go[1], [P3(-40.3, -7.5), P3(-38.3, -7.45), P3(-37.3, -6.6), P3(-37.3, -4.35), P3(-37.35, -1.4), FW24], { face: E24 })
    .stand(T11.f.setExt2[0], T11.f.setExt2[1], { pose: 'crouch', face: E24, blend: 0.15 })
    .stand(T11.f.setExt2[1], T24.f.toPend[0], { face: PATCH })
    .walk(T24.f.toPend[0], T24.f.toPend[1], [FP], { face: [PENDANT.x, DECK, PENDANT.z] })
    .stand(T24.f.toPend[1], T24.f.pend[0], { face: [PENDANT.x, DECK, PENDANT.z] })
    .stand(T24.f.pend[0], T24.f.pend[1], { face: [PENDANT.x, DECK, PENDANT.z] })
    .walk(T24.f.back[0], T24.f.back[1], [FW24], { face: PATCH })
    .stand(T24.f.back[1], T24.f.back[1] + 1, { face: PATCH });
  const SD = new Script('pintor-conves', 'ship', DH, Math.atan2(TRAY.x - DH[0], TRAY.z - DH[2]))
    .walk(T24.d.walk[0], T24.d.walk[1], [DPICK], { face: Math.PI })
    .stand(T24.d.pick[0], T24.d.pick[1], { pose: 'crouch', face: Math.PI, blend: 0.2 })
    .stand(T24.d.up[0], T24.d.up[1], { pose: 'idle', face: Math.PI, blend: 0.25 })
    .stand(T24.d.load[0], T24.d.toD1[0], { pose: 'idle', face: Math.PI })
    .walk(T24.d.toD1[0], T24.d.toD1[1], [P3(-35.75, 0.3), D1], { face: Math.PI })
    .stand(T24.d.toD1[1], T24.d.shift[0], { face: Math.PI })
    .move(T24.d.shift[0], T24.d.shift[1], D2, { face: Math.PI })
    .stand(T24.d.shift[1], T24.d.toTray[0], { face: Math.PI })
    .walk(T24.d.toTray[0], T24.d.toTray[1], [P3(-35.75, 0.3), DPICK], { face: Math.PI })
    .stand(T24.d.drop[0], T24.d.drop[1], { pose: 'crouch', face: Math.PI, blend: 0.2 })
    .walk(T24.d.home[0], T24.d.home[1], [DH], { face: [TRAY.x, DECK, TRAY.z] });

  // ---- cinemática do pórtico
  const H_REST = DS + 0.45, H_LIFT = DS + 0.31;
  const hoistAt = (t, i) => {   // altura da face do eletroímã i (0 = chapa velha, 1 = chapa nova)
    const contact = i === 0 ? DS + 0.01 : DS + 0.012, landTo = i === 0 ? DS + 0.012 : DS + 0.01;
    if (t < T24.lower[0]) return H_REST;
    if (t < T24.lower[1]) return THREE.MathUtils.lerp(H_REST, contact, sstep(...T24.lower, t));
    if (t < T24.lift[1]) return THREE.MathUtils.lerp(contact, H_LIFT, sstep(...T24.lift, t));
    if (t < T24.land[0]) return H_LIFT;
    if (t < T24.up[0]) return THREE.MathUtils.lerp(H_LIFT, landTo, sstep(...T24.land, t));
    return THREE.MathUtils.lerp(landTo, H_REST, sstep(...T24.up, t));
  };
  const trolleyZ = (t) => THREE.MathUtils.lerp(-1.45, -2.55, sstep(...T24.trav, t));
  const engaged = (t) => t >= T24.lower[1] && t < T24.land[1] + 0.03;
  const replacedAt = (t) => t >= T24.land[1] ? 1 : 0;
  // antiderrapante coberto (fração do painel) e posição do rolo
  const nsReach = (t, p) => clamp01((t - p.t) / p.d);
  const nonslipAt = (t) => { let a = 0; for (let k = 0; k < 60; k++) { const x = -36.3 + 0.6 * (k + 0.5) / 60; let m = 0; for (const p of PASS) if (x >= p.x0 && x <= p.x1) m = Math.max(m, nsReach(t, p)); a += m; } return a / 60; };
  const rollerHead = (t) => {   // ponto de contato do rolo (local do navio) durante as passadas; null fora delas
    for (const p of PASS) { if (t >= p.t - 0.1 && t <= p.t + 2 * p.d + 0.1) { const u = clamp01((t - p.t) / p.d), v = clamp01((t - p.t - p.d) / p.d); const z = -1.5 - 1.0 * (u < 1 ? u : 1 - v); return V((p.x0 + p.x1) / 2, DS + 0.0135 + roller.R, z); } }
    return null;
  };

  // ---- estado de cada quadro
  let last = { weld: {}, plate: {}, grinder: 0, nonslip: 0 };
  let cable11Key = '', cable24Key = '';
  const Q = new THREE.Quaternion(), Qa = new THREE.Quaternion(), Qb = new THREE.Quaternion(), wp = V(), wq = new THREE.Quaternion();
  const toHand = (A, wpt, k, base) => k > 0 ? L3(base, A.local(wpt).toArray(), k) : base;

  function update(s) {
    const t = s.t, safe = s.safety?.['1.1'] || 0;
    ship.updateWorldMatrix(true, true);
    const sq = shipQ();

    // ================= 1.1 — vigia de fogo
    const cF = SF.at(t); F.place(cF); const PF = F.pose(cF);
    F.rig.setPose(PF); F.group.updateMatrixWorld(true);
    let fl = PF.hands.l, fr = PF.hands.r;
    // extintor: na mão esquerda → posto 1.1 → mão → posto 2.4
    const E1 = SL(E_SPOT[0], DECK + 0.62, E_SPOT[2]), E2 = SL(E24[0], DECK + 0.62, E24[2]);
    const setK1 = sstep(0.35, 0.85, inW(t, T11.f.setExt)), pickK = sstep(0.2, 0.6, inW(t, T11.f.pickExt)), setK2 = sstep(0.35, 0.85, inW(t, T11.f.setExt2));
    const extPlaced = (t >= T11.f.setExt[1] && t < T11.f.pickExt[0] + 0.3 * (T11.f.pickExt[1] - T11.f.pickExt[0])) ? E1 : t >= T11.f.setExt2[1] ? E2 : null;
    if (t >= T11.f.setExt[0] && t < T11.f.setExt[1]) fl = toHand(F, E1.clone().add(V(0, 0.04, 0)), setK1, fl);
    else if (t >= T11.f.pickExt[0] && t < T11.f.pickExt[1]) fl = toHand(F, E1.clone().add(V(0, 0.04, 0)), 1 - pickK, fl);
    else if (t >= T11.f.setExt2[0] && t < T11.f.setExt2[1]) fl = toHand(F, E2.clone().add(V(0, 0.04, 0)), setK2, fl);
    // PT: bolso do peito → mão direita (preenchida diante da máquina) → alça da máquina, de frente para a câmera do 1.1
    const WORK = T11.f.work, HANG = T11.f.hang, PICK = [WORK[0], WORK[0] + 0.4];
    const releaseT = HANG[0] + 0.85 * (HANG[1] - HANG[0]), cardHung = t >= releaseT, inHand = t >= PICK[0] + 0.5 * (PICK[1] - PICK[0]) && !cardHung;
    const handleWorld = SL(handleW.x, DECK + HANDLE_Y + 0.004, handleW.z);
    const pocketW = POCKET.clone().applyMatrix4(F.rig.body.matrixWorld);
    if (t >= PICK[0] && t < PICK[1]) fr = toHand(F, pocketW, Math.sin(Math.PI * inW(t, PICK)), fr);   // vai ao bolso e volta com o cartão
    if (t >= HANG[0] && t < HANG[1] + 0.2) fr = toHand(F, handleWorld.clone().add(V(0, 0.02, 0)), sstep(0, 0.7, inW(t, HANG)) * (1 - sstep(releaseT + 0.02, HANG[1] + 0.2, t)), fr);
    // rádio: liberação do trabalho a quente com a sala de controle
    const radioK = win(t, T11.f.radio, 0.25);
    if (radioK > 0) fr = toHand(F, F.world(V(-0.1, 1.45, 0.12)), radioK, fr);
    // botoeira do pórtico (2.4): mão direita
    const pendK = win(t, T24.f.pend, 0.15);
    if (pendK > 0) fr = toHand(F, SL(PENDANT.x + 0.02, PENDANT.y + 0.02, PENDANT.z - 0.03), pendK, fr);
    F.rig.setHands({ l: V(...fl), r: V(...fr) });
    F.group.updateMatrixWorld(true);
    // filhos do vigia
    if (extPlaced) putWorld(ext, F.group, extPlaced, LOC(new THREE.Quaternion().setFromAxisAngle(YAX, 0.6)));
    else { const wr = F.rig.arms.l.wrist; ext.position.set(wr.x, wr.y - 0.06, wr.z); ext.quaternion.identity(); ext.scale.set(1, 1, 1); }
    if (inHand || cardHung) reparent(card.group, F.group); else reparent(card.group, F.rig.body);
    if (cardHung) putWorld(card.group, F.group, handleWorld, LOC(new THREE.Quaternion().setFromAxisAngle(YAX, cardYaw)));
    else if (inHand) { const wr = F.rig.arms.r.wrist.clone().applyMatrix4(F.group.matrixWorld); putWorld(card.group, F.group, wr.add(V(0, -0.02, 0)), F.group.getWorldQuaternion(new THREE.Quaternion())); }
    else { card.group.position.copy(POCKET); card.group.quaternion.identity(); card.group.scale.set(1, 1, 1); }
    card.tagM.emissiveIntensity = cardHung ? 0.4 * safe : 0;

    // ================= 1.1 / 2.4 — soldador
    const cW = SW.at(t); W.place(cW); let PW = W.pose(cW);
    const kneelW = cW.pose?.name === 'kneel' ? sstep(0, 1, cW.pose.u) * (cW.prev?.name === 'kneel' ? 1 : sstep(0, 1, cW.w)) : 0;
    if (kneelW > 0) PW = { ...PW, pitch: PW.pitch + 0.15 * kneelW };
    const unrollW = win(t, T11.w.unroll, 0.2);   // debruçado sobre o rolo
    if (unrollW > 0) PW = { ...PW, pelvis: [PW.pelvis[0], PW.pelvis[1] - 0.08 * unrollW, PW.pelvis[2]], pitch: PW.pitch + 0.6 * unrollW, headPitch: 0.3 };
    // corte em pé: tronco gira e inclina para a ponta da tocha
    const s24 = sAt(t), tipCut = kerfAt(s24), cutOn = cutting(t);
    const holdCut = t >= T24.toB[1] && t < T24.putTorch[0] && !(t > T24.toC[0] && t < T24.toC[1]) && !(t > T24.toD[0] && t < T24.toD[1]);
    let tipW24 = null;
    if (holdCut) {
      const lift = cutOn ? 0.004 : (t > T24.lower[0] - 0.05 && t < TACKS[0].t[0] - 0.05) || t < CUT[0][2] || (t > CUT[0][3] && t < CUT[1][2]) || (t > CUT[1][3] && t < CUT[2][2]) ? 0.16 : 0.004;
      let tipL = tipCut.clone();
      for (const k of TACKS) { const w = win(t, [k.t[0] - 0.08, k.t[1] + 0.06], 0.06); if (w > 0) tipL.lerp(k.p, w); }
      tipL.y += lift;
      tipW24 = SL(tipL.x, tipL.y, tipL.z);
      const tb = W.local(tipW24), dH = Math.hypot(tb.x, tb.z);
      const yawT = THREE.MathUtils.clamp(Math.atan2(tb.x, tb.z), -0.6, 0.6), lean = clamp01((dH - 0.75) / 0.45);
      PW = { ...PW, yaw: (PW.yaw || 0) + yawT, pitch: PW.pitch + 0.12 + 0.35 * lean, pelvis: [PW.pelvis[0], PW.pelvis[1] - 0.03 * lean, PW.pelvis[2] - 0.06 * lean], headPitch: 0.45 };
    }
    W.rig.setPose(PW); W.group.updateMatrixWorld(true);
    let wl = PW.hands.l, wr = PW.hands.r;
    // --- manta: rolo no ombro direito → ao chão diante dele → empurrado → rola sozinho até a borda falsa
    const LROLL = (z) => Math.max(0, z - BL.z1);           // comprimento ainda enrolado (z do rolo → borda falsa)
    const rollR = (L) => Math.sqrt(0.003 * 0.003 + 0.00239 * L);
    const zr = THREE.MathUtils.lerp(BL.z0, BL.z1, (() => { const u = inW(t, ROLLOUT); return u < 0.42 ? 0.55 * (u / 0.42) ** 2 * 0.76 : 1 - (1 - 0.418) * ((1 - u) / 0.58) ** 1.6; })());
    const onShoulder = t < DROP[0], rolling = t >= ROLLOUT[0];
    const rr = rollR(LROLL(rolling ? zr : BL.z0));
    const rollGround = SL(wx, DECK + rr - 0.01, rolling ? zr : BL.z0);
    const shoulderB = W.local(SHOULDER.clone().applyMatrix4(W.rig.body.matrixWorld));
    if (onShoulder) wr = W.rig.pts.T(-0.19, 0.52, 0.33).toArray();
    else if (t < ROLLOUT[0]) { const k = sstep(0, 1, inW(t, DROP)); const pB = shoulderB.clone().lerp(W.local(rollGround), k); wr = [pB.x - 0.1, pB.y + 0.04, pB.z + 0.08]; wl = [pB.x + 0.25, pB.y + 0.04, pB.z + 0.08]; }
    else if (t < PUSH[1] + 0.1) { const k = 1 - sstep(PUSH[1] - 0.05, PUSH[1] + 0.1, t), pB = W.local(rollGround); wr = L3(wr, [pB.x - 0.25, pB.y + rr + 0.03, pB.z - 0.02], k); wl = L3(wl, [pB.x + 0.25, pB.y + rr + 0.03, pB.z - 0.02], k); }
    // --- tocha MIG (1.1): corrimão → mão → solda → corrimão
    const hookQ = LOC(qDir(V(0, -1, 0), V(0, 0, -1)));
    const hookW = SL(HOOK11.x, HOOK11.y, HOOK11.z);
    const tk = T11.w.take, hg = T11.w.hang;
    const migIn = t >= tk[0] && t < hg[1];
    const aim = sstep(T11.w.kneel[1] - 0.1, ARC[0], t) * (1 - sstep(ARC[1], ARC[1] + 0.2, t));
    const u11 = clamp01((t - ARC[0]) / (ARC[1] - ARC[0]));
    let migW = null;
    if (migIn) {
      // pronta (corpo) e mirando o cordão (ponta na junta, ângulo do soldador destro)
      const qBody = W.group.getWorldQuaternion(new THREE.Quaternion());
      const readyP = W.world(V(-0.2, 1.0, 0.34)), readyQ = qBody.clone().multiply(qDir(V(0.1, -0.55, 0.8)));
      const seam = SEAM[0].clone().lerp(SEAM[1], u11); const tipWld = SL(seam.x, seam.y, seam.z + 0.016);
      const Dw = V(-0.15, -0.35, 0.92).normalize().applyQuaternion(qBody);   // direção da tocha (corpo → mundo)
      const aimQ = new THREE.Quaternion().setFromUnitVectors(ZAX, Dw.clone().applyQuaternion(qBody.clone().invert())); const aimQW = qBody.clone().multiply(aimQ);
      const aimP = tipWld.clone().sub(torch.tip.clone().applyQuaternion(aimQW));
      let pH = readyP.clone().lerp(aimP, aim), qH = readyQ.clone().slerp(aimQW, aim);
      const kTake = sstep(0.25, 0.9, inW(t, tk)), kHang = sstep(0.1, 0.75, inW(t, hg));
      const k = t < tk[1] ? kTake : t >= hg[0] ? 1 - kHang : 1;
      pH = hookW.clone().lerp(pH, k); qH = hookQ.clone().slerp(qH, k);
      migW = { p: pH, q: qH };
      const gripW = pH.clone(), reach = t < tk[1] ? sstep(0, 0.35, inW(t, tk)) : t >= hg[0] ? 1 - sstep(0.75, 1, inW(t, hg)) : 1;
      wr = toHand(W, gripW.add(V(0, -0.005, 0)), reach, wr);
    } else if (t >= tk[0] - 0.25 && t < tk[0]) wr = toHand(W, hookW, sstep(tk[0] - 0.25, tk[0], t), wr);
    if (kneelW > 0.5 && aim > 0) { const kl = W.rig.pts.knees.l; wl = L3(wl, [kl.x + 0.02, kl.y + 0.12, kl.z + 0.06], aim); }
    // --- tocha plasma (2.4): gancho da unidade → mão (carregando) → corte / pontos → chão
    const unitQ = LOC(qDir(V(0.25, -0.97, 0), V(-1, 0, 0))), unitP = SL(UNIT_HOOK.x, UNIT_HOOK.y, UNIT_HOOK.z);
    const floorP = W.world(V(-0.45, 0.03, -0.1)), floorQ = W.group.getWorldQuaternion(new THREE.Quaternion()).multiply(qDir(V(0, 0, 1)));
    let plW;
    const takeP = sstep(0.25, 0.9, inW(t, T24.take)), putP = sstep(0.1, 0.8, inW(t, T24.putTorch));
    if (t < T24.take[0]) plW = { p: unitP, q: unitQ };
    else if (t >= T24.putTorch[1]) plW = { p: floorP0 || floorP, q: floorQ0 || floorQ };
    else {
      const qBody = W.group.getWorldQuaternion(new THREE.Quaternion());
      let pH = W.world(V(-0.2, 1.0, 0.12)), qH = qBody.clone().multiply(qDir(V(0, -0.85, 0.5)));   // carregando
      if (tipW24) {   // segurando para cortar: empunhadura no ponto da haste a 1,05 m da ponta, do lado do corpo
        const Gb = V(-0.04, 0.93, 0.34).applyAxisAngle(YAX, PW.yaw || 0), Gw = W.world(Gb);
        const dir = Gw.clone().sub(tipW24).normalize(), G2 = tipW24.clone().addScaledVector(dir, plasma.len);
        const qc = qDir(tipW24.clone().sub(G2), YAX);
        const hk = sstep(0, 0.35, inW(t, [T24.toB[1], T24.toB[1] + 0.4]));
        pH.lerp(G2, hk); qH.slerp(qc, hk);
      }
      if (t < T24.take[1]) { pH = unitP.clone().lerp(pH, takeP); qH = unitQ.clone().slerp(qH, takeP); }
      if (t >= T24.putTorch[0]) { pH.lerp(floorP, putP); qH.slerp(floorQ, putP); if (putP >= 0.999) { floorP0 = floorP.clone(); floorQ0 = floorQ.clone(); } }
      plW = { p: pH, q: qH };
      const reach = t < T24.take[1] ? sstep(0, 0.35, inW(t, T24.take)) : t >= T24.putTorch[0] ? 1 - sstep(0.8, 1, inW(t, T24.putTorch)) : 1;
      wr = toHand(W, pH.clone(), reach, wr);
      if (tipW24) wl = toHand(W, pH.clone().addScaledVector(V(0, 0, 1).applyQuaternion(qH), 0.32), reach * sstep(0, 0.35, inW(t, [T24.toB[1], T24.toB[1] + 0.4])), wl);
    }
    if (t < T24.putTorch[0]) { floorP0 = null; floorQ0 = null; }
    // --- esmerilhadeira (2.4): no chão ao lado → mãos → passa na costura de ré → chão
    const gRest = SL(-37.15, DS + 0.035, -1.55), gRestQ = LOC(qDir(V(1, 0, 0.2), YAX));
    const gTake = sstep(0.3, 1, inW(t, T24.kneel)), gPut = sstep(0.1, 0.8, inW(t, T24.putGrinder));
    let grW = { p: gRest, q: gRestQ };
    const grindOn = win(t, T24.grind, 0.05);
    if (t >= T24.kneel[0] && t < T24.putGrinder[1]) {
      const sweep = Math.sin(inW(t, T24.grind) * Math.PI * 2) * 0.32;
      const discL = V(-36.3 + 0.01, DS + 0.012 + 0.055, -2.0 + sweep), discW = SL(discL.x, discL.y, discL.z);
      const qG = LOC(qDir(V(1, -0.25, 0), YAX));
      const pG = discW.clone().sub(grind.disc.clone().applyQuaternion(qG));
      const hold = sstep(0, 1, inW(t, [T24.kneel[1] - 0.05, T24.grind[0]]));
      const readyG = W.world(V(-0.12, 0.55, 0.42)), readyQ = W.group.getWorldQuaternion(new THREE.Quaternion()).multiply(qDir(V(0, -0.3, 1), YAX));
      let pH = readyG.lerp(pG, hold * (1 - gPut)), qH = readyQ.slerp(qG, hold * (1 - gPut));
      pH = gRest.clone().lerp(pH, gTake * (1 - gPut)); qH = gRestQ.clone().slerp(qH, gTake * (1 - gPut));
      grW = { p: pH, q: qH };
      const reach = t < T24.kneel[1] ? sstep(0, 0.4, inW(t, T24.kneel)) : 1 - sstep(0.8, 1, inW(t, T24.putGrinder));
      wr = toHand(W, pH.clone(), reach, wr);
      wl = toHand(W, pH.clone().add(grind.side.clone().applyQuaternion(qH)), reach * hold, wl);
    }
    // giz do contorno (2.4): mão direita perto do chão
    const chalkK = win(t, T24.chalk, 0.15);
    if (chalkK > 0) { const pc = kerfAt(kerfLen * inW(t, T24.chalk)); wr = toHand(W, SL(pc.x, DS + 0.05, pc.z), chalkK * 0.85, wr); }
    W.rig.setHands({ l: V(...wl), r: V(...wr) });
    W.group.updateMatrixWorld(true);
    if (onShoulder) { reparent(roll, W.rig.body); roll.position.copy(SHOULDER); roll.quaternion.setFromAxisAngle(YAX, Math.PI / 2); roll.scale.set(1, 1, 1); rollM.scale.set(rr, 1, rr); }
    else {
      reparent(roll, W.group);
      const k = t < ROLLOUT[0] ? sstep(0, 1, inW(t, DROP)) : 1;
      const pW = SHOULDER.clone().applyMatrix4(W.rig.body.matrixWorld).lerp(rollGround, k);
      const spin = rolling ? -(BL.z0 - zr) / Math.max(0.01, rr) : 0;
      Qa.setFromAxisAngle(YAX, Math.PI / 2); const qW = W.rig.body.getWorldQuaternion(new THREE.Quaternion()).multiply(Qa).slerp(sq.clone(), k);
      qW.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), spin));
      putWorld(roll, W.group, pW, qW); rollM.scale.set(rr, 1, rr);
      roll.visible = !(rolling && LROLL(zr) < 0.002);
    }
    const laid = rolling ? BL.z0 - zr : 0;
    blanket.scale.set(1, 1, Math.max(0.001, laid)); blanket.position.set(wx, DECK - 0.006, BL.z0 - laid / 2); blanket.visible = laid > 0.002;
    if (migW) putWorld(torch.group, W.group, migW.p, migW.q);
    else putWorld(torch.group, W.group, hookW, hookQ);
    putWorld(plasma.group, W.group, plW.p, plW.q);
    putWorld(grind.group, W.group, grW.p, grW.q);

    // ================= 1.1 — arco, faíscas, cordão, cabo
    const lookout = t >= T11.f.toWatch[1] && t < T11.f.pickExt[0];
    const blanketOK = t >= ROLLOUT[1];
    const extOK = !!extPlaced && extPlaced === E1;
    const ptOK = cardHung;
    const armed = lookout && blanketOK && extOK && ptOK;
    const arcU = armed ? sstep(ARC[0], ARC[0] + 0.06, t) * (1 - sstep(ARC[1] - 0.05, ARC[1], t)) : 0;
    const flick = 0.55 + 0.45 * hash(Math.floor(t * 24) + 11);
    const seamNow = SEAM[0].clone().lerp(SEAM[1], u11), seamW = SL(seamNow.x, seamNow.y, seamNow.z + 0.02);
    sp11.group.position.copy(seamW); sp11.group.quaternion.copy(sq); sp11.update(arcU, t);
    lensM.emissiveIntensity = arcU > 0 ? 1.6 * arcU * flick : 0;
    beadT.U.uT.value = armed || t > ARC[1] ? t : Math.min(t, ARC[0] - 0.01);
    zone.update(safe, t);
    // cabo da máquina até a traseira da tocha MIG (refeito quando a tocha anda)
    { const rearW = torch.rear.clone().applyMatrix4(torch.group.matrixWorld), rear = ship.worldToLocal(rearW.clone());
      const key = rear.toArray().map(v => v.toFixed(2)).join(',');
      if (key !== cable11Key) {
        cable11Key = key;
        const s0 = machW(SOCKET), s1 = V(s0.x - 0.05, DECK + 0.03, s0.z + 0.25), s3 = V(rear.x + 0.12, DECK + 0.03, rear.z + 0.3), s2 = s1.clone().lerp(s3, 0.5).add(V(0, 0, 0.12));
        setGeo(cable11, hoseAlong([s0, V(s0.x, s0.y - 0.15, s0.z + 0.1), s1, s2, s3, V(rear.x + 0.05, (rear.y + DECK) / 2, rear.z + 0.18), rear], 0.011, cableM).geometry);
      } }

    // ================= 2.4 — pórtico, chapas, sangria, faíscas
    const zc = trolleyZ(t); trolley.position.set(PC.x, BEAM_Y, zc);
    HOIST.forEach((h, i) => {
      const face = hoistAt(t, i), top = face + 0.105 - BEAM_Y;   // face → topo do ímã (local do carro)
      h.mag.position.set(0, face - BEAM_Y, h.dz); h.chain.scale.set(1, Math.max(0.01, -0.59 - top), 1);
      h.lampM.emissiveIntensity = engaged(t) ? 2.2 : 0;
    });
    const eng = engaged(t), m0 = hoistAt(t, 0), m1 = hoistAt(t, 1);
    if (t < T24.lower[1]) oldPlate.position.set(PC.x, DS + 0.004, PC.z);
    else if (eng) oldPlate.position.set(PC.x, m0 - 0.006, zc - 0.55);
    else oldPlate.position.set(PC.x, DS + 0.006, -3.1);
    if (t < T24.lower[1]) newPlate.position.set(PC.x, DS + 0.006, -0.9);
    else if (eng) newPlate.position.set(PC.x, m1 - 0.006, zc + 0.55);
    else newPlate.position.set(PC.x, DS + 0.004, PC.z);
    kerfT.U.uT.value = t; chalkT.U.uT.value = t; tackT.U.uT.value = t; NS_U.uT.value = t;
    // faíscas do corte (na ponta da tocha), dos pontos e da esmerilhadeira
    const tipPl = plasma.tip.clone().applyMatrix4(plasma.group.matrixWorld);
    spCut.group.position.copy(tipPl); spCut.group.quaternion.copy(sq); const cutU = cutOn ? 1 : 0; spCut.update(cutU, t);
    const tackU = Math.max(...TACKS.map(k => win(t, k.t, 0.015)));
    spTack.group.position.copy(tipPl); spTack.group.quaternion.copy(sq); spTack.update(tackU, t);
    const discW2 = grind.disc.clone().applyMatrix4(grind.group.matrixWorld);
    const grindU = grindOn * replacedAt(t);
    spGrind.group.position.copy(discW2); spGrind.group.quaternion.copy(sq); spGrind.update(grindU, t);
    // luz de arco: segue o arco que estiver aceso
    const arcL = Math.max(arcU, cutU, tackU);
    arcLight.intensity = 28 * arcL * flick;
    if (arcU > 0) arcLight.position.copy(seamW).add(V(0, 0.08, 0).applyQuaternion(sq)); else if (arcL > 0) arcLight.position.copy(tipPl).add(V(0, 0.12, 0));
    // cabo da unidade até a traseira da tocha plasma
    { const rearW = plasma.rear.clone().applyMatrix4(plasma.group.matrixWorld), rear = g24.worldToLocal(rearW.clone());
      const key = rear.toArray().map(v => v.toFixed(2)).join(',');
      if (key !== cable24Key) {
        cable24Key = key;
        const s0 = UNIT_SOCKET.clone(), s1 = V(s0.x - 0.15, DS + 0.025, s0.z + 0.05), s3 = V(rear.x + 0.25, DS + 0.025, rear.z + 0.2), s2 = s1.clone().lerp(s3, 0.5).add(V(0.1, 0, 0.15));
        setGeo(cable24, hoseAlong([s0, s1, s2, s3, V(rear.x + 0.1, (rear.y + DS) / 2, rear.z + 0.1), rear], 0.012, cableM).geometry);
      } }

    // ================= 2.4 — pintor do convés e rolo
    const cD = SD.at(t); D.place(cD); const PD = D.pose(cD); D.rig.setPose(PD);
    let dl = PD.hands.l, dr = PD.hands.r;
    const headP = rollerHead(t);
    const restEndW = SL(ROLL_REST.end.x, ROLL_REST.end.y, ROLL_REST.end.z), restHeadW = SL(ROLL_REST.head.x, ROLL_REST.head.y, ROLL_REST.head.z);
    const pickK2 = sstep(0.3, 0.9, inW(t, T24.d.pick)), dropK = sstep(0.1, 0.8, inW(t, T24.d.drop));
    const holding = t >= T24.d.pick[0] && t < T24.d.drop[1];
    let rp, rq;
    const restQ = qDir(restHeadW.clone().sub(restEndW), YAX);
    if (!holding) { rp = restEndW; rq = restQ; }
    else {
      // cabeça do rolo: bandeja (carregando tinta) → no ar → passadas → bandeja
      const load = win(t, T24.d.load, 0.15), wob = Math.sin(inW(t, T24.d.load) * Math.PI * 4) * 0.08 * load;
      let headW = restHeadW.clone().add(V(0, 0, wob).applyQuaternion(sq));
      const carry = sstep(0, 1, inW(t, [T24.d.load[1], T24.d.toD1[0] + 0.1])) * (1 - sstep(0, 1, inW(t, [T24.d.toTray[1] - 0.25, T24.d.drop[0] + 0.1])));
      const carryW = D.world(V(-0.1, 0.45, 1.55));
      headW.lerp(carryW, carry);
      if (headP) { const k = win(t, [PASS[0].t - 0.12, PASS[1].t + 2 * PASS[1].d + 0.12], 0.1) ; headW.lerp(SL(headP.x, headP.y, headP.z), Math.min(1, k * 1.0)); }
      // empunhadura a 1,8 m da cabeça, do lado do corpo
      const Gw = D.world(V(-0.12, 0.98, 0.22)), dir = Gw.clone().sub(headW).normalize();
      let G2 = headW.clone().addScaledVector(dir, roller.len);
      const q2 = qDir(headW.clone().sub(G2), YAX);
      const grabK = sstep(0, 1, inW(t, [T24.d.pick[0], T24.d.up[1]]));
      rp = restEndW.clone().lerp(G2, t < T24.d.up[1] ? grabK : 1 - dropK);
      rq = restQ.clone().slerp(q2, t < T24.d.up[1] ? grabK : 1 - dropK);
      const reach = t < T24.d.pick[1] ? sstep(0, 0.5, inW(t, T24.d.pick)) : t >= T24.d.drop[0] ? 1 - sstep(0.75, 1, inW(t, T24.d.drop)) : 1;
      dr = toHand(D, rp.clone(), reach, dr);
      dl = toHand(D, rp.clone().addScaledVector(V(0, 0, 1).applyQuaternion(rq), 0.45), reach * sstep(0.5, 1, grabK) * (1 - dropK), dl);
    }
    D.rig.setHands({ l: V(...dl), r: V(...dr) });
    D.group.updateMatrixWorld(true);
    putWorld(roller.group, D.group, rp, rq);
    roller.head.rotation.x = headP ? -(-1.5 - headP.z) / roller.R : 0;

    // ================= estado
    const cut = sAt(t) / kerfLen;
    last = {
      weld: { sparks: r3(arcU), arc: r3(28 * arcU * flick), lookout, blanket: blanketOK, extinguisher: extOK, ptTag: ptOK, tag: r3(ptOK ? safe : 0), zone: r3(safe), bead: r3(armed || t > ARC[1] ? u11 : 0) },
      plate: { cut: r3(Math.min(1, cut >= 0.9995 ? 1 : cut)), replaced: replacedAt(t), engaged: eng, trolleyZ: r3(zc) },
      grinder: r3(grindU), nonslip: r3(nonslipAt(t)), cutting: cutOn ? 1 : 0, tack: r3(tackU),
    };
  }
  let floorP0 = null, floorQ0 = null;
  update({ t: 0, safety: {} });
  const anchor24 = () => SL(PC.x, DECK + 0.05, PC.z).toArray();
  const obstacles = { maquina: mach, chapa11: g11.getObjectByName('chapa'), portico: g24.children.find(o => o.name === 'portico'), carro: trolley, unidade: unit, chapaVelha: oldPlate, chapaNova: newPlate };
  return { group, update, status: () => last, at: { welder: W.group, fireWatch: F.group, deckPainter: D.group }, rigs: { welder: W.rig, fireWatch: F.rig, deckPainter: D.rig },
    obstacles, anchor11: SPOTS.weld, anchor24, weld: g11, deck: g24 };
}

// ---------------------------------------------------------------- vitrine (peopleLineup): soldador ajoelhado com tocha e vigia com extintor
export function welderPose() {
  const P = person({ ppe: 'weld', seed: 3, actor: 'soldador' });
  const k = { ...poseOf({ name: 'kneel', u: 1 }) }; k.pitch += 0.15; P.rig.setPose(k);
  const lensM = K.realize(new THREE.MeshStandardMaterial({ color: 0x0c2a1a, roughness: 0.05, metalness: 0.6, emissive: 0xff7a20, emissiveIntensity: 0.8 }));
  P.rig.head.add(at(rb(0.1, 0.045, 0.014, 0.005, lensM, 'mascara'), 0, 0.13, 0.152));
  const tc = migTorch(); P.group.add(tc.group);
  const D = V(0.15, -0.35, 0.92).normalize(), tip = V(-0.15, 0.569, 0.7), grip = tip.clone().addScaledVector(D, -0.26);
  tc.group.position.copy(grip); tc.group.quaternion.setFromUnitVectors(ZAX, D);
  const kl = P.rig.pts.knees.l; P.rig.setHands({ r: grip.clone().addScaledVector(D, -0.05), l: V(kl.x + 0.02, kl.y + 0.12, kl.z + 0.06) });
  return P;
}
export function fireWatchPose() {
  const P = person({ ppe: 'lookout', seed: 5, actor: 'vigia-de-fogo' }); P.pose('idle');
  const e = extinguisher(); const wr = P.rig.arms.l.wrist; e.position.set(wr.x, wr.y - 0.06, wr.z); P.group.add(e);
  return P;
}
