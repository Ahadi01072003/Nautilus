// painting.js — pintura do costado (spec §9.6, Task 12): plataforma elevatória de lança, unidade de pintura no cais (bomba
// airless e panela de jato com três carretéis), mangueiras, pintor com cinto paraquedista e talabarte, bico de jato e duas
// pistolas airless (primer e tinta), jato com poeira e leque de névoa só nas passadas.
// A agenda inteira vem do coat.js (PAINT_T, mewpAt, nozzleAt, toolAt): aqui só se desenha o que ela diz, sem nada surgir do nada:
//   chegada → a plataforma vem rodando pelo cais com o giroflex aceso e o pintor ao lado, de controle na mão; sapatas baixam;
//   preparação → o pintor puxa as mangueiras dos carretéis até o engate do chassi, confere a bomba, entra no cesto no chão,
//     prende o talabarte no ponto de ancoragem e pega o bico de jato no gancho do corrimão;
//   execução → o cesto sobe (comando na mão esquerda); passadas de jato, troca pelo primer, troca pela tinta (cada ferramenta
//     sai do gancho e volta para ele), o bico segue nozzleAt e a névoa corta na virada;
//   saída → pendura a pistola, desce, solta o talabarte, sai pelo portão, desacopla e recolhe as mangueiras, recolhe a lança,
//     sobe as sapatas e a plataforma vai embora rodando com ele ao lado.
// Coordenadas do mundo (o cais); o costado vem do navio (ship.matrixWorld, casco hull.zs).
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { roundedBox, hoseAlong } from './parts.js';
import { person, MAT } from './figure.js';
import { blend } from './figure.js';
import { poseOf, toBody } from './crew.js';
import { Script } from './choreo.js';
import { PAINT_T, MEWP, CART, POSTS, mewpAt, nozzleAt, toolAt, HOSES_T } from './coat.js';
import { BERTH } from './director.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const YAX = V(0, 1, 0);
const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, v) => { const u = clamp01((v - a) / (b - a)); return u * u * (3 - 2 * u); };
const inW = (t, w) => clamp01((t - w[0]) / (w[1] - w[0]));
const midOf = (w) => (w[0] + w[1]) / 2;
const L3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const solid = (m, name) => { m.name = name; m.castShadow = true; m.receiveShadow = true; m.userData.noEdges = true; return m; };
const cyl = (rt, rb, h, seg, mat, name) => solid(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat), name);
const box = (w, h, d, r, mat, name) => solid(roundedBox(w, h, d, r, mat), name);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
// cilindro entre dois pontos (local do pai): reposiciona uma malha de altura 1 em y
const span = (o, a, b, r = 1) => { const d = b.clone().sub(a), L = d.length(); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(YAX, d.normalize()); o.scale.set(r, Math.max(1e-3, L), r); return o; };

const T = PAINT_T;
const STAND = { blast: 0.45, gun: 0.3 };   // distância do bico ao costado (m)
export const PAINT_ANCHOR = [0.35, 0.95, 0.14];   // ponto de ancoragem do talabarte (poste do meio do corrimão da frente)
const HOOKS = { jato: [0.34, 1.08, 0.5], primer: [0.34, 1.08, 0.33], tinta: [0.34, 1.08, 0.16] };   // ganchos no corrimão da frente, do lado em que as passadas terminam
const COUPLE_BASKET = [-0.3, 0.32, -0.62], COUPLE_CHASSIS = [-0.45, 0.66, 1.33];
const CONTROL = [0.05, 1.0, -0.66];       // comando do cesto no corrimão esquerdo (mão esquerda)
const IN_BASKET = { board: [-0.05, 0.05, 0.3], work: [0.08, 0.05, -0.08] };

// ---------------------------------------------------------------- ferramentas (origem na empunhadura; +z = jato)
function blastNozzle() {
  const g = new THREE.Group(); g.name = 'bico-jato';
  const dark = K.mat(0x1d2024, { rough: 0.6 }), steel = K.mat(0x9aa0a6, { rough: 0.35, metal: 0.8 });
  const prof = [[0, -0.07], [0.03, -0.07], [0.032, -0.05], [0.03, 0.08], [0.026, 0.1], [0.024, 0.3], [0.017, 0.31], [0, 0.31]];
  const body = solid(new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 16), steel), 'bico-jato');
  body.rotation.x = Math.PI / 2; g.add(body);
  g.add(at(box(0.02, 0.05, 0.12, 0.006, K.mat(0xd2321e, { rough: 0.5 }), 'bico-jato'), 0, -0.045, 0.02));   // alavanca de homem-morto
  g.add(at(solid(new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.008, 6, 16), dark), 'bico-jato'), 0, 0, 0.09));
  return { group: g, tip: V(0, 0, 0.31), rear: V(0, 0, -0.07), front: V(0.0, 0.0, 0.16), hook: V(0, 0.03, 0.05), stand: STAND.blast };
}
function sprayGun(color) {
  const g = new THREE.Group(); g.name = 'pistola';
  const RB = (w, h, d, r) => box(w, h, d, r, MAT.dark(), 'pistola');
  const grip = RB(0.03, 0.12, 0.04, 0.008); grip.position.set(0, -0.02, 0); grip.rotation.x = 0.25; g.add(grip);
  g.add(at(RB(0.035, 0.04, 0.2, 0.008), 0, 0.055, 0.07));
  g.add(at(cyl(0.008, 0.008, 0.06, 8, MAT.chrome(), 'pistola'), 0, 0.055, 0.2)); g.children[g.children.length - 1].rotation.x = Math.PI / 2;
  g.add(at(box(0.045, 0.02, 0.02, 0.005, MAT.chrome(), 'pistola'), 0, 0.06, 0.235));     // capa do bico (leque vertical)
  g.add(at(box(0.008, 0.05, 0.03, 0.003, K.mat(color, { rough: 0.5 }), 'pistola'), 0, 0.02, 0.035));   // gatilho (cor da camada)
  return { group: g, tip: V(0, 0.06, 0.245), rear: V(0, -0.08, 0.0), front: V(0.035, 0.03, 0.1), hook: V(0, 0.07, 0.02), stand: STAND.gun };
}

