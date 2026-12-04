// coat.js — pintura do costado por cobertura no tempo (spec §9.6, Task 12). Módulo puro: sem three.js.
//
// Cada camada tem um campo de cobertura no tempo: um ponto (x, y) do costado (x local do navio, popa −49 → proa +44;
// y em metros; lado −1 bombordo, +1 boreste) recebe material quando o bico passa por ele. A ordem é sempre
// ferrugem → metal jateado (jato) → primer → tinta, e nada fica abaixo da linha d'água (bota em 1,25 m).
//   • Passadas: golpes horizontais de 1,2 m (PANEL.x), de cima para baixo, faixa (leque) de 0,5 m com 50% de
//     sobreposição; o gatilho fecha na virada. Cada passada deposita DEP da camada (tinta 0,6: a primeira demão é
//     translúcida e a sobreposição fica opaca); cada camada fica 1 cm dentro da anterior (leque e pontas).
//   • Brilho úmido (primer e tinta): cai de 1 a 0 em WET = 1,5 s desde a última passada sobre o ponto.
//   • O resto do costado fica pronto fora do quadro (FILL: um instante por bordo em que a câmera não o vê).
// O vessels.js reproduz coverAt em GLSL (coatGLSL) com as mesmas passadas; o people.js move a pistola por nozzleAt; o
// tools/test_coat.mjs confere a cobertura contra o bico e contra a câmera do diretor.
import { rel } from './timeline.js';

export const WATERLINE = 1.25;
export const LAYERS = ['jato', 'primer', 'tinta'];
export const WET = 1.5;
// painel do 2.3/2.1 no costado de bombordo, à frente do espringue de ré (cabeço em z = −16): mundo z ≈ −19, 2 m acima do cais
export const PANEL = { side: -1, x: [18.4, 19.6], rows: [5.85, 5.6], mid: 5.725 };
const FAN = [0.25, 0.24, 0.23];     // meia altura do leque por camada (m)
const INSET = [0, 0.02, 0.04];      // recuo das pontas da passada por camada (m)
const DEP = [1, 0.7, 0.6];          // fração depositada por passada
const EDGE = 0.012, LEAD = 0.03;    // borda do leque; meia largura do leque ao longo da passada

const STROKE = 0.40;                // 1,2 m em 0,40 s (golpe rápido de pistola); viradas de 0,08 s entre passadas
// [camada, início, faixa (y), sentido (+1 popa → proa)]
const PLAN = [
  [0, rel('s2.3', 0.55), PANEL.rows[0], 1], [0, rel('s2.3', 1.03), PANEL.rows[1], -1],
  [1, rel('s2.3', 1.95), PANEL.rows[0], 1], [1, rel('s2.3', 2.43), PANEL.rows[1], -1],
  [2, rel('s2.1', 0.35), PANEL.rows[0], 1], [2, rel('s2.1', 0.83), PANEL.rows[1], -1], [2, rel('s2.1', 1.31), PANEL.mid, 1],
];
export const STROKES = PLAN.map(([layer, t0, y, dir], i) => ({
  i, layer, side: PANEL.side, y, t0, t1: t0 + STROKE,
  xa: dir > 0 ? PANEL.x[0] : PANEL.x[1], xb: dir > 0 ? PANEL.x[1] : PANEL.x[0],
}));
// resto do costado pronto fora do quadro (tools/test_coat.mjs confere que a câmera não vê o bordo nesse instante):
// boreste durante o 2.4 (câmera no convés, do lado do cais), bombordo com a câmera debaixo d'água do 2.2, por boreste
export const FILL = { port: rel('s2.2', 1.0), stbd: rel('s2.4', 1.0) };
const fillOf = (side) => side < 0 ? FILL.port : FILL.stbd;

