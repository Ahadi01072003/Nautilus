// decals.js — decalques de texto e pictogramas em canvas para o mundo 3D (spec v2 §5.1: etiquetas, placas, lixeiras).
// Montserrat local: chame brand.loadFonts() antes do primeiro decal (o world.js faz isso no início).
//   decal({ text, font = '800', w = 512, h = 256, bg, fg = '#ffffff', icon, pad, align }) → THREE.CanvasTexture
//     text: '\n' quebra linha; o corpo encolhe até caber na largura. icon: nome de pictogram() desenhado à esquerda
//     (ou sozinho, sem text). bg ausente = fundo transparente.
//   pictogram(name, ctx, size, color) desenha um pictograma vetorial em [0, size]² a partir da origem atual do ctx.
import * as THREE from 'three';

const ROUND = (x, w, h, r) => { x.beginPath(); x.moveTo(r, 0); x.arcTo(w, 0, w, h, r); x.arcTo(w, h, 0, h, r); x.arcTo(0, h, 0, 0, r); x.arcTo(0, 0, w, 0, r); x.closePath(); };

// pictogramas em traço grosso, legíveis a distância (unidades em fração do lado)
const PICTO = {
  // reciclagem: três setas em triângulo
  recycle(x, s) {
    x.lineWidth = s * 0.09; x.lineCap = 'round'; x.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      x.save(); x.translate(s / 2, s / 2); x.rotate(i * 2 * Math.PI / 3);
      x.beginPath(); x.moveTo(-s * 0.26, s * 0.2); x.lineTo(s * 0.02, -s * 0.28); x.stroke();
      x.beginPath(); x.moveTo(s * 0.12, -s * 0.2); x.lineTo(s * 0.02, -s * 0.31); x.lineTo(-s * 0.1, -s * 0.21); x.fill();
      x.restore();
    }
  },
  paper(x, s) { x.lineWidth = s * 0.07; x.strokeRect(s * 0.24, s * 0.14, s * 0.52, s * 0.72); for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(s * 0.33, s * (0.32 + i * 0.13)); x.lineTo(s * 0.67, s * (0.32 + i * 0.13)); x.stroke(); } },
  plastic(x, s) { x.lineWidth = s * 0.07; x.beginPath(); x.moveTo(s * 0.42, s * 0.12); x.lineTo(s * 0.58, s * 0.12); x.lineTo(s * 0.58, s * 0.24); x.quadraticCurveTo(s * 0.74, s * 0.32, s * 0.72, s * 0.5); x.lineTo(s * 0.72, s * 0.84); x.lineTo(s * 0.28, s * 0.84); x.lineTo(s * 0.28, s * 0.5); x.quadraticCurveTo(s * 0.26, s * 0.32, s * 0.42, s * 0.24); x.closePath(); x.stroke(); },
  glass(x, s) { x.lineWidth = s * 0.07; x.beginPath(); x.moveTo(s * 0.44, s * 0.1); x.lineTo(s * 0.56, s * 0.1); x.lineTo(s * 0.56, s * 0.32); x.quadraticCurveTo(s * 0.68, s * 0.38, s * 0.68, s * 0.52); x.lineTo(s * 0.68, s * 0.88); x.lineTo(s * 0.32, s * 0.88); x.lineTo(s * 0.32, s * 0.52); x.quadraticCurveTo(s * 0.32, s * 0.38, s * 0.44, s * 0.32); x.closePath(); x.stroke(); },
  metal(x, s) { x.lineWidth = s * 0.07; x.beginPath(); x.ellipse(s / 2, s * 0.24, s * 0.22, s * 0.08, 0, 0, 2 * Math.PI); x.stroke(); x.beginPath(); x.moveTo(s * 0.28, s * 0.24); x.lineTo(s * 0.28, s * 0.78); x.ellipse(s / 2, s * 0.78, s * 0.22, s * 0.08, 0, Math.PI, 0, true); x.lineTo(s * 0.72, s * 0.24); x.stroke(); },
  wood(x, s) { x.lineWidth = s * 0.07; for (const r of [0.34, 0.22, 0.1]) { x.beginPath(); x.arc(s / 2, s / 2, s * r, 0, 2 * Math.PI); x.stroke(); } },
  organic(x, s) { x.lineWidth = s * 0.07; x.beginPath(); x.moveTo(s * 0.5, s * 0.86); x.quadraticCurveTo(s * 0.14, s * 0.5, s * 0.5, s * 0.14); x.quadraticCurveTo(s * 0.86, s * 0.5, s * 0.5, s * 0.86); x.stroke(); x.beginPath(); x.moveTo(s * 0.5, s * 0.8); x.lineTo(s * 0.5, s * 0.3); x.stroke(); },
  hazard(x, s) { x.lineWidth = s * 0.07; x.lineJoin = 'round'; x.beginPath(); x.moveTo(s / 2, s * 0.1); x.lineTo(s * 0.9, s * 0.84); x.lineTo(s * 0.1, s * 0.84); x.closePath(); x.stroke(); x.fillRect(s * 0.465, s * 0.36, s * 0.07, s * 0.26); x.beginPath(); x.arc(s / 2, s * 0.72, s * 0.045, 0, 2 * Math.PI); x.fill(); },
  warning(x, s) { PICTO.hazard(x, s); },
  health(x, s) { x.fillRect(s * 0.4, s * 0.16, s * 0.2, s * 0.68); x.fillRect(s * 0.16, s * 0.4, s * 0.68, s * 0.2); },
  radioactive(x, s) { x.beginPath(); x.arc(s / 2, s / 2, s * 0.08, 0, 2 * Math.PI); x.fill(); for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 3; x.beginPath(); x.moveTo(s / 2 + Math.cos(a - 0.52) * s * 0.14, s / 2 + Math.sin(a - 0.52) * s * 0.14); x.arc(s / 2, s / 2, s * 0.4, a - 0.52, a + 0.52); x.arc(s / 2, s / 2, s * 0.14, a + 0.52, a - 0.52, true); x.fill(); } },
  general(x, s) { x.lineWidth = s * 0.07; x.strokeRect(s * 0.26, s * 0.3, s * 0.48, s * 0.56); x.beginPath(); x.moveTo(s * 0.2, s * 0.24); x.lineTo(s * 0.8, s * 0.24); x.stroke(); x.fillRect(s * 0.42, s * 0.14, s * 0.16, s * 0.08); },
  fire(x, s) { x.beginPath(); x.moveTo(s * 0.5, s * 0.1); x.bezierCurveTo(s * 0.8, s * 0.4, s * 0.82, s * 0.62, s * 0.7, s * 0.78); x.quadraticCurveTo(s * 0.5, s * 0.94, s * 0.3, s * 0.78); x.bezierCurveTo(s * 0.18, s * 0.6, s * 0.3, s * 0.42, s * 0.4, s * 0.34); x.quadraticCurveTo(s * 0.42, s * 0.5, s * 0.5, s * 0.52); x.quadraticCurveTo(s * 0.44, s * 0.3, s * 0.5, s * 0.1); x.fill(); },
  drop(x, s) { x.beginPath(); x.moveTo(s / 2, s * 0.1); x.bezierCurveTo(s * 0.62, s * 0.34, s * 0.8, s * 0.5, s * 0.8, s * 0.64); x.arc(s / 2, s * 0.64, s * 0.3, 0, Math.PI); x.bezierCurveTo(s * 0.2, s * 0.5, s * 0.38, s * 0.34, s / 2, s * 0.1); x.fill(); },
  bolt(x, s) { x.beginPath(); x.moveTo(s * 0.58, s * 0.08); x.lineTo(s * 0.24, s * 0.56); x.lineTo(s * 0.48, s * 0.56); x.lineTo(s * 0.4, s * 0.92); x.lineTo(s * 0.76, s * 0.42); x.lineTo(s * 0.52, s * 0.42); x.closePath(); x.fill(); },
  check(x, s) { x.lineWidth = s * 0.11; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(s * 0.2, s * 0.52); x.lineTo(s * 0.42, s * 0.74); x.lineTo(s * 0.8, s * 0.28); x.stroke(); },
};
export const PICTOGRAMS = Object.freeze(Object.keys(PICTO));

