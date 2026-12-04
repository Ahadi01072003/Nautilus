// node tools/test_quayside.cjs — serviços de cais (3.1–3.4): cada fluxo aparece no seu beat, os quatro juntos no 3.3,
// a contenção acompanha o diesel, o medidor gira, os quatro checks da energia de terra (tensão, frequência, aterramento,
// conexão) acendem um a um e as chaminés param no último, voltando na saída. v2 Task 8: caminhão, mangotes, hidrômetro e
// quadro de terra de peças fechadas e arredondadas (sem BoxGeometry de quina viva, openEdges === 0) e a estação das 10
// lixeiras (bins.js) no lugar das caçambas.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const CK = [0.5, 0.9, 1.3, 1.7].map(d => rel('s3.4', d));
const T = [rel('dock', 5.778), rel('s3.1', 2.25), rel('s3.2', 1.75), rel('s3.2', 2.333), rel('s3.4'), ...CK, rel('s3.4', 2), rel('s3.4', 3.6), rel('s3.3', 3.6), rel('s1.3', 2), rel('climax', 4.75), rel('undock', 1.433), rel('depart', 1.433)];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'quayside.js', 'quayside', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 300000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const on = (t) => S[t] ? Object.entries(S[t].flows).filter(([, v]) => v).map(([k]) => k).sort().join(',') : '?';
ok(on(rel('dock', 5.778)) === '', `atracação: nenhum fluxo ainda (${on(rel('dock', 5.778))})`);
ok(on(rel('s3.1', 2.25)) === 'diesel', `3.1: só o diesel (${on(rel('s3.1', 2.25))})`);
ok(on(rel('s3.2', 1.75)) === 'diesel,water', `3.2: água entra, diesel segue (${on(rel('s3.2', 1.75))})`);
ok(on(rel('s3.4', 2)) === 'diesel,power,water', `3.4: energia entra (${on(rel('s3.4', 2))})`);
ok(on(rel('s3.3', 3.6)) === 'diesel,power,waste,water', `3.3: os quatro fluxos juntos (${on(rel('s3.3', 3.6))})`);
ok(on(rel('s1.3', 2)) === '', `Por dentro: fluxos do cais apagados (${on(rel('s1.3', 2))})`);
ok(on(rel('climax', 4.75)) === 'power,waste,water', `clímax: água, energia e resíduos; diesel parado (${on(rel('climax', 4.75))})`);
ok(S[rel('s3.1', 2.25)]?.containment && !S[rel('dock', 5.778)]?.containment && !S[rel('climax', 4.75)]?.containment, 'contenção e kit de emergência só com o diesel');
ok(S[rel('s3.1', 2.25)]?.hoses.diesel > 0.99 && S[rel('s1.3', 2)]?.hoses.diesel < 0.01 && S[rel('s1.3', 2)]?.hoses.water > 0.99 && S[rel('s1.3', 2)]?.hoses.power > 0.99, 'mangote de diesel solto depois do abastecimento; água e energia seguem conectadas');
ok(S[rel('dock', 5.778)]?.hoses && Object.values(S[rel('dock', 5.778)].hoses).every(v => v < 0.01) && Object.values(S[rel('depart', 1.433)]?.hoses || { x: 1 }).every(v => v < 0.01), 'nada conectado antes da atracação e na saída');
ok(S[rel('s3.2', 1.75)]?.meter !== S[rel('s3.2', 2.333)]?.meter && typeof S[rel('s3.2', 2.333)]?.meter === 'number', `medidor de água gira (${S[rel('s3.2', 1.75)]?.meter} → ${S[rel('s3.2', 2.333)]?.meter})`);
ok(S[rel('s3.4')]?.smoke && S[rel('s3.4', 2)] && !S[rel('s3.4', 2)].smoke && !S[rel('s1.3', 2)].smoke && S[rel('undock', 1.433)] && !S[rel('undock', 1.433)].smoke && S[rel('depart', 1.433)]?.smoke, 'chaminés soltam fumaça até a energia de terra, param (também no recolhimento da barreira) e voltam na partida do motor');
// quatro checks da energia de terra: acendem um a um; as chaminés só param com o quarto
const ck = [rel('s3.4'), ...CK, rel('s3.4', 3.6)].map(t => S[t]?.checks);
ok(JSON.stringify(ck) === '[0,1,2,3,4,4]', `checks da energia acendem um a um: tensão, frequência, aterramento, conexão (${ck.join(' → ')})`);
ok(S[CK[2]]?.smoke === true && S[CK[3]]?.smoke === false, `chaminés param no quarto check (3 checks: fumaça ${S[CK[2]]?.smoke}; 4 checks: ${S[CK[3]]?.smoke})`);
ok(S[rel('s3.3', 3.6)]?.bins === 10, `estação com as 10 lixeiras no lugar das caçambas (${S[rel('s3.3', 3.6)]?.bins})`);