// agenda do processo (s): plataforma, pintor e ferramentas (painting.js; tools/test_coat.mjs e test_people.cjs)
export const PAINT_T = {
  drive: [rel('section', -3.2), rel('section', 2.8)],        // a plataforma chega pelo cais (giroflex aceso), pintor ao lado com o controle
  outriggers: [rel('section', 2.85), rel('s1.1', 0.35)],    // sapatas baixam
  park: [rel('s1.1', 0.4), rel('s1.1', 5.4)],                // lança gira devagar e põe o cesto no chão, junto à borda do cais
  toCart: [rel('section', 2.9), rel('s1.1', 1.4)],           // pintor vai à unidade de pintura
  pickHose: [rel('s1.1', 1.4), rel('s1.1', 2.2)],            // pega as pontas das mangueiras
  carryHose: [rel('s1.1', 2.2), rel('s1.1', 3.4)],           // leva até o engate na frente do chassi
  couple: [rel('s1.1', 3.4), rel('s1.2', 1.0)],              // acopla (as mangueiras ficam estendidas no meio do engate)
  backToCart: [rel('s1.2', 1.1), rel('s1.2', 2.3)],          // volta à unidade e confere a bomba até a hora de subir
  walk: [rel('s6.4', -2.2), rel('s6.4', 1.1)],               // pintor sai da unidade e vai ao cesto
  board: [rel('s6.4', 1.1), rel('s6.4', 1.5)],               // entra no cesto (no chão)
  clip: [rel('s6.4', 1.5), rel('s6.4', 1.85)],               // prende o talabarte (o gancho fecha em clip[1] − 0,05)
  takeBlast: [rel('s6.4', 1.85), rel('s6.4', 2.0)],          // pega o bico de jato no corrimão
  raise: [rel('s6.4', 1.88), rel('s2.3', 0.52)],             // cesto sobe até a faixa de trabalho
  swap: [rel('s2.3', 1.43), rel('s2.3', 1.95)],              // pendura o bico de jato e pega a pistola de primer
  gunSwap: [rel('s2.3', 2.83), rel('s2.1', 0.35)],           // pendura a pistola de primer e pega a de tinta
  hangGun: [rel('s2.1', 1.71), rel('s2.1', 2.1)],            // fecha e pendura a pistola
  lower: [rel('s2.1', 2.15), rel('s2.1', 3.78)],             // cesto desce e recua até o chão
  unclip: [rel('s2.4', 0.8), rel('s2.4', 1.0)],             // (já fora do quadro) solta o talabarte, sai e volta à unidade
  stepOut: [rel('s2.4', 1.0), rel('s2.4', 1.3)],
  back: [rel('s2.4', 1.35), rel('s2.4', 3.3)],               // vai ao engate na frente do chassi
  decouple: [rel('s2.4', 3.3), rel('s2.2', 0.9)],            // desacopla (as mangueiras voltam enroladas à unidade)
  coil: [rel('s2.2', 0.9), rel('s2.2', 1.6)],
  stowHose: [rel('s2.2', 1.6), rel('s2.2', 2.4)],
  toDrive: [rel('s2.2', 2.4), rel('s2.2', 3.6)],             // posto ao lado do chassi, com o controle
  stow: [rel('s2.2', 2.6), rel('s2.2', 7.1)],                // lança volta à posição de transporte
  legsUp: [rel('s2.2', 7.2), rel('s2.2', 7.7)],              // sapatas sobem
  leave: [rel('s2.2', 7.8), rel('s2.2', 13.8)],              // plataforma vai embora rodando, pintor ao lado
};
// instantes das trocas fora do quadro e onde acontecem (tools/test_coat.mjs confere a câmera do diretor)
// cesto de trabalho com o guarda-corpo a ~0,5 m do costado (casco em x ≈ 2,45): o pintor alcança a pistola sem esticar o braço
export const MEWP = { park: [-3.45, 2.5, -19.0], away: -26.0, pivotH: 1.62, Lmin: 2.45, Lmax: 4.7, attach: 0.46, attachH: 0.32,
  rest: [-0.5, 2.55, -19.0], work: [1.5, 4.52, -19.0], stowTheta: -0.25 };
