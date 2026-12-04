// interior.js — sistemas internos do Parcel dos Reis em corte, revelados pelo raio-X (spec §6, 0:36–1:08):
//   1.2 praça de máquinas: grupo gerador auxiliar (machinery.js) revisado por dois mecânicos — a chave de impacto solta cada tampa,
//       as peças pousam na manta e voltam na ordem inversa, o motor parte em marcha lenta; bomba e compressor ficam ao lado;
//   1.3 quadro elétrico (machinery.js): o eletricista abre cada porta pelo puxador, varre os armários com a câmera térmica na
//       mão e prende o cadeado com a etiqueta LOTO no disjuntor quente; os circuitos acendem em caminho de luz;
//   1.4 unidade hidráulica (systems.js): o técnico chega com torquímetro e caneta, aperta os 8 parafusos do flange cego na ordem
//       cruzada e marca cada porca com tinta; só então a pressão sobe, o fluido corre em luz e o cilindro estende;
//   6.1 rede de incêndio: as bombas pressurizam a rede; o brigadista puxa a mangueira do carretel, acopla o esguicho, abre o
//       volante e lança névoa; o técnico ergue a haste de fumaça até o detector, que só então pisca;
//   6.2 tanque em corte: o técnico (EPI de espaço confinado) é preso à linha de vida pelo vigia, desce a escada pela boca de
//       visita enquanto o vigia paga a linha na manivela do guincho; o painel de 4 gases acende item a item;
//   6.3 climatização: o técnico traz o filtro novo no carrinho, abre a porta, troca o filtro e leva o velho;
//   6.4 automação: o operador senta, toca a tecla e o sinal corre pela eletrocalha, acendendo os 8 sensores em ordem.
// Coordenadas locais do navio (x = proa, y = cima, z = boreste; bombordo, −z, é o lado das câmeras do cais).
// Tudo é função pura de t (beats de timeline.js); o grupo só aparece com a frente do raio-X sobre o navio (s.hullCut).
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SPOTS, BERTH, stateAt, shipToWorld } from './director.js';
import { SERVICES, rel } from './timeline.js';
import { person, blend } from './figure.js';
import { poseOf, toBody } from './crew.js';
import { auxGenerator, switchboard, impactWrench, toolbox, irCamera, padlock } from './machinery.js';
import { GENSET, BOARD, WRENCH, BOX_T, BOX_HANDLE, INNER_IDS, engineAt, innerAt, toolboxAt, boardAt, boltSpin, wrenchSpin,
  HYD, FIRE, TANK, AHU, HMI, SENSORS, hydAt, fireAt, tankAt, ahuAt, hmiAt } from './choreo.js';
import { hydraulicUnit, fireMain, confinedTank, hvacUnit, automationConsole, torqueWrench, paintMarker, smokePole } from './systems.js';

export const FLOOR_Y = 0.4;                                   // piso de corte (acima da linha d'água com folga para o arfagem)
const NEON = K.BRAND.neon, RED = 0xff2a1f, ACCENT = 0xff6a1a, ICE = 0xe8f6ff;
const toLocal = ([x, y, z]) => [-(z - BERTH.z), y, x - BERTH.x];
const B = (code) => SERVICES.find(b => b.code === code);
const r3 = (v) => Math.round(v * 1000) / 1000;

