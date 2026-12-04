// HUD v2 (spec v2 §6.4, Task 17): a camada 3D deixa de desenhar etiquetas. Os cartões de serviço, a linha-guia e os anéis
// de sonar são motion graphics do HyperFrames (tools/motion_cards.py) que seguem os pontos 3D projetados quadro a quadro
// (tools/export_screen_tracks.mjs → hf/assets/tracks.json). Este módulo só diz QUANDO e ONDE, sem estado (cada valor depende
// só de t: render paralelo):
//   • CARD_TIMES: o cartão entra em t0 + 0,2 s do beat (ou logo depois do corte de uma Maré/Eclipse que cubra esse instante)
//     e recua em profundidade quando o próximo do mesmo ato chega (efeito de pilha); sem próximo, recua sozinho no fim do
//     beat; antes de uma transição, recua a tempo de ficar coberto por ela;
//   • cardOpacity(code, t): a mesma curva da composição (entrada 0,6 s power3.out; recuo 0,6 s power2.inOut);
//   • RING_EVENTS: um anel de sonar por serviço (na entrada do cartão), um por anel do clímax (RINGS do diretor) e um por
//     evento de destaque (resultado de cada ensaio, carga mantida, pontos da calibração na reta, gancho liberado);
//   • SLOTS e chooseSlots(): posição fixa do cartão (540×150 px), a mesma no ato inteiro quando possível (a pilha), longe do
//     ponto 3D, sem a linha-guia cruzar o cartão, a 72 px das bordas e fora das áreas reservadas (frases e capítulo,
//     timeline.json › reserved);
//   • createHud(root, extra).track(s, project): ponto projetado de cada cartão ativo e a opacidade do ponto perto da borda.
import { SERVICES, TRANSITIONS } from './timeline.js';
import { RINGS, INSPECT } from './director.js';

const W = 1920, H = 1080, EDGE = 72;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const range = (x, a, b) => (x - a) / (b - a);
const r3 = (v) => +v.toFixed(3);
const power3Out = (u) => 1 - (1 - clamp01(u)) ** 3;
const power2InOut = (u) => { u = clamp01(u); return u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; };

// cartão: tamanho (spec: ~520×150 px; 540 cabe os títulos longos em duas linhas de 34 px) e tempos das animações
export const CARD = Object.freeze({ w: 540, h: 150, lead: 0.2, enter: 0.6, recede: 0.6, exitLead: 0.55 });

const coveringTransition = (t) => TRANSITIONS.find(x => t >= x.t0 && t <= x.t1);
export const CARD_TIMES = (() => {
  const out = {};
  for (const b of SERVICES) {
    let tin = b.t0 + CARD.lead;
    const tr = coveringTransition(tin); if (tr) tin = Math.max(tin, tr.cut + 0.1);   // entra com a cena nova já revelada
    out[b.code] = { tin: r3(tin) };
  }
  SERVICES.forEach((b, i) => {
    const nx = SERVICES[i + 1], me = out[b.code];
    const stack = !!nx && nx.act === b.act && Math.abs(nx.t0 - b.t1) < 1e-6;
    let tout = stack ? out[nx.code].tin : b.t1 - CARD.exitLead;
    const tr = TRANSITIONS.find(x => x.t0 > me.tin && x.t0 < tout + 0.05);       // uma Maré/Eclipse fecha antes: recua sob ela
    if (tr) tout = tr.t0 - 0.05;
    me.tout = r3(tout); me.stack = stack && !tr;
  });
  return Object.freeze(out);
})();

export function cardOpacity(code, t) {
  const c = CARD_TIMES[code]; if (!c) return 0;
  return power3Out(range(t, c.tin, c.tin + CARD.enter)) * (1 - power2InOut(range(t, c.tout, c.tout + CARD.recede)));
}
// janela em que o cartão (e o seu ponto) existem na tela
export const cardActive = (code, t) => { const c = CARD_TIMES[code]; return !!c && t >= c.tin - 0.05 && t <= c.tout + CARD.recede + 0.05; };