export const CART = [-5.7, 2.5, -16.6];
// postos do pintor no cais: ao lado do chassi (dirigindo), na unidade, no engate (frente do chassi), no portão do cesto (no chão)
export const POSTS = { drive: [-5.2, 2.5, -18.4], cart: [-4.95, 2.5, -16.6], couple: [-3.45, 2.5, -16.95], gate: [-0.8, 2.5, -17.95] };
const CONNECT_T = (PAINT_T.couple[0] + PAINT_T.couple[1]) / 2, DISCONNECT_T = (PAINT_T.decouple[0] + PAINT_T.decouple[1]) / 2;
export const SWAPS = [
  { what: 'mangueiras ligadas', t: CONNECT_T, at: [CART, [MEWP.park[0], 3.0, -17.6], [(CART[0] + MEWP.park[0]) / 2, 2.6, -17.1]] },
  { what: 'mangueiras recolhidas', t: DISCONNECT_T, at: [CART, [MEWP.park[0], 3.0, -17.6], [(CART[0] + MEWP.park[0]) / 2, 2.6, -17.1]] },
];
export const HOSES_T = { connect: CONNECT_T, disconnect: DISCONNECT_T };

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const sstep = (a, b, v) => { const u = clamp01((v - a) / (b - a)); return u * u * (3 - 2 * u); };
const fan = (dy, h) => 1 - sstep(h - EDGE, h, Math.abs(dy));
const ends = (s, x) => { const lo = Math.min(s.xa, s.xb) + INSET[s.layer], hi = Math.max(s.xa, s.xb) - INSET[s.layer]; return sstep(lo - 0.01, lo + 0.01, x) * (1 - sstep(hi - 0.01, hi + 0.01, x)); };
const passTime = (s, x) => s.t0 + clamp01((x - s.xa) / (s.xb - s.xa)) * (s.t1 - s.t0);
// parcela da passada s sobre (x, y) no instante t (0 antes do bico chegar)
function strokeW(s, x, y, t) {
  if (t < s.t0) return 0;
  const xn = s.xa + (s.xb - s.xa) * clamp01((t - s.t0) / (s.t1 - s.t0)), dir = Math.sign(s.xb - s.xa);
  return DEP[s.layer] * fan(y - s.y, FAN[s.layer]) * ends(s, x) * sstep(-LEAD, LEAD, (xn - x) * dir);
}
// cobertura de cada camada em (lado, x, y) no instante t: { a: [jato, primer, tinta], last: [instantes da última passada] }
export function coverAt(side, x, y, t) {
  const keep = [1, 1, 1], last = [-1e4, -1e4, -1e4];
  if (y < WATERLINE) return { a: [0, 0, 0], last };
  const F = fillOf(side);
  if (t >= F) return { a: [1, 1, 1], last: [F - 100, F - 100, F - 100] };
  for (const s of STROKES) {
    if (s.side !== side) continue;
    const w = strokeW(s, x, y, t);
    if (w <= 0) continue;
    keep[s.layer] *= 1 - w;
    if (w > 0.05) last[s.layer] = Math.max(last[s.layer], passTime(s, x));
  }
  return { a: keep.map(k => 1 - k), last };
}
// brilho úmido de uma camada (1 = recém-pintado; 0 = seco)
export const wetOf = (last, t) => { const d = t - last; return d < 0 ? 0 : (1 - clamp01(d / WET)) ** 1.5; };
export function wetAt(side, x, y, t, layer = 2) { const c = coverAt(side, x, y, t); return c.a[layer] > 0.01 ? wetOf(c.last[layer], t) : 0; }

// bico no instante t: { x, y, on, layer, tool } (x, y no costado; tool 'jato' | 'pistola' | null). Entre passadas o bico
// anda em curva suave até o começo da próxima, com o gatilho fechado.
const ease = (u) => { u = clamp01(u); return u * u * (3 - 2 * u); };
const midOf = (w) => (w[0] + w[1]) / 2;
// ferramenta na mão do pintor: bico de jato → pistola de primer → pistola de tinta (cada uma na sua mangueira)
export function toolAt(t) {
  const T = PAINT_T;
  return t < T.takeBlast[1] ? null : t < midOf(T.swap) ? 'jato' : t < midOf(T.gunSwap) ? 'primer' : t < midOf(T.hangGun) ? 'tinta' : null;
}
export function nozzleAt(t) {
  const S = STROKES, tool = toolAt(t);
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    if (t >= s.t0 && t <= s.t1) return { x: s.xa + (s.xb - s.xa) * (t - s.t0) / (s.t1 - s.t0), y: s.y, on: true, layer: s.layer, tool, stroke: i };
    const n = S[i + 1];
    if (n && t > s.t1 && t < n.t0) {   // virada (ou troca de ferramenta): gatilho fechado, curva suave até a próxima passada
      const u = ease((t - s.t1) / (n.t0 - s.t1));
      return { x: s.xb + (n.xa - s.xb) * u, y: s.y + (n.y - s.y) * u, on: false, layer: n.layer, tool, turn: true };
    }
  }
  if (t < S[0].t0) return { x: S[0].xa, y: S[0].y, on: false, layer: 0, tool };
  const e = S[S.length - 1];
  return { x: e.xb, y: e.y, on: false, layer: e.layer, tool };
}
// frações do painel cobertas (média numa grade) — status e teste de monotonia
export function panelCover(t, n = 13, m = 9) {
  const out = [0, 0, 0], [x0, x1] = PANEL.x, y0 = PANEL.rows[1] - FAN[0], y1 = PANEL.rows[0] + FAN[0];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const c = coverAt(PANEL.side, x0 + (x1 - x0) * (i + 0.5) / n, y0 + (y1 - y0) * (j + 0.5) / m, t);
    for (let k = 0; k < 3; k++) out[k] += c.a[k] / (n * m);
  }
  return out;
}

