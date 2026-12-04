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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './kit.js';
import * as fx from './fx.js';
import { worker } from './people.js';
import { trafficCone } from './handling.js';
import { parcelDosReis } from './vessels.js';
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
  g.fillText('UT  70°  ·  GANHO 48,0 dB', 14, 18);
  g.textAlign = 'right'; g.fillStyle = gate ? '#ff6a1a' : '#5f8f72'; g.fillText(gate ? 'ALARME A' : 'PORTA A', W - 14, 18); g.textAlign = 'left';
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
  g.fillStyle = '#5f8f72'; g.font = '500 16px sans-serif'; g.fillText(gate ? 'S 41,3 mm   P 6,4 mm' : 'S —   P —', 14, H - 20);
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
// mostrador do manômetro: 0–160 bar em 270°
function drawGaugeFace(T) {
  const { c, g } = T, W = c.width, cx = W / 2, cy = W / 2, r = W / 2;
  g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, W, W);
  const ang = (v) => (-135 + 270 * v / 160) * Math.PI / 180, P = (v, rr) => [cx + Math.sin(ang(v)) * rr, cy - Math.cos(ang(v)) * rr];
  g.strokeStyle = '#c4271c'; g.lineWidth = 10; g.beginPath(); g.arc(cx, cy, r * 0.8, ang(140) - Math.PI / 2, ang(160) - Math.PI / 2); g.stroke();
  g.strokeStyle = '#111'; g.lineCap = 'butt';
  for (let v = 0; v <= 160; v += 2) {
    const major = v % 20 === 0, midT = v % 10 === 0, [ax, ay] = P(v, r * 0.86), [bx, by] = P(v, r * (major ? 0.72 : midT ? 0.76 : 0.8));
    g.lineWidth = major ? 6 : midT ? 3.5 : 2; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  }
  g.fillStyle = '#111'; g.font = '700 38px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let v = 0; v <= 160; v += 20) { const [x, y] = P(v, r * 0.58); g.fillText(String(v), x, y); }
  g.font = '600 34px sans-serif'; g.fillText('bar', cx, cy + r * 0.34);
  g.font = '500 22px sans-serif'; g.fillText('CL 1,0', cx, cy + r * 0.52);
  T.tx.needsUpdate = true;
}
// visor do calibrador digital de referência
function drawCalib(T, { bar, ok }) {
  const { c, g } = T, W = c.width, H = c.height;
  g.fillStyle = '#b9d8c0'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, 0, W, 30);
  g.fillStyle = '#16261c'; g.font = '700 22px sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('REF', 12, 16);
  g.textAlign = 'right'; g.font = '700 60px monospace'; g.fillText(bar.toFixed(1), W - 52, H * 0.52);
  g.font = '700 24px sans-serif'; g.fillText('bar', W - 10, H * 0.6);
  if (ok) { g.fillStyle = '#16261c'; g.fillRect(12, H - 40, 92, 32); g.fillStyle = '#b9d8c0'; g.textAlign = 'center'; g.font = '800 24px sans-serif'; g.fillText('OK ✓', 58, H - 24); }
  T.tx.needsUpdate = true;
}
function drawTag(T, ok) {
  const { c, g } = T, W = c.width, H = c.height;
  g.fillStyle = ok ? '#22b866' : '#f2c200'; g.fillRect(0, 0, W, H);
  g.strokeStyle = ok ? '#0d5a31' : '#3a2e00'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
  g.fillStyle = ok ? '#ffffff' : '#1a1500'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 30px sans-serif'; g.fillText('SALVATAGEM', W / 2, H * 0.27);
  g.font = `800 ${ok ? 40 : 52}px sans-serif`; g.fillText(ok ? 'INSPECIONADO ✓' : 'PENDENTE', W / 2, H * 0.62);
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

  // ================================================================ 5.1 partículas magnéticas e ultrassom
  const s51 = new THREE.Group(); s51.name = 'ensaios:5.1'; onShip.add(s51);
  const hull = ship.userData.hull, WX = toShipLocal(BERTH, SPOTS.weld)[0];
  const ZIN = -((hull ? hull.zs(WX, 4.1) : 9.4988) - 0.03), FACE = ZIN + 0.016;   // chapa nova do 1.1: 14 mm, face interna
  const SEAM = DECK + 0.565 + 0.004, TOE = SEAM + 0.012;                            // cordão (raio 12 mm) e sua margem superior
  const CX = A.crack[0];
  // trinca: polilinha recortada na margem superior do cordão
  const CRACK = (() => { const R = K.rng(51), n = 12, out = []; for (let i = 0; i < n; i++) { const u = i / (n - 1), e = i && i < n - 1 ? 1 : 0; out.push(V(CX - 0.07 + 0.14 * u + e * (R() - 0.5) * 0.005, TOE + 0.0004 + e * (R() - 0.5) * 0.0035, FACE + 0.0011)); } return out; })();
  const segLen = CRACK.slice(1).map((p, i) => p.distanceTo(CRACK[i])), crackL = segLen.reduce((a, b) => a + b, 0);
  const crackAt = (u) => { let d = u * crackL; for (let i = 0; i < segLen.length; i++) { if (d <= segLen[i] || i === segLen.length - 1) return CRACK[i].clone().lerp(CRACK[i + 1], Math.min(1, d / segLen[i])); d -= segLen[i]; } return CRACK[0].clone(); };
  const tmpS = new THREE.Line3(), tmpQ = V();
  const distToCrack = (p) => { let best = 1e9; for (let i = 0; i < CRACK.length - 1; i++) { tmpS.set(CRACK[i], CRACK[i + 1]); tmpS.closestPointToPoint(p, true, tmpQ); best = Math.min(best, tmpQ.distanceTo(p)); } return best; };
  const crackC = CRACK.reduce((a, p) => a.add(p), V()).divideScalar(CRACK.length);
  s51.add(mk(new THREE.TubeGeometry(curveOf(CRACK), 48, 0.00035, 4), K.mat(0x050505, { rough: 0.9 }), 'trinca', false));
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
    s51.add(mk(g, K.realize(new THREE.MeshStandardMaterial({ map: BT.tx, bumpMap: BT.tx, bumpScale: 1.2, roughness: 0.6, metalness: 0.35 })), 'cordao-detalhe', false)); }
  let bead11;
  const lineM = glowMat(INK, 2.5, { opacity: 0 }), haloM = glowMat(INK, 1.2, { opacity: 0 });
  const crackGlow = mk(new THREE.TubeGeometry(curveOf(CRACK), 48, 0.0007, 5), lineM, 'indicacao-pm', false); crackGlow.renderOrder = 6;
  const crackHalo = mk(new THREE.TubeGeometry(curveOf(CRACK), 48, 0.0028, 6), haloM, 'indicacao-pm-halo', false); crackHalo.renderOrder = 6;
  s51.add(crackGlow, crackHalo);
  // poça violeta da lanterna UV sobre a chapa
  const poolM = K.realize(new THREE.MeshBasicMaterial({ map: radialTex('rgba(150,110,255,1)', 'rgba(60,20,160,0)'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  const pool = mk(new THREE.PlaneGeometry(0.34, 0.34), poolM, 'luz-uv', false); pool.position.set(CX, TOE + 0.012, FACE + 0.0006); pool.renderOrder = 4; s51.add(pool);
  // partículas: película uniforme na faixa acima da margem → migram para o campo de fuga da trinca
  const NP = 1600, pm = fx.glowPoints(NP, hot(INK, 2.2)); pm.name = 'particulas-pm'; s51.add(pm);
  const pa = pm.geometry.attributes, ppos = pa.position.array, psz = pa.aSize.array, pal = pa.aAlpha.array;
  const P0 = new Float32Array(NP * 3), P1 = new Float32Array(NP * 3), DL = new Float32Array(NP), SZ = new Float32Array(NP), SW = new Float32Array(NP);
  const beadZ = (y) => ZIN + 0.009 + Math.sqrt(Math.max(0, 0.012 ** 2 - (y - SEAM) ** 2)) + 0.0008;
  { const R = K.rng(512);
    for (let i = 0; i < NP; i++) {
      const q = crackAt(R()), ty = q.y + (R() + R() - 1) * 0.0008, tz = q.z + 0.0003 + R() * 0.0011;
      const sx = q.x + (R() - 0.5) * 0.06, sy = TOE - 0.008 + R() * 0.09, sz = sy < TOE ? beadZ(sy) : FACE + 0.0008;
      P0.set([sx, sy, sz], i * 3); P1.set([q.x, ty, tz], i * 3);
      DL[i] = R() * 0.42; SZ[i] = 0.0009 + R() * 0.0008; SW[i] = (R() - 0.5) * 0.02;
    } }
  // yoke de partículas magnéticas: sapatas dos polos acima e abaixo do cordão (campo atravessa a trinca), pernas articuladas
  // inclinadas para +x (a frente fica livre para a câmera), corpo da bobina, alça com gatilho e LED
  const yoke = new THREE.Group(); yoke.name = 'yoke-pm'; s51.add(yoke);
  const LEG = 0.12, pads = [];
  for (const sg of [1, -1]) {
    const pad = mk(new THREE.BoxGeometry(0.032, 0.022, 0.012).translate(0, sg * LEG, 0.006), M.steel(), 'yoke-polo'); yoke.add(pad); pads.push(pad);
    yoke.add(mk(merge([barAt(0.02, 0.016, V(0.004, sg * LEG, 0.012), V(0.128, sg * (LEG - 0.006), 0.1)), new THREE.SphereGeometry(0.013, 10, 8).translate(0.128, sg * (LEG - 0.006), 0.1), cylAt(0.006, V(-0.004, sg * LEG, 0.012), V(0.012, sg * LEG, 0.012))]), M.steel(), 'yoke-perna'));
  }
  yoke.add(mk(rbox(0.06, 0.27, 0.085, 0.012).translate(0.15, 0, 0.125), M.red(), 'yoke-bobina'));
  yoke.add(mk(new THREE.BoxGeometry(0.062, 0.05, 0.05).translate(0.15, 0.07, 0.125), M.dark(), 'yoke-etiqueta'));
  yoke.add(mk(merge([tube([V(0.15, 0.09, 0.166), V(0.165, 0.075, 0.25), V(0.168, 0, 0.272), V(0.165, -0.075, 0.25), V(0.15, -0.09, 0.166)], 0.013, 20, 8), new THREE.BoxGeometry(0.014, 0.034, 0.014).translate(0.158, 0, 0.245)]), M.rubber(), 'yoke-alca'));
  const ledM = glowMat(OKC, 3); yoke.add(mk(new THREE.SphereGeometry(0.005, 8, 6).translate(0.181, 0.11, 0.13), ledM, 'yoke-led', false));
  const YOKE_WORK = { p: V(CX, TOE, FACE), r: new THREE.Euler(0, 0, 0) }, YOKE_REST = { p: V(-40.64, DECK + 0.006, -9.16), r: new THREE.Euler(-Math.PI / 2, 0.55, 0, 'YXZ') };
  const placeYoke = (P) => { yoke.position.copy(P.p); yoke.rotation.copy(P.r); yoke.updateMatrix(); };
  const yokePt = (P, v) => { placeYoke(P); return v.clone().applyMatrix4(yoke.matrix); };
  const handleBottom = V(0.165, -0.075, 0.25), PBOX = V(-39.66, DECK, -9.33);
  const cableM = M.rubber();
  const cableWork = mk(tube([yokePt(YOKE_WORK, handleBottom), V(CX + 0.19, 3.7, -9.17), V(CX + 0.27, DECK + 0.03, -9.22), V(-39.9, DECK + 0.012, -9.32), V(PBOX.x - 0.1, DECK + 0.04, PBOX.z)], 0.006, 40, 6), cableM, 'yoke-cabo');
  const cableRest = mk(tube([yokePt(YOKE_REST, handleBottom), V(-40.5, DECK + 0.02, -9.27), V(-40.1, DECK + 0.012, -9.36), V(PBOX.x - 0.1, DECK + 0.04, PBOX.z)], 0.006, 40, 6), cableM, 'yoke-cabo');
  s51.add(cableWork, cableRest);
  // fonte do yoke, latas de tinta fluorescente e maleta do aparelho de ultrassom
  s51.add(mk(merge([rbox(0.2, 0.13, 0.15, 0.012).translate(PBOX.x, DECK + 0.065, PBOX.z)]), K.mat(0x4b5258, { rough: 0.5, metal: 0.3 }), 'fonte-yoke'));
  [[-39.5, -9.36, 0xe8e8e2], [-39.44, -9.3, 0xd23a26]].forEach(([x, z, c], i) => s51.add(mk(merge([new THREE.CylinderGeometry(0.033, 0.033, 0.19, 14).translate(x, DECK + 0.095, z), new THREE.CylinderGeometry(0.02, 0.026, 0.035, 12).translate(x, DECK + 0.205, z)]), K.mat(c, { rough: 0.35, metal: 0.4 }), 'lata-pm-' + i)));
  const CASE_H = 0.235;
  s51.add(mk(rbox(0.46, CASE_H, 0.34, 0.02).translate(-39.2, DECK + CASE_H / 2, -9.03), M.case(), 'maleta-ut'));
  s51.add(mk(merge([-0.12, 0.12].map(dx => new THREE.BoxGeometry(0.05, 0.04, 0.02).translate(-39.2 + dx, DECK + CASE_H - 0.03, -8.855))), M.dark(), 'maleta-fechos'));
  // aparelho de ultrassom apoiado de costas na maleta, tela virada para a câmera do 5.1 (origem = linha de base da tela)
  const det = new THREE.Group(); det.name = 'aparelho-ut'; s51.add(det);
  { const S = V(...A.screen), n = camLocal(109.9).sub(S).normalize(), X = YUP.clone().cross(n).normalize(), Y = n.clone().cross(X);
    det.position.copy(S); det.quaternion.copy(basisQ(X, Y, n)); }
  det.add(mk(rbox(0.26, 0.18, 0.06, 0.014, 3).translate(0.025, 0.005, -0.031), K.mat(0x2b2f33, { rough: 0.55 }), 'ut-corpo'));
  det.add(mk(merge([[-0.105, -0.085], [0.155, -0.085], [-0.105, 0.095], [0.155, 0.095]].map(([x, y]) => rbox(0.045, 0.045, 0.068, 0.012).translate(x, y, -0.031))), M.yellow(), 'ut-protetores'));
  det.add(mk(merge([0, 1, 2, 3].flatMap(j => [0, 1, 2].map(i => rbox(0.012, 0.009, 0.006, 0.002, 1).translate(0.098 + i * 0.017, 0.035 - j * 0.017, 0.002)))), M.dark(), 'ut-teclas'));
  det.add(mk(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 16).rotateX(Math.PI / 2).translate(0.13, 0.068, 0.004), M.chrome(), 'ut-botao'));
  det.add(mk(barAt(0.18, 0.01, V(0.025, 0.0, -0.062), V(0.025, -0.05, -0.12)), M.dark(), 'ut-apoio'));
  const scanT = canvasTex(512, 340);
  const screenM = K.realize(new THREE.MeshBasicMaterial({ map: scanT.tx, color: hot(0xffffff, 1.25), toneMapped: false }));
  const screen = mk(new THREE.PlaneGeometry(0.15, 0.1), screenM, 'ut-tela', false); screen.position.set(0, 0.03, 0.0012); det.add(screen);
  // sonda angular, acoplante e cabo
  const probe = new THREE.Group(); probe.name = 'sonda-ut'; s51.add(probe);
  probe.add(mk(rbox(0.024, 0.034, 0.02, 0.003).translate(0, 0.004, 0.0115), K.mat(0x3c4d5e, { rough: 0.5, metal: 0.3 }), 'sonda-corpo'));
  probe.add(mk(new THREE.BoxGeometry(0.026, 0.04, 0.0035).translate(0, 0, 0.00175), K.mat(0xc9a24a, { rough: 0.3, opacity: 0.85 }), 'sonda-sapata'));
  probe.add(mk(new THREE.CylinderGeometry(0.005, 0.005, 0.016, 10).translate(0, 0.028, 0.012), M.chrome(), 'sonda-conector'));
  const PROBE_Y = TOE + 0.044, probeX = (u) => K.lerp(-40.16, -40.40, u);
  const coupM = K.realize(new THREE.MeshStandardMaterial({ color: 0xdfe8e3, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  const couplant = mk(new THREE.PlaneGeometry(0.3, 0.034), coupM, 'acoplante', false); couplant.position.set(-40.28, PROBE_Y, FACE + 0.0006); s51.add(couplant);
  const utCable = mk(new THREE.BufferGeometry(), cableM, 'sonda-cabo'); s51.add(utCable);
  det.updateMatrix(); const DET_PLUG = V(-0.11, 0.0, -0.03).applyMatrix4(det.matrix);
  let utCableX = null;
  const setUtCable = (px) => {
    if (utCableX !== null && Math.abs(px - utCableX) < 0.0015) return; utCableX = px;
    utCable.geometry.dispose();
    utCable.geometry = tube([V(px, PROBE_Y + 0.036, FACE + 0.012), V(px + 0.02, PROBE_Y + 0.09, FACE + 0.07), V(px + 0.2, 3.72, -9.24), V(-39.62, DECK + 0.03, -9.14), V(DET_PLUG.x - 0.06, DET_PLUG.y - 0.05, DET_PLUG.z + 0.03), DET_PLUG], 0.0045, 48, 6);
  };
  // lanterna UV (na mão esquerda durante o PM): corpo, cabeça e lente violeta
  const lamp = new THREE.Group(); lamp.name = 'lanterna-uv'; s51.add(lamp);
  const lampHead = V(-40.22, 4.42, -9.18), aim = V(CX, TOE, FACE), lDir = aim.clone().sub(lampHead);
  lamp.position.copy(lampHead); lamp.quaternion.copy(qTo(lDir));
  lamp.add(mk(merge([new THREE.CylinderGeometry(0.017, 0.017, 0.14, 14).translate(0, -0.09, 0), new THREE.CylinderGeometry(0.027, 0.02, 0.035, 16).translate(0, -0.005, 0)]), M.dark(), 'lanterna-corpo'));
  const lensM = glowMat(UVC, 3); lamp.add(mk(new THREE.CircleGeometry(0.023, 20).rotateX(-Math.PI / 2).translate(0, 0.0131, 0), lensM, 'lanterna-lente', false));
  // inspetor de END ajoelhado (mesmo profissional no PM e no ultrassom)
  const tech = worker({ suit: 'navy', helmet: 'white', gear: ['oculos'], name: 'inspetor-end', pelvis: [0, 0.5, -0.06], pitch: 0.5, headPitch: 0.42,
    ankles: { l: [0.16, 0.12, 0.42], r: [-0.12, 0.17, -0.4] }, knees: { l: [0.05, 1, 0.5], r: [0, -0.3, 1] }, foot: { r: { dir: [0, -0.85, -0.5], up: [0, 0, 1] } },
    elbows: { l: [0.7, -0.5, -0.3], r: [-0.8, -0.4, -0.2] } });
  tech.group.position.set(-39.95, DECK, -8.96); tech.group.rotation.y = Math.atan2(-0.32, -0.44); s51.add(tech.group);
  const HANDS_PM = { r: toP(tech, yokePt(YOKE_WORK, V(0.168, 0, 0.29))), l: toP(tech, lampHead.clone().addScaledVector(lDir.clone().normalize(), -0.16)) };
  const handUT = (px) => ({ l: toP(tech, V(px + 0.012, PROBE_Y + 0.03, FACE + 0.062)), r: toP(tech, V(-39.82, DECK + 0.52, -9.12)) });

  // ================================================================ 5.2 teste de carga
  const s52 = new THREE.Group(); s52.name = 'ensaios:5.2'; onShip.add(s52);
  const HK = V(...(ship.userData.crane?.hook || [-15.7723, 6.1698, 4.6299]));
  const hang = new THREE.Group(); hang.name = 'carga-de-prova'; hang.position.copy(HK); s52.add(hang);
  const shackleGeo = () => merge([new THREE.TorusGeometry(0.034, 0.01, 8, 18, Math.PI), cylAt(0.01, V(0.034, 0, 0), V(0.034, -0.075, 0)), cylAt(0.01, V(-0.034, 0, 0), V(-0.034, -0.075, 0)),
    cylAt(0.012, V(-0.052, -0.075, 0), V(0.052, -0.075, 0)), new THREE.CylinderGeometry(0.016, 0.016, 0.012, 6).rotateZ(Math.PI / 2).translate(0.056, -0.075, 0)]).translate(0, -0.024, 0);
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
  bagGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NALL + 1) * NSEG * 3), 3));
  { const idx = []; for (let j = 0; j < NALL; j++) for (let i = 0; i < NSEG; i++) { const a = j * NSEG + i, b = j * NSEG + (i + 1) % NSEG, c = a + NSEG, d = b + NSEG; idx.push(a, b, c, b, d, c); } bagGeo.setIndex(idx); }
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
  s52.add(mk(tube([PUMP_IN, V(-13.78, DECK + 0.05, 7.5), V(-13.65, DECK + 0.08, 8.6), V(-13.52, 4.62, 9.25), V(-13.46, 4.98, 9.5), V(-13.43, 4.7, 9.86), V(-13.4, 3.0, 10.06), V(-13.38, 0.6, 10.15)], 0.035, 64, 8), M.rubber(), 'mangote-succao'));
  const fillHose = mk(new THREE.BufferGeometry(), K.mat(0x2a5d9f, { rough: 0.7 }), 'mangote-enchimento'); s52.add(fillHose);
  const shipLocalFromHang = (v) => { hang.updateMatrix(); return v.clone().applyMatrix4(hang.matrix); };
  const valveLocal = () => shipLocalFromHang(V(-0.06, valve.position.y - 0.01, 0));
  const setFillHose = () => {
    const vl = valveLocal(); fillHose.geometry.dispose();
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
  { const cam = camLocal(112.8), fwd = cellL.clone().sub(cam).normalize(), right = fwd.clone().cross(YUP).normalize();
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
    tb.add(mk(new THREE.PlaneGeometry(0.235, 0.155).translate(0, 0, 0.0065), glowMat(0x7fd8ff, 0.9), 'tablet-tela', false));
    W.setHands({ l: V(0.12, 1.09, 0.31), r: V(-0.12, 1.09, 0.31) });
  };
  tablet(sup);

  // ================================================================ 5.3 calibração na bancada
  const s53 = new THREE.Group(); s53.name = 'ensaios:5.3'; onShip.add(s53);
  const bench = new THREE.Group(); bench.name = 'bancada-calibracao'; s53.add(bench);
  { const g = V(...A.gauge), cam = camLocal(115.6); bench.position.set(g.x, DECK, g.z); bench.rotation.y = Math.atan2(cam.x - g.x, cam.z - g.z); }
  const GH = A.gauge[1] - DECK;   // altura do centro do mostrador acima do convés
  bench.add(mk(new THREE.BoxGeometry(0.8, 0.03, 0.5).translate(0.02, 0.865, -0.12), M.table(), 'mesa-tampo'));
  bench.add(mk(merge([[-0.35, -0.34], [0.39, -0.34], [-0.35, 0.1], [0.39, 0.1]].map(([x, z]) => cylAt(0.014, V(x, 0, z), V(x, 0.85, z)))
    .concat([cylAt(0.01, V(-0.35, 0.2, -0.34), V(-0.35, 0.2, 0.1)), cylAt(0.01, V(0.39, 0.2, -0.34), V(0.39, 0.2, 0.1))])), M.galv(), 'mesa-pernas'));
  bench.add(mk(merge([new THREE.BoxGeometry(0.32, 0.1, 0.24).translate(-0.2, 0.93, -0.2), new THREE.BoxGeometry(0.32, 0.24, 0.02).translate(-0.2, 1.06, -0.33)]), K.mat(0x1f2327, { rough: 0.6 }), 'maleta-calibracao'));
  bench.add(mk(new THREE.BoxGeometry(0.29, 0.02, 0.21).translate(-0.2, 0.975, -0.2), K.mat(0x3a3f45, { rough: 0.95 }), 'maleta-espuma'));
  // bomba comparadora: bloco, prensa de rosca com volante, reservatório, duas colunas (manômetro em teste e referência)
  const pumpM = K.mat(0x1f3a5a, { rough: 0.35, metal: 0.55 });
  bench.add(mk(merge([new THREE.BoxGeometry(0.34, 0.06, 0.16).translate(0.07, 0.91, -0.06), cylAt(0.026, V(0.2, 0.92, -0.06), V(0.2, 0.92, 0.12)), new THREE.TorusGeometry(0.04, 0.006, 6, 20).translate(0.2, 0.92, 0.13)]), pumpM, 'bomba-comparadora'));
  bench.add(mk(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 16).translate(-0.04, 0.985, -0.1), K.mat(0xd9e4ea, { rough: 0.08, opacity: 0.55 }), 'reservatorio'));
  bench.add(mk(merge([cylAt(0.008, V(0, 0.94, 0), V(0, GH - 0.065, 0)), new THREE.CylinderGeometry(0.014, 0.014, 0.025, 6).translate(0, GH - 0.075, 0), cylAt(0.008, V(0.15, 0.94, 0.01), V(0.15, GH - 0.13, 0.01)), new THREE.CylinderGeometry(0.014, 0.014, 0.025, 6).translate(0.15, GH - 0.14, 0.01)]), M.chrome(), 'colunas'));
  const lever = new THREE.Group(); lever.position.set(0.18, 0.95, -0.12); bench.add(lever);
  lever.add(mk(merge([cylAt(0.009, V(0, 0, 0), V(0, 0, -0.26)), new THREE.CylinderGeometry(0.014, 0.014, 0.03, 10).rotateZ(Math.PI / 2)]), M.chrome(), 'alavanca'));
  lever.add(mk(cylAt(0.016, V(0, 0, -0.2), V(0, 0, -0.27)), M.red(), 'alavanca-punho'));
  // manômetro em teste (inclinado para a câmera): caixa, aro, mostrador, ponteiro e vidro
  const gauge = new THREE.Group(); gauge.name = 'manometro'; gauge.position.set(0, GH, 0); gauge.rotation.x = -0.44; bench.add(gauge);
  gauge.add(mk(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 36).rotateX(Math.PI / 2).translate(0, 0, -0.0175), K.mat(0x15171a, { rough: 0.4, metal: 0.3 }), 'manometro-caixa'));
  gauge.add(mk(new THREE.TorusGeometry(0.05, 0.004, 8, 48).translate(0, 0, 0.002), M.chrome(), 'manometro-aro'));
  const faceT = canvasTex(512, 512); drawGaugeFace(faceT);
  const faceM = K.realize(new THREE.MeshStandardMaterial({ map: faceT.tx, emissive: 0xffffff, emissiveMap: faceT.tx, emissiveIntensity: 0.18, roughness: 0.6 }));
  const face = mk(new THREE.CircleGeometry(0.047, 48).translate(0, 0, 0.001), faceM, 'manometro-mostrador', false); gauge.add(face);
  const needle = new THREE.Group(); needle.position.z = 0.004; gauge.add(needle);
  { const sh = new THREE.Shape([new THREE.Vector2(-0.0025, -0.011), new THREE.Vector2(0.0025, -0.011), new THREE.Vector2(0.0007, 0.041), new THREE.Vector2(-0.0007, 0.041)]);
    needle.add(mk(new THREE.ShapeGeometry(sh), K.mat(0x0d0d0d, { rough: 0.5 }), 'ponteiro', false));
    needle.add(mk(new THREE.CylinderGeometry(0.004, 0.004, 0.004, 12).rotateX(Math.PI / 2).translate(0, 0, 0.001), M.chrome(), 'ponteiro-eixo', false)); }
  gauge.add(mk(new THREE.CircleGeometry(0.049, 40).translate(0, 0, 0.007), M.glass(), 'manometro-vidro', false));
  // calibrador digital de referência à direita do manômetro
  const calib = new THREE.Group(); calib.name = 'calibrador'; calib.position.set(0.15, GH - 0.06, 0.012); calib.rotation.set(-0.44, -0.12, 0, 'YXZ'); bench.add(calib);
  calib.add(mk(rbox(0.085, 0.14, 0.034, 0.01), K.mat(0x30353a, { rough: 0.55 }), 'calibrador-corpo'));
  calib.add(mk(merge([rbox(0.095, 0.03, 0.04, 0.008).translate(0, 0.062, 0), rbox(0.095, 0.03, 0.04, 0.008).translate(0, -0.062, 0)]), K.mat(0xe0742c, { rough: 0.6 }), 'calibrador-protetor'));
  calib.add(mk(merge([-0.022, 0, 0.022].map(x => new THREE.CylinderGeometry(0.007, 0.007, 0.006, 12).rotateX(Math.PI / 2).translate(x, -0.03, 0.018))), M.dark(), 'calibrador-teclas'));
  const calT = canvasTex(256, 176);
  const calM = K.realize(new THREE.MeshBasicMaterial({ map: calT.tx, color: hot(0xffffff, 1.05), toneMapped: false }));
  const calScreen = mk(new THREE.PlaneGeometry(0.066, 0.045).translate(0, 0.02, 0.0175), calM, 'calibrador-visor', false); calib.add(calScreen);
  // técnico atrás da bancada acionando a alavanca
  const cal = worker({ suit: 'navy', helmet: 'white', gear: ['oculos'], name: 'tecnico-calibracao', headPitch: 0.45, pitch: 0.12, elbows: { l: [0.7, -0.4, -0.5], r: [-0.7, -0.4, -0.5] } });
  cal.group.position.set(0.05, 0, -0.64); bench.add(cal.group);
  const calHands = (a) => ({ l: lever.position.clone().add(V(0, Math.sin(a) * 0.235, -Math.cos(a) * 0.235)).sub(cal.group.position), r: V(-0.12, 0.95, -0.36).sub(cal.group.position) });

  // ================================================================ 5.4 salvatagem: turco de ré da baleeira de bombordo
  // geometria do turco = vessels.js lifeboat(-5.0, 9.05, -7.0, side −1): coluna pivotada no convés, braço e tirador
  const s54 = new THREE.Group(); s54.name = 'ensaios:5.4'; onShip.add(s54);
  const DV = [V(-7.9, 8.65, -4.9), V(-7.9, 12.75, -4.6), V(-7.9, 13.05, -7.0), V(-7.61, 12.15, -7.0)], DR = [0.3, 0.26, 0.065];
  const dLen = DV.slice(1).map((p, i) => p.distanceTo(DV[i])), dTot = dLen.reduce((a, b) => a + b, 0);
  const davitAt = (u) => { let d = u * dTot; for (let i = 0; i < 3; i++) { if (d <= dLen[i] || i === 2) { const k = Math.min(1, d / dLen[i]); return { p: DV[i].clone().lerp(DV[i + 1], k), seg: i, dir: DV[i + 1].clone().sub(DV[i]).normalize() }; } d -= dLen[i]; } };
  const ringM = glowMat(NEON, 3.2), ring = mk(new THREE.TorusGeometry(1, 0.03, 6, 48), ringM, 'anel-varredura', false); ring.renderOrder = 6; ring.userData.fx = true; s54.add(ring);
  const ringHalo = mk(new THREE.TorusGeometry(1, 0.1, 6, 48), glowMat(NEON, 0.8, { opacity: 0.35 }), 'anel-varredura-halo', false); ring.add(ringHalo);
  const OFF = [V(-0.215, 0, 0), V(-0.215, 0, 0), V(-0.14, 0, 0), V(-0.04, 0, 0)];   // trilha na face de ré (lado da câmera)
  const trailPts = [DV[0].clone().add(OFF[0]), DV[0].clone().lerp(DV[1], 0.5).add(OFF[0]), DV[1].clone().add(OFF[1]), DV[1].clone().lerp(DV[2], 0.5).add(OFF[2]), DV[2].clone().add(OFF[2]), DV[3].clone().add(OFF[3])].map(v => v.toArray());
  const trailScan = fx.flowLine(trailPts, NEON, { width: 0.022, glow: 3, pulses: 3 }), trailOk = fx.flowLine(trailPts, OKC, { width: 0.026, glow: 3.2, pulses: 2 });
  s54.add(trailScan.group, trailOk.group);
  const CHK = [0.0, 0.27, 0.55, 0.72, 0.86, 1.0].map(u => { const q = davitAt(u), sp = fx.glowSprite(NEON, 0.42); sp.group.position.copy(q.p).add(OFF[[0, 2, 3][q.seg]]).add(V(-0.02, 0, 0)); s54.add(sp.group); const spOk = fx.glowSprite(OKC, 0.46); spOk.group.position.copy(sp.group.position); s54.add(spOk.group); return { u, sp, spOk }; });
  const tagT = { pend: canvasTex(320, 200), ok: canvasTex(320, 200) }; drawTag(tagT.pend, false); drawTag(tagT.ok, true);
  const tagM = K.realize(new THREE.MeshStandardMaterial({ map: tagT.pend.tx, emissive: 0xffffff, emissiveMap: tagT.pend.tx, emissiveIntensity: 0.25, roughness: 0.6, side: THREE.DoubleSide }));
  const tag = new THREE.Group(); tag.name = 'etiqueta-turco'; tag.position.set(-8.3, 10.2, -4.75); s54.add(tag);
  { const c = camLocal(117.9); tag.rotation.y = Math.atan2(c.x - tag.position.x, c.z - tag.position.z); }
  tag.add(mk(new THREE.PlaneGeometry(0.42, 0.26), tagM, 'etiqueta', false));
  s54.add(mk(cylAt(0.004, V(-8.1, 10.48, -4.75), tag.position.clone().add(V(0, 0.13, 0))), M.dark(), 'etiqueta-arame', false));
  const insp = worker({ suit: 'navy', vest: 0xd4f020, helmet: 'white', name: 'inspetor-salvatagem', headPitch: -0.38 });
  insp.group.position.set(-8.9, BOAT, -4.3); insp.group.rotation.y = Math.atan2(DV[0].x + 8.9, DV[0].z + 4.3); s54.add(insp.group);
  tablet(insp);

  // ================================================================ atualização
  let last = { t: 0, s: null, glow: 0, reading: 0, ut: false, px: probeX(0), echo: 0, needleDeg: -135 };
  let scanKey = '', dialKey = '', calKey = '', tagOk = null;
  function update(s) {
    const t = s.t, I = s.inspect, S = INSPECT.show, vis = t >= S[0] && t <= S[1];
    group.visible = vis; onShip.visible = vis;
    if (bead11 === undefined) bead11 = ship.getObjectByName('cordao') || null;
    if (bead11) bead11.visible = !vis;
    last.t = t; last.s = s;
    if (!vis) return;
    // ---- 5.1
    const ut = t >= INSPECT.ut.cut, uv = K.smooth(K.range(t, rel('tide', 0.5), rel('tide', 0.82))) * (1 - K.smooth(K.range(t, INSPECT.ut.cut + 0.02, INSPECT.ut.cut + 0.3)));
    const conv = I.pm.conv, glow = uv * (0.12 + 0.88 * conv), live = (s.svc?.['5.1'] ?? 0) > 0.001;
    pm.visible = live || (t > rel('tide', 0.46) && t < rel('s5.2', 0.2));
    for (let i = 0; i < NP; i++) {
      const p = K.smooth(K.range(conv, DL[i], DL[i] + 0.56)), w = Math.sin(p * Math.PI), j = i * 3;
      ppos[j] = P0[j] + (P1[j] - P0[j]) * p + SW[i] * w * 0.25; ppos[j + 1] = P0[j + 1] + (P1[j + 1] - P0[j + 1]) * p; ppos[j + 2] = P0[j + 2] + (P1[j + 2] - P0[j + 2]) * p + 0.0015 * w;
      pal[i] = Math.max(0.06, uv) * (0.16 + 0.84 * p * p); psz[i] = SZ[i] * (0.75 + 0.5 * p);
    }
    pa.position.needsUpdate = true; pa.aAlpha.needsUpdate = true; pa.aSize.needsUpdate = true;
    lineM.opacity = glow * 0.62; haloM.opacity = glow * 0.1; crackGlow.visible = crackHalo.visible = glow > 0.002;
    poolM.opacity = 0.55 * uv; lensM.opacity = 0.25 + 0.75 * uv;
    lamp.visible = !ut; placeYoke(ut ? YOKE_REST : YOKE_WORK); cableWork.visible = !ut; cableRest.visible = ut;
    ledM.opacity = ut ? 0.15 : 1;
    const px = probeX(I.ut.probe);
    probe.visible = couplant.visible = utCable.visible = ut;
    probe.position.set(px, PROBE_Y, FACE);
    if (ut) setUtCable(px);
    tech.setHands(ut ? handUT(px) : HANDS_PM);
    const gateHit = 0.84 * I.ut.echo > 0.45, animate = t > rel('s5.1', 2.09) && t < rel('s5.2'), key = `${I.ut.echo.toFixed(3)}|${I.ut.probe.toFixed(3)}|${animate ? Math.floor(t * 30) : 0}`;
    if (key !== scanKey) { scanKey = key; drawAscan(scanT, { echo: I.ut.echo, probe: I.ut.probe, t: animate ? t : 0, gate: gateHit }); }
    last.glow = glow; last.ut = ut; last.px = px; last.echo = I.ut.echo;
    // ---- 5.2
    const f = I.load.fill, hold = I.load.hold;
    hang.rotation.set(0.01 * Math.sin(1.25 * t), 0, 0.007 * Math.sin(0.95 * t + 1.3));
    setBag(f); setFillHose();
    const safe = s.safety?.['5.2'] ?? 0;
    zone.update(safe, t); cones.forEach(c => { c.visible = safe > 0.02; });
    const show52 = fade(t, 111.2, 111.7, 114.0, 114.5);
    dialM.opacity = show52; dial.visible = show52 > 0.002; leader.update(show52, t);
    const dk = `${f.toFixed(3)}|${hold > 0.5}`;
    if (dk !== dialKey) { dialKey = dk; drawLoadDial(dialT, { reading: f, hold }); }
    cellLedM.color.copy(hot(hold > 0.5 ? OKC : NEON, 3));
    last.reading = f;
    // ---- 5.3
    const G = I.gauge, deg = -135 + 270 * G.needle;
    needle.rotation.z = -deg * Math.PI / 180; last.needleDeg = deg;
    const st = G.stroke, a = 0.9 - (st > 0 && st < 1 ? 0.55 * (0.5 - 0.5 * Math.cos(2 * Math.PI * 3 * st)) : 0);   // 3 bombadas na janela da bomba
    lever.rotation.x = a; cal.setHands(calHands(a));
    const ck = `${(G.ref * 160).toFixed(1)}|${G.ok > 0.5}`;
    if (ck !== calKey) { calKey = ck; drawCalib(calT, { bar: G.ref * 160, ok: G.ok > 0.5 }); }
    // ---- 5.4
    const D = I.davit, scanOn = fade(t, INSPECT.davit.scan[0] - 0.25, INSPECT.davit.scan[0], INSPECT.davit.ok[1] + 0.4, INSPECT.davit.ok[1] + 0.9);
    const q = davitAt(D.scan), r = DR[q.seg];
    ring.position.copy(q.p); ring.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), q.dir)); ring.scale.setScalar(r);
    ring.visible = scanOn > 0.002 && D.ok < 0.5; ringM.opacity = scanOn;
    trailScan.update(D.scan * (1 - D.ok), t); trailOk.update(D.ok, t);
    CHK.forEach(c => { const on = K.smooth(K.range(D.scan, c.u - 0.02, c.u + 0.04)); c.sp.update(on * (1 - D.ok) * 0.9); c.spOk.update(D.ok * 0.95); });
    const okNow = D.ok >= 0.5;
    if (okNow !== tagOk) { tagOk = okNow; const T = okNow ? tagT.ok : tagT.pend; tagM.map = T.tx; tagM.emissiveMap = T.tx; tagM.needsUpdate = true; }
  }
  update(stateAt(rel('s5.1', 3.18)));

  // ================================================================ status (testes) e âncoras do HUD
  const status = () => {
    const s = last.s, t = last.t;
    const out = { t, visible: onShip.visible && group.visible, onShip: onShip.parent === ship };
    // 5.1: partículas × trinca, yoke e sonda medidos nas peças, em coordenadas do navio
    let md = 0; const p = V(); for (let i = 0; i < NP; i++) { p.fromArray(ppos, i * 3); md += distToCrack(p); }
    const padTip = pads.map((o, i) => shipLocalOf(yoke, V(0, (i ? -1 : 1) * LEG, 0)));
    const crackLoc = shipLocalOf(s51, crackC);
    out.pm = {
      count: NP, meanDist: +(md / NP).toFixed(5), glow: +last.glow.toFixed(4),
      yokeOnWeld: !last.ut && padTip.every(q => Math.abs(q.z - FACE) < 0.012 && Math.abs(q.x - crackLoc.x) < 0.05) && padTip.some(q => q.y > TOE) && padTip.some(q => q.y < SEAM),
      crackOnToe: Math.abs(crackLoc.y - TOE) < 0.004 && Math.abs(crackLoc.z - FACE) < 0.004 && crackLoc.y > SEAM,
      crackWorld: berthWorld(crackLoc),
    };
    const contact = shipLocalOf(probe, V(0, 0, 0));
    out.ut = { echo: last.echo, probeX: +contact.x.toFixed(4), screen: screen.visible && det.visible,
      probeOnPlate: probe.visible && Math.abs(contact.x - WX) <= 0.475 && contact.y > SEAM && contact.y < SEAM + 0.55 && Math.abs(contact.z - FACE) < 0.004 };
    // 5.2
    const top = shipLocalOf(topShackle, V(0, 0, 0)), bottomY = shipLocalOf(hang, V(0, bagTopY(bagF) - bagH(bagF), 0)).y, cw = shipLocalOf(cell, V(0, 0, 0));
    out.load = { hookGap: +top.distanceTo(HK).toFixed(4), clearance: +(bottomY - DECK).toFixed(4), cell: cell.visible, volume: +volumeOf(bagF).toFixed(4),
      fill: s ? s.inspect.load.fill : 0, reading: last.reading, digits: false, zone: zone.group.visible, cellWorld: berthWorld(cw) };
    // 5.3
    const dc = shipLocalOf(face, V(0, 0, 0)), dw = face.localToWorld(V(0, 0, 0)), nw = face.localToWorld(V(0, 0, 1)).sub(dw).normalize();
    const facing = s ? nw.dot(V(...s.cam.pos).sub(dw).normalize()) : 0;
    out.gauge = { needleDeg: +last.needleDeg.toFixed(3), targetDeg: -135 + 270 * INSPECT.gauge.target, dialWorld: berthWorld(dc), calibrator: calib.visible && calScreen.visible, facingCam: +facing.toFixed(4) };
    // 5.4
    const ip = insp.group.position, post = shipLocalOf(s54, DV[0].clone().lerp(DV[1], (11.0 - DV[0].y) / (DV[1].y - DV[0].y)));
    out.davit = { tag: tagOk ? 'ok' : 'pendente', inspectorGap: +Math.hypot(ip.x - DV[0].x, ip.z - DV[0].z).toFixed(3), postWorld: berthWorld(post) };
    return out;
  };
  const anchors = { '5.1': (s) => (s.t < INSPECT.ut.cut ? SPOTS.ndt : SPOTS.utScreen),   // troca no corte por forma
    '5.2': SPOTS.loadTest, '5.3': SPOTS.gauge, '5.4': SPOTS.davit };
  const set = ({ t = rel('s5.2', 1.5) } = {}) => update(stateAt(t));   // model_shot: pose num instante
  return { group, update, set, status, anchors, parts: { yoke, det, probe, tech, bag: hang, bench, gauge, calib, ring, tag, insp, sup } };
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
