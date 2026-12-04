// crew.js — desenha a equipe da coreografia (choreo.js, spec v2 §9.6, Task 9b): amarradores no cais, tripulantes no convés,
// a coleta que desce o portaló com o saco, o motorista do caminhão-tanque e o marinheiro do barco de resposta.
// Cada pessoa tem um pai fixo para a vida toda (cais, navio, caminhão ou barco), e o portão "nada do nada" mede a velocidade
// dela em relação a esse pai: quem está no navio é filho do navio mesmo quando pisa no cais (a coleta), o motorista é filho do
// caminhão, o marinheiro é filho do barco. Quando o referencial da coreografia difere do pai, a posição no cais é convertida
// pela matriz do pai no quadro (worldToLocal).
// Poses extras além das de figure.js (exportadas com poseOf e toBody para o interior, Task 10): lean (debruçado sobre o motor), haul (puxar cabo), climb (descer escada vertical; u = descida / 0,6 m), throw (lançar retinida; u = s desde o lançamento), crouch (agachar no
// cabeço ou no cunho), bend (debruçar sobre o hidrante ou o cabo), pedal (pisar o pedal da lixeira; u = s desde o 3.3) e seated
// (sentado ao volante). As mãos seguem os alvos da coreografia (no referencial da pessoa) com o peso hw.
// Também desenha o que só a equipe toca: o saco de lixo (prop 'saco-lixo') e o portaló (prop 'portalo').
import * as THREE from 'three';
import * as K from './kit.js';
import { lib } from './materials.js';
import { roundedBox } from './parts.js';
import { person, POSES, blend } from './figure.js';
import { crewAt, CREW_IDS, bagAt, gangwayAt, GANGWAY, DEPOSIT, throwHand } from './choreo.js';
import { stateAt } from './director.js';

const I = POSES.idle();
const CYC = new Set(['idle', 'walk', 'work']);
const sm = (u) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };
const rg = (t, a, b) => (t - a) / (b - a);
const L3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

