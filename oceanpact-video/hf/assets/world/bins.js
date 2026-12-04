// bins.js — estação de coleta seletiva com as 10 lixeiras da CONAMA 275 (spec v2 §9.3, Task 8).
//   WASTE                 10 entradas { id, label, color } na ordem da resolução (papel … não reciclável)
//   wheelieBin(w, tex)    contentor de 240 L em PEAD, duas rodas: corpo em loft fechado com borda e boca rebaixada, tampa com
//                         dobradiça (setLid(u), u ∈ [0, 1]), alça, eixo e rodas, pés; decalque da frente com pictograma e rótulo
//   wasteBins(tex)        base de concreto, faixa pintada, placa "Coleta seletiva", 10 contentores em fila (frentes em +z local)
//                         com pedal: no 3.3 a coleta (crew.js) pisa o pedal do PLÁSTICO e a tampa abre e fecha com ele
//                         (choreo.pedalAt); o saco é desenhado por crew.js.
//                         { group, update(s), status(), anchors }; status().bins[i] = { id, label, x, w, lid, ink, color }
import * as THREE from 'three';
import * as K from './kit.js';
import { lib } from './materials.js';
import { roundedBox } from './parts.js';
import { stateAt } from './director.js';
import { rel } from './timeline.js';
import { DEPOSIT, pedalAt } from './choreo.js';

export const WASTE = Object.freeze([
  { id: 'papel', label: 'PAPEL', color: 0x1f5aa6 },
  { id: 'plastico', label: 'PLÁSTICO', color: 0xc0262d },
  { id: 'vidro', label: 'VIDRO', color: 0x2e8b3e },
  { id: 'metal', label: 'METAL', color: 0xf2c418 },
  { id: 'madeira', label: 'MADEIRA', color: 0x1d1e20 },
  { id: 'perigoso', label: 'PERIGOSO', color: 0xe8701e },
  { id: 'saude', label: 'SAÚDE', color: 0xeef0ee },
  { id: 'radioativo', label: 'RADIOATIVO', color: 0x6b3fa0 },
  { id: 'organico', label: 'ORGÂNICO', color: 0x6b4423 },
  { id: 'naoreciclavel', label: 'NÃO RECICLÁVEL', color: 0x8a8e91 },
].map(Object.freeze));

// medidas do contentor (m): corpo afunilado 0,50 × 0,58 no pé → 0,58 × 0,70 na boca; borda a 1,03 m
export const BIN = { w0: 0.50, d0: 0.58, w1: 0.578, d1: 0.698, yBase: 0.06, yTop: 0.96, rim: 1.03, width: 0.68, pitch: 0.92 };
const shade = (m) => { m.castShadow = true; m.receiveShadow = true; m.userData.solid = true; return m; };
const named = (m, n) => { m.name = n; return m; };
const put = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const cylX = (r, len, mat, seg = 20) => shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), mat));

