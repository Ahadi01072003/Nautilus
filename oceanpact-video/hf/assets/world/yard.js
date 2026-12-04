// yard.js — Estaleiro São Tomé (estilizado): cais, pátio, oficinas, prédio administrativo, contêineres,
// torres de iluminação e o guindaste treliçado. As medidas dos prédios vêm de BUILDINGS (director.js), as
// mesmas caixas que o teste de câmera usa: a câmera nunca atravessa o que este arquivo constrói.
// Mundo: x = leste (mar), y = cima, z = sul. Borda do cais em x = 0, topo do cais e do pátio em y = 2,5.
// Sem logos de terceiros: as oficinas só levam o nome da função; o nome do estaleiro fica atrás de SHOW_YARD_NAME.
import * as THREE from 'three';
import * as K from './kit.js';
import { mainWarehouse } from './galpoes.js';
import { crawlerCrane } from './equipment.js';
import { seatedOperator } from './people.js';
import { BUILDINGS, CRANE, QUAY, FENDER, BERTH, fenderDeflection, forkliftAt } from './director.js';

// pendência 2 do spec: o nome do estaleiro aparece na fachada da oficina 1 (o cliente confirma; desligar aqui)
export const SHOW_YARD_NAME = true;
export const YARD_NAME = 'ESTALEIRO SÃO TOMÉ';

const Y0 = QUAY.topY;
const APRON = { x0: -40, x1: 0, z0: -220, z1: 220 };      // faixa de concreto do cais
const PATIO = { x0: -260, x1: -40, z0: -220, z1: 220 };   // pátio asfaltado
const WALL = { z0: -150, z1: 150, bottom: -14 };           // muro de cais (face vertical); fora disso, enrocamento
const byId = (id) => BUILDINGS.find(b => b.id === id);
const size = (b) => b.box[1].map((v, k) => v - b.box[0][k]);
const center = (b) => b.box[1].map((v, k) => (v + b.box[0][k]) / 2);

function mats() {
  return {
    apron: K.mat(0x9a968d, { tri: 'concrete', rough: 0.85, aS: 0.65, nS: 0.8 }),
    wall: K.mat(0x8a877f, { tri: 'concrete', rough: 0.9, aS: 0.8, nS: 1.2 }),
    tidal: K.mat(0x454d47, { tri: 'concrete', rough: 0.95, aS: 0.9, nS: 1.2 }),
    asphalt: K.mat(0x3e4246, { tri: 'asphalt', rough: 0.9, aS: 0.85 }),
    pad: K.mat(0xa29e95, { tri: 'concrete', rough: 0.85, aS: 0.7 }),
    yellow: K.mat(0xd6a01c, { rough: 0.75, aS: 0.4 }),
    white: K.mat(0xe2e2dc, { rough: 0.8 }),
    bollard: K.mat(0x2b2e32, { tri: 'painted', rough: 0.6, metal: 0.4, aS: 0.5, nS: 0.6 }),
    rubber: K.mat(0x141517, { rough: 0.92 }),
    fenderPanel: K.mat(0xd8a41c, { tri: 'painted', rough: 0.55, metal: 0.3, aS: 0.45, nS: 0.6 }),
    steel: K.mat(0x8f99a3, { tri: 'painted', rough: 0.45, metal: 0.7, aS: 0.3 }),
    galv: K.mat(0x9ea5aa, { tri: 'sheet', rough: 0.4, metal: 0.75, aS: 0.3, nS: 0.4 }),
    block: K.mat(0xa7a297, { tri: 'concrete', rough: 0.9, aS: 0.6 }),
    clad: K.mat(0xc6ccd0, { tri: 'sheet', rough: 0.55, metal: 0.35, aS: 0.45, nS: 1.2 }),
    roof: K.mat(0x8b959c, { tri: 'sheet', rough: 0.5, metal: 0.45, aS: 0.5, nS: 1.2 }),
    trim: K.mat(0x01435d, { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.2, nS: 0.3 }),
    shutter: K.mat(0x7f8a92, { tri: 'shutter', rough: 0.6, metal: 0.45, aS: 0.5, nS: 1.0 }),
    skylight: K.mat(0xc9d6da, { rough: 0.3, metal: 0.1, emissive: 0xffe6b8, ei: 0, night: 0.5 }),
    glass: K.mat(0x1b2b37, { rough: 0.08, metal: 0.85, emissive: 0xffd9a0, ei: 0, night: 0.9 }),
    render: K.mat(0xd8d4cb, { tri: 'concrete', rough: 0.8, aS: 0.3, nS: 0.4 }),
    dark: K.mat(0x2a2f35, { tri: 'painted', rough: 0.7, metal: 0.35, aS: 0.4 }),
    lamp: K.mat(0xf4efe2, { rough: 0.3, emissive: 0xfff1d6, ei: 0, night: 7 }),
    rust: K.mat(0x6b4a36, { tri: 'painted', rough: 0.8, metal: 0.5, aS: 0.7, nS: 0.8 }),
    plate: K.mat(0x5d636a, { tri: 'hull', rough: 0.55, metal: 0.7, aS: 0.5 }),
  };
}

