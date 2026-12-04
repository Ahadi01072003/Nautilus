// choreo.js — coreografia das pessoas e do que elas manuseiam na atracação, no cerco e no Ato 3 (spec v2 §9.6, Task 9b).
// Puro (sem three): diz, para cada instante, onde cada pessoa está, em que referencial (cais, navio, cabine do caminhão ou barco
// de resposta), para onde olha, em que pose e onde estão as mãos; e onde estão as retinidas, os mangotes, os cabos de energia,
// o saco de lixo, o pedal da lixeira, o portaló e o caminhão. crew.js desenha as pessoas; world.js, quayside.js, response.js e
// bins.js desenham os objetos lendo as mesmas funções — mão e objeto concordam por construção.
//
// Referenciais: 'quay' = mundo (x leste/mar, y cima, z sul; cais em x < 0, piso em y = 2,5); 'ship' = local do navio no berço
// (x proa, z boreste; mundo = (12 + z, y, −x)); 'truck' = local do caminhão-tanque (x para a cabine, z para a direita do
// motorista; mundo = (−7 − z, 2,5 + y, zCaminhão + x)); 'boat' = local do barco de resposta (x proa).
// Cinco tempos (§9.6): chegada → preparação → execução → resultado → saída, sempre à vista; ninguém anda mais que ~2 m/s.
import { rel } from './timeline.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const range = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (u) => u * u * (3 - 2 * u);
const smoother = (u) => u * u * u * (u * (u * 6 - 15) + 10);
const lerp = (a, b, k) => a + (b - a) * k;
const L3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const D3 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const TAU = Math.PI * 2;
const angLerp = (a, b, k) => { const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI; return a + d * k; };
const yawTo = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]);
// ponto no referencial da pessoa (x esquerda, y cima, z frente) → referencial dela (pos, ry)
const body = (pos, ry, [x, y, z]) => [pos[0] + x * Math.cos(ry) + z * Math.sin(ry), pos[1] + y, pos[2] - x * Math.sin(ry) + z * Math.cos(ry)];

// ---------- referenciais ----------
const QY = 2.5, BERTH_X = 12;
export const shipW = ([x, y, z]) => [BERTH_X + z, y, -x];        // local do navio no berço → mundo
export const shipL = ([x, y, z]) => [-z, y, x - BERTH_X];        // mundo → local do navio no berço
export const TRUCK_PARK = [-7, QY, 50.35];                       // posto do caminhão (= SPOTS.truck; test_crew confere)
const truckW = ([x, y, z], tz = TRUCK_PARK[2]) => [TRUCK_PARK[0] - z, QY + y, tz + x];
// posição de uma pessoa no cais (para comparar referenciais; navio no berço, caminhão estacionado)
export const toQuay = (c) => c.frame === 'ship' ? shipW(c.pos) : c.frame === 'truck' ? truckW(c.pos) : c.pos;

// ---------- caminho com velocidade em trapézio ----------
function poly(pts) {
  const seg = []; let L = 0;
  for (let i = 1; i < pts.length; i++) { const d = D3(pts[i - 1], pts[i]); seg.push(d); L += d; }
  const at = (s) => {
    s = Math.max(0, Math.min(L, s));
    let i = 0; while (i < seg.length - 1 && s > seg[i]) { s -= seg[i]; i++; }
    return L3(pts[i], pts[i + 1], seg[i] > 1e-9 ? s / seg[i] : 0);
  };
  return { L, at, pts };
}
// fração de distância de um trapézio de velocidade (rampas de fração a em cada ponta)
const trapU = (u, a) => {
  if (u <= 0) return 0; if (u >= 1) return 1;
  const v = 1 / (1 - a);
  if (u < a) return v * u * u / (2 * a);
  if (u > 1 - a) return 1 - v * (1 - u) ** 2 / (2 * a);
  return v * (u - a / 2);
};

// ---------- roteiro de uma pessoa ----------
// segmentos: walk (anda pelo caminho, passo de 0,8 m por ciclo), move (desloca sem ciclo de passo: subir degrau, agachar),
// stand (parada, virando para `face`), frame (troca de referencial num instante, mesma posição no cais)
const POSE1 = new Set(['kneel', 'reach', 'carry', 'point', 'crouch', 'bend', 'pedal', 'seated', 'lean']);
class Script {
  constructor(id, frame, pos, ry, extra = {}) { this.id = id; this.segs = []; this.cur = { frame, pos, ry, pose: 'idle' }; this.extra = extra; }
  _push(seg) { seg.from = { ...this.cur }; this.segs.push(seg); return this; }
  walk(t0, t1, pts, o = {}) {
    const P = poly([this.cur.pos, ...pts]);
    const end = P.pts[P.pts.length - 1], prev = P.pts[P.pts.length - 2];
    this._push({ kind: 'walk', t0, t1, P, ramp: o.ramp ?? Math.min(0.3, 0.45 / Math.max(0.5, t1 - t0)), hands: o.hands, hw: o.hw, pose: o.pose || 'walk', face: o.face });
    this.cur = { ...this.cur, pos: end, ry: o.face != null ? this._face(o.face, end) : yawTo(prev, end), pose: 'idle' };
    return this;
  }
  move(t0, t1, to, o = {}) {
    this._push({ kind: 'move', t0, t1, to, pose: o.pose || this.cur.pose, u: o.u, hands: o.hands, hw: o.hw, face: o.face, blend: o.blend, k: o.k });
    this.cur = { ...this.cur, pos: to, ry: o.face != null ? this._face(o.face, to) : this.cur.ry, pose: o.pose || this.cur.pose };
    return this;
  }
  stand(t0, t1, o = {}) {
    this._push({ kind: 'stand', t0, t1, pose: o.pose || 'idle', u: o.u, hands: o.hands, hw: o.hw, face: o.face, blend: o.blend });
    this.cur = { ...this.cur, ry: o.face != null ? this._face(o.face, this.cur.pos) : this.cur.ry, pose: o.pose || 'idle' };
    return this;
  }
  frame(t, frame, pos, ry) { this._push({ kind: 'frame', t0: t, t1: t }); this.cur = { ...this.cur, frame, pos, ry }; this.segs[this.segs.length - 1].to = { ...this.cur }; return this; }
  _face(f, pos) { return typeof f === 'number' ? f : yawTo(pos, f); }
  // pose de um segmento no instante t (nome e u)
  _pose(seg, t, s) {
    if (seg.kind === 'walk') return { name: seg.pose, u: s / 0.8 };
    const te = t - seg.t0, name = seg.pose;
    if (seg.u) return { name, u: seg.u(te, range(t, seg.t0, seg.t1)) };
    if (POSE1.has(name)) return { name, u: smooth(range(te, 0, seg.blend ?? 0.45)) };
    return { name, u: t * 0.25 };
  }
  at(t) {
    const S = this.segs;
    let i = -1; for (let k = 0; k < S.length; k++) if (S[k].t0 <= t) i = k; else break;
    if (i < 0) { const f = S.length ? S[0].from : this.cur; return { frame: f.frame, pos: f.pos, ry: f.ry, pose: { name: f.pose === 'walk' ? 'idle' : f.pose, u: POSE1.has(f.pose) ? 1 : t * 0.25 }, prev: null, w: 1, hands: null, hw: null }; }
    const seg = S[i], prevSeg = S[i - 1];
    const prevPose = prevSeg ? this._endPose(prevSeg) : { name: seg.from.pose, u: POSE1.has(seg.from.pose) ? 1 : 0 };
    if (seg.kind === 'frame') return this._hold(seg.to, t, seg.t0, prevPose);
    if (t > seg.t1) {   // segura o fim do segmento até o próximo
      const end = this._state(seg, seg.t1);
      const pose = this._endPose(seg), next = { name: pose.name, u: pose.name === 'idle' ? t * 0.25 : pose.u };
      const w = seg.kind === 'walk' ? smooth(range(t, seg.t1, seg.t1 + 0.3)) : 1;
      return { frame: end.frame, pos: end.pos, ry: end.ry, pose: next, prev: seg.kind === 'walk' ? this._pose(seg, seg.t1, seg.P.L) : null, w, hands: null, hw: null };
    }
    const st = this._state(seg, t);
    const w = smooth(range(t, seg.t0, seg.t0 + (seg.kind === 'walk' ? 0.3 : seg.blend ?? 0.45)));
    let hands = null, hw = null;
    if (seg.hands) {
      hands = seg.hands(t, range(t, seg.t0, seg.t1), st);
      const k = seg.hw ? seg.hw(t) : Math.min(smooth(range(t, seg.t0, seg.t0 + 0.35)), 1 - smooth(range(t, seg.t1 - 0.35, seg.t1)));
      hw = { l: hands.l ? k : 0, r: hands.r ? k : 0 };
    }
    return { frame: st.frame, pos: st.pos, ry: st.ry, pose: st.pose, prev: prevPose, w, hands, hw };
  }
  _endPose(seg) {
    if (seg.kind === 'walk') return { name: 'idle', u: 0 };
    if (seg.kind === 'frame') return { name: seg.from.pose === 'walk' ? 'idle' : seg.from.pose, u: 1 };
    return this._pose(seg, seg.t1, 0);
  }
  _hold(f, t, t0, prevPose) { return { frame: f.frame, pos: f.pos, ry: f.ry, pose: { name: 'idle', u: t * 0.25 }, prev: prevPose, w: smooth(range(t, t0, t0 + 0.3)), hands: null, hw: null }; }
  _state(seg, t) {
    const F = seg.from;
    if (seg.kind === 'walk') {
      const s = seg.P.L * trapU(range(t, seg.t0, seg.t1), seg.ramp);
      const pos = seg.P.at(s), a = seg.P.at(s - 0.35), b = seg.P.at(s + 0.35);
      let ry = Math.hypot(b[0] - a[0], b[2] - a[2]) > 1e-4 ? Math.atan2(b[0] - a[0], b[2] - a[2]) : F.ry;
      ry = angLerp(F.ry, ry, smooth(range(t, seg.t0, seg.t0 + 0.4)));          // vira para o caminho no começo
      if (seg.face != null) ry = angLerp(ry, this._face(seg.face, pos), smooth(range(t, seg.t1 - 0.4, seg.t1)));
      return { frame: F.frame, pos, ry, pose: this._pose(seg, t, s) };
    }
    const k = seg.k ? seg.k(t) : smooth(range(t, seg.t0, seg.t1));   // move: suavizado, ou a curva própria do segmento (k)
    const pos = seg.kind === 'move' ? L3(F.pos, seg.to, k) : F.pos;
    const ry = seg.face != null ? angLerp(F.ry, this._face(seg.face, pos), smooth(range(t, seg.t0, seg.t0 + Math.min(0.6, seg.t1 - seg.t0)))) : F.ry;
    return { frame: F.frame, pos, ry, pose: this._pose(seg, t, 0) };
  }
}