// ---------------------------------------------------------------- GLSL (vessels.js): mesma função no shader
export const COAT_NS = 8;
export function coatUniforms() {
  const A = [], B = [];
  for (let i = 0; i < COAT_NS; i++) {
    const s = STROKES[i];
    A.push(s ? [s.xa, s.xb, s.y, s.side] : [0, 0, 0, 0]); B.push(s ? [s.t0, s.t1, s.layer, 0] : [0, 0, -1, 0]);
  }
  return { A, B, fill: [FILL.port, FILL.stbd] };
}
export const coatGLSL = `
#define COAT_NS ${COAT_NS}
uniform float uCoatT;
uniform vec4 uCoatA[COAT_NS];
uniform vec4 uCoatB[COAT_NS];
uniform vec2 uCoatFill;
float coatSS(float a, float b, float v) { float u = clamp((v - a) / (b - a), 0.0, 1.0); return u * u * (3.0 - 2.0 * u); }
// a = cobertura (jato, primer, tinta); w = brilho úmido (primer, tinta)
void coatLayers(vec3 p, out vec3 a, out vec2 w) {
  vec3 keep = vec3(1.0); vec2 last = vec2(-1e4);
  float side = p.z < 0.0 ? -1.0 : 1.0;
  float F = side < 0.0 ? uCoatFill.x : uCoatFill.y;
  if (p.y < ${WATERLINE.toFixed(3)}) { a = vec3(0.0); w = vec2(0.0); return; }
  if (uCoatT >= F) { a = vec3(1.0); w = vec2(0.0); return; }
  for (int i = 0; i < COAT_NS; i++) {
    vec4 A = uCoatA[i]; vec4 B = uCoatB[i];
    if (B.z < -0.5 || A.w != side || uCoatT < B.x) continue;
    float h = B.z < 0.5 ? ${FAN[0]} : (B.z < 1.5 ? ${FAN[1]} : ${FAN[2]});
    float ins = B.z < 0.5 ? ${INSET[0].toFixed(3)} : (B.z < 1.5 ? ${INSET[1].toFixed(3)} : ${INSET[2].toFixed(3)});
    float dep = B.z < 0.5 ? ${DEP[0].toFixed(3)} : (B.z < 1.5 ? ${DEP[1].toFixed(3)} : ${DEP[2].toFixed(3)});
    float lo = min(A.x, A.y) + ins, hi = max(A.x, A.y) - ins, dir = sign(A.y - A.x);
    float xn = mix(A.x, A.y, clamp((uCoatT - B.x) / (B.y - B.x), 0.0, 1.0));
    float wv = dep * (1.0 - coatSS(h - ${EDGE}, h, abs(p.y - A.z))) * coatSS(lo - 0.01, lo + 0.01, p.x) * (1.0 - coatSS(hi - 0.01, hi + 0.01, p.x))
             * coatSS(-${LEAD}, ${LEAD}, (xn - p.x) * dir);
    if (wv <= 0.0) continue;
    float tp = B.x + clamp((p.x - A.x) / (A.y - A.x), 0.0, 1.0) * (B.y - B.x);
    if (B.z < 0.5) keep.x *= 1.0 - wv;
    else if (B.z < 1.5) { keep.y *= 1.0 - wv; if (wv > 0.05) last.x = max(last.x, tp); }
    else { keep.z *= 1.0 - wv; if (wv > 0.05) last.y = max(last.y, tp); }
  }
  a = 1.0 - keep;
  vec2 d = uCoatT - last;
  w = pow(1.0 - clamp(d / ${WET.toFixed(2)}, 0.0, 1.0), vec2(1.5)) * step(vec2(0.01), a.yz);
}
`;

