// node tools/test_bins.cjs — estação de coleta seletiva (bins.js, v2 Task 8, spec §9.3):
//   as 10 lixeiras da CONAMA 275 na ordem e com os rótulos exatos; a cor do corpo de cada uma na família da sua cor;
//   folga entre vizinhas ≥ 25% da largura e nenhuma caixa de contorno sobreposta; decalque da frente desenhado (ink > 0);
//   uma só tampa abre (0 → 1) e fecha (→ 0) entre rel('s3.3', 1,5) e rel('s3.3', 4), quando o tripulante deposita o saco;
//   peças fechadas no portão de integridade (openEdges === 0).
const path = require('path'), fs = require('fs'), http = require('http');
const { rel } = require('../hf/assets/world/timeline.js');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const HF = path.join(__dirname, '..', 'hf');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.css': 'text/css', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf' };
const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
const EXPECT = [['papel', 'PAPEL', 'azul'], ['plastico', 'PLÁSTICO', 'vermelho'], ['vidro', 'VIDRO', 'verde'], ['metal', 'METAL', 'amarelo'], ['madeira', 'MADEIRA', 'preto'],
  ['perigoso', 'PERIGOSO', 'laranja'], ['saude', 'SAÚDE', 'branco'], ['radioativo', 'RADIOATIVO', 'roxo'], ['organico', 'ORGÂNICO', 'marrom'], ['naoreciclavel', 'NÃO RECICLÁVEL', 'cinza']];
// famílias de cor em HSL (h em graus, s e l em 0..1), medidas no espaço sRGB do material do corpo
const FAMILY = {
  azul: ({ h, s, l }) => h >= 195 && h <= 245 && s > 0.35 && l > 0.15 && l < 0.65,
  vermelho: ({ h, s, l }) => (h >= 345 || h <= 10) && s > 0.45 && l > 0.2 && l < 0.6,
  verde: ({ h, s, l }) => h >= 90 && h <= 165 && s > 0.3 && l > 0.15 && l < 0.6,
  amarelo: ({ h, s, l }) => h >= 42 && h <= 62 && s > 0.6 && l > 0.4,
  preto: ({ l }) => l < 0.14,
  laranja: ({ h, s, l }) => h >= 16 && h <= 36 && s > 0.6 && l > 0.4 && l < 0.7,
  branco: ({ l }) => l > 0.86,
  roxo: ({ h, s, l }) => h >= 255 && h <= 300 && s > 0.3 && l > 0.2 && l < 0.6,
  marrom: ({ h, s, l }) => h >= 15 && h <= 40 && s > 0.3 && l > 0.12 && l < 0.36,
  cinza: ({ s, l }) => s < 0.1 && l > 0.35 && l < 0.7,
};
const T0 = rel('s3.3', 1.5), T1 = rel('s3.3', 4);

const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/__bins.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
  const p = path.join(HF, decodeURIComponent(u));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
