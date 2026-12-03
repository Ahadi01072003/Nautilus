// node tools/module_probe.cjs <arquivo.js> <função> <args-json> <tempos-json>
// Monta um módulo 3D isolado (hf/model-view.html), aplica stateAt(t) do diretor em cada tempo e devolve
// o status() do módulo em JSON (uma linha "STATUS <json>"). Base dos testes de comportamento dos módulos.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'hf');
const [mod, fn, args = '[]', times = '[]'] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  const url = `http://localhost:${srv.address().port}/model-view.html?mod=${encodeURIComponent(mod)}&fn=${encodeURIComponent(fn)}&args=${encodeURIComponent(args)}`;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready, null, { timeout: 180000 });
  try { await page.evaluate(() => window.__ready); } catch (e) { console.log('[build error]', e.message); }
  const out = await page.evaluate(async (ts) => {
    const { stateAt } = await import('./assets/world/director.js');
    const o = window.__out; if (!o || typeof o.status !== 'function') return { error: 'módulo sem status()' };
    const res = {}; for (const t of ts) { o.update(stateAt(t)); res[t] = o.status(); } return res;
  }, JSON.parse(times));
  console.log('STATUS ' + JSON.stringify(out));
  await b.close(); srv.close();
});
