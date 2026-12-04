// ndt.js — inspeções e ensaios (spec §6, ato 5, 1:48–1:59):
//   5.1 END: macro do yoke de partículas magnéticas na solda do 1.1 (chapa nova da borda falsa de bombordo); as partículas
//       fluorescentes convergem para a linha da trinca na margem do cordão sob a luz UV; no corte por forma (trinca → linha de
//       base) o mesmo inspetor passa a sonda angular de ultrassom pela solda e o eco da falha sobe na tela do aparelho;
//   5.2 teste de carga: bolsa d'água pendurada no gancho do guindaste de ré do Parcel, célula de carga (elo) com leitura
//       gráfica sem número (mostrador holográfico), bomba enchendo a bolsa e área isolada com cones (safety['5.2']);
//   5.3 calibração: manômetro na bomba comparadora com calibrador digital de referência ao lado; o ponteiro passa do valor,
//       oscila e assenta na referência, e o calibrador marca OK;
//   5.4 salvatagem: turco de ré da baleeira de bombordo inspecionado por prestador habilitado — anel de varredura percorre
//       coluna, braço e tirador; etiqueta de PENDENTE para INSPECIONADO.
// Tudo fica no grupo do navio (acompanha balanço e partida) e só aparece na janela INSPECT.show do diretor.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './kit.js';
import * as fx from './fx.js';
import { worker } from './people.js';
import { POSES, blend } from './figure.js';
import { trafficCone } from './handling.js';
import { parcelDosReis, DAVIT } from './vessels.js';
import { SHIP, BERTH, SPOTS, INSPECT, stateAt, shipToWorld, toShipLocal, camPathAt } from './director.js';
import { rel } from './timeline.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), YUP = V(0, 1, 0);
const DECK = SHIP.deckY, BOAT = 8.646;   // convés principal e convés das baleeiras (raycast no Parcel)
const A = INSPECT.at;
const NEON = K.BRAND.neon, OKC = 0x3dff8a, ACCENT = 0xff6a1a, UVC = 0x7a4dff, INK = 0xc6ff3a;
const hot = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
const fade = (t, a, b, c, d) => K.smooth(K.range(t, a, b)) * (1 - K.smooth(K.range(t, c, d)));
const merge = (list) => mergeGeometries(list.filter(Boolean).map(g => (g.index ? g.toNonIndexed() : g)), false);
function mk(g, m, name, cast = true) { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = true; o.userData.noEdges = true; return o; }
const qTo = (d) => new THREE.Quaternion().setFromUnitVectors(YUP, d.clone().normalize());
const mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
function cylAt(r, a, b, seg = 10, r2 = r) { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r, Math.max(1e-3, d.length()), seg); g.applyQuaternion(qTo(d)); g.translate(...mid(a, b)); return g; }
function barAt(w, th, a, b) { const d = b.clone().sub(a), g = new THREE.BoxGeometry(w, Math.max(1e-3, d.length()), th); g.applyQuaternion(qTo(d)); g.translate(...mid(a, b)); return g; }
const curveOf = (pts, closed = false) => new THREE.CatmullRomCurve3(pts.map(p => (p.isVector3 ? p : V(...p))), closed, 'centripetal');
const tube = (pts, r, seg = 32, rad = 8, closed = false) => new THREE.TubeGeometry(curveOf(pts, closed), seg, r, rad, closed);
const basisQ = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
const rbox = (w, h, d, r = 0.01, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, r);
function canvasTex(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  return { c, g: c.getContext('2d'), tx };
}
const glowMat = (color, k, o = {}) => K.realize(new THREE.MeshBasicMaterial({ color: hot(color, k), transparent: true, opacity: o.opacity ?? 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: o.side ?? THREE.FrontSide }));
const M = {
  steel: () => K.mat(0x6f767b, { rough: 0.35, metal: 0.85 }),
  galv: () => K.mat(0xa9b0b4, { rough: 0.4, metal: 0.8 }),
  chrome: () => K.mat(0xd4d8db, { rough: 0.18, metal: 0.95 }),
  dark: () => K.mat(0x1d2024, { rough: 0.55 }),
  rubber: () => K.mat(0x17191b, { rough: 0.85 }),
  red: () => K.mat(0xb8321c, { rough: 0.42, metal: 0.25 }),
  yellow: () => K.mat(0xf2b705, { rough: 0.5 }),
  case: () => K.mat(0x262a2e, { rough: 0.62 }),
  blue: () => K.mat(0x1f5fa8, { rough: 0.35, metal: 0.45 }),
  bag: () => K.mat(0xf2b20f, { rough: 0.36, metal: 0.0 }),
  strap: () => K.mat(0xe8a812, { rough: 0.8 }),
  table: () => K.mat(0x7d858b, { rough: 0.5, metal: 0.4 }),
  glass: () => K.mat(0xffffff, { rough: 0.04, metal: 0.0, opacity: 0.14 }),
};

