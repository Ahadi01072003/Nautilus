// director.js — tudo o que aparece no 3D é função do tempo t (s). Puro, sem three.js, testável em node.
// Os tempos e textos vêm de timeline.js (fonte única). Mundo: x = leste, y = cima, z = sul.
// O cais corre ao longo de z na borda x = 0 (terra em x < 0, mar em x > 0); água em y = 0.
// Navio atracado: centro em (12, 0, 0), proa ao norte (ry = π/2), bombordo voltado para o cais.
import { DURATION, BEATS, SERVICES, CUTS, beat, rel } from './timeline.js';
import { MOOR_T, MOORING, BOLLARD, lineOut, FLOW_START, crewAt, truckAt, RELEASE_T, eyeLift, liftK } from './choreo.js';
import { wetFraction, crossingWindows, crossingAt } from './crossing.js';
export { DURATION, CUTS };
export { MOOR_T, RELEASE_T };   // tempos da amarração e da desatracação (áudio: timeline.js › audioEvents)
// cortes de câmera: os das transições (CUTS); v2 Task 15: o 5.1 percorre o cordão sem corte (saiu o corte por forma)
export const CAM_CUTS = [...CUTS].sort((a, b) => a - b);

const clamp01 = t => Math.max(0, Math.min(1, t));
const range = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
const smoother = t => { t = clamp01(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp = (a, b, t) => a + (b - a) * t;
const win = (t, a0, a1, b0, b1) => smooth(range(t, a0, a1)) * (1 - smooth(range(t, b0, b1)));   // sobe em [a0,a1], desce em [b0,b1]

// ---------- trajetos (do kit): retas + arcos, tempo "pesado" e pose sobre o trajeto ----------
// pts: vértices; radii[i]: raio do arco no vértice i (1..n-2)
function arcPath(pts, radii) {
  const dense = [], kap = [];   // kap[i] = curvatura do trecho dense[i] → dense[i+1]
  const push = (p, k) => { if (dense.length) kap[dense.length - 1] = k; dense.push(p); };
  push(pts[0], 0);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], c = pts[i], b = pts[i + 1], R = radii[i] || 0;
    const ua = [(a[0] - c[0]), (a[1] - c[1])], la = Math.hypot(...ua), ub = [(b[0] - c[0]), (b[1] - c[1])], lb = Math.hypot(...ub);
    ua[0] /= la; ua[1] /= la; ub[0] /= lb; ub[1] /= lb;
    const th = Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1])));   // ângulo interno
    const tl = R / Math.tan(th / 2);                                                   // distância do vértice ao ponto de tangência
    const p0 = [c[0] + ua[0] * tl, c[1] + ua[1] * tl], p2 = [c[0] + ub[0] * tl, c[1] + ub[1] * tl];
    const bis = [ua[0] + ub[0], ua[1] + ub[1]], bl = Math.hypot(...bis), dC = R / Math.sin(th / 2);
    const C = [c[0] + bis[0] / bl * dC, c[1] + bis[1] / bl * dC];
    const a0 = Math.atan2(p0[1] - C[1], p0[0] - C[0]); let a1 = Math.atan2(p2[1] - C[1], p2[0] - C[0]);
    let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    push(p0, 0);   // reta até o ponto de tangência
    const n = Math.max(6, Math.ceil(Math.abs(da) * R / 0.8));
    for (let k = 1; k <= n; k++) { const ang = a0 + da * k / n; push([C[0] + R * Math.cos(ang), C[1] + R * Math.sin(ang)], 1 / R); }
  }
  push(pts[pts.length - 1], 0);
  // reamostra a cada 0,5 m (curvatura por trecho)
  const acc = [0]; for (let i = 1; i < dense.length; i++) acc.push(acc[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const L = acc[acc.length - 1];
  const at = (s) => {
    if (s <= 0) { const d = [dense[1][0] - dense[0][0], dense[1][1] - dense[0][1]], l = Math.hypot(...d); return [dense[0][0] + d[0] / l * s, dense[0][1] + d[1] / l * s]; }
    if (s >= L) { const n = dense.length, d = [dense[n - 1][0] - dense[n - 2][0], dense[n - 1][1] - dense[n - 2][1]], l = Math.hypot(...d); return [dense[n - 1][0] + d[0] / l * (s - L), dense[n - 1][1] + d[1] / l * (s - L)]; }
    let lo = 0, hi = acc.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] < s) lo = m; else hi = m; }
    const u = (s - acc[lo]) / Math.max(1e-9, acc[hi] - acc[lo]); return [dense[lo][0] + (dense[hi][0] - dense[lo][0]) * u, dense[lo][1] + (dense[hi][1] - dense[lo][1]) * u];
  };
  const kappaAt = (s) => { let lo = 0, hi = acc.length - 1; s = Math.max(0, Math.min(L, s)); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] < s) lo = m; else hi = m; } return kap[lo] || 0; };
  return { L, pts: dense, at, kappaAt };
}
// tempo "pesado": o veículo desacelera nas curvas (peso 1 + k·curvatura suavizada) e acelera/freia nas pontas
function timedPath(path, t0, t1, ramp = 2, slow = 13, reach = 5) {
  const ds = 0.5, n = Math.ceil(path.L / ds), w = [], tau = [0];
  const raw0 = []; for (let i = 0; i <= n; i++) raw0.push(path.kappaAt(i * ds));
  // dilata a curvatura pela meia distância entre eixos (o rumo gira enquanto qualquer eixo está na curva) e suaviza ±4 m
  const dil = Math.round(reach / ds), raw = raw0.map((_, i) => { let m = 0; for (let k = -dil; k <= dil; k++) { const j = i + k; if (j >= 0 && j <= n) m = Math.max(m, raw0[j]); } return m; });
  const win = 8;
  for (let i = 0; i <= n; i++) { let s = 0, c = 0; for (let k = -win; k <= win; k++) { const j = i + k; if (j < 0 || j > n) continue; const g = Math.exp(-(k * k) / (2 * (win / 2) ** 2)); s += raw[j] * g; c += g; } w.push(1 + slow * s / c); }
  for (let i = 1; i <= n; i++) tau.push(tau[i - 1] + 0.5 * (w[i - 1] + w[i]) * ds);
  const TT = tau[n];
  return (t) => {
    const g = trapezoid(t, t0, t1, TT, ramp);
    let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tau[m] < g) lo = m; else hi = m; }
    const u = (g - tau[lo]) / Math.max(1e-9, tau[hi] - tau[lo]); return Math.min(path.L, (lo + u) * ds);
  };
}
// pose de um veículo com dois eixos sobre o trajeto: centro entre os eixos, rumo do eixo traseiro ao dianteiro
function poseOn(path, s, half = 7) {
  const f = path.at(s + half), r = path.at(s - half);
  return { x: (f[0] + r[0]) / 2, z: (f[1] + r[1]) / 2, dx: f[0] - r[0], dz: f[1] - r[1] };
}
// distância percorrida em [t0, t1] com aceleração e frenagem de `ramp` segundos (velocidade contínua)
function trapezoid(t, t0, t1, L, ramp = 2) {
  if (t <= t0) return 0; if (t >= t1) return L;
  const TT = t1 - t0, r = Math.min(ramp, TT / 2), vmax = L / (TT - r), u = t - t0;
  if (u < r) return 0.5 * vmax * u * u / r;
  if (u < TT - r) return 0.5 * vmax * r + vmax * (u - r);
  const w = TT - u; return L - 0.5 * vmax * w * w / r;
}
// trapézio com rampas suaves (velocidade v = vmax·smooth nas rampas: aceleração contínua, sem tranco no começo e no fim)
function smoothTrap(t, t0, t1, L, ramp) {
  if (t <= t0) return 0; if (t >= t1) return L;
  const TT = t1 - t0, r = Math.min(ramp, TT / 2), vmax = L / (TT - r), u = t - t0, S = (w) => w * w * w - w * w * w * w / 2;
  if (u < r) return vmax * r * S(u / r);
  if (u < TT - r) return vmax * (r / 2 + u - r);
  return L - vmax * r * S((TT - u) / r);
}
const yawOf = (dx, dz) => Math.atan2(-dz, dx);   // eixo local x do veículo/navio alinhado ao deslocamento


// ---------- geometria fixa do mundo ----------
export const SHIP = { length: 98.63, beam: 21.12, keelY: -4.5, deckY: 3.41 };
export const SECTION = { bow: 50.5, stern: -50.5 };   // curso do plano do corte de seção (x local; o casco vai de −49,3 a 49,3)   // medidas do modelo (tools/colliders/parcel.json)
export const BERTH = { x: 12.0, z: 0, ry: Math.PI / 2 };                       // costado (faixa das defensas, meia-boca 9,5 m) a 2,5 m da borda do cais
export const QUAY = { edgeX: 0, topY: 2.5 };                                    // cais: terra em x < 0, piso a 2,5 m da água
// guindaste de esteiras no cais, ao lado do convés de ré (lança e pé como no kit: equipment.js › crawlerCrane)
export const CRANE = { pos: [-30, QUAY.topY, 30], boomL: 52, footX: 2.2, footY: 6.0, parked: { slew: 0, luff: 1.08 } };

// prédios do Estaleiro São Tomé (caixas no mundo [mín, máx]): fonte única para yard.js (que os constrói com estas
// medidas) e para o teste de câmera. Oficina 1 = galpão principal do kit, portão no oitão leste em SPOTS.warehouseDoor.
const Y0 = QUAY.topY;
export const BUILDINGS = [
  { id: 'oficina1', kind: 'warehouse', box: [[-196.6, Y0, -9.6], [-51.6, Y0 + 26.2, 21.6]] },
  { id: 'caldeiraria', kind: 'workshop', eave: 14, ridge: 17, box: [[-96.5, Y0, -110.5], [-59.5, Y0 + 17.6, -49.5]] },
  { id: 'mecanica', kind: 'workshop', eave: 12, ridge: 14.5, box: [[-92.5, Y0, 51.5], [-61.5, Y0 + 15.1, 100.5]] },
  { id: 'administracao', kind: 'office', box: [[-70.5, Y0, -40.5], [-49.5, Y0 + 10.6, -23.5]] },
  { id: 'conteineres', kind: 'stack', box: [[-52.5, Y0, -100.5], [-43.5, Y0 + 5.4, -49.5]] },
  { id: 'guindaste', kind: 'crane', box: [[-36.5, Y0, 25.8], [-23.5, Y0 + 13.5, 34.2]] },
  ...[-125, -65, 60, 120].map((z, i) => ({ id: `torre${i + 1}`, kind: 'mast', box: [[-41.4, Y0, z - 1.4], [-38.6, Y0 + 31, z + 1.4]] })),
];

// navio → coordenadas locais (x = proa, y = cima, z = boreste)
export function toShipLocal(ship, p) {
  const dx = p[0] - ship.x, dz = p[2] - ship.z, c = Math.cos(ship.ry), s = Math.sin(ship.ry);
  return [dx * c - dz * s, p[1], dx * s + dz * c];
}
// coordenadas locais do navio atracado → mundo
export const shipToWorld = (lx, ly, lz, ship = { x: BERTH.x, z: BERTH.z, ry: BERTH.ry }) => {
  const c = Math.cos(ship.ry), s = Math.sin(ship.ry);
  return [ship.x + lx * c + lz * s, ly, ship.z - lx * s + lz * c];
};
// segmento da lança (pé → ponta) para o estado do guindaste {slew, luff}; slew 0 = lança apontando para o mar (+x)
export function boomSegment(crane) {
  const [x, y, z] = CRANE.pos, c = Math.cos(crane.slew), s = Math.sin(crane.slew);
  const foot = [x + CRANE.footX * c, y + CRANE.footY, z - CRANE.footX * s];
  const h = CRANE.boomL * Math.cos(crane.luff), v = CRANE.boomL * Math.sin(crane.luff);
  return [foot, [foot[0] + h * c, foot[1] + v, foot[2] - h * s]];
}

