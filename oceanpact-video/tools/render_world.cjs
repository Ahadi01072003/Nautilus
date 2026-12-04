// node tools/render_world.cjs <outDir> <startFrame> <endFrame> <fps> [final]
// Renderiza a camada 3D + HUD (index-3d.html) quadro a quadro, disparando hf-seek como o HyperFrames.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'hf');
const [out, f0, f1, fps, q] = [process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5], process.argv[6]];
const final = q === 'final';
const READY_KEY = process.env.READY_KEY || 'estaleiro-world';
const READY_TIMEOUT = +(process.env.READY_TIMEOUT || 900000);
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, async () => {
  const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text()); });
  await page.addInitScript((fin) => { window.__hyperframes = { getVariables: () => ({ quality: fin ? 'final' : 'preview' }) }; }, final);
  const t0 = Date.now();
  const qs = [process.env.AO === '0' ? 'ao=0' : '', process.env.CROSSING === '0' ? 'crossing=0' : ''].filter(Boolean).join('&');
  await page.goto(`http://localhost:${port}/index-3d.html${qs ? '?' + qs : ''}`, { waitUntil: 'load', timeout: 600000 });   // AO=0: sem oclusão; CROSSING=0: sem o passe de travessia (comparações)
  await page.waitForFunction((k) => window.__hf?.buildReady?.[k], READY_KEY, { timeout: READY_TIMEOUT });
  await page.evaluate((k) => window.__hf.buildReady[k], READY_KEY);
  const info = await page.evaluate(() => window.__renderInfo || {});
  console.log(`[${f0}-${f1}] setup ${((Date.now() - t0) / 1000).toFixed(1)} s · ${info.quality} · escala ${info.scale} (${info.width}×${info.height}), oclusão ${info.ao ? 'ligada' : 'desligada'}, travessia ${info.crossing ? 'ligada' : 'desligada'}`);
  const ts = Date.now();
  // INTERLEAVE=1: primeiro os quadros pares (uma versão de 30 fps completa sai na metade do tempo), depois os ímpares
  const order = []; if (process.env.INTERLEAVE) { for (let f = f0; f < f1; f++) if (f % 2 === 0) order.push(f); for (let f = f0; f < f1; f++) if (f % 2 === 1) order.push(f); } else for (let f = f0; f < f1; f++) order.push(f);
  for (const f of order) {
    const name = path.join(out, `f${String(f).padStart(5, '0')}.jpg`);
    if (fs.existsSync(name)) continue; // retoma de onde parou
    await page.evaluate(async (time) => { let p; window.dispatchEvent(new CustomEvent('hf-seek', { detail: { time, waitUntil: (q) => { p = q; } } })); await p; }, f / fps);
    await page.screenshot({ path: name, type: 'jpeg', quality: 93 });
    if ((f - f0) % 30 === 0) console.log(`[${f0}-${f1}] quadro ${f} · ${((Date.now() - ts) / 1000 / (f - f0 + 1)).toFixed(2)} s/quadro`);
  }
  console.log(`[${f0}-${f1}] pronto em ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  await b.close(); srv.close();
});