// ---------------------------------------------------------------- poses extras (referencial da pessoa: x esquerda, z frente)
const X = {
  // sentado ao volante: pélvis no banco, coxas na horizontal, pés no assoalho, mãos no volante
  seated: () => ({ ...I, pelvis: [0, 0.52, -0.06], pitch: -0.08, headPitch: 0.04,
    ankles: { l: [0.13, 0.12, 0.42], r: [-0.13, 0.12, 0.44] }, knees: { l: [0.06, 1, 0.35], r: [-0.06, 1, 0.35] },
    hands: { l: [0.19, 1.0, 0.43], r: [-0.19, 1.0, 0.43] }, elbows: { l: [0.7, -0.6, -0.2], r: [-0.7, -0.6, -0.2] } }),
  // agachado junto ao cabeço / cunho: joelhos à frente, tronco inclinado, mãos baixas à frente
  crouch: () => ({ ...I, pelvis: [0, 0.56, -0.14], pitch: 0.45, headPitch: 0.15,
    ankles: { l: [0.15, 0.12, 0.2], r: [-0.15, 0.12, -0.04] }, knees: { l: [0.12, 0.3, 1], r: [-0.12, 0.3, 1] },
    foot: { l: { dir: [0.1, 0, 1], up: [0, 1, 0] }, r: { dir: [-0.1, 0, 1], up: [0, 1, 0] } },
    hands: { l: [0.15, 0.5, 0.46], r: [-0.15, 0.5, 0.46] }, elbows: { l: [0.7, -0.5, -0.3], r: [-0.7, -0.5, -0.3] } }),
  // debruçado (válvula do hidrante, pontas dos cabos no chão): quadril atrás, tronco a ~45°
  bend: () => ({ ...I, pelvis: [0, 0.85, -0.1], pitch: 0.75, headPitch: -0.2,
    ankles: { l: [0.14, 0.12, 0.06], r: [-0.14, 0.12, -0.04] }, knees: { l: [0.05, 0, 1], r: [-0.05, 0, 1] },
    hands: { l: [0.15, 0.62, 0.52], r: [-0.15, 0.62, 0.52] }, elbows: { l: [0.7, -0.5, -0.2], r: [-0.7, -0.5, -0.2] } }),
  // puxar cabo: base afastada (esquerda à frente), quadril baixo, tronco para trás; as mãos vêm da coreografia
  haul: () => ({ ...I, pelvis: [0, 0.85, -0.05], pitch: -0.14, headPitch: 0.18,
    ankles: { l: [0.13, 0.12, 0.24], r: [-0.13, 0.12, -0.22] }, knees: { l: [0.05, 0, 1], r: [-0.05, 0, 1] },
    hands: { l: [0.1, 1.1, 0.42], r: [-0.1, 1.08, 0.3] }, elbows: { l: [0.6, -0.6, -0.3], r: [-0.6, -0.6, -0.3] } }),
  // lançar a retinida (u = s desde a soltura): arma o tronco para trás, gira e solta à frente e acima, acompanha e volta
  throw: (u) => {
    const wind = sm(rg(u, -0.7, -0.15)), go = sm(rg(u, -0.15, 0.25)), back = sm(rg(u, 0.35, 0.9)), a = go * (1 - back);
    return { ...I, yaw: -0.45 * wind * (1 - go) + 0.35 * a, pitch: -0.1 * wind * (1 - go) + 0.18 * a, headPitch: -0.2 * a,
      pelvis: [0, 0.9 - 0.03 * a, 0], ankles: { l: [0.13, 0.12, 0.2], r: [-0.12, 0.12, -0.16] },
      hands: { r: throwHand(u), l: [0.24 + 0.08 * wind, 1.0 + 0.25 * wind * (1 - go), 0.36] }, elbows: { l: [0.7, -0.4, -0.3], r: [-0.7, 0.1, -0.4] } };
  },
  // debruçado sobre o motor (Task 10): quadril para trás, tronco inclinado, olhando o topo do cabeçote; as mãos vêm da coreografia
  lean: () => ({ ...I, pelvis: [0, 0.86, -0.08], pitch: 0.42, headPitch: 0.12,
    ankles: { l: [0.13, 0.12, 0.02], r: [-0.13, 0.12, -0.08] }, knees: { l: [0.05, 0, 1], r: [-0.05, 0, 1] },
    hands: { l: [0.16, 1.08, 0.42], r: [-0.16, 1.08, 0.42] }, elbows: { l: [0.7, -0.5, -0.2], r: [-0.7, -0.5, -0.2] } }),
  // descer escada vertical (Task 11; cíclico, u = descida / 0,6 m): cada pé fica no degrau (sobe no referencial do corpo à
  // taxa da descida) e desce dois degraus no balanço, alternados; as mãos fazem o mesmo nos montantes, defasadas de 1/4
  climb: (u) => {
    const ph = (o) => { const f = (((u + o) % 1) + 1) % 1; return f < 0.7 ? { k: f / 0.7, sw: 0 } : { k: 1 - sm((f - 0.7) / 0.3), sw: Math.sin(Math.PI * (f - 0.7) / 0.3) }; };
    const fl = ph(0), fr = ph(0.5), hl = ph(0.25), hr = ph(0.75);
    const foot = (s, p) => [s * 0.12, 0.12 + 0.42 * p.k + 0.05 * p.sw, 0.2 - 0.1 * p.sw];
    const hand = (s, p) => [s * 0.18, 1.08 + 0.42 * p.k + 0.04 * p.sw, 0.25 - 0.08 * p.sw];
    return { ...I, pelvis: [0, 0.9, -0.06], pitch: 0.1, headPitch: 0.3, ankles: { l: foot(1, fl), r: foot(-1, fr) },
      knees: { l: [0.1, 0.2, 1], r: [-0.1, 0.2, 1] }, hands: { l: hand(1, hl), r: hand(-1, hr) }, elbows: { l: [0.7, -0.6, -0.3], r: [-0.7, -0.6, -0.3] } };
  },
  // pedal da lixeira (u = s desde o 3.3): o pé direito sobe ao pedal, pisa enquanto a tampa abre, acompanha o pedal subir e volta
  pedal: (u) => {
    const D = DEPOSIT, k = sm(rg(u, 1.4, 1.62)), off = sm(rg(u, 3.72, 3.9)), on = k * (1 - off);
    const p = sm(rg(u, ...D.open)) * (1 - sm(rg(u, ...D.close)));
    const y = 0.12 + on * (0.16 - 0.07 * p) + 0.08 * Math.sin(Math.PI * k) * (1 - off) + 0.08 * Math.sin(Math.PI * off) * k;
    return { ...I, pelvis: [0.02 * on, 0.9 - 0.02 * on, -0.03 * on], pitch: 0.06 * on, headPitch: 0.35,
      ankles: { l: [0.12, 0.12, -0.02], r: [-0.06, y, 0.02 + 0.26 * on] }, knees: { l: [0.05, 0, 1], r: [-0.05, 0.3, 1] },
      foot: { l: I.foot.l, r: { dir: [-0.05, -0.12 * on * p, 1], up: [0, 1, 0] } } };
  },
};
export function poseOf(p) {
  if (!p) return I;
  const n = p.name;
  if (n === 'throw' || n === 'pedal' || n === 'climb') return X[n](p.u);
  if (n === 'haul') return X.haul();
  if (X[n]) return blend(I, X[n](), sm(p.u));
  const f = POSES[n]; if (!f) return I;
  return CYC.has(n) ? f(p.u) : blend(I, f(1), sm(p.u));
}
// ponto no referencial (pos, ry) → referencial da pessoa (inverso de choreo.body)
export const toBody = (q, pos, ry, s) => {
  const dx = q[0] - pos[0], dz = q[2] - pos[2], c = Math.cos(ry), n = Math.sin(ry);
  return [(dx * c - dz * n) / s, (q[1] - pos[1]) / s, (dx * n + dz * c) / s];
};