// 5.1–5.4: pontos dos ensaios no navio atracado (x proa, y cima, z boreste); ndt.js monta as peças neles e test_ndt confere
const NDT_AT = {
  crack: [-40.37, 3.991, -9.452],   // 5.1 trinca na margem de cima do cordão do 1.1 (face interna da borda falsa de bombordo)
  screen: [-40.66, 4.15, -9.385],   // 5.1 aparelho de ultrassom pendurado pela alça na borda falsa, à esquerda da solda (origem = base da tela)
  cell: [-15.77, 5.95, 4.63],       // 5.2 célula de carga no gancho do guindaste de ré (vessels.js › userData.crane)
  davit: [-7.9, 13.05, 7.0],        // 5.4 cabeço do braço de ré do turco da baleeira de boreste (estivado; vessels.js › lifeboat)
};
// 5.3 laboratório-contêiner de calibração no cais (mundo, sem balanço): contêiner de 20 pés com o eixo em x e a porta para a
// terra (−x); a bancada corre na parede de +z logo depois da porta, com o manômetro de bordo ligado à bomba e ao calibrador
// laboratório na faixa livre do cais entre a reach stacker estacionada do 4.3 (z ≤ 22,2) e o guindaste de esteira (z ≥ 26,2)
const LAB_AT = [-11.0, 2.5, 25.0], LW = (dx, y, dz) => [LAB_AT[0] + dx, y, LAB_AT[2] + dz];   // mundo, relativo ao centro do laboratório
const LAB = { at: LAB_AT, L: 6.06, W: 2.44, H: 2.59, floor: 2.62, gauge: LW(-2.28, 3.665, 0.66), cut: [rel('s5.3', 0.25), rel('s5.4', 0.25)] };
// pontos-chave do mundo (consumidos pelos módulos 3D, pelo HUD e pelos testes)
export const SPOTS = {
  berth: [BERTH.x, 0, BERTH.z],
  truck: [-7, QUAY.topY, 50.35], truckDir: 1, manifold: [1.6, 4.6, 30], // 3.1 combustível: caminhão-tanque → tomada de bordo (truckDir +1: cabine para o sul,
                                                                      //     armário traseiro em z = 41, à frente das linhas de visada de 0:22 e fora das câmeras baixas do raio-X)
  waterPoint: [-4, QUAY.topY, 12], waterInlet: [1.6, 4.6, 14],       // 3.2 água: hidrante com medidor → tomada de bordo
  shoreBox: [-9, QUAY.topY, -8], shoreInlet: [1.6, 6.0, -6],         // 3.4 energia de terra
  skips: [-13, QUAY.topY, 72], wasteOutlet: [1.6, 4.6, 40],          // 3.3 resíduos: caçambas segregadas
  crane: CRANE.pos,
  warehouseDoor: [-52, QUAY.topY, 6], forkliftDrop: [-5, QUAY.topY, 2],
  weld: [3.6, SHIP.deckY, 40.5],                                      // 1.1 convés de ré, bombordo
  engine: [12, 1.4, 28], panel: [10, 1.5, 14], hpu: [10, 1, 9],       // 1.2, 1.3, 1.4 (interior, raio-X; piso de corte em y local 0,4)
  firePump: [12, 1.0, 3], tank: [10, 1.8, -8], hvac: [10, 12, -22], bridge: [10, 20, -38],   // 6.1–6.4
  coat: [1.44, 5.7, -19], paint: [1.44, 5.7, -19.2],                  // 2.3, 2.1 costado de bombordo: painel do pintor na plataforma (coat.js)
  deckRepair: [10, SHIP.deckY, 36],                                   // 2.4 chapa trocada no convés de ré (hotwork.js)
  bowThruster: [15.03, -2.4, -38.75], seaChest: [21.5, -1.75, 0.1], propeller: [15.4, -3.5, 45],   // 2.2: túneis, caixas de mar e hélice de boreste
  ndt: shipToWorld(...NDT_AT.crack), utScreen: shipToWorld(...NDT_AT.screen), loadTest: shipToWorld(...NDT_AT.cell),   // 5.1–5.4
  gauge: [...LAB.gauge], davit: shipToWorld(...NDT_AT.davit),
};
// envelopes dos equipamentos do cais (quayside.js), para o teste de câmera: [[xmin,ymin,zmin],[xmax,ymax,zmax]]
// caminhão-tanque: x local de −9,35 (armário traseiro) a +9,05 (para-choque da cabine), 2,6 m de largura, 4,6 m de altura
export const TRUCK = { len: [-9.35, 9.05], halfW: 1.3, h: 4.6 };
export const QUAY_GEAR = (() => {
  const Y = QUAY.topY, [tx, , tz] = SPOTS.truck, d = SPOTS.truckDir, [sx, , sz] = SPOTS.skips, [wx, , wz] = SPOTS.waterPoint, [px, , pz] = SPOTS.shoreBox;
  const za = tz + d * TRUCK.len[0], zb = tz + d * TRUCK.len[1];
  return [
    { id: 'caminhao', box: [[tx - TRUCK.halfW, Y, Math.min(za, zb)], [tx + TRUCK.halfW, Y + TRUCK.h, Math.max(za, zb)]] },
    { id: 'cacambas', box: [[sx - 1.0, Y, sz - 4.9], [sx + 1.0, Y + 2.5, sz + 4.9]] },   // v2: estação das 10 lixeiras (bins.js) com a placa
    { id: 'pontoAgua', box: [[wx - 0.3, Y, wz + 0.3], [wx + 1.5, Y + 1.6, wz + 2.1]] },   // hidrômetro com a placa
    { id: 'quadroEnergia', box: [[px - 1.4, Y, pz - 1.35], [px + 1.5, Y + 2.3, pz + 1.45]] },   // quadro girado −0,75 rad (tela para a câmera do 3.4)
  ];
})();
// zonas do clímax (z ao longo do navio; o cais é x < 0). Tempo da música (spec v2 §7, 1:44–1:52): a trilha temporária é de
// 100 BPM (make_audio.py: batida de 0,6 s) e o impacto do clímax cai em rel('climax', 0,38); as zonas acendem a cada 2 batidas
export const MUSIC = { beat: 0.6, impact: rel('climax', 0.38) };
const onBeat = (k) => Math.round((MUSIC.impact + k * MUSIC.beat) * 1000) / 1000;
export const ZONES = {
  quay: { codes: ['3.2', '3.4', '3.3', '4.4'], t: onBeat(0) },
  stern: { codes: ['4.1', '4.2', '1.2'], t: onBeat(2), z: [15, 50] },   // 1.2: praça de máquinas sob o convés de ré (SPOTS.engine z = 28)
  mid: { codes: ['1.3', '6.2'], t: onBeat(4), z: [-15, 15] },
  bow: { codes: ['2.1', '6.3', '6.4'], t: onBeat(6), z: [-50, -15] },
};
export const CLIMAX_CODES = Object.values(ZONES).flatMap(z => z.codes);
// combinações que nunca acontecem juntas (spec §6): trabalho a quente × combustível; mergulho × carga suspensa,
// movimentação de módulos e propulsores girando
export const SIMOPS_FORBIDDEN = [['1.1', '3.1'], ['2.2', '4.1'], ['2.2', '4.3'], ['2.2', 'thrusters']];
// serviços de risco: cada um aparece com seu controle de segurança visível (spec §5)
export const RISKY = ['1.1', '1.3', '2.1', '2.2', '3.1', '3.4', '4.1', '4.2', '4.3', '5.2', '6.2'];
export const SERVICE_CODES = SERVICES.map(b => b.code);

// ---------- 4.1–4.4 movimentação (quayside.js; o guindaste do pátio segue s.crane) ----------
// 4.1 → 4.2: o guindaste de esteiras iça o guincho de convés do cais e o assenta na fundação reformada no 2.4
// (people.js › deckScene). A carga traz a própria lingada de 4 pernas até um anel mestre, que vai no gancho (1,5 m abaixo
// do moitão). O içamento é polar em torno do guindaste: giro (slew), raio (luff) e altura da carga (cabo); na descida a
// carga gira até ficar alinhada ao navio (guias de luz).
// 4.3: uma reach stacker (empilhadeira de contêiner) leva um módulo conteinerizado de 20 pés do pátio à beira do cais e o
// pousa no convés, por cima da borda falsa. Com um só guindaste, a volta do gancho vazio entre 4.2 e 4.3 exigiria 20–60 m/s.
const HALF_PI = Math.PI / 2;
export const CARGO = {
  equip: { pick: [-3, QUAY.topY, 27.5], land: shipToWorld(-32, SHIP.deckY + 0.44, 2), ringH: 3.0, size: [1.7, 1.25, 1.3] },
};
// janelas: eng = engate (anel mestre no gancho), take = recolhe a folga, up = sobe até Ht, go = giro + raio (trapézio de
// velocidade, sobreposto à subida e à descida, como faz o operador), down = desce em dois tempos (aproximação e assentamento
// lento), slack = dá folga e solta, rise = gancho sobe vazio. Tempo de cinema comprimido, mas com a carga a no máximo ~5 m/s.
export const LIFTS = {
  equip: { eng: [rel('s2.2', 3.89), rel('s4.2', 2.5)], take: [rel('s2.2', 4), rel('s2.2', 4.39)], up: [rel('s2.2', 4.39), rel('s4.1', 0.975)], go: [rel('s2.2', 4.6), rel('s4.2', 1.4)], goRamp: 1.4,
           down: [rel('s4.2', 0.2), rel('s4.2', 2)], slack: [rel('s4.2', 2), rel('s4.2', 2.5)], rise: [rel('s4.2', 2.5), rel('s4.3', 0.3)], Ht: 8.0 },
};
const CRANE_MOVES = { hookDown: [rel('s2.3', 3), rel('s2.2', 3.89)], toPick: [rel('s2.2', 0.56), rel('s2.2', 3.89)], toPark: [rel('s4.3', 0.3), rel('climax', 6.65)] };   // o gancho desce devagar antes do giro
const craneAim = (x, z) => { const dx = x - CRANE.pos[0], dz = z - CRANE.pos[2]; return { slew: Math.atan2(-dz, dx), R: Math.hypot(dx, dz) }; };
const luffOf = (R) => Math.acos((R - CRANE.footX) / CRANE.boomL);
const tipYOf = (luff) => CRANE.pos[1] + CRANE.footY + CRANE.boomL * Math.sin(luff);
const dropFor = (luff, id, baseY) => tipYOf(luff) - 1.5 - CARGO[id].ringH - baseY;
const restH = (id) => CARGO[id].size[1] + 0.06;   // anel deitado sobre o topo da carga
// pose do guindaste com a carga `id` apoiada/pendurada em (x, baseY, z); slackBy > 0 baixa o gancho (lingas frouxas)
const poseAt = (id, p, slackBy = 0) => { const a = craneAim(p[0], p[2]), luff = luffOf(a.R); return { slew: a.slew, luff, drop: dropFor(luff, id, p[1]) + slackBy, sway: 0 }; };
const blendPose = (A, B, u) => { const k = smooth(u); return { slew: lerp(A.slew, B.slew, k), luff: lerp(A.luff, B.luff, k), drop: lerp(A.drop, B.drop, k), sway: 0 }; };
// anel mestre no gancho: o moitão fica `drop` abaixo da ponta (mais o balanço) e o anel 1,5 m abaixo dele, na direção do cabo
export function hookRing(c) {
  const tip = boomSegment(c)[1], sx = Math.sin(c.slew) * (c.sway ?? 0), sz = Math.cos(c.slew) * (c.sway ?? 0), d = Math.hypot(sx, c.drop, sz), k = 1 + 1.5 / d;
  return [tip[0] + sx * k, tip[1] - c.drop * k, tip[2] + sz * k];
}
// estado de uma carga e (se ela está no gancho) a pose do guindaste
function liftAt(id, t) {
  const C = CARGO[id], L = LIFTS[id], a0 = craneAim(C.pick[0], C.pick[2]), a1 = craneAim(C.land[0], C.land[2]);
  const ryOf = (slew) => HALF_PI + (slew - a1.slew);
  if (t < L.up[0]) return { holder: 'quay', x: C.pick[0], y: C.pick[1], z: C.pick[2], ry: ryOf(a0.slew) };
  if (t >= L.down[1]) return { holder: 'deck', x: C.land[0], y: C.land[1], z: C.land[2], ry: HALF_PI };
  const u = trapezoid(t, L.go[0], L.go[1], 1, L.goRamp), slew = lerp(a0.slew, a1.slew, u), R = lerp(a0.R, a1.R, u);
  const d0 = L.down[0], d1 = L.down[1], fin = 0.4;   // aproximação até 0,4 m acima da base e assentamento lento
  const y = t < d0 ? lerp(C.pick[1], L.Ht, smooth(range(t, ...L.up)))
    : L.Ht - (L.Ht - C.land[1] - fin) * smooth(range(t, d0, d0 + 1.3)) - fin * smooth(range(t, d0 + 1.1, d1));
  const ug = range(t, L.go[0], L.go[1]), sway = 0.15 * Math.sin(Math.PI * ug) * Math.sin(2.2 * (t - L.go[0]));
  const luff = luffOf(R), drop = dropFor(luff, id, y), k = 1 + 1.5 / drop;
  const wob = 0.07 * Math.sin(1.7 * (t - L.up[0])) * (1 - smooth(range(t, d0 + 0.6, d1 - 0.15)));   // tagline: a carga oscila e as guias a alinham
  const x = CRANE.pos[0] + R * Math.cos(slew) + Math.sin(slew) * sway * k, z = CRANE.pos[2] - R * Math.sin(slew) + Math.cos(slew) * sway * k;
  return { holder: 'hook', x, y, z, ry: ryOf(slew) + wob, crane: { slew, luff, drop, sway } };
}
// carga + lingada: engatada, o anel segue o gancho (entre o repouso e a lingada esticada); solta, repousa sobre a carga
function loadAt(id, t, crane) {
  const L = liftAt(id, t), E = LIFTS[id].eng, engaged = t >= E[0] && t < E[1];
  const ring = engaged ? hookRing(crane) : [L.x, L.y + restH(id), L.z];
  if (engaged) ring[1] = Math.max(ring[1], L.y + restH(id));
  return { ...L, engaged, ring, taut: engaged && ring[1] >= L.y + CARGO[id].ringH - 0.02 };
}
export function cargoAt(t) { return { equip: loadAt('equip', t, craneAt(t)) }; }
// sinaleiros do 4.1/4.2 (tabela §9.6: "o sinaleiro faz os gestos"): o do cais comanda a pega (içar) e passa o comando ao do
// convés quando a carga deixa a área isolada; o do convés comanda o trânsito (girar), a descida (baixar) e o assentamento
// (parar). Gestos de içamento (ASME B30.5): içar = antebraço vertical, dedo em círculos; girar = braço estendido apontando;
// baixar = braço para baixo e para fora, dedo em círculos; parar = braços abertos na horizontal. Os dois entram em cena com a
// câmera debaixo d'água (2.2) e saem no corte da Maré. Pesos com 0,2 s de transição entre gestos (pose sem salto).
export const SIGNALERS = {
  show: [rel('s2.2', 2.0), rel('tide', 0.55)],
  cais: { pos: [-9.2, QUAY.topY, 36.4], ry: -2.3 },                 // fora do círculo de área isolada, de frente para a cabine do guindaste
  conves: { local: [-29.4, SHIP.deckY, 4.6], ry: Math.PI },          // convés de ré, ao lado da fundação, de frente para o cais (guindaste)
};
const SIG_WIN = (() => {
  const E = LIFTS.equip, hand = E.up[1] + 0.6;
  return { cais: { hoist: [E.take[0] - 0.2, E.up[1]], swing: [E.up[1], hand] }, conves: { swing: [hand, E.down[0]], lower: [E.down[0], E.down[1]], stop: [E.down[1], E.slack[1] + 0.3] } };
})();
export function signalAt(t) {
  const out = { w: {} };
  for (const [who, G] of Object.entries(SIG_WIN)) {
    out[who] = 'idle'; out.w[who] = {};
    for (const [g, [a, b]] of Object.entries(G)) { if (t >= a && t < b) out[who] = g; out.w[who][g] = win(t, a - 0.1, a + 0.1, b - 0.1, b + 0.1); }
  }
  return out;
}
function craneAt(t) {
  const P = CRANE.parked, parked = { slew: P.slew, luff: P.luff, drop: 14, sway: 0 };
  if (t < CRANE_MOVES.hookDown[0] || t >= CRANE_MOVES.toPark[1]) return parked;
  const E = LIFTS.equip, sl = CARGO.equip.ringH - restH('equip');
  const low = poseAt('equip', CARGO.equip.pick, sl), pick = poseAt('equip', CARGO.equip.pick);
  if (t < CRANE_MOVES.toPick[1]) { const p = blendPose(parked, low, range(t, ...CRANE_MOVES.toPick)); p.drop = lerp(parked.drop, low.drop, smooth(range(t, ...CRANE_MOVES.hookDown))); return p; }
  const land = poseAt('equip', CARGO.equip.land), slack = poseAt('equip', CARGO.equip.land, sl), free = { ...slack, drop: slack.drop - 3 };
  if (t < E.up[0]) return blendPose(low, pick, range(t, ...E.take));
  if (t < E.down[1]) return liftAt('equip', t).crane;
  if (t < E.slack[1]) return blendPose(land, slack, range(t, ...E.slack));
  if (t < CRANE_MOVES.toPark[0]) return blendPose(slack, free, range(t, ...E.rise));
  return blendPose(free, parked, range(t, ...CRANE_MOVES.toPark));
}
// 4.3 reach stacker: origem no chão, no centro do eixo dianteiro; x local para a frente (rumo +x do mundo, de frente para o
// navio). Lança articulada na traseira (pivô), telescópica; o rotator pende 1,6 m sob a cabeça da lança e o spreader trava o
// contêiner pelos cantos. A máquina chega pela faixa z = 20, para com os pneus a 1,8 m da beira e pousa o módulo no convés de
// ré a bombordo (x local do navio −20, entre a borda falsa e o guindaste de bordo).
export const STACKER = {
  z: 20, pivot: [-5.6, 4.0], hang: 1.6, carry: [3.4, 0.6], wheelR: 0.82, boom: [8.8, 15.5],
  env: { rear: -8.32, front: 1.25, halfW: 2.22 },   // envelope em planta da máquina (equipment.js: contrapeso até x −8,32, para-choque +1,25, rodado duplo ±2,22)
  cyl: { mount: [0.3, 1.75], at: [5.2, -0.55], z: 0.6, r: 0.16, body: 2.05, rod: 1.95 }, cab: { x: [-2.75, -0.85], roof: 3.67 },   // cilindros de elevação e cabine (referencial da máquina)
  box: { size: [6.06, 2.59, 2.44], land: shipToWorld(-20, SHIP.deckY, -6) },
  drive: [rel('s4.1', -0.2), rel('s4.3', 1)], from: -28, stop: -2.6, ramp: 1.6,
  raise: [rel('s4.2', 2.6), rel('s4.3', 1.2)], transit: 5.7, reach: [rel('s4.3', 0.9), rel('s4.3', 2.5)], lower: [rel('s4.3', 2.2), rel('s4.4', 0.3)],
  release: [rel('s4.4', 0.3), rel('s4.4', 0.7)], stow: [rel('s4.4', 0.8), rel('s4.4', 2.6)], back: [rel('s4.4', 1.6), rel('climax', 1.33)], backBy: 5,
};
export function stackerAt(t) {
  const S = STACKER, B = S.box, Y0 = QUAY.topY;
  const xf = S.from + (S.stop - S.from) * trapezoid(t, ...S.drive, 1, S.ramp) - S.backBy * smooth(range(t, ...S.back));
  const carry = [xf + S.carry[0], Y0 + S.carry[1]];
  // contêiner (centro em x, base em y): leva baixo, sobe acima da borda falsa, avança sobre o convés e desce em dois tempos
  const fin = 0.35, by0 = Y0 + S.carry[1];
  let cx = lerp(S.stop + S.carry[0], B.land[0], trapezoid(t, ...S.reach, 1, 0.5));
  if (t < S.reach[0]) cx = xf + S.carry[0];
  const by = t < S.lower[0] ? lerp(by0, S.transit, smooth(range(t, ...S.raise)))
    : S.transit - (S.transit - B.land[1] - fin) * smooth(range(t, S.lower[0], S.lower[0] + 0.75)) - fin * smooth(range(t, S.lower[0] + 0.6, S.lower[1]));
  const onDeck = t >= S.lower[1];
  const box = onDeck ? { holder: 'deck', x: B.land[0], y: B.land[1], z: B.land[2], ry: HALF_PI } : { holder: 'stacker', x: cx, y: by, z: S.z, ry: HALF_PI };
  // spreader: preso ao topo do contêiner até soltar; depois sobe 0,3 m e volta à posição de transporte (vazio)
  const top = [box.x, box.y + B.size[1]];
  const lift = 0.3 * smooth(range(t, ...S.release)), k = smooth(range(t, ...S.stow));
  const spr = onDeck ? [lerp(top[0], carry[0], k), lerp(top[1] + lift, carry[1] + B.size[1], k)] : top;
  const head = [spr[0], spr[1] + S.hang], piv = [xf + S.pivot[0], Y0 + S.pivot[1]];
  const dx = head[0] - piv[0], dy = head[1] - piv[1];
  return { x: xf, z: S.z, ry: 0, boom: { angle: Math.atan2(dy, dx), len: Math.hypot(dx, dy) }, spreader: [spr[0], spr[1], S.z], twist: onDeck ? 1 - smooth(range(t, S.release[0], S.release[0] + 0.15)) : 1, box };
}
// 4.4 empilhadeira: sai do galpão (portão leste abre antes), atravessa o cais e deixa o palete de sobressalentes no costado
export const FORKLIFT = { fork: 1.85, travelLift: 0.35, path: arcPath([[-60, 6], [-24, 6], [-13, 2], [SPOTS.forkliftDrop[0] - 1.85, SPOTS.forkliftDrop[2]]], [0, 14, 14, 0]), drive: [rel('s2.2', 3.6), rel('s4.4', 2)], door: [rel('s2.2', 3.15), rel('s2.2', 3.6)], lower: [rel('s4.4', 2), rel('s4.4', 2.7)], back: [rel('s4.4', 2.9), rel('climax', 0.76)] };
const forkClock = timedPath(FORKLIFT.path, ...FORKLIFT.drive, 1.8, 3, 1.2);   // empilhadeira: curvas pouco mais lentas que as retas (~5 m/s nas retas)
export function forkliftAt(t) {
  const F = FORKLIFT, P = F.path;
  let d = forkClock(t), back = 1.2 * smooth(range(t, ...F.back));
  const pose = poseOn(P, d, 0.75), ry = yawOf(pose.dx, pose.dz), c = Math.cos(ry), sn = Math.sin(ry);
  const x = pose.x - c * back, z = pose.z + sn * back;
  const lift = t < F.lower[0] ? F.travelLift * smooth(range(t, F.drive[0] - 0.8, F.drive[0])) : F.travelLift * (1 - smooth(range(t, ...F.lower)));
  const onFork = t < F.lower[1];
  const fx = pose.x + c * F.fork, fz = pose.z - sn * F.fork;   // garfos quando o palete foi deixado (sem o recuo)
  const forks = [x + c * F.fork, QUAY.topY + lift, z - sn * F.fork];
  return { x, z, ry, lift, forks, door: smooth(range(t, ...F.door)), pallet: onFork ? { on: 'fork', x: forks[0], y: forks[1], z: forks[2], ry } : { on: 'ground', x: fx, y: QUAY.topY, z: fz, ry } };
}