// ---------------------------------------------------------------- plataforma elevatória de lança
function mewpModel() {
  const root = new THREE.Group(); root.name = 'plataforma'; root.userData.prop = 'plataforma'; root.userData.vmax = 1.8;
  const yel = K.mat(0xe2a417, { rough: 0.48, metal: 0.25 }), dark = K.mat(0x23272c, { rough: 0.65, metal: 0.3 }), tire = K.mat(0x17181a, { rough: 0.92 }),
    steel = K.mat(0x8e9499, { rough: 0.38, metal: 0.75 }), grating = K.mat(0x3b4045, { rough: 0.8, metal: 0.45 });
  const chassis = at(box(1.5, 0.55, 2.6, 0.06, yel, 'chassi'), 0, 0.62, 0); root.add(chassis);
  root.add(at(box(1.3, 0.08, 2.3, 0.02, dark, 'chassi'), 0, 0.92, 0));
  root.add(at(box(0.5, 0.18, 0.1, 0.02, dark, 'chassi'), COUPLE_CHASSIS[0], COUPLE_CHASSIS[1], COUPLE_CHASSIS[2] - 0.03));   // engate das mangueiras
  // rodas (giram com a distância)
  const wheels = [[-0.66, 0.92], [0.66, 0.92], [-0.66, -0.92], [0.66, -0.92]].map(([x, z]) => {
    const w = new THREE.Group(); w.position.set(x, 0.33, z); root.add(w);
    const tr = cyl(0.33, 0.33, 0.26, 22, tire, 'roda'); tr.rotation.z = Math.PI / 2; w.add(tr);
    const hub = cyl(0.19, 0.19, 0.27, 12, steel, 'roda'); hub.rotation.z = Math.PI / 2; w.add(hub);
    [0, 1, 2].forEach(k => { const lug = box(0.272, 0.05, 0.05, 0.01, dark, 'roda'); lug.position.set(0, Math.cos(k * 2.1) * 0.12, Math.sin(k * 2.1) * 0.12); w.add(lug); });
    return w;
  });
  // sapatas: viga telescópica na diagonal + macaco vertical + patola
  const legs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => {
    const dir = V(sx * 0.46, 0, sz * 0.46).normalize(), c0 = V(sx * 0.6, 0.5, sz * 1.1);
    const outer = box(0.42, 0.13, 0.13, 0.02, yel, 'sapata'); outer.position.copy(c0).addScaledVector(dir, 0.16); outer.quaternion.setFromUnitVectors(V(1, 0, 0), dir); root.add(outer);
    const inner = box(0.44, 0.1, 0.1, 0.015, steel, 'sapata'); inner.quaternion.copy(outer.quaternion); root.add(inner);
    const jack = cyl(0.045, 0.045, 1, 10, steel, 'sapata'); root.add(jack);
    const pad = cyl(0.16, 0.17, 0.04, 16, dark, 'sapata'); root.add(pad);
    return { dir, c0, inner, jack, pad };
  });
  // giro: mesa, carenagem, contrapeso, giroflex
  const turret = new THREE.Group(); turret.position.set(0, 0.95, 0); root.add(turret);
  turret.add(at(cyl(0.55, 0.55, 0.1, 28, dark, 'giro'), 0, 0.05, 0));
  turret.add(at(box(1.05, 0.5, 0.95, 0.05, yel, 'giro'), -0.18, 0.35, 0));
  turret.add(at(box(0.36, 0.52, 1.0, 0.04, dark, 'giro'), -0.66, 0.36, 0));
  turret.add(at(box(0.3, 0.42, 0.24, 0.03, yel, 'giro'), 0, 0.58, 0.16), at(box(0.3, 0.42, 0.24, 0.03, yel, 'giro'), 0, 0.58, -0.16));   // mancais do pino
  const beaconM = new THREE.MeshStandardMaterial({ color: 0xffa21a, emissive: 0xff8a00, emissiveIntensity: 0, roughness: 0.3 }); beaconM.clippingPlanes = [K.PLANES.real];
  turret.add(at(cyl(0.06, 0.07, 0.04, 14, dark, 'giroflex'), -0.62, 0.64, 0.36));
  const beacon = at(solid(new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), beaconM), 'giroflex'), -0.62, 0.69, 0.36); turret.add(beacon);
  const glow = fx.glowSprite(0xff9a20, 0.9); glow.group.position.set(-0.62, 0.7, 0.36); turret.add(glow.group);
  // lança: pino, seção base, seção telescópica, cilindro de elevação
  const boom = new THREE.Group(); boom.position.set(0, MEWP.pivotH - 0.95, 0); turret.add(boom);
  boom.add(at(cyl(0.07, 0.07, 0.56, 14, steel, 'lanca'), 0, 0, 0)); boom.children[0].rotation.x = Math.PI / 2;
  const base = at(box(2.5, 0.36, 0.32, 0.04, yel, 'lanca'), 0.95, 0, 0); boom.add(base);
  const fly = box(2.6, 0.28, 0.24, 0.035, yel, 'lanca'); boom.add(fly);
  const tip = new THREE.Group(); boom.add(tip);
  tip.add(at(cyl(0.06, 0.06, 0.3, 12, steel, 'lanca'), 0, 0, 0)); tip.children[0].rotation.x = Math.PI / 2;
  const barrel = cyl(0.065, 0.065, 1, 12, steel, 'lanca'), rod = cyl(0.035, 0.035, 1, 10, MAT.chrome(), 'lanca'); turret.add(barrel, rod);
  // cesto: piso de grade, rodapé, corrimão em dois níveis, portão, comando, ancoragem, ganchos, engate, rotator
  const basket = new THREE.Group(); basket.name = 'cesto'; basket.userData.prop = 'plataforma-cesto'; basket.userData.vmax = 2.2; root.add(basket);
  const bx = 0.375, bz = 0.75;
  basket.add(at(box(0.75, 0.05, 1.5, 0.01, grating, 'cesto'), 0, 0.025, 0));
  [[0.75, 0.15, 0.012, 0, -bz], [0.012, 0.15, 1.5, bx, 0], [0.012, 0.15, 1.5, -bx, 0]].forEach(([w, h, d, x, z]) => basket.add(at(box(w, h, d, 0.004, yel, 'cesto'), x, 0.125, z)));
  basket.add(at(box(0.075, 0.15, 0.012, 0.004, yel, 'cesto'), bx - 0.0375, 0.125, bz), at(box(0.075, 0.15, 0.012, 0.004, yel, 'cesto'), -bx + 0.0375, 0.125, bz));
  const post = (x, z) => basket.add(at(cyl(0.022, 0.022, 1.1, 8, yel, 'cesto'), x, 0.6, z));
  [[bx, bz], [-bx, bz], [bx, -bz], [-bx, -bz], [bx, 0], [-bx, 0], [0.3, bz], [-0.3, bz]].forEach(([x, z]) => post(x, z));
  const rail = (a, b) => { const m = cyl(0.022, 0.022, 1, 8, yel, 'cesto'); span(m, a, b); basket.add(m); };
  for (const y of [0.6, 1.12]) {
    rail(V(-bx, y, -bz), V(bx, y, -bz)); rail(V(bx, y, -bz), V(bx, y, bz)); rail(V(-bx, y, -bz), V(-bx, y, bz));
    rail(V(bx, y, bz), V(0.3, y, bz)); rail(V(-bx, y, bz), V(-0.3, y, bz));
  }
  const gate = new THREE.Group(); gate.position.set(-0.3, 0, bz); basket.add(gate);   // dobradiça no poste x = −0,3, abre para dentro
  for (const y of [0.6, 1.12]) { const m = cyl(0.02, 0.02, 1, 8, yel, 'cesto'); span(m, V(0.02, y, 0), V(0.58, y, 0)); gate.add(m); }
  { const m = cyl(0.02, 0.02, 1, 8, yel, 'cesto'); span(m, V(0.58, 0.55, 0), V(0.58, 1.14, 0)); gate.add(m); }
  basket.add(at(box(0.3, 0.24, 0.16, 0.02, dark, 'comando'), CONTROL[0], CONTROL[1] - 0.1, CONTROL[2]));
  basket.add(at(cyl(0.03, 0.03, 0.02, 12, K.mat(0xd22020, { rough: 0.4, emissive: 0x400000, ei: 0.4 }), 'comando'), CONTROL[0] + 0.09, CONTROL[1] + 0.03, CONTROL[2] + 0.02));
  basket.add(at(cyl(0.008, 0.012, 0.08, 8, dark, 'comando'), CONTROL[0] - 0.05, CONTROL[1] + 0.06, CONTROL[2]));   // joystick
  basket.add(at(solid(new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.009, 8, 16), MAT.chrome()), 'ancoragem'), ...PAINT_ANCHOR));
  for (const k of Object.keys(HOOKS)) { const [x, y, z] = HOOKS[k]; const h = solid(new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 14), MAT.chrome()), 'gancho'); h.position.set(x + 0.02, y + 0.01, z); basket.add(h); }
  basket.add(at(box(0.12, 0.1, 0.16, 0.015, dark, 'engate'), ...COUPLE_BASKET));
  basket.add(at(box(0.16, 0.32, 0.34, 0.03, yel, 'rotator'), -0.46, 0.32, 0));
  return { root, chassis, wheels, legs, turret, boom, base, fly, tip, barrel, rod, basket, gate, beaconM, glow };
}

