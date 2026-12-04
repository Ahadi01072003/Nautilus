// node tools/test_xray_world.cjs — corte de seção no navio (xray.js, v2): um plano ciano anda da proa para a popa e a meia-casca
// próxima (bombordo, lado do cais) se desfaz em linhas; a metade de lá continua real e o interior aparece no trecho já cortado.
// Camadas por malha do navio: real (trecho ainda não varrido), cópia "longe" (varrido, metade de lá) e gêmeo de linhas (varrido,
// metade próxima). Sonda 1: xrayDemo(tex) — Parcel + interior + objeto "de fora" com o mesmo material de kit do casco.
// Sonda 2: o mundo inteiro (index-3d.html) — o céu, a névoa e o fundo não escurecem no corte (cais, céu e água seguem em cena).
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const EARLY = rel('section', 1.25), MID = rel('section', 1.5);
const T = [rel('s3.4', 3), rel('section', 0.075), EARLY, MID, rel('section', 2.925), rel('s1.3', 2), rel('s6.4', 1), rel('s2.3', 0.2), rel('s2.3', 1.5), rel('s2.4', 1)];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'xray.js', 'xrayDemo', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 400000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const g = (t) => S[t] || {};
const a = g(MID);

ok(T.every(t => g(t).shaderErrors === 0), `shaders compilam com os planos do corte ativos (${T.map(t => g(t).shaderErrors).join(',')})`);
ok(a.shipMeshes > 5 && a.shipWithPlane === a.shipMeshes, `todo material real do navio carrega o plano "ainda não varrido" (${a.shipWithPlane}/${a.shipMeshes})`);
ok(a.multiMat >= 1 && a.multiMatWithPlane === a.multiMat, `malhas com vários materiais (casco: costado + bota) também cortadas (${a.multiMatWithPlane}/${a.multiMat})`);
ok(a.farCopies === a.shipMeshes && a.farWithPlanes === a.farCopies, `uma cópia "metade de lá" por malha, camadas do costado inclusive, com os planos varrido + longe (${a.farWithPlanes}/${a.farCopies}/${a.shipMeshes})`);
ok(a.edgeSegments > 1000 && a.edgesClipped === true, `arestas "desenho técnico" em ciano só na meia-casca próxima varrida (${a.edgeSegments} segmentos)`);
ok(a.foreignHasPlane === false && a.sharedOutside === 0, 'o corte é só do navio: objeto de fora com o mesmo material de kit não é cortado');
ok(a.noTwin >= 1 && a.twins === a.shipMeshes - a.noTwin && a.twinsNear === a.twins && a.instanced > 0 && a.instTwins === a.instanced, `um gêmeo de linhas por malha (só metade próxima), instanciadas inclusive; película do costado (uma malha com todas as camadas) sem gêmeo (${a.twins}/${a.shipMeshes} − ${a.noTwin}; ${a.instTwins}/${a.instanced})`);
ok(a.skipMeshes >= 1 && a.skipWithPlane === 0 && a.skipTwins === 0, `subárvore marcada xraySkip fica sempre real: sem plano, sem gêmeo, sem cópia (${a.skipWithPlane}/${a.skipMeshes}, ${a.skipTwins})`);
ok(a.interiorDrawables > 100 && a.interiorWithSwept === a.interiorDrawables && a.interiorWithNear === 0, `interior inteiro cortado só pela varredura, nunca pela linha de centro (${a.interiorWithSwept}/${a.interiorDrawables}, ${a.interiorWithNear} com o plano de bombordo)`);
ok(a.nightClones >= 2 && a.navMapped === true, 'materiais noturnos e luzes de navegação nas duas cópias (real e metade de lá)');

// regiões: quem desenha cada ponto (coordenadas locais do navio) — proa/popa × bombordo (perto)/boreste (longe)
const R = (t, k) => (g(t).regions || {})[k] || {};
const is = (r, want) => ['real', 'far', 'twin', 'inner'].every(k => !!r[k] === !!want[k]);
ok(['bowNear', 'bowFar', 'sternNear', 'sternFar'].every(k => is(R(rel('s3.4', 3), k), { real: 1 })), 'antes do corte: casco todo real, sem linhas, sem interior');
ok(is(R(EARLY, 'bowNear'), { twin: 1, inner: 1 }) && is(R(EARLY, 'bowFar'), { far: 1, inner: 1 }) && is(R(EARLY, 'sternNear'), { real: 1 }) && is(R(EARLY, 'sternFar'), { real: 1 }),
  `varredura pela proa primeiro: proa em corte (linhas perto, real longe, interior), popa ainda inteira (${JSON.stringify(g(EARLY).regions)})`);