// ---------- 2.2 inspeção subaquática (underwater.js): bote de apoio, turco, cabo-guia, mergulhador, ROV e sonar ----------
// Tudo em coordenadas do mundo (navio atracado: popa em z ≈ 49,3; hélice de boreste em (15,4, −3,5, 45); leme de boreste
// em x 15,4, z 46,45–48,9). Bote de apoio a ré da popa, proa para o navio (−z), boreste = +x; os pontos do bote são dados
// no referencial dele e levados ao mundo com o balanço (diveBoatAt). Processos graduais (spec §9.6): o ROV sai do berço
// pelo turco (içar e girar fora do quadro, arriar no quadro), solta o gato só dentro d'água e anda sem saltos até o leme
// e a hélice; o mergulhador sai do convés do bote, desce pelo cabo-guia, encosta a mão no bordo de fuga do leme, sobe
// pelo mesmo cabo e volta a bordo pela proa; o anel de sonar varre o casco da popa para a proa.
export const UNDERWATER = { fogNear: 1.5, fogFar: 48 };   // visibilidade na água do porto
const B_ON = rel('s2.4', 0.8), B_OFF = rel('s4.1', 4.0);   // o bote sai de cena quando a câmera do 4.1 já não vê a popa (95,4–106,5 s)
export const DIVE = {
  boat: { pos: [17.0, 0, 54.6], ry: 0, window: [B_ON, B_OFF] },   // bote de apoio a ré do navio, proa para o navio (−z)
  rudder: [15.4, -2.7, 47.7], rudderTE: [15.45, -2.9, 48.92], hub: [15.4, -3.5, 45],   // alvos (mundo)
  guide: { top: [0, 0.75, -4.4], bottom: [16.3, -3.7, 49.55] },   // cabo-guia: topo no olhal de proa do bote (local), lastro (mundo)
  davit: { post: [-0.885, 0.34, -2.6], h: 2.2, arm: 0.75, swing: [rel('s2.4', 2.0), rel('s2.4', 3.1)] },   // turco a bombordo, braço gira por vante
  rov: {
    cradle: [-0.135, 0.59, -2.6], lift: 0.36,               // berço no convés (local do bote); olhal de içamento acima da origem do ROV
    hoist: [rel('s2.4', 1.55), rel('s2.4', 2.0)], lower: [rel('s2.2', 0.25), rel('s2.2', 1.25)], cable0: 1.25, cable1: 0.5, cable2: 2.34,
    path: [[13.95, -1.8, 50.2], [13.6, -2.9, 47.6]], travel: [rel('s2.2', 1.25), rel('s2.2', 3.45)],   // perto do leme, depois de frente para a hélice
    look: { rudder: [rel('s2.2', 1.6), rel('s2.2', 2.1)], hub: [rel('s2.2', 2.7), rel('s2.2', 3.05)] }, lights: [rel('s2.2', 1.25), rel('s2.2', 1.6)],
  },
  diver: { prop: 'boreste', deck: [0.45, 0.34, -3.25], water: [1.25, -0.45, -3.95] },
  scan: [
    { part: 'leme', t: [rel('s2.2', 2.15), rel('s2.2', 2.95)] }, { part: 'helice', t: [rel('s2.2', 2.95), rel('s2.2', 3.75)] },
    { part: 'caixa', t: [rel('s2.2', 3.8), rel('s2.2', 4.3)] }, { part: 'proa', t: [rel('s2.2', 4.3), rel('s2.2', 4.85)] },
  ],
  sonar: { t: [rel('s2.2', 3.4), rel('s2.2', 4.75)], x: [-46, 44] },   // anel de sonar: x local do navio, da popa para a proa
};
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vlerp = (a, b, u) => a.map((v, i) => lerp(v, b[i], u)), vlen = (a) => Math.hypot(a[0], a[1], a[2]);
// bote no instante t: posição e rotação (Euler YXZ, como o three.js); boatToWorld leva um ponto local do bote ao mundo
export function diveBoatAt(t) {
  const b = DIVE.boat;
  return { pos: [b.pos[0], 0.05 * Math.sin(1.3 * t), b.pos[2]], rot: [0.015 * Math.sin(1.1 * t), b.ry, 0.025 * Math.sin(0.9 * t + 1)] };
}
export function boatToWorld(p, t, B = diveBoatAt(t)) {
  const [rx, ry, rz] = B.rot; let [x, y, z] = p;
  [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];   // Rz
  [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];   // Rx
  [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];  // Ry
  return [x + B.pos[0], y + B.pos[1], z + B.pos[2]];
}
// turco: ângulo do braço (0 = ponta para dentro do bote, π = para fora a bombordo) e ponta do braço (local do bote)
export function davitAt(t) {
  const D = DIVE.davit, th = Math.PI * smoother(range(t, ...D.swing));
  return { angle: th, tip: [D.post[0] + D.arm * Math.cos(th), D.h, D.post[2] - D.arm * Math.sin(th)] };
}
// cabo-guia: topo preso ao olhal de proa do bote (anda com o balanço), lastro fixo; ponto do cabo na altura y
export function guideAt(t) { return { top: boatToWorld(DIVE.guide.top, t), bottom: [...DIVE.guide.bottom] }; }
const onGuide = (g, y) => { const u = clamp01((g.top[1] - y) / (g.top[1] - g.bottom[1])); return vlerp(g.top, g.bottom, u); };
// ROV no instante t: world (posição no mundo), look (alvo no mundo), part ('berco' | 'turco' | 'mergulho' | 'leme' | 'helice'),
// onBoat (no berço), hanging (pendurado no cabo do turco), lights (0–1 faróis), tip (ponta do turco no mundo, para o cabo)
export function rovAt(t) {
  const R = DIVE.rov, [b0, b1] = DIVE.boat.window, visible = t >= b0 && t < b1;
  const cableLen = t < R.hoist[1] ? lerp(R.cable0, R.cable1, smoother(range(t, ...R.hoist))) : R.cable1 + (R.cable2 - R.cable1) * trapezoid(t, ...R.lower, 1, 0.3);
  const dav = davitAt(t), tip = boatToWorld(dav.tip, t);
  const hungAt = (tt) => { const d = davitAt(tt), c = tt < R.lower[0] ? R.cable1 : R.cable2, w = boatToWorld(d.tip, tt); return [w[0], w[1] - c - R.lift, w[2]]; };
  let world, look, part, onBoat = false, hanging = false;
  if (t < R.hoist[0]) { world = boatToWorld(R.cradle, t); part = 'berco'; onBoat = true; }
  else if (t < R.lower[1]) {   // içado, girado para fora e arriado: pendurado sob a ponta do turco (balanço de pêndulo pequeno)
    const sw = 0.03 * Math.sin(2.6 * t) * smooth(range(t, R.hoist[0], R.hoist[1] + 0.3)) * (1 - 0.6 * range(t, ...R.lower));
    world = [tip[0] + sw, tip[1] - cableLen - R.lift, tip[2] + 0.6 * sw];   // no início do içamento coincide com o berço (ponta logo acima)
    part = 'turco'; hanging = true;
  } else {   // solto dentro d'água: anda do ponto de soltura até o leme e a hélice
    const P0 = hungAt(R.lower[1] - 1e-6), pts = [P0, ...R.path], L1 = vlen(vsub(pts[1], pts[0])), L2 = vlen(vsub(pts[2], pts[1]));
    const s = trapezoid(t, ...R.travel, L1 + L2, 0.5);
    world = s < L1 ? vlerp(pts[0], pts[1], s / L1) : vlerp(pts[1], pts[2], (s - L1) / L2);
    const bob = smooth(range(t, R.travel[0], R.travel[0] + 1)); world = [world[0], world[1] + 0.04 * Math.sin(1.7 * t) * bob, world[2] + 0.03 * Math.sin(0.9 * t + 1) * bob];
    part = t < DIVE.scan[0].t[0] ? 'mergulho' : t < DIVE.scan[1].t[0] ? 'leme' : 'helice';
  }
  // alvo: proa do bote enquanto preso; depois à frente no trajeto → centro do leme → cubo da hélice (só guinada: alvo na altura do ROV)
  const fwd = vadd(world, [0, 0, -2]);
  if (t < R.lower[1]) look = fwd;
  else {
    const ahead = [R.path[0][0], world[1], R.path[0][2]];   // primeiro trecho: olha para onde vai
    const a1 = smooth(range(t, ...R.look.rudder)), a2 = smooth(range(t, ...R.look.hub));
    const k0 = smooth(range(t, R.lower[1], R.lower[1] + 0.5));   // depois de soltar, gira devagar para o rumo do leme
    const tgt = vlerp(vlerp(vlerp(fwd, ahead, k0), DIVE.rudder, a1), DIVE.hub, a2);
    look = [tgt[0], world[1] + 0.25 * (tgt[1] - world[1]), tgt[2]];
  }
  const lights = smooth(range(t, ...R.lights));
  return { world, look, visible, part, onBoat, hanging, lights, tip, released: t >= R.lower[1] };
}
// mergulhador no instante t (mundo): pos = pelve (1 m acima dos pés na pessoa em pé), yaw (frente +z da pessoa girada em y),
// tilt (0 em pé, π/2 de bruços com a cabeça para a frente), hands = alvos dos pulsos no referencial da pessoa, handL/handR
// no mundo, torch (0–1 lanterna acesa), phase, inWater, inBoat
const PIV = 1.0, GRIP = { l: [0.0, 1.95, 0.27], r: [-0.06, 1.72, 0.27] }, REACH = { l: [0.2, 1.84, 0.2], r: [-0.2, 1.84, 0.2] }, REST = { l: [0.23, 0.86, 0.04], r: [-0.23, 0.86, 0.04] };
const DV = {
  stand: [B_ON, rel('s2.4', 1.0)], enter: [rel('s2.4', 1.0), rel('s2.4', 2.0)], swim: [rel('s2.4', 2.0), rel('s2.4', 2.6)],
  descend: [rel('s2.4', 2.6), rel('s2.2', 2.1)], turn: [rel('s2.2', 2.1), rel('s2.2', 2.7)], hold: [rel('s2.2', 2.7), rel('s2.2', 3.25)],
  back: [rel('s2.2', 3.25), rel('s2.2', 3.95)], ascend: [rel('s2.2', 3.95), rel('s2.2', 4.95)], climb: [rel('s2.2', 4.95), rel('s4.1', 1.05)],
  torch: [rel('s2.2', 2.5), rel('s2.2', 2.8), rel('s2.2', 3.25), rel('s2.2', 3.55)], handTop: 0.5, handLow: -1.75,
};
function personToWorld(q, pos, yaw, tilt) {   // ponto q da pessoa (pés na origem, frente +z) → mundo
  let [x, y, z] = [q[0], q[1] - PIV, q[2]];
  [y, z] = [y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)];
  [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
  return [x + pos[0], y + pos[1], z + pos[2]];
}
const YAW_WEST = -Math.PI / 2, YAW_BOW = -Math.PI;   // de frente para −x (para a câmera) no cabo; de frente para vante (−z) no leme
const posOnGuide = (g, yHand) => vsub(onGuide(g, yHand), personToWorld(GRIP.l, [0, 0, 0], YAW_WEST, 0));
const rudderPos = () => vsub(DIVE.rudderTE, personToWorld(REACH.l, [0, 0, 0], YAW_BOW, Math.PI / 2));
const along = (pts, s) => { let i = 0; while (i < pts.length - 2 && s > vlen(vsub(pts[i + 1], pts[i]))) { s -= vlen(vsub(pts[i + 1], pts[i])); i++; } const L = vlen(vsub(pts[i + 1], pts[i])) || 1; return vlerp(pts[i], pts[i + 1], Math.min(1, s / L)); };
const plen = (pts) => pts.slice(1).reduce((a, p, i) => a + vlen(vsub(p, pts[i])), 0);
export function diverAt(t) {
  const [b0, b1] = DIVE.boat.window, visible = t >= b0 && t < b1, g = guideAt(t), Dd = DIVE.diver;
  const deckPos = boatToWorld(vadd(Dd.deck, [0, PIV, 0]), t), waterPos = boatToWorld(Dd.water, t);
  const topPos = posOnGuide(g, DV.handTop), lowPos = posOnGuide(g, DV.handLow), rudPos = rudderPos();
  let pos, yaw = YAW_WEST, tilt = 0, hands = GRIP, phase, inWater = true, inBoat = false;
  const blendHands = (A, B, u) => ({ l: vlerp(A.l, B.l, u), r: vlerp(A.r, B.r, u) });
  if (t < DV.stand[1]) { pos = deckPos; yaw = Math.PI / 2; hands = REST; phase = 'convés'; inWater = false; inBoat = true; }
  else if (t < DV.enter[1]) {   // passa por cima do flutuador de boreste e entra na água
    const over = boatToWorld([0.95, 1.55, -3.6], t), pts = [deckPos, over, waterPos], s = trapezoid(t, ...DV.enter, plen(pts), 0.25);
    pos = along(pts, s); const u = smooth(range(t, ...DV.enter)); yaw = lerp(Math.PI / 2, Math.PI, u); hands = blendHands(REST, GRIP, u); phase = 'entrada'; inWater = s > plen(pts) * 0.7; inBoat = !inWater;
  } else if (t < DV.swim[1]) {   // nada pela superfície até o cabo-guia, na proa do bote
    const s = trapezoid(t, ...DV.swim, 1, 0.2); pos = vlerp(waterPos, topPos, s); yaw = lerp(Math.PI, 1.5 * Math.PI, smooth(range(t, ...DV.swim))); phase = 'superfície';
  } else if (t < DV.descend[1]) {   // desce pelo cabo, mão a mão (≈ 0,9 m/s)
    const y = DV.handTop + (DV.handLow - DV.handTop) * trapezoid(t, ...DV.descend, 1, 0.4); pos = posOnGuide(g, y); phase = 'descida';
  } else if (t < DV.hold[0]) {   // larga o cabo, deita de bruços e encosta a mão esquerda no bordo de fuga do leme
    const u = trapezoid(t, ...DV.turn, 1, 0.2), v = smooth(range(t, ...DV.turn));
    pos = vlerp(lowPos, rudPos, u); yaw = lerp(YAW_WEST, YAW_BOW, v); tilt = Math.PI / 2 * v; hands = blendHands(GRIP, REACH, v); phase = 'ao leme';
  } else if (t < DV.back[0]) { pos = rudPos; yaw = YAW_BOW; tilt = Math.PI / 2; hands = REACH; phase = 'inspeção'; }
  else if (t < DV.ascend[0]) {   // volta ao cabo e fica em pé
    const u = trapezoid(t, ...DV.back, 1, 0.15), v = smooth(range(t, ...DV.back));
    pos = vlerp(rudPos, lowPos, u); yaw = lerp(YAW_BOW, YAW_WEST, v); tilt = Math.PI / 2 * (1 - v); hands = blendHands(REACH, GRIP, v); phase = 'ao cabo';
  } else if (t < DV.ascend[1]) {   // sobe pelo cabo até a cabeça sair d'água
    const y = DV.handLow + (DV.handTop - DV.handLow) * trapezoid(t, ...DV.ascend, 1, 0.3); pos = posOnGuide(g, y); phase = 'subida';
  } else {   // sobe pela proa do bote: agarra o olhal, joelho no flutuador e pisa no convés de proa
    const knee = boatToWorld([0.18, 0.95, -3.95], t), deck2 = boatToWorld([0.15, 0.34 + PIV, -3.0], t), pts = [topPos, knee, deck2];
    const s = trapezoid(t, ...DV.climb, plen(pts), 0.25); pos = along(pts, s);
    const u = smooth(range(t, ...DV.climb)); yaw = lerp(YAW_WEST, YAW_WEST - Math.PI / 2, u); hands = blendHands(GRIP, REST, smooth(range(t, DV.climb[0] + 0.5, DV.climb[1]))); phase = s >= plen(pts) - 1e-6 ? 'a bordo' : 'saída';
    inBoat = s > plen(pts) * 0.5; inWater = !inBoat;
  }
  const handL = personToWorld(hands.l, pos, yaw, tilt), handR = personToWorld(hands.r, pos, yaw, tilt);
  const torch = win(t, ...DV.torch);
  return { visible, pos, yaw, tilt, hands, handL, handR, torch, phase, inWater, inBoat, guide: g };
}
// varredura ativa em t: { part, level } (nível sobe e desce nas pontas da janela)
export function scanAt(t) {
  const sc = DIVE.scan.find(w => t >= w.t[0] && t < w.t[1]);
  if (!sc) return { part: null, level: 0, u: 0 };
  const [a, b] = sc.t;
  return { part: sc.part, level: win(t, a, a + 0.25, b - 0.25, b), u: smooth(range(t, a + 0.1, b - 0.1)) };
}
// anel de sonar: x local do navio (popa → proa) e nível (acende e apaga nas pontas)
export function sonarAt(t) {
  const S = DIVE.sonar, [a, b] = S.t, active = t >= a && t < b;
  return { active, x: lerp(S.x[0], S.x[1], smooth(range(t, a, b))), level: active ? win(t, a, a + 0.2, b - 0.2, b) : 0 };
}
// luz por ato (spec v2 §5.2): amanhecer no Ato 1, dia nos Atos 2 a 5, hora dourada no clímax, entardecer da Prova em
// diante. Pesos ≥ 0 que somam 1; o mundo mistura os quatro HDRIs e o sol por eles.
export function lightAt(t) {
  const dawn = 1 - smooth(range(t, rel('surface', 2.5), rel('dock', 3)));
  const evening = smooth(range(t, rel('tide'), rel('s5.2')));                  // dourado → entardecer, sob a Maré e nos ensaios
  const golden = smooth(range(t, rel('s4.4', 0.5), rel('climax', 1.5))) * (1 - evening);
  const dusk = evening, day = Math.max(0, 1 - dawn - golden - dusk);
  return { dawn, day, golden, dusk };
}
// direção do sol (unitária, apontando para o sol) pelos pesos da luz: alto de dia, baixo na hora dourada, rente no
// entardecer; o azimute gira pouco (as sombras alongam)
const SUN = { dawn: [0.2, -2.35], day: [0.75, -2.35], golden: [0.17, -2.6], dusk: [0.07, -2.9] };
export function sunDirAt(s) {
  const L = s.light ?? { dawn: s.dawn, dusk: s.dusk, golden: 0, day: Math.max(0, 1 - s.dawn - s.dusk) };
  let el = 0, az = 0; for (const k in SUN) { el += L[k] * SUN[k][0]; az += L[k] * SUN[k][1]; }
  return [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
}

// ---------- câmera: chaves [t, pos, alvo, fov] em spline de Hermite no tempo; segmentos separados nos CUTS ----------
const SL = (x, y, z) => shipToWorld(x, y, z);   // chave de câmera dada no navio atracado
// chave dada no navio, com o alvo a ≥ 1,4 m na mesma linha de visada (nas macros o assunto fica perto; o alvo segue à frente dele)
const AIM = (t, pos, subj, fov, d = 1.4) => { const P = SL(...pos), Q = SL(...subj), v = Q.map((q, i) => q - P[i]), l = Math.hypot(...v); return [t, P, P.map((p, i) => p + v[i] * Math.max(1, d / l)), fov]; };
// LOOK: como AIM, em coordenadas do mundo (o laboratório do cais não anda com o navio)
const LOOK = (t, P, Q, fov, d = 1.4) => { const v = Q.map((q, i) => q - P[i]), l = Math.hypot(...v); return [t, P, P.map((p, i) => p + v[i] * Math.max(1, d / l)), fov]; };
const CAM = [
  // Ato 1 · debaixo d'água desde o início (coberto pelo preto da abertura); em 0:08 a linha do símbolo vira a superfície
  [rel('sonar'), [64, -1.6, -38], [58, -1.7, 10], 50],
  [rel('under-open'), [64, -1.6, -36], [56, -1.8, 10], 50],
  [rel('under-open', 1.633), [60, -5.5, -33], [52, 3, -14], 48],       // desce e inclina para a luz
  [rel('under-open', 3.5), [56, -9, -30], [48, 2, -22], 48],           // olhando para cima: a proa desliza sobre a janela de luz
  [rel('under-open', 5.367), [55, -8, -27], [47, 3, -26], 47],         // o costado de boreste passa por cima, contra a superfície
  [rel('under-open', 6.533), [62, -3, -20], [46, 0, -4], 46],
  [rel('surface', 0.833), [62.5, -0.5, -16], [44, 1, -2], 46],     // rompe a superfície devagar (a linha d'água atravessa o quadro)
  [rel('surface', 2.5), [63.8, 0.8, -10], [40, 2, 0], 46],    // a lente sai d'água subindo devagar (≈ 0,8 m/s, sem corte)
  [rel('dock'), [70, 10, 2], [20, 3, -2], 44],            // sobe e recua para o sul
  [rel('dock', 6.4), [58, 30, -92], [8, 2, -30], 42],            // aéreo baixo de nordeste: o navio encosta, os cabos tensionam na proa
  // cerco: mergulha até o rolo de popa do barco de resposta (primeiros flutuadores em velocidade natural)
  [rel('boom', 0.8), [6.5, 9, -67], [1.6, 0.8, -60.2], 38],      // por cima da borda: carretel, rolo, barreira e a equipe no cais
  [rel('boom', 2.2), [8.5, 7.5, -66.5], [3.6, 0.6, -59.6], 38],
  [rel('boom', 3.4), [13, 26, -68], [10, 0, -36], 44],           // sobe ao norte da proa antes de ir para o sul
  [rel('boom', 5.4), [24, 95, 6], [14, 0, 6], 48],              // zenital: o arco fecha em volta do navio, linha ciano à frente
  [rel('boom', 7.2), [22, 92, 8], [13, 0, 7], 48],
  [rel('boom', 9.4), [46, 1.2, 26], [34, 0.1, 13], 40],          // desce ao nível da água: flutuadores e saia contra o costado
  [rel('boom', 11.0), [24, 9, 84], [-2, 3, 50], 42],             // passa ao sul da popa rumo ao cais
  // Ato 2 · o cais conecta
  [rel('s3.1', 2.25), [-30, 11, 64], [-3, 3.6, 38], 42],        // 3.1 caminhão-tanque → bordo (caminhão inteiro no quadro)
  [rel('s3.1', 4.275), [-22, 7, 46], [0, 4, 29], 42],
  [rel('s3.2', 1.633), [-16, 5.2, 24], [0, 3.6, 12], 40],        // 3.2 água com medição
  [rel('s3.2', 3.267), [-14, 4.8, 19], [0, 3.6, 11], 40],
  [rel('s3.4', 1.4), [-30, 10, 8], [0, 10, -10], 44],           // 3.4 energia de terra: tela dos 4 checks no quadro e as chaminés no mesmo quadro
  [rel('s3.4', 3.6), [-28, 13, 0], [2, 12, -12], 44],
  [rel('s3.3', 0.6), [-17, 11, 31], [-2, 6, 26], 42],          // passa a leste do guindaste, sob a lança
  [rel('s3.3', 1.5), [-22, 6.5, 74], [-13, 3.2, 70], 40],         // 3.3 estação das 10 lixeiras: chega perto para o depósito do saco
  [rel('s3.3', 3.4), [-19, 4.6, 71.5], [-13, 3.3, 69.5], 38],     //     (tampa abre 1,5–2,3, saco cai 2,6, fecha 3,1–3,9)
  [rel('s3.3', 5.76), [-75, 52, 78], [0, 2, 20], 40],           // recua: os 4 fluxos como rede
  // Ato 3 · raio-X
  [rel('section', 0.9), [-48, 30, 22], [10, 5, -8], 40],          // corte de seção: o plano ciano entra pela proa (lado do cais, por fora do galpão)
  [rel('section', 2.1), [-40, 20, 10], [12, 2, 18], 38],          //   e desce acompanhando a varredura rumo à popa (a lança do guindaste e o
                                                                   //   brilho do horizonte a nordeste ficam fora do quadro)
  [rel('s1.1', 0.15), [-1.2, 6.6, 36.2], [3.0, 4.3, 40.4], 34], // 1.1 soldagem (macro, por vante: o través de popa fica atrás da cena)
  [rel('s1.1', 2.6), [-0.8, 6.3, 37.4], [3.0, 4.3, 40.2], 34],
  // no raio-X a câmera entra no casco (xray > 0,5): planos fechados de cada sistema, por dentro da rede de incêndio (x 5)
  [rel('s1.2', 0.4), [6.2, 5.4, 33.2], [11.8, 1.3, 28.6], 40], // 1.2 praça de máquinas em corte (vista explodida)
  [rel('s1.2', 3.6), [6.0, 4.4, 24.5], [11.8, 1.3, 27.5], 40],
  [rel('s1.3', 0.4), [6.2, 2.4, 14.6], [10, 1.6, 14.0], 38],   // 1.3 quadro elétrico, de frente (portas abertas vistas de quina)
  [rel('s1.3', 2.8), [6.4, 2.5, 13.6], [10, 1.5, 13.9], 38],
  // Task 11 (spec §9.6): planos próximos de cada processo gradual (navio → mundo: x = 12 + z, y, z = −x)
  [rel('s1.4', 0.35), [8.4, 2.0, 8.3], [9.19, 1.72, 9.45], 34],    // 1.4 flange: torquímetro na ordem cruzada e caneta de tinta, de lado
  [rel('s1.4', 2.2), [8.25, 2.1, 8.1], [9.2, 1.62, 9.35], 34],
  [rel('s1.4', 2.75), [7.0, 2.6, 7.6], [9.6, 1.3, 8.6], 38],       //     recua: pressão, fluido em luz e cilindro
  [rel('s6.1', 0.3), [13.2, 2.2, -4.0], [15.4, 1.5, -1.6], 42],   // 6.1 estação de mangueira e detector (passa a bombordo das bombas)
  [rel('s6.1', 1.5), [13.0, 2.4, -3.8], [15.2, 1.8, -1.4], 42],
  [rel('s6.1', 2.45), [12.6, 2.2, -4.3], [15.0, 1.5, -2.4], 44],  //     névoa do esguicho cruzando o quadro para vante
  [rel('s6.2', 0.35), [3.4, 4.5, -6.6], [9.6, 2.95, -7.3], 44],    // 6.2 tanque de través: tripé, vigia na manivela e técnico descendo (sob a borda do teto)
  [rel('s6.2', 2.7), [3.4, 4.35, -7.0], [9.5, 2.55, -7.4], 44],     //     (de través, o giro vindo do 6.1 cabe em < 3° por quadro)
  [rel('s6.3', 0.35), [2.6, 14.8, -18.5], [9.4, 13.5, -21.7], 40], // 6.3 UTA: chega por fora da sala (acima do piso técnico, y 12,82)…
  [rel('s6.3', 0.85), [6.3, 14.8, -23.6], [9.2, 13.5, -22.1], 40],  //     …e entra pela esquerda do técnico: porta, filtro velho ao carrinho e o novo à UTA à vista
  [rel('s6.3', 2.6), [6.8, 14.6, -23.0], [9.3, 13.5, -22.0], 40],
  [rel('s6.4', 0.35), [6.4, 20.9, -36.0], [9.7, 20.1, -38.1], 40], // 6.4 automação: operador, tecla e tela…
  [rel('s6.4', 2.6), [-22, 34, -16], [10, 8, -12], 42],        // …e o sinal acendendo a rede inteira de sensores
  [rel('s2.3', 0.6), [-2.4, 6.4, -15.2], [1.8, 5.4, -19.0], 38],  // 2.3 jato e primer no painel do pintor (plataforma no quadro)
  [rel('s2.3', 2.6), [-1.8, 6.3, -15.9], [1.9, 5.6, -19.1], 36],
  [rel('s2.1', 0.4), [-0.6, 6.6, -17.0], [1.4, 5.7, -19.2], 34],  // 2.1 pintura: por cima do ombro do pintor, leque e película molhada
  [rel('s2.1', 2.6), [-1.0, 6.8, -16.6], [1.2, 5.3, -19.2], 36],
  [rel('s2.4', 0.0), [-7.0, 13.0, 12.0], [5.0, 5.0, 8.0], 36],   // passagem 2.1 → 2.4 alta e por fora do costado de bombordo (antes raspava a borda)
  [rel('s2.4', 0.4), [4.2, 13.2, 40.2], [11.6, 3.5, 36.2], 34],         // 2.4 convés: fim do corte → pórtico troca a chapa → pontos,
  [rel('s2.4', 1.4), [4.8, 12.4, 39.6], [11.6, 3.5, 36.0], 32],    //     esmerilhadeira e antiderrapante com rolo (alto, por cima da carga de convés)
  [rel('s2.4', 2.7), [5.8, 11.6, 38.4], [12.2, 3.7, 33.2], 34],   //     já derivando para vante; segura o convés enquanto o bote prepara o mergulho (fora do quadro)
  [rel('s2.2', 0.05), [2.0, 7.2, 52.0], [16.5, 0.8, 50.0], 38],     // passagem 2.4 → 2.2 por cima da alheta de bombordo, já atrás do espelho de popa
  [rel('s2.2', 0.45), [9.4, 1.8, 61.2], [18.2, -0.4, 53.2], 40],    // 2.2 por bombordo e ré do bote: bandeira Alfa, auxiliar e o ROV pendurado no turco
  [rel('s2.2', 1.0), [10.2, 0.5, 59.6], [18.0, -1.2, 52.4], 42],    //     o ROV desce para a água; a câmera chega à superfície
  [rel('s2.2', 1.7), [11.0, -0.85, 58.0], [19.6, -1.4, 52.0], 44],  //     mergulha (sentido inverso ao da abertura): bote por baixo, mergulhador no cabo-guia, saia da barreira
  [rel('s2.2', 2.3), [12.4, -2.2, 55.4], [16.6, -3.0, 48.6], 44],   //     leme e hélice parados, ROV em primeiro plano com os faróis no leme
  [rel('s2.2', 3.35), [12.9, -2.6, 53.9], [15.8, -3.3, 46.6], 42],  //     mão do mergulhador no bordo de fuga, lanterna e faróis na hélice
  [rel('s2.2', 4.0), [13.2, -1.0, 54.4], [16.6, 0.3, 51.4], 44],    //     inclina para cima: o mergulhador sobe pelo cabo para a proa do bote
  [rel('s2.2', 4.75), [13.6, 0.45, 55.2], [17.0, 0.55, 51.6], 44],  //     volta à tona: proa do bote, mergulhador saindo d'água, bandeira
  [rel('s4.1', 0.35), [14.2, 1.6, 56.6], [17.0, 0.9, 51.6], 44],    //     ele agarra o olhal e sobe pela proa; a câmera parte para o içamento
  // Ato 4 · simultaneidade
  [rel('s4.1', 1.2), [-8, 14, 78], [-4, 10, 34], 42],
  [rel('s4.1', 2.7), [-36, 30, 72], [-6, 14, 30], 42],         // 4.1 içamento com área isolada (por trás do guindaste, a 12 m da torre de luz 3)
  [rel('s4.2', 0.6), [6, 24, 58], [8, 4, 36], 40],             // 4.2 instalação com guias (do alto, por ré)
  [rel('s4.2', 2.8), [12, 21.5, 49.5], [6.5, 4, 34], 40],     // segura o verde do pouso
  [rel('s4.3', 0.8), [9, 15, 39], [1.5, 5.5, 23], 40],         // 4.3 desce por ré e vira para o cais: reach stacker e módulo sobre a borda falsa
  [rel('s4.3', 2.2), [12, 10, 31], [0, 5.5, 20], 40],
  [rel('s4.4', 0.3), [11.5, 8.6, 28], [5, 4.2, 20.5], 40],     // pouso do módulo no convés
  [rel('s4.4', 1.2), [-0.2, 11, 16], [-7, 2.5, 2], 42],        // 4.4 empilhadeira chega ao costado com o palete (sobre a beira do cais, por cima da lança)
  [rel('s4.4', 2.8), [-1.2, 7.5, 8.5], [-6.5, 2.4, 2], 40],
  [rel('climax', 1.33), [-9, 17, 41], [6, 3, 8], 42],            // clímax (spec 1:44–1:52): o drone sobe pelo cais passando sob a lança do guindaste de esteiras
  [rel('climax', 3.8), [-14, 46, 86], [8, 5, 4], 40],           //   e recua pelo sul sobre o cais, sempre subindo: cais e navio lado a lado, zonas em fila
  [rel('climax', 6.27), [-28, 70, 118], [6, 6, 0], 40],          //   hora dourada com o sol baixo à esquerda (noroeste): sombras longas atravessam o cais
  [rel('tide', 0.55), [-40, 84, 140], [4, 6, -4], 38],          //   aérea alta sobre o pátio: estaleiro, cais e navio inteiros sob a barra da janela de atracação
  // Ato 7 · Prova (Task 15). 5.1: a câmera percorre o cordão do 1.1 (macro, foco no assunto) enquanto o inspetor aplica cada
  // método com a mão; no UT recua para ter o cabeçote e a tela no quadro. 5.2 e 5.4 andam com o navio (rideShip); 5.3 é no cais.
  // macro lateral pela esquerda (o lado livre: o inspetor ajoelha à direita da trinca), rente à parede e andando pelo cordão;
  // por trás do ombro, o braço passava entre a lente e o cordão (revisão visual da Task 15)
  AIM(rel('tide', 0.55), [-40.95, 4.42, -8.98], [-40.30, 4.00, -9.42], 36), // VT: lanterna rasante e calibre
  AIM(rel('s5.1', 0.5), [-40.92, 4.40, -8.98], [-40.34, 4.00, -9.42], 35),  // LP: penetrante, pano, revelador
  AIM(rel('s5.1', 2.4), [-40.86, 4.38, -9.02], [-40.38, 4.00, -9.42], 33),  // PM: yoke, tinta fluorescente sob a UV
  AIM(rel('s5.1', 3.75), [-40.95, 4.46, -8.95], [-40.52, 4.10, -9.40], 36), // UT: gel, cabeçote andando e a tela pendurada ao lado
  AIM(rel('s5.1', 4.99), [-40.92, 4.50, -8.90], [-40.52, 4.10, -9.40], 37),
  AIM(rel('s5.2', 0.2), [-41.45, 5.03, -8.24], [-37.74, 1.32, -12.87], 36),  // recua 1 m na linha do olhar e o foco corre para longe (sem girar): a macro abre antes de virar
  AIM(rel('s5.2', 0.55), [-37.5, 6.6, -8.0], [-28.95, 1.55, -9.25], 33),   // sobe pelo costado olhando os contêineres do convés (giro em passo constante)
  AIM(rel('s5.2', 0.95), [-34, 8.6, -7.0], [-22.5, 4.8, -0.8], 30),          // por cima dos contêineres, virando para o guindaste de ré
  AIM(rel('s5.2', 1.45), [-24.5, 8.2, -3.5], [-15.8, 5.0, 4.6], 24),       // 5.2 teste de carga: bolsa d'água no gancho, área isolada
  AIM(rel('s5.2', 2.6), [-23.0, 7.6, -2.4], [-15.8, 5.05, 4.6], 24),
  AIM(rel('s5.3', 0.25), [-22.8, 7.55, -2.3], [-15.8, 5.05, 4.6], 24),        // Eclipse: corte para a calibração (no cais, sem balanço)
  [rel('s5.3', 0.25), LW(-9.0, 4.3, -1.4), LW(-3.4, 3.5, 0.1), 32],             //   o laboratório visto pela testa (porta fechada, técnico na maçaneta), reach stacker à esquerda e navio ao fundo
  [rel('s5.3', 0.75), LW(-7.6, 4.05, -0.7), LW(-3.2, 3.5, 0.25), 31],             //   a porta abre para fora: a câmera fica de frente para o vão, nunca só a parede lateral
  [rel('s5.3', 1.1), LW(-5.3, 3.95, -0.15), LW(-2.9, 3.55, 0.35), 31],            //   e avança atrás do técnico quando ele já cruza o vão
  LOOK(rel('s5.3', 1.5), LW(-3.15, 3.9, 0.42), LAB.gauge, 30),                     //   pela porta até a bancada: manômetro, bomba e calibrador
  LOOK(rel('s5.3', 3.45), LW(-2.98, 3.86, 0.45), LAB.gauge, 27),
  LOOK(rel('s5.3', 3.75), LW(-2.94, 3.85, 0.46), LAB.gauge, 27),                     // Eclipse: corte para a salvatagem
  AIM(rel('s5.4', 0.25), [-14.6, 11.6, 19.2], [-5.6, 11.0, 7.6], 34),        // 5.4 Inspeção: baleeira estivada, inspetor no turco, tripulante no guincho
  AIM(rel('s5.4', 0.6), [-14.0, 11.3, 18.5], [-6.0, 10.7, 7.8], 34),          //   (por fora do costado de boreste); o tripulante levanta o freio
  AIM(rel('s5.4', 0.95), [-12.8, 5.0, 17.6], [-6.5, 0.0, 12.5], 34),          // Arriamento: a câmera desce pelo costado olhando a água; braços e
  AIM(rel('s5.4', 1.3), [-12.2, 2.5, 17.3], [-6.1, -3.6, 12.6], 34),          //   baleeira passam por cima do quadro (elipse escondida pela câmera)
  AIM(rel('s5.4', 1.45), [-11.9, 2.0, 17.15], [-5.8, -1.6, 12.6], 34),
  AIM(rel('s5.4', 1.75), [-11.6, 1.6, 17.0], [-5.0, 1.0, 12.6], 33),          //   e sobe o olhar: a baleeira já perto da água, pousando devagar
  AIM(rel('s5.4', 2.3), [-10.8, 1.4, 16.6], [-5.0, 0.9, 12.6], 31),
  AIM(rel('s5.4', 2.6), [-9.4, 2.7, 15.9], [-6.6, 2.5, 12.6], 28),            // Liberação: o patrão puxa a alavanca vermelha e os gatos soltam
  AIM(rel('s5.4', 3.1), [-9.6, 2.8, 16.1], [-6.4, 2.4, 12.7], 28),            //   (a baleeira se afasta, volta e é engatada de novo)
  AIM(rel('s5.4', 3.55), [1.0, 8.0, 19.0], [10.0, 12.0, 9.0], 32),           // Recolhimento: a baleeira começa a subir devagar e a câmera corre pelo costado
  AIM(rel('s5.4', 3.95), [6.5, 13.0, 15.0], [10.5, 12.9, 8.9], 34),           //   para vante até as balsas em casulo no trilho (o içamento rápido e o giro
                                                                               //   dos braços para dentro acontecem fora do quadro)
  // Dossiê (2:08,5–2:12): a câmera recua das balsas para o mar e sobe; o navio no cais em silhueta contra o pôr do sol,
  // desfocado (stateAt traz o alvo para 4,5 m na mesma linha do olhar), em deriva lenta enquanto os cartões entram
  [rel('dossier', 1.3), [39.5, 15.5, 9.0], [12, 9, 2], 38],
  [rel('dossier', 3.2), [39.9, 15.6, 9.5], [12, 9, 2.6], 38],
  // Partida: grua por cima da popa; o barco de resposta começa a puxar a ponta da barreira em velocidade natural
  [rel('undock', 0.6), [33, 22, 30], [16, 2, 66], 34],
  // a câmera vira para o cais e desce sobre os amarradores da popa, olhando para baixo: o barco (recolhimento rápido) e a
  // proa ficam fora do quadro; o motor parte e ela levanta o olhar ao longo do cais quando o barco já está parado na proa
  [rel('undock', 1.15), [24, 25, 45], [-1.5, 2.5, 43], 34],
  [rel('undock', 2.3), [5, 15, 66], [-0.6, 2.5, 54], 36],
  [rel('depart', 0.05), [-0.9, 8.0, 70.5], [-0.5, 2.5, 57], 38],
  [rel('depart', 0.55), [-2.4, 4.4, 72], [2, 6, 30], 40],
  [rel('depart', 2.2), [-3.4, 4.8, 73.5], [3.5, 5.5, 32], 40],   // as alças saem dos cabeços e os cabos sobem a bordo
  // grua sobe pelo cais: o navio se afasta de lado, gira a proa para o mar e sai ao pôr do sol (cartela por cima)
  [rel('sign'), [-26, 34, 92], [34, 5, 6], 40],
  [rel('sign', 4.4), [-30, 38, 96], [46, 6, -20], 40],
];
// segmentos contínuos: um corte é um tempo repetido em duas chaves seguidas
const SEGS = (() => { const out = [[]]; CAM.forEach((k, i) => { if (i && k[0] === CAM[i - 1][0]) out.push([]); out[out.length - 1].push(k); }); return out; })();
// tangente monotônica (Fritsch–Carlson, espaçamento irregular): a câmera nunca ultrapassa as chaves
// (sem mergulhar no cais nem girar além do alvo); nas pontas do segmento parte/chega do repouso
function tangent1(seg, j, get) {
  if (j === 0 || j === seg.length - 1) return 0;
  const h0 = seg[j][0] - seg[j - 1][0], h1 = seg[j + 1][0] - seg[j][0];
  const d0 = (get(seg[j]) - get(seg[j - 1])) / h0, d1 = (get(seg[j + 1]) - get(seg[j])) / h1;
  if (d0 * d1 <= 0) return 0;
  const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
  return (w0 + w1) / (w0 / d0 + w1 / d1);   // média harmônica ponderada: nunca passa de 3× a menor inclinação
}
function tangent(seg, j, c) {
  return Array.isArray(seg[j][c]) ? seg[j][c].map((_, i) => tangent1(seg, j, k => k[c][i])) : tangent1(seg, j, k => k[c]);
}
// ponto do navio parado → mesmo ponto com balanço e arfagem (como world.js põe o casco: rotação YXZ = Ry·Rx(roll)·Rz(pitch))
export function rideShip(p, ship, bob) {
  const dx = p[0] - ship.x, dz = p[2] - ship.z, cy = Math.cos(ship.ry), sy = Math.sin(ship.ry);
  const x = cy * dx - sy * dz, y = p[1], z = sy * dx + cy * dz;                       // mundo → navio
  const cz = Math.cos(bob.pitch), sz = Math.sin(bob.pitch), cx = Math.cos(bob.roll), sx = Math.sin(bob.roll);
  const x1 = cz * x - sz * y, y1 = sz * x + cz * y;                                    // arfagem (z do navio)
  const y2 = cx * y1 - sx * z, z2 = sx * y1 + cx * z;                                  // balanço (x do navio)
  return [ship.x + cy * x1 + sy * z2, y2 + bob.heave, ship.z - sy * x1 + cy * z2];    // navio → mundo
}
export const camPathAt = (t) => camAt(t);   // trajeto das chaves (antes de acompanhar o navio)
function camAt(t) {
  let seg = SEGS[0]; for (const s of SEGS) if (t >= s[0][0]) seg = s;
  let i = 0; while (i < seg.length - 2 && t > seg[i + 1][0]) i++;
  const k1 = seg[i], k2 = seg[Math.min(i + 1, seg.length - 1)];
  if (k1 === k2) return { pos: [...k1[1]], target: [...k1[2]], fov: k1[3] };
  const h = k2[0] - k1[0], u = clamp01((t - k1[0]) / h), u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  const herm = (c) => {
    const m1 = tangent(seg, i, c), m2 = tangent(seg, i + 1, c);
    if (!Array.isArray(k1[c])) return h00 * k1[c] + h10 * h * m1 + h01 * k2[c] + h11 * h * m2;
    return k1[c].map((v, d) => h00 * v + h10 * h * m1[d] + h01 * k2[c][d] + h11 * h * m2[d]);
  };
  return { pos: herm(1), target: herm(2), fov: herm(3) };
}

// ---------- navio: atraca e desatraca só com os próprios propulsores ----------
// Sequência real (spec §8): avanço paralelo ao cais → deslocamento lateral com os azimutais e o thruster de proa até as
// defensas → retinidas e cabos (proa, popa e espringues). Tempo comprimido (spec §6.5): o deslocamento lateral corre
// acelerado no plano geral; do contato com as defensas em diante tudo anda em velocidade natural (0,2 m/s, freando até parar).
// defensas: deflexão no berço e nominal (m); meia-boca do casco na faixa das defensas (y 0,1–2,4) medida no modelo por x
// local (hb0 no trecho reto, de −40 a +12; fora da tabela o casco não chega ao cais); face livre = costado no contato
const HB_BAND = [[-48, 8.87], [-46, 9.14], [-44, 9.34], [-42, 9.46], [-40, 9.5], [12, 9.5], [14, 9.49], [16, 9.4], [18, 9.25], [20, 9.04], [22, 8.79], [24, 8.48]];
export const FENDER = { berth: 0.28, rated: 0.6, hb0: 9.5, face: BERTH.x - 9.5 + 0.28 };
const hbAt = (lx) => { const B = HB_BAND; if (lx < B[0][0] || lx > B[B.length - 1][0]) return -Infinity; let i = 0; while (lx > B[i + 1][0]) i++; return lerp(B[i][1], B[i + 1][1], (lx - B[i][0]) / (B[i + 1][0] - B[i][0])); };
// deflexão (m) da defensa que está no x local lx do navio: a do trecho reto menos o quanto o casco ali é mais estreito
export const fenderDeflection = (compress, lx) => Math.max(0, compress * FENDER.rated - (FENDER.hb0 - hbAt(lx)));
export const LINE_IDS = ['lancante-proa', 'traves-proa', 'espringue-vante', 'espringue-re', 'traves-popa', 'lancante-popa'];
const LANE_X = 42, CONTACT_V = 0.2;
export const DOCK = {
  approach: [rel('sonar', 0.75), rel('surface', 3.33)],   // avanço paralelo ao cais na raia x = 42, freando até parar no través do berço
  slide: [rel('surface', 1.5), rel('dock', 5.4)],          // deslocamento lateral (começa enquanto o avanço termina; o rumo não muda)
  contact: rel('dock', 5.4),                                 // costado nas defensas, a 0,2 m/s
  settle: rel('dock', 5.4) + 2 * FENDER.berth / CONTACT_V,   // defensas comprimidas, navio parado no berço
  heave: rel('dock', 1.2),                                   // primeira retinida lançada (choreo.MOOR_T: proa, popa, espringues)
  lines: [rel('dock', 5.6), rel('dock', 8.15)],              // primeira alça sai de bordo → último cabo tenso
};
// ---------- partida (v2 Task 16; spec §8): recolher a barreira → partir o motor → largar os cabos → afastar de lado só com
// os thrusters → girar a proa para o mar e sair com propulsão própria. Tempo comprimido (§6.5): o recolhimento começa em
// velocidade natural no quadro e acelera com a câmera nos amarradores; o afastamento lateral começa a 0,6 m/s com a câmera
// no cais e acelera quando ela sobe para o plano aberto ----------
export const UNDOCK = {
  recover: [rel('undock'), rel('depart')],                          // barco de resposta recolhe a barreira no carretel
  start: rel('depart'),                                                   // partida do motor: sopro de fumaça, chaminés voltam
  release: [RELEASE_T[0].slack[0], RELEASE_T[RELEASE_T.length - 1].slack[1]],   // guinchos folgam os cabos (choreo.RELEASE_T)
  leave: [rel('depart', 1.0), DURATION],                                  // o navio se afasta de lado e sai
};
// saída: modelo de pivô na popa (o ponto S, 34 m a ré do centro, só anda de lado e para a frente; a proa abre para o mar).
// Velocidade lateral (thrusters): 0,6 m/s natural e depois o trecho comprimido; avanço (azimutais) e giro em rampas suaves.
// Integrado uma vez (dt 1/480) e lido por interpolação; aceleração ≤ 3,9 m/s², giro ≤ 0,11 rad/s
const DEP = (() => {
  const L0 = UNDOCK.leave[0], LP = 34, VS = 3.9, DEC = [rel('depart', 4.6), rel('depart', 6.2)], U = 7.2, U0 = rel('depart', 3.6), UR = 3.4, U2 = 0.6, PS = 0.4, Y = [rel('depart', 3.5), rel('depart', 8.9)];
  const lat = (t) => (0.6 * smooth(range(t, L0, L0 + 1.1)) + (VS - 0.6) * smooth(range(t, L0 + 1.0, L0 + 2.3))) * (1 - smooth(range(t, ...DEC)));
  const fwd = (t) => U * smooth(range(t, U0, U0 + UR)) + U2 * Math.max(0, t - U0 - UR);
  const psi = (t) => PS * smooth(range(t, ...Y));
  const dt = 1 / 480, n = Math.ceil((DURATION - L0) / dt) + 2, X = new Float64Array(n), Z = new Float64Array(n), P = new Float64Array(n), V = new Float64Array(n);
  let sx = BERTH.x, sz = BERTH.z + LP;
  for (let k = 0; k < n; k++) {
    const t = L0 + k * dt, th = BERTH.ry - psi(t), bx = Math.cos(th), bz = -Math.sin(th), u = fwd(t);
    X[k] = sx + LP * bx; Z[k] = sz + LP * bz; P[k] = psi(t); V[k] = u;
    const tm = t + dt / 2, thm = BERTH.ry - psi(tm), um = fwd(tm);   // ponto médio
    sx += (lat(tm) + um * Math.cos(thm)) * dt; sz += um * -Math.sin(thm) * dt;
  }
  return { L0, dt, n, X, Z, P, V, DEC };
})();
function departAt(t) {
  const f = Math.max(0, (t - DEP.L0) / DEP.dt), k = Math.min(DEP.n - 2, Math.floor(f)), w = Math.min(1, f - k);
  const g = (A) => lerp(A[k], A[k + 1], w);
  return { x: g(DEP.X), z: g(DEP.Z), ry: BERTH.ry - g(DEP.P), u: g(DEP.V) };
}
// x: raia → contato (Hermite: parte do repouso e chega às defensas a CONTACT_V) → berço (frenagem uniforme sobre as defensas)
function shipX(t) {
  const xc = BERTH.x + FENDER.berth, D = LANE_X - xc, T = DOCK.slide[1] - DOCK.slide[0], m1 = CONTACT_V * T / D;
  if (t < DOCK.contact) { const u = range(t, ...DOCK.slide), u2 = u * u, u3 = u2 * u; return LANE_X - D * (3 * u2 - 2 * u3 + (u3 - u2) * m1); }
  const k = 1 - range(t, DOCK.contact, DOCK.settle); return BERTH.x + FENDER.berth * k * k;
}
// cabos: a alça sai de bordo puxada pela retinida e chega ao cabeço (out), o guincho de bordo tensiona (tension); na
// partida o guincho folga (slack), o amarrador tira a alça do cabeço (lift: 0 → 1 quando ele a solta) e o guincho recolhe
// o cabo (haul: 0 → 1 com a alça na buzina). out cai abaixo de 0,95 só com a alça fora do cabeço
function linesAt(t) {
  return LINE_IDS.map((id, i) => {
    // a alça sai de bordo puxada pela retinida e é assentada no cabeço pelo amarrador (choreo.lineOut); o guincho só
    // tensiona depois (MOOR_T[i].t0)
    const t0 = MOOR_T[i].t0, R = RELEASE_T[i], lift = Math.min(1, liftK(i, t)), haul = haulK(i, t);
    const out = t < R.lift[0] ? clamp01(lineOut(i, t)) : clamp01(haul > 0 ? 0.94 * (1 - haul) : 1 - 0.06 * lift);
    return { id, out, tension: clamp01(smoother(range(t, t0, t0 + 1)) * (1 - smoother(range(t, ...R.slack)))), lift, haul };   // clamp: smoother passa de 1 por erro de arredondamento
  });
}
// recolhimento pelo guincho: sai da mão do amarrador já em movimento e chega à buzina freando (1 − (1 − u)²)
const haulK = (i, t) => { const u = range(t, ...RELEASE_T[i].haul); return 1 - (1 - u) * (1 - u); };
// alça do cabo i no mundo: entre a buzina e o cabeço pela fração out; na partida, nas mãos do amarrador (choreo.eyeLift) e,
// depois de jogada, pela água entre o cais e o costado até a buzina (Bézier cúbica: sai para fora e para cima, mergulha
// rente à água e sobe à buzina). world.js (cabos e retinidas) e os testes leem daqui
export function eyeWorld(i, l, ship, heave = 0) {
  const [fl, zb] = MOORING[i], F = shipToWorld(fl[0], fl[1] + heave, fl[2], ship);
  if (!(l.lift > 0)) { const B = [BOLLARD.x, BOLLARD.y, zb], k = Math.max(l.out, 0.004); return F.map((v, j) => lerp(v, B[j], k)); }
  const Q0 = eyeLift(i, l.lift);
  if (!(l.haul > 0)) return Q0;
  const s = Math.sign(-fl[0] - zb) || 1, Q1 = [Q0[0] + 0.9, Q0[1] + 0.35, Q0[2] + 0.3 * s];
  const Q2 = [Math.max(0.5, Math.min(F[0], 2.3)) - 0.3, -7.5, lerp(zb, F[2], 0.45)], h = Math.min(l.haul, 0.996), u = 1 - h;
  return [0, 1, 2].map(j => u * u * u * Q0[j] + 3 * u * u * h * Q1[j] + 3 * u * h * h * Q2[j] + h * h * h * F[j]);
}
// propulsores (0–1): ligam antes de o navio andar de lado, seguram o costado nas defensas enquanto os cabos passam e
// desligam com os cabos tensos; na saída, proa e popa empurram de lado e a popa segue empurrando para o mar
function thrustAt(t) {
  const dock = smooth(range(t, DOCK.slide[0] - 0.8, DOCK.slide[0])) * lerp(1, 0.4, smooth(range(t, DOCK.contact - 0.6, DOCK.contact + 0.4))) * (1 - smooth(range(t, DOCK.lines[1] - 0.3, DOCK.lines[1] + 0.5)));
  const out = smooth(range(t, UNDOCK.leave[0] - 0.4, UNDOCK.leave[0]));   // proa e popa empurram de lado; a proa desliga quando o navio já avança
  return { bow: Math.max(dock, out * (1 - smooth(range(t, DEP.DEC[0], DEP.DEC[1] - 0.2)))), stern: Math.max(dock, out) };
}
function shipAt(t, lines = linesAt(t)) {
  let x = shipX(t), z = BERTH.z, ry = BERTH.ry, v = 0;
  if (t < DOCK.approach[1]) { const u = range(t, ...DOCK.approach); z = 60 * (1 - u) ** 2; v = 2 * (1 - u); }   // desacelera até parar no través do berço
  else if (t >= UNDOCK.leave[0]) { const d = departAt(t); x = d.x; z = d.z; ry = d.ry; v = Math.min(1, d.u / 4); }
  const moored = lines.reduce((a, l) => a + l.tension, 0) / lines.length;
  return { x, z, ry, moored, v, thrust: thrustAt(t) };
}
// motor principal: desligado da energia de terra (0:44, quayside.POWER_CHECKS[3]) até a partida; sopro de fumaça na partida
const SHORE_POWER = rel('s3.4', 1.55);
export const mainEngineAt = (t) => (t < SHORE_POWER || t >= UNDOCK.start ? 1 : 0);
export const smokePuffAt = (t) => smooth(range(t, UNDOCK.start - 0.2, UNDOCK.start)) * Math.exp(-Math.max(0, t - UNDOCK.start) / 0.55);
// defensas: deflexão do costado sobre a face livre (0 antes do contato; 0,28/0,6 ≈ 0,47 com o navio no berço)
const fendersAt = (ship) => ({ compress: Math.min(1, Math.max(0, BERTH.x + FENDER.berth - ship.x) / FENDER.rated) });

// ---------- cerco preventivo: barco de resposta e barreira de contenção (spec v2 §7 Ato 2, §8 e §6.5) ----------
// Arco de 180° fechado no cais: superelipse (34 m para o mar, expoente 3,5) da proa (z −60, entre as defensas de −66 e
// −54) à popa (z +72, entre 66 e 78), reamostrada por comprimento de arco. Folga mínima ~8 m do casco, com o bote de
// apoio do mergulho (DIVE.boat) dentro do cerco. O barco (≈18 m) lança a barreira pela popa e anda sobre o próprio
// rastro: o rolo de popa fica `lead` m à frente da ponta e a proa, BOAT.length adiante no arco. Perto do fim a proa
// alcançaria o cais: em BOOM.hand o barco larga a ponta (vai para a espera a ré do cerco) e um tripulante puxa a ponta
// por um cabo até o olhal do cais. Tempo (§6.5): primeiros flutuadores em velocidade natural, o arco completa acelerado
// (zenital) e a câmera desce com ele pronto. Na desatracação o caminho se inverte: o barco busca a ponta, recolhe em
// marcha a ré e termina onde começou, na proa.
export const BOAT = { length: 18, beam: 5.6, lead: 1.5 };
const ARC = (() => {
  const a = 34, bb = 60, bs = 72, n = 3.5, x0 = QUAY.edgeX + 0.3, N = 1400, raw = [];
  for (let i = 0; i <= N; i++) {
    const th = Math.PI * i / N, s = Math.sin(th), c = Math.cos(th);
    raw.push([x0 + a * Math.pow(Math.max(0, s), 2 / n), BERTH.z - (c > 0 ? bb : bs) * Math.sign(c) * Math.pow(Math.abs(c), 2 / n)]);
  }
  const cum = [0]; for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  return { raw, cum, L: cum[N] };
})();
function arcAt(s) {
  s = Math.max(0, Math.min(ARC.L, s));
  let lo = 0, hi = ARC.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ARC.cum[m] <= s) lo = m; else hi = m; }
  const p = ARC.raw[lo], q = ARC.raw[hi], k = (s - ARC.cum[lo]) / Math.max(1e-9, ARC.cum[hi] - ARC.cum[lo]), tx = q[0] - p[0], tz = q[1] - p[1], l = Math.hypot(tx, tz) || 1;
  return { p: [p[0] + tx * k, p[1] + tz * k], T: [tx / l, tz / l] };
}
export const BOOM = {
  length: ARC.L,
  hand: 0.84,                                   // fração em que o barco larga a ponta (a proa ainda a ≥ 3 m das defensas)
  ends: [ARC.raw[0].slice(), ARC.raw[ARC.raw.length - 1].slice()],
  // [x, z] do extremo da proa até a fração f do arco (um ponto a cada ~step m e o último exato)
  pointsAt(f, step = 1.5) {
    const e = Math.max(0, Math.min(1, f)) * ARC.L;
    if (e <= 1e-9) return [ARC.raw[0].slice()];
    const n = Math.max(1, Math.ceil(e / step)), out = [];
    for (let i = 0; i <= n; i++) out.push(arcAt(e * i / n).p);
    return out;
  },
  at: (f) => arcAt(Math.max(0, Math.min(1, f)) * ARC.L),
};
// integral da velocidade "natural": rampa de 0,6 s até V, cruzeiro e desligamento suave em [d0, d1] (s desde o início)
const S1 = (u) => u * u * u - u * u * u * u / 2;   // ∫ smooth
function natLen(tau, V, d0, d1) {
  if (tau <= 0) return 0;
  if (tau < 0.6) return V * 0.6 * S1(tau / 0.6);
  if (tau < d0) return V * (tau - 0.3);
  if (tau < d1) { const w = (tau - d0) / (d1 - d0); return V * (d0 - 0.3 + (d1 - d0) * (w - S1(w))); }
  return V * (d0 - 0.3 + 0.5 * (d1 - d0));
}
const B0 = rel('boom'), UN = rel('undock'), S_HAND = BOOM.hand * ARC.L;
export const BOOM_T = {
  deploy: [B0, rel('boom', 7.6)], fast: [rel('boom', 2.8), rel('boom', 6.2)], hand: rel('boom', 6.2), park: [rel('boom', 6.2), rel('boom', 9.0)],
  // retomada (Task 16): o barco sai da espera durante os ensaios, devagar e longe do quadro, e espera a ponta de popa; no
  // undock o guincho puxa a ponta pelo cabo em velocidade natural (no quadro), depois acelera fora dele (a câmera desce pelo
  // lado do cais) e o barco recolhe a barreira em marcha a ré até a ponta de proa
  fetch: [rel('dossier', 0.65), rel('dossier', 1.45)], recover: [UN, rel('depart')], recFast: rel('undock', 1.15), pickup: rel('undock', 1.42),
};
const NAT_D = { V: 1.1, d0: 6.2, d1: 7.6 }, NAT_R = { V: 1.3, d0: 0.95, d1: 1.2 };
// time-lapse do lançamento (§6.5): começa com a câmera já subindo (no plano fechado do carretel, com a equipe no cais, o barco anda
// em velocidade natural) e a água acelera junto: relógio da água wt = t + (K − 1)·∫forma, com a forma em trapézio do trecho rápido
const LAPSE_K = 8, LAPSE_RAMP = 1.2;
const waterClock = (t) => t + (LAPSE_K - 1) * trapezoid(t, ...BOOM_T.fast, BOOM_T.fast[1] - BOOM_T.fast[0] - LAPSE_RAMP, LAPSE_RAMP);
const paidLen = (t) => {   // comprimento lançado (m) da ponta da proa até a ponta livre
  if (t >= BOOM_T.deploy[1]) return ARC.L;
  const nat = (u) => natLen(u - B0, NAT_D.V, NAT_D.d0, NAT_D.d1), NH = nat(BOOM_T.hand);
  return nat(t) + trapezoid(t, ...BOOM_T.fast, S_HAND - NH, LAPSE_RAMP) + trapezoid(t, BOOM_T.hand, BOOM_T.deploy[1], ARC.L - S_HAND - (nat(1e9) - NH), 0.45);
};
const leftLen = (t) => {   // comprimento ainda na água durante o recolhimento
  if (t <= UN) return ARC.L; if (t >= BOOM_T.recover[1]) return 0;
  const nat = natLen(t - UN, NAT_R.V, NAT_R.d0, NAT_R.d1), NT = natLen(1e9, NAT_R.V, NAT_R.d0, NAT_R.d1);
  return ARC.L - nat - smoothTrap(t, BOOM_T.recFast, BOOM_T.pickup, ARC.L - S_HAND - NT, 0.12) - smoothTrap(t, BOOM_T.pickup, BOOM_T.recover[1], S_HAND, 0.35);
};
// barco sobre o arco com o rolo de popa em s + lead: centro entre popa e proa, rumo da popa para a proa
function boatOnArc(s) {
  const r = arcAt(s + BOAT.lead).p, f = arcAt(s + BOAT.lead + BOAT.length).p;
  return { x: (r[0] + f[0]) / 2, z: (r[1] + f[1]) / 2, ry: yawOf(f[0] - r[0], f[1] - r[1]) };
}
const PARK = { x: 10.5, z: 86, ry: yawOf(0, 1) };   // espera a ré do cerco, paralelo ao cais (proa para o sul)
// Hermite de pose: de A (velocidade vA em m/s, rumo de A) até B parado; rumo interpolado pelo caminho mais curto
function poseHermite(A, vA, B, u, D) {
  const h00 = 2 * u ** 3 - 3 * u * u + 1, h10 = u ** 3 - 2 * u * u + u, h01 = -2 * u ** 3 + 3 * u * u;
  const dry = Math.atan2(Math.sin(B.ry - A.ry), Math.cos(B.ry - A.ry));
  return { x: h00 * A.x + h10 * vA[0] * D + h01 * B.x, z: h00 * A.z + h10 * vA[1] * D + h01 * B.z, ry: A.ry + dry * smooth(u) };
}
const HAND_POSE = boatOnArc(S_HAND), HAND_V = (() => {   // velocidade do barco no instante em que larga a ponta
  const h = 1e-3, a = boatOnArc(paidLen(BOOM_T.hand - h)), b = boatOnArc(paidLen(BOOM_T.hand));
  return [(b.x - a.x) / h, (b.z - a.z) / h];
})();
function boatPose(t) {
  if (t < BOOM_T.hand) return boatOnArc(t < B0 ? 0 : paidLen(t));
  if (t < BOOM_T.fetch[0]) { const [a, b] = BOOM_T.park; return t >= b ? PARK : poseHermite(HAND_POSE, HAND_V, PARK, range(t, a, b), b - a); }
  if (t < UN) { const [a, b] = BOOM_T.fetch; return poseHermite(PARK, [0, 0], HAND_POSE, smooth(range(t, a, b)), b - a); }
  const left = leftLen(t);
  return left >= S_HAND ? HAND_POSE : boatOnArc(left);
}
function boatAt(t) {
  const p = boatPose(t), h = 1 / 240, a = boatPose(t - h), b = boatPose(t + h);
  const speed = Math.hypot(b.x - a.x, b.z - a.z) / (2 * h);
  const active = (t >= B0 - 0.6 && t < BOOM_T.park[1]) || (t >= BOOM_T.fetch[0] - 0.6 && t < BOOM_T.recover[1] + 0.8);
  // tambor: paga a barreira no lançamento (fill 1 → 0) e, na retomada, enrola o cabo e depois a barreira inteira (fill 0 → 1)
  const paid = t < BOOM_T.hand ? (t < B0 ? 0 : paidLen(t)) : S_HAND, wound = t <= UN ? 0 : ARC.L - leftLen(t);
  const fill = t <= UN ? clamp01(1 - paid / S_HAND) : clamp01(wound / ARC.L);
  return { ...p, active, speed: speed < 1e-6 ? 0 : speed, reel: (paid - wound) / 0.9, fill };   // reel: giro do tambor (rad, raio útil 0,9 m)
}
function boomAt(t) {
  const deploy = t <= B0 ? 0 : t >= BOOM_T.deploy[1] ? 1 : Math.min(1, paidLen(t) / ARC.L);
  const recover = t <= UN ? 0 : t >= BOOM_T.recover[1] ? 1 : 1 - leftLen(t) / ARC.L;
  // linha ciano (zenital): a rota planejada inteira, da ponta lançada ao fim do arco, desenrola em 1,4 s e é ocupada pela barreira
  const guide = { head: Math.min(1, deploy + smooth(range(t, rel('boom', 2.0), rel('boom', 3.4)))), opacity: win(t, rel('boom', 2.0), rel('boom', 2.8), rel('boom', 7.4), rel('boom', 8.4)) };
  return { deploy, recover, guide, held: t < BOOM_T.hand || (t > BOOM_T.pickup && t < BOOM_T.recover[1]) };
}

