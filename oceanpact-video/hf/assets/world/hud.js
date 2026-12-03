// HUD: etiquetas 3D dos serviços (spec §Motion: ponto, linha-guia e painel de vidro; nome e condição técnica).
//   • uma etiqueta por serviço de SERVICES (timeline.js), presa à âncora 3D do módulo (world.hudExtra.anchors[code]:
//     ponto [x, y, z] ou função (s) => [x, y, z]); aparece só dentro do beat do serviço;
//   • estilo: vidro petróleo profundo, texto branco gelo, título em Inter SemiBold e condição em Inter Light itálico;
//     o laranja de solda é o acento único e fica só no ponto;
//   • entrada: o ponto acende, a linha-guia se desenha e o painel entra; saída no fim do beat; perto da borda o
//     conjunto some (a etiqueta nunca sai da tela);
//   • layout contínuo e sem estado (cada quadro depende só de t: render paralelo): o painel fica acima e à direita do
//     ponto, desliza para a esquerda perto da borda direita e para baixo perto do topo, é preso a 48 px das bordas e
//     desvia das áreas reservadas aos títulos (timeline.json › reserved).
// Contrato do kit: createHud(root, extra) → { update(s, project) }; compute(s, project) devolve as caixas (ferramentas).
import { SERVICES } from './timeline.js';

const W = 1920, H = 1080, M = 48;
const LIFT = 96, SIDE = 64;                   // distância do painel ao ponto (px)
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const range = (x, a, b) => (x - a) / (b - a);
const lerp = (a, b, u) => a + (b - a) * u;
const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const CSS = `
  .hl { position: absolute; left: 0; top: 0; opacity: 0; will-change: opacity; }
  .hl-dot { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: #FF6A1A;
    box-shadow: 0 0 0 3px rgba(255,106,26,0.28), 0 0 16px rgba(255,106,26,0.9); will-change: transform; }
  .hl-ring { position: absolute; width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%; border: 1.5px solid rgba(255,106,26,0.75); will-change: transform, opacity; }
  .hl-line { position: absolute; height: 1.5px; background: linear-gradient(to right, rgba(238,243,245,0.35), rgba(238,243,245,0.9)); transform-origin: 0 50%; will-change: transform; }
  .hl-box { position: absolute; white-space: nowrap; padding: 13px 20px 14px 18px; border-left: 2px solid rgba(238,243,245,0.9);
    background: linear-gradient(100deg, rgba(0,34,47,0.78), rgba(1,66,92,0.52)); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
    box-shadow: 0 10px 30px rgba(0,20,28,0.35); will-change: transform, opacity; }
  .hl-t { font: 600 25px/30px Inter, sans-serif; color: #EEF3F5; letter-spacing: 0.2px; }
  .hl-k { font: 500 13px/30px Inter, sans-serif; color: rgba(238,243,245,0.62); letter-spacing: 2px; margin-right: 12px; vertical-align: 2px; }
  .hl-c { font: italic 300 20px/26px Inter, sans-serif; color: rgba(238,243,245,0.86); margin-top: 2px; }
`;

const pointOf = (a, s) => (typeof a === 'function' ? a(s) : a);

// posição do painel (canto superior esquerdo) para um ponto na tela e um tamanho; contínua no ponto
export function layoutLabel(dot, size, reserved = []) {
  const left = smooth(range(dot.x / W, 0.56, 0.74));                       // 0: painel à direita do ponto; 1: à esquerda
  const up = smooth(range(dot.y, M + size.h + LIFT * 0.6, M + size.h + LIFT * 1.6));   // 1: acima; 0: abaixo (perto do topo)
  let x0 = dot.x + lerp(SIDE, -SIDE - size.w, left);
  let y0 = lerp(dot.y + LIFT * 0.8, dot.y - LIFT - size.h, up);
  const clamp = () => { x0 = Math.min(W - M - size.w, Math.max(M, x0)); y0 = Math.min(H - M - size.h, Math.max(M, y0)); };
  clamp();
  // áreas reservadas: sai pela menor distância vertical (ou horizontal, se não couber) e volta a prender nas bordas
  for (let k = 0; k < 3; k++) {
    const z = reserved.find(r => hit([x0, y0, x0 + size.w, y0 + size.h], r)); if (!z) break;
    const opts = [[x0, z[1] - size.h - 8], [x0, z[3] + 8], [z[0] - size.w - 8, y0], [z[2] + 8, y0]]
      .filter(([x, y]) => x >= M && y >= M && x + size.w <= W - M && y + size.h <= H - M)
      .sort((a, b) => Math.hypot(a[0] - x0, a[1] - y0) - Math.hypot(b[0] - x0, b[1] - y0));
    if (!opts.length) break;
    [x0, y0] = opts[0]; clamp();
  }
  return { x0, y0, x1: x0 + size.w, y1: y0 + size.h, left, up };
}