// ---------- auxiliares de geometria ----------
const P = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const cx = (r, len, m, seg = 20) => { const c = K.cyl(r, r, len, m, seg); c.rotation.z = Math.PI / 2; return c; };   // cilindro ao longo de x
const cz = (r, len, m, seg = 20) => { const c = K.cyl(r, r, len, m, seg); c.rotation.x = Math.PI / 2; return c; };   // cilindro ao longo de z
const grp = (...ch) => { const g = new THREE.Group(); ch.forEach(c => c && g.add(c)); return g; };
// cantos arredondados: troca cada vértice interno por dois pontos a r dele (a Catmull-Rom faz a curva)
function fillet(pts, r = 0.25) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = new THREE.Vector3(...pts[i - 1]), p = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]);
    const u1 = p.clone().sub(a), u2 = b.clone().sub(p), l1 = u1.length(), l2 = u2.length(), rr = Math.min(r, l1 * 0.45, l2 * 0.45);
    u1.normalize(); u2.normalize();
    if (u1.dot(u2) > 0.999) { out.push(pts[i]); continue; }
    out.push(p.clone().addScaledVector(u1, -rr).toArray(), p.clone().addScaledVector(u2, rr).toArray());
  }
  out.push(pts[pts.length - 1]); return out;
}
function pipe(pts, r, m, bend = 0.25) {
  const c = new THREE.CatmullRomCurve3(fillet(pts, bend).map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(c, Math.max(24, Math.ceil(c.getLength() * 6)), r, 10, false), m);
  mesh.castShadow = mesh.receiveShadow = true; mesh.userData.noEdges = true; return mesh;
}
const flow = (pts, color, o = {}) => fx.flowLine(fillet(pts, o.bend ?? 0.25), color, o);
function label(text, w, h, bg, fg, font = 0.36, res = 256) {
  const cv = document.createElement('canvas'); cv.width = res; cv.height = Math.max(32, Math.round(res * h / w)); const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = fg; x.font = `700 ${Math.round(cv.height * font)}px Inter, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle'; text.split('\n').forEach((l, i, a) => x.fillText(l, cv.width / 2, cv.height * (i + 0.5) / a.length + 1));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), K.realize(new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 })));
  m.userData.noEdges = true; return m;
}

function mats() {
  const em = (c, k = 0.12) => ({ emissive: c, ei: k });   // auto-iluminação leve: os sistemas leem no ambiente escurecido do raio-X
  return {
    floor: K.mat(0x3a4249, { tri: 'sheet', triScale: 3, rough: 0.55, metal: 0.6, aS: 0.4, nS: 0.6 }),
    frame: K.mat(0x22282d, { rough: 0.7, metal: 0.5 }),
    walk: K.mat(0xd8a417, { rough: 0.6, ...em(0xd8a417, 0.15) }),
    engine: K.mat(0xa9b1b8, { tri: 'painted', rough: 0.5, metal: 0.35, aS: 0.3, nS: 0.3, ...em(0x6d7a86) }),
    engineDark: K.mat(0x2a2f35, { tri: 'painted', rough: 0.65, metal: 0.4, aS: 0.35 }),
    teal: K.mat(0x01435d, { tri: 'painted', rough: 0.45, metal: 0.35, aS: 0.25, nS: 0.25, ...em(0x0a6f8f, 0.2) }),
    exhaust: K.mat(0x7a6f66, { rough: 0.55, metal: 0.75 }),
    steel: K.mat(0x9aa4ae, { rough: 0.35, metal: 0.8 }),
    chrome: K.mat(0xd8dde2, { rough: 0.12, metal: 0.95 }),
    copper: K.mat(0xb87333, { rough: 0.35, metal: 0.85, ...em(0x8a4a1c, 0.25) }),
    yellow: K.mat(0xd8a417, { tri: 'painted', rough: 0.55, metal: 0.3, aS: 0.3 }),
    white: K.mat(0xd9dde0, { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.2, ...em(0x8d969c) }),
    cabinet: K.mat(0x9aa3aa, { tri: 'painted', rough: 0.45, metal: 0.45, aS: 0.25, nS: 0.3, ...em(0x5f6a72) }),
    plate: K.mat(0xc9cdd0, { tri: 'sheet', rough: 0.4, metal: 0.7, aS: 0.2 }),
    breaker: K.mat(0x30363c, { rough: 0.5, metal: 0.2 }),
    hyd: K.mat(0x46607a, { tri: 'painted', rough: 0.5, metal: 0.4, aS: 0.3, ...em(0x2e4c66) }),
    alu: K.mat(0xb8bec4, { rough: 0.3, metal: 0.85 }),
    red: K.mat(0xb3201b, { tri: 'painted', rough: 0.45, metal: 0.35, aS: 0.25, ...em(0x7a0e0a, 0.3) }),
    tankWall: K.mat(0xbfc3c0, { tri: 'painted', rough: 0.6, metal: 0.3, aS: 0.45, nS: 0.5, ...em(0x6d726f, 0.1) }),
    sludge: K.mat(0x3b3125, { rough: 0.25, metal: 0.1 }),
    duct: K.mat(0xc7ccd0, { tri: 'sheet', triScale: 2, rough: 0.35, metal: 0.75, aS: 0.25, nS: 0.4, ...em(0x6d767c, 0.1) }),
    ahu: K.mat(0xcfd3d5, { tri: 'painted', rough: 0.5, metal: 0.35, aS: 0.2, ...em(0x7f878c) }),
    dark: K.mat(0x15191c, { rough: 0.6, metal: 0.3 }),
    rubber: K.mat(0x121314, { rough: 0.9 }),
    ventDuct: K.mat(0xe0b21a, { rough: 0.7, ...em(0xe0b21a, 0.15) }),
    neonM: K.mat(NEON, { rough: 0.3, emissive: NEON, ei: 2.2 }),
    redLed: K.mat(RED, { rough: 0.3, emissive: RED, ei: 2.0 }),
  };
}

// ======================= 1.2 praça de máquinas (bomba e compressor; o grupo gerador está em machinery.js) =======================
function pump(M) {
  const g = new THREE.Group();
  g.add(P(K.box(1.8, 0.12, 0.64, M.engineDark), 0, 0.06, 0));
  const mot = grp(cx(0.24, 0.62, M.teal, 24), P(cx(0.25, 0.14, M.dark, 24), -0.38, 0, 0), P(K.box(0.2, 0.16, 0.18, M.teal), 0, 0.28, 0));
  for (let k = 0; k < 10; k++) { const f = P(K.box(0.56, 0.03, 0.03, M.teal), 0, Math.cos(k * 0.628) * 0.245, Math.sin(k * 0.628) * 0.245); mot.add(f); }
  [-0.18, 0.18].forEach(z => mot.add(P(K.box(0.5, 0.08, 0.08, M.engineDark), 0, -0.24, z)));
  mot.position.set(-0.45, 0.38, 0); g.add(mot);
  g.add(P(K.box(0.3, 0.2, 0.28, M.yellow), 0.02, 0.38, 0), P(cx(0.1, 0.3, M.engineDark, 16), 0.28, 0.38, 0));   // proteção do acoplamento (amarela) e mancal
  const vol = new THREE.Group();
  const scroll = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.1, 12, 28), M.red); scroll.rotation.y = Math.PI / 2; scroll.castShadow = true; vol.add(scroll);
  vol.add(P(cx(0.22, 0.2, M.red, 24), 0, 0, 0), P(K.cyl(0.075, 0.075, 0.42, M.red, 14), 0, 0.3, 0.06), P(K.cyl(0.12, 0.12, 0.03, M.steel, 16), 0, 0.52, 0.06));
  vol.add(P(cx(0.09, 0.32, M.red, 16), 0.24, 0, 0), P(cx(0.14, 0.03, M.steel, 18), 0.4, 0, 0));
  vol.position.set(0.58, 0.38, 0); g.add(vol);
  const imp = grp(cx(0.17, 0.03, M.copper, 24)); for (let k = 0; k < 6; k++) { const v = P(K.box(0.05, 0.15, 0.02, M.copper), 0.02, 0, 0); v.rotation.x = k * Math.PI / 3; v.position.set(0.02, Math.cos(k * Math.PI / 3) * 0.08, Math.sin(k * Math.PI / 3) * 0.08); imp.add(v); }
  imp.position.set(0.56, 0.38, 0); g.add(imp);
  return g;
}
function compressor(M) {
  const g = new THREE.Group();
  g.add(P(K.box(1.35, 0.1, 0.92, M.engineDark), 0, 0.05, 0));
  g.add(P(K.box(1.32, 1.15, 0.03, M.cabinet), 0, 0.68, 0.44), P(K.box(0.03, 1.15, 0.9, M.cabinet), -0.65, 0.68, 0), P(K.box(0.03, 1.15, 0.9, M.cabinet), 0.65, 0.68, 0));
  g.add(P(K.box(1.36, 0.05, 0.94, M.cabinet), 0, 1.28, 0));
  const front = grp(K.box(1.3, 1.12, 0.03, M.cabinet)); for (let k = 0; k < 6; k++) front.add(P(K.box(0.5, 0.03, 0.02, M.dark), 0.3, 0.3 - k * 0.07, -0.02));
  front.add(P(label('COMPRESSOR\nDE AR', 0.42, 0.16, '#01435d', '#ffffff'), -0.32, 0.36, -0.02)); front.children.at(-1).rotation.y = Math.PI;
  front.position.set(0, 0.68, -0.45); g.add(front);
  // elemento de parafuso (dois rotores que giram), motor e separador de óleo
  [-0.12, 0.12].forEach((z, i) => { const sc = grp(cx(0.11, 0.58, M.alu, 16)); for (let k = 0; k < 5; k++) { const ln = P(K.box(0.6, 0.02, 0.025, M.steel), 0, 0, 0); ln.rotation.x = k * 1.256 + i; ln.position.set(0, Math.cos(k * 1.256 + i) * 0.11, Math.sin(k * 1.256 + i) * 0.11); sc.add(ln); } sc.position.set(-0.15, 0.78, z); g.add(sc); });
  g.add(P(cx(0.19, 0.5, M.teal, 20), 0.35, 0.5, 0), P(K.cyl(0.12, 0.12, 0.6, M.white, 16), 0.38, 0.95, 0.22));
  // reservatório de ar vertical (tampos abaulados, pés, manômetro, válvula de segurança)
  const rv = new THREE.Group();
  rv.add(P(K.cyl(0.36, 0.36, 1.25, M.white, 28), 0, 0.95, 0));
  [0.325, 1.575].forEach((y, i) => { const d = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 10, 0, Math.PI * 2, i ? 0 : Math.PI / 2, Math.PI / 2), M.white); d.scale.y = 0.42; d.position.y = y; d.castShadow = true; rv.add(d); });
  [0, 2.09, 4.19].forEach(a => rv.add(P(K.box(0.06, 0.34, 0.06, M.engineDark), Math.cos(a) * 0.26, 0.17, Math.sin(a) * 0.26)));
  rv.add(P(cz(0.06, 0.03, M.white, 16), 0, 1.15, -0.37), P(K.cyl(0.03, 0.03, 0.14, M.alu, 8), 0, 1.78, 0));
  rv.add(P(label('AR\n30 bar', 0.28, 0.2, '#ffffff', '#15191c'), 0, 0.78, -0.365)); rv.children.at(-1).rotation.y = Math.PI;
  rv.position.set(-1.15, 0, 0.1); g.add(rv);
  g.add(pipe([[-0.6, 1.0, 0.25], [-0.85, 1.0, 0.25], [-0.85, 1.2, 0.1], [-0.82, 1.2, 0.1]], 0.03, M.steel, 0.08));
  return g;
}

// feixe da varredura térmica (efeito): leque fino da lente da câmera até a linha que desce no armário, mais a própria linha
function scanBeam() {
  const group = new THREE.Group(); group.name = 'feixe-termico'; group.userData.fx = true;
  const pos = new Float32Array(9), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const fanM = new THREE.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const fan = new THREE.Mesh(geo, fanM); fan.frustumCulled = false; fan.userData.open = true; fan.userData.noEdges = true; group.add(fan);
  const lineM = new THREE.MeshBasicMaterial({ color: 0xffc069, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const line = new THREE.Mesh(new THREE.BoxGeometry(1, 0.012, 0.004), lineM); line.userData.noEdges = true; group.add(line);
  function set(lens, to, half, a) {
    group.visible = a > 0.001; pos[0] = lens.x; pos[1] = lens.y; pos[2] = lens.z;   // a origem do leque acompanha a lente sempre
    if (to) pos.set([to[0] - half, to[1], to[2], to[0] + half, to[1], to[2]], 3);
    geo.attributes.position.needsUpdate = true; geo.computeBoundingSphere();
    if (!to) return;
    fanM.opacity = 0.22 * a; lineM.opacity = 0.95 * a; line.position.set(...to); line.scale.x = 2 * half;
  }
  return { group, set, from: () => new THREE.Vector3(pos[0], pos[1], pos[2]) };   // vértice desenhado na lente (local do root)
}

// 1.4 e 6.1–6.4: unidades em systems.js (Task 11)

// ======================= salas em corte (v2, Task 9) =======================
// Caixa de ar de cada compartimento em coordenadas locais: x (popa → proa), y (piso → teto livre), z (borda do corte → antepara
// do fundo, z = 4,4). No porão o piso vai de costado a costado (os sistemas ficam na linha de centro); nos conveses de cima o
// piso é cortado na linha de centro (z ≥ 0) para a câmera do cais enxergar o porão pela meia-casca em linhas. A casa de
// ventilação tem piso técnico de borda a borda sobre o convés. Anteparas transversais e do fundo também são cortadas na linha de
// centro; toda face de corte acende em ciano. As bordas próximas (z) foram medidas no colisor do casco (folga de 0,3 m nas salas).
export const ROOMS = {
  engine:     { x: [-41, -19.3], y: [FLOOR_Y, 3.1], z: [-8.6, 4.4], ceil: 3.4, floor: 'checker', label: 'PRAÇA DE MÁQUINAS' },
  switchgear: { x: [-19.3, -4], y: [FLOOR_Y, 3.1], z: [-8.6, 4.4], ceil: 3.28, floor: 'vinyl', label: 'QUADRO ELÉTRICO' },
  tanks:      { x: [-4, 16], y: [FLOOR_Y, 3.1], z: [-7.7, 4.4], ceil: 3.28, floor: 'tankTop', label: 'TANQUES' },
  hvac:       { x: [17.5, 28.6], y: [12.82, 15.1], z: [-7.7, 4.4], ceil: 15.32, floor: 'tech', label: 'CASA DE VENTILAÇÃO' },
  deckshop:   { x: [-11.6, -0.4], y: [3.41, 8.2], z: [0, 4.4], ceil: 8.55, floor: 'deckGreen', label: 'OFICINA DE CONVÉS' },
};
// compartimentos de enchimento (sem rótulo): o corte mostra o navio inteiro como um conjunto contínuo, sem casco oco
const FILL = [
  { x: [-47.5, -41], y: [FLOOR_Y, 3.1], z: [-8, 4.4], ceil: 3.4, floor: 'tankTop' },      // máquina do leme
  { x: [16, 24], y: [FLOOR_Y, 3.1], z: [-8, 4.4], ceil: 3.28, floor: 'tankTop' },         // paióis de vante, afinando com o casco
  { x: [24, 32], y: [FLOOR_Y, 3.1], z: [-6, 4.4], ceil: 3.28, floor: 'tankTop' },
  { x: [32, 38], y: [FLOOR_Y, 3.1], z: [-4, 3.0], ceil: 3.28, floor: 'tankTop' },         // até a antepara de colisão
  { x: [-0.4, 16], y: [3.41, 8.2], z: [0, 4.4], ceil: 8.46, floor: 'deck' },               // cobertas do castelo
  { x: [16, 38], y: [3.41, 8.2], z: [0, 4.4], ceil: 8.46, floor: 'deck' },
  { x: [2.1, 17.5], y: [8.6, 12.2], z: [0, 4.4], ceil: 12.4, floor: 'deck' },
  { x: [17.5, 38], y: [8.6, 12.2], z: [0, 4.4], ceil: 12.4, floor: 'deck' },
  { x: [3.3, 17.5], y: [12.72, 15.1], z: [0, 4.4], ceil: 15.32, floor: null },              // superestrutura: o convés real é o piso
  { x: [28.6, 36.0], y: [12.72, 15.1], z: [0, 4.4], ceil: 15.32, floor: null },
  { x: [11.05, 36.0], y: [15.4, 18.1], z: [0, 4.4], ceil: 18.24, floor: null },
];
function roomMats() {
  return {
    checker: K.mat(0x3a4249, { tri: 'sheet', triScale: 3, rough: 0.55, metal: 0.6, aS: 0.4, nS: 0.6 }),
    vinyl: K.mat(0x7b8389, { tri: 'painted', rough: 0.75, metal: 0.05, aS: 0.2, nS: 0.15 }),
    tankTop: K.mat(0x5d6b5f, { tri: 'painted', rough: 0.7, metal: 0.2, aS: 0.45, nS: 0.4 }),
    tech: K.mat(0x8f979c, { tri: 'sheet', triScale: 2, rough: 0.72, metal: 0.3, aS: 0.3, nS: 0.4 }),   // fosco: chapa lisa ao sol estourava
    deckGreen: K.mat(0x3f6b4a, { tri: 'painted', rough: 0.6, metal: 0.2, aS: 0.35, nS: 0.3 }),
    deck: K.mat(0x6e767b, { tri: 'painted', rough: 0.7, metal: 0.25, aS: 0.4, nS: 0.35 }),
    wall: K.mat(0xc8cdcf, { tri: 'painted', rough: 0.6, metal: 0.2, aS: 0.3, nS: 0.25 }),
    wallFill: K.mat(0x969ea3, { tri: 'painted', rough: 0.65, metal: 0.2, aS: 0.4, nS: 0.3 }),
    stiff: K.mat(0xaeb5b9, { tri: 'painted', rough: 0.6, metal: 0.25, aS: 0.35 }),
    led: K.mat(0xfff4e0, { rough: 0.3, emissive: 0xfff1d6, ei: 1.6 }),
    line: K.mat(0xd8a417, { rough: 0.6, emissive: 0xd8a417, ei: 0.15 }),
  };
}
// caixas fundidas num só desenho (reforços, faixas): [w, h, d, x, y, z]
function merged(list, m) {
  const geos = list.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const mesh = new THREE.Mesh(mergeGeometries(geos), m); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.noEdges = true;
  return mesh;
}
// uma sala/compartimento: piso, antepara do fundo com reforços, anteparas transversais (sem repetir as de vizinhos) e arestas do corte
function compartment(R, c, M, seen, tag) {
  const g = new THREE.Group(); g.userData.tag = tag; R.structure ??= [];
  const [x0, x1] = c.x, y0 = c.y[0], top = c.ceil, zb = c.z[1], zf = c.z[0], L = x1 - x0, xc = (x0 + x1) / 2, room = !!c.label;
  const wm = room ? R.wall : R.wallFill, glow = [];
  const E = 0.025;   // espessura da aresta acesa: fica por dentro do limite medido no colisor (o piso começa atrás dela)
  if (c.floor) {   // piso (topo em y0), da borda do corte até atrás da antepara do fundo; a face do corte acende
    const fz0 = zf + E, fz1 = zb + 0.1;
    g.add(P(K.box(L, 0.12, fz1 - fz0, R[c.floor]), xc, y0 - 0.06, (fz0 + fz1) / 2)); R.structure.push(g.children.at(-1));
    glow.push([L, 0.12, E, xc, y0 - 0.06, zf + E / 2]);
  }
  const h = top - y0;
  g.add(P(K.box(L, h, 0.1, wm), xc, y0 + h / 2, zb + 0.05)); R.structure.push(g.children.at(-1));   // antepara do fundo
  const st = []; for (let x = x0 + 0.6; x < x1 - 0.3; x += 0.75) st.push([0.08, h - 0.04, 0.12, x, y0 + h / 2, zb - 0.06]);   // reforços verticais
  st.push([L - 0.1, 0.1, 0.1, xc, y0 + h * 0.62, zb - 0.05]);                                     // longarina
  g.add(merged(st, R.stiff));
  const bz0 = Math.max(0, zf);
  if (c.floor) [x0, x1].forEach(x => {   // anteparas transversais, cortadas na linha de centro (a superestrutura usa as paredes reais)
    const key = `${x}|${y0}`; if (seen.has(key)) return; seen.add(key);
    g.add(P(K.box(0.1, h, zb - bz0 - E, wm), x, y0 + h / 2, (bz0 + E + zb) / 2)); R.structure.push(g.children.at(-1));
    g.add(merged([[0.1, h, E, x, y0 + h / 2, bz0 + E / 2], [0.1, E, zb - bz0, x, top - E / 2, (bz0 + zb) / 2]], M.neonM));   // arestas do corte da antepara
    if (zf < 0) glow.push([0.05, 0.008, -zf - E, x, y0 + 0.004, (zf + E) / 2]);   // traço da antepara no piso da meia próxima
  });
  if (glow.length) g.add(merged(glow, M.neonM));
  if (room) {
    g.add(merged([[L - 0.6, 0.05, 0.06, xc, top - 0.18, zb - 0.16]], R.led));                      // fita de LED no alto da antepara
    const lw = Math.min(5.2, L * 0.45), sign = label(c.label, lw, lw * 0.11, '#01435d', '#ffffff', 0.62, 1024);
    sign.userData.open = true; sign.rotation.y = Math.PI; sign.position.set(xc, Math.min(top - 0.6, y0 + 2.35), zb - 0.125); g.add(sign);
  }
  R.root.add(g); return g;
}
// oficina de convés (coberta do castelo): bancada com morsa, painel de ferramentas, furadeira de coluna, máquina de solda,
// cilindros de gás presos à antepara e estante — tudo encostado no fundo, no piso cortado
function deckshop(M, R, c) {
  const g = new THREE.Group(), y0 = c.y[0], zb = c.z[1];
  const bench = new THREE.Group(); bench.position.set(-8.2, y0, zb - 0.5);
  bench.add(P(K.box(2.6, 0.06, 0.8, M.engineDark), 0, 0.9, 0), P(K.box(2.5, 0.04, 0.7, M.engineDark), 0, 0.25, 0));
  [-1.2, 1.2].forEach(x => [-0.32, 0.32].forEach(z => bench.add(P(K.box(0.06, 0.9, 0.06, M.engineDark), x, 0.45, z))));
  bench.add(P(K.box(0.24, 0.16, 0.2, M.hyd), 0.9, 1.01, -0.3), P(K.box(0.24, 0.12, 0.05, M.steel), 0.9, 1.03, -0.43), P(K.box(0.04, 0.04, 0.3, M.chrome), 0.9, 1.0, -0.6));   // morsa
  bench.add(P(K.box(0.42, 0.22, 0.26, M.red), -0.7, 1.04, 0.1), P(K.box(0.3, 0.12, 0.1, M.yellow), -0.1, 0.99, -0.1));                   // caixa de ferramentas e esmerilhadeira
  g.add(bench);
  const board = new THREE.Group(); board.position.set(-8.2, y0 + 1.75, zb - 0.03);
  board.add(P(K.box(2.4, 1.0, 0.03, M.white), 0, 0, 0));
  for (let k = 0; k < 7; k++) board.add(P(K.box(0.05, 0.32 + (k % 3) * 0.06, 0.02, k % 2 ? M.steel : M.red), -1.0 + k * 0.33, 0.12, -0.025));   // chaves e martelos
  [-0.6, 0, 0.6].forEach(x => board.add(P(K.box(0.36, 0.05, 0.04, M.engineDark), x, -0.36, -0.03)));
  g.add(board);
  const drill = new THREE.Group(); drill.position.set(-5.0, y0, zb - 0.45);
  drill.add(P(K.box(0.5, 0.06, 0.4, M.engineDark), 0, 0.03, 0), P(K.cyl(0.05, 0.05, 1.5, M.steel, 12), 0, 0.78, 0.1), P(K.box(0.3, 0.06, 0.3, M.engineDark), 0, 0.8, -0.05));
  drill.add(P(K.box(0.28, 0.3, 0.44, M.teal), 0, 1.45, -0.04), P(K.cyl(0.02, 0.02, 0.2, M.chrome, 8), 0, 1.22, -0.16));
  g.add(drill);
  const weld = new THREE.Group(); weld.position.set(-10.3, y0, zb - 0.55);
  weld.add(P(K.box(0.5, 0.6, 0.7, M.yellow), 0, 0.42, 0), P(K.box(0.42, 0.3, 0.02, M.dark), 0, 0.5, -0.36));
  [-0.18, 0.18].forEach(x => [-0.25, 0.25].forEach(z => weld.add(P(K.cyl(0.06, 0.06, 0.05, M.rubber, 12), x, 0.06, z))));
  g.add(weld);
  [[-2.7, 0x1a1c1e], [-2.25, 0x7a1f22]].forEach(([x, col]) => {   // oxigênio (preto) e acetileno (bordô) com corrente
    const cm = K.mat(col, { tri: 'painted', rough: 0.45, metal: 0.4, aS: 0.3 });
    g.add(P(K.cyl(0.13, 0.13, 1.35, cm, 18), x, y0 + 0.675, zb - 0.2), P(K.cyl(0.05, 0.05, 0.12, M.chrome, 10), x, y0 + 1.41, zb - 0.2));
  });
  g.add(P(K.box(0.9, 0.04, 0.04, M.steel), -2.48, y0 + 1.0, zb - 0.05));
  const shelf = new THREE.Group(); shelf.position.set(-1.3, y0, zb - 0.32);
  [-0.55, 0.55].forEach(x => [-0.25, 0.25].forEach(z => shelf.add(P(K.box(0.04, 2.0, 0.04, M.engineDark), x, 1.0, z))));
  [0.35, 0.95, 1.55].forEach((y, i) => { shelf.add(P(K.box(1.14, 0.03, 0.54, M.engineDark), 0, y, 0)); shelf.add(P(K.box(0.36, 0.22, 0.34, i === 1 ? M.red : M.hyd), -0.25, y + 0.125, 0), P(K.box(0.3, 0.18, 0.3, M.cabinet), 0.28, y + 0.105, 0)); });
  g.add(shelf);
  g.add(P(K.box(c.x[1] - c.x[0] - 0.6, 0.006, 0.08, R.line), (c.x[0] + c.x[1]) / 2, y0 + 0.003, 1.0));   // faixa de circulação
  return g;
}

export function interior(tex = {}, opts = {}) {
  const M = mats(), root = new THREE.Group(); root.name = 'interior';
  const L = (k) => toLocal(SPOTS[k]);
  // salas e compartimentos em corte (piso, anteparas, arestas ciano) — o porão é contínuo de popa a proa
  const R = roomMats(); R.root = root;
  const seen = new Set(), roomBox = {};
  for (const [id, c] of Object.entries(ROOMS)) { compartment(R, c, M, seen, id); roomBox[id] = new THREE.Box3(new THREE.Vector3(c.x[0], c.y[0], c.z[0]), new THREE.Vector3(c.x[1], c.y[1], c.z[1])); }
  FILL.forEach((c, i) => compartment(R, c, M, seen, `enchimento${i}`));
  const shop = deckshop(M, R, ROOMS.deckshop); shop.userData.tag = 'oficina'; root.add(shop);

  const systems = {};
  const place = (id, g, [x, , z], ry = 0, y = FLOOR_Y) => { g.position.set(x, y, z); g.rotation.y = ry; g.userData.tag = id; root.add(g); systems[id] = g; return g; };
  // 1.2: compressor, grupo gerador e bomba em fila ao longo do navio; o gerador e o quadro usam as constantes da coreografia
  const [ex, , ez] = L('engine');
  place('compressor', compressor(M), [ex - 5.0, 0, ez - 0.6]);
  const gen = auxGenerator(tex); place('genset', gen.group, GENSET.at);
  place('pump', pump(M), [ex + 4.6, 0, ez - 0.6]);
  // 1.3 a 6.4
  const sb = switchboard(tex); place('switchboard', sb.group, BOARD.at);
  // Task 10: pessoas do interior e o que elas tocam — criadas dentro do root, antes do raio-X (que troca materiais na montagem)
  const PPE_IN = { mecanico: 'crew', 'mecanico-2': 'crew', eletricista: 'inspect',
    // Task 11: EPI de cada função (espaço confinado com máscara facial, lanterna, detector de 4 gases e cinto com argola dorsal)
    'tecnico-hidraulica': 'crew', brigadista: 'brigade', 'tecnico-detector': 'inspect', 'tecnico-tanque': 'confined', 'vigia-escotilha': 'hatch', 'tecnico-uta': 'crew', operador: 'crew' };
  const folk = {};
  INNER_IDS.forEach((id, i) => { const pp = person({ ppe: PPE_IN[id] || 'crew', seed: 71 + i * 4, actor: id }); pp.group.name = 'pessoa-' + id; pp.group.userData.tag = 'pessoa-' + id; root.add(pp.group); folk[id] = pp; });
  // EPI de cada pessoa (nomes das peças do figurino) e arredondamento dos status das unidades
  const GEAR = Object.fromEntries(Object.entries(folk).map(([id, pp]) => { const n = new Set(); pp.group.traverse(o => { if (o.isMesh && o.name) n.add(o.name); }); return [id, [...n]]; }));
  const rs = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? r3(v) : v]));
  const wr = { mecanico: impactWrench(tex), 'mecanico-2': impactWrench(tex) }; wr['mecanico-2'].group.userData.prop = 'chave-impacto-2';
  const box = toolbox(tex), cam = irCamera(tex), lock = padlock(tex);
  [wr.mecanico.group, wr['mecanico-2'].group, box.group, cam.group, lock.group].forEach(o => { o.userData.tag = o.name; root.add(o); });
  const beam = scanBeam(); root.add(beam.group);
  // Task 11 (systems.js): cada unidade no seu ponto da coreografia (choreo.js, referencial do navio)
  const hy = hydraulicUnit(tex); place('hpu', hy.group, HYD.at, 0, HYD.at[1]);
  const fn = fireMain(tex, { pumpAt: [L('firePump')[0], L('firePump')[2]] }); fn.group.position.set(0, FLOOR_Y, 0); root.add(fn.group);
  fn.group.userData.tag = 'rede-incendio'; fn.riserG.userData.tag = 'prumada'; fn.deck.userData.tag = 'hidrantes'; fn.station.userData.tag = 'estacao-incendio';
  systems.firePumps = fn.pumps; systems.fireMain = fn.main;
  const tk = confinedTank(tex); place('tank', tk.group, TANK.at, 0, TANK.at[1]);
  const hv = hvacUnit(tex); place('ahu', hv.group, AHU.at, 0, AHU.at[1]);   // sobre o piso técnico da casa de ventilação
  systems.ducts = hv.ducts;
  const hm = automationConsole(tex); place('hmi', hm.group, HMI.at, 0, HMI.at[1]);
  hm.net.userData.tag = 'rede-sensores'; root.add(hm.net);
  // ferramentas de mão: torquímetro e caneta (1.4), haste de teste de detector (6.1)
  const tw = torqueWrench(), pen = paintMarker(), pole = smokePole();
  [tw.group, pen.group, pole.group].forEach(o => { o.userData.tag = o.name; root.add(o); });
  // vagas do 6.2 (postos da coreografia): o técnico no fundo do tanque ao pé da escada, o vigia na manivela do guincho
  const slots = { tankTech: innerAt(73)['tecnico-tanque'].pos.slice(), hatchWatch: innerAt(70.5)['vigia-escotilha'].pos.slice() };

  // linhas de luz (cores: neon do raio-X nos sistemas; vermelho na rede de incêndio; laranja na segurança)
  const toRoot = (g, pts) => pts.map(p => new THREE.Vector3(...p).applyMatrix4(g.matrix).toArray());
  root.updateMatrixWorld(true);
  const circuits = sb.paths.map((p, i) => flow(toRoot(sb.group, p), NEON, { width: 0.012, pulses: 6, glow: 3.6, bend: 0.06 }));
  const hydP = flow(toRoot(hy.group, hy.pPath), NEON, { width: 0.03, pulses: 5, bend: 0.08 }), hydT = flow(toRoot(hy.group, hy.tPath), NEON, { width: 0.026, pulses: 3, glow: 1.8, bend: 0.08 });
  const fire = fn.network.map((p) => flow(p, RED, { width: 0.095, pulses: 4, glow: 3.0, speed: 1.4, bend: 0.3 }));
  const air = [hv.supply, hv.branch, hv.ret].map((p, i) => fx.stream(fillet(toRoot(hv.group, p), 0.2), { seed: 11 + i, count: i === 1 ? 50 : 150, speed: 2.2, spread: 0.13, size: 0.06, color: ICE }));
  // 6.4: os sensores, a eletrocalha e o sinal em luz estão na rede do console (hm.net, systems.js)
  [...circuits, hydP, hydT, ...fire, ...air].forEach(f => root.add(f.group));

  // caixas de cada sistema (coordenadas locais do navio), medidas em repouso
  root.updateMatrixWorld(true);
  const boxes = {};
  for (const [id, g] of Object.entries(systems)) { const b = new THREE.Box3().setFromObject(g); boxes[id] = [b.min.toArray().map(r3), b.max.toArray().map(r3)]; }

  // pose: no grupo do navio (acompanha arfagem e balanço) ou num navio substituto no berço (model_shot, sondas)
  let group = root;
  if (opts.ship) opts.ship.add(root);
  else { group = new THREE.Group(); group.position.set(BERTH.x, 0, BERTH.z); group.rotation.y = BERTH.ry; group.add(root); }

  const b64 = B('6.4');
  // ---- Task 10: pessoas, ferramentas e câmera térmica no quadro (tudo no local do navio = local do root) ----
  const YAX = new THREE.Vector3(0, 1, 0), Va = new THREE.Vector3(), Vb = new THREE.Vector3(), Vc = new THREE.Vector3(), Qa = new THREE.Quaternion(), Qb = new THREE.Quaternion(), M4 = new THREE.Matrix4();
  const sm = (u) => K.smooth(u), L3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const basis = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(M4.makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)));
  const WC = Math.cos(WRENCH.theta), WS = Math.sin(WRENCH.theta), GRIP = new THREE.Vector3(...WRENCH.grip);
  const Q_WORK = basis([1, 0, 0], [0, WC, -WS], [0, WS, WC]);           // cano quase vertical, ponta para baixo no parafuso
  const Q_HANG = basis([1, 0, 0], [0, 0.26, -0.966], [0, 0.966, 0.26]); // na mão pendente: cano à frente, levemente para baixo
  function placeIn(id, c) {   // como crew.place, referencial 'ship' com o root por pai
    const pp = folk[id], g = pp.group, sc = g.scale.x;
    g.position.set(...c.pos); g.quaternion.setFromAxisAngle(YAX, c.ry);
    const P1 = poseOf(c.pose), Pz = c.prev ? blend(poseOf(c.prev), P1, sm(c.w)) : P1;
    pp.rig.setPose(Pz);
    const hand = (s) => { const b = Pz.hands[s]; if (!c.hands?.[s] || !(c.hw?.[s] > 0)) return b; return L3(b, toBody(c.hands[s], c.pos, c.ry, sc), c.hw[s]); };
    pp.rig.setHands({ l: hand('l'), r: hand('r') });
    g.updateMatrix();
  }
  // pulso e palma (centro da luva, 4,5 cm além do pulso ao longo do antebraço) no local do root
  const wristOf = (id, s, out) => out.copy(folk[id].rig.arms[s].wrist).applyMatrix4(folk[id].group.matrix);
  const palmOf = (id, s, out) => { const a = folk[id].rig.arms[s]; Vc.copy(a.wrist).sub(a.fore.position).normalize(); return out.copy(a.wrist).addScaledVector(Vc, 0.045).applyMatrix4(folk[id].group.matrix); };
  // chave de impacto: pendente na mão direita (w = 0) → no parafuso (w = 1); o soquete gira com o parafuso
  function placeWrench(id, c, t) {
    const w = c.wrench, k = w ? w.w : 0, o = wr[id].group;
    Qa.setFromAxisAngle(YAX, c.ry); Qb.copy(Qa).multiply(Q_WORK); o.quaternion.copy(Qa).multiply(Q_HANG).slerp(Qb, k);
    palmOf(id, 'r', o.position).sub(Va.copy(GRIP).applyQuaternion(o.quaternion));
    if (w) o.position.lerp(Vb.set(...w.tip), k);
    wr[id].socket.rotation.y = wrenchSpin(id, t);
  }
  // caixa de ferramentas: na mão esquerda do mecânico A (alça na palma) → pousada no piso → de volta à mão
  function placeBox(t, c) {
    const tb = toolboxAt(t), o = box.group;
    if (tb.frame === 'floor') { o.position.set(...BOX_HANDLE); o.rotation.set(0, Math.PI / 2, 0); return; }
    palmOf('mecanico', 'l', o.position);
    const k = t < 57.5 ? sm(K.range(t, BOX_T.down - 0.1, BOX_T.down)) : 1 - sm(K.range(t, BOX_T.up, BOX_T.up + 0.1));   // a pega assenta e sai da alça sem salto
    if (k > 0) o.position.lerp(Vb.set(...BOX_HANDLE), k);
    o.rotation.set(0, c.ry, 0);
  }
  // câmera térmica: no peito (alça) → na mão esquerda; cadeado: no cinto → na mão direita → no olhal da aba do disjuntor quente
  const lensAt = new THREE.Vector3();
  function placeCamLock(t, c, bd) {
    const e = folk.eletricista;
    const kc = sm(K.range(t, 59.05, 59.3)) * (1 - sm(K.range(t, 62.45, 62.7)));
    Va.copy(e.rig.pts.T(0.03, 0.27, 0.16)).applyMatrix4(e.group.matrix);
    palmOf('eletricista', 'l', Vb);
    cam.group.position.copy(Va).lerp(Vb, kc);
    Qa.setFromAxisAngle(YAX, c.ry).multiply(Qb.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.2));   // pendente: lente para baixo
    cam.group.quaternion.copy(Qa).slerp(Qb.setFromAxisAngle(YAX, c.ry), kc);
    cam.group.updateMatrix(); lensAt.copy(cam.lens).applyMatrix4(cam.group.matrix);
    // feixe da varredura: da lente desenhada à linha térmica que desce no armário
    if (bd.beam.on) { const u = bd.beam.u, a = sm(K.range(u, 0, 0.12)) * (1 - sm(K.range(u, 0.9, 1))); beam.set(lensAt, bd.beam.to, 0.42, a); } else beam.set(lensAt, null, 0, 0);
    const k1 = sm(K.range(t, 61.95, 62.08)), k2 = sm(K.range(t, 62.35, 62.45));
    Va.copy(e.rig.pts.T(-0.17, 0.075, 0.07)).applyMatrix4(e.group.matrix);
    palmOf('eletricista', 'r', Vb);
    lock.group.position.copy(Va).lerp(Vb, k1).lerp(Vc.copy(sb.lockPoint.position).applyMatrix4(sb.group.matrix), k2);
    lock.group.rotation.set(0, c.ry * (1 - k2), 0);
  }
  // ---- Task 11: ferramentas, mangueira, linha de vida, filtros e carrinho a partir da coreografia (choreo.js) ----
  // as unidades não giram: do navio para o local de cada uma basta tirar a origem do grupo
  const uL = (g, p) => [p[0] - g.position.x, p[1] - g.position.y, p[2] - g.position.z];
  // ferramenta pendente na mão (w = 0: ponto de pega na palma, orientação qHang) → na peça (w = 1: posição e orientação de trabalho)
  function holdTool(o, id, s, hold, qHang, pos, qWork, w) {
    o.quaternion.copy(qHang).slerp(qWork, w);
    palmOf(id, s, Va).sub(Vb.copy(hold).applyQuaternion(o.quaternion));
    o.position.copy(Va).lerp(Vc.set(...pos), w); o.updateMatrix();
  }
  const ZAX = new THREE.Vector3(0, 0, 1), Q_UP = new THREE.Quaternion().setFromUnitVectors(ZAX, YAX), Q_HZ = new THREE.Quaternion().setFromAxisAngle(ZAX, Math.PI / 2);
  const Qt = new THREE.Quaternion(), Qd = new THREE.Quaternion();
  function systemsPose(t, C, sv) {
    // 1.4 torquímetro (direita) e caneta (esquerda): pendentes na chegada, no parafuso no aperto, pendentes na saída
    const h = hydAt(t), ht = C['tecnico-hidraulica'];
    hy.setBolts(h.torque, h.mark); hy.setPressure(h.pressure); hy.setRod(h.rod);
    Qa.setFromAxisAngle(YAX, ht.ry); Qt.copy(Qa).multiply(Q_HZ); Qb.setFromAxisAngle(ZAX, h.wrench.phi);
    holdTool(tw.group, 'tecnico-hidraulica', 'r', tw.grip, Qt, h.wrench.tip, Qb, h.wrench.w);
    const m = h.marker, u = new THREE.Vector3(m.hand[0] - m.tip[0], m.hand[1] - m.tip[1], m.hand[2] - m.tip[2]).normalize();
    Qd.setFromUnitVectors(ZAX, u); Qt.copy(Qa).multiply(Q_UP);
    holdTool(pen.group, 'tecnico-hidraulica', 'l', pen.hold, Qt, m.tip, Qd, m.w);
    // 6.1 hidrante, carretel, mangueira e esguicho; haste de fumaça no detector
    const f = fireAt(t), F0 = (p) => [p[0], p[1] - FLOOR_Y, p[2]];
    fn.setPressure(f.pressure); fn.setValve(f.wheel);
    fn.setHose(F0(f.hose.end), f.hose.axis); fn.setNozzle(F0(f.nozzle.pos), f.nozzle.axis, f.nozzleOpen, f.nozzle.twist ?? 0);
    fn.setMist(f.mist, t); fn.setDetector(f.detector, t);
    pole.set(f.pole.grip, f.pole.dir, f.pole.len, f.smoke, t); pole.group.updateMatrix();
    // 6.2 linha de vida: no gancho do tripé → na mão do vigia → na argola dorsal desenhada do técnico; manivela e painel de gases
    const k = tankAt(t);
    tk.setChecks(k.checks); tk.setCrank(k.crank);
    let bottom = k.line.bottom;
    if (k.clipped) { const te = folk['tecnico-tanque']; bottom = te.rig.pts.dring.clone().applyMatrix4(te.group.matrix).toArray(); }
    tk.setLine(uL(tk.group, TANK.pulley), uL(tk.group, bottom));
    tk.lamp.update(sv['6.2'] ?? 0, t);
    // 6.3 porta, filtros e carrinho
    const a = ahuAt(t), fl = (o) => ({ pos: uL(hv.group, o.pos), ry: o.ry || 0, rz: o.rz || 0 });
    hv.setDoor(a.door); hv.setFilters(fl(a.old), fl(a.fresh)); hv.setCart(uL(hv.group, a.cart.pos), a.cart.ry); hv.setFan(t);
    // 6.4 tecla, sinal pela eletrocalha e sensores
    const q = hmiAt(t);
    hm.setKey(q.key); hm.setSignal(q.s, t); hm.setLit(q.lit, t); hm.draw(t, hm.status().sensorsLit, SENSORS.length);
    return { h, f, k, a, q };
  }
  // concordância medida nos objetos desenhados (m): pulso × alça, ponta × parafuso, pulso × puxador, lente × feixe, cadeado × olhal
  const d3 = (a, b) => r3(a.distanceTo(b));
  function agree() {
    const W = (id, s) => wristOf(id, s, new THREE.Vector3()), A11 = agree11(W);
    const tip = (id) => wr[id].group.position.clone();
    const boltTop = (k) => { const cs = gen.coverSet[k]; gen.group.updateMatrixWorld(true); return root.worldToLocal(cs.group.localToWorld(cs.boltTop.clone())); };
    const handle = (d) => { sb.group.updateMatrixWorld(true); return root.worldToLocal(sb.handles[d].getWorldPosition(new THREE.Vector3())); };
    return {
      boxHand: d3(box.group.position, W('mecanico', 'l')),
      wrenchA: d3(tip('mecanico'), boltTop(0)), gripA: r3(folk.mecanico.rig.grip),
      wrenchB: d3(tip('mecanico-2'), boltTop(3)), gripB: r3(folk['mecanico-2'].rig.grip),
      doorHand: Math.min(...[0, 1, 2].map(d => d3(handle(d), W('eletricista', 'r'))), A11.doorAHU),   // quadro (1.3) ou porta da UTA (6.3)
      camHand: d3(cam.group.position, W('eletricista', 'l')), beamFromCam: d3(beam.from(), lensAt),
      lockHand: d3(lock.group.position, W('eletricista', 'r')),
      lockBoard: d3(lock.group.position, Vc.copy(sb.lockPoint.position).applyMatrix4(sb.group.matrix)),
      gripE: r3(folk.eletricista.rig.grip),
      ...A11,
    };
  }
  // Task 11: as mesmas medidas nas unidades novas (ponto desenhado de cada peça no local do root)
  const wp = (o, v = new THREE.Vector3()) => root.worldToLocal(o.localToWorld(v.clone()));
  function agree11(W) {
    group.updateMatrixWorld(true);
    const both = (id, p) => Math.min(d3(p, W(id, 'l')), d3(p, W(id, 'r')));
    const hyO = hy.group.position, nuts = hy.nuts.map((n, k) => hy.nutFace(k).add(hyO));
    const marks = hy.marks.map((o, k) => o.m > 0.02 ? hy.markTip(k).add(hyO) : null).filter(Boolean);
    const nib = pen.group.position, rim = wp(fn.wheel, new THREE.Vector3(FIRE.wheel.r * Math.cos(2.6), FIRE.wheel.r * Math.sin(2.6), 0));
    const dome = new THREE.Vector3(...fn.detector).add(fn.group.position), te = folk['tecnico-tanque'];
    const dring = te.rig.pts.dring.clone().applyMatrix4(te.group.matrix), hook = wp(tk.hook);
    const knob = wp(tk.crank, new THREE.Vector3(0, TANK.winch.r, 0.07));
    const grips = [hv.filters.old, hv.filters.fresh].flatMap(f => [[0, 0.18, -0.3], [0, -0.18, -0.3], [0, 0.3, 0.15], [0, 0.3, -0.15]].map(p => wp(f, new THREE.Vector3(...p))));
    return {
      torqueNut: Math.min(...nuts.map(n => d3(tw.group.position, n))), torqueHand: d3(tw.grip.clone().applyMatrix4(tw.group.matrix), W('tecnico-hidraulica', 'r')),
      markerHand: d3(pen.hold.clone().applyMatrix4(pen.group.matrix), W('tecnico-hidraulica', 'l')), markerStripe: marks.length ? Math.min(...marks.map(p => d3(nib, p))) : 99,
      hoseHand: d3(wp(fn.hose, fn.hoseEnd()), W('brigadista', 'r')), valveHand: d3(rim, W('brigadista', 'l')),
      poleHand: d3(pole.group.position, W('tecnico-detector', 'r')), poleCup: d3(wp(pole.cup), dome),
      lineDring: d3(hook, dring), crankHand: d3(knob, W('vigia-escotilha', 'r')),
      doorAHU: both('tecnico-uta', root.worldToLocal(hv.handle())),
      filterHand: Math.min(...grips.map(g => both('tecnico-uta', g))),
      keyHand: d3(wp(hm.tecla), W('operador', 'r')),
    };
  }
  let last = {};
  function update(s) {
    const t = s.t, sv = s.svc;
    root.visible = s.hullCut < 60;   // v2: hullCut é o x local do plano (1e4 = fechado); o interior só existe no trecho já varrido
    // 1.2 e 1.3 (Task 10): gerador, quadro, pessoas e ferramentas lidos da coreografia; as medidas de concordância vêm dos
    // objetos desenhados (pulso, ponta do soquete, puxador, lente, olhal) depois de tudo posto no quadro
    const en = engineAt(t), C = innerAt(t), bd = boardAt(t);
    gen.pose(en.parts); gen.setRun(en.run, t);
    gen.coverSet.forEach((c, k) => { c.bolt.rotation.y = boltSpin(k, t); });
    for (const id of INNER_IDS) placeIn(id, C[id]);
    placeWrench('mecanico', C.mecanico, t); placeWrench('mecanico-2', C['mecanico-2'], t);
    placeBox(t, C.mecanico);
    sb.setDoor(bd.doors.map(v => v / BOARD.open)); sb.setThermal(bd.reveal);
    sb.setLock(bd.lock.glow * (0.8 + 0.2 * Math.sin(t * 6)));
    circuits.forEach((c, i) => c.update(bd.circuits[i] ?? 0, t));
    placeCamLock(t, C.eletricista, bd);
    // 1.4 e 6.1–6.4 (Task 11): unidades, ferramentas e materiais postos pela coreografia; luz nas redes
    const X = systemsPose(t, C, sv);
    hydP.update(X.h.pressure * (sv['1.4'] ?? 0), t); hydT.update(K.clamp01(X.h.pressure * 1.2 - 0.2) * (sv['1.4'] ?? 0), t);
    fire.forEach((f, i) => f.update(K.clamp01(X.f.pressure * 1.3 - (i ? 0.15 + 0.05 * i : 0)) * (sv['6.1'] ?? 0), t));
    const a = sv['6.3'] ?? 0; air.forEach(f => f.update(a, t));
    const auto = hm.status();
    last = { visible: root.visible, explode: r3(en.explode), run: r3(en.run), door: r3(Math.min(...bd.doors)), thermal: r3(bd.thermal), lock: r3(sb.lockGlow()),
      circuits: bd.circuits.some(c => c > 0.05), people: Object.fromEntries(INNER_IDS.map(id => [id, { pos: C[id].pos.map(r3), pose: C[id].pose?.name || 'idle' }])), agree: agree(),
      hydraulic: X.h.pressure > 0.05, rod: r3(X.h.rod), hyd: rs(hy.status()), fire: rs(fn.status()), tank: rs(tk.status()), tankLit: (sv['6.2'] ?? 0) > 0.5, slots,
      air: a > 0.3, fan: r3(hv.fan.rotation.z), ahu: rs(hv.status()), filter: r3(hv.status().filterOut), auto, sensors: auto.sensorsLit, hmi: auto.sensorsLit > 0, gear: GEAR, boxes };
  }
  update(stateAt(0));
  const set = ({ t = rel('s1.2', 2) } = {}) => { update(stateAt(t)); root.visible = true; };   // model_shot: pose num instante, sempre visível
  // âncoras do HUD em coordenadas do mundo (navio no berço; a arfagem de 4 cm não pesa no rótulo)
  // obstáculos para a câmera (teste): caixas na pose atual, no espaço do navio — sistemas, prumada e cada peça dos hidrantes
  const inv = new THREE.Matrix4(), bb = new THREE.Box3();
  const obstacles = () => {
    group.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); const out = {};
    const add = (id, o) => { bb.setFromObject(o).applyMatrix4(inv); if (!bb.isEmpty()) out[id] = [bb.min.toArray().map(r3), bb.max.toArray().map(r3)]; };
    for (const [id, o] of Object.entries(systems)) add(id, o);
    fn.riserG.children.forEach((o, i) => add(`prumada${i}`, o)); fn.deck.children.forEach((o, i) => add(`hidrante${i}`, o));
    fn.station.children.forEach((o, i) => { if (!o.userData.fx) add(`estacao${i}:${o.name || o.type}`, o); });   // a névoa é efeito, não peça
    hm.segs.forEach((o, i) => add(`eletrocalha${i}`, o)); hm.sensors.forEach((o, i) => add(`sensor${i}`, o.g));
    R.structure.forEach((o, i) => add(`estrutura${i}:${o.parent.userData.tag}`, o)); add('oficina', shop);
    return out;
  };
  // salas (caixas de ar no mundo) e peças visíveis (caixas em coordenadas locais do navio) para os testes de casco
  const tagOf = (o) => { for (let x = o; x && x !== root; x = x.parent) if (x.userData.tag) return x.userData.tag; return 'interior'; };
  const roomsNow = () => { group.updateMatrixWorld(true); const out = {}; for (const id of Object.keys(ROOMS)) out[id] = { box: roomBox[id].clone().applyMatrix4(root.matrixWorld) }; return out; };
  const parts = () => {
    group.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); const out = [];
    root.traverseVisible(o => { if (!o.geometry) return; bb.setFromObject(o).applyMatrix4(inv); if (!bb.isEmpty()) out.push([`${tagOf(o)}:${o.geometry.type}`, bb.min.toArray().map(r3), bb.max.toArray().map(r3)]); });
    return out;
  };
  return { group, root, update, set, rooms: Object.keys(ROOMS), status: () => ({ ...last, obstacles: obstacles(), rooms: roomsNow(), parts: parts() }),
    slots, tank: tk.group, placeholders: [], crew: { tankTech: folk['tecnico-tanque'], hatchWatch: folk['vigia-escotilha'] }, anchors: {
    // 1.4 e 6.1: a etiqueta fica onde o trabalho acontece (flange do torque; volante da estação de mangueira), no quadro do diretor
    '1.2': SPOTS.engine, '1.3': SPOTS.panel, '1.4': shipToWorld(...HYD.c), '6.1': shipToWorld(...FIRE.wheel.c), '6.2': SPOTS.tank, '6.3': SPOTS.hvac,
    // 6.4: a etiqueta começa na IHM do passadiço e desce com a câmera até o sensor da UTA
    '6.4': (s) => { const a = SPOTS.bridge, b = shipToWorld(...SENSORS[1].at), u = K.smooth(K.range(s.t, b64.t0 + 0.6, b64.t0 + 1.6)); return a.map((v, i) => K.lerp(v, b[i], u)); } } };
}