// anel de sonar (o mesmo desenho da cartela, spec v2 §10): raio 0→R em 2,1 s; opacidade 0→0,75 em 0,6 s e →0 em 1,5 s.
// Um anel que ainda vive quando uma Maré/Eclipse fecha a tela termina no corte (coberto), para não vazar na cena seguinte.
export const RING = Object.freeze({ life: 2.1, rise: 0.6, fall: 1.5 });
export const ringEnd = (t) => {
  const tr = TRANSITIONS.find(x => x.cut > t && x.t0 < t + RING.life);
  return r3(tr ? tr.cut : t + RING.life);
};
// anéis de sonar: { t, code, anchor?, kind, r } — anchor ausente = âncora do serviço (hudExtra.anchors[code])
const AFTER_CARD = 1.0, BEFORE_TRANSITION = 0.75;   // destaque longe do anel de entrada e visto antes de a transição fechar
const nextTransition = (t) => TRANSITIONS.filter(x => x.t0 > t).sort((a, b) => a.t0 - b.t0)[0];
const fits = (code, t) => {
  const c = CARD_TIMES[code], tr = nextTransition(t);
  return t >= c.tin + AFTER_CARD && t <= c.tout && (!tr || t <= tr.t0 - BEFORE_TRANSITION);
};
export const RING_EVENTS = (() => {
  const out = SERVICES.map(b => ({ t: CARD_TIMES[b.code].tin, code: b.code, kind: 'servico', r: 180 }));
  for (const R of RINGS) out.push({ t: R.t, code: R.code, anchor: [...R.anchor], kind: 'climax', r: 120 });
  // eventos de destaque: o instante em que o resultado aparece (o anel nasce depois da ação que o justifica)
  const hl = [
    ...INSPECT.methods.map(m => ['5.1', m.result]),                                  // indicação de cada método (VT, LP, PM, UT)
    ['5.2', INSPECT.load.hold[0]],                                                   // carga de prova mantida
    ['5.4', INSPECT.davit.release],                                                  // gancho liberado
  ];
  const marks = INSPECT.gauge.marks.filter(m => fits('5.3', m));                     // pontos da calibração encostando na reta
  if (marks.length) hl.push(['5.3', marks[marks.length - 1]]);
  for (const [code, t] of hl) if (fits(code, t)) out.push({ t: r3(t), code, kind: 'destaque', r: 140 });
  return Object.freeze(out.sort((a, b) => a.t - b.t || a.code.localeCompare(b.code)).map(Object.freeze));
})();

// posições possíveis do cartão (canto superior esquerdo), em ordem de preferência
export const SLOTS = Object.freeze([
  { id: 'direita-alto', x0: W - EDGE - CARD.w, y0: 140 }, { id: 'esquerda-alto', x0: EDGE, y0: 140 },
  { id: 'direita-meio', x0: W - EDGE - CARD.w, y0: 465 }, { id: 'esquerda-meio', x0: EDGE, y0: 465 },
  { id: 'direita-baixo', x0: W - EDGE - CARD.w, y0: 790 }, { id: 'esquerda-baixo', x0: EDGE, y0: 790 },
].map(Object.freeze));
const boxOf = (s) => [s.x0, s.y0, s.x0 + CARD.w, s.y0 + CARD.h];
const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const inside = (p, b, m = 0) => p[0] > b[0] - m && p[0] < b[2] + m && p[1] > b[1] - m && p[1] < b[3] + m;
// o segmento a→b entra na caixa (encolhida 6 px)? (Liang–Barsky)
function crosses(a, b, box) {
  const [x0, y0, x1, y1] = [box[0] + 6, box[1] + 6, box[2] - 6, box[3] - 6];
  let u0 = 0, u1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const r = q / p; if (p < 0) { if (r > u1) return false; if (r > u0) u0 = r; } else { if (r < u0) return false; if (r < u1) u1 = r; }
  }
  return u0 < u1;
}
// lado da linha-guia: a borda vertical do cartão do lado em que o ponto passa mais tempo
export const sideOf = (box, dots) => (dots.length && dots.reduce((a, d) => a + d[0], 0) / dots.length < (box[0] + box[2]) / 2 ? 'esquerda' : 'direita');
export const attachOf = (box, side) => [side === 'esquerda' ? box[0] : box[2], (box[1] + box[3]) / 2];