// ---------- corpo: loft de retângulos arredondados ao longo de y, fechado (pé e fundo da boca) ----------
function rrect(w, d, r, n = 4) {
  const out = [], cs = [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, Math.PI * 1.5]];
  for (const [sx, sz, a0] of cs) for (let k = 0; k < n; k++) { const a = a0 + (k / (n - 1)) * Math.PI / 2; out.push([sx * (w / 2 - r) + Math.cos(a) * r, sz * (d / 2 - r) + Math.sin(a) * r]); }
  return out;
}
// secs: [{ w, d, r, y, inner? }]; faces das seções marcadas inner (e a tampa de cima) vão para o grupo 1 (interior escuro)
function binBody(secs) {
  const ring = secs.map(s => rrect(s.w, s.d, s.r)), R = ring[0].length, pos = [], A = [], Bi = [];
  secs.forEach((s, i) => ring[i].forEach(([x, z]) => pos.push(x, s.y, z)));
  for (let i = 0; i + 1 < secs.length; i++) for (let k = 0; k < R; k++) {
    const a = i * R + k, b = i * R + (k + 1) % R, c = (i + 1) * R + k, d = (i + 1) * R + (k + 1) % R;
    (secs[i + 1].inner ? Bi : A).push(a, b, c, b, d, c);
  }
  [0, secs.length - 1].forEach((i, e) => {
    const c = pos.length / 3; pos.push(0, secs[i].y, 0);
    for (let k = 0; k < R; k++) { const a = i * R + k, b = i * R + (k + 1) % R; (e ? Bi : A).push(...(e ? [c, a, b] : [c, b, a])); }
  });
  const all = [...A, ...Bi]; let vol = 0;
  const P = (j) => new THREE.Vector3(pos[all[j] * 3], pos[all[j] * 3 + 1], pos[all[j] * 3 + 2]);
  for (let i = 0; i < all.length; i += 3) vol += P(i).dot(P(i + 1).cross(P(i + 2)));
  const fl = (l) => { if (vol >= 0) return l; const o = []; for (let i = 0; i < l.length; i += 3) o.push(l[i], l[i + 2], l[i + 1]); return o; };
  const a = fl(A), b = fl(Bi), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex([...a, ...b]);
  g.addGroup(0, a.length, 0); g.addGroup(a.length, b.length, 1); g.computeVertexNormals();
  return g;
}

