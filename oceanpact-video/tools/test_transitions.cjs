// node tools/test_transitions.cjs — transições gráficas v2 (spec v2 §6.4 itens 3 e 4, Review Focus 3; Task 18):
//   • a Maré (composição tide: as 9 ondas do símbolo em camadas com paralaxe) e o Eclipse (composição eclipse: dois
//     semicírculos em gradiente petróleo) fecham 100% da tela no instante `cut` de cada transição de timeline.json, e
//     continuam fechados um quadro de 30 fps antes e depois (o salto da câmera 3D nunca aparece);
//   • 0,4 s antes e depois do corte a tela não está fechada (cobertura parcial; a Maré ainda cobre parte dela) e, no meio do
//     fechamento (entre t0 e o corte) e no meio da abertura (entre o corte e t1), a cobertura está entre 1% e 99%: a forma
//     entra e sai em movimento, nunca por pop;
//   • antes de t0 e depois de t1 nada da transição fica na tela.
// Cobertura = fração dos pixels em que a composição é opaca: o mesmo instante é capturado sobre fundo preto e sobre fundo
// branco, e um pixel conta como coberto só se as duas capturas coincidem (nada do 3D por baixo passaria por ele).
// A composição roda sozinha numa página de teste: o HTML do <template>, o GSAP local e a timeline registrada, no tempo da
// composição (instante absoluto − data-start do host em hf/index.html), com os .clip visíveis só na própria janela.
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const sharp = require('sharp');
const HF = path.join(__dirname, '..', 'hf');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };

const TL = JSON.parse(fs.readFileSync(path.join(HF, 'assets/timeline.json'), 'utf8'));
const TRS = TL.transitions || [];
const idx = fs.existsSync(path.join(HF, 'index.html')) ? fs.readFileSync(path.join(HF, 'index.html'), 'utf8') : '';
const host = (cid) => { const m = idx.match(new RegExp(`<div id="${cid}" data-composition-id="${cid}" data-composition-src="compositions/${cid}\\.html" data-start="([\\d.]+)" data-duration="([\\d.]+)"`)); return m ? { start: +m[1], dur: +m[2] } : null; };
const COMP = { mare: 'tide', eclipse: 'eclipse' };
const FRAME = 1 / 30;

(async () => {
  ok(TRS.length >= 3 && TRS.some(x => x.kind === 'mare') && TRS.filter(x => x.kind === 'eclipse').length >= 2, `timeline.json › transitions com Maré e Eclipses (${TRS.map(x => x.id).join(', ') || 'nenhuma'})`);
  for (const cid of new Set(TRS.map(x => COMP[x.kind]))) {
    const h = host(cid);
    ok(!!h && fs.existsSync(path.join(HF, 'compositions', `${cid}.html`)), `raiz monta a composição ${cid}`);
  }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (u === '/__tr.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><html><head><meta charset="utf-8"><script src="/assets/vendor/gsap.min.js"></script><style>html,body{margin:0;width:1920px;height:1080px;overflow:hidden}#stage{position:absolute;left:0;top:0;width:1920px;height:1080px;overflow:hidden}</style></head><body><div id="stage"></div></body></html>');
      return;
    }
    const p = path.join(HF, decodeURIComponent(u));
    fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch();
  try {
    const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    const loaded = {};
    async function load(cid) {
      await page.goto(`http://localhost:${srv.address().port}/__tr.html`);
      const r = await page.evaluate(async (cid) => {
        const html = await (await fetch(`/compositions/${cid}.html`)).text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const tpl = doc.querySelector('template');
        if (!tpl) return { err: 'sem <template>' };
        const stage = document.getElementById('stage');
        for (const n of [...tpl.content.childNodes]) {
          if (n.nodeName === 'SCRIPT') { const s = document.createElement('script'); s.textContent = n.textContent; stage.appendChild(s); }
          else stage.appendChild(document.importNode(n, true));
        }
        await document.fonts.ready;
        return { ok: !!(window.__timelines && window.__timelines[cid]) };
      }, cid);
      loaded[cid] = r;
      return r;
    }
    async function coverage(cid, local) {
      await page.evaluate((a) => {
        const tl = window.__timelines[a.cid]; tl.pause(); tl.seek(a.local, false);
        for (const el of document.querySelectorAll('#stage .clip[data-start]')) {
          const s = +el.dataset.start, d = +el.dataset.duration;
          el.style.visibility = a.local >= s && a.local < s + d ? 'visible' : 'hidden';
        }
      }, { cid, local });
      const shots = [];
      for (const bg of ['#000000', '#ffffff']) {
        await page.evaluate((bg) => { document.body.style.background = bg; }, bg);
        const png = await page.screenshot({ clip: { x: 0, y: 0, width: 1920, height: 1080 } });
        shots.push(await sharp(png).removeAlpha().raw().toBuffer());
      }
      const [A, B] = shots; let cov = 0;
      for (let i = 0; i < A.length; i += 3) if (Math.abs(A[i] - B[i]) <= 3 && Math.abs(A[i + 1] - B[i + 1]) <= 3 && Math.abs(A[i + 2] - B[i + 2]) <= 3) cov++;
      return cov / (A.length / 3);
    }
    for (const x of TRS) {
      const cid = COMP[x.kind], h = host(cid);
      if (!h) { ok(false, `${x.id}: composição ${cid} montada na raiz`); continue; }
      if (!loaded[cid] || page.__cid !== cid) { const r = await load(cid); page.__cid = cid; ok(r.ok, `${cid}: <template> carrega e registra a timeline${r.err ? ' (' + r.err + ')' : ''}`); if (!r.ok) continue; }
      const at = async (t) => coverage(cid, +(t - h.start).toFixed(4));
      const pc = (v) => (100 * v).toFixed(1) + '%';
      const full = [x.cut - FRAME, x.cut, x.cut + FRAME];
      const cf = []; for (const t of full) cf.push(await at(t));
      ok(cf.every(v => v >= 0.99), `${x.id}: tela fechada (≥ 99%) no corte ${x.cut} s e um quadro antes e depois (${cf.map(pc).join(' · ')})`);
      const far = [await at(x.cut - 0.4), await at(x.cut + 0.4)];
      ok(far.every(v => v < 0.99), `${x.id}: 0,4 s antes e depois do corte a tela não está fechada (${far.map(pc).join(' · ')})`);
      if (x.kind === 'mare') ok(far.every(v => v > 0.01), `${x.id}: a Maré ainda cobre parte da tela 0,4 s antes e depois do corte (${far.map(pc).join(' · ')})`);
      const tm = [(x.t0 + x.cut - FRAME) / 2, (x.cut + FRAME + x.t1) / 2];
      const mid = [await at(tm[0]), await at(tm[1])];
      ok(mid.every(v => v > 0.01 && v < 0.99), `${x.id}: no meio do fechamento (${tm[0].toFixed(2)} s) e da abertura (${tm[1].toFixed(2)} s) a cobertura é parcial: a forma fecha e abre em movimento (${mid.map(pc).join(' · ')})`);
      const out = [await at(x.t0 - 0.03), await at(x.t1 + 0.03)];
      ok(out.every(v => v < 0.01), `${x.id}: nada da transição na tela antes de t0 e depois de t1 (${out.map(pc).join(' · ')})`);
    }
    ok(errs.length === 0, `composições rodam sem erro no navegador (${errs[0] || 'ok'})`);
  } finally { await b.close(); srv.close(); }
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
})();