// peças: navegador monta o módulo e inspeciona a geometria
const fs = require('fs'), http = require('http');
const HF = path.join(__dirname, '..', 'hf');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.css': 'text/css', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf' };
const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/__quayside.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
  const p = path.join(HF, decodeURIComponent(u));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
srv.listen(0, async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(`http://localhost:${srv.address().port}/__quayside.html`);
  const r = await page.evaluate(async (t) => {
    try {
      const Q = await import('./assets/world/quayside.js'), D = await import('./assets/world/director.js');
      const { openEdges } = await import('./assets/world/integrity.js');
      const M = Q.quayside({}, {}); M.update(D.stateAt(t)); M.group.updateMatrixWorld(true);
      const boxes = [], open = [], flat = [];
      M.group.traverse(m => {
        if (!m.isMesh) return;
        const ty = m.geometry.type, path = []; for (let o = m; o && o !== M.group; o = o.parent) if (o.name) { path.push(o.name); }
        const who = path.reverse().join('/') || ty;
        if (ty === 'BoxGeometry' || ty === 'ExtrudeGeometry') boxes.push(`${who}:${ty}`);
        if (['PlaneGeometry', 'CircleGeometry', 'ShapeGeometry'].includes(ty) && !m.userData.open) flat.push(`${who}:${ty}`);
        if (!m.userData.open) { const n = openEdges(m); if (n > 0) open.push(`${who}:${ty}:${n}`); }
      });
      const names = ['caminhao-tanque', 'mangote-diesel', 'mangote-agua', 'hidrometro', 'quadro-terra', 'coletaSeletiva'].filter(n => !M.group.getObjectByName(n));
      return { boxes: [...new Set(boxes)], open, flat: [...new Set(flat)], missing: names };
    } catch (e) { return { err: e.message + '\n' + e.stack }; }
  }, rel('s3.3', 3.6));
  await b.close(); srv.close();
  ok(!r.err && errs.length === 0, `quayside.js monta no navegador${r.err ? ` (${r.err.slice(0, 300)})` : errs.length ? ` (${errs[0]})` : ''}`);
  if (!r.err) {
    ok(r.missing.length === 0, `caminhão-tanque, mangotes, hidrômetro, quadro de terra e estação de coleta nomeados${r.missing.length ? ` (faltam ${r.missing.join(', ')})` : ''}`);
    ok(r.boxes.length === 0, `sem caixas de quina viva (BoxGeometry/ExtrudeGeometry)${r.boxes.length ? ` (${r.boxes.length}: ${r.boxes.slice(0, 6).join(', ')})` : ''}`);
    ok(r.flat.length === 0, `placas planas marcadas como decalque (userData.open)${r.flat.length ? ` (${r.flat.slice(0, 6).join(', ')})` : ''}`);
    ok(r.open.length === 0, `peças fechadas no portão (openEdges === 0)${r.open.length ? ` (${r.open.length}: ${r.open.slice(0, 6).join(', ')})` : ''}`);
  }
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
});