// ---------- pictogramas próprios (brancos; escuros na lixeira branca) ----------
const ICONS = {
  papel(x, s) { x.lineWidth = s * 0.06; x.strokeRect(-0.22 * s, -0.36 * s, 0.5 * s, 0.66 * s); x.beginPath(); x.moveTo(-0.32 * s, -0.28 * s); x.lineTo(0.06 * s, -0.28 * s); x.lineTo(0.2 * s, -0.14 * s); x.lineTo(0.2 * s, 0.4 * s); x.lineTo(-0.32 * s, 0.4 * s); x.closePath(); x.fill();
    x.save(); x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 4; i++) x.fillRect(-0.24 * s, (-0.1 + i * 0.12) * s, 0.36 * s, 0.035 * s); x.restore(); },
  plastico(x, s) { x.beginPath(); x.moveTo(-0.07 * s, -0.42 * s); x.lineTo(0.07 * s, -0.42 * s); x.lineTo(0.07 * s, -0.3 * s); x.quadraticCurveTo(0.2 * s, -0.22 * s, 0.2 * s, -0.08 * s); x.lineTo(0.2 * s, 0.36 * s); x.quadraticCurveTo(0.2 * s, 0.42 * s, 0.14 * s, 0.42 * s);
    x.lineTo(-0.14 * s, 0.42 * s); x.quadraticCurveTo(-0.2 * s, 0.42 * s, -0.2 * s, 0.36 * s); x.lineTo(-0.2 * s, -0.08 * s); x.quadraticCurveTo(-0.2 * s, -0.22 * s, -0.07 * s, -0.3 * s); x.closePath(); x.fill();
    x.save(); x.globalCompositeOperation = 'destination-out'; x.fillRect(-0.2 * s, 0.02 * s, 0.4 * s, 0.05 * s); x.fillRect(-0.2 * s, 0.14 * s, 0.4 * s, 0.05 * s); x.restore(); },
  vidro(x, s) { x.beginPath(); x.moveTo(-0.22 * s, -0.4 * s); x.lineTo(0.22 * s, -0.4 * s); x.quadraticCurveTo(0.24 * s, 0.02 * s, 0.03 * s, 0.06 * s); x.lineTo(0.03 * s, 0.32 * s); x.lineTo(0.17 * s, 0.4 * s); x.lineTo(-0.17 * s, 0.4 * s); x.lineTo(-0.03 * s, 0.32 * s); x.lineTo(-0.03 * s, 0.06 * s); x.quadraticCurveTo(-0.24 * s, 0.02 * s, -0.22 * s, -0.4 * s); x.closePath(); x.fill(); },
  metal(x, s) { x.beginPath(); x.ellipse(0, -0.3 * s, 0.22 * s, 0.07 * s, 0, Math.PI, 0); x.lineTo(0.22 * s, 0.32 * s); x.ellipse(0, 0.32 * s, 0.22 * s, 0.07 * s, 0, 0, Math.PI); x.closePath(); x.fill();
    x.save(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = s * 0.03; x.beginPath(); x.ellipse(0, -0.3 * s, 0.17 * s, 0.045 * s, 0, 0, Math.PI * 2); x.stroke(); x.fillRect(-0.22 * s, -0.06 * s, 0.44 * s, 0.04 * s); x.fillRect(-0.22 * s, 0.1 * s, 0.44 * s, 0.04 * s); x.restore(); },
  madeira(x, s) { x.beginPath(); x.moveTo(0, -0.44 * s); x.lineTo(0.2 * s, -0.16 * s); x.lineTo(0.1 * s, -0.16 * s); x.lineTo(0.27 * s, 0.1 * s); x.lineTo(-0.27 * s, 0.1 * s); x.lineTo(-0.1 * s, -0.16 * s); x.lineTo(-0.2 * s, -0.16 * s); x.closePath(); x.fill();
    x.fillRect(-0.05 * s, 0.1 * s, 0.1 * s, 0.18 * s); x.beginPath(); x.ellipse(0, 0.36 * s, 0.3 * s, 0.07 * s, 0, 0, Math.PI * 2); x.fill(); },
  perigoso(x, s) { x.beginPath(); x.moveTo(0, -0.42 * s); x.lineTo(0.42 * s, 0.34 * s); x.lineTo(-0.42 * s, 0.34 * s); x.closePath(); x.fill();
    x.save(); x.globalCompositeOperation = 'destination-out'; x.fillRect(-0.035 * s, -0.16 * s, 0.07 * s, 0.3 * s); x.beginPath(); x.arc(0, 0.23 * s, 0.045 * s, 0, Math.PI * 2); x.fill(); x.restore(); },
  saude(x, s) { x.lineWidth = s * 0.06; x.beginPath(); x.arc(0, 0, 0.4 * s, 0, Math.PI * 2); x.stroke(); x.fillRect(-0.08 * s, -0.27 * s, 0.16 * s, 0.54 * s); x.fillRect(-0.27 * s, -0.08 * s, 0.54 * s, 0.16 * s); },
  radioativo(x, s) { x.beginPath(); x.arc(0, 0, 0.07 * s, 0, Math.PI * 2); x.fill();
    for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 3 - Math.PI / 6; x.beginPath(); x.arc(0, 0, 0.42 * s, a, a + Math.PI / 3); x.arc(0, 0, 0.13 * s, a + Math.PI / 3, a, true); x.closePath(); x.fill(); } },
  organico(x, s) { x.beginPath(); x.moveTo(-0.3 * s, 0.34 * s); x.bezierCurveTo(-0.36 * s, -0.1 * s, -0.05 * s, -0.42 * s, 0.34 * s, -0.4 * s); x.bezierCurveTo(0.36 * s, 0.02 * s, 0.08 * s, 0.36 * s, -0.3 * s, 0.34 * s); x.fill();
    x.save(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = s * 0.035; x.beginPath(); x.moveTo(-0.24 * s, 0.28 * s); x.quadraticCurveTo(0.02 * s, 0.0, 0.26 * s, -0.32 * s); x.stroke(); x.restore();
    x.lineWidth = s * 0.05; x.beginPath(); x.moveTo(-0.3 * s, 0.34 * s); x.lineTo(-0.4 * s, 0.44 * s); x.stroke(); },
  kit(x, s) {   // kit de emergência: gota de óleo com a cruz de resposta
    x.beginPath(); x.moveTo(0, -0.42 * s); x.bezierCurveTo(0.2 * s, -0.16 * s, 0.32 * s, 0.02 * s, 0.32 * s, 0.14 * s); x.arc(0, 0.14 * s, 0.32 * s, 0, Math.PI); x.bezierCurveTo(-0.32 * s, 0.02 * s, -0.2 * s, -0.16 * s, 0, -0.42 * s); x.fill();
    x.save(); x.globalCompositeOperation = 'destination-out'; x.fillRect(-0.05 * s, -0.02 * s, 0.1 * s, 0.3 * s); x.fillRect(-0.15 * s, 0.08 * s, 0.3 * s, 0.1 * s); x.restore(); },
  naoreciclavel(x, s) { x.beginPath(); x.moveTo(-0.06 * s, -0.3 * s); x.lineTo(0.06 * s, -0.3 * s); x.bezierCurveTo(0.36 * s, -0.2 * s, 0.38 * s, 0.36 * s, 0.2 * s, 0.42 * s); x.lineTo(-0.2 * s, 0.42 * s); x.bezierCurveTo(-0.38 * s, 0.36 * s, -0.36 * s, -0.2 * s, -0.06 * s, -0.3 * s); x.fill();
    x.beginPath(); x.moveTo(-0.06 * s, -0.3 * s); x.lineTo(-0.16 * s, -0.42 * s); x.lineTo(0.0, -0.36 * s); x.lineTo(0.16 * s, -0.42 * s); x.lineTo(0.06 * s, -0.3 * s); x.fill();
    x.save(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = s * 0.045; x.beginPath(); x.moveTo(-0.13 * s, 0.0); x.lineTo(0.13 * s, 0.26 * s); x.moveTo(0.13 * s, 0.0); x.lineTo(-0.13 * s, 0.26 * s); x.stroke(); x.restore(); },
};
// decalque da frente: pictograma num disco vazado + rótulo em Montserrat 800 (duas linhas se não couber). ink = fração pintada
function frontDecal(wst, dark) {
  if (typeof document === 'undefined') return { mesh: null, ink: 0 };
  const W = 320, H = 448, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  const ink = dark ? '#2a2d30' : '#ffffff';
  x.clearRect(0, 0, W, H); x.fillStyle = ink; x.strokeStyle = ink; x.lineCap = 'round'; x.lineJoin = 'round';
  x.lineWidth = 10; x.beginPath(); x.arc(W / 2, 150, 118, 0, Math.PI * 2); x.stroke();
  x.save(); x.translate(W / 2, 150); ICONS[wst.id](x, 190); x.restore();
  // rótulo: quebra explícita com \n; senão, rótulos longos de várias palavras quebram uma palavra por linha
  const words = wst.label.split(' '), lines = wst.label.includes('\n') ? wst.label.split('\n') : words.length > 1 && wst.label.length > 10 ? words : [wst.label];
  lines.forEach((l, i) => {
    let px = 64; x.font = `800 ${px}px Montserrat, Inter, sans-serif`;
    while (x.measureText(l).width > W - 24 && px > 20) { px -= 2; x.font = `800 ${px}px Montserrat, Inter, sans-serif`; }
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(l, W / 2, lines.length > 1 ? 330 + i * 62 : 350);
  });
  const data = x.getImageData(0, 0, W, H).data; let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 24) n++;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = K.realize(new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.56), m); mesh.userData.open = true; mesh.name = 'lixeira-decalque';
  return { mesh, ink: n / (W * H) };
}