srv.listen(0, async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(`http://localhost:${srv.address().port}/__bins.html`);
  const r = await page.evaluate(async ({ T0, T1 }) => {
    try {
      const THREE = await import('three'), B = await import('./assets/world/bins.js'), D = await import('./assets/world/director.js');
      const { openEdges } = await import('./assets/world/integrity.js');
      if (!Array.isArray(B.WASTE) || typeof B.wasteBins !== 'function') return { err: 'bins.js não exporta WASTE e wasteBins' };
      const out = { waste: B.WASTE.map(w => [w.id, w.label]) };
      const M = B.wasteBins({});
      out.api = ['group', 'update', 'status', 'anchors'].filter(k => M[k] === undefined);
      M.update(D.stateAt(T0 - 2)); M.group.updateMatrixWorld(true);
      const st = M.status(); out.st = st;
      // por lixeira: cor do corpo (sRGB), caixa de contorno no referencial da estação, decalque presente
      const inv = new THREE.Matrix4().copy(M.group.matrixWorld).invert();
      out.bins = st.bins.map(s => {
        const g = M.group.getObjectByName('lixeira-' + s.id);
        if (!g) return { id: s.id, missing: true };
        const body = g.getObjectByName('lixeira-corpo'), mat = Array.isArray(body?.material) ? body.material[0] : body?.material;
        const hsl = {}; mat?.color?.getHSL(hsl, THREE.SRGBColorSpace);
        const box = new THREE.Box3(); g.traverse(m => { if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))); } });
        const dec = g.getObjectByName('lixeira-decalque');
        return { id: s.id, hsl: { h: hsl.h * 360, s: hsl.s, l: hsl.l }, min: box.min.toArray(), max: box.max.toArray(), decal: !!dec?.material?.map };
      });
      // tampas ao longo do depósito; altura do topo da tampa aberta (a dobradiça gira de verdade)
      const lidTop = (id) => { const l = M.group.getObjectByName('lixeira-' + id)?.getObjectByName('lixeira-tampa'); if (!l) return null; const bx = new THREE.Box3().setFromObject(l); return bx.max.y; };
      out.lids = []; out.tops = {}; out.pedal = [];
      for (let t = T0 - 1.5; t <= T1 + 1.0001; t += 0.05) {
        M.update(D.stateAt(t)); M.group.updateMatrixWorld(true); const s = M.status();
        out.lids.push([+(t - T0).toFixed(2), s.bins.map(x => x.lid)]); out.pedal.push([+(t - T0).toFixed(2), s.bins.map(x => x.pedal)]);
        for (const x of s.bins) out.tops[x.id] = Math.max(out.tops[x.id] ?? -1, lidTop(x.id) ?? -1);
      }
      M.update(D.stateAt(T0 - 2)); M.group.updateMatrixWorld(true);
      out.closedTop = Object.fromEntries(st.bins.map(x => [x.id, lidTop(x.id)]));
      // portão de integridade em toda a estação, com uma tampa aberta
      M.update(D.stateAt(T0 + 1.2)); M.group.updateMatrixWorld(true);
      const open = []; M.group.traverse(m => { if (m.isMesh && !m.userData.open) { const n = openEdges(m); if (n > 0) open.push([m.name || m.geometry.type, n]); } });
      out.open = open;
      return out;
    } catch (e) { return { err: e.message + '\n' + e.stack }; }
  }, { T0, T1 });
  await b.close(); srv.close();
  ok(!r.err && errs.length === 0, `bins.js monta sem erro${r.err ? ` (${r.err.slice(0, 400)})` : errs.length ? ` (${errs[0]})` : ''}`);
  if (r.err) { console.log(`\n${fails} FALHA(S)`); process.exit(1); }
  ok(r.api.length === 0, `wasteBins(): { group, update, status, anchors }${r.api.length ? ` (falta ${r.api.join(', ')})` : ''}`);
  ok(JSON.stringify(r.waste) === JSON.stringify(EXPECT.map(([i, l]) => [i, l])), `WASTE: as 10 classes na ordem da CONAMA 275 (${r.waste.map(w => w[1]).join(' · ')})`);
  ok(r.st.bins.length === 10 && r.st.bins.every((x, i) => x.id === EXPECT[i][0] && ['x', 'w', 'lid', 'ink'].every(k => typeof x[k] === 'number')), 'status().bins: 10 entradas { id, x, w, lid, ink } na ordem');
  const missing = r.bins.filter(x => x.missing).map(x => x.id);
  ok(missing.length === 0, `cada lixeira é um grupo "lixeira-<id>"${missing.length ? ` (faltam ${missing.join(', ')})` : ''}`);
  const badColor = r.bins.filter((x, i) => !x.missing && !FAMILY[EXPECT[i][2]](x.hsl)).map((x, i) => `${x.id}: h${x.hsl.h.toFixed(0)} s${x.hsl.s.toFixed(2)} l${x.hsl.l.toFixed(2)}`);
  ok(badColor.length === 0, `corpo de cada lixeira na família da sua cor${badColor.length ? ` (${badColor.join('; ')})` : ''}`);
  const sorted = [...r.bins].filter(x => !x.missing).sort((a, b) => a.min[0] - b.min[0]);
  const gaps = sorted.slice(1).map((x, i) => { const p = sorted[i], w = p.max[0] - p.min[0]; return { a: p.id, b: x.id, gap: x.min[0] - p.max[0], w }; });
  const tight = gaps.filter(g => g.gap < 0.25 * g.w);
  ok(gaps.length === 9 && tight.length === 0, `folga entre vizinhas ≥ 25% da largura (mín ${Math.min(...gaps.map(g => g.gap / g.w)).toFixed(2)}·w${tight.length ? `; ${tight.map(g => `${g.a}|${g.b} ${g.gap.toFixed(3)} m`).join(', ')}` : ''})`);
  const overlap = []; for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) { const A = sorted[i], Bx = sorted[j]; if ([0, 1, 2].every(k => A.min[k] < Bx.max[k] && Bx.min[k] < A.max[k])) overlap.push(`${A.id}|${Bx.id}`); }
  ok(overlap.length === 0, `nenhuma caixa de contorno se sobrepõe${overlap.length ? ` (${overlap.join(', ')})` : ''}`);
  const w = sorted.map(x => x.max[0] - x.min[0]), hgt = sorted.map(x => x.max[1] - x.min[1]);
  ok(w.every(v => v > 0.5 && v < 0.85) && hgt.every(v => v > 0.95 && v < 1.3), `contentor de 240 L: ~0,6 m de largura, ~1,1 m de altura (${w[0]?.toFixed(2)} × ${hgt[0]?.toFixed(2)})`);
  const noInk = r.st.bins.filter(x => !(x.ink > 0)).map(x => x.id), noDecal = r.bins.filter(x => !x.decal).map(x => x.id);
  ok(noInk.length === 0 && noDecal.length === 0, `decalque da frente desenhado em cada lixeira (ink mín ${Math.min(...r.st.bins.map(x => x.ink)).toFixed(3)})${noInk.length + noDecal.length ? ` (${[...noInk, ...noDecal].join(', ')})` : ''}`);
  // tampas
  const lidMax = r.st.bins.map((_, i) => Math.max(...r.lids.map(([, v]) => v[i])));
  const opened = lidMax.map((v, i) => [r.st.bins[i].id, v]).filter(([, v]) => v > 0.01);
  ok(opened.length === 1 && opened[0][1] >= 0.99, `uma só tampa abre por inteiro (${opened.map(([i, v]) => `${i}:${v.toFixed(2)}`).join(', ') || 'nenhuma'})`);
  if (opened.length === 1) {
    const k = r.st.bins.findIndex(x => x.id === opened[0][0]);
    const inWin = r.lids.filter(([dt, v]) => v[k] > 0.001).map(([dt]) => dt);
    ok(inWin.length && Math.min(...inWin) >= 0 && Math.max(...inWin) <= T1 - T0, `tampa só se mexe entre 3.3+1,5 e 3.3+4 s (${inWin.length ? `${(Math.min(...inWin) + 1.5).toFixed(2)}…${(Math.max(...inWin) + 1.5).toFixed(2)}` : '—'})`);
    const id = opened[0][0];
    ok(r.tops[id] - r.closedTop[id] > 0.35, `a tampa gira na dobradiça: topo sobe ${(r.tops[id] - r.closedTop[id]).toFixed(2)} m aberta`);
  }
  // pedal (spec §9.6): a tampa só se mexe com o pé no pedal da mesma lixeira; o pedal desce por inteiro
  const pk = r.st.bins.findIndex(x => x.id === 'plastico');
  const pedMax = Math.max(...r.pedal.map(([, v]) => v[pk])), otherPed = Math.max(...r.pedal.map(([, v]) => Math.max(...v.filter((_, i) => i !== pk))));
  const lidNoPedal = r.lids.filter(([dt, v], j) => v[pk] > 0.001 && !(r.pedal[j][1][pk] > 0.001)).map(([dt]) => dt);
  ok(pedMax > 0.99 && otherPed === 0 && !lidNoPedal.length, `tampa do plástico abre pelo pedal (pedal máx ${pedMax.toFixed(2)}; tampa sem pé: ${lidNoPedal.length ? lidNoPedal.slice(0, 3).join(', ') : 'nunca'})`);
  ok(r.open.length === 0, `estação fechada no portão${r.open.length ? ` (${r.open.slice(0, 8).map(([n, k]) => `${n}:${k}`).join(', ')})` : ''}`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
});