// caixa posicionada pelo canto mínimo e máximo (metros do mundo)
function slab(m, x0, y0, z0, x1, y1, z1) {
  const b = K.box(x1 - x0, y1 - y0, z1 - z0, m); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return b;
}
// várias cópias da mesma malha numa só chamada de desenho
function instanced(geom, m, list, cast = true) {
  const im = new THREE.InstancedMesh(geom, m, list.length), o = new THREE.Object3D();
  list.forEach((p, i) => { o.position.set(p[0], p[1], p[2]); o.rotation.set(0, p[3] || 0, 0); o.scale.set(p[4] || 1, p[5] || 1, p[6] || 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
  im.castShadow = cast; im.receiveShadow = true; return im;
}
function textDecal(text, w, h, color, weight = 700) {
  const d = K.decal(text, w, h, { color, weight, font: 'Inter, sans-serif', size: 0.7 });
  d.userData.noEdges = true; d.material.toneMapped = true; return d;
}

// ---------- cais: laje, muro, defensas, cabeços, escadas, faixas ----------
function quay(M) {
  const g = new THREE.Group(); g.name = 'cais';
  g.add(slab(M.apron, APRON.x0, Y0 - 1.2, APRON.z0, APRON.x1, Y0, APRON.z1));
  g.add(slab(M.wall, -1.4, WALL.bottom, WALL.z0, 0, Y0 - 0.02, WALL.z1));          // face do muro em x = 0
  g.add(slab(M.tidal, -0.02, -1.6, WALL.z0, 0.03, 0.4, WALL.z1));                // faixa de maré (escura)
  g.add(slab(M.wall, -1.5, Y0 - 0.55, WALL.z0, 0.06, Y0 + 0.006, WALL.z1));         // viga de coroamento
  // faixas de segurança: borda amarela e passarela de pedestres
  g.add(slab(M.yellow, -1.3, Y0 + 0.008, WALL.z0, -1.0, Y0 + 0.02, WALL.z1));
  [-3.6, -4.0].forEach(x => g.add(slab(M.white, x - 0.08, Y0 + 0.004, APRON.z0, x + 0.08, Y0 + 0.014, APRON.z1)));
  // cabeços de amarração a cada 16 m
  const bollardG = K.lathe([[0.001, 0], [0.36, 0], [0.36, 0.1], [0.24, 0.16], [0.21, 0.55], [0.36, 0.63], [0.36, 0.74], [0.001, 0.76]], M.bollard, 20).geometry;
  const bollards = []; for (let z = -144; z <= 144; z += 16) bollards.push([-0.95, Y0, z]);
  g.add(instanced(bollardG, M.bollard, bollards));
  // defensas de célula a cada 12 m: cone de borracha + painel frontal + almofada. Livre, a face (FENDER.face) fica onde o
  // costado toca no contato; o navio a comprime até o berço (updateFenders)
  const coneL = FENDER.face - 0.38;
  const coneG = new THREE.CylinderGeometry(0.72, 0.92, coneL, 24).rotateZ(Math.PI / 2).translate(coneL / 2, 0, 0);
  const panelG = new THREE.BoxGeometry(0.32, 2.3, 2.8).translate(coneL + 0.16, 0, 0);
  const padG = new THREE.BoxGeometry(0.06, 2.1, 2.6).translate(coneL + 0.35, 0, 0);
  const fenders = []; for (let z = -138; z <= 138; z += 12) fenders.push([0, 1.25, z]);
  const cone = instanced(coneG, M.rubber, fenders), panel = instanced(panelG, M.fenderPanel, fenders), pad = instanced(padG, M.rubber, fenders);
  g.add(cone, panel, pad);
  g.userData.fenders = { cone, panel, pad, pos: fenders, coneL };
  // escadas de marinheiro embutidas no muro
  const ladders = [-120, -72, -24, 24, 72, 120];
  const railG = new THREE.CylinderGeometry(0.035, 0.035, 5.2, 8), rungG = new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6).rotateX(Math.PI / 2);
  const rails = [], rungs = [];
  ladders.forEach(z => { [-0.25, 0.25].forEach(dz => rails.push([0.12, -0.2, z + dz])); for (let y = -2.4; y <= 2.2; y += 0.3) rungs.push([0.12, y, z]); });
  g.add(instanced(railG, M.galv, rails), instanced(rungG, M.galv, rungs));
  return g;
}

// ---------- pátio asfaltado com faixas de circulação ----------
function patio(M) {
  const g = new THREE.Group(); g.name = 'patio';
  g.add(slab(M.asphalt, PATIO.x0, Y0 - 1.2, PATIO.z0, PATIO.x1, Y0 - 0.005, PATIO.z1));
  // junta entre o concreto do cais e o asfalto, e faixas amarelas de via
  g.add(slab(M.dark, -40.15, Y0 - 0.004, PATIO.z0, -39.85, Y0 + 0.002, PATIO.z1));
  [-46, -56].forEach(x => g.add(slab(M.yellow, x - 0.07, Y0 - 0.002, -200, x + 0.07, Y0 + 0.006, 200)));
  for (let z = -196; z <= 196; z += 8) g.add(slab(M.white, -51.15, Y0 - 0.002, z, -50.85, Y0 + 0.006, z + 4));   // linha central tracejada
  return g;
}

// ---------- oficina em pórtico (caldeiraria, mecânica): base de blocos, chapa trapezoidal, portões de enrolar ----------
function workshop(M, b, label, doors) {
  const g = new THREE.Group(); g.name = b.id;
  const [W, , L] = size(b), [cx, , cz] = center(b), hw = W / 2 - 0.4, hl = L / 2 - 0.4, E = b.eave, R = b.ridge;
  g.position.set(cx, Y0, cz);
  // paredes longas (leste/oeste) e oitões (norte/sul) com perfil de cumeeira
  [-1, 1].forEach(s => {
    g.add(slab(M.block, s * hw - 0.25, 0, -hl, s * hw + 0.25, 3, hl));
    g.add(slab(M.clad, s * hw - 0.18, 3, -hl, s * hw + 0.18, E, hl));
    g.add(slab(M.trim, s * hw - 0.3, E - 0.7, -hl - 0.1, s * hw + 0.3, E, hl + 0.1));      // faixa azul-petróleo no beiral
    g.add(slab(M.glass, s * hw - 0.22, E - 3.1, -hl + 2, s * hw + 0.22, E - 1.7, hl - 2));  // janelas altas
    const gable = new THREE.Shape([new THREE.Vector2(-hw, 0), new THREE.Vector2(hw, 0), new THREE.Vector2(hw, E), new THREE.Vector2(0, R), new THREE.Vector2(-hw, E)]);
    const gg = new THREE.ExtrudeGeometry(gable, { depth: 0.36, bevelEnabled: false }).translate(0, 0, -0.18);
    const gm = new THREE.Mesh(gg, M.clad); gm.position.z = s * hl; gm.castShadow = gm.receiveShadow = true; g.add(gm);
    g.add(slab(M.block, -hw, 0, s * hl - 0.25, hw, 3, s * hl + 0.25));
  });
  // telhado: duas águas com sobra, lanternim na cumeeira, faixas de telha translúcida e calhas
  const run = Math.hypot(hw + 0.6, R - E), ang = Math.atan2(R - E, hw + 0.6);
  [-1, 1].forEach(s => {
    const r = K.box(run, 0.22, 2 * hl + 1.0, M.roof); r.position.set(s * (hw + 0.6) / 2, (E + R) / 2 + 0.12, 0); r.rotation.z = -s * ang; g.add(r);
    [-0.32, 0.18].forEach(f => { const sk = K.box(run * 0.16, 0.05, 2 * hl - 2, M.skylight); sk.position.set(s * (hw + 0.6) * (0.5 + f), (E + R) / 2 + 0.25 + (R - E) * -f, 0); sk.rotation.z = -s * ang; sk.userData.noEdges = true; g.add(sk); });
    const gut = K.cyl(0.16, 0.16, 2 * hl + 1, M.galv, 10); gut.rotation.x = Math.PI / 2; gut.position.set(s * (hw + 0.7), E - 0.1, 0); g.add(gut);
    for (let z = -hl + 3; z <= hl - 3; z += 12) { const dp = K.cyl(0.08, 0.08, E, M.galv, 8); dp.position.set(s * (hw + 0.42), E / 2, z); g.add(dp); }
  });
  g.add(slab(M.roof, -0.9, R - 0.1, -hl, 0.9, R + 0.9, hl));
  // portões de enrolar no lado leste (voltado para o cais), com caixa do rolo, batentes e piso de concreto em frente
  doors.forEach(([dz, dw, dh]) => {
    g.add(slab(M.shutter, hw + 0.2, 0.02, dz - dw / 2, hw + 0.34, dh, dz + dw / 2));
    g.add(slab(M.dark, hw + 0.2, dh, dz - dw / 2 - 0.3, hw + 0.9, dh + 0.9, dz + dw / 2 + 0.3));
    [-1, 1].forEach(e => g.add(slab(M.yellow, hw + 0.2, 0, dz + e * (dw / 2 + 0.15) - 0.15, hw + 0.42, dh, dz + e * (dw / 2 + 0.15) + 0.15)));
    g.add(slab(M.pad, hw + 0.25, -0.02, dz - dw / 2 - 2, hw + 9, 0.012, dz + dw / 2 + 2));
  });
  const sign = textDecal(label, Math.min(22, label.length * 1.15), 1.5, '#01435d');
  sign.position.set(hw + 0.36, doors[0][2] + 2.1, 0); sign.rotation.y = Math.PI / 2; g.add(sign);
  return g;
}

// ---------- prédio administrativo: dois pavimentos com faixas de vidro, platibanda e casa de máquinas ----------
function office(M, b) {
  const g = new THREE.Group(); g.name = b.id;
  const [W, H, L] = size(b), [cx, , cz] = center(b), hw = W / 2 - 0.3, hl = L / 2 - 0.3;
  g.position.set(cx, Y0, cz);
  g.add(slab(M.render, -hw, 0, -hl, hw, 1.0, hl));
  [[1.0, 4.4], [5.0, 8.4]].forEach(([a, c]) => {
    g.add(slab(M.glass, -hw + 0.25, a, -hl + 0.25, hw - 0.25, c, hl - 0.25));
    for (let z = -hl + 3; z < hl - 1; z += 3) [-1, 1].forEach(s => g.add(slab(M.render, s * hw - 0.3, a, z - 0.12, s * hw + 0.05, c, z + 0.12)));
    g.add(slab(M.render, -hw, c, -hl, hw, c + 0.6, hl));
  });
  g.add(slab(M.render, -hw, 9.0, -hl, hw, H - 0.2, hl));
  g.add(slab(M.dark, -hw + 0.4, H - 0.6, -hl + 0.4, hw - 0.4, H - 0.4, hl - 0.4));
  [[-4, -3], [3, 2]].forEach(([x, z]) => g.add(slab(M.galv, x - 1.4, H - 0.4, z - 1.0, x + 1.4, H + 0.9, z + 1.0)));   // condensadoras
  g.add(slab(M.trim, hw - 0.1, 4.4, -4, hw + 3.2, 4.8, 4));     // marquise da entrada (lado leste)
  return g;
}

// ---------- pilha de contêineres (3 fileiras × 4 × 2 alturas, cores sóbrias e determinísticas) ----------
function containers(M, b) {
  const g = new THREE.Group(); g.name = b.id;
  const r = K.rng(42), cols = [0x8a3a2a, 0x1f4e6e, 0x0c5a63, 0x6b7076, 0x9a8f7c, 0x2f5e3a];
  const [x0, , z0] = b.box[0], CL = 12.19, CW = 2.44, CH = 2.59;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) for (let h = 0; h < 2; h++) {
    if (h === 1 && r() < 0.3) continue;
    const m = K.mat(cols[(r() * cols.length) | 0], { tri: 'container', rough: 0.6, metal: 0.4, aS: 0.55, nS: 1.2 });
    const c = K.box(CW, CH, CL, m); c.position.set(x0 + 0.6 + i * (CW + 0.35) + CW / 2, Y0 + h * CH + CH / 2, z0 + 0.6 + k * (CL + 0.35) + CL / 2); g.add(c);
    c.userData.cargoBox = { id: `patio-${i}-${k}-${h}`, size: [CW, CH, CL], center: true, ...(h ? { stackOn: `patio-${i}-${k}-0` } : {}) };   // caixa de carga (teste de sobreposição)
  }
  return g;
}

// ---------- área de estoque de chapas e tubos (baixa: abaixo de qualquer câmera) ----------
function laydown(M) {
  const g = new THREE.Group(); g.name = 'estoque';
  for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) g.add(slab(M.plate, -57 + i * 3.2, Y0 + 0.15 + k * 0.08, -138, -54.6 + i * 3.2, Y0 + 0.2 + k * 0.08, -132));
  const pipeG = new THREE.CylinderGeometry(0.28, 0.28, 11.8, 14).rotateX(Math.PI / 2), pipes = [];
  for (let row = 0; row < 3; row++) for (let n = 0; n < 6 - row; n++) pipes.push([-56 + n * 0.6 + row * 0.3, Y0 + 0.5 + row * 0.5, -120]);
  g.add(instanced(pipeG, M.rust, pipes));
  [-125.6, -114.4].forEach(z => g.add(slab(M.dark, -56.6, Y0, z - 0.2, -52.4, Y0 + 0.22, z + 0.2)));
  return g;
}