// ---------------------------------------------------------------- telas (canvas)
// A-scan do aparelho de ultrassom: linha de base a 80% da altura (fica na origem da tela — corte por forma com a trinca)
function drawAscan(T, { echo, probe, t, gate }) {
  const { c, g } = T, W = c.width, H = c.height;
  g.fillStyle = '#070d0a'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#122019'; g.fillRect(0, 0, W, 34);
  g.font = '600 19px sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#9fe8b0';
  TXT(g, 'UT  ·  SONDA ANGULAR  ·  GANHO', 14, 18);
  g.fillStyle = '#2c5a3e'; g.fillRect(W * 0.52, 12, 90, 12); g.fillStyle = '#9fe8b0'; g.fillRect(W * 0.52, 12, 62, 12);
  g.textAlign = 'right'; g.fillStyle = gate ? '#ff6a1a' : '#5f8f72'; TXT(g, gate ? 'ALARME A' : 'PORTA A', W - 14, 18); g.textAlign = 'left';
  const x0 = 18, x1 = W - 18, yb = Math.round(H * 0.8), top = 50, gh = yb - top;
  g.strokeStyle = '#1b3527'; g.lineWidth = 1;
  for (let i = 0; i <= 10; i++) { const x = x0 + (x1 - x0) * i / 10; g.beginPath(); g.moveTo(x, top); g.lineTo(x, yb); g.stroke(); }
  for (let j = 0; j <= 5; j++) { const y = top + gh * j / 5; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
  // porta (gate) A
  const gx0 = 0.44, gx1 = 0.68, gy = 0.45;
  g.strokeStyle = gate ? '#ff6a1a' : '#3fd0e0'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0 + (x1 - x0) * gx0, yb - gh * gy); g.lineTo(x0 + (x1 - x0) * gx1, yb - gh * gy); g.stroke();
  // traço retificado: pulso inicial, grama de ruído, eco da falha e um eco secundário
  const R = K.rng(1 + Math.floor(t * 30)), xf = 0.55 + 0.03 * (probe - 0.7), amp = (u) => {
    const pulse = 0.98 * Math.exp(-(((u - 0.045) / 0.016) ** 2)), fl = 0.84 * echo * Math.exp(-(((u - xf) / 0.011) ** 2)), sec = 0.22 * echo * Math.exp(-(((u - xf - 0.13) / 0.012) ** 2));
    return Math.min(1, pulse + fl + sec + 0.035 * R() * (1 - 0.6 * u));
  };
  g.beginPath(); g.moveTo(x0, yb);
  const N = 220, ys = [];
  for (let i = 0; i <= N; i++) { const u = i / N, y = yb - gh * amp(u); ys.push(y); g.lineTo(x0 + (x1 - x0) * u, y); }
  g.lineTo(x1, yb); g.closePath(); g.fillStyle = 'rgba(190,255,60,0.14)'; g.fill();
  g.beginPath(); ys.forEach((y, i) => { const x = x0 + (x1 - x0) * i / N; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
  g.strokeStyle = '#d6ff3a'; g.lineWidth = 3; g.shadowColor = '#c6ff3a'; g.shadowBlur = 8; g.stroke(); g.shadowBlur = 0;
  g.fillStyle = gate ? '#ff6a1a' : '#5f8f72'; g.font = '600 16px sans-serif'; TXT(g, gate ? 'INDICAÇÃO NA PORTA A' : 'SEM INDICAÇÃO', 14, H - 20);
  if (gate) { const xm = x0 + (x1 - x0) * xf; g.beginPath(); g.moveTo(xm, top - 4); g.lineTo(xm - 9, top - 18); g.lineTo(xm + 9, top - 18); g.closePath(); g.fill(); }
  T.tx.needsUpdate = true;
}
// mostrador holográfico da célula de carga: arco de 240°, faixa alvo, preenchimento ciano (verde e ✓ na carga mantida); sem números
function drawLoadDial(T, { reading, hold }) {
  const { c, g } = T, W = c.width, cx = W / 2, cy = W / 2 + 18, r = W * 0.36;
  g.clearRect(0, 0, W, W);
  const a0 = Math.PI * (5 / 6), sweep = Math.PI * (4 / 3), col = hold > 0.5 ? '#3dff8a' : '#3fd0e0';
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(63,208,224,0.22)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r + 34, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(63,208,224,0.18)'; g.lineWidth = 30; g.beginPath(); g.arc(cx, cy, r, a0, a0 + sweep); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, r + 24, a0 + sweep * 0.9, a0 + sweep); g.stroke();
  for (let i = 0; i <= 24; i++) {
    const a = a0 + sweep * i / 24, l = i % 6 ? 10 : 20;
    g.strokeStyle = 'rgba(160,240,255,0.55)'; g.lineWidth = i % 6 ? 2 : 4;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * (r - 24), cy + Math.sin(a) * (r - 24)); g.lineTo(cx + Math.cos(a) * (r - 24 - l), cy + Math.sin(a) * (r - 24 - l)); g.stroke();
  }
  if (reading > 0.002) { g.shadowColor = col; g.shadowBlur = 24; g.strokeStyle = col; g.lineWidth = 30; g.beginPath(); g.arc(cx, cy, r, a0, a0 + sweep * reading); g.stroke(); g.shadowBlur = 0; }
  const ae = a0 + sweep * reading; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx + Math.cos(ae) * r, cy + Math.sin(ae) * r, 9, 0, Math.PI * 2); g.fill();
  // ícone central: peso suspenso no gancho; na carga mantida, ✓
  g.lineWidth = 9; g.strokeStyle = col; g.fillStyle = col;
  if (hold > 0.5) { g.beginPath(); g.moveTo(cx - 56, cy + 2); g.lineTo(cx - 14, cy + 44); g.lineTo(cx + 62, cy - 42); g.stroke(); }
  else {
    g.beginPath(); g.arc(cx, cy - 46, 15, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx - 30, cy - 22); g.lineTo(cx + 30, cy - 22); g.lineTo(cx + 50, cy + 48); g.lineTo(cx - 50, cy + 48); g.closePath(); g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
  }
  T.tx.needsUpdate = true;
}
// todo texto das telas passa por TXT: se algum algarismo for escrito, status().digits denuncia (spec: nenhuma leitura numérica)
let digitsSeen = false;
function TXT(g, s, x, y) { s = String(s); if (/[0-9]/.test(s)) digitsSeen = true; g.fillText(s, x, y); }
// mostrador do manômetro de bordo: arco de 270°, marcas maiores/médias/menores e faixa vermelha no fim; sem números
function drawGaugeFace(T) {
  const { c, g } = T, W = c.width, cx = W / 2, cy = W / 2, r = W / 2;
  g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, W, W);
  const ang = (v) => (-135 + 270 * v) * Math.PI / 180, P = (v, rr) => [cx + Math.sin(ang(v)) * rr, cy - Math.cos(ang(v)) * rr];
  g.strokeStyle = '#c4271c'; g.lineWidth = 12; g.beginPath(); g.arc(cx, cy, r * 0.8, ang(0.875) - Math.PI / 2, ang(1) - Math.PI / 2); g.stroke();
  g.strokeStyle = '#111'; g.lineCap = 'butt';
  for (let i = 0; i <= 80; i++) {
    const major = i % 10 === 0, midT = i % 5 === 0, [ax, ay] = P(i / 80, r * 0.86), [bx, by] = P(i / 80, r * (major ? 0.68 : midT ? 0.74 : 0.79));
    g.lineWidth = major ? 7 : midT ? 4 : 2; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  }
  g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 40px sans-serif'; TXT(g, 'bar', cx, cy + r * 0.34);
  g.font = '600 22px sans-serif'; g.fillStyle = '#5a5f63'; TXT(g, 'GLICERINA · INOX', cx, cy + r * 0.52);
  g.fillStyle = '#01435d'; g.fillRect(cx - 54, cy - r * 0.44, 108, 6);
  T.tx.needsUpdate = true;
}
// visor do calibrador de referência (sem números): barra da pressão com as cinco marcas de patamar, um ponto por patamar
// assentado e, no fim, o visto de conformidade
function drawCalib(T, { ref, done }) {
  const { c, g } = T, W = c.width, H = c.height;
  g.fillStyle = '#b9d8c0'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(0, 0, W, 40);
  g.fillStyle = '#16261c'; g.font = '800 26px sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; TXT(g, 'REF', 14, 21);
  g.textAlign = 'right'; g.font = '700 24px sans-serif'; TXT(g, 'bar', W - 14, 21);
  const x0 = 22, x1 = W - 22, y0 = 82, h = 46;
  g.strokeStyle = '#16261c'; g.lineWidth = 3; g.strokeRect(x0, y0, x1 - x0, h);
  g.fillStyle = '#16261c'; g.fillRect(x0 + 4, y0 + 4, (x1 - x0 - 8) * Math.min(1, ref), h - 8);
  for (let k = 1; k <= 5; k++) { const x = x0 + (x1 - x0) * k / 5; g.fillRect(x - 2, y0 - 14, 4, 12); }
  for (let k = 0; k < 5; k++) { const x = x0 + 18 + k * ((x1 - x0 - 36) / 4); g.beginPath(); g.arc(x, 168, 11, 0, Math.PI * 2); if (k < done) g.fill(); else { g.lineWidth = 3; g.stroke(); } }
  if (done >= 5) { g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(W / 2 - 40, 208); g.lineTo(W / 2 - 12, 230); g.lineTo(W / 2 + 40, 196); g.stroke(); g.font = '800 26px sans-serif'; g.textAlign = 'left'; TXT(g, 'OK', W / 2 + 54, 214); }
  T.tx.needsUpdate = true;
}
// tela do laptop: instrumento × padrão com a reta ideal, a faixa de tolerância e os pontos (cada um entra com um anel)
function drawPlot(T, { pts, born, t }) {
  const { c, g } = T, W = c.width, H = c.height;
  g.fillStyle = '#f5f7f8'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#01435d'; g.fillRect(0, 0, W, 42);
  g.fillStyle = '#ffffff'; g.font = '700 21px Montserrat, Inter, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; TXT(g, 'CALIBRAÇÃO · MANÔMETRO DE BORDO', 16, 22);
  const L = 70, R = W - 30, B = H - 52, Tp = 66, X = (v) => L + (R - L) * v, Y = (v) => B - (B - Tp) * v;
  g.strokeStyle = '#c9d2d6'; g.lineWidth = 1;
  for (let i = 0; i <= 5; i++) { g.beginPath(); g.moveTo(X(i / 5), Tp); g.lineTo(X(i / 5), B); g.stroke(); g.beginPath(); g.moveTo(L, Y(i / 5)); g.lineTo(R, Y(i / 5)); g.stroke(); }
  g.fillStyle = 'rgba(143,195,71,0.22)'; g.beginPath(); g.moveTo(X(0), Y(0.03)); g.lineTo(X(1), Y(1.03)); g.lineTo(X(1), Y(0.97)); g.lineTo(X(0), Y(-0.03)); g.closePath(); g.fill();
  g.strokeStyle = '#01435d'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(1), Y(1)); g.stroke();
  g.strokeStyle = '#33393e'; g.lineWidth = 2; g.beginPath(); g.moveTo(L, Tp); g.lineTo(L, B); g.lineTo(R, B); g.stroke();
  g.fillStyle = '#33393e'; g.font = '600 16px Montserrat, Inter, sans-serif'; g.textAlign = 'center'; TXT(g, 'PADRÃO', (L + R) / 2, H - 22);
  g.save(); g.translate(26, (Tp + B) / 2); g.rotate(-Math.PI / 2); TXT(g, 'INSTRUMENTO', 0, 0); g.restore();
  pts.forEach(([s, r], k) => {
    if (born[k] == null || t < born[k]) return;
    const a = Math.min(1, (t - born[k]) / 0.12), x = X(s), y = Y(s + (r - s) * 3);
    g.fillStyle = '#d23a26'; g.beginPath(); g.arc(x, y, 7 * a, 0, Math.PI * 2); g.fill();
    const ring = Math.min(1, (t - born[k]) / 0.35); if (ring < 1) { g.strokeStyle = `rgba(210,58,38,${1 - ring})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 8 + 20 * ring, 0, Math.PI * 2); g.stroke(); }
  });
  if (pts.every((p, k) => born[k] != null && t >= born[k] + 0.1)) {
    g.strokeStyle = '#3d9a3f'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(R - 96, Tp + 34); g.lineTo(R - 80, Tp + 50); g.lineTo(R - 52, Tp + 18); g.stroke();
    g.fillStyle = '#3d9a3f'; g.font = '800 18px Montserrat, Inter, sans-serif'; g.textAlign = 'left'; TXT(g, 'CONFORME', R - 150, Tp + 74);
  }
  T.tx.needsUpdate = true;
}
function radialTex(inner, outer) {
  const T = canvasTex(128, 128), g = T.g, gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); T.tx.needsUpdate = true; return T.tx;
}

// ---------------------------------------------------------------- módulo
export function ndt(tex = {}, opts = {}) {
  const group = new THREE.Group(); group.name = 'ensaios';
  let ship = opts.ship;
  if (!ship) { ship = new THREE.Group(); ship.position.set(BERTH.x, 0, BERTH.z); ship.rotation.y = BERTH.ry; group.add(ship); }
  const onShip = new THREE.Group(); onShip.name = 'ensaios:conves'; ship.add(onShip);
  const camLocal = (t) => V(...toShipLocal(BERTH, camPathAt(t).pos));
  const toP = (W, v) => v.clone().sub(W.group.position).applyAxisAngle(YUP, -W.group.rotation.y);   // ponto do navio → referencial da pessoa
  const shipLocalOf = (o, p = V()) => ship.worldToLocal(o.localToWorld(p.clone()));            // ponto de um objeto em coordenadas do navio
  const berthWorld = (v) => shipToWorld(v.x, v.y, v.z);                                       // navio atracado, sem balanço (referencial dos SPOTS)

  // ================================================================ 5.1 END na solda do 1.1: VT, LP, PM e UT pela mão do inspetor
  // Um inspetor ajoelhado diante da solda faz os quatro ensaios em sequência; cada ferramenta sai do estojo pela mão, vai à
  // chapa e volta: lanterna e calibre (VT), lata de penetrante, pano e lata de revelador (LP), yoke e tinta fluorescente sob a
  // lâmpada UV do suporte magnético (PM), bisnaga de gel e sonda angular ligada ao aparelho pendurado na borda falsa (UT).
  // Toda película (penetrante, revelador, tinta, gel) só cresce atrás do bico que a aplica (spec §9.6).
  const s51 = new THREE.Group(); s51.name = 'ensaios:5.1'; onShip.add(s51);
  const hull = ship.userData.hull, WX = toShipLocal(BERTH, SPOTS.weld)[0];
  const ZIN = -((hull ? hull.zs(WX, 4.1) : 9.4988) - 0.03), FACE = ZIN + 0.016;   // chapa nova do 1.1: 14 mm, face interna
  const SEAM = DECK + 0.565 + 0.004, TOE = SEAM + 0.012;                            // cordão (raio 12 mm) e sua margem superior
  const CX = A.crack[0], r51 = (x) => rel('s5.1', x), MT5 = INSPECT.methods;
  // superfície em z por altura: face da chapa nova, cordão em meia-lua (crista +4,3 mm) e face da borda falsa antiga
  const surfZ = (y) => { const d = (y - SEAM) / 0.012; if (y >= TOE) return FACE; if (d >= 0) return FACE + 0.0043 * Math.sqrt(1 - d * d); if (d > -1) return ZIN + (FACE + 0.0043 - ZIN) * Math.sqrt(1 - d * d); return ZIN; };
  // trinca: polilinha recortada na margem superior do cordão
  const CRACK = (() => { const R = K.rng(51), n = 12, out = []; for (let i = 0; i < n; i++) { const u = i / (n - 1), e = i && i < n - 1 ? 1 : 0; out.push(V(CX - 0.07 + 0.14 * u + e * (R() - 0.5) * 0.005, TOE + 0.0004 + e * (R() - 0.5) * 0.0035, FACE + 0.0011)); } return out; })();
  const segLen = CRACK.slice(1).map((p, i) => p.distanceTo(CRACK[i])), crackL = segLen.reduce((a, b) => a + b, 0);
  const crackAt = (u) => { let d = u * crackL; for (let i = 0; i < segLen.length; i++) { if (d <= segLen[i] || i === segLen.length - 1) return CRACK[i].clone().lerp(CRACK[i + 1], Math.min(1, d / segLen[i])); d -= segLen[i]; } return CRACK[0].clone(); };
  const tmpS = new THREE.Line3(), tmpQ = V();
  const distToCrack = (p) => { let best = 1e9; for (let i = 0; i < CRACK.length - 1; i++) { tmpS.set(CRACK[i], CRACK[i + 1]); tmpS.closestPointToPoint(p, true, tmpQ); best = Math.min(best, tmpQ.distanceTo(p)); } return best; };
  const crackC = CRACK.reduce((a, p) => a.add(p), V()).divideScalar(CRACK.length);
  { const tr = mk(new THREE.TubeGeometry(curveOf(CRACK), 48, 0.00035, 4), K.mat(0x050505, { rough: 0.9 }), 'trinca', false); tr.userData.open = true; s51.add(tr); }
  // cordão do 1.1 em detalhe para os macros (escamas em meia-lua; a margem de baixo desce até a face da borda falsa antiga);
  // o cordão liso do people.js fica escondido durante o ato 5
  { const x0 = WX - 0.05, x1 = WX + 0.4, NX = 760, NP = 13, pos = [], idx = [], uv = [];
    const BT = canvasTex(2048, 64), bg = BT.g, per = 2048 * 0.0026 / (x1 - x0), sk = 2048 * 0.0035 / (x1 - x0), RB = K.rng(1101);
    bg.fillStyle = '#4a4e51'; bg.fillRect(0, 0, 2048, 64);
    [[0, 12, 'rgba(150,110,60,0.4)'], [52, 12, 'rgba(60,80,150,0.35)']].forEach(([y, h, c]) => { bg.fillStyle = c; bg.fillRect(0, y, 2048, h); });   // revenido perto das margens
    for (let x0k = -2 * per; x0k < 2060; x0k += per * (0.8 + 0.4 * RB())) {   // escamas em meia-lua, espaçamento irregular: crista clara, vale escuro
      for (const [dx, col, w] of [[0, `rgba(165,170,174,${0.35 + 0.25 * RB()})`, 1.6 + RB()], [per * 0.5, `rgba(18,20,22,${0.3 + 0.2 * RB()})`, 2.0 + RB()]]) {
        bg.strokeStyle = col; bg.lineWidth = w; bg.beginPath();
        for (let v = 0; v <= 64; v += 4) { const c = Math.cos(-Math.PI / 2 + Math.PI * v / 64), x = x0k + dx + sk * (1 - c); if (v) bg.lineTo(x, v); else bg.moveTo(x, v); }
        bg.stroke();
      }
    }
    { const gr = bg.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(8,9,10,0.55)'); gr.addColorStop(0.3, 'rgba(8,9,10,0)'); gr.addColorStop(0.7, 'rgba(8,9,10,0)'); gr.addColorStop(1, 'rgba(8,9,10,0.55)'); bg.fillStyle = gr; bg.fillRect(0, 0, 2048, 64); }   // volume: margens mais escuras
    bg.fillStyle = 'rgba(15,16,18,0.8)'; bg.fillRect(0, 0, 2048, 2); bg.fillRect(0, 62, 2048, 2); BT.tx.needsUpdate = true;
    for (let i = 0; i <= NX; i++) {
      const x = x0 + (x1 - x0) * i / NX, end = K.smooth(K.clamp01(Math.min(x - x0, x1 - x) / 0.012));
      for (let j = 0; j < NP; j++) {
        const ph = -Math.PI / 2 + Math.PI * j / (NP - 1), c = Math.cos(ph), rip = 0.5 + 0.5 * Math.cos(2 * Math.PI * (x - x0 - 0.0035 * (1 - c)) / 0.0026);
        const bulge = (0.0034 + 0.0009 * rip) * (0.35 + 0.65 * end), hw = 0.012 * (0.75 + 0.25 * end);
        const z = ph >= 0 ? FACE + bulge * c : ZIN + (FACE + bulge - ZIN) * c;
        pos.push(x, SEAM + hw * Math.sin(ph), z); uv.push((x - x0) / (x1 - x0), j / (NP - 1));
      }
    }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NP - 1; j++) { const a = i * NP + j, b = a + NP; idx.push(a, b, a + 1, a + 1, b, b + 1); }   // normais para +z (lado da câmera)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const bd = mk(g, K.realize(new THREE.MeshStandardMaterial({ map: BT.tx, bumpMap: BT.tx, bumpScale: 1.2, roughness: 0.6, metalness: 0.35 })), 'cordao-detalhe', false);
    bd.userData.open = true; s51.add(bd); }   // casca sobre a chapa: só a face de cima existe
  let bead11;

  // ---- películas: faixa que acompanha o perfil da superfície, com uma coluna de alfa por posição em x (textura 256×1)
  const FILM_N = 256, SPRAY_R = 0.012;   // raio da mancha do jato no metal
  function speckle(seed, base, dots, n = 1400, edge = 0.18) {
    const T = canvasTex(512, 64), g = T.g, R = K.rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, 512, 64);
    for (let i = 0; i < n; i++) { g.fillStyle = dots[Math.floor(R() * dots.length)]; g.beginPath(); g.ellipse(R() * 512, R() * 64, 0.8 + R() * 2.6, 0.6 + R() * 1.6, R() * 3.14, 0, Math.PI * 2); g.fill(); }
    if (edge > 0) { g.globalCompositeOperation = 'destination-in'; const gr = g.createLinearGradient(0, 0, 0, 64);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(edge, 'rgba(0,0,0,1)'); gr.addColorStop(1 - edge, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 512, 64); g.globalCompositeOperation = 'source-over'; }
    T.tx.needsUpdate = true; return T.tx;
  }
  function film(name, x0, x1, y0, y1, o = {}) {
    const NX = 120, NY = 16, pos = [], uv = [], idx = [];
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NY; j++) { const x = x0 + (x1 - x0) * i / NX, y = y0 + (y1 - y0) * j / NY; pos.push(x, y, surfZ(y) + (o.lift ?? 0.0006)); uv.push(i / NX, j / NY); }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) { const a = i * (NY + 1) + j, b = a + NY + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const data = new Uint8Array(FILM_N * 4).fill(255); for (let i = 0; i < FILM_N; i++) data[i * 4 + 1] = 0;
    const am = new THREE.DataTexture(data, FILM_N, 1); am.magFilter = am.minFilter = THREE.LinearFilter; am.needsUpdate = true;
    const base = { map: o.map ?? null, alphaMap: am, transparent: true, opacity: o.opacity ?? 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    const m = K.realize(o.basic ? new THREE.MeshBasicMaterial({ ...base, color: hot(o.color ?? 0xffffff, o.k ?? 1), blending: THREE.AdditiveBlending, toneMapped: false })
      : new THREE.MeshStandardMaterial({ ...base, color: o.color ?? 0xffffff, roughness: o.rough ?? 0.6, metalness: 0 }));
    const mesh = mk(g, m, name, false); mesh.userData.open = true; mesh.userData.fx = true; mesh.renderOrder = o.order ?? 3; mesh.visible = false; s51.add(mesh);
    let key = null;
    return { mesh, m, x0, x1, alpha: (i) => data[i * 4 + 1] / 255, set(k, f) { if (k === key) return; key = k; let any = 0;
      for (let i = 0; i < FILM_N; i++) { const a = Math.round(255 * K.clamp01(f(x0 + (x1 - x0) * (i + 0.5) / FILM_N))); data[i * 4 + 1] = a; any |= a; }
      am.needsUpdate = true; mesh.visible = any > 0; } };
  }
  // revelado onde o bico já passou (varredura de xa para xb, em qualquer sentido); front = ponto do jato agora (null = antes)
  const swept = (x, xa, xb, front, r = SPRAY_R) => { if (front === null) return 0; const sg = Math.sign(xb - xa);
    return K.smooth(K.clamp01(sg * (front - x) / r + 0.6)) * K.smooth(K.clamp01(sg * (x - xa) / r + 1)); };
  const frontOf = (t, w, xa, xb) => (t < w[0] ? null : K.lerp(xa, xb, K.range(t, w[0], w[1])));
  const RED = { xa: CX + 0.10, xb: CX - 0.13, y: TOE + 0.012 }, DEV = { xa: CX + 0.13, xb: CX - 0.13, y: TOE + 0.006 };
  const WIPE = { xa: CX - 0.15, xb: CX + 0.10 }, INKW = { xa: CX - 0.12, xb: CX + 0.08, y: TOE + 0.035 }, GEL = { xa: CX + 0.18, xb: CX - 0.08 };
  const redF = film('lp-penetrante', CX - 0.15, CX + 0.14, SEAM - 0.009, TOE + 0.024, { map: speckle(611, '#a3121a', ['#7e0c12', '#c11f1e', '#d23c2c', '#951018']), rough: 0.22, order: 3 });
  const devF = film('lp-revelador', CX - 0.16, CX + 0.16, SEAM - 0.011, TOE + 0.028, { map: speckle(612, '#f2f0ea', ['#e3e0d7', '#fbfaf7', '#d8d4ca', '#ebe8e0'], 2200), rough: 0.96, lift: 0.0009, order: 4 });
  const inkF = film('pm-tinta', CX - 0.135, CX + 0.095, SEAM - 0.007, TOE + 0.088, { map: speckle(613, '#c9d2c4', ['#b7c2b0', '#dfe6da', '#aab5a4'], 900, 0.12), rough: 0.12, opacity: 0.38, lift: 0.0012, order: 6 });
  const gelF = film('ut-gel', CX - 0.095, CX + 0.195, TOE + 0.044 - 0.021, TOE + 0.044 + 0.021, { map: speckle(614, '#e9f3f0', ['#d7e9e4', '#f7fbfa'], 500, 0.3), rough: 0.03, opacity: 0.5, lift: 0.0014, order: 7 });
  // indicação do LP: o penetrante preso na trinca sangra no revelador — fita vermelha sobre a trinca que alarga com o tempo
  const IND_N = 48, indPts = Array.from({ length: IND_N }, (_, i) => crackAt(i / (IND_N - 1)));
  const indGeo = new THREE.BufferGeometry(), indPos = new Float32Array(IND_N * 9);
  { const uv = [], idx = []; for (let i = 0; i < IND_N; i++) for (let j = 0; j < 3; j++) uv.push(i / (IND_N - 1), j / 2);
    for (let i = 0; i < IND_N - 1; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    indGeo.setAttribute('position', new THREE.BufferAttribute(indPos, 3)); indGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); indGeo.setIndex(idx); }
  const bleedT = canvasTex(256, 64);
  { const g = bleedT.g, R = K.rng(615); g.clearRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 2) { const w = 10 + 9 * R(); for (let y = 0; y < 64; y++) { const a = Math.exp(-(((y - 32) / w) ** 2)); g.fillStyle = `rgba(${178 + Math.round(30 * (1 - a))},${18 + Math.round(70 * (1 - a))},${26 + Math.round(60 * (1 - a))},${a.toFixed(3)})`; g.fillRect(x, y, 2, 1); } }
    bleedT.tx.needsUpdate = true; }
  const indM = K.realize(new THREE.MeshStandardMaterial({ color: 0xffffff, map: bleedT.tx, roughness: 0.85, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const lpInd = mk(indGeo, indM, 'lp-indicacao', false); lpInd.userData.open = true; lpInd.userData.fx = true; lpInd.renderOrder = 5; lpInd.visible = false; s51.add(lpInd);
  let indKey = null;
  const setInd = (w) => { const k = w.toFixed(5); if (k === indKey) return; indKey = k;
    for (let i = 0; i < IND_N; i++) for (let j = 0; j < 3; j++) { const p = indPts[i], y = p.y + (j - 1) * w; indPos.set([p.x, y, surfZ(y) + 0.0013], (i * 3 + j) * 3); }
    indGeo.attributes.position.needsUpdate = true; indGeo.computeVertexNormals(); indGeo.computeBoundingSphere(); };
  setInd(0.0008);

  // ---- PM: partículas (película uniforme onde a tinta caiu → migram para o campo de fuga da trinca) e brilho da linha
  const lineM = glowMat(INK, 2.5, { opacity: 0 }), haloM = glowMat(INK, 1.2, { opacity: 0 });
  const crackGlow = mk(new THREE.TubeGeometry(curveOf(CRACK), 48, 0.0007, 5), lineM, 'indicacao-pm', false); crackGlow.renderOrder = 8;
  const crackHalo = mk(new THREE.TubeGeometry(curveOf(CRACK), 48, 0.0028, 6), haloM, 'indicacao-pm-halo', false); crackHalo.renderOrder = 8;
  for (const o of [crackGlow, crackHalo]) { o.userData.open = true; o.userData.fx = true; o.visible = false; s51.add(o); }
  const NP = 1600, pm = fx.glowPoints(NP, hot(INK, 2.2)); pm.name = 'particulas-pm'; pm.userData.fx = true; pm.visible = false; s51.add(pm);
  const pa = pm.geometry.attributes, ppos = pa.position.array, psz = pa.aSize.array, pal = pa.aAlpha.array;
  const P0 = new Float32Array(NP * 3), P1 = new Float32Array(NP * 3), DL = new Float32Array(NP), SZ = new Float32Array(NP), SW = new Float32Array(NP), CA = new Float32Array(NP);
  { const R = K.rng(512), I0 = INSPECT.pm.ink, C0 = INSPECT.pm.conv;
    for (let i = 0; i < NP; i++) {
      const q = crackAt(R()), ty = q.y + (R() + R() - 1) * 0.0008, tz = q.z + 0.0003 + R() * 0.0011;
      const sx = THREE.MathUtils.clamp(q.x + (R() - 0.5) * 0.06, INKW.xa + 0.004, INKW.xb + 0.008), sy = TOE - 0.008 + R() * 0.09, sz = surfZ(sy) + 0.0014;
      P0.set([sx, sy, sz], i * 3); P1.set([q.x, ty, tz], i * 3);
      DL[i] = R() * 0.42; SZ[i] = 0.0009 + R() * 0.0008; SW[i] = (R() - 0.5) * 0.02;
      const ti = K.lerp(I0[0], I0[1], K.clamp01((sx - INKW.xa) / (INKW.xb - INKW.xa)));   // instante em que a tinta chega a este x
      CA[i] = Math.max(DL[i], K.smooth(K.range(ti, C0[0], C0[1])));                      // só migra depois de molhada
    } }
  // lâmpada UV num suporte magnético preso à chapa, mirando a trinca (fica ali desde o início, apagada até o PM)
  const UVB = V(-40.12, 4.32, FACE), UVH = V(-40.22, 4.24, FACE + 0.11), UVD = V(CX, TOE, FACE).sub(UVH).normalize();
  const uvStand = new THREE.Group(); uvStand.name = 'lampada-uv'; s51.add(uvStand);
  { const KN = UVB.clone().add(V(-0.035, 0.03, 0.075)), MT = UVH.clone().addScaledVector(UVD, -0.05);
    uvStand.add(mk(merge([rbox(0.05, 0.062, 0.042, 0.005).translate(UVB.x, UVB.y, UVB.z + 0.021), new THREE.CylinderGeometry(0.011, 0.011, 0.016, 14).translate(UVB.x, UVB.y + 0.039, UVB.z + 0.024)]), M.dark(), 'uv-base-magnetica'));
    uvStand.add(mk(merge([cylAt(0.0035, V(UVB.x + 0.024, UVB.y - 0.01, UVB.z + 0.034), V(UVB.x + 0.048, UVB.y + 0.012, UVB.z + 0.05)), new THREE.SphereGeometry(0.006, 10, 8).translate(UVB.x + 0.048, UVB.y + 0.012, UVB.z + 0.05)]), M.red(), 'uv-alavanca'));
    uvStand.add(mk(merge([cylAt(0.005, V(UVB.x, UVB.y + 0.045, UVB.z + 0.024), KN), new THREE.SphereGeometry(0.009, 12, 10).translate(KN.x, KN.y, KN.z), cylAt(0.0045, KN, MT)]), M.chrome(), 'uv-haste'));
    const head = new THREE.Group(); head.name = 'uv-cabeca'; head.position.copy(UVH); head.quaternion.copy(qTo(UVD)); uvStand.add(head);
    head.add(mk(merge([new THREE.CylinderGeometry(0.026, 0.021, 0.07, 20).translate(0, -0.012, 0), ...[0, 1, 2, 3, 4].map(k => new THREE.CylinderGeometry(0.0285, 0.0285, 0.003, 20).translate(0, -0.04 + 0.011 * k, 0))]), K.mat(0x30343a, { rough: 0.45, metal: 0.5 }), 'uv-carcaca'));
    head.add(mk(new THREE.CylinderGeometry(0.0135, 0.0135, 0.02, 12).rotateZ(Math.PI / 2).translate(0, -0.036, 0.024), M.dark(), 'uv-mancal'));
  }
  const uvLensM = glowMat(UVC, 3, { opacity: 0.12 });
  { const l = mk(new THREE.CircleGeometry(0.02, 22).rotateX(-Math.PI / 2).translate(0, 0.0232, 0), uvLensM, 'uv-lente', false); l.userData.open = true; uvStand.getObjectByName('uv-cabeca').add(l); }
  const poolF = film('luz-uv', CX - 0.18, CX + 0.18, TOE - 0.14, TOE + 0.18, { basic: true, color: 0x9a6bff, k: 1, map: radialTex('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)'), lift: 0.0018, order: 9 });
  poolF.set('on', () => 1); poolF.mesh.visible = false;

  // ---- ferramentas: grupo com origem na pega da mão; o eixo +y aponta para a lente, o bico ou a ponta
  const TOOL = {};
  const tool = (name, side, rest, o = {}) => { const g = new THREE.Group(); g.name = name; g.userData.prop = name; g.userData.vmax = 6; s51.add(g);
    const T = { name, g, side, rest, gripL: o.gripL ?? V(), feat: o.feat ?? V(), arc: o.arc ?? 0.05 }; TOOL[name] = T; return T; };
  const qBasis = (Y, Zh) => { const y = Y.clone().normalize(), z = Zh.clone().addScaledVector(y, -Zh.dot(y)).normalize(), x = y.clone().cross(z); return basisQ(x, y, z); };
  const Q0 = new THREE.Quaternion();
  const TR = V(-40.03, DECK + 0.40, -9.30), TL = V(-40.56, DECK + 0.40, -8.90);   // tampos dos estojos direito e esquerdo
  // lanterna de inspeção (VT): corpo de alumínio recartilhado, cabeça e lente; acesa só na mão
  const lant = tool('lanterna', 'r', { p: TR.clone().add(V(-0.1, 0.06, 0.07)), q: Q0.clone() }, { feat: V(0, 0.0752, 0) });
  lant.g.add(mk(merge([new THREE.CylinderGeometry(0.0155, 0.0155, 0.11, 18).translate(0, -0.01, 0), new THREE.CylinderGeometry(0.021, 0.0165, 0.03, 20).translate(0, 0.06, 0), new THREE.CylinderGeometry(0.0165, 0.0165, 0.012, 18).translate(0, -0.071, 0),
    ...[0, 1, 2, 3, 4, 5].map(k => new THREE.CylinderGeometry(0.0162, 0.0162, 0.003, 18).translate(0, -0.05 + 0.008 * k, 0))]), K.mat(0x2a2e33, { rough: 0.38, metal: 0.7 }), 'lanterna-corpo'));
  lant.g.add(mk(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 10).rotateX(Math.PI / 2).translate(0, 0.02, 0.0158), M.rubber(), 'lanterna-botao'));
  const vtLensM = glowMat(0xfff2d8, 3, { opacity: 0.15 });
  { const l = mk(new THREE.CircleGeometry(0.018, 20).rotateX(-Math.PI / 2).translate(0, 0.0752, 0), vtLensM, 'lanterna-lente', false); l.userData.open = true; lant.g.add(l); }
  // calibre de solda (VT): chapa de inox no plano perpendicular ao cordão, ponteira tocando a crista, marcas gravadas (sem números)
  const gauge51 = tool('calibre', 'l', { p: TL.clone().add(V(-0.08, 0.03, -0.08)), q: Q0.clone() }, { gripL: V(0, 0.03, 0.05) });
  { const sh = new THREE.Shape(); sh.moveTo(0.0005, -0.0015); sh.lineTo(0.004, 0.004); sh.lineTo(0.004, 0.012); sh.lineTo(0.048, 0.012); sh.quadraticCurveTo(0.052, 0.012, 0.052, 0.018);
    sh.lineTo(0.052, 0.054); sh.quadraticCurveTo(0.052, 0.06, 0.046, 0.06); sh.lineTo(0.012, 0.06); sh.quadraticCurveTo(0.004, 0.06, 0.004, 0.052); sh.lineTo(0.004, 0.03); sh.lineTo(-0.0015, 0.003); sh.closePath();
    const hole = new THREE.Path(); hole.absarc(0.04, 0.046, 0.005, 0, Math.PI * 2, true); sh.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.0016, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.0008).applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)));
    gauge51.g.add(mk(g, K.mat(0xc9ced2, { rough: 0.22, metal: 0.95 }), 'calibre-chapa'));
    gauge51.g.add(mk(merge([...Array.from({ length: 9 }, (_, k) => { const a = -0.7 + 0.17 * k, r = 0.026; return new THREE.BoxGeometry(0.0004, k % 4 ? 0.0028 : 0.0045, 0.0005).rotateX(a).translate(0.0009, 0.034 + Math.cos(a) * r * 0.5, 0.028 + Math.sin(a) * r * 0.5); }),
      new THREE.BoxGeometry(0.0004, 0.0006, 0.02).translate(-0.0009, 0.016, 0.03)]), M.dark(), 'calibre-marcas'));
    gauge51.g.add(mk(merge([new THREE.BoxGeometry(0.0022, 0.003, 0.036).translate(0.0019, 0.024, 0.022), new THREE.CylinderGeometry(0.003, 0.003, 0.004, 12).rotateZ(Math.PI / 2).translate(0.0019, 0.024, 0.04)]), M.chrome(), 'calibre-cursor')); }
  // latas de aerossol (penetrante vermelho, revelador branco, tinta fluorescente de PM): corpo torneado, faixa e válvula
  const NOZ = V(0, 0.104, 0.0135);
  const CONE_G = new THREE.ConeGeometry(0.024, 0.165, 24, 1, true).translate(0, -0.0825, 0).rotateX(-Math.PI / 2);   // vértice no bico, abre em +z
  const mistT = canvasTex(64, 128);
  { const g = mistT.g, gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0.06)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 128); mistT.tx.needsUpdate = true; }
  function sprayCan(name, side, restP, body, band, mist) {
    const T = tool(name, side, { p: restP, q: Q0.clone() }, { feat: NOZ.clone() });
    const prof = [[0, -0.085], [0.0235, -0.085], [0.026, -0.082], [0.026, 0.06], [0.0245, 0.07], [0.017, 0.081], [0.0095, 0.087], [0.0095, 0.092], [0, 0.092]].map(([r, y]) => new THREE.Vector2(r, y));
    T.g.add(mk(new THREE.LatheGeometry(prof, 28), K.mat(body, { rough: 0.3, metal: 0.55 }), name + '-corpo'));
    T.g.add(mk(new THREE.CylinderGeometry(0.0263, 0.0263, 0.07, 28).translate(0, -0.012, 0), K.mat(band, { rough: 0.5 }), name + '-rotulo'));
    T.g.add(mk(merge([new THREE.CylinderGeometry(0.0105, 0.0115, 0.016, 18).translate(0, 0.1, 0), new THREE.CylinderGeometry(0.0024, 0.0024, 0.005, 10).rotateX(Math.PI / 2).translate(0, 0.104, 0.0115)]), K.mat(body === 0xeeeeea ? 0x2b2f33 : 0xf0f0ec, { rough: 0.45 }), name + '-valvula'));
    const cm = K.realize(new THREE.MeshBasicMaterial({ color: mist, map: mistT.tx, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    const cone = mk(CONE_G, cm, name + '-jato', false); cone.position.copy(NOZ); cone.userData.open = true; cone.userData.fx = true; cone.visible = false; T.g.add(cone);
    T.cone = cone; T.coneM = cm; return T;
  }
  const canRed = sprayCan('lata-penetrante', 'r', TR.clone().add(V(-0.035, 0.06, 0.08)), 0xc0201c, 0xf2f2ee, 0xc8221e);
  const canDev = sprayCan('lata-revelador', 'r', TR.clone().add(V(0.03, 0.06, 0.08)), 0xeeeeea, 0x2f6fb2, 0xf6f5f0);
  const canInk = sprayCan('lata-tinta-pm', 'l', TL.clone().add(V(0.07, 0.06, -0.08)), 0x3a3f44, 0xc6ff3a, 0xdfe8d8);
  // pano de limpeza (LP): retalho amassado; tinge de rosa enquanto limpa o penetrante
  const rag = tool('pano', 'l', { p: TL.clone().add(V(0, 0.022, -0.06)), q: Q0.clone() }, { arc: 0.04 });
  { const g = mergeVertices(new THREE.IcosahedronGeometry(0.034, 2), 1e-5), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)), n = Math.sin(v.x * 190 + 1.3) * Math.sin(v.y * 230 + 0.4) * Math.sin(v.z * 170 + 2.1); v.multiplyScalar(1 + 0.22 * n); p.setXYZ(i, v.x, v.y * 0.42, v.z * 0.9); }
    g.computeVertexNormals(); rag.g.add(mk(g, K.mat(0xe9e4d6, { rough: 0.97 }), 'pano-retalho')); }
  const ragM = rag.g.children[0].material, RAG0 = new THREE.Color(0xe9e4d6), RAG1 = new THREE.Color(0xe2a49c);
  // bisnaga de gel acoplante (UT): plástico translúcido, ponta cônica
  const gelB = tool('bisnaga-gel', 'l', { p: TL.clone().add(V(0.13, 0.05, -0.08)), q: Q0.clone() }, { feat: V(0, 0.11, 0) });
  { const prof = [[0, -0.055], [0.019, -0.055], [0.021, -0.05], [0.021, 0.045], [0.016, 0.058], [0.008, 0.064], [0.0075, 0.072], [0.0022, 0.108], [0.0012, 0.11], [0, 0.11]].map(([r, y]) => new THREE.Vector2(r, y));
    gelB.g.add(mk(new THREE.LatheGeometry(prof, 24), K.mat(0x8cc4e0, { rough: 0.28, opacity: 0.88 }), 'bisnaga-corpo'));
    gelB.g.add(mk(new THREE.CylinderGeometry(0.0213, 0.0213, 0.05, 24).translate(0, -0.012, 0), K.mat(0xf4f4f0, { rough: 0.6 }), 'bisnaga-rotulo')); }

  // ---- yoke de partículas magnéticas: sapatas dos polos acima e abaixo do cordão (a de baixo articulada até a face da borda
  // falsa antiga), pernas inclinadas para +x (a frente fica livre para a câmera), bobina, alça com gatilho e LED
  const yokeT = tool('yoke-pm', 'r', null, { gripL: V(0.168, 0, 0.29), arc: 0.06 }), yoke = yokeT.g;
  const LEG = 0.12, pads = [], PSTEP = FACE - ZIN;
  for (const sg of [1, -1]) {
    const dz = sg > 0 ? 0 : -PSTEP;
    const pad = mk(new THREE.BoxGeometry(0.032, 0.022, 0.012).translate(0, sg * LEG, 0.006 + dz), M.steel(), 'yoke-polo'); yoke.add(pad); pads.push(pad);
    yoke.add(mk(merge([barAt(0.02, 0.016, V(0.004, sg * LEG, 0.012 + dz), V(0.128, sg * (LEG - 0.006), 0.1)), new THREE.SphereGeometry(0.013, 10, 8).translate(0.128, sg * (LEG - 0.006), 0.1), cylAt(0.006, V(-0.004, sg * LEG, 0.012 + dz), V(0.012, sg * LEG, 0.012 + dz))]), M.steel(), 'yoke-perna'));
  }
  yoke.add(mk(rbox(0.06, 0.27, 0.085, 0.012).translate(0.15, 0, 0.125), M.red(), 'yoke-bobina'));
  yoke.add(mk(new THREE.BoxGeometry(0.062, 0.05, 0.05).translate(0.15, 0.07, 0.125), M.dark(), 'yoke-etiqueta'));
  { const al = mk(merge([tube([V(0.15, 0.09, 0.166), V(0.165, 0.075, 0.25), V(0.168, 0, 0.272), V(0.165, -0.075, 0.25), V(0.15, -0.09, 0.166)], 0.013, 20, 8), new THREE.BoxGeometry(0.014, 0.034, 0.014).translate(0.158, 0, 0.245)]), M.rubber(), 'yoke-alca'); al.userData.open = true; yoke.add(al); }
  const ledM = glowMat(OKC, 3, { opacity: 0.15 }); yoke.add(mk(new THREE.SphereGeometry(0.005, 8, 6).translate(0.181, 0.11, 0.13), ledM, 'yoke-led', false));
  yokeT.rest = { p: V(-40.03, DECK + 0.40, -9.43).add(V(0, 0.29, 0.168)), q: basisQ(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)) };   // em pé no tampo do estojo
  const PAD_C = pads.map(p => { p.geometry.computeBoundingBox(); return p.geometry.boundingBox.getCenter(V()); });
  const PBOX = V(-39.66, DECK, -9.33), PLUG = V(PBOX.x - 0.1, DECK + 0.045, PBOX.z);
  s51.add(mk(merge([rbox(0.2, 0.13, 0.15, 0.012).translate(PBOX.x, DECK + 0.065, PBOX.z)]), K.mat(0x4b5258, { rough: 0.5, metal: 0.3 }), 'fonte-yoke'));
  s51.add(mk(merge([new THREE.BoxGeometry(0.05, 0.03, 0.006).translate(PBOX.x + 0.02, DECK + 0.09, PBOX.z + 0.077), new THREE.CylinderGeometry(0.008, 0.008, 0.014, 12).rotateZ(Math.PI / 2).translate(PBOX.x - 0.104, DECK + 0.045, PBOX.z)]), M.dark(), 'fonte-painel'));
  s51.add(mk(new THREE.SphereGeometry(0.004, 8, 6).translate(PBOX.x + 0.06, DECK + 0.1, PBOX.z + 0.078), glowMat(OKC, 3), 'fonte-led', false));
  const cableM = M.rubber();
  const yokeCable = mk(new THREE.BufferGeometry(), cableM, 'yoke-cabo'); yokeCable.userData.open = true; s51.add(yokeCable);

  // ---- aparelho de ultrassom pendurado pelas alças na borda falsa, à esquerda da solda (tela para +z; origem = base da tela)
  const det = new THREE.Group(); det.name = 'aparelho-ut'; det.position.set(...A.screen); s51.add(det);
  det.add(mk(rbox(0.26, 0.18, 0.06, 0.014, 3).translate(0.025, 0.005, -0.031), K.mat(0x2b2f33, { rough: 0.55 }), 'ut-corpo'));
  det.add(mk(merge([[-0.105, -0.085], [0.155, -0.085], [-0.105, 0.095], [0.155, 0.095]].map(([x, y]) => rbox(0.045, 0.045, 0.068, 0.012).translate(x, y, -0.031))), M.yellow(), 'ut-protetores'));
  det.add(mk(merge([0, 1, 2, 3].flatMap(j => [0, 1, 2].map(i => rbox(0.012, 0.009, 0.006, 0.002, 1).translate(0.098 + i * 0.017, 0.035 - j * 0.017, 0.002)))), M.dark(), 'ut-teclas'));
  det.add(mk(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 16).rotateX(Math.PI / 2).translate(0.13, 0.068, 0.004), M.chrome(), 'ut-botao'));
  { const top = DECK + 1.53, zS = FACE + 0.006 - A.screen[2];   // alças de náilon até o gancho na capa da borda falsa
    det.add(mk(merge([-0.075, 0.125].map(x => barAt(0.022, 0.003, V(x, 0.105, -0.04), V(x * 0.4 + 0.02, top - A.screen[1], zS)))), K.mat(0x1d2a3a, { rough: 0.9 }), 'ut-alcas'));
    det.add(mk(merge([new THREE.BoxGeometry(0.05, 0.012, 0.03).translate(0.03, top - A.screen[1] + 0.004, zS + 0.01), new THREE.TorusGeometry(0.012, 0.003, 6, 14).translate(0.03, top - A.screen[1] - 0.012, zS + 0.012)]), M.galv(), 'ut-gancho')); }
  const scanT = canvasTex(512, 340);
  const screenM = K.realize(new THREE.MeshBasicMaterial({ map: scanT.tx, color: hot(0xffffff, 1.25), toneMapped: false }));
  const screen = mk(new THREE.PlaneGeometry(0.15, 0.1), screenM, 'ut-tela', false); screen.position.set(0, 0.03, 0.0012); screen.userData.open = true; det.add(screen);
  det.updateMatrix(); const DET_PLUG = V(-0.11, 0.0, -0.03).applyMatrix4(det.matrix);
  // sonda angular (origem = centro da sapata na chapa; o feixe aponta para −y, o cordão)
  const probeT = tool('sonda-ut', 'r', null, { gripL: V(0, 0.006, 0.024), arc: 0.05 }), probe = probeT.g;
  probe.add(mk(rbox(0.024, 0.034, 0.02, 0.003).translate(0, 0.004, 0.0115), K.mat(0x3c4d5e, { rough: 0.5, metal: 0.3 }), 'sonda-corpo'));
  probe.add(mk(new THREE.BoxGeometry(0.026, 0.04, 0.0035).translate(0, 0, 0.00175), K.mat(0xc9a24a, { rough: 0.3, opacity: 0.85 }), 'sonda-sapata'));
  probe.add(mk(new THREE.CylinderGeometry(0.005, 0.005, 0.016, 10).translate(0, 0.028, 0.012), M.chrome(), 'sonda-conector'));
  { const q = basisQ(V(1, 0, 0), V(0, 0, -1), V(0, 1, 0)); probeT.rest = { p: TR.clone().add(V(0.095, 0.03, 0.07)), q }; }   // deitada na espuma
  const PROBE_Y = TOE + 0.044, probeX = (u) => K.lerp(CX + 0.16, CX - 0.06, u);
  const utCable = mk(new THREE.BufferGeometry(), cableM, 'sonda-cabo'); utCable.userData.open = true; s51.add(utCable);

  // ---- estojos (fora de quadro): à direita, bandeja alta com a espuma das latas, lanterna e sonda e o yoke em pé atrás;
  // à esquerda, maleta com tampa aberta (calibre, pano, tinta de PM e gel)
  function kitCase(name, top, w, d, h, f, lid) {   // f: lado da frente (±z); a tampa abre pela dobradiça de trás
    const g = new THREE.Group(); g.name = name; s51.add(g);
    g.add(mk(rbox(w, h, d, 0.014).translate(top.x, top.y - h / 2, top.z), M.case(), name + '-corpo'));
    g.add(mk(new THREE.BoxGeometry(w - 0.03, 0.02, d - 0.03).translate(top.x, top.y - 0.006, top.z), K.mat(0x17191c, { rough: 0.97 }), name + '-espuma'));
    const zf = top.z + f * (d / 2 + 0.006);
    g.add(mk(merge([...[-1, 1].map(s => rbox(0.05, 0.03, 0.016, 0.004).translate(top.x + s * w * 0.3, top.y - 0.05, zf)), rbox(0.14, 0.014, 0.022, 0.006).translate(top.x, top.y - 0.13, zf + f * 0.018),
      ...[-1, 1].map(s => new THREE.BoxGeometry(0.014, 0.02, 0.03).translate(top.x + s * 0.064, top.y - 0.13, zf + f * 0.006))]), M.dark(), name + '-fechos'));
    if (lid) { const l = mk(rbox(w, 0.03, d, 0.014).translate(0, 0.015, f * d / 2), M.case(), name + '-tampa'); l.position.set(top.x, top.y, top.z - f * d / 2); l.rotation.x = -f * 1.75; g.add(l); }
    return g;
  }
  kitCase('estojo-direito', TR, 0.42, 0.3, 0.4, 1, false);
  kitCase('estojo-esquerdo', TL, 0.4, 0.3, 0.4, -1, true);

  // ---- inspetor de END ajoelhado sobre o joelho direito diante da solda (o mesmo nos quatro métodos)
  const KNEEL51 = { pelvis: [0, 0.5, -0.06], pitch: 0.7, yaw: 0, roll: 0, ankles: { l: [0.16, 0.12, 0.42], r: [-0.12, 0.17, -0.4] }, knees: { l: [0.05, 1, 0.5], r: [0, -0.3, 1] },
    foot: { l: { dir: [0.05, 0, 1], up: [0, 1, 0] }, r: { dir: [0, -0.85, -0.5], up: [0, 0, 1] } }, elbows: { l: [0.7, -0.5, -0.3], r: [-0.8, -0.4, -0.2] } };
  const tech = worker({ suit: 'navy', helmet: 'white', gear: ['oculos'], name: 'inspetor-end', ...KNEEL51, headPitch: 0.5 });
  tech.group.position.set(-40.14, DECK, -8.92); tech.group.rotation.y = -2.54; s51.add(tech.group);

  // ---- 5.1 animação: poses de trabalho, cronograma das mãos, películas, luz da lanterna, UV, cabos e tela
  // pose = { o: origem do grupo da ferramenta (navio), q }; a pega fica em o + q·gripL e o bico/lente/ponta em o + q·feat
  for (const T of Object.values(TOOL)) { T.restGrip = T.rest.p.clone(); T.rest = { o: T.rest.p.clone().sub(T.gripL.clone().applyQuaternion(T.rest.q)), q: T.rest.q }; }
  const toolPt = (T, v) => v.clone().applyQuaternion(T.g.quaternion).add(T.g.position);
  const fromFeat = (T, F, q) => ({ o: F.clone().sub(T.feat.clone().applyQuaternion(q)), q });
  const LIFT = V(0, 0.75, 0.66).normalize();
  const blendP = (A, B, s, arc) => ({ o: A.o.clone().lerp(B.o, s).addScaledVector(LIFT, arc * Math.sin(Math.PI * s)), q: A.q.clone().slerp(B.q, s) });
  // antes da janela a ferramenta espera recuada e encosta nos últimos 70 ms; depois, afasta-se da chapa
  const standoff = (t, w, d = 0.07) => (t < w[0] ? 1 - K.smooth(K.range(t, w[0] - d, w[0])) : t > w[1] ? K.smooth(K.range(t, w[1], w[1] + d)) : 0);
  const sprayPose = (T, t, w, S, off) => {
    const u = K.range(t, w[0], w[1]), H = V(K.lerp(S.xa, S.xb, u), S.y, surfZ(S.y)), N = H.clone().add(off), d = H.clone().sub(N).normalize();
    const y = YUP.clone().addScaledVector(d, -YUP.dot(d)).normalize();
    return fromFeat(T, N.addScaledVector(d, -0.06 * standoff(t, w)), qBasis(y, d));
  };
  const NV = V(0.12, 0.05, 0.07).normalize(), LQ = qBasis(NV.clone().negate(), YUP), QX = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2);
  const GELA = V(0.2, -0.45, -0.85).normalize(), GQ = qBasis(GELA, YUP), YOKE_W = [r51(2.88), r51(3.81)];
  // VT: luz rasante (29° da chapa) vinda de +x, mancha correndo pelo cordão até a trinca
  lant.work = (t, I) => fromFeat(lant, V(CX + 0.16 - 0.16 * I.vt.sweep, TOE + 0.004, FACE).addScaledVector(NV, 0.15), LQ);
  gauge51.work = (t) => { const y = TOE - 0.003; return fromFeat(gauge51, V(CX - 0.09 - 0.03 * K.smooth(K.range(t, rel('tide', 0.75), r51(0.1))), y, surfZ(y) + 0.0004), Q0); };
  canRed.work = (t) => sprayPose(canRed, t, INSPECT.lp.red, RED, V(0.02, 0.05, 0.16));
  canDev.work = (t) => sprayPose(canDev, t, INSPECT.lp.dev, DEV, V(0.02, 0.05, 0.16));
  canInk.work = (t) => sprayPose(canInk, t, INSPECT.pm.ink, INKW, V(-0.02, 0.05, 0.16));
  rag.work = (t) => { const w = INSPECT.lp.wipe, u = K.range(t, w[0], w[1]);
    return fromFeat(rag, V(K.lerp(WIPE.xa, WIPE.xb, u), TOE + 0.012 + 0.006 * Math.sin(2 * Math.PI * 3.5 * u), FACE + 0.012 + 0.05 * standoff(t, w)), QX); };
  gelB.work = (t) => { const w = INSPECT.ut.gel, u = K.range(t, w[0], w[1]);
    return fromFeat(gelB, V(K.lerp(GEL.xa, GEL.xb, u), PROBE_Y + 0.004, FACE + 0.006).addScaledVector(GELA, -0.05 * standoff(t, w)), GQ); };
  yokeT.work = (t) => ({ o: V(CX, TOE, FACE + 0.05 * standoff(t, YOKE_W, 0.08)), q: Q0 });
  probeT.work = (t, I) => { const u = I.ut.probe, w = INSPECT.ut.scan, ph = 2 * Math.PI * 4 * u;
    return { o: V(probeX(u), PROBE_Y + 0.005 * Math.sin(ph), FACE + 0.0015 + (t < w[0] ? 0.04 * standoff(t, w, 0.05) : 0)), q: new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 0.07 * Math.sin(ph + 1)) }; };
  // cronograma (a mão vazia vai do último estojo à próxima ferramenta no primeiro quarto da busca; depois leva a ferramenta)
  const STEPS = {
    r: [{ T: lant, back: [r51(0.4), r51(0.67)] }, { T: canRed, fetch: [r51(0.67), r51(0.95)], back: [r51(1.32), r51(1.6)] },
      { T: canDev, fetch: [r51(1.62), r51(1.9)], back: [r51(2.22), r51(2.5)] }, { T: yokeT, fetch: [r51(2.5), r51(2.88)], back: [r51(3.81), r51(3.99)] },
      { T: probeT, fetch: [r51(3.99), r51(4.25)] }],
    l: [{ T: gauge51, back: [r51(0.42), r51(0.7)] }, { T: rag, fetch: [r51(0.7), r51(1.0)], back: [r51(1.68), r51(1.96)] },
      { T: canInk, fetch: [r51(1.98), r51(2.3)], back: [r51(3.22), r51(3.5)] }, { T: gelB, fetch: [r51(3.52), r51(3.9)], back: [r51(4.22), r51(4.5)] }],
  };
  function handAt(side, t, I) {
    const st = STEPS[side];
    for (let k = 0; k < st.length; k++) {
      const { T, fetch: F, back: B } = st[k], prev = k ? st[k - 1].T.restGrip : null;
      if (F && t < F[0]) return { hover: prev };
      if (F && t < F[1]) { const e = F[0] + 0.25 * (F[1] - F[0]);
        if (t < e) { const s = K.smooth(K.range(t, F[0], e)); return { hover: prev.clone().lerp(T.restGrip, s).add(V(0, 0.05 * Math.sin(Math.PI * s), 0)) }; }
        return { T, P: blendP(T.rest, T.work(t, I), K.smooth(K.range(t, e, F[1])), T.arc) }; }
      if (!B || t < B[0]) return { T, P: T.work(t, I) };
      if (t < B[1]) return { T, P: blendP(T.work(t, I), T.rest, K.smooth(K.range(t, B[0], B[1])), T.arc) };
    }
    return { hover: st[st.length - 1].T.restGrip, done: true };
  }
  // olhar: a ferramenta que está trabalhando (na varredura do UT, mais a tela que a sonda); fora disso, a trinca
  const screenC = V(...A.screen).add(V(0, 0.03, 0.0012));
  const xAt = (t, w, S) => K.lerp(S.xa, S.xb, K.range(t, w[0], w[1]));
  const FOCI = [
    [[-1e9, INSPECT.vt.sweep[1] + 0.05], (t, I) => V(CX + 0.16 - 0.16 * I.vt.sweep, TOE, FACE)],
    [INSPECT.lp.red, (t) => V(xAt(t, INSPECT.lp.red, RED), RED.y, FACE)], [INSPECT.lp.wipe, (t) => V(xAt(t, INSPECT.lp.wipe, WIPE), TOE + 0.012, FACE)],
    [INSPECT.lp.dev, (t) => V(xAt(t, INSPECT.lp.dev, DEV), DEV.y, FACE)], [[MT5[1].result, MT5[1].result + 0.3], () => crackC],
    [[r51(2.6), r51(2.88)], () => V(CX + 0.08, TOE, FACE)], [INSPECT.pm.ink, (t) => V(xAt(t, INSPECT.pm.ink, INKW), INKW.y, FACE)],
    [[INSPECT.pm.ink[1], MT5[2].result + 0.15], () => crackC], [INSPECT.ut.gel, (t) => V(xAt(t, INSPECT.ut.gel, GEL), PROBE_Y, FACE)],
    [INSPECT.ut.scan, (t, I) => V(probeX(I.ut.probe), PROBE_Y, FACE).lerp(screenC, 0.65)],
  ];
  function focusAt(t, I) {
    const acc = V(); let sw = 0;
    for (const [w, f] of FOCI) { const k = K.smooth(K.range(t, w[0] - 0.15, w[0])) * (1 - K.smooth(K.range(t, w[1], w[1] + 0.2))); if (k > 0) { acc.addScaledVector(f(t, I), k); sw += k; } }
    if (sw < 1) { acc.addScaledVector(crackC, 1 - sw); sw = 1; }
    return acc.divideScalar(sw);
  }
  const RtQ = new THREE.Quaternion(), EU = new THREE.Euler(), PELV = V(...KNEEL51.pelvis);
  const lookHead = (target, pitch) => { RtQ.setFromEuler(EU.set(pitch, 0, 0, 'YXZ'));
    const d = toP(tech, target).sub(V(0, 0.58, 0).applyQuaternion(RtQ).add(PELV)).applyQuaternion(RtQ.clone().invert());
    return { headYaw: THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -1, 1), headPitch: THREE.MathUtils.clamp(Math.atan2(-d.y, Math.hypot(d.x, d.z)), -0.4, 0.85) }; };
  const toShip = (v) => v.clone().applyAxisAngle(YUP, tech.group.rotation.y).add(tech.group.position);   // pessoa → navio
  // luz da lanterna: no grupo sempre visível (só a intensidade muda; sem recompilar shaders), segue a lente no mundo
  const vtLight = new THREE.SpotLight(0xfff1dc, 0, 1.2, 0.3, 0.7, 2); vtLight.name = 'luz-vt'; group.add(vtLight, vtLight.target);
  const VT_LUX = 0.3;
  const rebuild = (mesh, pts, r) => { mesh.geometry.dispose(); mesh.geometry = tube(pts, r, 48, 6); };
  let ykKey = '', ukKey = '';
  const ckey = (v) => v.toArray().map(c => Math.round(c / 0.0015)).join();
  const last51 = { held: {}, lightToCrack: 9, gaugeOnBead: false, fr: null, fd: null, fi: null, fg: null, glow: 0, echo: 0 };
  function update51(t, I) {
    ship.updateWorldMatrix(true, false); group.updateWorldMatrix(true, false);
    const RH = handAt('r', t, I), LH = handAt('l', t, I);
    for (const T of Object.values(TOOL)) { const P = RH.T === T ? RH.P : LH.T === T ? LH.P : T.rest; T.g.position.copy(P.o); T.g.quaternion.copy(P.q); }
    // corpo (respiração), cabeça no foco, mãos na pega (pulso 3 cm antes do ponto de pega, na direção ombro → pega)
    const pitch = KNEEL51.pitch + 0.012 * Math.sin(1.3 * t);
    tech.setPose({ ...KNEEL51, pitch, ...lookHead(focusAt(t, I), pitch) });
    const palmW = (side, G) => { const sh = toShip(tech.pts.T((side === 'l' ? 1 : -1) * 0.205, 0.485, -0.01)); return G.clone().addScaledVector(G.clone().sub(sh).normalize(), -0.03); };
    const aim = (side, H) => palmW(side, H.T ? toolPt(H.T, H.T.gripL) : H.hover);
    let wl = aim('l', LH);
    if (LH.done) wl = wl.lerp(toShip(tech.pts.knees.l).add(V(0, 0.07, 0.02)), K.smooth(K.range(t, r51(4.5), r51(4.75))));
    tech.setHands({ r: toP(tech, aim('r', RH)), l: toP(tech, wl) });
    const held = {};
    for (const [side, H] of [['r', RH], ['l', LH]]) if (H.T) held[side] = { tool: H.T.name, gap: +toShip(tech.arms[side].wrist).distanceTo(toolPt(H.T, H.T.gripL)).toFixed(4) };
    // películas: cada uma só onde o bico já passou; o pano tira o penetrante da superfície (fica o da trinca)
    const fr = frontOf(t, INSPECT.lp.red, RED.xa, RED.xb), fw = frontOf(t, INSPECT.lp.wipe, WIPE.xa, WIPE.xb), fd = frontOf(t, INSPECT.lp.dev, DEV.xa, DEV.xb);
    const fi = frontOf(t, INSPECT.pm.ink, INKW.xa, INKW.xb), fg = frontOf(t, INSPECT.ut.gel, GEL.xa, GEL.xb);
    redF.set(`${fr}|${fw}`, (x) => swept(x, RED.xa, RED.xb, fr) * (1 - 0.96 * swept(x, WIPE.xa, WIPE.xb, fw, 0.025)));
    devF.set(`${fd}`, (x) => swept(x, DEV.xa, DEV.xb, fd));
    inkF.set(`${fi}`, (x) => swept(x, INKW.xa, INKW.xb, fi));
    gelF.set(`${fg}`, (x) => swept(x, GEL.xa, GEL.xb, fg, 0.008));
    for (const [T, w] of [[canRed, INSPECT.lp.red], [canDev, INSPECT.lp.dev], [canInk, INSPECT.pm.ink]]) {
      const o = 0.34 * K.smooth(K.range(t, w[0], w[0] + 0.03)) * (1 - K.smooth(K.range(t, w[1] - 0.03, w[1]))); T.coneM.opacity = o; T.cone.visible = o > 0.003; }
    ragM.color.copy(RAG0).lerp(RAG1, K.smooth(K.range(t, INSPECT.lp.wipe[0], INSPECT.lp.wipe[1])));
    // LP: o penetrante da trinca sangra no revelador a partir do resultado e continua alargando devagar
    const i1 = I.ind[1]; setInd(0.0008 + 0.0026 * i1 + 0.0012 * K.smooth(K.range(t, MT5[1].result + 0.2, MT5[1].result + 1.6))); indM.opacity = i1; lpInd.visible = i1 > 0.003;
    // PM: lâmpada UV acende com o yoke a caminho; partículas só onde a tinta caiu, migrando depois de molhadas
    const uv = K.smooth(K.range(t, MT5[2].t0 + 0.05, MT5[2].t0 + 0.3)) * (1 - K.smooth(K.range(t, r51(3.86), r51(4.1))));
    const conv = I.pm.conv, glow = uv * (0.12 + 0.88 * conv);
    let anyP = 0;
    for (let i = 0; i < NP; i++) {
      const j = i * 3, gate = swept(P0[j], INKW.xa, INKW.xb, fi, 0.01), p = K.smooth(K.range(conv, CA[i], CA[i] + 0.5)), w = Math.sin(p * Math.PI);
      ppos[j] = P0[j] + (P1[j] - P0[j]) * p + SW[i] * w * 0.25; ppos[j + 1] = P0[j + 1] + (P1[j + 1] - P0[j + 1]) * p; ppos[j + 2] = P0[j + 2] + (P1[j + 2] - P0[j + 2]) * p + 0.0015 * w;
      pal[i] = gate * Math.max(0.1, uv) * (0.16 + 0.84 * p * p); psz[i] = SZ[i] * (0.75 + 0.5 * p); anyP = Math.max(anyP, gate);
    }
    pa.position.needsUpdate = true; pa.aAlpha.needsUpdate = true; pa.aSize.needsUpdate = true; pm.visible = anyP > 0;
    lineM.opacity = glow * 0.62; haloM.opacity = glow * 0.1; crackGlow.visible = crackHalo.visible = glow > 0.002;
    poolF.m.opacity = 0.5 * uv; poolF.mesh.visible = uv > 0.002; uvLensM.opacity = 0.12 + 0.88 * uv;
    ledM.opacity = 0.15 + 0.85 * K.smooth(K.range(t, INSPECT.pm.ink[0] - 0.05, INSPECT.pm.ink[0])) * (1 - K.smooth(K.range(t, MT5[3].t0 - 0.05, MT5[3].t0)));
    // VT: luz da lanterna (apaga ao devolvê-la); onde o eixo do facho toca a chapa
    const vtOn = 1 - K.smooth(K.range(t, r51(0.36), r51(0.44)));
    const lens = toolPt(lant, lant.feat), ax = V(0, 1, 0).applyQuaternion(lant.g.quaternion);
    vtLight.position.copy(group.worldToLocal(ship.localToWorld(lens.clone()))); vtLight.target.position.copy(group.worldToLocal(ship.localToWorld(lens.clone().addScaledVector(ax, 0.3))));
    vtLight.intensity = VT_LUX * vtOn; vtLensM.opacity = 0.15 + 0.85 * vtOn;
    const hit = lens.clone().addScaledVector(ax, (FACE - lens.z) / Math.min(-1e-3, ax.z)), gc = toolPt(gauge51, V());
    // cabos dinâmicos: yoke → fonte e sonda → aparelho (refeitos quando a ponta anda mais de 1,5 mm)
    const yA = toolPt(yokeT, V(0.165, -0.075, 0.25));
    if (ckey(yA) !== ykKey) { ykKey = ckey(yA); rebuild(yokeCable, [yA, toolPt(yokeT, V(0.17, -0.13, 0.25)), V(-39.95, DECK + 0.02, -9.08), V(-39.8, DECK + 0.012, -9.11), V(-39.79, DECK + 0.02, -9.29), PLUG], 0.006); }
    const uA = toolPt(probeT, V(0, 0.036, 0.012));
    if (ckey(uA) !== ukKey) { ukKey = ckey(uA);
      rebuild(utCable, [uA, toolPt(probeT, V(0, 0.08, 0.03)), V(uA.x - 0.04, Math.max(DECK + 0.05, uA.y - 0.35), -9.33), V((uA.x + DET_PLUG.x) / 2, DECK + 0.02, -9.37),
        V(DET_PLUG.x - 0.03, DECK + 0.25, DET_PLUG.z + 0.02), V(DET_PLUG.x - 0.02, DET_PLUG.y - 0.1, DET_PLUG.z + 0.012), DET_PLUG], 0.0045); }
    // tela do aparelho: em espera até o UT, ao vivo durante a varredura
    const gateHit = 0.84 * I.ut.echo > 0.45, animate = t > MT5[3].t0 && t < rel('s5.2', 0.3), key = `${I.ut.echo.toFixed(3)}|${I.ut.probe.toFixed(3)}|${animate ? Math.floor(t * 30) : 0}`;
    if (key !== scanKey) { scanKey = key; drawAscan(scanT, { echo: I.ut.echo, probe: I.ut.probe, t: animate ? t : 0, gate: gateHit }); }
    s51.updateMatrixWorld(true);
    Object.assign(last51, { held, fr, fd, fi, fg, glow, echo: I.ut.echo, lightToCrack: vtOn > 0.5 ? distToCrack(hit) : 9,
      gaugeOnBead: held.l?.tool === 'calibre' && gc.y > SEAM - 0.012 && gc.y < TOE + 0.003 && Math.abs(gc.z - surfZ(gc.y)) < 0.003 });
  }
  function status51(out) {
    const L = last51; let md = 0; const p = V(); for (let i = 0; i < NP; i++) { p.fromArray(ppos, i * 3); md += distToCrack(p); }
    if (Object.keys(L.held).length) out.held = L.held;
    out.vt = { lightToCrack: +L.lightToCrack.toFixed(4), gaugeOnBead: L.gaugeOnBead };
    let ic = V(); for (let i = 0; i < IND_N; i++) ic.add(V().fromArray(indPos, (i * 3 + 1) * 3)); ic.divideScalar(IND_N);
    let cov = 0, n = 0; for (let i = 0; i < FILM_N; i++) { const x = devF.x0 + (devF.x1 - devF.x0) * (i + 0.5) / FILM_N; if (x > DEV.xb + 0.01 && x < DEV.xa - 0.01) { n++; cov += devF.alpha(i) > 0.97 ? 1 : 0; } }
    out.lp = { redFront: L.fr, redNozzle: +toolPt(canRed, NOZ).x.toFixed(4), devFront: L.fd, devNozzle: +toolPt(canDev, NOZ).x.toFixed(4),
      indication: +indM.opacity.toFixed(4), indOnCrack: lpInd.visible && distToCrack(ic) < 0.004, dev: +(cov / n).toFixed(4) };
    const padTip = pads.map((o, i) => toolPt(yokeT, PAD_C[i]));
    out.pm = { filmFront: L.fi, inkNozzle: +toolPt(canInk, NOZ).x.toFixed(4), count: NP, meanDist: +(md / NP).toFixed(5), glow: +L.glow.toFixed(4),
      yokeOnWeld: padTip.every(q => Math.abs(q.z - FACE) < 0.012 && Math.abs(q.x - crackC.x) < 0.05) && padTip.some(q => q.y > TOE) && padTip.some(q => q.y < SEAM),
      crackOnToe: Math.abs(crackC.y - TOE) < 0.004 && Math.abs(crackC.z - FACE) < 0.004 && crackC.y > SEAM, crackWorld: berthWorld(crackC) };
    const c = toolPt(probeT, V()), sc = det.localToWorld(screen.position.clone()); ship.worldToLocal(sc);
    out.ut = { gelFront: L.fg, gelNozzle: +toolPt(gelB, gelB.feat).x.toFixed(4), echo: L.echo, probeX: +c.x.toFixed(4), screen: screen.visible && det.visible,
      probeOnPlate: probe.visible && Math.abs(c.x - WX) <= 0.475 && c.y > SEAM && c.y < SEAM + 0.55 && Math.abs(c.z - FACE) < 0.004,
      probeToCrack: +distToCrack(c).toFixed(4), screenToProbe: +sc.distanceTo(c).toFixed(4) };
  }

  // ================================================================ 5.2 teste de carga
  const s52 = new THREE.Group(); s52.name = 'ensaios:5.2'; onShip.add(s52);
  const HK = V(...(ship.userData.crane?.hook || [-15.7723, 6.1698, 4.6299]));
  const hang = new THREE.Group(); hang.name = 'carga-de-prova'; hang.position.copy(HK); s52.add(hang);
  const shackleGeo = () => {   // corpo em "D" fechado (arco, pernas e o trecho do pino num laço só), pino passante e porca sextavada
    const D = []; for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI; D.push(V(0.034 * Math.cos(a), 0.034 * Math.sin(a), 0)); }
    D.push(V(-0.034, -0.03, 0), V(-0.034, -0.068, 0), V(-0.027, -0.075, 0), V(0.027, -0.075, 0), V(0.034, -0.068, 0), V(0.034, -0.03, 0));
    return merge([tube(D, 0.01, 72, 8, true), cylAt(0.012, V(-0.052, -0.075, 0), V(0.052, -0.075, 0)), new THREE.CylinderGeometry(0.016, 0.016, 0.012, 6).rotateZ(Math.PI / 2).translate(0.056, -0.075, 0)]).translate(0, -0.024, 0);
  };
  const topShackle = mk(shackleGeo(), M.galv(), 'manilha-superior'); hang.add(topShackle);   // olhal interno do arco no ponto do gancho
  const PIN1 = -0.099, CELL_Y = PIN1 - 0.12, PIN2 = CELL_Y - 0.12;
  const cell = new THREE.Group(); cell.name = 'celula-de-carga'; cell.position.y = CELL_Y; hang.add(cell);
  { const sh = new THREE.Shape(), w = 0.0375, h = 0.12; sh.absarc(0, h, w, 0, Math.PI, false); sh.absarc(0, -h, w, Math.PI, Math.PI * 2, false); sh.closePath();
    [h, -h].forEach(y => { const ho = new THREE.Path(); ho.absarc(0, y, 0.017, 0, Math.PI * 2, true); sh.holes.push(ho); });
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 18 }).translate(0, 0, -0.015).rotateY(Math.PI / 2);
    cell.add(mk(g, M.blue(), 'celula-elo'));
    cell.add(mk(new THREE.BoxGeometry(0.04, 0.09, 0.05).translate(0, 0, 0), K.mat(0xdfe3e6, { rough: 0.4, metal: 0.6 }), 'celula-sensor'));
    cell.add(mk(cylAt(0.004, V(0, 0.03, 0.03), V(0, 0.1, 0.045)), M.dark(), 'celula-antena')); }
  const cellLedM = glowMat(NEON, 3); cell.add(mk(new THREE.SphereGeometry(0.006, 8, 6).translate(0.022, -0.03, 0.028), cellLedM, 'celula-led', false));
  const botShackle = mk(shackleGeo(), M.galv(), 'manilha-inferior'); botShackle.rotation.z = Math.PI; botShackle.position.y = PIN2 + PIN1; hang.add(botShackle);
  const ML_TOP = PIN2 + PIN1, ML_H = 0.085, ML_C = ML_TOP - 0.013 - ML_H, STRAP0 = ML_C - ML_H;
  { const pts = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); pts.push(V(0, ML_C + (ML_H - 0.04) * Math.sign(sn) + 0.04 * sn, 0.04 * c)); }
    hang.add(mk(tube(pts, 0.013, 40, 8, true), M.galv(), 'elo-mestre')); }
  // cintas e bolsa d'água: perfil por enchimento (o fundo enche primeiro; a parte vazia fica franzida)
  const STRAP_L = 0.75, BAG_R = 0.72, NSEG = 28, NRING = 26, NCAP = 5, NALL = NRING + NCAP;
  const RF = [[0, 0], [0.03, 0.32], [0.08, 0.62], [0.16, 0.85], [0.28, 0.97], [0.42, 1], [0.56, 0.97], [0.7, 0.9], [0.82, 0.8], [0.92, 0.7], [1, 0.65]];
  const RE = [[0, 0], [0.03, 0.1], [0.08, 0.16], [0.2, 0.19], [0.4, 0.2], [0.6, 0.19], [0.8, 0.17], [0.92, 0.15], [1, 0.12]];
  const interp = (T, s) => { for (let i = 1; i < T.length; i++) if (s <= T[i][0]) { const [a, ra] = T[i - 1], [b, rb] = T[i]; return ra + (rb - ra) * (s - a) / (b - a); } return T[T.length - 1][1]; };
  const inflate = (s, f) => K.smooth(K.clamp01((f * 1.3 - s * 0.6) / 0.7));
  const bagR = (s, f) => K.lerp(interp(RE, s), BAG_R * interp(RF, s), inflate(s, f));
  const bagH = (f) => K.lerp(1.1, 1.06, f);
  const bagTopY = (f) => { const r = bagR(1, f); return STRAP0 - Math.sqrt(STRAP_L ** 2 - r * r); };
  const volumeOf = (f) => { let v = 0; const n = 80, h = bagH(f); for (let i = 0; i < n; i++) { const r = bagR((i + 0.5) / n, f); v += Math.PI * r * r * h / n; } return v; };
  const bagGeo = new THREE.BufferGeometry();
  const BAG_TIP = (NALL + 1) * NSEG;   // vértice central do bocal: fecha o tampo (o fundo já fecha num ponto, raio 0)
  bagGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((BAG_TIP + 1) * 3), 3));
  { const idx = []; for (let j = 0; j < NALL; j++) for (let i = 0; i < NSEG; i++) { const a = j * NSEG + i, b = j * NSEG + (i + 1) % NSEG, c = a + NSEG, d = b + NSEG; idx.push(a, b, c, b, d, c); }
    for (let i = 0; i < NSEG; i++) idx.push(NALL * NSEG + i, NALL * NSEG + (i + 1) % NSEG, BAG_TIP);
    bagGeo.setIndex(idx); }
  const bag = mk(bagGeo, M.bag(), 'bolsa-dagua'); bag.frustumCulled = false; hang.add(bag);
  const valve = mk(merge([new THREE.CylinderGeometry(0.035, 0.04, 0.06, 14), new THREE.CylinderGeometry(0.028, 0.028, 0.05, 12).rotateZ(Math.PI / 2).translate(-0.03, -0.01, 0)]), M.dark(), 'bolsa-valvula'); hang.add(valve);
  const liftRing = mk(new THREE.BufferGeometry(), M.strap(), 'bolsa-anel'); hang.add(liftRing);
  const strapG = new THREE.BoxGeometry(0.045, 1, 0.004).translate(0, 0.5, 0);
  const straps = [0, 1, 2, 3].map(k => { const m = mk(strapG, M.strap(), 'cinta-' + k); hang.add(m); return m; });
  let bagF = -1;
  const setBag = (f) => {
    if (Math.abs(f - bagF) < 1e-4) return; bagF = f;
    const p = bagGeo.attributes.position.array, top = bagTopY(f), h = bagH(f);
    for (let j = 0; j <= NRING; j++) {
      const s = j / NRING, r0 = bagR(s, f), slack = 1 - inflate(s, f), y = top - h * (1 - s);
      for (let i = 0; i < NSEG; i++) {
        const a = i / NSEG * Math.PI * 2, r = r0 * (1 + slack * 0.07 * (Math.sin(5 * a + 4 * s) + 0.5 * Math.sin(11 * a - 7 * s + 1)));
        p.set([Math.cos(a) * r, y, Math.sin(a) * r], (j * NSEG + i) * 3);
      }
    }
    const rTop = bagR(1, f);
    for (let j = 1; j <= NCAP; j++) {   // tampo abaulado até o bocal de enchimento
      const c = j / NCAP, r = K.lerp(rTop, 0.05, Math.sin(c * Math.PI / 2)), y = top + 0.07 * Math.sin(c * Math.PI / 2) * (0.4 + 0.6 * f);
      for (let i = 0; i < NSEG; i++) { const a = i / NSEG * Math.PI * 2; p.set([Math.cos(a) * r, y, Math.sin(a) * r], ((NRING + j) * NSEG + i) * 3); }
    }
    p.set([0, top + 0.07 * (0.4 + 0.6 * f) + 0.006, 0], BAG_TIP * 3);
    bagGeo.attributes.position.needsUpdate = true; bagGeo.computeVertexNormals(); bagGeo.computeBoundingSphere();
    valve.position.y = top - h - 0.02;
    const rl = bagR(1, f); liftRing.geometry.dispose(); liftRing.geometry = new THREE.TorusGeometry(rl, 0.014, 6, 36).rotateX(Math.PI / 2).translate(0, top, 0);
    straps.forEach((m, k) => {
      const a = Math.PI / 4 + k * Math.PI / 2, A0 = V(0.012 * Math.cos(a), STRAP0, 0.012 * Math.sin(a)), B = V(rl * Math.cos(a), top, rl * Math.sin(a)), d = B.clone().sub(A0);
      m.position.copy(A0); m.quaternion.copy(qTo(d)); m.rotateY(a + Math.PI / 2); m.scale.set(1, d.length(), 1);
    });
  };
  // bomba d'água no convés, mangote de enchimento até a válvula da bolsa e mangote de sucção por cima da borda falsa de BE
  const pump = new THREE.Group(); pump.name = 'bomba-dagua'; pump.position.set(-13.6, DECK, 6.8); s52.add(pump);
  pump.add(mk(merge([-0.2, 0.2].map(z => new THREE.BoxGeometry(0.72, 0.045, 0.045).translate(0, 0.0225, z)).concat([-0.3, 0.3].map(x => new THREE.BoxGeometry(0.045, 0.045, 0.44).translate(x, 0.0225, 0)))), M.galv(), 'bomba-base'));
  pump.add(mk(rbox(0.42, 0.32, 0.3, 0.03).translate(0.08, 0.21, 0), K.mat(0xf2c200, { rough: 0.45, metal: 0.15 }), 'bomba-motor'));
  pump.add(mk(merge([new THREE.CylinderGeometry(0.11, 0.11, 0.1, 20).rotateZ(Math.PI / 2).translate(-0.22, 0.2, 0), cylAt(0.032, V(-0.22, 0.2, -0.04), V(-0.22, 0.32, -0.1)), cylAt(0.036, V(-0.22, 0.2, 0.06), V(-0.22, 0.2, 0.13))]), K.mat(0x5a6168, { rough: 0.4, metal: 0.6 }), 'bomba-voluta'));
  pump.add(mk(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 12).rotateX(Math.PI / 2).translate(0.2, 0.41, 0.06), M.dark(), 'bomba-escape'));
  const PUMP_OUT = V(-13.82, DECK + 0.32, 6.7), PUMP_IN = V(-13.82, DECK + 0.2, 6.93);
  { const sh = mk(tube([PUMP_IN, V(-13.78, DECK + 0.05, 7.5), V(-13.65, DECK + 0.08, 8.6), V(-13.52, 4.62, 9.25), V(-13.46, 4.98, 9.5), V(-13.43, 4.7, 9.86), V(-13.4, 3.0, 10.06), V(-13.38, 0.6, 10.15)], 0.035, 64, 8), M.rubber(), 'mangote-succao'); sh.userData.open = true; s52.add(sh); }
  const fillHose = mk(new THREE.BufferGeometry(), K.mat(0x2a5d9f, { rough: 0.7 }), 'mangote-enchimento'); fillHose.userData.open = true; s52.add(fillHose);
  const shipLocalFromHang = (v) => { hang.updateMatrix(); return v.clone().applyMatrix4(hang.matrix); };
  const valveLocal = () => shipLocalFromHang(V(-0.06, valve.position.y - 0.01, 0));
  let hoseKey = '';
  const setFillHose = () => {
    const vl = valveLocal(), k = vl.toArray().map(c => Math.round(c / 0.001)).join(); if (k === hoseKey) return; hoseKey = k; fillHose.geometry.dispose();
    fillHose.geometry = tube([PUMP_OUT, V(-14.05, DECK + 0.05, 6.45), V(-14.9, DECK + 0.03, 5.75), V(-15.45, DECK + 0.03, 5.1), V(vl.x - 0.25, DECK + 0.08, vl.z + 0.12), V(vl.x - 0.12, vl.y - 0.12, vl.z), vl], 0.028, 64, 8);
  };
  // área isolada (círculo de 2,4 m em volta da carga) com 8 cones
  const ZC = [HK.x, HK.z], ZR = 2.4;
  const zone = fx.perimeter([...Array(48)].map((_, i) => { const a = i / 48 * Math.PI * 2; return [ZC[0] + ZR * Math.cos(a), ZC[1] + ZR * Math.sin(a)]; }), ACCENT, { width: 0.08, y: 0, fill: 0.06 });
  zone.group.position.y = DECK + 0.016; s52.add(zone.group);
  const cones = [...Array(8)].map((_, i) => { const a = Math.PI / 8 + i * Math.PI / 4, c = trafficCone(); c.position.set(ZC[0] + ZR * Math.cos(a), DECK, ZC[1] + ZR * Math.sin(a)); s52.add(c); return c; });
  // leitura gráfica da célula de carga: mostrador holográfico ao lado da célula, virado para a câmera do 5.2 (sem número)
  const dialT = canvasTex(512, 512);
  const dialM = K.realize(new THREE.MeshBasicMaterial({ map: dialT.tx, color: hot(0xffffff, 1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  const dial = mk(new THREE.PlaneGeometry(0.95, 0.95), dialM, 'leitura-celula', false); dial.renderOrder = 7; s52.add(dial);
  const cellL = HK.clone().add(V(0, CELL_Y, 0));
  { const cam = camLocal(rel('s5.2', 1.5)), fwd = cellL.clone().sub(cam).normalize(), right = fwd.clone().cross(YUP).normalize();
    dial.position.copy(cellL).addScaledVector(right, 0.8).add(V(0, 0.08, 0));
    const n = cam.clone().sub(dial.position).normalize(), X = YUP.clone().cross(n).normalize(); dial.quaternion.copy(basisQ(X, n.clone().cross(X), n)); }
  const leader = fx.flowLine([dial.position.clone().add(V(0, -0.36, 0)).toArray(), cellL.clone().lerp(dial.position, 0.45).add(V(0, -0.08, 0)).toArray(), cellL.clone().add(V(0, -0.02, 0)).toArray()], NEON, { width: 0.005, glow: 2.4, pulses: 2 });
  s52.add(leader.group);
  // supervisor do teste com tablet, fora da área isolada
  const sup = worker({ suit: 'navy', vest: 0xd4f020, helmet: 'white', name: 'supervisor-teste', headPitch: -0.05 });
  sup.group.position.set(-18.7, DECK, 1.3); sup.group.rotation.y = Math.atan2(HK.x + 18.7, HK.z - 1.3); s52.add(sup.group);
  const tablet = (W) => {
    const tb = new THREE.Group(); tb.position.set(0, 1.11, 0.33); tb.rotation.x = -0.95; W.group.add(tb);
    tb.add(mk(rbox(0.26, 0.18, 0.012, 0.008), M.dark(), 'tablet'));
    const scr = mk(new THREE.PlaneGeometry(0.235, 0.155).translate(0, 0, 0.0065), glowMat(0x7fd8ff, 0.9), 'tablet-tela', false); scr.userData.open = true; tb.add(scr);
    W.setHands({ l: V(0.12, 1.09, 0.31), r: V(-0.12, 1.09, 0.31) });
  };
  tablet(sup);

  // ================================================================ 5.3 laboratório-contêiner de calibração no cais
  // Contêiner de 20 pés convertido em laboratório (mundo, sem balanço; só entre os cortes INSPECT.lab.cut): eixo em x, frente
  // para a terra (−x) com porta de pessoal (abre para fora, dobradiça em +z), janela gradeada e degrau; bancada na parede de
  // +z com a bomba de comparação, o manômetro de bordo (virado para a câmera do 5.3), o calibrador de referência ligado por
  // mangueira e o laptop com o gráfico instrumento × padrão. O técnico abre a porta pela maçaneta, entra e bombeia.
  const LB3 = INSPECT.lab, [LX, LY, LZ] = LB3.at, CL = LB3.L / 2, CW = LB3.W / 2, CH = LB3.H, FLR = LB3.floor - LY;
  const lab = new THREE.Group(); lab.name = 'ensaios:5.3'; lab.position.set(LX, LY, LZ); group.add(lab);
  const L3 = (w) => V(w[0] - LX, w[1] - LY, w[2] - LZ);                     // mundo → laboratório (sem rotação)
  const paintM = K.mat(0xe4e8ea, { tri: 'container', rough: 0.5, metal: 0.35, aS: 0.3, nS: 0.9 });
  const frameM = K.mat(0xc9cfd2, { rough: 0.45, metal: 0.5 }), castM = K.mat(0x3b4045, { rough: 0.6, metal: 0.5 });
  const linM = K.mat(0xf2f3f1, { rough: 0.85 }), floorM = K.mat(0x5d6468, { rough: 0.7 }), benchM = K.mat(0x34393e, { rough: 0.5, metal: 0.1 });
  const tealM = K.mat(K.BRAND.teal, { rough: 0.42, metal: 0.35 }), steelM = M.steel(), galvM = M.galv(), chromeM = M.chrome(), darkM = M.dark();
  const openMk = (g, m, name) => { const o = mk(g, m, name, false); o.userData.open = true; return o; };
  const box = (x0, x1, y0, y1, z0, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  // parede corrugada (perfil trapezoidal, crista em z = 0, vale para −z, chapa de 12 mm) extrudada de y0 a y1, comprimento em x
  function corrWall(len, y0, y1, depth = 0.036, pitch = 0.278, th = 0.012) {
    const n = Math.max(1, Math.round(len / pitch)), p = len / n, x0 = -len / 2, prof = [];
    for (let i = 0; i < n; i++) { const a = x0 + i * p; prof.push([a, 0], [a + 0.16 * p, 0], [a + 0.34 * p, 1], [a + 0.66 * p, 1], [a + 0.84 * p, 0]); }
    prof.push([len / 2, 0]);
    const zo = (c) => -depth * (1 - c), sh = new THREE.Shape();
    prof.forEach(([x, c], i) => (i ? sh.lineTo(x, -zo(c)) : sh.moveTo(x, -zo(c))));
    for (let i = prof.length - 1; i >= 0; i--) sh.lineTo(prof[i][0], -(zo(prof[i][1]) - th));
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, y0, 0);
  }
  // ---- casco: longarinas, travessas, colunas, cantoneiras, teto, laterais e fundo corrugados
  const shell = [];
  [-1, 1].forEach(s => shell.push(box(-CL, CL, 0, 0.16, s > 0 ? CW - 0.1 : -CW, s > 0 ? CW : -CW + 0.1), box(-CL, CL, CH - 0.1, CH, s > 0 ? CW - 0.1 : -CW, s > 0 ? CW : -CW + 0.1)));
  [-1, 1].forEach(s => shell.push(box(s > 0 ? CL - 0.18 : -CL, s > 0 ? CL : -CL + 0.18, 0, 0.16, -CW, CW), box(s > 0 ? CL - 0.18 : -CL, s > 0 ? CL : -CL + 0.18, CH - 0.25, CH, -CW, CW)));
  [-1, 1].forEach(a => [-1, 1].forEach(b => shell.push(box(a > 0 ? CL - 0.18 : -CL, a > 0 ? CL : -CL + 0.18, 0.16, CH - 0.25, b > 0 ? CW - 0.18 : -CW, b > 0 ? CW : -CW + 0.18))));
  shell.push(box(-CL + 0.18, CL - 0.18, CH - 0.045, CH - 0.012, -CW + 0.1, CW - 0.1));   // teto
  shell.push(corrWall(2 * CL - 0.36, 0.16, CH - 0.1).translate(0, 0, CW - 0.004));
  shell.push(corrWall(2 * CL - 0.36, 0.16, CH - 0.1).rotateY(Math.PI).translate(0, 0, -CW + 0.004));
  shell.push(corrWall(2 * CW - 0.36, 0.16, CH - 0.25).rotateY(Math.PI / 2).translate(CL - 0.004, 0, 0));
  // frente convertida: painel liso com recortes da porta (z −0,15…0,75) e da janela (z −0,92…−0,38, y 1,05…1,85)
  const DZ0 = -0.15, DZ1 = 0.75, DY0 = 0.16, DY1 = 2.12, WZ = [-0.92, -0.38], WY = [1.05, 1.85], PX = [-CL + 0.02, -CL + 0.05], PY1 = CH - 0.25;
  [[-CW + 0.18, WZ[0], DY0, PY1], [WZ[0], WZ[1], DY0, WY[0]], [WZ[0], WZ[1], WY[1], PY1], [WZ[1], DZ0 - 0.05, DY0, PY1], [DZ0 - 0.05, DZ1 + 0.05, DY1 + 0.05, PY1], [DZ1 + 0.05, CW - 0.18, DY0, PY1]]
    .forEach(([z0, z1, y0, y1]) => shell.push(box(PX[0], PX[1], y0, y1, z0, z1)));
  lab.add(mk(merge(shell), paintM, 'conteiner-casco'));
  // cantoneiras ISO (8) com o furo oval escuro de face
  const castG = [];
  [-1, 1].forEach(a => [-1, 1].forEach(b => [0, 1].forEach(top => {
    const x = a * (CL - 0.089), y = top ? CH - 0.059 : 0.059, z = b * (CW - 0.081);
    castG.push(new THREE.BoxGeometry(0.182, 0.122, 0.166).translate(x, y, z));
  })));
  lab.add(mk(merge(castG), castM, 'conteiner-cantoneiras'));
  lab.add(mk(merge([-1, 1].flatMap(a => [-1, 1].flatMap(b => [0, 1].map(top => new THREE.BoxGeometry(0.03, 0.05, 0.07).translate(a * (CL + 0.002), top ? CH - 0.059 : 0.059, b * (CW - 0.081)))))), M.rubber(), 'conteiner-furos'));
  // marco da porta, quadro e vidro da janela, grade, degrau de chapa xadrez
  lab.add(mk(merge([box(-CL - 0.006, -CL + 0.1, DY0, DY1 + 0.05, DZ0 - 0.05, DZ0), box(-CL - 0.006, -CL + 0.1, DY0, DY1 + 0.05, DZ1, DZ1 + 0.05), box(-CL - 0.006, -CL + 0.1, DY1, DY1 + 0.05, DZ0 - 0.05, DZ1 + 0.05),
    box(-CL - 0.004, -CL + 0.09, WY[0] - 0.04, WY[0], WZ[0] - 0.04, WZ[1] + 0.04), box(-CL - 0.004, -CL + 0.09, WY[1], WY[1] + 0.04, WZ[0] - 0.04, WZ[1] + 0.04),
    box(-CL - 0.004, -CL + 0.09, WY[0], WY[1], WZ[0] - 0.04, WZ[0]), box(-CL - 0.004, -CL + 0.09, WY[0], WY[1], WZ[1], WZ[1] + 0.04)]), frameM, 'lab-marcos'));
  lab.add(openMk(new THREE.PlaneGeometry(WZ[1] - WZ[0], WY[1] - WY[0]).rotateY(-Math.PI / 2).translate(-CL + 0.045, (WY[0] + WY[1]) / 2, (WZ[0] + WZ[1]) / 2), M.glass(), 'lab-janela-vidro'));
  lab.add(mk(merge([0.2, 0.4, 0.6, 0.8].map(f => cylAt(0.007, V(-CL - 0.03, WY[0], K.lerp(WZ[0], WZ[1], f)), V(-CL - 0.03, WY[1], K.lerp(WZ[0], WZ[1], f)), 8))
    .concat([cylAt(0.007, V(-CL - 0.03, (WY[0] + WY[1]) / 2, WZ[0]), V(-CL - 0.03, (WY[0] + WY[1]) / 2, WZ[1]), 8)])
    .concat([WY[0] + 0.05, WY[1] - 0.05].flatMap(y => [WZ[0] + 0.02, WZ[1] - 0.02].map(z => cylAt(0.006, V(-CL - 0.035, y, z), V(-CL + 0.002, y, z), 6))))), galvM, 'lab-grade'));
  const STEP = { x: [-CL - 0.47, -CL - 0.01], z: [DZ0 - 0.13, DZ1 + 0.13], y: 0.1 };
  lab.add(mk(merge([box(STEP.x[0], STEP.x[1], 0.02, STEP.y, STEP.z[0], STEP.z[1]), box(STEP.x[0] + 0.03, STEP.x[0] + 0.07, 0, 0.02, STEP.z[0] + 0.04, STEP.z[1] - 0.04), box(STEP.x[1] - 0.07, STEP.x[1] - 0.03, 0, 0.02, STEP.z[0] + 0.04, STEP.z[1] - 0.04)]),
    K.mat(0x9aa1a5, { tri: 'metal', rough: 0.45, metal: 0.8 }), 'lab-degrau'));
  // placa do laboratório na lateral de −z (aparafusada nas cristas): faixa da marca, ícone de manômetro e o nome
  const signT = canvasTex(1024, 192);
  { const g = signT.g; g.fillStyle = '#f7f8f8'; g.fillRect(0, 0, 1024, 192); g.fillStyle = '#01435d'; g.fillRect(0, 150, 1024, 42); g.fillStyle = '#8fc347'; g.fillRect(0, 142, 1024, 8);
    g.strokeStyle = '#01435d'; g.lineWidth = 10; g.beginPath(); g.arc(96, 74, 52, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 6; for (let i = 0; i <= 8; i++) { const a = (-135 + 270 * i / 8) * Math.PI / 180; g.beginPath(); g.moveTo(96 + Math.sin(a) * 40, 74 - Math.cos(a) * 40); g.lineTo(96 + Math.sin(a) * 30, 74 - Math.cos(a) * 30); g.stroke(); }
    g.strokeStyle = '#d23a26'; g.lineWidth = 7; g.beginPath(); g.moveTo(96, 74); g.lineTo(96 + Math.sin(0.8) * 36, 74 - Math.cos(0.8) * 36); g.stroke();
    g.fillStyle = '#01435d'; g.textBaseline = 'middle'; g.font = '800 60px Montserrat, Inter, sans-serif'; TXT(g, 'LABORATÓRIO DE CALIBRAÇÃO', 182, 62);
    g.font = '600 30px Montserrat, Inter, sans-serif'; g.fillStyle = '#3b5560'; TXT(g, 'PRESSÃO · TEMPERATURA · ELÉTRICA', 184, 116);
    g.fillStyle = '#ffffff'; g.font = '700 26px Montserrat, Inter, sans-serif'; TXT(g, 'ESTALEIRO SÃO TOMÉ · RASTREABILIDADE METROLÓGICA', 22, 171); signT.tx.needsUpdate = true; }
  lab.add(mk(box(-1.55, 0.95, 1.38, 1.86, -CW - 0.012, -CW + 0.002), K.mat(0xdfe3e5, { rough: 0.5, metal: 0.3 }), 'lab-placa'));
  lab.add(openMk(new THREE.PlaneGeometry(2.46, 0.46).rotateY(Math.PI).translate(-0.3, 1.62, -CW - 0.0135), K.realize(new THREE.MeshStandardMaterial({ map: signT.tx, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 })), 'lab-placa-face'));
  // condensadora do ar-condicionado no fundo e cabo de energia descendo ao piso do cais
  lab.add(mk(merge([rbox(0.32, 0.6, 0.82, 0.02).translate(CL + 0.17, 0.62, 0.4), box(CL, CL + 0.04, 0.3, 0.34, 0.05, 0.75)]), K.mat(0xd6d9da, { rough: 0.5, metal: 0.3 }), 'lab-condensadora'));
  lab.add(mk(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 24).rotateZ(Math.PI / 2).translate(CL + 0.335, 0.66, 0.4), M.dark(), 'lab-condensadora-grade'));
  // ---- interior: forro branco, piso vinílico, luminárias de LED
  lab.add(mk(merge([box(-CL + 0.05, CL - 0.06, 0.08, FLR, -CW + 0.06, CW - 0.06)]), floorM, 'lab-piso'));
  lab.add(mk(merge([box(-CL + 0.06, CL - 0.06, FLR, CH - 0.27, CW - 0.08, CW - 0.06), box(-CL + 0.06, CL - 0.06, FLR, CH - 0.27, -CW + 0.06, -CW + 0.08),
    box(-CL + 0.06, CL - 0.06, CH - 0.29, CH - 0.27, -CW + 0.06, CW - 0.06), box(CL - 0.08, CL - 0.06, FLR, CH - 0.27, -CW + 0.08, CW - 0.08)]), linM, 'lab-forro'));
  const labLedM = K.realize(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6ea, emissiveIntensity: 2.2, roughness: 0.4 }));
  lab.add(mk(merge([box(-2.5, -1.3, CH - 0.31, CH - 0.29, -0.18, 0.18), box(-0.7, 0.5, CH - 0.31, CH - 0.29, -0.18, 0.18)]), labLedM, 'lab-luminarias', false));
  const labLight = new THREE.PointLight(0xfff2e2, 0, 7, 2); labLight.name = 'lab-luz'; labLight.position.set(LX - 1.6, LY + 2.05, LZ + 0.2); group.add(labLight);
  // ar-condicionado interno, extintor junto da porta e armário alto na parede de −z
  lab.add(mk(rbox(0.2, 0.28, 0.82, 0.03).translate(CL - 0.19, 2.02, -0.2), K.mat(0xf4f5f5, { rough: 0.4 }), 'lab-split'));
  { const prof = [new THREE.Vector2(0, 0), new THREE.Vector2(0.075, 0), new THREE.Vector2(0.075, 0.44)];   // cilindro com domo: torno fechado no eixo
    for (let k = 1; k <= 6; k++) { const a = k / 6 * Math.PI / 2; prof.push(new THREE.Vector2(k === 6 ? 0 : 0.075 * Math.cos(a), 0.44 + 0.075 * Math.sin(a))); }
    lab.add(mk(new THREE.LatheGeometry(prof, 18).translate(-CL + 0.2, FLR + 0.08, -CW + 0.2), M.red(), 'lab-extintor')); }
  lab.add(mk(merge([cylAt(0.016, V(-CL + 0.2, FLR + 0.58, -CW + 0.2), V(-CL + 0.2, FLR + 0.66, -CW + 0.2), 10), box(-CL + 0.17, -CL + 0.27, FLR + 0.64, FLR + 0.66, -CW + 0.185, -CW + 0.215), box(-CL + 0.18, -CL + 0.22, FLR + 0.2, FLR + 0.5, -CW + 0.08, -CW + 0.12)]), darkM, 'lab-extintor-valvula'));
  lab.add(mk(merge([box(-0.62, 0.2, FLR, 2.05, -CW + 0.08, -CW + 0.56)]), K.mat(0x8a9297, { rough: 0.45, metal: 0.4 }), 'lab-armario'));
  lab.add(mk(merge([box(-0.215, -0.205, FLR + 0.05, 2.0, -CW + 0.555, -CW + 0.565), ...[-0.25, -0.17].map(x => box(x, x + 0.012, 1.0, 1.2, -CW + 0.56, -CW + 0.58))]), darkM, 'lab-armario-detalhes'));
  // ---- bancada na parede de +z: tampo fenólico, estrutura, gaveteiro e painel perfurado com instrumentos
  const BX = [-2.62, -0.6], BZ = [0.55, CW - 0.08], BT = 0.985;
  lab.add(mk(box(BX[0], BX[1], BT - 0.03, BT, BZ[0], BZ[1]), benchM, 'bancada-tampo'));
  lab.add(mk(merge([[BX[0] + 0.04, BZ[0] + 0.04], [BX[1] - 0.04, BZ[0] + 0.04], [BX[0] + 0.04, BZ[1] - 0.04], [BX[1] - 0.04, BZ[1] - 0.04]].map(([x, z]) => box(x - 0.02, x + 0.02, FLR, BT - 0.03, z - 0.02, z + 0.02))
    .concat([box(BX[0] + 0.02, BX[1] - 0.02, FLR + 0.17, FLR + 0.19, BZ[0] + 0.03, BZ[1] - 0.03), box(BX[0] + 0.02, BX[1] - 0.02, BT - 0.08, BT - 0.03, BZ[0] + 0.02, BZ[0] + 0.04)])), K.mat(0x6e767c, { rough: 0.45, metal: 0.6 }), 'bancada-estrutura'));
  lab.add(mk(box(-1.22, -0.64, FLR + 0.02, BT - 0.04, BZ[0] + 0.02, BZ[1] - 0.03), K.mat(0x7d858b, { rough: 0.5, metal: 0.4 }), 'bancada-gaveteiro'));
  lab.add(mk(merge([0, 1, 2, 3].flatMap(i => { const y0 = FLR + 0.04 + i * 0.2; return [box(-1.2, -0.66, y0 + 0.185, y0 + 0.19, BZ[0], BZ[0] + 0.022), box(-0.98, -0.88, y0 + 0.14, y0 + 0.155, BZ[0] - 0.012, BZ[0] + 0.02)]; })), darkM, 'bancada-gavetas'));
  const pegT = canvasTex(512, 256);
  { const g = pegT.g; g.fillStyle = '#c7cccf'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#4c5257'; for (let y = 8; y < 256; y += 16) for (let x = 8; x < 512; x += 16) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); } pegT.tx.needsUpdate = true; }
  lab.add(mk(box(-2.5, -0.8, 1.25, 2.0, CW - 0.095, CW - 0.08), K.realize(new THREE.MeshStandardMaterial({ map: pegT.tx, roughness: 0.6, metalness: 0.3 })), 'painel-perfurado'));
  // manômetros de referência pendurados (só marcas, sem números), rolo de mangueira e chaves
  const faceT = canvasTex(512, 512); drawGaugeFace(faceT);
  const faceM = K.realize(new THREE.MeshStandardMaterial({ map: faceT.tx, emissive: 0xffffff, emissiveMap: faceT.tx, emissiveIntensity: 0.16, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 }));
  [-2.25, -2.0, -1.75].forEach((x, i) => {
    const r = 0.04 + 0.008 * (i % 2), y = 1.72 - 0.02 * i, z = CW - 0.12;
    lab.add(mk(merge([new THREE.CylinderGeometry(r, r, 0.03, 28).rotateX(Math.PI / 2).translate(x, y, z), cylAt(0.006, V(x, y - r, z), V(x, y - r - 0.03, z), 8)]), K.mat(0x15171a, { rough: 0.4, metal: 0.4 }), 'ref-caixa-' + i));
    lab.add(openMk(new THREE.CircleGeometry(r * 0.92, 28).rotateY(Math.PI).translate(x, y, z - 0.0155), faceM, 'ref-mostrador-' + i));   // virado para −z (sala)
  });
  lab.add(mk(new THREE.TorusGeometry(0.11, 0.012, 8, 30).translate(-1.35, 1.6, CW - 0.13), M.rubber(), 'rolo-mangueira'));
  lab.add(mk(merge([0, 1, 2, 3, 4].map(i => box(-1.1 + i * 0.05, -1.088 + i * 0.05, 1.42 - i * 0.02, 1.62 + i * 0.01, CW - 0.115, CW - 0.103))), chromeM, 'jogo-chaves'));
  lab.add(mk(merge([box(-2.5, -0.8, 2.04, 2.065, CW - 0.32, CW - 0.08), box(-2.48, -2.46, 1.95, 2.04, CW - 0.32, CW - 0.3), box(-0.84, -0.82, 1.95, 2.04, CW - 0.32, CW - 0.3)]), galvM, 'prateleira'));
  [[-2.3, 0x1f2327], [-1.9, 0xd6a21d], [-1.45, 0x2b4f7a]].forEach(([x, c], i) => lab.add(mk(rbox(0.3, 0.17, 0.2, 0.012).translate(x, 2.15, CW - 0.2), K.mat(c, { rough: 0.55 }), 'maleta-instrumento-' + i)));
  // ---- bomba de comparação: base, corpo anodizado, reservatório de óleo, volante de ajuste fino, válvula de alívio, alavanca
  const PB = V(-2.235, BT, 0.71);
  lab.add(mk(box(-2.45, -2.02, BT, BT + 0.012, 0.6, 0.82), galvM, 'bomba-base'));
  lab.add(mk(rbox(0.34, 0.06, 0.16, 0.01).translate(PB.x, BT + 0.042, PB.z), K.mat(0x1f3a5a, { rough: 0.3, metal: 0.6 }), 'bomba-comparadora'));
  lab.add(mk(new THREE.CylinderGeometry(0.028, 0.028, 0.075, 20).translate(-2.39, BT + 0.11, 0.765), K.mat(0xd9a441, { rough: 0.1, metal: 0, opacity: 0.6 }), 'bomba-reservatorio'));
  lab.add(mk(new THREE.CylinderGeometry(0.03, 0.03, 0.016, 20).translate(-2.39, BT + 0.155, 0.765), darkM, 'bomba-tampa'));
  lab.add(mk(merge([new THREE.TorusGeometry(0.036, 0.006, 8, 24).rotateY(Math.PI / 2).translate(-2.475, BT + 0.045, 0.69), new THREE.CylinderGeometry(0.01, 0.01, 0.04, 10).rotateZ(Math.PI / 2).translate(-2.45, BT + 0.045, 0.69),
    ...[0, 1, 2].map(i => { const a = i * 2 * Math.PI / 3; return cylAt(0.004, V(-2.475, BT + 0.045, 0.69), V(-2.475, BT + 0.045 + 0.034 * Math.cos(a), 0.69 + 0.034 * Math.sin(a)), 6); })]), chromeM, 'bomba-volante'));
  lab.add(mk(new THREE.CylinderGeometry(0.012, 0.014, 0.022, 14).translate(-2.13, BT + 0.083, 0.785), M.red(), 'bomba-alivio'));
  const PORT_G = V(-2.3, BT + 0.072, 0.665), PORT_R = V(-2.12, BT + 0.072, 0.745);
  lab.add(mk(merge([PORT_G, PORT_R].map(p => new THREE.CylinderGeometry(0.013, 0.013, 0.02, 6).translate(p.x, p.y + 0.01, p.z))), chromeM, 'bomba-conexoes'));
  const PIV = V(-2.115, BT + 0.08, 0.6);
  lab.add(mk(merge([-1, 1].map(s => box(PIV.x - 0.025, PIV.x + 0.025, BT + 0.07, PIV.y + 0.02, PIV.z + s * 0.018 - 0.004, PIV.z + s * 0.018 + 0.004))), K.mat(0x1f3a5a, { rough: 0.3, metal: 0.6 }), 'bomba-garfo'));
  const lever = new THREE.Group(); lever.name = 'bomba-alavanca'; lever.position.copy(PIV); lab.add(lever);
  const LH = new THREE.Vector3(-0.18, 0, -0.17).normalize(); lever.rotation.y = Math.atan2(-LH.z, LH.x);   // eixo +x local → horizontal da alavanca
  const leverArm = new THREE.Group(); lever.add(leverArm);
  leverArm.add(mk(merge([cylAt(0.009, V(0, 0, 0), V(0.25, 0, 0), 12), new THREE.CylinderGeometry(0.014, 0.014, 0.034, 14).rotateX(Math.PI / 2)]), chromeM, 'alavanca'));
  leverArm.add(mk(cylAt(0.016, V(0.2, 0, 0), V(0.29, 0, 0), 14), M.red(), 'alavanca-punho'));
  const LEVER_GRIP = V(0.255, 0, 0), LEVER_UP = 0.55, LEVER_DN = 0.08;
  // manômetro de bordo no bocal de teste, mostrador virado para a câmera do fim do 5.3: caixa, aro, mostrador, ponteiro, vidro
  const GC = L3(LB3.gauge), camG = L3(camPathAt(rel('s5.3', 3.5)).pos), GN = camG.clone().sub(GC).normalize();
  const GU = YUP.clone().addScaledVector(GN, -YUP.dot(GN)).normalize(), GX = GU.clone().cross(GN).normalize();
  const gauge = new THREE.Group(); gauge.name = 'manometro'; gauge.position.copy(GC); gauge.quaternion.copy(basisQ(GX, GU, GN)); lab.add(gauge);
  gauge.add(mk(new THREE.CylinderGeometry(0.05, 0.05, 0.036, 40).rotateX(Math.PI / 2).translate(0, 0, -0.019), K.mat(0x15171a, { rough: 0.35, metal: 0.4 }), 'manometro-caixa'));
  gauge.add(mk(new THREE.TorusGeometry(0.05, 0.004, 8, 48).translate(0, 0, 0.002), chromeM, 'manometro-aro'));
  gauge.add(mk(merge([new THREE.CylinderGeometry(0.009, 0.009, 0.03, 6).translate(0, -0.064, -0.016), cylAt(0.006, V(0, -0.05, -0.016), V(0, -0.064, -0.016), 8)]), chromeM, 'manometro-soquete'));
  const face = openMk(new THREE.CircleGeometry(0.047, 48).translate(0, 0, 0.001), faceM, 'manometro-mostrador'); gauge.add(face);
  const needle = new THREE.Group(); needle.position.z = 0.0035; gauge.add(needle);
  { const sh = new THREE.Shape([new THREE.Vector2(-0.0026, -0.011), new THREE.Vector2(0.0026, -0.011), new THREE.Vector2(0.0007, 0.041), new THREE.Vector2(-0.0007, 0.041)]);
    needle.add(mk(new THREE.ExtrudeGeometry(sh, { depth: 0.0012, bevelEnabled: false }), K.mat(0x0d0d0d, { rough: 0.5 }), 'ponteiro', false));
    needle.add(mk(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.00095, 0.03), new THREE.Vector2(0.00095, 0.03), new THREE.Vector2(0.0007, 0.041), new THREE.Vector2(-0.0007, 0.041)]), { depth: 0.0013, bevelEnabled: false }), K.mat(0xc4271c, { rough: 0.5 }), 'ponteiro-ponta', false));
    needle.add(mk(new THREE.CylinderGeometry(0.0042, 0.0042, 0.0045, 14).rotateX(Math.PI / 2).translate(0, 0, 0.0014), chromeM, 'ponteiro-eixo', false)); }
  gauge.add(openMk(new THREE.CircleGeometry(0.049, 40).translate(0, 0, 0.0072), M.glass(), 'manometro-vidro'));
  gauge.updateMatrix();
  const SOCK = V(0, -0.079, -0.016).applyMatrix4(gauge.matrix);
  lab.add(mk(merge([cylAt(0.0065, V(PORT_G.x, PORT_G.y + 0.02, PORT_G.z), SOCK, 10), new THREE.CylinderGeometry(0.011, 0.011, 0.014, 6).translate(PORT_G.x, PORT_G.y + 0.026, PORT_G.z)]), chromeM, 'manometro-niple'));
  // calibrador de pressão de referência em pé no apoio, tela virada para a câmera; mangueira da bomba até o módulo de pressão
  const calib = new THREE.Group(); calib.name = 'calibrador'; lab.add(calib);
  { const at = V(-2.04, BT + 0.085, 0.93), n = camG.clone().sub(at).setY(0).normalize().add(V(0, 0.32, 0)).normalize(), X = YUP.clone().cross(n).normalize();
    calib.position.copy(at); calib.quaternion.copy(basisQ(X, n.clone().cross(X), n)); }
  calib.add(mk(rbox(0.092, 0.16, 0.038, 0.01), K.mat(0x30353a, { rough: 0.55 }), 'calibrador-corpo'));
  calib.add(mk(merge([rbox(0.1, 0.032, 0.046, 0.009).translate(0, 0.07, 0), rbox(0.1, 0.032, 0.046, 0.009).translate(0, -0.07, 0)]), K.mat(0xe0742c, { rough: 0.6 }), 'calibrador-protetor'));
  calib.add(mk(merge([-0.024, 0, 0.024].map(x => new THREE.CylinderGeometry(0.0075, 0.0075, 0.006, 12).rotateX(Math.PI / 2).translate(x, -0.034, 0.019))), darkM, 'calibrador-teclas'));
  calib.add(mk(merge([new THREE.CylinderGeometry(0.013, 0.013, 0.03, 14).translate(0, 0.1, 0), new THREE.CylinderGeometry(0.009, 0.009, 0.012, 6).translate(0, 0.119, 0)]), chromeM, 'calibrador-modulo'));
  calib.add(mk(barAt(0.06, 0.008, V(0, 0.02, -0.02), V(0, -0.08, -0.07)), darkM, 'calibrador-apoio'));
  const calT = canvasTex(320, 240);
  const calScreen = openMk(new THREE.PlaneGeometry(0.07, 0.0525).translate(0, 0.022, 0.0195), K.realize(new THREE.MeshBasicMaterial({ map: calT.tx, color: hot(0xffffff, 1.05), toneMapped: false })), 'calibrador-visor'); calib.add(calScreen);
  calib.updateMatrix();
  const CAL_IN = V(0, 0.125, 0).applyMatrix4(calib.matrix);
  const hoseRef = openMk(tube([V(PORT_R.x, PORT_R.y + 0.02, PORT_R.z), V(PORT_R.x + 0.01, PORT_R.y + 0.07, PORT_R.z + 0.03), V(-2.02, BT + 0.17, 0.84), V(CAL_IN.x - 0.02, CAL_IN.y + 0.08, CAL_IN.z - 0.04), V(CAL_IN.x, CAL_IN.y + 0.03, CAL_IN.z), CAL_IN], 0.0048, 40, 8), M.rubber(), 'mangueira-referencia'); lab.add(hoseRef);
  const DRAIN = V(-2.26, BT, 0.99);
  lab.add(mk(merge([new THREE.CylinderGeometry(0.04, 0.04, 0.12, 18).translate(DRAIN.x, BT + 0.06, DRAIN.z), new THREE.CylinderGeometry(0.015, 0.02, 0.025, 12).translate(DRAIN.x, BT + 0.132, DRAIN.z)]), K.mat(0xdfe6ea, { rough: 0.2, opacity: 0.7 }), 'frasco-dreno'));
  const hoseDrain = openMk(tube([V(-2.13, BT + 0.07, 0.8), V(-2.15, BT + 0.06, 0.88), V(-2.22, BT + 0.15, 0.96), V(DRAIN.x, BT + 0.15, DRAIN.z)], 0.004, 24, 6), K.mat(0xc8d4da, { rough: 0.3, opacity: 0.8 }), 'mangueira-dreno'); lab.add(hoseDrain);
  // laptop com o gráfico instrumento × padrão (pontos entram em cada patamar assentado), virado para a porta
  const laptop = new THREE.Group(); laptop.name = 'laptop'; laptop.position.set(-1.5, BT, 0.86); laptop.rotation.y = Math.atan2(-1, -0.55) + Math.PI; lab.add(laptop);
  laptop.add(mk(rbox(0.33, 0.018, 0.23, 0.006).translate(0, 0.009, 0), K.mat(0x2a2e33, { rough: 0.4, metal: 0.5 }), 'laptop-base'));
  laptop.add(mk(box(-0.14, 0.14, 0.0181, 0.0186, -0.09, 0.0), darkM, 'laptop-teclado'));
  const lid = new THREE.Group(); lid.position.set(0, 0.018, 0.112); lid.rotation.x = -0.25; laptop.add(lid);   // dobradiça na borda de trás
  lid.add(mk(rbox(0.33, 0.22, 0.008, 0.005).translate(0, 0.11, 0.0), K.mat(0x2a2e33, { rough: 0.4, metal: 0.5 }), 'laptop-tampa'));
  const plotT = canvasTex(512, 320);
  const plotScreen = openMk(new THREE.PlaneGeometry(0.3, 0.1875).rotateY(Math.PI).translate(0, 0.112, -0.0045), K.realize(new THREE.MeshBasicMaterial({ map: plotT.tx, color: hot(0xffffff, 1.1), toneMapped: false })), 'laptop-tela'); lid.add(plotScreen);
  // ---- porta de pessoal (abre para fora, dobradiça em z = DZ1): folha na cor da marca, chapa de chute, placa, maçanetas e dobradiças
  const doorG = new THREE.Group(); doorG.name = 'lab-porta'; doorG.position.set(-CL - 0.005, DY0, DZ1); lab.add(doorG);
  const DW = DZ1 - DZ0 - 0.01, DH = DY1 - DY0 - 0.01;
  doorG.add(mk(box(0.002, 0.047, 0.005, DH, -DW - 0.005, -0.005), tealM, 'porta-folha'));
  doorG.add(mk(box(-0.002, 0.004, 0.02, 0.27, -DW + 0.02, -0.03), chromeM, 'porta-chapa'));
  doorG.add(mk(box(-0.003, 0.004, 1.38, 1.62, -DW + 0.07, -0.13), K.mat(0xf3f4f4, { rough: 0.5 }), 'porta-placa'));
  const doorSignT = canvasTex(512, 256);
  { const g = doorSignT.g; g.fillStyle = '#f3f4f4'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#01435d'; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.font = '800 52px Montserrat, Inter, sans-serif'; TXT(g, 'CALIBRAÇÃO', 256, 52); g.font = '600 26px Montserrat, Inter, sans-serif'; g.fillStyle = '#3b5560'; TXT(g, 'USO OBRIGATÓRIO DE EPI', 256, 100);
    [[176, 'capacete'], [336, 'oculos']].forEach(([x, k]) => { g.fillStyle = '#1f5fa8'; g.beginPath(); g.arc(x, 178, 58, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ffffff'; g.strokeStyle = '#ffffff'; g.lineWidth = 9;
      if (k === 'capacete') { g.beginPath(); g.arc(x, 190, 34, Math.PI, 0); g.fill(); g.fillRect(x - 46, 186, 92, 12); }
      else { g.beginPath(); g.arc(x - 20, 180, 16, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(x + 20, 180, 16, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(x - 4, 178); g.lineTo(x + 4, 178); g.stroke(); } });
    doorSignT.tx.needsUpdate = true; }
  doorG.add(openMk(new THREE.PlaneGeometry(DW - 0.2, 0.24).rotateY(-Math.PI / 2).translate(-0.0035, 1.5, -(DW - 0.2) / 2 - 0.13 + 0.0), K.realize(new THREE.MeshStandardMaterial({ map: doorSignT.tx, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 })), 'porta-placa-face'));
  doorG.add(mk(merge([0.2, 1.0, 1.8].map(y => new THREE.CylinderGeometry(0.012, 0.012, 0.11, 12).translate(-0.004, y, -0.002))), galvM, 'porta-dobradicas'));
  const HY = 1.01, HZ = -DW + 0.07;
  const mkHandle = (sx, name) => {   // sx −1: lado de fora; +1: lado de dentro
    const h = new THREE.Group(); h.name = name; h.position.set(sx < 0 ? 0.002 : 0.047, HY, HZ); doorG.add(h);
    h.add(mk(new THREE.CylinderGeometry(0.027, 0.027, 0.012, 20).rotateZ(Math.PI / 2).translate(sx * 0.006, 0, 0), chromeM, name + '-espelho'));
    h.add(mk(merge([cylAt(0.0085, V(0, 0, 0), V(sx * 0.05, 0, 0), 10), cylAt(0.0095, V(sx * 0.05, 0, 0), V(sx * 0.05, 0, 0.12), 12), new THREE.SphereGeometry(0.0095, 12, 8).translate(sx * 0.05, 0, 0.12)]), chromeM, name + '-alavanca'));
    return h;
  };
  const handleO = mkHandle(-1, 'macaneta-fora'), handleI = mkHandle(1, 'macaneta-dentro');
  doorG.add(mk(new THREE.CylinderGeometry(0.011, 0.011, 0.014, 14).rotateZ(Math.PI / 2).translate(-0.004, HY - 0.075, HZ), K.mat(0xc9a24a, { rough: 0.3, metal: 0.9 }), 'porta-cilindro'));
  const DOOR_GRIP = V(-0.05, 0, 0.075), DOOR_MAX = 1.5;
  // ---- técnico de calibração: abre a porta (mão direita na maçaneta), entra e assume a bomba (mão esquerda na alavanca)
  const cal = worker({ suit: 'navy', helmet: 'white', gear: ['oculos'], name: 'tecnico-calibracao' });
  lab.add(cal.group);
  const A3 = V(-3.62, 0, -0.25), S3 = V(-2.6, 0, 0.19);
  const walk3 = curveOf([V(A3.x, 0, A3.z), V(-3.38, 0, 0.05), V(-3.1, 0, 0.25), V(-2.86, 0, 0.31), V(-2.7, 0, 0.27), V(S3.x, 0, S3.z)]), walkLen = walk3.getLength();
  const floorS = (x, z) => { const k = K.smooth(K.range(x, STEP.x[0] - 0.1, STEP.x[0] + 0.06)), k2 = K.smooth(K.range(x, -CL - 0.06, -CL + 0.04)); return K.lerp(0, STEP.y, k) * (z >= STEP.z[0] - 0.1 && z <= STEP.z[1] + 0.1 ? 1 : 0) * (1 - k2) + FLR * k2; };
  const trap = (u, r = 0.2) => { const v = 1 / (1 - r); if (u <= 0) return 0; if (u >= 1) return 1; if (u < r) return v * u * u / (2 * r); if (u > 1 - r) return 1 - v * (1 - u) ** 2 / (2 * r); return v * (u - r / 2); };
  const BENCH_R = V(-2.78, BT + 0.012, 0.51);   // mão direita apoiada na borda do tampo
  const lab3 = { door: 0, handOnDoor: 9, handOnLever: 9, leverA: LEVER_UP };
  // ---- 5.3 animação: porta, técnico, alavanca, ponteiro, telas e luz
  let calKey = '', plotKey = '';
  const LAB_LUX = 6;
  const toP3 = (v) => v.clone().sub(cal.group.position).applyAxisAngle(YUP, -cal.group.rotation.y);   // laboratório → pessoa
  const lookAt3 = (target, pos, yaw, y0) => { const h = target.clone().sub(V(pos.x, y0 + 1.62, pos.z)).applyAxisAngle(YUP, -yaw);
    return { headYaw: THREE.MathUtils.clamp(Math.atan2(h.x, h.z), -0.9, 0.9), headPitch: THREE.MathUtils.clamp(Math.atan2(-h.y, Math.hypot(h.x, h.z)), -0.3, 0.75) }; };
  const mixHead = (a, b, w) => ({ headYaw: K.lerp(a.headYaw, b.headYaw, w), headPitch: K.lerp(a.headPitch, b.headPitch, w) });
  // passada longa (0,64 m): tornozelos 1,6× o ciclo base de 0,4 m, pélvis um pouco mais baixa
  const longWalk = (ph) => { const p = POSES.walk(ph);
    return { ...p, pelvis: [p.pelvis[0], p.pelvis[1] - 0.012, p.pelvis[2]], ankles: { l: [p.ankles.l[0], p.ankles.l[1], p.ankles.l[2] * 1.6], r: [p.ankles.r[0], p.ankles.r[1], p.ankles.r[2] * 1.6] } }; };
  const IDLE_H = { l: V(0.23, 0.857, 0.035), r: V(-0.23, 0.857, 0.035) };
  // palma na pega: o pulso fica 3,5 cm antes do ponto de pega, na direção ombro → pega
  const palm = (gp, side, pos, y0, yaw) => { const sh = V(pos.x, y0 + 1.39, pos.z).add(V(side * 0.205, 0, 0).applyAxisAngle(YUP, yaw)); return gp.clone().addScaledVector(gp.clone().sub(sh).normalize(), -0.035); };
  function update53(t, I) {
    const u = I.lab.door, G = I.gauge, [W0, W1] = LB3.walk;
    doorG.rotation.y = DOOR_MAX * u; lab3.door = doorG.rotation.y;
    // maçaneta: abaixada antes de a porta sair do batente, solta quando a mão larga
    const press = K.smooth(K.range(t, rel('s5.3', 0.27), rel('s5.3', 0.34))) * (1 - K.smooth(K.range(u, 0.55, 0.7)));
    handleO.rotation.x = handleI.rotation.x = 0.45 * press;
    // alavanca: desce em cada bombada (a pressão só sobe na descida) e volta em 0,11 s no intervalo
    const STK = INSPECT.gauge.strokes; let a = LEVER_UP;
    for (let k = 0; k < STK.length; k++) {
      const [s0, s1] = STK[k], nx = k + 1 < STK.length ? STK[k + 1][0] : s1 + 0.4;
      if (t >= s0 && t <= s1) a = LEVER_UP - (LEVER_UP - LEVER_DN) * K.smooth(K.range(t, s0, s1));
      else if (t > s1 && t < nx) a = LEVER_DN + (LEVER_UP - LEVER_DN) * K.smooth(K.range(t, s1, Math.min(nx, s1 + 0.11)));
    }
    leverArm.rotation.z = a; lab3.leverA = a;
    const deg = -135 + 270 * G.needle; needle.rotation.z = -deg * Math.PI / 180; last.needleDeg = deg; last.refDeg = -135 + 270 * G.ref;
    // técnico: parado na porta puxando a maçaneta → caminha pelo degrau e entra → assume a bomba
    const wu = trap(K.range(t, W0, W1), 0.2), walking = t > W0 && t < W1;
    let pos, yaw;
    if (t <= W0) { pos = A3.clone(); yaw = Math.PI / 2 + 0.15 - 0.5 * K.smooth(K.range(u, 0, 0.55)); }
    else {
      const q = Math.min(1, wu), P = walk3.getPointAt(q), tg = walk3.getTangentAt(Math.min(0.999, Math.max(0.001, q))), h = Math.atan2(tg.x, tg.z);
      pos = V(P.x, 0, P.z);
      yaw = q < 0.15 ? K.lerp(Math.PI / 2 - 0.35, h, K.smooth(q / 0.15)) : K.lerp(h, 0, K.smooth(K.range(q, 0.55, 1)));
    }
    const y0 = floorS(pos.x, pos.z); pos.y = y0;
    cal.group.position.copy(pos); cal.group.rotation.y = yaw;
    lab.updateMatrixWorld(true);
    const gripL = (o, p) => lab.worldToLocal(o.localToWorld(p.clone()));   // ponto de pega em coordenadas do laboratório
    const DG = gripL(handleO, DOOR_GRIP), LG = gripL(leverArm, LEVER_GRIP);
    const wk = walking ? K.smooth(K.range(wu, 0, 0.08)) * (1 - K.smooth(K.range(wu, 0.9, 1))) : 0, ph = (wu * walkLen) / 1.28;
    const pitch = t <= W0 ? K.lerp(0.15, 0.05, K.smooth(K.range(u, 0, 0.55))) : K.lerp(0.05, 0.1, K.smooth(K.range(t, W1 - 0.2, W1 + 0.05)));
    const base = blend({ ...POSES.idle(), pitch }, longWalk(ph), wk);
    // cabeça: olha a maçaneta → o caminho → o manômetro
    const hDoor = mixHead(lookAt3(DG, pos, yaw, y0), { headYaw: 0, headPitch: 0.1 }, 0.35), hWalk = { headYaw: 0, headPitch: 0.14 }, hGauge = lookAt3(GC, pos, yaw, y0);
    const head = mixHead(mixHead(hDoor, hWalk, K.smooth(K.range(t, W0 - 0.05, W0 + 0.18))), hGauge, K.smooth(K.range(t, W1 - 0.3, W1 + 0.02)));
    cal.setPose({ ...base, ...head });
    const swing = { l: V(...base.hands.l), r: V(...base.hands.r) };
    // mão direita: maçaneta até soltar (u 0,55…0,78) → balanço da caminhada → borda do tampo
    const rel1 = K.smooth(K.range(u, 0.55, 0.78)), toBench = K.smooth(K.range(t, W1 - 0.2, W1 + 0.04)), toLever = K.smooth(K.range(t, W1 - 0.22, W1 + 0.03));
    const R = toP3(palm(DG, -1, pos, y0, yaw)).lerp(t > W0 ? swing.r : IDLE_H.r, rel1).lerp(toP3(BENCH_R), toBench);
    const L = (t > W0 ? swing.l : IDLE_H.l).clone().lerp(toP3(palm(LG, 1, pos, y0, yaw)), toLever);
    cal.setHands({ r: R, l: L });
    lab.updateMatrixWorld(true);
    const wr = cal.group.localToWorld(cal.arms.r.wrist.clone()), wl = cal.group.localToWorld(cal.arms.l.wrist.clone());
    lab3.handOnDoor = wr.distanceTo(lab.localToWorld(DG.clone())); lab3.handOnLever = wl.distanceTo(lab.localToWorld(LG.clone()));
    // telas: calibrador (barra e pontos) e laptop (cada ponto entra com um anel no patamar assentado)
    const done = I.calib.points, ck = `${G.ref.toFixed(3)}|${done}`;
    if (ck !== calKey) { calKey = ck; drawCalib(calT, { ref: G.ref, done }); }
    const marks = INSPECT.gauge.marks, anim = marks.some(m => t >= m && t < m + 0.4), pk = `${done}|${anim ? Math.floor(t * 30) : 0}`;
    if (pk !== plotKey) { plotKey = pk; drawPlot(plotT, { pts: INSPECT.calib.pts, born: marks, t }); }
  }

  // ================================================================ 5.4 salvatagem (MSC.402): turco e baleeira de boreste
  // a geometria e o movimento do turco ficam em vessels.js (ship.userData.lifeboat); aqui as pessoas e o comando de cada fase
  const s54 = new THREE.Group(); s54.name = 'ensaios:5.4'; onShip.add(s54);
  const LB = ship.userData.lifeboat || null, RAFTS = (ship.userData.rafts || []).map(p => V(...p));
  const [WX0, WZ0] = DAVIT.winch, LBX = LB ? LB.x : -5, LBZ = LB ? LB.z : 7, LS = LB ? LB.side : 1;
  // tripulante no freio do guincho (por dentro, de frente para fora): a alavanca levantada solta o freio e a baleeira desce
  // (curvado, joelhos levemente dobrados: a alavanca de contrapeso fica abaixo da cintura)
  const opr = worker({ suit: 'orange', helmet: 'white', name: 'tripulante-guincho', pelvis: [0, 0.86, 0], pitch: 0.3, headPitch: 0.25, elbows: { l: [0.7, -0.5, -0.3], r: [-0.7, -0.6, 0.1] } });
  opr.group.position.set(LBX + WX0 - 0.25, BOAT, LBZ + LS * (WZ0 - 1.0)); opr.group.rotation.y = LS > 0 ? 0 : Math.PI; s54.add(opr.group);
  // inspetor do prestador habilitado com tablet, junto do braço de vante (fica no convés enquanto a baleeira desce)
  const insp = worker({ suit: 'navy', vest: 0xd4f020, helmet: 'white', name: 'inspetor-salvatagem', headPitch: -0.3 });
  const INSP_AT = V(LBX + DAVIT.hookX + 1.1, BOAT, LBZ + LS * (DAVIT.pivZ - 0.55));
  insp.group.position.copy(INSP_AT); insp.group.rotation.y = Math.atan2(LBX - INSP_AT.x, LBZ - INSP_AT.z); s54.add(insp.group);
  tablet(insp);
  // patrão da baleeira no posto, tronco para fora da escotilha, mão direita na alavanca de liberação
  const cox = worker({ suit: 'orange', helmet: 'white', name: 'patrao-baleeira', pitch: 0.12, headPitch: 0.05, elbows: { l: [0.8, -0.3, 0.2], r: [-0.6, -0.7, 0.2] } });
  if (LB) { cox.group.position.copy(LB.helm); cox.group.rotation.y = Math.PI / 2; LB.boat.add(cox.group); }
  const toLocal = (W, wp) => W.group.worldToLocal(wp.clone());
  const wristW = (W, s) => W.group.localToWorld(W.arms[s].wrist.clone());
  const davitLast = { winchGap: 9, coxGap: 9 };
  function update54(t, I, vis) {
    if (!LB) return;
    const D = I.davit, Lw = I.lifeboat;
    LB.set({ swing: D.swing, lowered: Lw.lowered, drift: D.drift, tongue: D.tongue, pull: D.pull, brake: D.brake, driftM: INSPECT.davit.driftM });
    cox.group.visible = vis;
    if (!vis) return;
    ship.updateMatrixWorld(true);
    { const hw = ship.localToWorld(LB.brakeHandle()), sh = opr.group.localToWorld(opr.pts.T(-0.205, 0.485, -0.01));   // mão no lado de dentro do contrapeso
      opr.setHands({ r: toLocal(opr, hw.clone().addScaledVector(hw.clone().sub(sh).normalize(), -0.05)), l: V(0.24, 0.9, 0.12) }); }
    cox.setHands({ r: toLocal(cox, LB.leverGrip()), l: toLocal(cox, LB.boat.localToWorld(V(-1.9, 3.36, -LS * 0.33))) });
    // inspetor: olha o tablet na inspeção e acompanha a baleeira depois
    const look = K.smooth(K.range(t, INSPECT.davit.check[1], INSPECT.davit.check[1] + 0.3));
    insp.setPose({ headPitch: K.lerp(0.45, -0.1, look), headYaw: K.lerp(0, 0.5, look) });
    insp.setHands({ l: V(0.12, 1.09, 0.31), r: V(-0.12, 1.09, 0.31) });
    davitLast.winchGap = wristW(opr, 'r').distanceTo(ship.localToWorld(LB.brakeHandle()));
    davitLast.coxGap = wristW(cox, 'r').distanceTo(LB.leverGrip());
  }
  // ================================================================ atualização
  let last = { t: 0, s: null, glow: 0, reading: 0, ut: false, px: probeX(0), echo: 0, needleDeg: -135, refDeg: -135 };
  let scanKey = '', dialKey = '', tagOk = null;
  function update(s) {
    const t = s.t, I = s.inspect, S = INSPECT.show, vis = t >= S[0] && t <= S[1];
    onShip.visible = vis;   // o grupo fica sempre visível: a luz do laboratório não entra e sai da cena (sem recompilar shaders)
    const labVis = t >= LB3.cut[0] && t < LB3.cut[1];
    lab.visible = labVis; labLight.intensity = labVis ? LAB_LUX : 0;
    if (labVis) update53(t, I);
    if (bead11 === undefined) bead11 = ship.getObjectByName('cordao') || null;
    if (bead11) bead11.visible = !vis;
    last.t = t; last.s = s;
    update54(t, I, vis);
    if (!vis) { vtLight.intensity = 0; return; }
    update51(t, I);
    // ---- 5.2
    const f = I.load.fill, hold = I.load.hold;
    hang.rotation.set(0.01 * Math.sin(1.25 * t), 0, 0.007 * Math.sin(0.95 * t + 1.3));
    setBag(f); setFillHose();
    const safe = s.safety?.['5.2'] ?? 0;
    zone.update(safe, t); cones.forEach(c => { c.visible = safe > 0.02; });
    const show52 = fade(t, rel('s5.2', 0.15), rel('s5.2', 0.6), rel('s5.3', 0.02), rel('s5.3', 0.22));   // some antes do corte para o cais
    dialM.opacity = show52; dial.visible = show52 > 0.002; leader.update(show52, t);
    const dk = `${f.toFixed(3)}|${hold > 0.5}`;
    if (dk !== dialKey) { dialKey = dk; drawLoadDial(dialT, { reading: f, hold }); }
    cellLedM.color.copy(hot(hold > 0.5 ? OKC : NEON, 3));
    last.reading = f;
  }
  update(stateAt(rel('s5.1', 3.18)));

  // ================================================================ status (testes) e âncoras do HUD
  const status = () => {
    const s = last.s, t = last.t;
    const out = { t, visible: onShip.visible || lab.visible, onShip: onShip.parent === ship, digits: digitsSeen };
    status51(out);   // 5.1: ferramentas nas mãos, películas × bicos, partículas × trinca, sonda × tela
    // 5.2
    const top = shipLocalOf(topShackle, V(0, 0, 0)), bottomY = shipLocalOf(hang, V(0, bagTopY(bagF) - bagH(bagF), 0)).y, cw = shipLocalOf(cell, V(0, 0, 0));
    out.load = { hookGap: +top.distanceTo(HK).toFixed(4), clearance: +(bottomY - DECK).toFixed(4), cell: cell.visible, volume: +volumeOf(bagF).toFixed(4),
      fill: s ? s.inspect.load.fill : 0, reading: last.reading, digits: false, zone: zone.group.visible, cellWorld: berthWorld(cw),
      hoseToValve: +fillHose.geometry.parameters.path.getPoint(1).distanceTo(V(-0.055, valve.position.y - 0.01, 0).applyMatrix4(hang.matrix)).toFixed(4) };   // ponta do mangote × bocal da válvula
    // 5.3: laboratório no cais (mundo), porta e mãos medidas nas peças, manômetro ligado ao calibrador
    const lw = lab.getWorldPosition(V()), dw = face.localToWorld(V(0, 0, 0)), nw = face.localToWorld(V(0, 0, 1)).sub(dw).normalize();
    const facing = s ? nw.dot(V(...s.cam.pos).sub(dw).normalize()) : 0;
    out.lab = { onQuay: lab.parent === group && lab.visible, world: [lw.x, lw.y, lw.z].map(v => +v.toFixed(4)), door: +lab3.door.toFixed(4),
      handOnDoor: +lab3.handOnDoor.toFixed(4), handOnLever: +lab3.handOnLever.toFixed(4) };
    out.gauge = { needleDeg: +last.needleDeg.toFixed(3), targetDeg: +last.refDeg.toFixed(3), dialWorld: [dw.x, dw.y, dw.z].map(v => +v.toFixed(4)),
      calibrator: lab.visible && calib.visible && calScreen.visible, hoses: lab.visible && hoseRef.visible && hoseDrain.visible, facingCam: +facing.toFixed(4) };
    // 5.4
    if (LB) {
      const W = LB.st, ip = insp.group.position, gap = Math.min(...LB.piv.map(p => Math.hypot(ip.x - p.x, ip.z - p.z)));
      const hull = ship.userData.hull, keelY = W.keel, hz = hull ? Math.max(...[-8.5, -5, -1.5].map(x => hull.zs(x, Math.max(keelY + 1.2, 0.3)))) : 10.56;
      let inView = 0;
      if (s) { const cam = s.cam, f = V(...cam.target).sub(V(...cam.pos)).normalize(), r = f.clone().cross(YUP).normalize(), u = r.clone().cross(f), th = Math.tan(cam.fov * Math.PI / 360);
        RAFTS.forEach(p => { const d = ship.localToWorld(p.clone()).sub(V(...cam.pos)), z = d.dot(f); if (z > 0.5 && Math.abs(d.dot(r) / z) < th * 16 / 9 && Math.abs(d.dot(u) / z) < th) inView++; }); }
      out.davit = { inspectorGap: +gap.toFixed(3), hooked: (s ? s.inspect.davit.hooked : 1) === 1, swingDeg: +(W.swing * DAVIT.out * 180 / Math.PI).toFixed(3),
        boatInner: +(LS * W.zc - LB.beam / 2).toFixed(3), hullZ: +hz.toFixed(3), keelY: +keelY.toFixed(3), waterKeelY: DAVIT.waterKeel,
        winchGap: +davitLast.winchGap.toFixed(4), coxswainGap: +davitLast.coxGap.toFixed(4), hookGap: +W.hooks[0].distanceTo(W.blocks[0]).toFixed(4),
        lever: +(0.95 * W.pull).toFixed(4), stowed: W.swing < 0.01 && W.lowered < 0.001 && W.drift < 0.001, raftsInView: inView,
        headWorld: berthWorld(LB.headAt(0, W.swing)) };
    }
    return out;
  };
  const anchors = { '5.1': (s) => (s.t < INSPECT.methods[3].t0 ? SPOTS.ndt : SPOTS.utScreen),   // no UT o rótulo vai para a tela do aparelho
    '5.2': SPOTS.loadTest, '5.3': SPOTS.gauge,
    // 5.4: o rótulo acompanha a baleeira (estivada no turco → arriada → liberada), no topo da capota, sem balanço como os SPOTS
    '5.4': (s) => { const I = s.inspect || stateAt(s.t).inspect, d = I.davit, h = LB.headAt(0, d.swing), k = LB.keelOf(d.swing) - I.lifeboat.lowered * LB.drop;
      return berthWorld(V(LB.x, k + 2.3, h.z + LB.side * 0.3 * d.drift)); } };   // shipToWorld devolve [x, y, z]
  const set = ({ t = rel('s5.2', 1.5) } = {}) => update(stateAt(t));   // model_shot: pose num instante
  return { group, update, set, status, anchors, parts: { yoke, det, probe, tech, bag: hang, lab, gauge, calib, cal, insp, opr, cox, sup } };
}

// sonda dos testes: Parcel (com balanço) + ensaios
export function ndtDemo(tex = {}) {
  const group = new THREE.Group();
  const ship = parcelDosReis(tex); group.add(ship);
  const N = ndt(tex, { ship }); group.add(N.group);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-60, 80, -40); group.add(sun, sun.target);
  group.add(new THREE.HemisphereLight(0xdfeaf2, 0x2b4a52, 0.6));
  const place = (s) => { const sh = s.ship, k = s.bob; ship.position.set(sh.x, k.heave, sh.z); ship.rotation.set(k.roll, sh.ry, k.pitch, 'YXZ'); };
  const update = (s) => { place(s); group.updateMatrixWorld(true); N.update(s); };
  const status = () => N.status();
  const set = ({ t = rel('s5.2', 1.5) } = {}) => update(stateAt(t));
  update(stateAt(rel('s5.2', 1.5)));
  return { group, update, status, set, ndt: N };
}
