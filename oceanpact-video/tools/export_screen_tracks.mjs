// node tools/export_screen_tracks.mjs → hf/assets/tracks.json
// Projeta na tela (1920×1080) as etiquetas 3D do HUD ao longo do vídeo, com a mesma câmera do diretor e o mesmo layout
// do hud.js: monta a cena no navegador (index-3d.html, sem desenhar quadros) e chama window.__hudTrack(t) a cada 0,1 s.
// Para cada serviço: [{ t, o (opacidade), box [x0, y0, x1, y1] do painel, dot [x, y] do ponto, anchor [x, y] da âncora }].
// points: topo projetado de cada zona do clímax em 107,5 s ({ t, x, y, visible }), origem da esfera do corte de 1:48.
// Lido por tools/test_hud_reserved.mjs e pelos motion graphics do HyperFrames (Task 14).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DURATION } from '../hf/assets/world/timeline.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..', 'hf');
const OUT = path.join(ROOT, 'assets', 'tracks.json');
const STEP = 0.1, READY_KEY = 'estaleiro-world';
const RENDER_CHECK = [22, 46, 79, 88, 110.5];   // meio de beats, etiqueta já entrada (sem deslizamento)
const CUT_FROM_T = 107.5;                        // a esfera do corte de 1:48 acende aqui (zonas se recolhendo)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
await new Promise(r => srv.listen(0, r));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.addInitScript(() => { window.__hyperframes = { getVariables: () => ({ quality: 'preview' }) }; });
  const t0 = Date.now();
  await page.goto(`http://localhost:${srv.address().port}/index-3d.html`, { waitUntil: 'load', timeout: 600000 });
  await page.waitForFunction((k) => window.__hf?.buildReady?.[k], READY_KEY, { timeout: 900000 });
  await page.evaluate((k) => window.__hf.buildReady[k], READY_KEY);
  const labels = await page.evaluate(({ step, dur }) => {
    const out = {};
    for (let i = 0; i <= Math.round(dur / step); i++) {
      const t = +(i * step).toFixed(3);
      for (const r of window.__hudTrack(t)) if (r.o > 0) (out[r.code] ||= []).push({ t, o: +r.o.toFixed(4), box: r.box.map(v => +v.toFixed(1)), dot: r.dot.map(v => +v.toFixed(1)), anchor: r.anchor.map(v => +v.toFixed(1)) });
    }
    return out;
  }, { step: STEP, dur: DURATION });
  // pontos do corte por forma de 1:48 (make_overlays.py): topo de cada zona do clímax quando as zonas se recolhem
  const points = await page.evaluate((t) => Object.fromEntries(Object.entries(window.__hudExtra.anchors).filter(([k]) => k.startsWith('zone.'))
    .map(([k, a]) => { const q = window.__projectAt(t, a); return [k, { t, x: +q.x.toFixed(1), y: +q.y.toFixed(1), visible: q.visible && q.x > 96 && q.x < 1824 && q.y > 96 && q.y < 984 }]; })), CUT_FROM_T);
  // conferência pelo caminho do render (hf-seek → quadro desenhado): as caixas do DOM batem com as trilhas?
  const renderCheck = await page.evaluate(async (ts) => {
    const out = [];
    for (const t of ts) {
      let p; window.dispatchEvent(new CustomEvent('hf-seek', { detail: { time: t, waitUntil: (q) => { p = q; } } })); await p;
      const dom = [...document.querySelectorAll('#hud .hl')].filter(w => +w.style.opacity > 0.01).map(w => { const r = w.querySelector('.hl-box').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(v => +v.toFixed(1)); });
      out.push({ t, dom, track: window.__hudTrack(t).filter(r => r.o > 0.01).map(r => r.box.map(v => +v.toFixed(1))) });
    }
    return out;
  }, RENDER_CHECK);
  fs.writeFileSync(OUT, JSON.stringify({ note: 'etiquetas 3D projetadas (1920×1080) por tempo do vídeo; amostras a cada step s', step: STEP, labels, points, renderCheck }));
  console.log(`tracks.json: ${Object.keys(labels).length} etiquetas, ${Object.values(labels).reduce((a, l) => a + l.length, 0)} amostras visíveis (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
} finally { await b.close(); srv.close(); }
