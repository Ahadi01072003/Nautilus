// node tools/test_brand.cjs — marca v2: Montserrat local, paleta A (verde e ciano) e HDRIs CC0 com licença registrada
const fs = require('fs'), path = require('path'), http = require('http');
const { pathToFileURL } = require('url');
const HF = path.join(__dirname, '..', 'hf');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };

(async () => {
  // 1. os três pesos da Montserrat estão no projeto (nada de fonte remota)
  for (const w of [400, 600, 800]) {
    const f = path.join(HF, 'assets/fonts', `Montserrat-${w}.woff2`);
    ok(fs.existsSync(f) && fs.statSync(f).size > 10 * 1024, `Montserrat-${w}.woff2 existe e tem mais de 10 KB`);
  }
  ok(fs.existsSync(path.join(HF, 'assets/fonts/OFL-Montserrat.txt')), 'licença OFL da Montserrat registrada');

  // 2. paleta e curvas
  let brand = {};
  try { brand = await import(pathToFileURL(path.join(HF, 'assets/world/brand.js')).href); }
  catch (e) { ok(false, 'brand.js importa sem erro: ' + e.message); }
  const B = brand.BRAND || {};
  ok(B.petroleo === '#01425C', 'BRAND.petroleo = #01425C');
  ok(B.deep === '#00222F', 'BRAND.deep = #00222F');
  ok(B.green === '#8fc347', 'BRAND.green = #8fc347');
  ok(B.cyan === '#3fd0e0', 'BRAND.cyan = #3fd0e0');
  ok(B.lime === '#c6f25a', 'BRAND.lime = #c6f25a');
  ok(B.font === 'Montserrat', 'BRAND.font = Montserrat');
  const W = B.word || {};
  ok(W.dur === 0.45 && W.stagger === 0.06 && W.y === 22 && W.blur === 6 && W.ease === 'power3.out' && W.pop === 'back.out(3)', 'BRAND.word = 0,45 s power3.out, 0,06 s, y 22, desfoque 6, back.out(3)');
  ok(B.flows && ['diesel', 'water', 'power', 'waste'].every(k => /^#[0-9a-f]{6}$/i.test(B.flows[k])), 'BRAND.flows tem diesel, água, energia e resíduos');

  // 3. HDRIs: quatro humores, cada arquivo é Radiance de verdade e consta no LICENSES.md com CC0
  const H = brand.HDRI || {};
  const lic = fs.existsSync(path.join(HF, 'assets/tex/LICENSES.md')) ? fs.readFileSync(path.join(HF, 'assets/tex/LICENSES.md'), 'utf8') : '';
  ok(/CC0/.test(lic), 'LICENSES.md declara CC0');
  for (const k of ['dawn', 'day', 'golden', 'dusk']) {
    const rel = H[k] && (typeof H[k] === 'string' ? H[k] : H[k].file);
    const f = rel ? path.join(HF, rel) : '';
    const head = f && fs.existsSync(f) ? fs.readFileSync(f).subarray(0, 10).toString('latin1') : '';
    ok(head.startsWith('#?RADIANCE') || head.startsWith('#?RGBE'), `HDRI.${k} (${rel}) existe e é Radiance`);
    ok(rel && lic.includes(path.basename(rel)), `LICENSES.md cita ${rel && path.basename(rel)}`);
  }

  // 4. no navegador: loadFonts() registra e carrega a Montserrat 800 de verdade (check() sozinho dá true sem a fonte)
  const { chromium } = require('playwright');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2' };
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (u === '/__brand.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><body></body>'); return; }
    const p = path.join(HF, decodeURIComponent(u));
    fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch();
  const page = await b.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(`http://localhost:${srv.address().port}/__brand.html`);
  const r = await page.evaluate(async () => {
    try {
      const m = await import('/assets/world/brand.js');
      await m.loadFonts();
      const faces = [...document.fonts].filter(f => f.family.replace(/["']/g, '') === 'Montserrat');
      const loaded = w => faces.some(f => String(f.weight) === String(w) && f.status === 'loaded');
      const c = document.createElement('canvas').getContext('2d');
      c.font = '800 40px Montserrat, monospace'; const wm = c.measureText('Manutenção OceanPact').width;
      c.font = '800 40px monospace'; const wf = c.measureText('Manutenção OceanPact').width;
      return { check: document.fonts.check('800 40px Montserrat'), l400: loaded(400), l600: loaded(600), l800: loaded(800), differs: Math.abs(wm - wf) > 2 };
    } catch (e) { return { err: e.message }; }
  });
  await b.close(); srv.close();
  ok(!r.err && errs.length === 0, 'loadFonts() roda sem erro no navegador' + (r.err ? ': ' + r.err : errs.length ? ': ' + errs[0] : ''));
  ok(r.check === true, "document.fonts.check('800 40px Montserrat') verdadeiro depois de loadFonts()");
  ok(r.l400 && r.l600 && r.l800, 'FontFace Montserrat 400, 600 e 800 com status loaded');
  ok(r.differs === true, 'o canvas desenha com a Montserrat (largura diferente do fallback)');

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
})();