export function wheelieBin(wst, tex = {}) {
  const L = lib(tex), g = new THREE.Group(); g.name = 'lixeira-' + wst.id;
  const body = lib(tex).hdpe(wst.color), dark = K.mat(0x121314, { rough: 0.95 }), rubber = L.rubber(), galv = L.galv();
  const B = BIN, r = 0.06;
  const secs = [{ w: B.w0, d: B.d0, r, y: B.yBase }, { w: B.w0 + 0.006, d: B.d0 + 0.006, r, y: 0.1 }, { w: B.w1, d: B.d1, r: 0.07, y: B.yTop },
    { w: 0.6, d: 0.72, r: 0.075, y: 0.985 }, { w: 0.6, d: 0.72, r: 0.075, y: B.rim }, { w: 0.55, d: 0.67, r: 0.06, y: B.rim, inner: true }, { w: 0.54, d: 0.66, r: 0.06, y: 0.86, inner: true }];
  g.add(named(shade(new THREE.Mesh(binBody(secs), [body, dark])), 'lixeira-corpo'));
  // pés da frente, carcaça do eixo, eixo e rodas
  g.add(named(put(roundedBox(0.4, 0.07, 0.08, 0.02, body), 0, 0.035, 0.2), 'lixeira-pe'));
  g.add(named(put(roundedBox(0.52, 0.12, 0.1, 0.03, body), 0, 0.15, -0.29), 'lixeira-eixo'));
  g.add(named(put(cylX(0.016, 0.66, galv, 10), 0, 0.13, -0.31), 'lixeira-eixo'));
  [1, -1].forEach(s => {
    g.add(named(put(cylX(0.13, 0.055, rubber, 24), s * 0.31, 0.13, -0.31), 'lixeira-roda'));
    g.add(named(put(cylX(0.065, 0.062, L.hdpe(0x2b2d30), 16), s * 0.31, 0.13, -0.31), 'lixeira-roda'));
  });
  // alça traseira com suportes e dobradiça
  g.add(named(put(cylX(0.018, 0.5, body, 12), 0, 0.97, -0.41), 'lixeira-alca'));
  [1, -1].forEach(s => g.add(named(put(roundedBox(0.035, 0.06, 0.07, 0.012, body), s * 0.24, 0.97, -0.38), 'lixeira-alca')));
  g.add(named(put(cylX(0.02, 0.56, body, 12), 0, B.rim + 0.005, -0.365), 'lixeira-dobradica'));
  // tampa articulada na dobradiça (gira em x; aberta ≈ 112°)
  const lid = new THREE.Group(); lid.name = 'lixeira-tampa'; lid.position.set(0, B.rim + 0.005, -0.37); g.add(lid);
  lid.add(named(put(roundedBox(0.62, 0.045, 0.76, 0.02, body), 0, 0.0225, 0.38), 'lixeira-tampa'));
  lid.add(named(put(roundedBox(0.36, 0.05, 0.03, 0.01, body), 0, 0.0, 0.765), 'lixeira-tampa'));
  lid.add(named(put(roundedBox(0.5, 0.012, 0.6, 0.006, body), 0, 0.05, 0.36), 'lixeira-tampa'));
  // decalque na frente (inclinado como a parede)
  const tilt = Math.atan2((B.d1 - B.d0) / 2, B.yTop - B.yBase), yc = 0.6, dz = K.lerp(B.d0, B.d1, (yc - B.yBase) / (B.yTop - B.yBase)) / 2;
  const dec = frontDecal(wst, wst.id === 'saude');
  if (dec.mesh) { dec.mesh.position.set(0, yc, dz + 0.004); dec.mesh.rotation.x = tilt; /* parede da frente abre para fora no topo: normal inclinada para baixo */ g.add(dec.mesh); }
  let lidU = 0;
  const setLid = (u) => { lidU = K.clamp01(u); lid.rotation.x = -1.95 * K.smooth(lidU); };
  // pedal na frente, junto à base (pivô na face da frente), e as duas hastes laterais que empurram a tampa perto da dobradiça
  const galvP = L.galv(), pedal = new THREE.Group(); pedal.name = 'lixeira-pedal'; pedal.position.set(0, 0.0, 0.29); g.add(pedal);
  pedal.add(named(put(roundedBox(0.3, 0.025, 0.14, 0.008, galvP), 0, 0.0275, 0.07), 'lixeira-pedal'));
  [-1, 1].forEach(s => pedal.add(named(put(roundedBox(0.025, 0.05, 0.08, 0.008, galvP), s * 0.16, 0.03, 0.02), 'lixeira-pedal')));
  const rods = new THREE.Group(); rods.name = 'lixeira-hastes'; g.add(rods);
  [-1, 1].forEach(s => { const a = new THREE.Vector3(s * 0.18, 0.05, 0.3), b = new THREE.Vector3(s * 0.305, 0.93, -0.22), d = b.clone().sub(a);
    const r = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, d.length(), 8), galvP)); r.position.copy(a).add(b).multiplyScalar(0.5);
    r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); r.name = 'lixeira-haste'; rods.add(r); });
  let pedU = 0;
  const setPedal = (u) => { pedU = K.clamp01(u); pedal.rotation.x = 0.42 * pedU; rods.position.y = -0.05 * pedU; };
  return { group: g, setLid, setPedal, lid: () => lidU, pedal: () => pedU, ink: dec.ink, color: wst.color, id: wst.id, label: wst.label };
}