// ---------- torre de iluminação de 30 m com 6 projetores (acendem ao entardecer) ----------
function mast(M, b) {
  const g = new THREE.Group(); g.name = b.id; const [cx, , cz] = center(b), H = 30;
  g.position.set(cx, Y0, cz);
  g.add(slab(M.pad, -1.3, -0.1, -1.3, 1.3, 0.5, 1.3));
  const pole = K.cyl(0.26, 0.5, H, M.galv, 12); pole.position.y = H / 2 + 0.5; g.add(pole);
  g.add(slab(M.galv, -1.2, H + 0.1, -0.12, 1.2, H + 0.35, 0.12), slab(M.galv, -0.12, H + 0.1, -1.2, 0.12, H + 0.35, 1.2));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, head = K.box(0.7, 0.42, 0.18, M.dark); head.position.set(Math.cos(a) * 1.05, H + 0.75, Math.sin(a) * 1.05); head.rotation.y = -a; head.rotation.z = -0.5;
    const lens = K.box(0.6, 0.34, 0.03, M.lamp); lens.position.z = 0.1; lens.userData.noEdges = true; head.add(lens); g.add(head);
  }
  return g;
}

export function yard(tex = {}) {
  const M = mats(), group = new THREE.Group(); group.name = 'estaleiro';
  const Q = quay(M); group.add(Q, patio(M));
  // defensas comprimem conforme o costado na altura de cada uma (fenderDeflection): o cone encurta e o painel recua
  const F = Q.userData.fenders, fm = new THREE.Matrix4(); let fKey = '';
  function updateFenders(s) {
    const c = s.fenders?.compress ?? 0, sz = s.ship?.z ?? BERTH.z, key = `${c.toFixed(5)},${sz.toFixed(3)}`;
    if (key === fKey) return; fKey = key;
    F.pos.forEach((p, i) => {
      const di = fenderDeflection(c, sz - p[2]);   // navio de proa ao norte: x local = z do navio − z da defensa
      F.cone.setMatrixAt(i, fm.makeScale((F.coneL - di) / F.coneL, 1, 1).setPosition(p[0], p[1], p[2]));
      fm.makeTranslation(p[0] - di, p[1], p[2]); F.panel.setMatrixAt(i, fm); F.pad.setMatrixAt(i, fm);
    });
    F.cone.instanceMatrix.needsUpdate = F.panel.instanceMatrix.needsUpdate = F.pad.instanceMatrix.needsUpdate = true;
  }
  // oficina 1: galpão principal do kit, sem fachada de terceiros e com o interior oculto (portões fechados)
  const W1 = byId('oficina1'), [w1x, , w1z] = center(W1);
  const warehouse = mainWarehouse({ nearSide: 1 });
  warehouse.interior.visible = false; warehouse.setDoors(0, 0);
  warehouse.group.position.set(w1x, Y0 - 0.3, w1z);
  group.add(warehouse.group);
  if (SHOW_YARD_NAME) {
    const name = textDecal(YARD_NAME, 24, 2.4, '#01435d', 700);
    name.position.set(W1.box[1][0] + 0.15, Y0 + 15.5, w1z); name.rotation.y = Math.PI / 2; group.add(name);
  }
  group.add(workshop(M, byId('caldeiraria'), 'CALDEIRARIA', [[-15, 9, 9], [15, 9, 9]]));
  group.add(workshop(M, byId('mecanica'), 'OFICINA MECÂNICA', [[-11, 7.5, 7.5], [12, 7.5, 7.5]]));
  group.add(office(M, byId('administracao')), containers(M, byId('conteineres')), laydown(M));
  const masts = BUILDINGS.filter(b => b.kind === 'mast').map(b => mast(M, b)); group.add(...masts);
  // luz das torres ao entardecer: pontuais sem sombra (existem desde o início: nenhum shader recompila)
  const mastLights = masts.map(m => { const l = new THREE.PointLight(0xffe2b8, 0, 90, 1.6); l.position.set(m.position.x + 4, Y0 + 29, m.position.z); group.add(l); return l; });
  // guindaste treliçado sobre esteiras, estacionado de frente para o cais
  const crane = crawlerCrane({ rig: 'none', operator: seatedOperator({ helmet: 'white', actor: 'operador-guindaste' }) });   // operador na cabine (Task 14)   // a lingada do 4.1 é desenhada em handling.js (segue a carga)
  crane.group.position.set(...CRANE.pos); crane.group.userData.prop = 'guindaste'; crane.group.userData.vmax = 1; group.add(crane.group);

  function update(s) {
    updateFenders(s);
    crane.set({ slew: s.crane.slew, boom: s.crane.luff, drop: s.crane.drop ?? 14, sway: s.crane.sway ?? 0 });
    crane.beacon?.userData.blink?.(s.t, 0.37, s.dusk);
    warehouse.setDoors(0, forkliftAt(s.t).door);   // portão leste abre para a empilhadeira do 4.4
    const night = K.smooth((s.dusk - 0.35) / 0.5);
    mastLights.forEach((l, i) => { l.intensity = 900 * K.smooth((night * 1.5 - i * 0.12) / 0.4); });
  }
  update({ t: 0, dusk: 0, crane: { ...CRANE.parked } });
  const anchors = { yardName: [W1.box[1][0], Y0 + 15.5, w1z], warehouseDoor: [W1.box[1][0], Y0, w1z], crane: CRANE.pos };
  return { group, update, crane, warehouse, anchors };
}
