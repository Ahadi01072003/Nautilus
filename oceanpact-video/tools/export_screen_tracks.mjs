// node tools/export_screen_tracks.mjs → hf/assets/tracks.json
// Trilhas de tela (1920×1080) dos cartões de serviço e dos anéis de sonar (spec v2 §6.4, Task 17), com a mesma câmera do
// diretor: monta a cena no navegador (index-3d.html, sem desenhar quadros), projeta a âncora 3D de cada serviço a cada 0,1 s
// (window.__cardTrack) e escolhe a posição de cada cartão (hud.js › chooseSlots: longe do ponto, fora das áreas reservadas
// de timeline.json › reserved — frases e capítulo —, a mesma no ato inteiro quando possível).
//   • cards[code] = [{ t, o, box [x0, y0, x1, y1], dot [x, y] | null, do }] — o = opacidade do cartão (curva da composição),
//     do = opacidade do ponto (some perto da borda);
//   • cardTimes[code] = { tin, tout, stack, slot, side } — entrada, recuo, se recua por causa do próximo (pilha), posição e
//     borda do cartão de onde sai a linha-guia;
//   • rings = [{ t, x, y, code, kind, r, end, path [[t, x, y]] }] — um anel por serviço (na entrada do cartão, se o ponto está
//     na tela), um por anel do clímax (RINGS do diretor) e um por evento de destaque; path = centro projetado a cada 0,1 s
//     até o fim do anel (o anel acompanha o ponto 3D com a câmera em movimento);
//   • layerCheck = [{ t, hud }] — pelo caminho do render (hf-seek), quantos elementos a camada 3D desenha no #hud (0).
// Lido por tools/test_cards_reserved.mjs, tools/motion_cards.py (composições cards e sonar) e tools/make_audio.py (pan).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { CARD_TIMES, RING_EVENTS, RING, chooseSlots } from '../hf/assets/world/hud.js';
import { TRANSITIONS } from '../hf/assets/world/timeline.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..', 'hf');
const OUT = path.join(ROOT, 'assets', 'tracks.json');
const TLJ = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'timeline.json'), 'utf8'));
const STEP = 0.1, READY_KEY = 'estaleiro-world', W = 1920, H = 1080;
const LAYER_CHECK = [22, 46, 79, 88, 110.5, 126];   // meio de beats com cartão ativo
const r1 = (v) => +v.toFixed(1), r3 = (v) => +v.toFixed(3);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
await new Promise(r => srv.listen(0, r));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await b.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.addInitScript(() => { window.__hyperframes = { getVariables: () => ({ quality: 'preview' }) }; });
  const t0 = Date.now();
  await page.goto(`http://localhost:${srv.address().port}/index-3d.html`, { waitUntil: 'load', timeout: 600000 });
  await page.waitForFunction((k) => window.__hf?.buildReady?.[k], READY_KEY, { timeout: 900000 });
  await page.evaluate((k) => window.__hf.buildReady[k], READY_KEY);

  // 1) pontos dos cartões ativos, na grade de 0,1 s
  const span = Object.values(CARD_TIMES).map(c => [c.tin, c.tout + 0.65]);
  const grid = [...new Set(span.flatMap(([a, z]) => { const out = []; for (let i = Math.ceil((a - 0.05) / STEP); i * STEP <= z; i++) out.push(r3(i * STEP)); return out; }))].sort((x, y) => x - y);
  const raw = await page.evaluate((ts) => {
    const out = {};
    for (const t of ts) for (const r of window.__cardTrack(t)) (out[r.code] ||= []).push({ t, o: +r.o.toFixed(4), dot: r.dot && r.dot.map(v => +v.toFixed(1)), do: +r.do.toFixed(3) });
    return out;
  }, grid);

  // 2) posição de cada cartão (fora das áreas reservadas ativas e longe do ponto)
  const reserved = (TLJ.reserved || []).map(z => ({ t0: z.t0, t1: z.t1, rect: z.rect, id: z.id }));
  const slots = chooseSlots(raw, reserved);
  const cards = {}, cardTimes = {};
  for (const [code, c] of Object.entries(CARD_TIMES)) {
    const s = slots[code];
    cards[code] = (raw[code] || []).map(r => ({ t: r.t, o: r.o, box: s.box.map(r1), dot: r.dot, do: r.do }));
    cardTimes[code] = { tin: c.tin, tout: c.tout, stack: c.stack, slot: s.slot, side: s.side };
  }

  // 3) anéis: centro projetado no nascimento e a cada 0,1 s até o fim (corte de uma transição ou 2,1 s).
  //    • serviço: nasce na entrada do cartão; se o ponto ainda não está na tela (câmera chegando), nasce no primeiro instante
  //      em que ele aparece, até 1,5 s depois (e meio segundo antes do recuo);
  //    • destaque: só se o ponto está na tela no instante do evento;
  //    • clímax: nasce na batida da música mesmo que o ponto esteja entrando no quadro (o anel acompanha o ponto 3D); fica
  //      de fora só se o ponto não aparece na tela durante toda a vida do anel.
  const rings = await page.evaluate(({ evs, step, W, H, life, trs }) => {
    const on = (q) => q && q.visible && q.x >= 0 && q.x <= W && q.y >= 0 && q.y <= H;
    const endOf = (t) => { const tr = trs.find(x => x.cut > t && x.t0 < t + life); return +(tr ? tr.cut : t + life).toFixed(3); };
    const out = [];
    for (const e of evs) {
      const at = (t) => window.__projectAt(t, e.anchor || e.code);
      let t0 = e.t, q = at(t0);
      if (!on(q) && e.kind === 'servico') {
        for (let j = 1; j <= 15 && e.t + j * step <= e.tout - 0.5 + 1e-6; j++) { const t = +(e.t + j * step).toFixed(3), p = at(t); if (on(p)) { t0 = t; q = p; break; } }
      }
      if (!on(q) && e.kind !== 'climax') continue;
      if (!q || !q.front) continue;
      // fora do quadro (à frente da câmera) a projeção vale até uma tela de distância; perto do plano da lente ela explode
      const clampXY = (p) => [Math.min(2 * W, Math.max(-W, p.x)), Math.min(2 * H, Math.max(-H, p.y))];
      const end = endOf(t0), path = [];
      let last = clampXY(q), seen = on(q);
      for (let j = 0; t0 + j * step <= end + 1e-6; j++) {
        const t = +(t0 + j * step).toFixed(3), p = j ? at(t) : q;
        if (p && p.front) last = clampXY(p);
        seen = seen || on(p);
        path.push([t, +last[0].toFixed(1), +last[1].toFixed(1)]);
      }
      if (!seen) continue;
      out.push({ t: t0, x: +path[0][1].toFixed(1), y: +path[0][2].toFixed(1), code: e.code, kind: e.kind, r: e.r, end, path });
    }
    return out;
  }, { evs: RING_EVENTS.map(e => ({ ...e, tout: CARD_TIMES[e.code]?.tout ?? 1e9 })), step: STEP, W, H, life: RING.life, trs: TRANSITIONS.map(x => ({ t0: x.t0, cut: x.cut })) });
  const lost = RING_EVENTS.filter(e => !rings.some(r => r.code === e.code && r.kind === e.kind && r.t >= e.t - 1e-6 && r.t <= e.t + 1.5)).map(e => `${e.kind} ${e.code}@${e.t}`);
  if (lost.length) console.log(`anéis sem o ponto na tela (ficam de fora): ${lost.join(', ')}`);

  // 4) conferência pelo caminho do render: a camada 3D não desenha nada no #hud
  const layerCheck = await page.evaluate(async (ts) => {
    const out = [];
    for (const t of ts) {
      let p; window.dispatchEvent(new CustomEvent('hf-seek', { detail: { time: t, waitUntil: (q) => { p = q; } } })); await p;
      out.push({ t, hud: document.querySelectorAll('#hud *').length });
    }
    return out;
  }, LAYER_CHECK);

  fs.writeFileSync(OUT, JSON.stringify({ note: 'cartões de serviço e anéis de sonar projetados (1920×1080) por tempo do vídeo; amostras a cada step s', step: STEP, cards, cardTimes, rings, layerCheck }));
  const n = Object.values(cards).reduce((a, l) => a + l.length, 0);
  console.log(`tracks.json: ${Object.keys(cards).length} cartões (${n} amostras), ${rings.length} anéis, posições ${[...new Set(Object.values(cardTimes).map(c => c.slot))].join('/')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
} finally { await b.close(); srv.close(); }