export function pictogram(name, ctx, size, color = '#ffffff') {
  const f = PICTO[name]; if (!f) throw new Error(`pictograma desconhecido: ${name}`);
  ctx.save(); ctx.fillStyle = color; ctx.strokeStyle = color; f(ctx, size); ctx.restore();
}

export function decal({ text = '', font = '800', w = 512, h = 256, bg = null, fg = '#ffffff', icon = null, pad = 0.08, align = 'center', radius = 0 } = {}) {
  const cv = document.createElement('canvas'); cv.width = Math.max(8, Math.round(w)); cv.height = Math.max(8, Math.round(h));
  const x = cv.getContext('2d'), W = cv.width, H = cv.height, P = Math.round(Math.min(W, H) * pad);
  if (bg) { x.fillStyle = bg; if (radius) { ROUND(x, W, H, Math.min(W, H) * radius); x.fill(); } else x.fillRect(0, 0, W, H); }
  let left = P;
  if (icon) {
    const s = text ? H - 2 * P : Math.min(W, H) - 2 * P;
    x.save(); x.translate(text ? P : (W - s) / 2, (H - s) / 2); pictogram(icon, x, s, fg); x.restore();
    left = text ? P * 2 + s : W;
  }
  if (text) {
    const lines = String(text).split('\n'), room = W - left - P;
    let size = Math.floor((H - 2 * P) / (lines.length * 1.12));
    const fit = () => { x.font = `${font} ${size}px Montserrat, sans-serif`; return Math.max(...lines.map(l => x.measureText(l).width)); };
    while (size > 6 && fit() > room) size = Math.floor(size * 0.92);
    x.fillStyle = fg; x.textBaseline = 'middle'; x.textAlign = align === 'left' || icon ? 'left' : 'center';
    const lh = size * 1.12, y0 = H / 2 - (lines.length - 1) * lh / 2, cx = x.textAlign === 'left' ? left : left + room / 2;
    lines.forEach((l, i) => x.fillText(l, cx, y0 + i * lh + size * 0.04));
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.decal = { text, icon };
  return t;
}