// opacidade e andamento da entrada pela posição no beat (sem estado)
function phase(b, t) {
  const e = range(t, b.t0 + 0.2, b.t0 + 0.8), x = range(t, b.t1 - 0.45, b.t1 - 0.1);
  return { e: Math.min(1, Math.max(0, e)), out: smooth(x), o: smooth(e * 2.2) * (1 - smooth(x)) };
}

export function createHud(root, extra = {}) {
  const el = root.querySelector('#hud');
  const anchors = extra.anchors || {};
  if (!document.getElementById('hud-style')) { const st = document.createElement('style'); st.id = 'hud-style'; st.textContent = CSS; document.head.appendChild(st); }
  const items = SERVICES.filter(b => anchors[b.code]).map(b => {
    const wrap = document.createElement('div'); wrap.className = 'hl';
    const line = document.createElement('div'); line.className = 'hl-line';
    const ring = document.createElement('div'); ring.className = 'hl-ring';
    const dot = document.createElement('div'); dot.className = 'hl-dot';
    const box = document.createElement('div'); box.className = 'hl-box';
    const t = document.createElement('div'); t.className = 'hl-t';
    const k = document.createElement('span'); k.className = 'hl-k'; k.textContent = b.code;
    t.append(k, document.createTextNode(b.title)); box.append(t);
    if (b.cond) { const c = document.createElement('div'); c.className = 'hl-c'; c.textContent = b.cond; box.append(c); }
    wrap.append(line, ring, dot, box); el && el.appendChild(wrap);
    return { b, wrap, line, ring, dot, box, size: null };
  });
  let reserved = [];
  const ready = Promise.all([
    document.fonts ? document.fonts.ready : null,
    fetch('assets/timeline.json').then(r => r.json()).then(j => { reserved = Array.isArray(j.reserved) ? j.reserved : []; }).catch(() => {}),
  ]).then(() => { for (const it of items) it.size = { w: it.box.offsetWidth, h: it.box.offsetHeight }; });

  // caixas e estados de todas as etiquetas ativas em s (também usado pelo exportador de trilhas)
  function compute(s, project) {
    const t = s.t, act = reserved.filter(r => t >= r.t0 && t <= r.t1).map(r => r.rect), out = [];
    for (const it of items) {
      const { b } = it; if (t < b.t0 || t > b.t1 || !it.size) continue;
      const ph = phase(b, t); if (ph.o <= 0) continue;
      const p = pointOf(anchors[b.code], s); if (!p) continue;
      const q = project(p[0], p[1], p[2]); if (!q.visible) continue;
      const edge = Math.min(q.x, W - q.x, q.y, H - q.y);                    // some perto da borda (nunca sai da tela)
      const o = ph.o * smooth(range(edge, 24, 90)); if (o <= 0) continue;
      const L = layoutLabel(q, it.size, act);
      out.push({ it, code: b.code, o, ph, q, L, box: [L.x0, L.y0, L.x1, L.y1], dot: [q.x, q.y], anchor: [q.x, q.y] });
    }
    return out;
  }

  function update(s, project) {
    const shown = new Set();
    for (const r of compute(s, project)) {
      const { it, ph, q, L } = r; shown.add(it);
      it.wrap.style.opacity = r.o.toFixed(4);
      // ponto: acende com um pequeno salto; anel expande uma vez na entrada
      const pop = smooth(range(ph.e, 0, 0.25)), sc = pop * (1 + 0.35 * Math.sin(Math.PI * Math.min(1, ph.e / 0.3)));
      it.dot.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) scale(${sc.toFixed(3)})`;
      const rg = range(ph.e, 0.05, 0.6); it.ring.style.opacity = (rg > 0 && rg < 1 ? 1 - rg : 0).toFixed(3);
      it.ring.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) scale(${(0.4 + 1.4 * Math.max(0, Math.min(1, rg))).toFixed(3)})`;
      // linha-guia: do ponto ao canto do painel mais próximo, desenhada na entrada
      const ax = L.left > 0.5 ? L.x1 : L.x0, ay = L.up > 0.5 ? L.y1 : L.y0;
      const dx = ax - q.x, dy = ay - q.y, len = Math.hypot(dx, dy), draw = smooth(range(ph.e, 0.1, 0.5)) * (1 - ph.out);
      it.line.style.width = `${len.toFixed(1)}px`;
      it.line.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad) scaleX(${draw.toFixed(3)})`;
      // painel: entra deslizando 14 px a partir do lado do ponto
      const pe = smooth(range(ph.e, 0.35, 1)), slide = (1 - pe) * 14 * (L.left > 0.5 ? 1 : -1);
      it.box.style.opacity = pe.toFixed(3);
      it.box.style.transform = `translate(${(L.x0 + slide).toFixed(1)}px, ${L.y0.toFixed(1)}px)`;
    }
    for (const it of items) if (!shown.has(it)) it.wrap.style.opacity = '0';
  }

  return { el, extra, ready, update, compute: (s, project) => compute(s, project).map(({ code, o, box, dot, anchor }) => ({ code, o, box, dot, anchor })) };
}
