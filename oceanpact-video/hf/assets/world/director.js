// director.js — tudo o que aparece no 3D é função do tempo t (s). Puro, sem three.js, testável em node.
// Os tempos e textos vêm de timeline.js (fonte única). Mundo: x = leste, y = cima, z = sul.
// O cais corre ao longo de z na borda x = 0 (terra em x < 0, mar em x > 0); água em y = 0.
// Navio atracado: centro em (12, 0, 0), proa ao norte (ry = π/2), bombordo voltado para o cais.
import { DURATION, BEATS, SERVICES, CUTS, beat } from './timeline.js';
export { DURATION, CUTS };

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
const yawOf = (dx, dz) => Math.atan2(-dz, dx);   // eixo local x do veículo/navio alinhado ao deslocamento


// ---------- geometria fixa do mundo ----------
export const SHIP = { length: 98.63, beam: 21.12, keelY: -4.5, deckY: 3.41 };   // medidas do modelo (tools/colliders/parcel.json)
export const BERTH = { x: 12.0, z: 0, ry: Math.PI / 2 };                       // bombordo a 1,44 m da borda do cais (defensas)
export const QUAY = { edgeX: 0, topY: 2.5 };                                    // cais: terra em x < 0, piso a 2,5 m da água
export const TUG_BOX = { halfL: 13, halfB: 5.5, y0: -3.5, y1: 9 };              // envelope do rebocador (coordenadas locais)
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
  coat: [1.44, 4.5, -13], paint: [1.44, 7.0, -17.5],                  // 2.3, 2.1 costado de bombordo, trecho enquadrado das frentes (COAT)
  deckRepair: [10, SHIP.deckY, 34],                                   // 2.4
  bowThruster: [15.03, -2.4, -38.75], seaChest: [21.5, -1.75, 0.1], propeller: [15.4, -3.5, 45],   // 2.2: túneis, caixas de mar e hélice de boreste
  ndt: [3.8, 3.5, 34.2], loadTest: [18, 8, 40], gauge: [2.9, 4.6, 28], davit: [2, 12, -12],   // 5.1–5.4
};
// envelopes dos equipamentos do cais (quayside.js), para o teste de câmera: [[xmin,ymin,zmin],[xmax,ymax,zmax]]
// caminhão-tanque: x local de −9,35 (armário traseiro) a +9,05 (para-choque da cabine), 2,6 m de largura, 4,6 m de altura
export const TRUCK = { len: [-9.35, 9.05], halfW: 1.3, h: 4.6 };
export const QUAY_GEAR = (() => {
  const Y = QUAY.topY, [tx, , tz] = SPOTS.truck, d = SPOTS.truckDir, [sx, , sz] = SPOTS.skips, [wx, , wz] = SPOTS.waterPoint, [px, , pz] = SPOTS.shoreBox;
  const za = tz + d * TRUCK.len[0], zb = tz + d * TRUCK.len[1];
  return [
    { id: 'caminhao', box: [[tx - TRUCK.halfW, Y, Math.min(za, zb)], [tx + TRUCK.halfW, Y + TRUCK.h, Math.max(za, zb)]] },
    { id: 'cacambas', box: [[sx - 1.05, Y, sz - 8.3], [sx + 1.05, Y + 1.5, sz + 8.3]] },
    { id: 'pontoAgua', box: [[wx - 0.3, Y, wz + 0.3], [wx + 1.5, Y + 1.3, wz + 2.1]] },
    { id: 'quadroEnergia', box: [[px - 0.6, Y, pz - 1.3], [px + 0.6, Y + 2.3, pz + 1.3]] },
  ];
})();
// zonas do clímax (z ao longo do navio; o cais é x < 0)
export const ZONES = {
  quay: { codes: ['3.2', '3.4', '3.3', '4.4'], t: 99.4 },
  stern: { codes: ['4.1', '4.2'], t: 100.4, z: [15, 50] },
  mid: { codes: ['1.2', '1.3', '6.2'], t: 101.4, z: [-15, 15] },
  bow: { codes: ['2.1', '6.3', '6.4'], t: 102.4, z: [-50, -15] },
};
export const CLIMAX_CODES = Object.values(ZONES).flatMap(z => z.codes);
// combinações que nunca acontecem juntas (spec §6): trabalho a quente × combustível; mergulho × carga suspensa,
// movimentação de módulos e propulsores girando
export const SIMOPS_FORBIDDEN = [['1.1', '3.1'], ['2.2', '4.1'], ['2.2', '4.3'], ['2.2', 'thrusters']];
// serviços de risco: cada um aparece com seu controle de segurança visível (spec §5)
export const RISKY = ['1.1', '1.3', '2.1', '2.2', '3.1', '3.4', '4.1', '4.2', '4.3', '5.2', '6.2'];
export const SERVICE_CODES = SERVICES.map(b => b.code);