// ---------- atividade dos serviços (svc), controles de segurança e fluxos ----------
const RAMP = 0.2;
const beatLevel = (t, b) => win(t, b.t0, b.t0 + 2 * RAMP, b.t1 - 2 * RAMP, b.t1);   // rampas dentro do beat: vizinhos nunca se sobrepõem
const safetyLevel = (t, b) => win(t, b.t0 - 0.8, b.t0 - 0.2, b.t1 + 0.2, b.t1 + 0.8);   // a segurança acende antes e apaga depois
const CLX = beat('climax');
const zoneOf = (code) => Object.values(ZONES).find(z => z.codes.includes(code));
const climaxLevel = (t, code) => { const z = zoneOf(code); return z ? win(t, z.t, z.t + 0.6, CLX.t1 - 0.6, CLX.t1) : 0; };
const climaxSafety = (t, code) => { const z = zoneOf(code); return z ? win(t, z.t - 0.6, z.t, CLX.t1, CLX.t1 + 0.6) : 0; };

function flowsAt(t) {
  const off = (t0) => win(t, t0, t0 + 1.2, rel('s3.3', 5.28), rel('section', 0.45));
  const clx = win(t, rel('climax', 0.38), rel('climax', 1.52), rel('climax', 7.79), rel('tide', 0.55));
  // cada fluxo só corre depois do gesto que o libera (choreo.ACT3): válvula do caminhão, válvula do hidrante, plugues + checks
  return { diesel: off(FLOW_START.diesel), water: Math.max(off(FLOW_START.water), clx), power: Math.max(off(rel('s3.4', 0.2)), clx), waste: Math.max(off(rel('s3.3', 0.2)), clx) };
}