ok(['bowNear', 'sternNear'].every(k => is(R(rel('s1.3', 2), k), { twin: 1, inner: 1 })) && ['bowFar', 'sternFar'].every(k => is(R(rel('s1.3', 2), k), { far: 1, inner: 1 })), 'corte aberto (1.3): meia-casca próxima em linhas, a de lá real, interior em todo o comprimento');
ok(['bowNear', 'bowFar', 'sternNear', 'sternFar'].every(k => is(R(rel('s2.4', 1), k), { real: 1 })), 'depois do 2.3: casco todo real de novo');
ok(T.every(t => { const r = g(t).regions || {}; return Object.values(r).every(v => (v.real ? 1 : 0) + (v.far ? 1 : 0) + (v.twin ? 1 : 0) === 1); }), 'cada ponto do casco desenhado por exatamente uma camada (sem buraco, sem casca dupla)');

ok([rel('s3.4', 3), rel('section', 0.075), rel('s2.3', 1.5), rel('s2.4', 1)].every(t => g(t).twinsVisible === false) && [MID, rel('s1.3', 2), rel('s6.4', 1), rel('s2.3', 0.2)].every(t => g(t).twinsVisible === true), 'linhas e cópias só enquanto o corte está aberto');
ok(g(rel('s3.4', 3)).realCut >= 1e3 && g(rel('s1.3', 2)).realCut <= -49 && Math.abs(g(MID).realCut) < 49, `planos seguem s.hullCut no eixo do navio (${g(rel('s3.4', 3)).realCut}, ${g(MID).realCut}, ${g(rel('s1.3', 2)).realCut})`);
ok(g(MID).band > 0.5 && g(rel('s2.3', 0.2)).band > 0.5 && [rel('s3.4', 3), rel('s1.3', 2), rel('s6.4', 1), rel('s2.4', 1)].every(t => g(t).band === 0), `plano ciano só com a frente sobre o casco (${T.map(t => g(t).band).join(',')})`);
ok(T.every(t => g(t).dim <= 0.25) && g(rel('s1.3', 2)).dim > 0 && g(rel('s3.4', 3)).dim === 0, `ambiente quase não escurece no corte: dim ≤ 0,25 (${T.map(t => g(t).dim).join(',')})`);

// ---------------- sonda 2: mundo inteiro, céu e fundo ----------------
const ROOT = path.join(__dirname, '..', 'hf');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
srv.listen(0, async () => {
  let W = { error: 'sem resultado' };
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await b.newPage({ viewport: { width: 640, height: 360 } });
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(`http://localhost:${srv.address().port}/index-3d.html`, { waitUntil: 'load', timeout: 600000 });
    await page.waitForFunction(() => window.__hf?.buildReady?.['estaleiro-world'], null, { timeout: 900000 });
    await page.evaluate(() => window.__hf.buildReady['estaleiro-world']);
    W = await page.evaluate(async (ts) => {
      const { stateAt } = await import('./assets/world/director.js');
      const w = window.__world, sc = w.scene, sky = sc.children.find(o => o.material?.uniforms?.top && o.material.uniforms.hor);
      const snap = () => ({ bg: sc.background ? '#' + sc.background.getHexString() : null, sky: !!sky?.visible, top: sky.material.uniforms.top.value.getHexString(), hor: sky.material.uniforms.hor.value.getHexString(), fog: sc.fog.color.getHexString(), env: sc.environmentIntensity });
      const out = {};
      for (const t of ts) { const s = stateAt(t); w.update({ ...s, xray: 0 }); const ref = snap(); w.update(s); out[t] = { xray: s.xray, wet: s.wet, cur: snap(), ref }; }
      return out;
    }, [rel('s3.4', 3), MID, rel('s1.2', 2), rel('s6.2', 1.5), rel('s6.4', 1)]);
    W.errs = errs;
  } catch (e) { W = { error: e.message }; }
  await b.close(); srv.close();
  const E = Object.entries(W).filter(([k]) => !['errs', 'error'].includes(k));
  ok(!W.error && E.length === 5 && !(W.errs || []).length, `mundo monta e o corte roda sem erro ${W.error || (W.errs || []).slice(0, 2).join(' | ')}`);
  ok(E.length && E.every(([, v]) => v.wet > 0 || (v.cur.bg === null && v.cur.sky)), `céu nunca trocado por fundo escuro fora do mergulho (${E.map(([t, v]) => `${(+t).toFixed(1)}:${v.cur.bg ?? 'céu'}`).join(' ')})`);
  ok(E.length && E.every(([, v]) => v.cur.top === v.ref.top && v.cur.hor === v.ref.hor && v.cur.fog === v.ref.fog), `cor do céu e da névoa iguais com e sem corte (${E.map(([, v]) => `${v.cur.top}/${v.ref.top}`).join(' ')})`);
  ok(E.length && E.every(([, v]) => v.cur.env >= 0.75 * v.ref.env - 1e-6), `luz ambiente cai no máximo 25% no corte (${E.map(([, v]) => (v.cur.env / v.ref.env).toFixed(2)).join(' ')})`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
});