// =====================================================================================================================
// ATRACAÇÃO (dock = 14 s; costado nas defensas em 19,4; cabos tensos até 22,15)
// =====================================================================================================================
// cabos de amarração: [buzina no navio (local), z do cabeço no cais]; lançante e través de proa, espringues, través e lançante de popa
export const MOORING = [
  [[45.5, 9.6, -6.2], -64], [[42, 9.6, -8.4], -48],
  [[8, 8.9, -10.3], 16], [[-14, 5.0, -10.4], -16],
  [[-41, 5.0, -10.1], 48], [[-47, 5.0, -8.6], 64],
];
export const BOLLARD = { x: -0.95, y: 3.15, top: 3.27 };
const LINES = ['lancante-proa', 'traves-proa', 'espringue-vante', 'espringue-re', 'traves-popa', 'lancante-popa'];
const CATCHER = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
const THROWER = ['proa-1', 'proa-2', 'meio-1', 'popa-1', 'popa-2', 'coleta'];
const THROW = [15.2, 16.2, 15.4, 15.6, 15.3, 15.8];
const sgnOf = (i) => Math.sign(-MOORING[i][0][0] - MOORING[i][1]);   // de que lado do cabeço fica a buzina (em z)
// cada cabo: lança → pega (1,1 s de voo) → puxa a retinida e com ela a alça → assenta a alça no cabeço → o guincho tensiona (t0)
export const MOOR_T = LINES.map((line, i) => {
  const t0 = 20.4 + 0.15 * i, th = THROW[i], ca = th + 1.1;
  return { line, by: THROWER[i], catcher: CATCHER[i], throw: th, catch: ca, haul: [ca + 0.3, t0 - 0.75], seat: [t0 - 0.75, t0 - 0.1], t0 };
});
const STATION = MOORING.map(([, zb], i) => [-1.65, QY, zb - 0.7 * sgnOf(i)]);   // atrás do cabeço, do lado oposto à buzina
const SEATPOS = MOORING.map(([, zb], i) => [-1.45, QY, zb - 0.45 * sgnOf(i)]);
const DROP = MOORING.map(([, zb], i) => [-1.95, QY + 0.06, zb - 1.15 * sgnOf(i)]);   // onde o amarrador larga a pinha
// alça no instante em que a retinida a trouxe para perto (out = 0,85), navio no berço — alvo das mãos no assentamento
const eyeNear = (i) => L3(shipW(MOORING[i][0]), [BOLLARD.x, BOLLARD.y, MOORING[i][1]], 0.85);
export function lineOut(i, t) {
  const m = MOOR_T[i];
  return 0.85 * smoother(range(t, ...m.haul)) + 0.15 * smooth(range(t, m.seat[0] + 0.2, m.seat[1] - 0.1));
}