// ---------- 5.1–5.4 inspeções e ensaios (ndt.js) ----------
// v2 Task 15 (spec §7 1:52–2:08,5, §8, §9.6): cada método no instante do resultado, sempre pela mão de alguém
// as trocas de ferramenta acontecem fora do quadro (bandejas junto dos joelhos do inspetor), entre os passos de cada método
const M5 = [rel('tide', 0.55), rel('s5.1', 0.5), rel('s5.1', 2.4), rel('s5.1', 3.75), rel('s5.2')];   // VT, LP, PM, UT
const RES5 = [rel('s5.1', 0.3), rel('s5.1', 2.25), rel('s5.1', 3.6), rel('s5.1', 4.7)];
const LEVELS = [0.2, 0.4, 0.6, 0.8, 1.0], ERRS = [0.006, -0.004, 0.008, -0.005, 0.003];   // padrão e erro do manômetro de bordo
const STROKES = [1.4, 1.82, 2.24, 2.66, 3.08].map(a => [rel('s5.3', a), rel('s5.3', a + 0.3)]);
export const INSPECT = {
  at: NDT_AT, lab: { ...LAB, door: [rel('s5.3', 0.35), rel('s5.3', 0.8)], walk: [rel('s5.3', 0.6), rel('s5.3', 1.36)] },
  show: [rel('tide', 0.55), rel('dossier', 1.4)],                                    // peças do ato Prova (fora disso nada é desenhado)
  // a câmera anda com o navio (macros sem tremer com o balanço) no 5.1/5.2 e no 5.4; no laboratório do cais, não
  ride: [[rel('tide', 0.55), rel('s5.3', 0.25)], [rel('s5.4', 0.25), rel('s5.4', 3.95)]], rideOut: rel('dossier', 0.6),
  methods: ['VT', 'LP', 'PM', 'UT'].map((key, k) => ({ key, t0: M5[k], t1: M5[k + 1], result: RES5[k] })),
  vt: { sweep: [M5[0] + 0.05, RES5[0]] },                                                  // a luz rasante anda pelo cordão até a trinca
  lp: { red: [rel('s5.1', 0.95), rel('s5.1', 1.3)], wipe: [rel('s5.1', 1.36), rel('s5.1', 1.66)], dev: [rel('s5.1', 1.9), rel('s5.1', 2.2)] },
  pm: { ink: [rel('s5.1', 2.9), rel('s5.1', 3.2)], conv: [rel('s5.1', 2.92), RES5[2]] },  // tinta fluorescente; as partículas migram onde a tinta já caiu
  ut: { gel: [rel('s5.1', 3.94), rel('s5.1', 4.2)], scan: [rel('s5.1', 4.25), rel('s5.1', 4.92)], flaw: [0.6, 0.72] },
  load: { fill: [rel('s5.2', 0.6), rel('s5.2', 2.2)], hold: [rel('s5.2', 2.2), rel('s5.2', 2.45)] },   // bolsa enche pela bomba; carga mantida
  gauge: { strokes: STROKES, levels: LEVELS, marks: STROKES.map(([, b]) => b + 0.08) },    // 5 bombadas, um ponto por patamar (o repique já assentou)
  calib: { pts: LEVELS.map((v, k) => [v, v + ERRS[k]]) },
  // salvatagem (MSC.402): Inspeção → Arriamento → Liberação → Recolhimento, saltos de tempo escondidos pela câmera. A descida
  // rápida (até slowM metros da água) acontece com a câmera olhando a água; o resto, a 2 m/s freando, já no quadro
  davit: { phases: [rel('s5.4'), rel('s5.4', 0.75), rel('s5.4', 2.3), rel('s5.4', 2.95), rel('s5.4', 4.0)], check: [rel('s5.4', 0.3), rel('s5.4', 0.6)],
    brake: [rel('s5.4', 0.55), rel('s5.4', 0.7), rel('s5.4', 2.2), rel('s5.4', 2.32)], swing: [rel('s5.4', 0.95), rel('s5.4', 1.12)],
    lower: [rel('s5.4', 1.12), rel('s5.4', 2.3)], fast: rel('s5.4', 1.3), drop: 8.39, slowM: 1.35, v0: 2.0, driftM: 0.3,
    pull: [rel('s5.4', 2.49), rel('s5.4', 2.6)], release: rel('s5.4', 2.5), tongue: [rel('s5.4', 2.56), rel('s5.4', 2.62)], drift: [rel('s5.4', 2.6), rel('s5.4', 2.82), rel('s5.4', 2.98)],
    rehook: [rel('s5.4', 2.98), rel('s5.4', 3.1)], hoist: [rel('s5.4', 3.1), rel('s5.4', 3.85)], slowUp: [0.3, 0.45], swingIn: [rel('s5.4', 3.8), rel('s5.4', 3.94)] },
};
// manômetro: a pressão (padrão) só sobe durante a bombada; o ponteiro acompanha com um repique curto que morre logo depois
function gaugeAt(t) {
  const G = INSPECT.gauge, rd = INSPECT.calib.pts.map(p => p[1]);
  let ref = 0, needle = 0, stroke = 0, pumping = false;
  for (let k = 0; k < G.strokes.length; k++) {
    const [a, b] = G.strokes[k];
    if (t < a) break;
    const u = smooth(range(t, a, b)), r0 = k ? G.levels[k - 1] : 0, n0 = k ? rd[k - 1] : 0;
    ref = lerp(r0, G.levels[k], u); needle = lerp(n0, rd[k], u);
    if (t <= b) { stroke = range(t, a, b); pumping = true; }
    else { const tau = t - b; needle += 0.012 * Math.exp(-tau / 0.045) * Math.sin(2 * Math.PI * tau / 0.12); }
  }
  return { ref, needle, stroke, pumping };
}
function lifeboatAt(t) {
  const D = INSPECT.davit, P = D.phases;
  const phase = t < P[0] || t >= P[4] ? -1 : P.findIndex((p, i) => t >= p && t < P[i + 1]);
  // descida (fração da queda total): rápida até 1 − slowM/drop (Hermite, chega com v0), depois v0 constante e freia até pousar
  const Lf = 1 - D.slowM / D.drop, Tf = D.fast - D.lower[0], Ts = D.lower[1] - D.fast;
  let down;
  if (t < D.fast) { const u = range(t, D.lower[0], D.fast), m1 = D.v0 / D.drop * Tf; down = Lf * (3 * u * u - 2 * u * u * u) + m1 * (u * u * u - u * u); }
  else { const tau = Math.min(t - D.fast, Ts), b = 2 * D.slowM / D.v0 - Ts, dd = tau < b ? D.v0 * tau : D.v0 * b + D.v0 * (tau - b) - D.v0 * (tau - b) ** 2 / (2 * (Ts - b)); down = Lf + dd / D.drop; }
  // (b: início da frenagem, v0·b + v0·(Ts − b)/2 = slowM)
  // içamento: os primeiros slowUp[0] m em slowUp[1] s devagar (à vista, ≤ 1,4 m/s), o resto depois que a câmera vira para as balsas
  const [SU, TU] = D.slowUp, h = Math.max(0, t - D.hoist[0]), Th = D.hoist[1] - D.hoist[0], s0 = SU / D.drop;
  const up = t < D.hoist[0] ? 0 : h < TU ? s0 * (h / TU) ** 2 : s0 + (1 - s0) * smoother(range(h, TU, Th));
  const lowered = t < D.lower[0] ? 0 : Math.min(1, down) * (1 - up);
  const swing = smooth(range(t, D.swing[0], D.swing[1])) * (1 - smooth(range(t, D.swingIn[0], D.swingIn[1])));
  const steps = [smooth(range(t, D.check[0], D.check[1])), smooth(range(t, D.lower[0], D.lower[1])), smooth(range(t, D.pull[0], D.drift[2] - 0.08)), smooth(range(t, D.rehook[0], D.swingIn[1] + 0.05))];
  return { phase, steps, swing, lowered, release: t >= D.release ? 1 : 0, hooked: t < D.release || t >= D.rehook[1] ? 1 : 0, rehook: range(t, D.rehook[0], D.rehook[1]),
    drift: smooth(range(t, D.drift[0], D.drift[1])) * (1 - smooth(range(t, D.drift[1], D.drift[2]))),
    tongue: smooth(range(t, D.tongue[0], D.tongue[1])) * (1 - smooth(range(t, D.rehook[0], D.rehook[1]))),
    brake: smooth(range(t, D.brake[0], D.brake[1])) * (1 - smooth(range(t, D.brake[2], D.brake[3]))), pull: smooth(range(t, D.pull[0], D.pull[1])) * (1 - smooth(range(t, D.rehook[0], D.rehook[1]))) };
}
export function inspectAt(t) {
  const P = INSPECT, sm = (a) => smoother(range(t, a[0], a[1])), MT = P.methods;
  const method = t < MT[0].t0 || t >= MT[3].t1 ? -1 : MT.findIndex(m => t >= m.t0 && t < m.t1);
  const ind = MT.map(m => smooth(range(t, m.result, m.result + 0.2)));
  const probe = sm(P.ut.scan), echo = smooth(range(probe, P.ut.flaw[0], P.ut.flaw[1])) * (1 - smooth(range(probe, 0.9, 1.0)) * 0.6);
  const lpStage = t >= MT[1].result ? 2 : t >= P.lp.dev[0] ? 1 : 0;
  const fill = sm(P.load.fill), g = gaugeAt(t), d = lifeboatAt(t), G = P.gauge;
  return {
    method, ind,
    vt: { sweep: sm(P.vt.sweep) },
    lp: { stage: lpStage, red: range(t, P.lp.red[0], P.lp.red[1]), wipe: range(t, P.lp.wipe[0], P.lp.wipe[1]), dev: range(t, P.lp.dev[0], P.lp.dev[1]) },
    pm: { ink: range(t, P.pm.ink[0], P.pm.ink[1]), conv: sm(P.pm.conv) },
    ut: { gel: range(t, P.ut.gel[0], P.ut.gel[1]), probe, echo },
    load: { fill, curve: fill, hold: sm(P.load.hold) },
    lab: { door: smooth(range(t, P.lab.door[0], P.lab.door[1])), walk: smooth(range(t, P.lab.walk[0], P.lab.walk[1])) },
    gauge: g, calib: { points: G.marks.filter(m => t >= m).length },
    davit: { phase: d.phase, steps: d.steps, swing: d.swing, drift: d.drift, hooked: d.hooked, rehook: d.rehook, brake: d.brake, pull: d.pull, tongue: d.tongue },
    lifeboat: { lowered: d.lowered }, release: d.release,
  };
}

