// node tools/probe_collider.cjs <mod.js> <fn> <out.json> [args-json] [step]
// Mede um modelo (mapa de alturas topo/fundo em coordenadas locais) para o teste de trajetória da câmera.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'hf');
const [mod, fn, out, args = '[]', step = '2'] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await b.newPage(); page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(`http://localhost:${srv.address().port}/collider-probe.html?mod=${mod}&fn=${fn}&args=${encodeURIComponent(args)}&step=${step}`);
  await page.waitForFunction(() => window.__probe, null, { timeout: 60000 });
  const r = await page.evaluate(() => window.__probe);
  fs.writeFileSync(out, JSON.stringify(r)); console.log(out, 'min', r.min, 'max', r.max, `${r.xs.length}×${r.zs.length}`);
  await b.close(); srv.close();
});
