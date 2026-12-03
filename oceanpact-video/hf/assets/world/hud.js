// HUD: etiquetas que seguem objetos 3D na tela (ponto + linha-guia + painel de vidro).
// Tudo é função do tempo: a cada hf-seek o main.js chama update(state, project).
import { SPOTS, CUT, T, CRANE2, G5, g5World, J5 } from './director.js';

const clamp01 = t => Math.max(0, Math.min(1, t));
const ease = t => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
const OP = T.op;

// âncoras em coordenadas do mundo (x leste, y cima, z sul) e janela de tempo [entra, sai]
const LABELS = [
  { id: 'third', kicker: 'RSV', text: 'Parcel das Paredes', at: s => [s.ships.third.x, 26, s.ships.third.z - 20], win: [31.4, 36.6], side: 1 },
  { id: 'parcel', kicker: 'RSV', text: 'Parcel dos Reis', at: s => [s.ships.parcel.x, 27, s.ships.parcel.z - 22], win: [31.7, 36.8], side: 1 },
  { id: 'mosq', kicker: 'PSV', text: 'Ilha do Mosqueiro', at: s => [s.ships.mosq.x, 20, s.ships.mosq.z - 20], win: [32.0, 37.0], side: 1 },
  { id: 'cais', kicker: 'Base Açu', text: 'Cais', at: () => [222, 1, 138], win: [32.3, 37.0], side: -1 },
  { id: 'crane', kicker: 'Içamento', text: 'Guindaste treliçado', at: () => [SPOTS.crane[0] - 2, 15, SPOTS.crane[2]], win: [29.0 + OP, 36.4 + OP], side: 1 },
  { id: 'spmt1', kicker: 'Transporte · SPMT', text: 'Bobina recolhida → pátio de corte', at: s => [s.op.spmt1[0], 13, s.op.spmt1[2]], win: [35.2 + OP, 38.6 + OP], side: 1 },
  { id: 'spmt2', kicker: 'Transporte · SPMT', text: 'Bobina nova pelo cais', at: s => [s.op.spmt2[0], 13, s.op.spmt2[2]], win: [38.4 + OP, 41.4 + OP], side: 1 },
  { id: 'ur', kicker: 'Desenrolamento', text: 'Reel driver', at: () => [CUT.lineB.reelX, 9.5, CUT.lineB.z], win: [T.cardC[0] + 0.3, T.cardC[1] - 0.2], side: 1 },
  { id: 'shear', kicker: 'Corte de tramos', text: 'Tesoura hidráulica', at: () => [CUT.lineA.cutX, 6.5, CUT.lineA.z - 1.5], win: [T.cardC[0] + 0.6, T.cardC[1] - 0.2], side: 1 },
  // v5: 2º guindaste e galpão 5.000
  { id: 'crane2', kicker: 'Descomissionamento', text: 'Guindaste treliçado', at: () => [CRANE2.pos[0] - 2, 16, CRANE2.pos[2]], win: [T.crane2[0] + 0.5, T.crane2[1] - 0.3], side: 1 },
  { id: 'gantry', kicker: 'Árvore de natal · 38 t', text: 'Pórtico rolante 100 t', at: s => g5World(s.gal.g5.job.x, 11.8, G5.lane), win: [J5.in[0] + 1.8, J5.in[1] + 0.2], side: 1 },
  { id: 'quad', kicker: 'Quadrante demarcado', text: 'Posição de armazenagem', at: () => g5World(G5.xDest, 0.8, G5.rowDest), win: [J5.shift[0], J5.up[1]], side: -1 },
];
// áreas reservadas aos cards e à legenda (etiquetas não podem cobrir): [x0, y0, x1, y1] e janela
const RESERVED = [
  { r: [160, 100, 900, 640], win: T.cardA }, { r: [160, 100, 900, 640], win: T.cardC }, { r: [160, 100, 900, 640], win: T.cardB },
  { r: [160, 100, 900, 640], win: T.store }, { r: [150, 250, 640, 1010], win: T.zones }, { r: [160, 120, 1060, 480], win: T.loc },
  { r: [160, 100, 900, 640], win: T.crane2 }, { r: [160, 100, 900, 640], win: T.galMain }, { r: [160, 100, 900, 640], win: T.gal5000 }, { r: [160, 620, 720, 860], win: [93.4, 96.8] },
  { r: [1060, 590, 1780, 1006], win: [T.galMain[0] + 5.0, T.galMain[0] + 9.6] },
];