// ---------- clímax: anéis de sonar e barra da janela de atracação (spec v2 §7, 1:44–1:52; painéis na Task 18) ----------
// um anel por serviço das zonas, na ordem das zonas (cais → popa → meia-nau → proa), um por batida desde o impacto; a âncora
// é o ponto do serviço no mundo (navio atracado). A barra se desenha do ícone de chegada ao de partida ao longo do clímax e o
// ícone de cada serviço encaixa nela quando o anel dele dispara.
const RING_AT = {
  '3.2': SPOTS.waterPoint, '3.4': SPOTS.shoreBox, '3.3': SPOTS.skips, '4.4': SPOTS.forkliftDrop,
  '4.1': shipToWorld(-32, SHIP.deckY + 4.4, 2), '4.2': shipToWorld(-32, SHIP.deckY + 0.44, 2), '1.2': SPOTS.engine,   // 4.1 gancho sobre a fundação; 4.2 a fundação
  '1.3': SPOTS.panel, '6.2': SPOTS.tank, '2.1': SPOTS.paint, '6.3': SPOTS.hvac, '6.4': SPOTS.bridge,
};
export const RINGS = CLIMAX_CODES.map((code, k) => ({ t: onBeat(k), code, anchor: [...RING_AT[code]] }));
export const BERTH_WINDOW = { t0: rel('climax', 0.1), t1: rel('climax', 7.3) };
function windowAt(t) {
  return { draw: Math.min(1, smoother(range(t, BERTH_WINDOW.t0, BERTH_WINDOW.t1))), slots: RINGS.filter(r => r.t <= t).map(r => r.code) };
}