// ---------- estação ----------
// saco do tripulante: lathe fechado e achatado (fundo arredondado, gargalo e nó em cima), pendurado pelo nó (y = 0 no topo)
// o depósito (choreo.DEPOSIT, s relativos a rel('s3.3')): a coleta chega com o saco, pisa o pedal (a tampa abre), ergue o saco
// sobre a boca e solta, tira o pé (a tampa fecha) e sai
export function wasteBins(tex = {}) {
  const L = lib(tex), group = new THREE.Group(); group.name = 'coletaSeletiva';
  const n = WASTE.length, x0 = -(n - 1) / 2 * BIN.pitch;
  const span = (n - 1) * BIN.pitch + BIN.width + 0.5;
  // base de concreto (frente rente às lixeiras, para o tripulante chegar à boca), faixa pintada à frente, placa atrás
  group.add(named(put(roundedBox(span, 0.12, 1.04, 0.04, L.concrete()), 0, 0.06, -0.1), 'coleta-base'));
  group.add(named(put(roundedBox(span, 0.012, 0.12, 0.004, K.mat(0xf2c418, { rough: 0.6 })), 0, 0.006, 0.86), 'coleta-faixa'));
  const post = L.galv();
  [-2.2, 2.2].forEach(x => group.add(named(put(shade(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.35, 12), post)), x, 0.12 + 1.175, -0.82), 'coleta-placa-poste')));
  group.add(named(put(roundedBox(3.4, 0.56, 0.05, 0.02, K.mat(0x01435d, { rough: 0.5 })), 0, 2.12, -0.8), 'coleta-placa'));
  const sign = K.decal('COLETA SELETIVA', 3.1, 0.38, { color: '#ffffff', weight: 800, size: 0.6 }); sign.userData.open = true; sign.name = 'coleta-placa-texto'; sign.position.set(0, 2.12, -0.772); group.add(sign);
  const bins = WASTE.map((w, i) => { const b = wheelieBin(w, tex); b.group.position.set(x0 + i * BIN.pitch, 0.12, 0); group.add(b.group); return b; });
  const target = bins.find(b => b.id === DEPOSIT.bin), bx = target.group.position.x;
  function update(s) {
    const p = pedalAt(s.t);   // o pé da coleta no pedal abre a tampa; só a lixeira do plástico é usada
    bins.forEach(b => { b.setPedal(b === target ? p : 0); b.setLid(b === target ? p : 0); });
  }
  update(stateAt(rel('s3.3', -2)));
  const status = () => ({
    bins: bins.map(b => ({ id: b.id, label: b.label, x: +b.group.position.x.toFixed(4), w: BIN.width, lid: +b.lid().toFixed(4), pedal: +b.pedal().toFixed(4), ink: +b.ink.toFixed(4), color: b.color })),
    pedal: +target.pedal().toFixed(4),
  });
  const anchors = { '3.3': [0, 1.6, 0], deposit: [bx, 1.2, 0.4] };
  const set = ({ t = rel('s3.3', 2.0) } = {}) => update(stateAt(t));
  return { group, update, set, status, anchors, bins };
}