// ---------------------------------------------------------------- unidade de pintura no cais: skid, bomba airless dupla, panela de jato, carretéis
function cartModel() {
  const g = new THREE.Group(); g.name = 'unidade-pintura'; g.position.set(...CART);
  const skid = K.mat(0x30363c, { rough: 0.7, metal: 0.4 }), blue = K.mat(0x1f5fa8, { rough: 0.45, metal: 0.3 }), steel = K.mat(0x9aa0a6, { rough: 0.4, metal: 0.75 }), red = K.mat(0xb8321e, { rough: 0.5, metal: 0.2 });
  g.add(at(box(1.2, 0.12, 1.7, 0.02, skid, 'unidade'), 0, 0.06, 0));
  // panela de jato (vaso de pressão com fundo cônico, sobre pés)
  const pot = [[0, 0.25], [0.12, 0.27], [0.3, 0.45], [0.3, 1.05], [0.26, 1.15], [0.1, 1.2], [0, 1.2]];
  g.add(at(solid(new THREE.Mesh(new THREE.LatheGeometry(pot.map(([r, y]) => new THREE.Vector2(r, y)), 22), red), 'unidade'), -0.2, 0, -0.42));
  [[0.2, 0.2], [-0.2, 0.2], [0, -0.25]].forEach(([x, z]) => g.add(at(cyl(0.025, 0.025, 0.35, 8, skid, 'unidade'), -0.2 + x, 0.27, -0.42 + z)));
  // bombas airless (motor + bomba) e tambores de tinta
  for (const [z, c] of [[0.2, 0x8f979a], [0.62, 0x2a6f9a]]) {
    g.add(at(box(0.36, 0.36, 0.3, 0.03, blue, 'unidade'), -0.25, 0.32, z));
    g.add(at(cyl(0.05, 0.05, 0.4, 12, steel, 'unidade'), -0.25, 0.72, z));
    g.add(at(cyl(0.17, 0.17, 0.42, 20, K.mat(c, { rough: 0.5, metal: 0.3 }), 'unidade'), 0.15, 0.33, z));   // tambor
  }
  // três carretéis de mangueira, eixo em z, virados para o chassi (+x): jato (grosso), primer e tinta
  const reels = [-0.45, 0.12, 0.55].map((z, i) => {
    const r = new THREE.Group(); r.position.set(0.42, 0.62, z); g.add(r);
    [-0.09, 0.09].forEach(dz => { const f = cyl(0.26, 0.26, 0.015, 24, steel, 'carretel'); f.rotation.x = Math.PI / 2; f.position.z = dz; r.add(f); });
    const coil = solid(new THREE.Mesh(new THREE.TorusGeometry(0.16, i === 0 ? 0.075 : 0.06, 10, 28), K.mat(0x1b1d20, { rough: 0.75 })), 'carretel'); r.add(coil);
    r.add(at(box(0.08, 0.6, 0.06, 0.01, skid, 'carretel'), 0, -0.3, 0));
    return r;
  });
  return { group: g, reels };
}