export function createHud(root, extra = {}) {
  const layer = document.getElementById('hud');
  const zoneLabels = (extra.zones || []).map(z => ({ id: `zone-${z.key}`, kicker: 'Setor', text: z.label, at: () => z.at, win: [z.t + 0.25, T.zones[1]], side: 1, color: '#' + z.color.toString(16).padStart(6, '0') }));
  const els = LABELS.concat(zoneLabels).map(L => {
    const g = document.createElement('div'); g.className = 'hud-l'; g.innerHTML =
      `<div class="hud-dot"></div><div class="hud-line"></div><div class="hud-box"><div class="hud-k">${L.kicker}</div><div class="hud-t">${L.text}</div></div>`;
    layer.appendChild(g);
    const o = { L, g, dot: g.querySelector('.hud-dot'), line: g.querySelector('.hud-line'), box: g.querySelector('.hud-box') };
    if (L.color) { o.dot.style.background = L.color; o.dot.style.boxShadow = `0 0 0 4px ${L.color}40, 0 0 18px ${L.color}`; o.box.style.borderLeftColor = L.color; o.line.style.background = `linear-gradient(to top, ${L.color}, rgba(255,255,255,0.85))`; }
    return o;
  });
  const inter = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return {
    update(s, project) {
      // cada área reservada entra/sai com rampa de tempo: a etiqueta coberta some com fade, nunca pisca
      const active = RESERVED.map(R => ({ r: R.r, w: smooth((s.t - (R.win[0] - 0.6)) / 0.5) * (1 - smooth((s.t - (R.win[1] + 0.05)) / 0.5)) })).filter(A => A.w > 0);
      els.forEach(({ L, g, dot, line, box }) => {
        const [a, b] = L.win, inn = ease((s.t - a) / 0.6), out = 1 - ease((s.t - (b - 0.45)) / 0.45);
        const vis = s.t >= a && s.t < b ? Math.min(inn, out) : 0;
        if (vis <= 0.001) { g.style.opacity = '0'; return; }
        const p = project(...L.at(s));
        if (!p.visible) { g.style.opacity = '0'; return; }
        const lineH = 70 * ease((s.t - a) / 0.45);
        // geometria do painel (lado preferido, deslize para dentro da tela, cobertura por cards/legenda)
        const bw = box.offsetWidth || 260, bh = box.offsetHeight || 64, dx = Math.sin(28 * Math.PI / 180) * 70, dy = -Math.cos(28 * Math.PI / 180) * 70;
        // painel nunca sai da tela: desliza para dentro (contínuo, sem pulo) mantendo a margem
        const W = layer.clientWidth || 1920, M = 28;
        const shiftFor = side => { const x0 = p.x + side * dx + (side > 0 ? 6 : -6 - bw); return Math.min(0, W - M - (x0 + bw)) + Math.max(0, M - x0); };
        const rectFor = side => { const x0 = p.x + side * dx + (side > 0 ? 6 : -6 - bw) + shiftFor(side); const y1 = p.y + dy; return [x0, y1 - bh, x0 + bw, y1]; };
        // fração do painel coberta por card/legenda (ponderada pela rampa de tempo)
        const covered = rr => active.reduce((m, A) => Math.max(m, A.w * inter(rr, A.r) / (bw * bh)), 0);
        // lado fixo por etiqueta (sem pulos); se um card/legenda cobre o painel, ele apaga suave
        const side = L.side, c = covered(rectFor(side));
        // ponto-âncora perto da borda da tela: fade contínuo em vez de corte
        const H = layer.clientHeight || 1080, edge = Math.min(p.x, W - p.x, p.y, H - p.y);
        const op = vis * (1 - smooth(c / 0.5)) * smooth((edge - 12) / 180);
        if (op <= 0.001) { g.style.opacity = '0'; return; }
        const shift = shiftFor(side);
        g.style.opacity = String(op);
        g.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        dot.style.transform = `translate(-50%, -50%) scale(${(0.4 + 0.6 * inn).toFixed(3)})`;
        line.style.height = `${lineH.toFixed(1)}px`;
        line.style.transform = `translate(-50%, -100%) rotate(${side * 28}deg)`;
        const bx = side * dx + (side > 0 ? 6 : -6) + shift;
        box.style.transform = `translate(${bx.toFixed(1)}px, ${dy.toFixed(1)}px) translate(${side > 0 ? '0' : '-100%'}, -100%) translateX(${((1 - inn) * 24 * side).toFixed(1)}px)`;
        box.style.clipPath = `inset(0 ${(100 - 100 * ease((s.t - a - 0.2) / 0.5)).toFixed(1)}% 0 0)`;
      });
    },
  };
}