// ---------- 2.2 inspeção subaquática (underwater.js): bote de apoio, mergulhador, ROV e varreduras ----------
// Coordenadas locais do navio no berço (x = proa, y = cima, z = boreste), exceto o bote (mundo). O mergulhador fica com
// as mãos na ponta de uma pá da hélice de boreste (posição tirada da geometria da hélice). O ROV troca da proa para a
// popa num instante em que nenhum dos dois pontos está no quadro; bote e ROV entram e saem fora do quadro (test_underwater).
export const UNDERWATER = { fogNear: 1.5, fogFar: 48 };   // visibilidade na água do porto
export const DIVE = {
  boat: { pos: [21.5, 0, 55.5], ry: 0, window: [75.8, 87.52] },   // bote de apoio a ré do navio, proa para o navio (−z)
  diver: { prop: 'boreste' },
  rov: [
    { t: [77.6, 81.2], a: [37.9, -3.35, 4.75], b: [39.9, -3.15, 4.1], look: [38.75, -2.4, 3.03] },   // túneis de proa
    { t: [81.2, 87.0], a: [-50.8, -4.5, 0.4], b: [-49.8, -4.3, 1.0], look: [-46.2, -3.4, 3.4] },     // hélice e leme
  ],
  scan: [
    { part: 'proa', t: [79.0, 80.8] }, { part: 'caixa', t: [80.9, 82.6] },
    { part: 'leme', t: [83.3, 84.35] }, { part: 'helice', t: [84.35, 85.6] },
  ],
};
// ROV no instante t: posição e alvo (locais do navio), visível ou não; anda devagar de a para b e balança um pouco
export function rovAt(t) {
  const st = DIVE.rov.find(r => t >= r.t[0] && t < r.t[1]);
  if (!st) return { pos: [...DIVE.rov[0].a], look: [...DIVE.rov[0].look], visible: false, stop: -1 };
  const u = smooth(range(t, st.t[0], st.t[1])), bob = 0.05 * Math.sin(1.7 * t), sway = 0.04 * Math.sin(0.9 * t + 1);
  const pos = st.a.map((v, i) => lerp(v, st.b[i], u) + (i === 1 ? bob : i === 2 ? sway : 0));
  return { pos, look: [...st.look], visible: true, stop: DIVE.rov.indexOf(st) };
}
// varredura ativa em t: { part, level } (nível sobe e desce nas pontas da janela)
export function scanAt(t) {
  const sc = DIVE.scan.find(w => t >= w.t[0] && t < w.t[1]);
  if (!sc) return { part: null, level: 0, u: 0 };
  const [a, b] = sc.t;
  return { part: sc.part, level: win(t, a, a + 0.25, b - 0.25, b), u: smooth(range(t, a + 0.1, b - 0.1)) };
}
// direção do sol (unitária, apontando para o sol): amanhecer → dia → entardecer; o azimute fica (as sombras só alongam)
export function sunDirAt(s) {
  const a = s.dawn, d = s.dusk, el = lerp(lerp(0.75, 0.2, a), 0.07, d), az = lerp(-2.35, -2.9, d);
  return [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
}

// ---------- câmera: chaves [t, pos, alvo, fov] em spline de Hermite no tempo; segmentos separados nos CUTS ----------
const CAM = [
  // Ato 1 · debaixo d'água desde o início (coberto pelo preto da abertura); em 0:08 a linha do símbolo vira a superfície
  [0, [64, -1.6, -38], [58, -1.7, 10], 50],
  [8, [64, -1.6, -36], [56, -1.8, 10], 50],
  [9.4, [60, -5.5, -33], [52, 3, -14], 48],       // desce e inclina para a luz
  [11, [56, -9, -30], [48, 2, -22], 48],           // olhando para cima: a proa desliza sobre a janela de luz
  [12.6, [55, -8, -27], [47, 3, -26], 47],         // o costado de boreste passa por cima, contra a superfície
  [13.6, [62, -3, -20], [46, 0, -4], 46],
  [14.5, [62.5, -0.5, -16], [44, 1, -2], 46],     // rompe a superfície devagar (a linha d'água atravessa o quadro)
  [15.3, [63.5, 0.5, -11], [40, 2, 0], 46],
  [16.4, [70, 10, 2], [20, 3, -2], 44],            // sobe e recua para o sul
  [19.6, [36, 62, 140], [-6, 0, 0], 40],           // aéreo do estaleiro ao amanhecer; o navio encosta
  // Ato 2 · o cais conecta
  [22.0, [-30, 11, 64], [-3, 3.6, 38], 42],        // 3.1 caminhão-tanque → bordo (caminhão inteiro no quadro)
  [23.8, [-22, 7, 46], [0, 4, 29], 42],
  [25.4, [-16, 5.2, 24], [0, 3.6, 12], 40],        // 3.2 água com medição
  [26.8, [-14, 4.8, 19], [0, 3.6, 11], 40],
  [28.4, [-22, 9, 6], [4, 9, -10], 42],            // 3.4 energia de terra; as chaminés param
  [30.6, [-20, 12, -2], [6, 13, -12], 42],
  [31.5, [-17, 11, 31], [-2, 6, 26], 42],          // passa a leste do guindaste, sob a lança
  [32.4, [-34, 10, 88], [-10, 3, 70], 42],         // 3.3 resíduos segregados
  [35.8, [-75, 52, 78], [0, 2, 20], 40],           // recua: os 4 fluxos como rede
  // Ato 3 · raio-X
  [38.0, [-60, 34, 40], [10, 6, 0], 40],           // a varredura atravessa o navio
  [40.2, [-1.2, 6.6, 36.2], [3.0, 4.3, 40.4], 34], // 1.1 soldagem (macro, por vante: o través de popa fica atrás da cena)
  [43.6, [-0.8, 6.3, 37.4], [3.0, 4.3, 40.2], 34],
  // no raio-X a câmera entra no casco (xray > 0,5): planos fechados de cada sistema, por dentro da rede de incêndio (x 5)
  [44.4, [6.2, 5.4, 33.2], [11.8, 1.3, 28.6], 40], // 1.2 praça de máquinas em corte (vista explodida)
  [47.6, [6.0, 4.4, 24.5], [11.8, 1.3, 27.5], 40],
  [48.4, [6.2, 2.4, 14.6], [10, 1.6, 14.0], 38],   // 1.3 quadro elétrico, de frente (portas abertas vistas de quina)
  [50.8, [6.4, 2.5, 13.6], [10, 1.5, 13.9], 38],
  [51.6, [6.2, 2.6, 7.0], [10, 1.1, 9.0], 38],     // 1.4 hidráulica: unidade e cilindro
  [53.8, [6.0, 3.6, 8.4], [10, 1.1, 9.3], 38],   // sobe antes de sair: a passagem cruza a rede de incêndio (y 2,85)
  [54.8, [-30, 22, 18], [12, 3, 4], 42],           // 6.1 rede de incêndio, navio inteiro
  [57.6, [-32, 26, 4], [12, 4, 0], 42],
  [58.4, [3.8, 4.4, -4.2], [10, 2.8, -8.0], 38],   // 6.2 tanque em corte: técnico, vigia e ventilação (acima da rede de incêndio)
  [61.6, [4.2, 4.2, -5.6], [10, 2.7, -8.3], 38],
  [62.4, [2.6, 14.8, -18.5], [10, 12.8, -22.4], 40], // 6.3 ventilação e climatização (passa por fora da prumada de incêndio, x 6,4)
  [64.6, [3.2, 14.4, -21.0], [10, 12.9, -23.0], 40],
  [65.4, [4.5, 21.2, -35.0], [10, 20.2, -38.2], 40], // 6.4 automação: da tela de supervisão…
  [67.6, [-22, 34, -16], [10, 8, -12], 42],        // …à rede inteira de sensores
  [68.6, [-12, 6.0, -2], [1.4, 4.6, -12], 40],     // 2.3 anticorrosivo no costado (plataforma e frente do tratamento)
  [70.6, [-10, 6.0, -6], [1.4, 4.8, -14.5], 40],
  [71.6, [-2.6, 7.9, -13.0], [1.4, 7.0, -16.5], 34], // 2.1 pintura (macro da névoa, por cima do ombro do pintor)
  [73.6, [-2.2, 8.1, -17.0], [1.4, 7.0, -20.2], 34],
  [74.4, [1, 10, 42], [10, 3.4, 36], 40],          // 2.4 convés: piso → base → escada e defensa (desliza para vante)
  [75.2, [4, 10, 38], [14, 3.6, 32], 40],
  [76.0, [1, 13, 31], [13, 4.5, 23], 40],
  [77.0, [34, 7, 20], [20, 0, 4], 42],             // contorna por ré até boreste
  [77.7, [33.6, 0.6, 2], [26, -1, -24], 44],       // mergulha devagar pela linha d'água
  [78.5, [33, -0.6, -14], [26, -3, -32], 44],
  [79.6, [30, -4.5, -32], [16, -3, -44], 44],      // 2.2 túnel do propulsor de proa (parado)
  [81.4, [29, -6, -12], [22, -3.5, 0], 44],        // caixas de mar
  [83.2, [27, -6, 30], [14, -4, 44], 44],
  [84.8, [25, -4, 58], [12, -3, 48], 44],          // hélice e leme, mergulhador e ROV
  [85.7, [24.5, -0.2, 63], [10, 2, 44], 44],       // volta à superfície atrás da popa (fora d'água antes do mergulhador sair de cena)
  [86.4, [24, 0.6, 67], [8, 4, 44], 44],
  // Ato 4 · simultaneidade
  [87.6, [-8, 14, 78], [-4, 10, 34], 42],
  [89.6, [-44, 26, 64], [-6, 14, 30], 42],         // 4.1 içamento com área isolada
  [90.6, [6, 24, 58], [8, 4, 36], 40],             // 4.2 instalação com guias (do alto, por ré)
  [92.6, [12, 22, 50], [6, 4, 34], 40],
  [93.6, [14, 20, 14], [-6, 4, 26], 42],           // 4.3 skid do cais para o convés (visto de bordo, sobre a lança)
  [95.6, [10, 18, 10], [-10, 4, 22], 42],
  [96.6, [-14, 10, -12], [-40, 3, 4], 42],         // 4.4 empilhadeira sai do galpão
  [98.8, [-2, 8, -16], [-10, 3, 2], 42],
  [100.4, [-30, 30, -40], [6, 2, 4], 42],          // clímax: sobe e se afasta pelo noroeste
  [104.0, [-100, 80, -100], [8, 0, 4], 40],
  [108.0, [-150, 120, -150], [10, 0, 0], 38],
  // Ato 5 · corte por forma (esfera → ponto do ensaio) em 1:48
  [108.0, [-0.4, 6.0, 37.4], [3.8, 3.5, 34.2], 32], // 5.1 partículas magnéticas e ultrassom (macro)
  [110.8, [-0.4, 5.6, 36.4], [3.8, 3.5, 34.4], 32],
  [111.6, [-10, 12, 54], [16, 8, 38], 40],         // 5.2 teste de carga
  [113.6, [-8, 11, 50], [17, 8, 40], 40],
  [114.4, [-0.6, 5.6, 29.6], [2.9, 4.6, 28], 30],  // 5.3 calibração (macro)
  [115.6, [-0.8, 5.6, 29.2], [2.9, 4.6, 28], 30],
  [117.0, [-12, 15, -4], [2, 12, -12], 40],        // 5.4 baleeira e turco
  [118.8, [-14, 16, -8], [2, 12, -13], 40],
  [120.6, [40, 26, 110], [14, 6, 0], 40],          // selos (mundo claro por cima); a câmera vai para a partida
  [124.0, [80, 20, 112], [16, 6, -4], 40],
  [128.0, [96, 16, 86], [34, 6, -18], 40],
  [135.0, [112, 14, 52], [40, 8, -40], 38],        // o navio sai ao entardecer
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

// ---------- navio: chega pelo sul rumo norte, para no través do cais, desliza de lado; sai ao entardecer ----------
const LANE_X = 42, ARRIVE = [2, 16], SLIDE = [16, 20], UNMOOR = [124, 127.5];
function shipAt(t) {
  let x = BERTH.x, z = BERTH.z, v = 0;
  if (t < SLIDE[0]) {
    const u = range(t, ARRIVE[0], ARRIVE[1]);
    z = 150 * (1 - u) ** 2; x = LANE_X; v = 2 * (1 - u);              // desacelera até parar no través do berço
  } else if (t < UNMOOR[0]) {
    x = lerp(LANE_X, BERTH.x, smoother(range(t, SLIDE[0], SLIDE[1])));
  } else {
    x = lerp(BERTH.x, LANE_X - 2, smoother(range(t, UNMOOR[0], UNMOOR[1])));
    const d = Math.max(0, t - (UNMOOR[1] - 0.5)); z = -0.6 * d * d; v = Math.min(1, d / 6);
  }
  const moored = smooth(range(t, 19.4, 20)) * (1 - smooth(range(t, 123.4, 124)));
  return { x, z, ry: BERTH.ry, moored, v };
}
// rebocador: encosta a boreste e empurra o navio para o cais; na saída, puxa por boreste
function tugAt(t, ship) {
  const active = win(t, 13, 14.5, 21, 23) + win(t, 121, 122.5, 130, 132);
  if (t < 60) {
    const k = smoother(range(t, 13, 15.6));                              // chega do sudeste e encosta a 2/3 da popa
    const x = ship.x + SHIP.beam / 2 + 12.6 + lerp(26, 0, k), z = ship.z + lerp(70, 18, k);
    const back = smoother(range(t, 20.2, 22.6));
    return { x: x + back * 30, z: z + back * 20, ry: Math.PI, active };   // proa para o casco (oeste)
  }
  const k = smoother(range(t, 121, 123.6));
  return { x: ship.x + SHIP.beam / 2 + lerp(60, 26, k), z: ship.z + 20, ry: 0, active };   // à frente, puxando para leste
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
  const off = (t0) => win(t, t0, t0 + 1.2, 35.4, 36.6);
  const clx = win(t, 99.4, 100.6, 107.2, 108);
  return { diesel: off(20.2), water: Math.max(off(24.2), clx), power: Math.max(off(27.2), clx), waste: Math.max(off(31.2), clx) };
}

// ---------- costado (2.3 e 2.1): frentes em x local do navio (popa −49 → proa +44) ----------
// ferrugem onde x > treat; primer onde paint < x < treat; pintura nova onde x < paint. Cada frente cruza o navio rápido fora do
// enquadramento e anda devagar (no passo do pintor na plataforma) no trecho que a câmera mostra.
const easeOut = u => 1 - (1 - clamp01(u)) ** 2, easeIn = u => clamp01(u) ** 2;
export const COAT = { treat: { fast0: [68.5, 69.0], slow: [69.0, 70.6], fast1: [70.6, 71.0], x: [12, 15] },
                      paint: { fast0: [71.0, 71.6], slow: [71.6, 73.6], fast1: [73.6, 74.0], x: [15.5, 19.5] }, hull: [-50, 50] };
function frontAt(t, F) {
  const [h0, h1] = COAT.hull;
  if (t < F.fast0[0]) return -1e4;
  if (t < F.fast0[1]) return lerp(h0, F.x[0], easeOut(range(t, ...F.fast0)));
  if (t < F.slow[1]) return lerp(F.x[0], F.x[1], range(t, ...F.slow));
  if (t < F.fast1[1]) return lerp(F.x[1], h1, easeIn(range(t, ...F.fast1)));
  return 1e4;
}
export const hullCoatAt = (t) => ({ treat: frontAt(t, COAT.treat), paint: frontAt(t, COAT.paint) });

export function stateAt(t) {
  t = Math.max(0, Math.min(DURATION, t));
  const cam = camAt(t), ship = shipAt(t), tug = tugAt(t, ship), flows = flowsAt(t);
  const xray = win(t, 37, 39.6, 67.4, 69), sweepX = t < 36.2 ? -1e4 : t > 39.8 ? 1e4 : lerp(-70, 70, smoother(range(t, 36.2, 39.8)));
  const svc = {}, safety = {};
  for (const b of SERVICES) {
    svc[b.code] = Math.max(beatLevel(t, b), climaxLevel(t, b.code));
    if (RISKY.includes(b.code)) safety[b.code] = Math.max(safetyLevel(t, b), climaxSafety(t, b.code));
  }
  safety['3.1'] = Math.max(safety['3.1'], win(t, 19.6, 20.2, 36.6, 37.2));   // contenção e kit de emergência enquanto o diesel flui
  const thrusters = win(t, 15.4, 16, 19.6, 20.2) + smooth(range(t, 123.6, 124.2));
  const moving = 1 - ship.moored;
  return {
    t, act: BEATS.find(b => t >= b.t0 && t < b.t1)?.act ?? 5,
    cam,
    ship, tug, crane: { ...CRANE.parked },
    bob: { roll: (0.003 + 0.01 * moving) * Math.sin(0.7 * t + 1.1), pitch: (0.0018 + 0.004 * moving) * Math.sin(0.52 * t), heave: 0.04 * Math.sin(0.61 * t) },
    under: smooth(range(-cam.pos[1], -0.6, 0.6)),   // banda de 1,2 m em torno da superfície
    wet: smooth(range(-cam.pos[1], -0.08, 0.08)),   // câmera abaixo da superfície: troca nítida (o quadro inteiro muda ao cruzar)
    xray, neon: win(t, 36.2, 36.8, 39.4, 40.6),                         // brilho do wireframe durante a varredura
    sweepX, sweepDir: [0, 0, -1],                                       // a varredura anda da popa para a proa
    // corte do casco (só no navio): real onde d·p >= hullCut, raio-X onde d·p <= hullCut; na volta (1:07,4–1:09) o real
    // reaparece da proa para a popa, e fora do raio-X o corte fica longe (o navio pode sair do berço sem ser cortado)
    hullCut: t < 36.2 ? -1e4 : t <= 39.8 ? sweepX : xray > 0.0005 ? lerp(-70, 70, xray) : -1e4,
    dusk: smoother(range(t, 119, 129)), dawn: 1 - smooth(range(t, 24, 40)),
    hullCoat: hullCoatAt(t),
    flows, svc, safety, thrusters,
    climax: win(t, 99, 100.2, 107.4, 108.4), seals: win(t, 119, 119.6, 123.6, 124.4), sign: smooth(range(t, 130, 131)),
  };
}
export { arcPath, poseOn, timedPath, trapezoid };