// ---------------------------------------------------------------- plataforma elevatória (painting.js; tools/test_coat.mjs)
// Chassi com o comprimento ao longo do cais (z); giro no centro; lança telescópica com pino a pivotH do cais, rumo phi
// (0 = +x, para o navio; −π/2 = −z, para a traseira), elevação theta e comprimento L; o cesto pende de um suporte na ponta,
// nivelado e de frente para o rumo da lança. basket = centro do piso do cesto (mundo).
const trapU = (u, a) => { if (u <= 0) return 0; if (u >= 1) return 1; const v = 1 / (1 - a); return u < a ? v * u * u / (2 * a) : u > 1 - a ? 1 - v * (1 - u) ** 2 / (2 * a) : v * (u - a / 2); };
const inW = (t, w) => clamp01((t - w[0]) / (w[1] - w[0]));
const L3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export function basketOf(C, phi, theta, L) {
  const h = L * Math.cos(theta) + MEWP.attach;
  return [C[0] + Math.cos(phi) * h, C[1] + MEWP.pivotH + L * Math.sin(theta) - MEWP.attachH, C[2] + Math.sin(phi) * h];
}
export function boomOf(C, phi, B) {
  const h = (B[0] - C[0]) * Math.cos(phi) + (B[2] - C[2]) * Math.sin(phi) - MEWP.attach, v = B[1] + MEWP.attachH - C[1] - MEWP.pivotH;
  return { theta: Math.atan2(v, h), L: Math.hypot(h, v) };
}
export function mewpAt(t) {
  const T = PAINT_T, P = MEWP;
  const dIn = trapU(inW(t, T.drive), 0.2), dOut = trapU(inW(t, T.leave), 0.2);
  const z = t < T.leave[0] ? P.away + (P.park[2] - P.away) * dIn : P.park[2] + (P.away - P.park[2]) * dOut;
  const C = [P.park[0], P.park[1], z];
  const legs = sstep(T.outriggers[0], T.outriggers[1], t) * (1 - sstep(T.legsUp[0], T.legsUp[1], t));
  const S = { phi: -Math.PI / 2, theta: P.stowTheta, L: P.Lmin }, R = { phi: 0, ...boomOf(P.park, 0, P.rest) };
  const swing = (u) => ({ phi: -Math.PI / 2 * (1 - sstep(0.12, 0.88, u)), theta: S.theta + (R.theta - S.theta) * ease(u) + 0.3 * Math.sin(Math.PI * u), L: S.L + (R.L - S.L) * ease(u) });
  let b = S, raise = 0, B = null;
  if (t >= T.park[0] && t < T.park[1]) b = swing(inW(t, T.park));
  else if (t >= T.park[1] && t < T.raise[0]) b = R;
  else if (t >= T.raise[0] && t < T.lower[0]) { raise = trapU(inW(t, T.raise), 0.2); B = L3(P.rest, P.work, raise); }
  else if (t >= T.lower[0] && t < T.stow[0]) { raise = 1 - trapU(inW(t, T.lower), 0.2); B = L3(P.rest, P.work, raise); }
  else if (t >= T.stow[0] && t < T.stow[1]) b = swing(1 - inW(t, T.stow));
  if (B) b = { phi: 0, ...boomOf(C, 0, B) };
  const basket = B || basketOf(C, b.phi, b.theta, b.L);
  const moving = (dIn > 0 && dIn < 1) || (dOut > 0 && dOut < 1);
  const boomMoving = (t > T.park[0] && t < T.park[1]) || (t > T.raise[0] && t < T.raise[1]) || (t > T.lower[0] && t < T.lower[1]) || (t > T.stow[0] && t < T.stow[1]);
  return { chassis: C, drive: dIn, leave: dOut, outriggers: legs, yaw: b.phi, theta: b.theta, L: b.L, basket, raise,
    clipped: t >= T.clip[1] - 0.05 && t < T.unclip[0] + 0.3, aboard: t >= T.board[1] && t < T.stepOut[0] + 0.15,
    beacon: moving || boomMoving, moving, boomMoving, hoses: t >= HOSES_T.connect && t < HOSES_T.disconnect, tool: toolAt(t) };
}