const DOSSIER_FOCUS = 4.5;
export function stateAt(t) {
  t = Math.max(0, Math.min(DURATION, t));
  const lines = linesAt(t), ship = shipAt(t, lines), flows = flowsAt(t), moving = 1 - ship.moored;
  const bob = { roll: (0.003 + 0.01 * moving) * Math.sin(0.7 * t + 1.1), pitch: (0.0018 + 0.004 * moving) * Math.sin(0.52 * t), heave: 0.04 * Math.sin(0.61 * t) };
  const cam = camAt(t), R = INSPECT.ride, light = lightAt(t);
  const ride = t >= R[0][0] && t < R[0][1] ? 1 : t >= R[1][0] && t < INSPECT.rideOut ? 1 - smooth(range(t, R[1][1], INSPECT.rideOut)) : 0;
  if (ride > 0) for (const k of ['pos', 'target']) { const q = rideShip(cam[k], ship, bob); cam[k] = cam[k].map((v, i) => lerp(v, q[i], ride)); }
  // dossiê: o alvo vem para 4,5 m na mesma linha do olhar (navio desfocado ao fundo, sob os cartões) e volta ao assunto na
  // partida (troca de foco); a direção do olhar não muda
  const df = smooth(range(t, rel('dossier', 0.2), rel('dossier', 1.1))) * (1 - smooth(range(t, rel('dossier', 3.25), rel('undock', 0.5))));
  if (df > 0) { const v = cam.target.map((x, i) => x - cam.pos[i]), l = Math.hypot(...v), d = Math.exp(lerp(Math.log(l), Math.log(DOSSIER_FOCUS), df)); cam.target = cam.pos.map((x, i) => x + v[i] * d / l); }
  cam.focus = Math.hypot(...cam.target.map((v, i) => v - cam.pos[i]));   // foco do desfoque de profundidade (main.js)
  const SW = [rel('section', 0.15), rel('section', 2.85)];   // varredura do corte de seção
  // plano ciano no eixo do navio (x local): entra pela proa (+50,5) e sai pela popa (−50,5); antes +1e4, depois −1e4
  const xray = win(t, rel('section', 0.75), rel('section', 2.7), rel('s6.4', 2.4), rel('s2.3', 1)), sweepX = t < SW[0] ? 1e4 : t > SW[1] ? -1e4 : lerp(SECTION.bow, SECTION.stern, smoother(range(t, ...SW)));
  const svc = {}, safety = {};
  for (const b of SERVICES) {
    svc[b.code] = Math.max(beatLevel(t, b), climaxLevel(t, b.code));
    if (RISKY.includes(b.code)) safety[b.code] = Math.max(safetyLevel(t, b), climaxSafety(t, b.code));
  }
  safety['3.1'] = Math.max(safety['3.1'], win(t, rel('s3.1', -0.4), rel('s3.1', 0.2), rel('section', 0.45), rel('section', 0.9)));   // contenção e kit de emergência enquanto o diesel flui
  safety['4.1'] = Math.max(safety['4.1'], win(t, rel('s2.2', 3.67), rel('s2.2', 4), rel('s4.2', 2.4), rel('s4.3')));    // área isolada enquanto o guincho está suspenso
  safety['4.3'] = Math.max(safety['4.3'], win(t, rel('s4.2', 1.8), rel('s4.2', 2.4), rel('s4.4', 0.8), rel('s4.4', 1.4)));    // área de operação da reach stacker
  const thrusters = Math.max(ship.thrust.bow, ship.thrust.stern);   // algum propulsor ligado (SIMOPS: nada de mergulho; áudio: ronco das máquinas)
  return {
    t, act: BEATS.find(b => t >= b.t0 && t < b.t1)?.act ?? 8,
    cam,
    ship, fenders: fendersAt(ship), lines, crew: crewAt(t), truck: truckAt(t), boat: boatAt(t), boom: boomAt(t), wt: waterClock(t), crane: craneAt(t), load: (() => { const L = liftAt('equip', t); return { id: 'equip', holder: L.holder, x: L.x, y: L.y, z: L.z, ry: L.ry }; })(),
    bob,
    under: smooth(range(-cam.pos[1], -0.6, 0.6)),   // banda de 1,2 m em torno da superfície
    // fração da lente abaixo da onda (crossing.js, spec §9.4): contínua — a linha d'água atravessa o quadro na travessia
    wet: wetFraction(cam.pos, cam.target, cam.fov, waterClock(t)), crossing: crossingAt(t, crossings()),
    xray, neon: win(t, SW[0], rel('section', 0.6), rel('section', 2.55), rel('s1.1', 0.45)),                         // brilho do wireframe durante a varredura
    sweepX, sweepDir: [-1, 0, 0],                                       // o plano anda da proa para a popa (−x local)
    // corte de seção (só no navio, eixo local): a meia-casca de bombordo vira linhas onde x ≥ hullCut; hullCut = +1e4 é casco
    // inteiro. Na ida acompanha o plano; aberto de ponta a ponta até o fim do 6.4; na volta (2.3) o real reaparece da popa
    // para a proa (o plano recua) e fora disso o corte fica longe (o navio pode sair do berço sem ser cortado)
    hullCut: t < SW[0] ? 1e4 : t <= SW[1] ? sweepX : xray > 0.0005 ? lerp(SECTION.bow, SECTION.stern, xray) : 1e4,
    light, dusk: light.dusk, dawn: light.dawn,
    flows, svc, safety, thrusters, inspect: inspectAt(t), mainEngine: mainEngineAt(t), smokePuff: smokePuffAt(t),
    climax: win(t, rel('climax'), rel('climax', 1.14), rel('climax', 7.98), rel('s5.1', 0.28)), window: windowAt(t),
    seals: win(t, rel('dossier'), rel('dossier', 0.42), rel('dossier', 3.22), rel('undock', 0.57)), sign: smooth(range(t, rel('sign'), rel('sign', 0.88))),
  };
}
// janelas de travessia da superfície (lente parcialmente molhada), calculadas uma vez sobre o trajeto da câmera
let CROSS_W = null;
function crossings() {
  if (!CROSS_W) CROSS_W = crossingWindows((t) => { const c = camAt(t); return wetFraction(c.pos, c.target, c.fov, waterClock(t)); }, 0, DURATION, 60);
  return CROSS_W;
}
export const CROSSINGS = crossings();
export { arcPath, poseOn, timedPath, trapezoid };