// ---------------------------------------------------------------- quem é quem
const PPE = { a1: 'lookout', a2: 'lookout', a3: 'lookout', a4: 'lookout', a5: 'lookout', a6: 'lookout', 'marinheiro-resposta': 'lookout' };
const SHIP_CREW = new Set(['proa-1', 'proa-2', 'meio-1', 'popa-1', 'popa-2', 'coleta']);
const parentFrameOf = (id) => SHIP_CREW.has(id) ? 'ship' : id === 'motorista' ? 'truck' : id === 'marinheiro-resposta' ? 'boat' : 'quay';

// ---------------------------------------------------------------- portaló: dobradiça na borda falsa, guardado em pé
function gangway(M) {
  const g = new THREE.Group(); g.name = 'portalo'; g.userData.prop = 'portalo'; g.userData.vmax = 0.5;
  const arm = new THREE.Group(); arm.name = 'portalo-lanco'; g.add(arm);   // +z ao longo do lanço, a partir da dobradiça
  const L = GANGWAY.len, W = 0.62;
  const put = (o, x, y, z) => { o.position.set(x, y, z); o.userData.noEdges = true; arm.add(o); return o; };
  [-1, 1].forEach(s => {
    put(roundedBox(0.05, 0.22, L, 0.02, M.alu), s * W / 2, 0.02, L / 2);                     // longarinas
    for (let z = 0.35; z < L - 0.1; z += 0.9) put(roundedBox(0.03, 0.95, 0.03, 0.012, M.alu), s * W / 2, 0.55, z);   // balaústres
    put(roundedBox(0.035, 0.035, L - 0.3, 0.015, M.alu), s * W / 2, 1.02, L / 2 + 0.05);    // corrimão
    put(roundedBox(0.02, 0.02, L - 0.3, 0.008, M.rope), s * W / 2, 0.6, L / 2 + 0.05);      // guarda-corpo de cabo
  });
  const treads = [];
  for (let z = 0.3; z < L - 0.15; z += 0.32) { const tr = new THREE.Group(); tr.position.set(0, 0.02, z); arm.add(tr);
    const p = roundedBox(W - 0.04, 0.03, 0.2, 0.01, M.tread); p.userData.noEdges = true; tr.add(p); treads.push(tr); }
  put(roundedBox(W + 0.1, 0.05, 0.6, 0.02, M.alu), 0, 0.0, 0.0);                            // patamar da cabeça
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, W + 0.06, 18).rotateZ(Math.PI / 2), M.dark); put(roller, 0, -0.06, L - 0.05);
  const hz = Math.hypot(GANGWAY.land[0] - GANGWAY.hinge[0], GANGWAY.land[2] - GANGWAY.hinge[2]);
  const eDown = Math.atan2(GANGWAY.land[1] - GANGWAY.hinge[1], hz), eUp = Math.PI / 2 - 0.02;
  g.position.set(...GANGWAY.hinge); g.rotation.order = 'YXZ'; g.rotation.y = Math.atan2(GANGWAY.land[0] - GANGWAY.hinge[0], GANGWAY.land[2] - GANGWAY.hinge[2]);
  const set = (k) => { const e = eUp + (eDown - eUp) * k; arm.rotation.x = -e; treads.forEach(tr => { tr.rotation.x = e; }); };   // degraus autonivelantes
  set(0);
  return { group: g, set };
}
// saco de lixo preto (o nó é a origem; o saco pende abaixo dele)
function sack() {
  const prof = [[0, 0], [0.1, 0.015], [0.15, 0.07], [0.165, 0.18], [0.155, 0.3], [0.12, 0.38], [0.05, 0.44], [0.025, 0.46], [0.04, 0.5], [0.02, 0.53], [0, 0.53]].map(([r, y]) => new THREE.Vector2(r, y));
  const m = new THREE.MeshPhysicalMaterial({ color: 0x2b3036, roughness: 0.3, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.25 });
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(prof, 20).translate(0, -0.53, 0).scale(1.12, 1, 0.82), K.realize(m));
  mesh.castShadow = mesh.receiveShadow = true; mesh.userData.noEdges = true; mesh.name = 'saco-lixo';
  const g = new THREE.Group(); g.name = 'saco-lixo'; g.userData.prop = 'saco-lixo'; g.userData.vmax = 6; g.add(mesh);
  return g;
}