// samples: { code: [{ t, o, dot, do }] }; reserved: [{ t0, t1, rect }] → { code: { slot, box, side } }
export function chooseSlots(samples, reserved = []) {
  const evalSlot = (code, s) => {
    const box = boxOf(s), c = CARD_TIMES[code];
    if (reserved.some(z => z.t1 >= c.tin && z.t0 <= c.tout + CARD.recede && hit([box[0] - 8, box[1] - 8, box[2] + 8, box[3] + 8], z.rect))) return null;
    const pts = (samples[code] || []).filter(r => r.dot && r.do > 0.5 && r.o > 0.05).map(r => r.dot);
    if (!pts.length) return { box, cover: 0, cross: 0, len: 0, side: 'esquerda' };
    const side = sideOf(box, pts), a = attachOf(box, side);
    const cover = pts.filter(p => inside(p, box, 56)).length / pts.length;
    const cross = pts.filter(p => crosses(a, p, box)).length / pts.length;
    const len = pts.reduce((acc, p) => acc + Math.hypot(p[0] - a[0], p[1] - a[1]), 0) / pts.length;
    return { box, cover, cross, len, side };
  };
  const out = {};
  const acts = [...new Set(SERVICES.map(b => b.act))];
  for (const act of acts) {
    const codes = SERVICES.filter(b => b.act === act).map(b => b.code);
    // a pilha: a mesma posição para o ato inteiro, se em todos os cartões ela fica longe do ponto e a linha não a cruza
    let best = null;
    for (const s of SLOTS) {
      const ev = codes.map(c => evalSlot(c, s));
      if (ev.some(e => !e || e.cover > 0.05 || e.cross > 0.1)) continue;
      const len = ev.reduce((a, e) => a + e.len, 0);
      if (!best || len < best.len - 1e-6) best = { s, ev, len };
    }
    codes.forEach((c, k) => {
      if (best) { out[c] = { slot: best.s.id, box: best.ev[k].box, side: best.ev[k].side }; return; }
      // sem posição comum: cada cartão na melhor posição própria
      let pick = null;
      for (const s of SLOTS) {
        const e = evalSlot(c, s); if (!e) continue;
        const score = 1000 * e.cover + 300 * e.cross + e.len / 100;
        if (!pick || score < pick.score - 1e-9) pick = { s, e, score };
      }
      const e = pick ? pick.e : { box: boxOf(SLOTS[0]), side: 'esquerda' };
      out[c] = { slot: pick ? pick.s.id : SLOTS[0].id, box: e.box, side: e.side };
    });
  }
  return out;
}

// Contrato do kit: createHud(root, extra) → { track(s, project) }. Nada é desenhado na camada 3D.
export function createHud(root, extra = {}) {
  const el = root.querySelector('#hud');
  const anchors = extra.anchors || {};
  const pointOf = (a, s) => (typeof a === 'function' ? a(s) : a);
  // pontos dos cartões ativos em s: { code, o, dot | null, do }
  function track(s, project) {
    const out = [];
    for (const b of SERVICES) {
      if (!cardActive(b.code, s.t)) continue;
      const p = anchors[b.code] && pointOf(anchors[b.code], s);
      const q = p ? project(p[0], p[1], p[2]) : null;
      const vis = q && q.visible && q.x >= 0 && q.x <= W && q.y >= 0 && q.y <= H;
      const edge = vis ? Math.min(q.x, W - q.x, q.y, H - q.y) : 0;
      out.push({ code: b.code, o: cardOpacity(b.code, s.t), dot: vis ? [q.x, q.y] : null, do: vis ? smooth(range(edge, 24, 90)) : 0 });
    }
    return out;
  }
  // ponto 3D qualquer (anéis do clímax): { x, y, visible } ou a âncora de um serviço
  const anchorOf = (code, s) => (anchors[code] ? pointOf(anchors[code], s) : null);
  return { el, extra, ready: Promise.resolve(), track, anchorOf, update() {} };
}
