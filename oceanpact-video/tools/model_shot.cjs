// node tools/model_shot.cjs <arquivo.js> <função> <saida.png> [args-json] [extra-query]
// Renderiza um modelo isolado (hf/model-view.html) em 4 vistas 2×2. Ex.:
//   node tools/model_shot.cjs vessels.js parcelDosReis /tmp/p.png '["$tex"]'
//   node tools/model_shot.cjs equipment.js crawlerCrane /tmp/c.png '[]' 'set={"slew":0.5}&detail=[10,20,0]&zoom=1.4'
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'hf');
const [mod, fn, out, args = '[]', extra = ''] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text().slice(0, 300)); });
  const url = `http://localhost:${srv.address().port}/model-view.html?mod=${encodeURIComponent(mod)}&fn=${encodeURIComponent(fn)}&args=${encodeURIComponent(args)}${extra ? '&' + extra : ''}`;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  try { await page.evaluate(() => window.__ready); } catch (e) { console.log('[build error]', e.message); }
  const info = await page.evaluate(() => window.__render ? window.__render() : null);
  console.log(JSON.stringify(info));
  await page.screenshot({ path: out });
  await b.close(); srv.close();
});