// ---------------------------------------------------------------- o módulo
export function painting(ship) {
  const group = new THREE.Group(); group.name = 'pintura-costado';
  if (!ship) { ship = new THREE.Object3D(); ship.position.set(BERTH.x, 0, BERTH.z); ship.rotation.y = BERTH.ry; ship.updateMatrixWorld(true); ship.userData.hull = { zs: () => 10.56 }; }
  const hull = ship.userData.hull || { zs: () => 10.56 };
  const M = mewpModel(); group.add(M.root);
  const cart = cartModel(); group.add(cart.group);
  const tools = { jato: blastNozzle(), primer: sprayGun(0x8f979a), tinta: sprayGun(0x2a6f9a) };
  Object.entries(tools).forEach(([k, o]) => { o.group.userData.prop = `ferramenta-${k}`; o.group.userData.vmax = 5; group.add(o.group); });   // ferramenta de mão: anda com o pintor
  // pintor: macacão branco, capacete, óculos, respirador, cinto paraquedista; talabarte e controle remoto pendurados nele
  const P = person({ ppe: 'paint', seed: 7, actor: 'pintor' }); P.group.name = 'pintor'; group.add(P.group);
  const sc = P.group.scale.x, rig = P.rig;
  const lanM = K.mat(0x1f5fa8, { rough: 0.7 }), hookM = MAT.chrome();
  let lanyard = null;
  const absorber = box(0.05, 0.11, 0.045, 0.012, MAT.dark(), 'talabarte'); P.group.add(absorber);
  const hook = solid(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 6, 14), hookM), 'talabarte'); P.group.add(hook);
  const remote = new THREE.Group(); remote.name = 'controle'; P.group.add(remote);
  remote.add(box(0.2, 0.06, 0.13, 0.015, K.mat(0xe2a417, { rough: 0.5 }), 'controle'));
  remote.add(at(cyl(0.01, 0.014, 0.05, 8, MAT.dark(), 'controle'), 0.05, 0.05, 0), at(cyl(0.012, 0.012, 0.02, 10, K.mat(0xd22020, { rough: 0.4 }), 'controle'), -0.06, 0.04, 0));
  // efeitos: jato (cone estreito), poeira do jateamento, leques de primer e de tinta
  const jet = fx.paintMist({ seed: 31, dir: [0, 0, 1], color: 0xd9d6cc, count: 200, length: STAND.blast + 0.06, spread: 0.22, alpha: 0.55 });
  const mists = { primer: fx.paintMist({ seed: 32, dir: [0, 0, 1], color: 0xb9c1c4, count: 300, length: STAND.gun + 0.03, spread: 0.95, fan: [0.18, 1], alpha: 0.5 }),
                  tinta: fx.paintMist({ seed: 33, dir: [0, 0, 1], color: 0x2a6f9a, count: 300, length: STAND.gun + 0.03, spread: 0.95, fan: [0.18, 1], alpha: 0.5 }) };
  const over = { primer: fx.paintMist({ seed: 34, dir: [0, 0, 1], color: 0xc4cacc, count: 120, length: 0.7, spread: 0.9, alpha: 0.12 }),
                 tinta: fx.paintMist({ seed: 35, dir: [0, 0, 1], color: 0x3a7aa2, count: 120, length: 0.7, spread: 0.9, alpha: 0.12 }) };   // névoa de overspray que volta do costado
  [jet, ...Object.values(mists), ...Object.values(over)].forEach(m => group.add(m.group));
  const W = new THREE.Vector3(), Wd = new THREE.Vector3(), Q = new THREE.Quaternion(), Qb = new THREE.Quaternion(), M4 = new THREE.Matrix4();
  // ponto do costado de bombordo (x, y locais do navio) no mundo, e direção do jato (para dentro do casco)
  const hullPt = (x, y, out) => { ship.updateWorldMatrix(true, false); return out.set(x, y, -hull.zs(x, y)).applyMatrix4(ship.matrixWorld); };
  const sprayDir = (out) => out.set(0, 0, 1).transformDirection(ship.matrixWorld);
  const dust = fx.dust({ seed: 36, rate: 22, life: 2.4, color: 0x8b7d6c, alpha: 0.42, size1: 0.8, speed: 1.4,
    emit: (te) => { const n = nozzleAt(te); return n.on && n.layer === 0; },
    originAt: (te) => { const n = nozzleAt(te), p = hullPt(n.x, n.y, new THREE.Vector3()); sprayDir(Wd); p.addScaledVector(Wd, -0.06); return [p.x, p.y, p.z]; } });
  group.add(dust.group);

  // ---- roteiro do pintor (choreo.Script): 'quay' = mundo; 'basket' = cesto (piso em y = 0,05)
  const restW = (p) => [MEWP.rest[0] + p[0], MEWP.rest[1] + p[1], MEWP.rest[2] + p[2]];
  const chassisAt = [MEWP.park[0], MEWP.park[1], MEWP.park[2]], couplePt = [MEWP.park[0] + COUPLE_CHASSIS[0], MEWP.park[1], MEWP.park[2] + COUPLE_CHASSIS[2]];
  const START = [POSTS.drive[0], 2.5, POSTS.drive[2] + MEWP.away - MEWP.park[2]];
  const yawTo = (f, to) => Math.atan2(to[0] - f[0], to[2] - f[2]);
  const ryIn = yawTo(restW(IN_BASKET.board), restW([0, 0, 0]));          // entra olhando o centro do cesto
  const toAnchor = () => [PAINT_ANCHOR[0], 0, PAINT_ANCHOR[2]];   // olhar para o ponto de ancoragem (referencial do cesto)
  const S = new Script('pintor', 'quay', START, 0)
    .walk(T.drive[0], T.drive[1], [POSTS.drive], { ramp: 0.2 })
    .stand(T.drive[1], T.outriggers[1], { face: chassisAt })
    .walk(T.outriggers[1] + 0.05, T.toCart[1], [POSTS.cart], { face: CART })
    .stand(T.pickHose[0], T.pickHose[1], { pose: 'work', face: CART })
    .walk(T.carryHose[0], T.carryHose[1], [POSTS.couple], { face: couplePt })
    .stand(T.couple[0], T.couple[1], { pose: 'crouch', face: couplePt })
    .walk(T.backToCart[0], T.backToCart[1], [POSTS.cart], { face: CART })
    .stand(T.backToCart[1], T.walk[0], { pose: 'work', face: CART })
    .walk(T.walk[0], T.walk[1], [[-2.6, 2.5, -17.0], POSTS.gate], { face: restW([0, 0, 0]) })
    .move(T.board[0], T.board[1], restW(IN_BASKET.board), { face: restW([0, 0, 0]) })
    .frame(T.board[1], 'basket', IN_BASKET.board, ryIn)
    .move(T.clip[0], T.clip[1], IN_BASKET.work, { face: toAnchor(IN_BASKET.work) })        // vai ao posto prendendo o talabarte
    .stand(T.clip[1], T.takeBlast[1], { face: Math.PI / 2 })                               // de frente para o costado
    .stand(T.lower[1], T.unclip[0], { face: Math.PI / 2 })
    .stand(T.unclip[0], T.unclip[1] - 0.05, { face: toAnchor(IN_BASKET.work) })
    .move(T.unclip[1] - 0.05, T.stepOut[0] + 0.15, IN_BASKET.board, { face: 0 })            // vai ao portão
    .frame(T.stepOut[0] + 0.15, 'quay', restW(IN_BASKET.board), 0)
    .move(T.stepOut[0] + 0.15, T.stepOut[0] + 0.45, POSTS.gate, { face: 0 })               // desce do cesto
    .walk(T.stepOut[0] + 0.5, T.back[1], [[-2.6, 2.5, -17.0], POSTS.couple], { face: couplePt })
    .stand(T.decouple[0], T.decouple[1], { pose: 'crouch', face: couplePt })
    .walk(T.coil[0], T.coil[1], [POSTS.cart], { face: CART })
    .stand(T.stowHose[0], T.stowHose[1], { pose: 'work', face: CART })
    .walk(T.toDrive[0], T.toDrive[1], [POSTS.drive], { face: chassisAt })
    .stand(T.toDrive[1], T.leave[0], { face: chassisAt })
    .walk(T.leave[0], T.leave[1], [START], { ramp: 0.2 });
  // controle remoto nas mãos: dirigindo, sapatas e recolhimento da lança
  const remoteOn = (t) => {
    const win = (a, b) => sstep(a - 0.4, a, t) * (1 - sstep(b, b + 0.4, t));
    return Math.max(win(T.drive[0], T.outriggers[1]), win(T.toDrive[1], T.leave[1]));
  };
  // mangueiras do chão: nos carretéis → na mão do pintor → no engate → na mão → nos carretéis
  const hoseHand = (t) => (t >= T.pickHose[0] + 0.4 && t < HOSES_T.connect) || (t >= HOSES_T.disconnect && t < T.stowHose[0] + 0.4);
  // ferramenta na mão: k = 0 no gancho → 1 na mão; reach = peso da mão direita indo à empunhadura
  function toolPhase(t) {
    const takeIn = (w, name) => { const u = inW(t, w); return { name, k: sstep(0.2, 1, u), reach: sstep(0, 0.3, u) }; };
    const putBack = (w, name) => { const u = inW(t, w); return { name, k: 1 - sstep(0, 0.8, u), reach: 1 - sstep(0.75, 1, u) }; };
    if (t < T.takeBlast[0]) return null;
    if (t < T.takeBlast[1]) return takeIn(T.takeBlast, 'jato');
    if (t < T.swap[0]) return { name: 'jato', k: 1, reach: 1 };
    if (t < midOf(T.swap)) return putBack([T.swap[0], midOf(T.swap)], 'jato');
    if (t < T.swap[1]) return takeIn([midOf(T.swap), T.swap[1]], 'primer');
    if (t < T.gunSwap[0]) return { name: 'primer', k: 1, reach: 1 };
    if (t < midOf(T.gunSwap)) return putBack([T.gunSwap[0], midOf(T.gunSwap)], 'primer');
    if (t < T.gunSwap[1]) return takeIn([midOf(T.gunSwap), T.gunSwap[1]], 'tinta');
    if (t < T.hangGun[0]) return { name: 'tinta', k: 1, reach: 1 };
    if (t < T.hangGun[1]) return putBack(T.hangGun, 'tinta');
    return null;
  }
  const aimW = (t) => sstep(T.raise[1] - 0.45, T.raise[1] + 0.02, t);   // da posição de pronto à mira (fim da subida)

  let last = {}, hoseKey = '', boomKey = '', toolKey = '', lanKey = '';
  let groundHose = null, boomHose = null, toolHoses = [];
  const hoseMat = K.mat(0x1b1d20, { rough: 0.72 }), hoseMat2 = K.mat(0x2e3338, { rough: 0.6 });
  const rebuild = (old, pts, r, mat, name) => { if (old) { old.geometry.dispose(); group.remove(old); } const m = hoseAlong(pts.map(p => p.isVector3 ? p : V(...p)), r, mat); m.name = name; m.userData.noEdges = true; group.add(m); return m; };
  const toolT = {};   // transformação de cada ferramenta (mundo) neste quadro
  const hookW = (name, out) => out.set(...HOOKS[name]).applyMatrix4(M.basket.matrixWorld);
  function placeTool(name, t, ph, bodyM) {
    const o = tools[name], g = o.group;
    // no gancho: cano para baixo, pendurado pela empunhadura
    M.basket.getWorldQuaternion(Qb);
    const qHook = Qb.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.15, 0, 0)));
    const pHook = hookW(name, V()).sub(o.hook.clone().applyQuaternion(qHook));
    if (!ph || ph.name !== name || ph.k <= 0) { g.position.copy(pHook); g.quaternion.copy(qHook); return; }
    // na mão: pronto (corpo) ↔ mira (costado, pelo nozzleAt)
    const qReady = new THREE.Quaternion().setFromRotationMatrix(bodyM).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.55, 0, 0)));
    const pReady = V(-0.13, 1.02, 0.36).applyMatrix4(bodyM);
    const n = nozzleAt(t), hit = hullPt(n.x, n.y, V()), d = sprayDir(V());
    const qAim = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d);
    const tipW = hit.clone().addScaledVector(d, -o.stand), pAim = tipW.sub(o.tip.clone().applyQuaternion(qAim));
    const a = aimW(t), pHand = pReady.clone().lerp(pAim, a), qHand = qReady.clone().slerp(qAim, a);
    g.position.copy(pHook).lerp(pHand, ph.k); g.quaternion.copy(qHook).slerp(qHand, ph.k);
  }
  function update(s) {
    const t = s.t, m = mewpAt(t);
    // ---- plataforma
    const C = m.chassis; M.root.position.set(...C);
    const spin = -(C[2] - MEWP.away) / 0.33; M.wheels.forEach(w => { w.rotation.x = spin; });
    const ext = clamp01(m.outriggers / 0.6), down = clamp01((m.outriggers - 0.6) / 0.4);
    for (const L of M.legs) {
      L.inner.position.copy(L.c0).addScaledVector(L.dir, 0.22 + 0.42 * ext);
      const end = L.c0.clone().addScaledVector(L.dir, 0.22 + 0.42 * ext + 0.2), footY = 0.46 - 0.44 * down;
      span(L.jack, V(end.x, 0.56, end.z), V(end.x, footY + 0.02, end.z), 1); L.pad.position.set(end.x, footY, end.z);
    }
    M.turret.rotation.y = -m.yaw; M.boom.rotation.z = m.theta;
    M.base.position.set(0.95, 0, 0); M.fly.position.set(m.L - 1.3, 0, 0); M.tip.position.set(m.L, 0, 0);
    { const piv = V(0, MEWP.pivotH - 0.95, 0), Bp = piv.clone().add(V(Math.cos(m.theta) * 1.1, Math.sin(m.theta) * 1.1 - 0.2, 0)), A = V(0.42, 0.28, 0);
      const d = Bp.clone().sub(A), Lc = d.length(), u = d.clone().normalize();
      span(M.barrel, A, A.clone().addScaledVector(u, Math.min(0.62, Lc * 0.6)), 1); span(M.rod, A.clone().addScaledVector(u, Lc * 0.35), Bp, 1); }
    M.basket.position.set(m.basket[0] - C[0], m.basket[1] - C[1], m.basket[2] - C[2]); M.basket.rotation.y = -m.yaw;
    const gateA = Math.max(Math.sin(Math.PI * inW(t, [T.board[0] - 0.25, T.board[1] + 0.2])), Math.sin(Math.PI * inW(t, [T.stepOut[0] - 0.2, T.stepOut[0] + 0.35])));
    M.gate.rotation.y = -1.35 * gateA;
    const flash = m.beacon ? Math.pow(0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 1.4), 3) : 0;
    M.beaconM.emissiveIntensity = 0.3 + 3.5 * flash; M.glow.update(flash, t);
    group.updateMatrixWorld(true);
    // ---- pintor: posição e pose pela coreografia; braços pelas ferramentas
    const c = S.at(t), inB = c.frame === 'basket';
    let pos = c.pos, ry = c.ry;
    if (inB) { W.set(...c.pos).applyMatrix4(M.basket.matrixWorld); pos = [W.x, W.y, W.z]; ry = c.ry - m.yaw; }
    const ph = toolPhase(t), working = ph && ph.k > 0.5 && aimW(t) > 0.5;
    const P1 = poseOf(c.pose); let Pz = c.prev ? blend(poseOf(c.prev), P1, sstep(0, 1, c.w)) : P1;
    // trabalhando no cesto: quadril e tronco acompanham o bico (pés parados), cabeça olhando o leque
    const n = nozzleAt(t), lat = working ? THREE.MathUtils.clamp((n.x - (18.4 + 19.6) / 2) / 0.6, -1, 1) : 0;   // + = proa = mundo −z = esquerda do pintor
    if (inB) Pz = { ...Pz, pelvis: [Pz.pelvis[0] + 0.1 * lat * sstep(0, 1, aimW(t)), Pz.pelvis[1] - 0.03 * aimW(t), Pz.pelvis[2]], yaw: (Pz.yaw || 0) + 0.42 * lat, headPitch: 0.1 + 0.15 * (5.85 - n.y) / 0.25 * aimW(t),
      ankles: { l: [0.15, 0.12, 0.08], r: [-0.15, 0.12, -0.1] } };
    P.group.position.set(...pos); P.group.quaternion.setFromAxisAngle(YAX, ry); P.group.updateMatrixWorld(true);
    rig.setPose(Pz);
    const bodyM = P.group.matrixWorld;
    // ferramentas
    for (const name of Object.keys(tools)) placeTool(name, t, ph, bodyM);
    group.updateMatrixWorld(true);
    // mãos (mundo → corpo): direita na empunhadura / no gancho; esquerda à frente da ferramenta ou no comando do cesto
    const handTo = (wp, k, base) => k > 0 ? L3(base, toBody([wp.x, wp.y, wp.z], pos, ry, sc), k) : base;
    let hl = Pz.hands.l, hr = Pz.hands.r;
    if (ph) {
      const o = tools[ph.name], g = o.group, grip = V(0, -0.045, -0.05).applyMatrix4(g.matrixWorld), front = o.front.clone().add(V(0, -0.03, 0)).applyMatrix4(g.matrixWorld);
      hr = handTo(grip, ph.reach, hr);
      hl = handTo(front, ph.reach * ph.k * aimW(t), hl);
    }
    // talabarte: a mão direita leva o gancho do quadril ao ponto de ancoragem (e de volta)
    const anchorW = V(...PAINT_ANCHOR).applyMatrix4(M.basket.matrixWorld), hipW = V(0.16, 0.92, -0.05).applyMatrix4(bodyM);
    const clipU = inW(t, T.clip), unU = inW(t, T.unclip), inClip = t >= T.clip[0] && t < T.clip[1], inUn = t >= T.unclip[0] && t < T.unclip[1];
    if (inClip) hr = handTo(hipW.clone().lerp(anchorW, sstep(0.45, 0.88, clipU)), sstep(0.08, 0.35, clipU) * (1 - sstep(0.9, 1, clipU)), hr);
    if (inUn) hr = handTo(anchorW.clone().lerp(hipW, sstep(0.35, 0.8, unU)), sstep(0, 0.25, unU) * (1 - sstep(0.85, 1, unU)), hr);
    // comando do cesto na mão esquerda: subindo, descendo
    const ctl = Math.max(sstep(T.raise[0] - 0.3, T.raise[0], t) * (1 - sstep(T.raise[1] - 0.5, T.raise[1] - 0.2, t)), sstep(T.lower[0] - 0.3, T.lower[0], t) * (1 - sstep(T.lower[1], T.lower[1] + 0.3, t)));
    if (ctl > 0) hl = handTo(V(...CONTROL).add(V(0, 0.08, -0.04)).applyMatrix4(M.basket.matrixWorld), ctl, hl);
    // controle remoto: no peito (alça) ou nas duas mãos
    const rk = remoteOn(t);
    remote.position.set(0, 1.08 + 0.06 * rk, 0.17 + 0.17 * rk); remote.rotation.set(-0.3 - 0.6 * rk, 0, 0);
    if (rk > 0) { const rl = V(0.09, 1.1 + 0.06 * rk, 0.3 + 0.15 * rk), rr = V(-0.09, 1.1 + 0.06 * rk, 0.3 + 0.15 * rk); hl = L3(hl, rl.toArray(), rk); hr = L3(hr, rr.toArray(), rk); }
    // mangueiras do chão: as pontas na mão direita enquanto leva/traz
    if (hoseHand(t) && !ph) { const k = Math.min(sstep(T.pickHose[0] + 0.1, T.pickHose[0] + 0.4, t) + (t >= HOSES_T.disconnect ? 1 : 0), 1); hr = L3(hr, [-0.2, 0.95, 0.25], k); }
    rig.setHands({ l: V(...hl), r: V(...hr) });
    P.group.updateMatrixWorld(true);
    // ---- talabarte: gancho no quadril (guardado) → na mão → no ponto de ancoragem
    const hipL = V(0.16, 0.92, -0.05), palmL = rig.arms.r.wrist.clone(), anchorL = P.group.worldToLocal(anchorW.clone());
    let hk, latched;
    if (inClip && clipU >= 0.38 && clipU < 0.86) { hk = palmL; latched = false; }
    else if (inUn && unU >= 0.3 && unU < 0.85) { hk = palmL; latched = false; }
    else if ((inClip && clipU >= 0.86) || (t >= T.clip[1] && t < T.unclip[0]) || (inUn && unU < 0.3)) { hk = anchorL; latched = true; }
    else { hk = hipL; latched = false; }
    const dr = rig.pts.dring;
    const lk = [dr, hk].map(v => v.toArray().map(r3).join(',')).join('|');
    if (lk !== lanKey) {
      lanKey = lk;
      const mid1 = dr.clone().add(V(0.14, -0.12, -0.08)), mid2 = mid1.clone().lerp(hk, 0.55).add(V(0, -0.12 - 0.1 * Math.min(1, dr.distanceTo(hk)), 0));
      if (lanyard) { lanyard.geometry.dispose(); P.group.remove(lanyard); }
      lanyard = hoseAlong([dr.clone(), mid1, mid2, hk.clone()], 0.012, lanM); lanyard.name = 'talabarte'; lanyard.userData.noEdges = true; P.group.add(lanyard);
      absorber.position.copy(mid1); hook.position.copy(hk);
    }
    // ---- mangueiras: chão (carretéis ↔ mão ↔ engate), lança (engate → giro → lança → cesto) e cesto → ferramentas
    const reelW = (i) => V(0.5, 0.55, [-0.45, 0.12, 0.55][i]).add(V(...CART));
    const engW = V(...COUPLE_CHASSIS).applyMatrix4(M.root.matrixWorld);
    const handW = rig.arms.r.wrist.clone().applyMatrix4(P.group.matrixWorld);
    const gEnd = t >= HOSES_T.connect && t < HOSES_T.disconnect ? engW : hoseHand(t) ? handW : null;
    const hk2 = gEnd ? gEnd.toArray().map(v => v.toFixed(2)).join(',') : 'reel';
    if (hk2 !== hoseKey) {
      hoseKey = hk2;
      const pts = [];
      if (gEnd) {
        const r0 = reelW(1), floorA = V(r0.x + 0.35, 2.54, r0.z + 0.05), floorB = V(gEnd.x - 0.25 * Math.sign(gEnd.x - r0.x || 1), 2.54, gEnd.z + 0.2);
        pts.push(r0, V(r0.x + 0.2, 2.75, r0.z), floorA, floorA.clone().lerp(floorB, 0.5).add(V(0, 0, 0.12)), floorB, V(gEnd.x, (gEnd.y + 2.54) / 2, gEnd.z + 0.1), gEnd);
      } else { const r0 = reelW(1); pts.push(r0, V(r0.x + 0.1, r0.y - 0.25, r0.z), V(r0.x + 0.12, 2.56, r0.z + 0.05)); }
      groundHose = rebuild(groundHose, pts, 0.026, hoseMat, 'mangueiras');
    }
    const bk = [m.yaw, m.theta, m.L, C[2]].map(v => v.toFixed(3)).join(',');
    if (bk !== boomKey) {
      boomKey = bk;
      const tw = (x, y, z) => V(x, y, z).applyMatrix4(M.turret.matrixWorld), bw = (x, y, z) => V(x, y, z).applyMatrix4(M.boom.matrixWorld), kw = (x, y, z) => V(x, y, z).applyMatrix4(M.basket.matrixWorld);
      const sag = 0.25 + 0.35 * clamp01((MEWP.Lmax - m.L) / (MEWP.Lmax - MEWP.Lmin));
      boomHose = rebuild(boomHose, [engW.clone(), V(...COUPLE_CHASSIS).add(V(0.15, 0.25, -0.35)).applyMatrix4(M.root.matrixWorld), tw(-0.1, 0.62, 0.3), bw(0.25, 0.22, 0.2), bw(1.2, 0.22, 0.2), bw(2.05, 0.22, 0.2),
        bw((2.05 + m.L) / 2, -sag, 0.22), bw(m.L - 0.1, 0.18, 0.18), kw(-0.5, 0.45, -0.3), kw(...COUPLE_BASKET)], 0.03, hoseMat, 'mangueiras-lanca');
    }
    const tk = Object.values(tools).map(o => o.group.position.toArray().map(v => v.toFixed(3)).join(',')).join('|') + '|' + M.basket.position.toArray().map(v => v.toFixed(3)).join(',');
    if (tk !== toolKey) {
      toolKey = tk;
      const cb = V(...COUPLE_BASKET).applyMatrix4(M.basket.matrixWorld);
      Object.entries(tools).forEach(([name, o], i) => {
        const rear = o.rear.clone().applyMatrix4(o.group.matrixWorld), midp = cb.clone().lerp(rear, 0.5); midp.y = Math.min(cb.y, rear.y) - 0.18 - 0.1 * cb.distanceTo(rear);
        toolHoses[i] = rebuild(toolHoses[i], [cb.clone().add(V(0, 0.02 * i, 0)), midp, rear], name === 'jato' ? 0.02 : 0.008, name === 'jato' ? hoseMat : hoseMat2, 'mangueira-' + name);
      });
    }
    // ---- efeitos: jato e poeira (jateamento), leque e overspray (primer, tinta) só com o gatilho aberto
    const tool = toolAt(t), on = n.on && ph && ph.k > 0.99;
    const placeFx = (fxo, o, extra = 0) => { fxo.group.position.copy(o.tip).applyMatrix4(o.group.matrixWorld); fxo.group.quaternion.copy(o.group.getWorldQuaternion(Q)); if (extra) fxo.group.position.addScaledVector(sprayDir(Wd), extra); };
    const jetU = on && tool === 'jato' ? 1 : 0;
    placeFx(jet, tools.jato); jet.update(jetU, t);
    for (const k of ['primer', 'tinta']) {
      const u = on && tool === k ? 1 : 0;
      placeFx(mists[k], tools[k]); mists[k].update(u, t);
      placeFx(over[k], tools[k], STAND.gun - 0.05); over[k].group.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(YAX, Math.PI)); over[k].update(u * 0.8, t);
    }
    dust.update(1, t);
    // ---- erro entre o jato da ferramenta na mão e o bico do campo de cobertura (no plano do costado)
    let nozzleHit = null, nozzleErr = null;
    if (ph && ph.k > 0.99) {
      const o = tools[ph.name], tipW = o.tip.clone().applyMatrix4(o.group.matrixWorld), d = V(0, 0, 1).applyQuaternion(o.group.getWorldQuaternion(Q));
      ship.updateWorldMatrix(true, false); M4.copy(ship.matrixWorld).invert();
      const tl = tipW.clone().applyMatrix4(M4), dl = d.clone().transformDirection(M4), zf = -hull.zs(n.x, n.y), k = (zf - tl.z) / (Math.abs(dl.z) > 1e-6 ? dl.z : 1e-6);
      const hl2 = tl.clone().addScaledVector(dl, k); nozzleHit = [r3(hl2.x), r3(hl2.y)]; nozzleErr = r3(Math.hypot(hl2.x - n.x, hl2.y - n.y));
    }
    const dustAlive = (() => { for (let te = t; te > t - 1.2; te -= 0.05) { const q = nozzleAt(te); if (q.on && q.layer === 0) return 1 - (t - te) / 1.2; } return 0; })();
    last = { drive: r3(m.drive), leave: r3(m.leave), outriggers: r3(m.outriggers), raise: r3(m.raise), floorY: r3(m.basket[1]), basket: m.basket.map(r3),
      aboard: m.aboard, clipped: latched, lanyard: r3(hook.getWorldPosition(V()).distanceTo(anchorW)), lifeline: latched && m.aboard,
      tool: ph && ph.k > 0.5 ? ph.name : null, mist: on && (tool === 'primer' || tool === 'tinta') ? 1 : 0, mistColor: on && (tool === 'primer' || tool === 'tinta') ? tool : null,
      jet: jetU, dust: r3(dustAlive), nozzleHit, nozzleErr, hoses: m.hoses, beacon: m.beacon, gate: r3(gateA), remote: r3(rk) };
  }
  update({ t: 0 });
  const obstacles = { chassi: M.chassis, lanca0: M.base, lanca1: M.fly, cesto: M.basket, unidade: cart.group };
  return { group, update, status: () => last, painter: P.group, rig, basket: M.basket, mewp: M.root, obstacles, tools };
}
