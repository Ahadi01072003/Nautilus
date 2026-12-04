// node tools/contact_sheet.cjs <saida.png> <t0> <t1> [fps=6] [câmera] [colunas=8]
// Folha de contato de um processo (spec §9.6, Task 9b): quadros do mundo 3D de t0 a t1 a `fps` quadros por segundo, lado a lado,
// com o instante em cada quadro. Câmera: 'diretor' (padrão, o que o filme mostra) ou "px,py,pz;tx,ty,tz;fov" para acompanhar de
// perto quem trabalha. Sem pós-processo (renderer direto), 480×270 por quadro.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', 'hf');
const [out, t0, t1, fps = 6, cam = 'diretor', cols = 8] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await b.newPage({ viewport: { width: 480, height: 270 } });
    page.on('pageerror', e => console.log('[pageerror]', e.message));
    await page.addInitScript(() => { window.__hyperframes = { getVariables: () => ({ quality: 'preview' }) }; });
    await page.goto(`http://localhost:${srv.address().port}/index-3d.html`, { waitUntil: 'load', timeout: 600000 });
    await page.waitForFunction(() => window.__hf?.buildReady?.['estaleiro-world'], null, { timeout: 900000 });
    await page.evaluate(() => window.__hf.buildReady['estaleiro-world']);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'folha-')), files = [];
    const n = Math.round((+t1 - +t0) * +fps);
    for (let i = 0; i <= n; i++) {
      const t = +t0 + i / +fps;
      const url = await page.evaluate(async ({ t, cam }) => {
        const { stateAt } = await import('./assets/world/director.js');
        const w = window.__world, R = window.__renderer, c = w.camera;
        w.update(stateAt(t));
        if (cam !== 'diretor') { const [p, q, f] = cam.split(';'); c.position.set(...p.split(',').map(Number)); c.lookAt(...q.split(',').map(Number)); c.fov = +(f || 40); c.near = 0.15; c.updateProjectionMatrix(); }
        w.scene.updateMatrixWorld(true); c.updateMatrixWorld();
        R.setRenderTarget(null); R.setSize(480, 270, false); R.render(w.scene, c);
        return R.domElement.toDataURL('image/png');
      }, { t, cam });
      const f = path.join(dir, `${String(i).padStart(4, '0')}_${t.toFixed(2)}.png`); fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); files.push(f);
    }
    // monta a folha com PIL (instante no canto de cada quadro)
    execFileSync('python3', ['-c', `
import sys, os
from PIL import Image, ImageDraw
d, out, cols = sys.argv[1], sys.argv[2], int(sys.argv[3])
fs = sorted(f for f in os.listdir(d) if f.endswith('.png'))
w, h = 480, 270; rows = (len(fs) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * h), (12, 14, 16))
for i, f in enumerate(fs):
    im = Image.open(os.path.join(d, f)).convert('RGB').resize((w, h))
    dr = ImageDraw.Draw(im); t = f.split('_')[1][:-4]
    dr.rectangle([4, 4, 86, 26], fill=(0, 0, 0)); dr.text((10, 9), t + ' s', fill=(143, 195, 71))
    sheet.paste(im, ((i % cols) * w, (i // cols) * h))
sheet.save(out)
`, dir, out, String(cols)]);
    console.log(`folha: ${out} (${files.length} quadros, ${t0}–${t1} s a ${fps} q/s, câmera ${cam})`);
  } catch (e) { console.log('ERRO', e.message); process.exitCode = 1; }
  await b.close(); srv.close();
});