// mãos (no referencial da pessoa: x esquerda, y cima, z frente)
const HOLD_R = [-0.2, 1.0, 0.3], HOLD_L = [0.2, 1.0, 0.3];
export function throwHand(te) {   // te = t − instante do lançamento: segura → arma atrás → solta à frente e acima → acompanha
  const K = [[-0.7, HOLD_R], [-0.15, [-0.32, 1.55, -0.38]], [0, [-0.3, 1.78, 0.55]], [0.35, [-0.25, 1.25, 0.45]], [0.9, [-0.23, 0.86, 0.04]]];
  if (te <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (te <= K[i][0]) return L3(K[i - 1][1], K[i][1], smooth((te - K[i - 1][0]) / (K[i][0] - K[i - 1][0])));
  return K[K.length - 1][1];
}
const haulHands = (t, side) => {   // mão sobre mão: a de trás vem para a frente enquanto a da frente puxa
  const ph = t * 2.4 * TAU, s = Math.sin(ph + (side === 'r' ? 0 : Math.PI));
  return [side === 'r' ? -0.1 : 0.1, 1.12 + 0.1 * Math.cos(ph + (side === 'r' ? 0 : Math.PI)), 0.32 + 0.2 * s];
};

// =====================================================================================================================
// ATO 3 (s3.1 = 32, s3.2 = 36,5, s3.4 = 40, s3.3 = 44)
// =====================================================================================================================
export const TRUCK_T = { from: 68, drive: [0, 7.2], ramp: 2.5, door: [7.4, 8.1], down: [7.7, 10.0], close: [10.7, 11.3] };
export function truckAt(t) {
  const T = TRUCK_T, D = T.from - TRUCK_PARK[2], dur = T.drive[1] - T.drive[0], a = T.ramp / dur;
  const u = range(t, ...T.drive), z = T.from - D * trapU(u, a);
  const v = t > T.drive[0] && t < T.drive[1] ? -(D / dur) * (u < a ? u / a : u > 1 - a ? (1 - u) / a : 1) / (1 - a) : 0;
  const door = smooth(range(t, ...T.door)) * (1 - smooth(range(t, ...T.close)));
  return { z, v, door };
}
// porta do motorista (lado esquerdo, local −z): dobradiça na frente (x 8,75), 1,13 m de largura, abre até 70°
export const DOOR = { hinge: [8.75, -1.255], width: 1.13, open: 70 * Math.PI / 180 };
const doorEdge = (t) => { const a = DOOR.open * truckAt(t).door; return truckW([DOOR.hinge[0] - DOOR.width * Math.cos(a), 1.6, DOOR.hinge[1] - DOOR.width * Math.sin(a)]); };
const VALVE = [-7.0, QY + 1.1, 40.77];          // volante da válvula do meio (saída do mangote) no armário traseiro
const V_STANCE = [-7.25, QY, 40.4];             // de pé na saída do mangote, olhando para ela
const VALVE5 = [-6.4, QY + 1.1, 40.77], V5_STANCE = [-5.95, QY, 40.55];   // válvula principal (saída de boreste) e onde a5 fica, a leste do mangote
// trajetos dos mangotes e cabos (o mesmo que quayside.js desenha): do lado que paga (caminhão, hidrante, tomada de bordo)
const MZ = 30;
const DIESEL_PATH = [[-7, QY + 1.1, 40.9], [-6.1, QY + 0.22, 39.9], [-4.4, QY + 0.08, 38.3], [-2.4, QY + 0.08, lerp(38.3, MZ, 0.62)], [-0.9, QY + 0.12, MZ + 1.3], [-0.2, QY + 0.5, MZ + 0.55], [0.7, QY + 1.3, MZ + 0.2], [1.45, 4.6, MZ]];
const WO = [-2.89, 3.45, 13.71];   // saída do hidrante (quayside: waterPoint girado −45°)
const WATER_PATH = [WO, [WO[0] + 0.35, QY + 0.4, WO[2] + 0.35], [WO[0] + 0.9, QY + 0.05, WO[2] + 0.7], [-1.4, QY + 0.06, 13.4], [-0.4, QY + 0.3, 13.6], [0.7, QY + 1.2, 13.85], [1.45, 4.6, 14]];
// cabos de energia: da tomada de bordo (paga do carretel de bordo) até as três tomadas do quadro de terra (girado −0,75 rad)
const PZ = -8, BOXR = -0.75, BOX = [-9, QY, PZ];
const boxPt = ([x, y, z]) => [BOX[0] + x * Math.cos(BOXR) + z * Math.sin(BOXR), QY + y, BOX[2] - x * Math.sin(BOXR) + z * Math.cos(BOXR)];
const OUT = [Math.cos(BOXR), 0, -Math.sin(BOXR)];
const POWER_PATHS = [-0.25, 0, 0.25].map((sz, i) => {
  const s0 = boxPt([1.42, 0.6, sz]), o = (i - 1) * 0.5;
  return [[1.4, 5.75, -6 - o * 0.3], [0.7, QY + 1.8, PZ + 1.8 - o * 0.3], [-0.4, QY + 0.35, PZ + 1.4 - o * 0.4], [-2.0, QY + 0.07, PZ + 0.9 - o * 0.6],
    [lerp(s0[0] + OUT[0] * 1.1, -2.0, 0.5), QY + 0.07, PZ + 0.55 - o * 0.9], [s0[0] + OUT[0] * 1.1, QY + 0.07, s0[2] + OUT[2] * 1.1], [s0[0] + OUT[0] * 0.5, QY + 0.3, s0[2] + OUT[2] * 0.5], s0];
});
export const HOSE_PATHS = { diesel: DIESEL_PATH, water: WATER_PATH, power: POWER_PATHS };
const HP = { diesel: poly(DIESEL_PATH), water: poly(WATER_PATH), power: POWER_PATHS.map(poly) };
const sAt = (P, i) => { let s = 0; for (let k = 1; k <= i; k++) s += D3(P.pts[k - 1], P.pts[k]); return s; };   // comprimento até o vértice i

const S31 = rel('s3.1'), S32 = rel('s3.2'), S34 = rel('s3.4'), S33 = rel('s3.3');
export const ACT3 = {
  diesel: { take: [22.0, 22.7], drag: [22.7, 30.0], hand: [30.4, 31.0], couple: [31.0, 31.8], signal: [31.8, 32.2], valve: [32.2, S31 + 0.8], connect: [22.0, 22.7] },
  water: { take: [32.2, 32.6], drag: [32.6, 34.0], lift: [34.0, 34.5], couple: [34.8, 35.4], signal: [35.4, 35.8], valve: [36.1, S32 + 0.4] },
  power: { lower: [31.8, 33.2], pick: [33.2, 33.7], drag: [33.7, 38.6], plug: [38.6, 39.8] },
  waste: { gangway: [22.6, 24.0], bag: [24.45, 25.0], ladder: [25.0, 26.8], down: [26.8, 30.6], walk: [30.6, S33 + 1.4], back: [S33 + 5.2, S33 + 21.8], up: [S33 + 21.8, S33 + 26.6], aboard: S33 + 26.6, stow: [rel('dossier', 0.6), rel('dossier', 2.2)], stance: [-13.64, QY, 68.78] },
};
export const TRUCK_VALVE = { x: VALVE5[0], turns: 1.4 };   // volante que gira (quayside)
export const FLOW_START = { diesel: ACT3.diesel.valve[1], water: ACT3.water.valve[1] };
// pontos de entrega por cima da borda: quem está no cais ergue a ponta, quem está no navio a pega debruçado na borda falsa
const LIFT_D = [-0.12, QY + 1.82, MZ + 0.35], TAKE_D = [1.2, 4.78, MZ + 0.05];
const LIFT_W = [-0.12, QY + 1.82, 13.8], TAKE_W = [1.2, 4.78, 13.98];
const DRAG_D = [[-7.1, QY, 39.0], [-5.6, QY, 38.4], [-4.0, QY, 37.2], [-2.9, QY, 33.6], [-2.1, QY, 31.4], [-1.7, QY, 30.3], [-0.55, QY, 30.35]];
const DRAG_W = [[-1.75, QY, 14.05], [-1.0, QY, 13.55], [-0.55, QY, 13.62]];
const W_STANCE = [-2.25, QY, 13.55];
const P_EDGE = [-0.85, QY, -5.8], P_KNEEL = (() => { const s = boxPt([1.42, 0.6, 0]); return [s[0] + OUT[0] * 0.75, QY, s[2] + OUT[2] * 0.75]; })();
const SOCKET = boxPt([1.42, 0.6, 0]);
const DRAG_P = [[-2.0, QY, -6.3], [-4.8, QY, -6.6], P_KNEEL];

// portaló: dobradiça na alheta de bombordo (no topo da borda falsa), pousa no cais; guardado em pé
// cerco: a1 amarra a ponta de proa da barreira no cunho logo depois que o barco começa a pagar, antes do time-lapse (response.js
// desenha o cabo da ponta crescendo do conector ao cunho nesse intervalo)
export const BOOM_TIE = [rel('boom', 1.15), rel('boom', 1.85)];
export const GANGWAY = { hinge: [-46, 4.94, -10.2], land: [-51.5, QY, -13.0], len: 0 };
GANGWAY.len = D3(GANGWAY.hinge, GANGWAY.land);
export function gangwayAt(t) {   // 0 = em pé (guardado), 1 = pousado no cais
  const W = ACT3.waste;
  return smoother(range(t, ...W.gangway)) * (1 - smoother(range(t, ...W.stow)));
}
const GW_YAW = Math.atan2(GANGWAY.land[0] - GANGWAY.hinge[0], GANGWAY.land[2] - GANGWAY.hinge[2]);   // rumo de descida (local do navio)
const LADDER0 = [-45.8, 3.41, -9.5], HEAD = [GANGWAY.hinge[0] - 0.35, GANGWAY.hinge[1] + 0.08, GANGWAY.hinge[2] - 0.15];
const BAG_DECK = [-45.25, 3.97, -8.45];   // nó do saco (ele pende 0,55 m abaixo do nó)
const ROUTE_BIN = [[-4.1, QY, 59.0], [-5.5, QY, 61.3], [-14.2, QY, 66.6], ACT3.waste.stance];
// pedal da lixeira (o pé direito pisa, a tampa acompanha): bins.js e crew.js leem daqui
export const DEPOSIT = { bin: 'plastico', walk: [0, 1.4], open: [1.5, 2.3], lift: [2.0, 2.6], release: 2.62, fall: 0.28, close: [3.1, 3.9], leave: [3.9, 5.2] };
export const pedalAt = (t) => { const te = t - S33; return smooth(range(te, ...DEPOSIT.open)) * (1 - smooth(range(te, ...DEPOSIT.close))); };
const BIN_MOUTH = [-13.0, QY + 0.12 + 1.03, 68.78];

// =====================================================================================================================
// ROTEIROS
// =====================================================================================================================
const build = () => {
  const A = {};
  // ---- amarradores: caminham pela faixa de pedestres (x = −3,8) até o posto atrás do cabeço ----
  const LANE = { a1: [[-3.8, -50.5], 3.0], a2: [[-3.8, -36], 4.0], a3: [[-2.2, 4], 5.0], a4: [[-3.8, -4], 5.0], a5: [[-3.8, 36.5], 5.0], a6: [[-3.8, 52.5], 4.0] };
  CATCHER.forEach((id, i) => {
    const [[x0, z0], tw] = LANE[id], st = STATION[i], m = MOOR_T[i], zb = MOORING[i][1], bol = [BOLLARD.x, BOLLARD.y, zb];
    const fair = shipW(MOORING[i][0]), lx = id === 'a3' ? -2.2 : -3.8;
    const S = new Script(id, 'quay', [x0, QY, z0], Math.sign(st[2] - z0) > 0 ? 0 : Math.PI);
    S.walk(tw, 14.0, [[lx, QY, st[2] - 0.9 * Math.sign(st[2] - z0)], st], { face: [fair[0], QY, fair[2]] });
    // espera de frente para o navio; pega a pinha com os braços erguidos
    S.stand(14.0, m.catch - 0.55, { face: [fair[0], QY, fair[2]] });
    S.stand(m.catch - 0.55, m.catch + 0.3, { pose: 'reach', face: [fair[0], QY, fair[2]], blend: 0.4 });
    S.stand(m.catch + 0.3, m.haul[1], { pose: 'haul', face: [fair[0], QY, fair[2]], blend: 0.3,
      hands: (t, u, s) => ({ r: body(s.pos, s.ry, haulHands(t, 'r')), l: body(s.pos, s.ry, haulHands(t, 'l')) }), hw: (t) => smooth(range(t, m.catch + 0.3, m.catch + 0.6)) });
    // assenta a alça: passo até o cabeço, agacha, mãos da alça ao topo do cabeço
    S.move(m.seat[0], m.seat[1], SEATPOS[i], { pose: 'crouch', face: [bol[0], QY, bol[2]], blend: 0.3,
      hands: (t, u, s) => { const e = L3(eyeNear(i), [bol[0], BOLLARD.top, bol[2]], smooth(range(t, m.seat[0] + 0.2, m.seat[1] - 0.1))); return { r: e, l: [e[0], e[1], e[2] + 0.18 * sgnOf(i)] }; },
      hw: (t) => Math.min(smooth(range(t, m.seat[0], m.seat[0] + 0.25)), 1 - smooth(range(t, m.seat[1] - 0.05, m.seat[1] + 0.25))) });
    if (id !== 'a1') S.move(m.seat[1], m.seat[1] + 0.7, [-1.85, QY, SEATPOS[i][2] - 0.3 * sgnOf(i)], { pose: 'idle', face: [fair[0], QY, fair[2]], blend: 0.6 });   // a1 segue direto para a barreira
    A[id] = S;
  });
  // depois de amarrar: a1 amarra a ponta de proa da barreira; a6 recebe o cabo da ponta de popa; a3, a4 e a5 vão ao Ato 3
  const CLEAT0 = [-0.55, QY + 0.16, -60], CLEAT1 = [-0.55, QY + 0.16, 72];
  A.a1.walk(MOOR_T[0].seat[1] + 0.05, BOOM_TIE[0] - 0.05, [[-2.0, QY, -61.6], [-1.2, QY, -60.0]], { face: [1, QY, -60] })
    .stand(BOOM_TIE[0] - 0.05, BOOM_TIE[1] + 0.4, { pose: 'crouch', face: [1, QY, -60], hands: () => ({ r: CLEAT0, l: [CLEAT0[0], CLEAT0[1], CLEAT0[2] - 0.2] }) })
    .move(BOOM_TIE[1] + 0.4, BOOM_TIE[1] + 1.1, [-1.7, QY, -59.4], { pose: 'idle', face: [6, QY, -40], blend: 0.6 });
  A.a2.stand(21.3, 22.5, { face: [6, QY, -48] });
  const PULL_CATCH = [-1.0, QY + 1.8, 73.2];
  A.a6.walk(21.8, 26.8, [[-2.2, QY, 69.0], [-1.25, QY, 73.2]], { face: [8, QY, 78] })
    .stand(27.6, 28.2, { pose: 'reach', face: [8, QY, 76], blend: 0.4 })
    .stand(28.2, 29.6, { pose: 'haul', face: [6, QY, 68], blend: 0.3, hands: (t, u, s) => ({ r: body(s.pos, s.ry, haulHands(t, 'r')), l: body(s.pos, s.ry, haulHands(t, 'l')) }) })
    .move(29.6, 30.6, [-1.15, QY, 72.45], { pose: 'crouch', face: [1, QY, 72.2], hands: () => ({ r: CLEAT1, l: [CLEAT1[0], CLEAT1[1], CLEAT1[2] + 0.2] }) })
    .move(30.6, 31.3, [-1.6, QY, 73.3], { pose: 'idle', face: [8, QY, 70], blend: 0.6 });
  // a3: hidrante (3.2) — puxa a ponta do mangote até a borda, ergue, volta e abre a válvula
  const D = ACT3.diesel, Wt = ACT3.water, Pw = ACT3.power, Ws = ACT3.waste;
  A.a3.walk(21.4, 24.4, [[-2.0, QY, 15.0], W_STANCE], { face: WO })
    .stand(Wt.take[0], Wt.take[1], { pose: 'bend', face: WO, hands: () => ({ r: [WO[0] + 0.12, WO[1] - 0.02, WO[2] + 0.1], l: [WO[0] + 0.05, WO[1], WO[2] + 0.2] }), hw: (t) => smooth(range(t, Wt.take[0], Wt.take[0] + 0.3)) })
    .walk(Wt.drag[0], Wt.drag[1], DRAG_W, { face: [3, QY, 13.7], hands: (t, u, s) => ({ r: body(s.pos, s.ry, [-0.24, 0.84, -0.12]) }), hw: () => 1 })
    .stand(Wt.lift[0], Wt.couple[0], { pose: 'reach', face: [3, QY, 13.8], blend: 0.35, hands: (t) => ({ r: LIFT_W, l: [LIFT_W[0], LIFT_W[1] - 0.05, LIFT_W[2] - 0.22] }),
      hw: (t) => Math.min(smooth(range(t, Wt.lift[0], Wt.lift[0] + 0.3)), 1 - smooth(range(t, Wt.lift[1] + 0.3, Wt.couple[0]))) })
    .walk(34.85, 36.1, [[-1.6, QY, 13.7], W_STANCE], { face: WO })
    .stand(Wt.valve[0], Wt.valve[1], { pose: 'bend', face: WO, hands: (t) => { const a = (t - Wt.valve[0]) * 1.6 * TAU; return { r: [WO[0] + 0.12 + 0.05 * Math.cos(a), WO[1] + 0.12 + 0.05 * Math.sin(a), WO[2] + 0.12], l: [WO[0] + 0.12 - 0.05 * Math.cos(a), WO[1] + 0.12 - 0.05 * Math.sin(a), WO[2] + 0.12] }; } })
    .stand(Wt.valve[1], Wt.valve[1] + 0.6, { face: [-3.4, QY, 13.2] });
  // a4: energia de terra (3.4) — espera os cabos descerem, pega as três pontas e as leva às tomadas do quadro
  const pEdge = HP.power.map(P => P.at(sAt(P, 2)));
  A.a4.walk(21.6, 28.8, [[-2.0, QY, -10.0], P_EDGE], { face: [3, QY, -6.2] })
    .stand(Pw.pick[0], Pw.pick[1], { pose: 'bend', face: [3, QY, -6.4], hands: () => ({ r: pEdge[1], l: pEdge[0] }) })
    .walk(Pw.drag[0], Pw.drag[1], DRAG_P, { face: SOCKET, hands: (t, u, s) => ({ r: body(s.pos, s.ry, [-0.18, 0.9, -0.15]), l: body(s.pos, s.ry, [-0.05, 0.9, -0.18]) }), hw: () => 1 })
    .stand(Pw.plug[0], Pw.plug[1], { pose: 'kneel', face: SOCKET, blend: 0.4, hands: () => ({ r: boxPt([1.5, 0.6, -0.12]), l: boxPt([1.5, 0.6, 0.12]) }) })
    .move(Pw.plug[1], Pw.plug[1] + 0.8, [-7.0, QY, -6.0], { pose: 'idle', face: [-9, QY, -8], blend: 0.7 });
  // a5: válvula do caminhão (3.1) — espera ao lado do kit e abre a válvula no sinal de bordo
  A.a5.walk(21.6, 25.0, [[-2.6, QY, 46.2], [-3.0, QY, 44.4]], { face: [-7, QY, 41] })
    .walk(28.6, 31.6, [[-4.6, QY, 43.4], [-4.95, QY, 41.0], V5_STANCE], { face: VALVE5 })
    .stand(D.valve[0], D.valve[1], { pose: 'work', face: VALVE5, hands: (t) => { const a = (t - D.valve[0]) * 1.4 * TAU; return { r: [VALVE5[0] - 0.09 * Math.cos(a), VALVE5[1] + 0.09 * Math.sin(a), VALVE5[2] - 0.08], l: [VALVE5[0] + 0.09 * Math.cos(a), VALVE5[1] - 0.09 * Math.sin(a), VALVE5[2] - 0.08] }; } })
    .stand(D.valve[1], D.valve[1] + 0.5, { face: VALVE5 });

  // ---- tripulação de bordo (referencial do navio) ----
  const deck = (id, pos, ry) => new Script(id, 'ship', pos, ry);
  const P1 = [43.2, 13.05, -7.4], M1 = [8.5, 12.45, -9.6], PP1 = [-14.8, 3.41, -9.4], PP2 = [-41.6, 3.41, -9.2], CO = [-46.4, 3.41, -9.0];
  const catchPt = (i) => { const st = STATION[i], f = shipW(MOORING[i][0]); return body(st, yawTo(st, f), [0, 1.82, 0.28]); };
  const aimAt = (pos, i) => yawTo(pos, shipL(catchPt(i)));
  const thrower = (S, pos, i) => {
    const m = MOOR_T[i], face = aimAt(pos, i);
    S.stand(m.throw - 1.1, m.throw - 0.7, { face, blend: 0.4 });
    S.stand(m.throw - 0.7, m.throw + 0.9, { pose: 'throw', face, u: (te) => te - 0.7, hands: (t) => ({ r: body(pos, face, throwHand(t - m.throw)) }),
      hw: (t) => Math.min(smooth(range(t, m.throw - 0.7, m.throw - 0.5)), 1 - smooth(range(t, m.throw + 0.5, m.throw + 0.9))) });
  };
  const p1 = deck('proa-1', P1, aimAt(P1, 0));
  p1.stand(0, 13.9, { pose: 'carry', blend: 0.01, hands: () => ({ r: body(P1, aimAt(P1, 0), HOLD_R) }), hw: () => 1 });
  thrower(p1, P1, 0); p1.stand(16.3, 17.0, { face: Math.PI });
  A['proa-1'] = p1;
  const P2 = [40.5, 12.97, -7.6], p2 = deck('proa-2', P2, aimAt(P2, 1));
  p2.stand(0, 14.9, { pose: 'carry', blend: 0.01, hands: () => ({ r: body(P2, aimAt(P2, 1), HOLD_R) }), hw: () => 1 });
  thrower(p2, P2, 1); p2.stand(17.3, 18.0, { face: Math.PI });
  A['proa-2'] = p2;
  const m1 = deck('meio-1', M1, aimAt(M1, 2));
  m1.stand(0, 14.1, { pose: 'carry', blend: 0.01, hands: () => ({ r: body(M1, aimAt(M1, 2), HOLD_R) }), hw: () => 1 });
  thrower(m1, M1, 2); m1.stand(16.5, 17.2, { face: Math.PI });
  A['meio-1'] = m1;
  // popa-1: lança o espringue de ré; depois recebe o mangote de água por cima da borda e aperta o engate
  const WIN = [-14.0, 3.41, -9.95], wTake = shipL(TAKE_W), wFl = [-14, 4.6, -10.6];
  const pp1 = deck('popa-1', PP1, aimAt(PP1, 3));
  pp1.stand(0, 14.3, { pose: 'carry', blend: 0.01, hands: () => ({ r: body(PP1, aimAt(PP1, 3), HOLD_R) }), hw: () => 1 });
  thrower(pp1, PP1, 3);
  pp1.walk(30.0, 31.0, [WIN], { face: Math.PI })
    .stand(Wt.lift[1] - 0.2, Wt.couple[0], { pose: 'bend', face: Math.PI, hands: (t) => ({ r: L3(wTake, wFl, 0), l: [wTake[0] + 0.2, wTake[1], wTake[2]] }), hw: (t) => smooth(range(t, Wt.lift[1] - 0.2, Wt.lift[1] + 0.1)) })
    .stand(Wt.couple[0], Wt.couple[1], { pose: 'bend', face: Math.PI, blend: 0.01, hands: (t) => { const k = smooth(range(t, Wt.couple[0], Wt.couple[0] + 0.25)), a = (t - Wt.couple[0]) * 2.2 * TAU, c = L3(wTake, wFl, k); return { r: [c[0] + 0.07 * Math.cos(a), c[1] + 0.07 * Math.sin(a), c[2]], l: [c[0] - 0.07 * Math.cos(a), c[1] - 0.07 * Math.sin(a), c[2] + 0.05] }; }, hw: (t) => 1 - smooth(range(t, Wt.couple[1] - 0.2, Wt.couple[1])) })
    .stand(Wt.signal[0], Wt.signal[1], { pose: 'point', face: Math.PI - 0.5, blend: 0.25 })
    .stand(Wt.signal[1], Wt.signal[1] + 0.5, { face: Math.PI });
  A['popa-1'] = pp1;
  // popa-2: lança o través de popa; anda até a tomada de combustível e recebe o mangote do motorista
  const MAN = [-30.0, 3.41, -9.95], dTake = shipL(TAKE_D), dFl = [-30, 4.6, -10.6];
  const pp2 = deck('popa-2', PP2, aimAt(PP2, 4));
  pp2.stand(0, 14.0, { pose: 'carry', blend: 0.01, hands: () => ({ r: body(PP2, aimAt(PP2, 4), HOLD_R) }), hw: () => 1 });
  thrower(pp2, PP2, 4);
  pp2.walk(21.5, 29.0, [[-38.0, 3.41, -9.5], MAN], { face: Math.PI })
    .stand(D.hand[0], D.couple[0], { pose: 'bend', face: Math.PI, hands: () => ({ r: dTake, l: [dTake[0] + 0.2, dTake[1], dTake[2]] }), hw: (t) => smooth(range(t, D.hand[0] + 0.1, D.hand[1])) })
    .stand(D.couple[0], D.couple[1], { pose: 'bend', face: Math.PI, blend: 0.01, hands: (t) => { const k = smooth(range(t, D.couple[0], D.couple[0] + 0.25)), a = (t - D.couple[0]) * 2.2 * TAU, c = L3(dTake, dFl, k); return { r: [c[0] + 0.07 * Math.cos(a), c[1] + 0.07 * Math.sin(a), c[2]], l: [c[0] - 0.07 * Math.cos(a), c[1] - 0.07 * Math.sin(a), c[2] + 0.05] }; }, hw: (t) => 1 - smooth(range(t, D.couple[1] - 0.2, D.couple[1])) })
    .stand(D.signal[0], D.signal[1], { pose: 'point', face: Math.PI + 0.6, blend: 0.25 })
    .stand(D.signal[1], D.signal[1] + 0.5, { face: Math.PI });
  A['popa-2'] = pp2;
  // coleta: lança o lançante de popa; arria o portaló, pega o saco, sobe a escadinha, desce o portaló, deposita e volta
  const co = deck('coleta', CO, aimAt(CO, 5));
  co.stand(0, 14.4, { pose: 'carry', blend: 0.01, hands: () => ({ r: body(CO, aimAt(CO, 5), HOLD_R) }), hw: () => 1 });
  thrower(co, CO, 5);
  co.walk(21.6, 22.5, [[-45.3, 3.41, -9.35]], { face: [-46, 3.41, -10.4] })
    .stand(Ws.gangway[0], Ws.gangway[1], { pose: 'work', face: [-46, 3.41, -10.4] })
    .walk(Ws.gangway[1] + 0.05, Ws.bag[0], [[-45.35, 3.41, -8.95]], { face: [BAG_DECK[0], 3.41, BAG_DECK[2]] })
    .stand(Ws.bag[0], Ws.bag[1], { pose: 'crouch', face: [BAG_DECK[0], 3.41, BAG_DECK[2]], blend: 0.25, hands: () => ({ r: BAG_DECK }), hw: (t) => Math.min(smooth(range(t, Ws.bag[0], Ws.bag[0] + 0.25)), 1 - smooth(range(t, Ws.bag[1] - 0.12, Ws.bag[1] + 0.1))) })
    .walk(Ws.ladder[0], Ws.ladder[0] + 0.5, [LADDER0], { face: HEAD })
    .walk(Ws.ladder[0] + 0.5, Ws.ladder[1], [HEAD], { face: [GANGWAY.land[0], HEAD[1], GANGWAY.land[2]] })
    .walk(Ws.down[0], Ws.down[1], [GANGWAY.land])
    .frame(Ws.down[1], 'quay', shipW(GANGWAY.land), GW_YAW + Math.PI / 2)
    .walk(Ws.walk[0], Ws.walk[1], ROUTE_BIN, { face: Math.PI / 2 })
    .stand(S33 + DEPOSIT.walk[1], S33 + DEPOSIT.leave[0], { pose: 'pedal', face: Math.PI / 2, blend: 0.3, u: (te) => te + DEPOSIT.walk[1],
      hands: (t) => ({ r: bagHand(t) }), hw: (t) => { const te = t - S33; return Math.min(smooth(range(te, DEPOSIT.lift[0], DEPOSIT.lift[0] + 0.3)), 1 - smooth(range(te, DEPOSIT.release + 0.25, DEPOSIT.release + 0.8))); } })
    .walk(Ws.back[0], Ws.back[1], [[-14.2, QY, 66.6], [-5.5, QY, 61.3], [-4.1, QY, 59.0], shipW(GANGWAY.land)])
    .frame(Ws.back[1], 'ship', GANGWAY.land, GW_YAW + Math.PI / 2)
    .walk(Ws.up[0], Ws.up[1], [HEAD])
    .walk(Ws.up[1], Ws.up[1] + 1.4, [LADDER0])
    .walk(Ws.up[1] + 1.4, Ws.up[1] + 2.4, [[-45.0, 3.41, -8.6]], { face: [-46, 3.41, -10.4] })
    .stand(Ws.stow[0] - 0.4, Ws.stow[1], { pose: 'work', face: [-46, 3.41, -10.4] });
  A.coleta = co;

  // ---- motorista: sentado na cabine enquanto o caminhão chega; abre a porta, desce, fecha a porta, vai à traseira,
  //      puxa o mangote até a borda do cais e o ergue para o tripulante ----
  const T = TRUCK_T;
  const dv = new Script('motorista', 'truck', [7.9, 1.15, -0.45], Math.PI / 2);
  dv.stand(0, T.down[0], { pose: 'seated', blend: 0.01 })
    .walk(T.down[0], T.down[0] + 0.6, [[8.0, 1.15, -1.15]], { face: Math.PI })
    .move(T.down[0] + 0.6, T.down[0] + 1.4, [7.0, 0.98, -1.32], { pose: 'idle', face: 0 })
    .move(T.down[0] + 1.4, T.down[1], [7.0, 0, -1.95], { pose: 'idle', face: 0 })
    .frame(T.down[1], 'quay', truckW([7.0, 0, -1.95]), -Math.PI / 2)
    .move(T.down[1], T.close[0], truckW([7.75, 0, -2.3]), { pose: 'idle', face: -Math.PI / 2 })
    .stand(T.close[0], T.close[1], { face: -Math.PI / 2, hands: (t) => ({ l: doorEdge(t) }), hw: (t) => Math.min(smooth(range(t, T.close[0], T.close[0] + 0.15)), 1 - smooth(range(t, T.close[0] + 0.25, T.close[0] + 0.45))) })
    .walk(T.close[1] + 0.1, D.take[0], [[-5.05, QY, 41.6], [-5.15, QY, 40.1], V_STANCE], { face: VALVE })
    .stand(D.take[0], D.take[1], { pose: 'work', face: VALVE, hands: () => ({ r: [VALVE[0] + 0.05, VALVE[1] - 0.05, VALVE[2] + 0.05], l: [VALVE[0] - 0.12, VALVE[1] - 0.05, VALVE[2] + 0.02] }) })
    .walk(D.drag[0], D.drag[1], DRAG_D, { face: [3, QY, 30.4], hands: (t, u, s) => ({ r: body(s.pos, s.ry, [-0.24, 0.84, -0.12]) }), hw: () => 1 })
    .stand(D.hand[0] - 0.4, D.hand[1] + 0.3, { pose: 'reach', face: [3, QY, 30.4], blend: 0.35, hands: (t) => ({ r: LIFT_D, l: [LIFT_D[0], LIFT_D[1] - 0.05, LIFT_D[2] - 0.22] }),
      hw: (t) => Math.min(smooth(range(t, D.hand[0] - 0.4, D.hand[0])), 1 - smooth(range(t, D.hand[1] - 0.1, D.hand[1] + 0.3))) })
    .move(D.hand[1] + 0.3, D.hand[1] + 1.4, [-1.3, QY, 29.6], { pose: 'idle', face: [-7, QY, 41], blend: 0.5 });
  A.motorista = dv;

  // ---- marinheiro do barco de resposta: na popa, joga o cabo de puxar a ponta da barreira para a6 ----
  const mr = new Script('marinheiro-resposta', 'boat', [-6.9, 1.35, 1.5], -Math.PI / 2, { faceWorld: PULL_CATCH });
  mr.stand(0, 26.4, { pose: 'carry', blend: 0.01, hands: () => ({ r: [-6.6, 2.35, 1.3], l: [-6.6, 2.35, 1.7] }), hw: () => 1 })
    .stand(26.4, 28.3, { pose: 'throw', u: (te) => te - 0.8 })
    .stand(28.3, 29.0, {});
  A['marinheiro-resposta'] = mr;
  return A;
};
const SCRIPTS = build();
export const CREW_IDS = Object.keys(SCRIPTS);
export const PULL_T = { throw: 27.2, catch: 28.1 };
export function crewAt(t) { const o = {}; for (const id of CREW_IDS) { o[id] = SCRIPTS[id].at(t); if (SCRIPTS[id].extra.faceWorld) o[id].faceWorld = SCRIPTS[id].extra.faceWorld; } return o; }

// mão direita da coleta no depósito (pedal): saco ao lado → por cima da boca → solta → volta
function bagHand(t) {
  const te = t - S33, D = DEPOSIT, st = ACT3.waste.stance, ry = Math.PI / 2;
  const K = [[D.lift[0], body(st, ry, [-0.24, 0.8, 0.05])], [D.lift[0] + 0.3, body(st, ry, [-0.2, 1.5, 0.22])], [D.lift[1], [BIN_MOUTH[0] - 0.05, BIN_MOUTH[1] + 0.5, BIN_MOUTH[2] + 0.07]], [D.release + 0.25, [BIN_MOUTH[0] - 0.08, BIN_MOUTH[1] + 0.48, BIN_MOUTH[2] + 0.07]], [D.release + 0.8, body(st, ry, [-0.24, 0.8, 0.05])]];
  if (te <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (te <= K[i][0]) return L3(K[i - 1][1], K[i][1], smooth((te - K[i - 1][0]) / (K[i][0] - K[i - 1][0])));
  return K[K.length - 1][1];
}
// saco de lixo: no convés até a coleta pegá-lo; na mão direita dela até soltar sobre a boca; cai e fica no fundo da lixeira
export function bagAt(t) {
  const W = ACT3.waste, te = t - S33;
  if (t < W.bag[1] - 0.1) return { frame: 'ship', p: BAG_DECK };
  if (te < DEPOSIT.release) return { frame: 'hand', who: 'coleta', hand: 'r' };
  const f = te - DEPOSIT.release, h = bagHand(S33 + DEPOSIT.release), top = [h[0], h[1] - 0.09, h[2]], floor = [-13.0, QY + 0.12 + 0.06 + 0.6, 68.78];
  const k = Math.min(1, (4.9 * f * f) / (top[1] - floor[1]));
  return { frame: 'bin', p: L3(top, floor, k), falling: k < 1 };
}

// =====================================================================================================================
// RETINIDAS, CABO DE PUXAR A BARREIRA, MANGOTES E CABOS (objetos lidos por world.js, response.js e quayside.js)
// =====================================================================================================================
// retinida i: A = ponta amarrada na alça do cabo ('eye': world.js calcula a alça pela fração out); B = pinha.
// Antes do lançamento a pinha está na mão de quem lança (navio); voa até as mãos erguidas do amarrador; segue na mão dele
// durante a puxada; no assentamento ele a larga no chão ao lado do cabeço, onde fica.
export function heaveAt(i, t) {
  const m = MOOR_T[i], C = crewAt(t), th = C[m.by], ca = C[m.catcher];
  const hand = (c, side) => c.hands?.[side] && c.hw?.[side] > 0.999 ? c.hands[side] : null;
  let B;
  if (t < m.throw) {
    const left = m.by === 'proa-1' && i === 1 && t < MOOR_T[0].throw - 0.7;
    const h = left ? hand(th, 'l') : hand(th, 'r');
    B = { frame: 'ship', p: h || body(th.pos, th.ry, left ? HOLD_L : HOLD_R) };
  } else if (t < m.catch) {
    const st = SCRIPTS[m.by].at(m.throw), rel0 = st.hands?.r || body(st.pos, st.ry, [-0.3, 1.78, 0.55]);
    const k = range(t, m.throw, m.catch), ease = k * (2 - k) * 0.35 + k * 0.65;   // sai rápido da mão e chega devagar
    B = { frame: 'blend', a: { frame: 'ship', p: rel0 }, b: { frame: 'quay', p: catchPt(i) }, k: ease, arc: 4.2 * 4 * k * (1 - k) };
  } else if (t < m.seat[0]) {
    const up = body(ca.pos, ca.ry, [-0.18, 1.86, 0.22]);
    B = { frame: 'quay', p: ca.hands?.r && ca.hw?.r > 0 ? L3(up, ca.hands.r, ca.hw.r) : up };
  } else {
    const r = body(SEATPOS[i], yawTo(SEATPOS[i], [BOLLARD.x, QY, MOORING[i][1]]), [-0.2, 1.0, 0.3]);
    const k = smooth(range(t, m.seat[0], m.seat[0] + 0.45));
    B = { frame: 'quay', p: [lerp(r[0], DROP[i][0], k), lerp(r[1], DROP[i][1], k) + 0.25 * Math.sin(Math.PI * k), lerp(r[2], DROP[i][2], k)] };
  }
  return { A: 'eye', B };
}
const catchPt = (i) => { const st = STATION[i], f = shipW(MOORING[i][0]); return body(st, yawTo(st, f), [0, 1.82, 0.28]); };

// cabo de puxar a ponta da barreira: ponta livre na mão do marinheiro (barco), voa até a6, segue nas mãos dele e termina no cunho
export function pullAt(t) {
  const P = PULL_T, C = crewAt(t);
  if (t < P.throw) return { frame: 'boat', p: [-6.6, 2.35, 1.5] };
  if (t < P.catch) { const k = range(t, P.throw, P.catch); return { frame: 'blend', a: { frame: 'boat', p: [-6.4, 2.9, 1.5] }, b: { frame: 'quay', p: PULL_CATCH0 }, k: k * (2 - k) * 0.35 + k * 0.65, arc: 2.6 * 4 * k * (1 - k) }; }
  const a6 = C.a6;
  if (t < 29.6) return { frame: 'quay', p: a6.hands?.r && a6.hw?.r > 0 ? L3(body(a6.pos, a6.ry, [-0.2, 1.8, 0.25]), a6.hands.r, a6.hw.r) : body(a6.pos, a6.ry, [-0.2, 1.8, 0.25]) };
  return { frame: 'quay', p: L3(a6.hands?.r || [-0.55, QY + 0.16, 72], [-0.55, QY + 0.16, 72], smooth(range(t, 29.6, 30.4))) };
}
const PULL_CATCH0 = [-1.05, QY + 1.82, 73.45];

// mangotes e cabos: comprimento já estendido ao longo do trajeto (m, a partir do lado que paga) e a ponta solta na mão (ou null)
// — quayside desenha o trecho estendido (drawRange) e uma alça curta do fim do trecho até a mão
const RETRACT = { diesel: [rel('section', 0.6), rel('section', 1.05)], water: [rel('dossier', 2.52), rel('dossier', 2.94)], power: [rel('dossier', 2.38), rel('dossier', 2.8)] };
const retract = (k, t) => 1 - smooth(range(t, ...RETRACT[k]));
export function hoseAt(t) {
  const C = crewAt(t), D = ACT3.diesel, Wt = ACT3.water, Pw = ACT3.power;
  const handOf = (id, side = 'r') => { const c = C[id]; if (!c.hands?.[side] || !(c.hw?.[side] > 0)) return null; return c.frame === 'ship' ? shipW(c.hands[side]) : c.hands[side]; };
  // diesel: o motorista puxa a ponta do armário traseiro até a borda; ergue; popa-2 pega e engata
  const Pd = HP.diesel, sEdge = sAt(Pd, 4), sTop = sAt(Pd, 6);
  let diesel;
  if (t < D.take[1]) diesel = { laid: 0, hand: t > D.take[0] ? handOf('motorista') : null };
  else if (t < D.drag[1]) diesel = { laid: (sEdge - 0.5) * trapU(range(t, ...D.drag), Math.min(0.3, 0.45 / (D.drag[1] - D.drag[0]))), hand: handOf('motorista') };
  else if (t < D.hand[1]) diesel = { laid: lerp(sEdge - 0.5, sEdge + 0.4, smooth(range(t, D.drag[1], D.hand[0] + 0.3))), hand: t < (D.hand[0] + D.hand[1]) / 2 ? handOf('motorista') || LIFT_D : (handOf('popa-2') || TAKE_D) };
  else if (t < D.couple[1]) diesel = { laid: lerp(sEdge + 0.4, Pd.L, smooth(range(t, D.couple[0], D.couple[0] + 0.3))), hand: t < D.couple[0] + 0.3 ? (handOf('popa-2') || TAKE_D) : null };
  else diesel = { laid: Pd.L * retract('diesel', t), hand: null };
  // água: a3 puxa a ponta do hidrante até a borda e a ergue; popa-1 pega e aperta o engate
  const Pw2 = HP.water, wEdge = sAt(Pw2, 4);
  let water;
  if (t < Wt.take[1]) water = { laid: 0, hand: t > Wt.take[0] ? handOf('a3') : null };
  else if (t < Wt.drag[1]) water = { laid: (wEdge - 0.4) * trapU(range(t, ...Wt.drag), 0.3), hand: handOf('a3') };
  else if (t < Wt.couple[0]) water = { laid: lerp(wEdge - 0.4, wEdge + 0.3, smooth(range(t, Wt.drag[1], Wt.lift[1]))), hand: t < Wt.lift[1] + 0.15 ? (handOf('a3') || LIFT_W) : (handOf('popa-1') || TAKE_W) };
  else if (t < Wt.couple[1]) water = { laid: lerp(wEdge + 0.3, Pw2.L, smooth(range(t, Wt.couple[0], Wt.couple[0] + 0.3))), hand: t < Wt.couple[0] + 0.3 ? (handOf('popa-1') || TAKE_W) : null };
  else water = { laid: Pw2.L * retract('water', t), hand: null };
  // energia: as três pontas descem da tomada de bordo até a borda; a4 as leva às tomadas e encaixa
  const power = HP.power.map((P, i) => {
    const sE = sAt(P, 2), sK = sAt(P, 5);
    if (t < Pw.lower[0]) return { laid: 0.02, hand: null };
    if (t < Pw.pick[1]) return { laid: lerp(0.02, sE, smooth(range(t, Pw.lower[0] + 0.12 * i, Pw.lower[1] - 0.12 * (2 - i)))), hand: t > Pw.pick[0] + 0.2 ? handOf('a4', i === 0 ? 'l' : 'r') : null };
    if (t < Pw.plug[0]) return { laid: lerp(sE, sK, trapU(range(t, ...Pw.drag), 0.3)), hand: handOf('a4', i === 0 ? 'l' : 'r') };
    if (t < Pw.plug[1]) return { laid: lerp(sK, P.L, smooth(range(t, Pw.plug[0] + 0.2 * i, Pw.plug[0] + 0.4 + 0.2 * i))), hand: t < Pw.plug[0] + 0.4 + 0.2 * i ? handOf('a4', i === 0 ? 'l' : 'r') : null };
    return { laid: P.L * retract('power', t), hand: null };
  });
  return { diesel, water, power, L: { diesel: Pd.L, water: Pw2.L, power: HP.power.map(P => P.L) } };
}

// =====================================================================================================================
// INTERIOR (Task 10, spec v2 §9.6 linhas 1.2 e 1.3): dois mecânicos no grupo gerador auxiliar e o eletricista no quadro.
// Referencial 'ship' (local do navio; piso de corte em y = 0,4). machinery.js desenha o gerador e o quadro com estas mesmas
// constantes; interior.js põe as pessoas, a chave de impacto, a caixa de ferramentas, a câmera térmica e o cadeado lendo
// estas funções — ferramenta, mão e peça concordam por construção.
// =====================================================================================================================
export const GENSET = {
  at: [-28.4, 0.4, -0.4],                                       // origem do grupo gerador (piso, eixo do skid)
  cyl: [-1.70, -1.36, -1.02, -0.68, -0.34, 0.00],               // x de cada cilindro (frente do motor em x ≈ −2,3)
  cover: { w: 0.28, h: 0.11, d: 0.42, y: 1.415 },               // tampa de válvulas: largura (x), altura, profundidade (z), centro
  bolt: { dx: 0, r: 0.014, top: 1.47 + 0.014 * 0.82 },          // parafuso central de fixação de cada tampa (topo da cabeça)
  bench: { x: [-1.95, 0.25], z: [1.3, 1.8], top: 0.9, mat: 0.012, slotZ: 1.55 },   // bancada a boreste com manta de borracha
  box: [-1.77, 0, -1.17], boxH: 0.5,                            // caixa de ferramentas no piso (centro) e altura da alça
};
const gW = (p) => [GENSET.at[0] + p[0], GENSET.at[1] + p[1], GENSET.at[2] + p[2]];
const boltOf = (k) => [GENSET.cyl[k], GENSET.bolt.top, 0];
// trajetória de uma tampa (local do gerador; p = 0 no cabeçote, 1 na manta): sai deslizando para boreste, sobe em arco e
// desce na manta; na volta faz o caminho inverso e chega por boreste, rente, por baixo da chave que espera no alto
export function coverPath(k, p) {
  const C = GENSET.cover, B = GENSET.bench, Y = [C.y, C.y + 0.055, 1.9, B.top + B.mat + C.h / 2], Z = [0, 0.55, 1.3, B.slotZ];
  const a = (1 - p) ** 3, b = 3 * (1 - p) ** 2 * p, c = 3 * (1 - p) * p * p, d = p ** 3;
  return { pos: [GENSET.cyl[k], a * Y[0] + b * Y[1] + c * Y[2] + d * Y[3], a * Z[0] + b * Z[1] + c * Z[2] + d * Z[3]], tilt: -0.25 * Math.sin(Math.PI * p) };
}
// agenda (s): cada tampa sai depois de 0,08 s de chave no parafuso; os cabeçotes sobem com a tampa já na manta; bloco, coletor,
// turbo, filtros, tubulação e alternador se afastam; tudo volta (peças, cabeçotes, tampas na ordem inversa) e então o motor parte
const FLY = 0.3, HT = 0.24;
const C_OUT = [56.56, 56.86, 57.16, 56.71, 57.01, 57.31];       // instante em que cada tampa deixa o cabeçote
const C_LAND = [59.16, 58.92, 58.68, 59.04, 58.80, 58.56];      // instante em que cada tampa volta a assentar (ordem inversa)
const H_OUT = C_OUT.map(c => c + FLY + 0.02), H_BACK = [58.50, 58.30, 58.10, 58.40, 58.20, 58.00];
const PART_T = { bloco: [57.63, 0.24, 58.00, 0.24], tubulacao: [57.30, 0.3, 58.12, 0.28], coletor: [57.36, 0.3, 58.04, 0.28], turbo: [57.42, 0.3, 58.08, 0.28],
  'filtro-oleo': [57.48, 0.3, 58.16, 0.28], 'filtro-combustivel': [57.52, 0.3, 58.20, 0.28], alternador: [57.56, 0.3, 58.24, 0.28] };
export const RUN_T = [59.36, 59.6];                             // marcha lenta: parte depois do último aperto
const outBack = (t, o0, od, b0, bd) => (t < b0 ? smooth(range(t, o0, o0 + od)) : 1 - smooth(range(t, b0, b0 + bd)));
const coverP = (k, t) => outBack(t, C_OUT[k], FLY, C_LAND[k] - FLY, FLY);

// chave de impacto (ferramenta na mão direita de cada mecânico): origem na ponta do soquete, cano para +y, punho para −z;
// no trabalho o cano inclina theta para o mecânico (que olha para +z) e a ponta assenta na cabeça do parafuso
export const WRENCH = { theta: 0.3, grip: [0, 0.17, -0.10] };
const WC = Math.cos(WRENCH.theta), WS = Math.sin(WRENCH.theta);
export const gripOf = (tip) => [tip[0] + WRENCH.grip[0], tip[1] + WC * WRENCH.grip[1] + WS * WRENCH.grip[2], tip[2] - WS * WRENCH.grip[1] + WC * WRENCH.grip[2]];
const READY = [0, 0.07, -0.04];                                 // ponto de espera acima do parafuso (a tampa passa por baixo)
const readyOf = (k) => { const b = boltOf(k); return [b[0] + READY[0], b[1] + READY[1], b[2] + READY[2]]; };
// tampas de cada mecânico: na saída, as do instante C_OUT; na volta, [tampa, início do aperto]; w = rampas da ferramenta em uso
const JOBS = {
  mecanico: { out: [0, 1, 2], back: [[2, 58.71], [1, 58.98], [0, 59.25]], w: [[56.0, 56.4], [57.19, 57.5], [58.25, 58.65], [59.35, 59.6]] },
  'mecanico-2': { out: [3, 4, 5], back: [[5, 58.59], [4, 58.86], [3, 59.13]], w: [[56.2, 56.55], [57.34, 57.65], [58.1, 58.45], [59.23, 59.5]] },
};
const WKEYS = {}, WDWELL = {};
for (const [id, J] of Object.entries(JOBS)) {
  const K = [], D = [], add = (t, k, p) => K.push([t, k, p]);
  add(J.w[0][1], J.out[0], readyOf(J.out[0]));
  J.out.forEach((k) => { const c = C_OUT[k]; add(c - 0.12, k, readyOf(k)); add(c - 0.08, k, boltOf(k)); add(c, k, boltOf(k)); add(c + 0.03, k, readyOf(k)); D.push([c - 0.08, c, -1]); });
  add(J.w[2][1], J.back[0][0], readyOf(J.back[0][0]));
  J.back.forEach(([k, d0]) => { add(d0 - 0.03, k, readyOf(k)); add(d0, k, boltOf(k)); add(d0 + 0.08, k, boltOf(k)); add(d0 + 0.1, k, readyOf(k)); D.push([d0, d0 + 0.08, 1]); });
  WKEYS[id] = K.sort((a, b) => a[0] - b[0]); WDWELL[id] = D;
}
// giro do soquete e de cada parafuso (rad): solta no sentido anti-horário (−), aperta no horário (+); a soma volta a zero
const BOLT_D = {};
for (const J of Object.values(JOBS)) { J.out.forEach(k => (BOLT_D[k] ??= []).push([C_OUT[k] - 0.08, C_OUT[k], -1])); J.back.forEach(([k, d0]) => (BOLT_D[k] ??= []).push([d0, d0 + 0.08, 1])); }
const spinOf = (D, t) => D.reduce((a, [d0, d1, sg]) => a + sg * 55 * Math.max(0, Math.min(t, d1) - d0), 0);
export const wrenchSpin = (id, t) => spinOf(WDWELL[id] || [], t);
export const boltSpin = (k, t) => spinOf(BOLT_D[k] || [], t);
function wrenchAt(id, t) {
  const W = JOBS[id].w, w = Math.max(smooth(range(t, ...W[0])) * (1 - smooth(range(t, ...W[1]))), smooth(range(t, ...W[2])) * (1 - smooth(range(t, ...W[3]))));
  if (!(w > 0)) return null;
  const K = WKEYS[id];
  let tip = K[0][2], cover = K[0][1];
  if (t >= K[K.length - 1][0]) { tip = K[K.length - 1][2]; cover = K[K.length - 1][1]; }
  else if (t > K[0][0]) for (let i = 1; i < K.length; i++) if (t <= K[i][0]) { tip = L3(K[i - 1][2], K[i][2], smooth(range(t, K[i - 1][0], K[i][0]))); cover = K[i][1]; break; }
  const spin = wrenchSpin(id, t);   // soquete gira só no parafuso
  return { cover, tip: gW(tip), w, spin, on: WDWELL[id].some(([d0, d1]) => t >= d0 && t <= d1) };
}
export function engineAt(t) {
  const covers = GENSET.cyl.map((_, k) => { const p = coverP(k, t), c = coverPath(k, p); return { p, pos: gW(c.pos), tilt: c.tilt }; });
  const parts = { base: 0 };
  covers.forEach((c, k) => { parts[`tampa-valvulas-${k + 1}`] = c.p; parts[`cabecote-${k + 1}`] = outBack(t, H_OUT[k], HT, H_BACK[k], HT); });
  for (const [n, [o0, od, b0, bd]] of Object.entries(PART_T)) parts[n] = outBack(t, o0, od, b0, bd);
  const vals = Object.keys(parts).filter(n => n !== 'base').map(n => parts[n]);
  return { covers, parts, explode: vals.reduce((a, v) => a + v, 0) / vals.length, run: smooth(range(t, ...RUN_T)),
    wrench: { mecanico: wrenchAt('mecanico', t), 'mecanico-2': wrenchAt('mecanico-2', t) } };
}

// ---------- quadro elétrico (local do quadro = local do navio a partir de BOARD.at; frente das portas para −z) ----------
export const BOARD = { at: [-14, 0.4, -2], n: 3, W: 0.9, H: 2.1, D: 0.6, face: -0.316, open: 1.6, handle: [0.8, 1.15, 0.035], plate: -0.06 };
const bxs = (i) => (i - (BOARD.n - 1) / 2) * BOARD.W;
BOARD.xs = bxs;
// disjuntores: o geral (ACB) no armário 1; 5 × 4 de caixa moldada nos armários 2 e 3; o quente (LOTO) no 3, fileira 3, coluna 3
// (a coluna 2 fica atrás da porta aberta vista pela câmera do diretor)
BOARD.breakers = [{ cab: 0, r: -1, c: -1, pos: [bxs(0), 1.15, BOARD.plate - 0.13] }];
for (const cab of [1, 2]) for (let r = 4; r >= 0; r--) for (let c = 0; c < 4; c++) BOARD.breakers.push({ cab, r, c, pos: [bxs(cab) - 0.27 + c * 0.18, 0.53 + r * 0.3, BOARD.plate - 0.07] });
BOARD.hot = BOARD.breakers.findIndex(b => b.cab === 2 && b.r === 2 && b.c === 2);
BOARD.lockAt = [BOARD.breakers[BOARD.hot].pos[0], BOARD.breakers[BOARD.hot].pos[1] - 0.05, BOARD.plate - 0.12];   // furo da aba de bloqueio do disjuntor (topo do arco do cadeado)
const bW = (p) => [BOARD.at[0] + p[0], BOARD.at[1] + p[1], BOARD.at[2] + p[2]];
const P_DOOR = [59.6, 60.55, 61.5], DOOR_T = 0.62;
const doorAng = (d, t) => BOARD.open * smooth(range(t, P_DOOR[d], P_DOOR[d] + DOOR_T));
// puxador da porta d aberta a radianos (local do navio): dobradiça na aresta esquerda, porta gira para −z
export function handleAt(d, a) {
  const [hx, hy, ho] = BOARD.handle, c = Math.cos(a), s = Math.sin(a);
  return bW([bxs(d) - BOARD.W / 2 + hx * c - ho * s, hy, BOARD.face - hx * s - ho * c]);
}
const SCAN = P_DOOR.map(p => [p + 0.32, p + 0.6]);              // varredura de cada armário (porta já passou de 0,8 rad)
const yScan = (u) => 1.95 - 1.55 * u;                             // a linha térmica desce do alto à base do armário
const revealOf = (b, t) => { const [s0, s1] = SCAN[b.cab], f = K01((1.95 - b.pos[1]) / 1.55), a = s0 + f * (s1 - s0 - 0.08); return smooth(range(t, a, a + 0.08)); };
function K01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
export const LOTO_T = { belt: 62.0, board: 62.45, glow: [62.45, 62.7] };

// ---------- roteiros do interior ----------
const PB = [-1.85, 0, -0.95];                                    // onde o mecânico pousa e retoma a caixa (olhando para a proa)
const CARRY = [0.26, 0.8, 0.03];                                 // mão esquerda com a caixa, ao lado do quadril
const HANDLE = gW([GENSET.box[0], GENSET.boxH, GENSET.box[2]]);
export const BOX_T = { down: 55.88, up: 59.98 };
export const BOX_HANDLE = HANDLE;                                // alça da caixa pousada no piso (local do navio)
const lin = (a, b) => (t) => range(t, a, b);
const toBench = gW([-0.9, 0.9, 1.55]);
const P_E = (i) => bW([bxs(i) + 0.616, 0, -0.66]), E_RY = -0.3, LS = bW([BOARD.lockAt[0] + 0.21, 0, -0.62]);   // de pé à esquerda do disjuntor quente
const STRAP = [0.03, 1.18, 0.17], CAM_HOLD = [0.14, 1.1, 0.3], CAM_AIM = [0.08, 1.3, 0.36], BELT = [-0.17, 0.98, 0.07];
const buildInner = () => {
  const carry = (t, u, s) => ({ l: body(s.pos, s.ry, CARRY) });
  // mecânico A: chega com a caixa de ferramentas, pousa-a no piso, solta as tampas 1–3 e as aperta na volta, leva a caixa embora
  const A = new Script('mecanico', 'ship', gW([-7.0, 0, -1.3]), Math.PI / 2);
  A.stand(0, 51.9, { hands: carry, hw: () => 1 })
    .walk(51.9, 55.6, [gW([-6.0, 0, -1.1]), gW([-2.7, 0, -1.05]), gW(PB)], { face: Math.PI / 2, hands: carry, hw: () => 1 })
    .stand(55.6, 56.0, { pose: 'crouch', face: Math.PI / 2, blend: 0.3, hands: (t, u, s) => ({ l: L3(body(s.pos, s.ry, CARRY), HANDLE, smooth(range(t, 55.62, BOX_T.down))) }),
      hw: (t) => 1 - smooth(range(t, 55.9, 56.0)) })
    .move(56.0, 56.4, gW([-1.52, 0, -0.64]), { pose: 'lean', face: 0, blend: 0.4 })
    .stand(56.4, 56.52, { pose: 'lean', blend: 0.01 })
    .move(56.52, 57.12, gW([-0.84, 0, -0.64]), { pose: 'lean', blend: 0.01, k: lin(56.52, 57.12) })
    .stand(57.12, 57.25, { pose: 'lean', blend: 0.01 })
    .move(57.25, 57.75, gW([-1.2, 0, -1.05]), { pose: 'idle', face: toBench, blend: 0.5 })
    .stand(57.75, 58.2, { face: toBench })
    .move(58.2, 58.65, gW([-0.84, 0, -0.64]), { pose: 'lean', face: 0, blend: 0.4 })
    .stand(58.65, 58.75, { pose: 'lean', blend: 0.01 })
    .move(58.75, 59.29, gW([-1.52, 0, -0.64]), { pose: 'lean', blend: 0.01, k: lin(58.75, 59.29) })
    .stand(59.29, 59.36, { pose: 'lean', blend: 0.01 })
    .move(59.36, 59.75, gW(PB), { pose: 'idle', face: Math.PI / 2, blend: 0.35 })
    .stand(59.75, 60.12, { pose: 'crouch', face: Math.PI / 2, blend: 0.3, hands: (t, u, s) => ({ l: L3(HANDLE, body(s.pos, s.ry, CARRY), smooth(range(t, BOX_T.up, 60.12))) }),
      hw: (t) => smooth(range(t, 59.78, 59.96)) })
    .walk(60.12, 63.6, [gW([-2.7, 0, -1.05]), gW([-6.0, 0, -1.1]), gW([-7.0, 0, -1.3])], { face: Math.PI / 2, hands: carry, hw: () => 1 })
    .stand(63.6, 70, { hands: carry, hw: () => 1 });
  // mecânico B: chega pelo corredor de bombordo, solta as tampas 4–6 e as aperta na volta, sai para ré
  const B2 = new Script('mecanico-2', 'ship', gW([-7.6, 0, -1.85]), Math.PI / 2);
  B2.stand(0, 51.6, {})
    .walk(51.6, 56.2, [gW([-2.4, 0, -1.85]), gW([-0.9, 0, -1.5]), gW([-0.5, 0, -0.64])], { face: 0 })
    .stand(56.2, 56.55, { pose: 'lean', face: 0, blend: 0.35 })
    .stand(56.55, 56.67, { pose: 'lean', blend: 0.01 })
    .move(56.67, 57.27, gW([0.18, 0, -0.64]), { pose: 'lean', blend: 0.01, k: lin(56.67, 57.27) })
    .stand(57.27, 57.4, { pose: 'lean', blend: 0.01 })
    .move(57.4, 57.9, gW([-0.05, 0, -1.05]), { pose: 'idle', face: toBench, blend: 0.5 })
    .stand(57.9, 58.1, { face: toBench })
    .move(58.1, 58.5, gW([0.18, 0, -0.64]), { pose: 'lean', face: 0, blend: 0.4 })
    .stand(58.5, 58.63, { pose: 'lean', blend: 0.01 })
    .move(58.63, 59.17, gW([-0.5, 0, -0.64]), { pose: 'lean', blend: 0.01, k: lin(58.63, 59.17) })
    .stand(59.17, 59.25, { pose: 'lean', blend: 0.01 })
    .move(59.25, 59.7, gW([-0.25, 0, -1.15]), { pose: 'idle', face: gW([-1.0, 1.4, 0]), blend: 0.4 })
    .stand(59.7, 59.85, {})
    .walk(59.85, 63.8, [gW([-1.2, 0, -1.9]), gW([-6.2, 0, -1.9])], { face: gW([-1.0, 0, 0]) });
  // eletricista: espera longe, atravessa a sala tirando a câmera térmica do peito, abre as três portas (da esquerda para a
  // direita, sempre do lado do puxador), varre cada armário, leva o cadeado do cinto ao disjuntor quente e se afasta
  const E = new Script('eletricista', 'ship', bW([2.6, 0, -1.75]), -1.08);
  E.stand(0, 57.2, {})
    .walk(57.2, 59.4, [bW([2.0, 0, -1.45]), bW([0.6, 0, -0.95]), P_E(0)], { face: E_RY })
    .stand(59.4, P_DOOR[0] + 0.3, { face: E_RY })
    .walk(P_DOOR[0] + 0.3, P_DOOR[0] + 0.95, [P_E(1)], { face: E_RY })
    .stand(P_DOOR[1], P_DOOR[1] + 0.3, { face: E_RY })
    .walk(P_DOOR[1] + 0.3, P_DOOR[1] + 0.95, [P_E(2)], { face: E_RY })
    .stand(P_DOOR[2], 61.95, { face: E_RY })
    .move(61.95, 62.35, LS, { pose: 'lean', face: -0.25, blend: 0.35 })
    .stand(62.35, 62.55, { pose: 'lean', blend: 0.01 })
    .stand(62.55, 62.65, { blend: 0.1 })
    .walk(62.65, 63.8, [bW([1.75, 0, -1.1]), bW([2.0, 0, -1.7])], { face: bW([0.4, 0, 0]) })   // recua para a esquerda: o cadeado fica à vista antes do corte (63 s)
    .stand(64.0, 70, { face: bW([0.4, 0, 0]) });
  return { mecanico: A, 'mecanico-2': B2, eletricista: E };
};
const IN = buildInner();
export const INNER_IDS = Object.keys(IN);
// mãos do eletricista: esquerda com a câmera (peito → mão → mira em cada varredura → peito); direita nos puxadores e no cadeado
function elecHands(t, c) {
  const at = (p) => body(c.pos, c.ry, p);
  let l = null, wl = 0;
  if (t >= 59.0 && t < 62.9) {
    const aim = Math.max(...SCAN.map(([s0, s1]) => smooth(range(t, s0 - 0.15, s0)) * (1 - smooth(range(t, s1, s1 + 0.15)))));
    const hold = L3(at(CAM_HOLD), at(CAM_AIM), aim);
    if (t < 59.25) { l = at(STRAP); wl = smooth(range(t, 59.0, 59.22)); }
    else if (t < 62.45) { l = L3(at(STRAP), hold, smooth(range(t, 59.25, 59.5))); wl = 1; }
    else { l = L3(hold, at(STRAP), smooth(range(t, 62.45, 62.65))); wl = 1 - smooth(range(t, 62.65, 62.8)); }
  }
  let r = null, wr = 0;
  for (let d = 0; d < BOARD.n; d++) {
    const p = P_DOOR[d], last = d === BOARD.n - 1;
    const w = smooth(range(t, p - 0.3, p - 0.04)) * (last ? 1 : 1 - smooth(range(t, p + 0.27, p + 0.45)));
    if (w > 0 && (!last || t < p + 0.27)) { r = handleAt(d, doorAng(d, Math.min(t, p + 0.27))); wr = w; }
  }
  const lock = bW(BOARD.lockAt), rel2 = handleAt(2, doorAng(2, P_DOOR[2] + 0.27));
  if (t >= P_DOOR[2] + 0.27 && t < 62.66) {   // depois da última porta: puxador → cadeado no cinto → disjuntor quente
    if (t < LOTO_T.belt) r = L3(rel2, at(BELT), smooth(range(t, P_DOOR[2] + 0.27, LOTO_T.belt)));
    else if (t < LOTO_T.board) r = L3(at(BELT), lock, smooth(range(t, LOTO_T.belt + 0.05, LOTO_T.board)));
    else r = lock;
    wr = 1 - smooth(range(t, 62.5, 62.66));
  }
  return { hands: { l, r }, hw: { l: l ? wl : 0, r: r ? wr : 0 } };
}
export function innerAt(t) {
  const o = {};
  for (const id of INNER_IDS) o[id] = IN[id].at(t);
  for (const id of ['mecanico', 'mecanico-2']) {
    const w = wrenchAt(id, t), c = o[id];
    if (w) { c.hands = { ...(c.hands || {}), r: gripOf(w.tip) }; c.hw = { l: c.hw?.l ?? 0, r: w.w }; }
    c.wrench = w;
  }
  const e = o.eletricista, h = elecHands(t, e); e.hands = h.hands; e.hw = h.hw;
  e.camera = t >= 59.25 && t < 62.65 ? 'hand' : 'strap';
  return o;
}
export function toolboxAt(t) {
  if (t >= BOX_T.down && t < BOX_T.up) return { frame: 'floor', pos: HANDLE };
  const c = IN.mecanico.at(t);
  return { frame: 'hand', who: 'mecanico', pos: c.hands?.l && c.hw?.l > 0 ? c.hands.l : body(c.pos, c.ry, CARRY) };
}
export function boardAt(t) {
  const doors = P_DOOR.map((_, d) => doorAng(d, t));
  const reveal = BOARD.breakers.map(b => revealOf(b, t));
  const thermal = reveal.reduce((a, v) => a + v, 0) / reveal.length;
  const i = SCAN.findIndex(([s0, s1]) => t >= s0 - 0.06 && t <= s1 + 0.06);
  let beam = { on: false };
  if (i >= 0) {
    const e = IN.eletricista.at(t), l = elecHands(t, e).hands.l || body(e.pos, e.ry, CAM_HOLD), f = [Math.sin(e.ry), 0, Math.cos(e.ry)];
    const u = K01((t - SCAN[i][0]) / (SCAN[i][1] - SCAN[i][0]));
    beam = { on: true, cab: i, u, from: [l[0] + 0.07 * f[0], l[1] + 0.03, l[2] + 0.07 * f[2]], to: bW([bxs(i), yScan(u), BOARD.plate - 0.1]) };
  }
  const lock = { frame: t < LOTO_T.belt ? 'belt' : t < LOTO_T.board ? 'hand' : 'board', glow: smooth(range(t, ...LOTO_T.glow)) };
  return { doors, reveal, thermal, beam, lock, circuits: P_DOOR.map(p => smooth(range(t, p + 0.36, p + 0.86))) };
}