export function crew(tex = {}, { ship, truck, boat } = {}) {
  const L = lib(tex), group = new THREE.Group(); group.name = 'equipe';
  const M = { alu: L.alu ? L.alu() : K.mat(0xb8bec4, { rough: 0.3, metal: 0.85 }), rope: K.mat(0xe7e2d2, { rough: 0.9 }),
    tread: K.mat(0x8a9097, { tri: 'sheet', rough: 0.55, metal: 0.7 }), dark: K.mat(0x2a2f35, { rough: 0.7 }) };
  // sem os pais (model_shot), cada um vira um grupo vazio no lugar de repouso
  const holder = (g, name) => { if (g) return g; const h = new THREE.Group(); h.name = name; group.add(h); return h; };
  const parents = { quay: group, ship: holder(ship, 'equipe:navio'), truck: holder(truck, 'equipe:caminhao'), boat: holder(boat, 'equipe:barco') };
  const P = {};
  CREW_IDS.forEach((id, i) => {
    const p = person({ ppe: PPE[id] || 'crew', seed: 40 + i * 3, actor: id }); p.group.name = 'pessoa-' + id;
    const pf = parentFrameOf(id); parents[pf].add(p.group);
    P[id] = { p, pf, parent: parents[pf] };
  });
  const gw = gangway(M); parents.ship.add(gw.group);
  const bag = sack(); parents.ship.add(bag);

  const V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion(), Qp = new THREE.Quaternion(), E = new THREE.Euler(), YAX = new THREE.Vector3(0, 1, 0);
  const yawOf = (o) => { o.getWorldQuaternion(Qp); return E.setFromQuaternion(Qp, 'YXZ').y; };
  let last = {};
  function place(id, c) {
    const { p, pf, parent } = P[id], g = p.group, sc = g.scale.x;
    let ry = c.ry;
    if (c.frame === pf) {
      if (c.faceWorld) {   // olha para um ponto no cais (o barco se move): rumo no mundo convertido para o pai
        parent.updateWorldMatrix(true, false); W.set(...c.pos); parent.localToWorld(W);
        ry = Math.atan2(c.faceWorld[0] - W.x, c.faceWorld[2] - W.z) - yawOf(parent);
      }
      g.position.set(...c.pos); g.quaternion.setFromAxisAngle(YAX, ry);
    } else {   // posição no cais com pai móvel (coleta no cais, motorista fora da cabine)
      parent.updateWorldMatrix(true, false); V.set(...c.pos); parent.worldToLocal(V); g.position.copy(V);
      parent.getWorldQuaternion(Qp); Q.setFromAxisAngle(YAX, c.ry); g.quaternion.copy(Qp.invert().multiply(Q));
    }
    // corpo: mistura da pose anterior com a atual
    const P1 = poseOf(c.pose), Pz = c.prev ? blend(poseOf(c.prev), P1, sm(c.w)) : P1;
    p.rig.setPose(Pz);
    const hand = (s) => { const b = Pz.hands[s]; if (!c.hands?.[s] || !(c.hw?.[s] > 0)) return b; return L3(b, toBody(c.hands[s], c.pos, ry, sc), c.hw[s]); };
    p.rig.setHands({ l: hand('l'), r: hand('r') });
    return ry;
  }
  function update(s) {
    const t = s.t, C = crewAt(t);
    for (const id of CREW_IDS) place(id, C[id]);
    gw.set(gangwayAt(t));
    // saco: no convés → na mão direita da coleta → cai dentro da lixeira do plástico
    const b = bagAt(t), ps = parents.ship;
    if (b.frame === 'ship') bag.position.set(...b.p);
    else {
      if (b.frame === 'hand') { const g = P.coleta.p.group; g.updateWorldMatrix(true, false); W.copy(P.coleta.p.rig.arms.r.wrist); g.localToWorld(W); W.y -= 0.09; }
      else W.set(...b.p);
      ps.updateWorldMatrix(true, false); ps.worldToLocal(W); bag.position.copy(W);
    }
    bag.visible = true;
    last = { t, bag: b.frame, gangway: gangwayAt(t) };
  }
  update(stateAt(0));
  const status = () => ({ ...last, people: CREW_IDS.length });
  return { group, update, status, persons: Object.fromEntries(CREW_IDS.map(id => [id, P[id].p])) };
}
