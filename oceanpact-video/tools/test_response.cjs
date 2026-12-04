// node tools/test_response.cjs — barco de resposta OceanPact e barreira de contenção (response.js, v2 Task 7):
//   barreira com ≥ 40 flutuadores amarelos, saia abaixo da linha d'água, cabo de tensão e conectores, que acompanha as
//   ondas (status().floatY varia, sem pular mais de 0,4 m); barco e barreira fechados (portão de integridade); carretel e
//   rolo de popa no barco; módulo segue o diretor (some antes do cerco, inteiro depois, recolhido na partida).
const path = require('path'), fs = require('fs'), http = require('http');
const { rel } = require('../hf/assets/world/timeline.js');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const HF = path.join(__dirname, '..', 'hf');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.css': 'text/css', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf' };
const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
const T = { before: rel('boom', -0.5), early: rel('boom', 1), mid: rel('boom', 5), full: rel('s3.1', 1), later: rel('s3.3', 2), rec: rel('undock', 1.5), after: rel('depart', 1) };

const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/__response.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
  const p = path.join(HF, decodeURIComponent(u));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
srv.listen(0, async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(`http://localhost:${srv.address().port}/__response.html`);
  const r = await page.evaluate(async (T) => {
    try {
      const R = await import('./assets/world/response.js'), D = await import('./assets/world/director.js');
      const { openEdges } = await import('./assets/world/integrity.js');
      const api = ['responseBoat', 'boomModel', 'response'].filter(k => typeof R[k] !== 'function');
      if (api.length) return { err: `response.js não exporta ${api.join(', ')}` };
      const meshes = (o) => { const out = []; o.updateMatrixWorld(true); o.traverse(m => { if (m.isMesh && !m.userData.open) out.push(m); }); return out; };
      const open = (o) => meshes(o).map(m => [m.name || m.geometry.type, openEdges(m)]).filter(([, n]) => n > 0);
      const out = {};
      // barco isolado
      const boat = R.responseBoat({});
      const bb = new (await import('three')).Box3().setFromObject(boat);
      out.boat = { isGroup: !!boat.isGroup, open: open(boat), size: bb.getSize(new (await import('three')).Vector3()).toArray(), names: [...new Set(meshes(boat).map(m => m.name))] };
      // barreira isolada, inteira
      const bm = R.boomModel();
      out.boomApi = !!bm.group && typeof bm.set === 'function';
      bm.set(1, 0, D.BOOM.pointsAt(1), 3.0);
      out.boomOpen = open(bm.group);
      // módulo no diretor
      const M = R.response({}, {});
      out.modApi = ['group', 'update', 'status', 'anchors'].filter(k => M[k] === undefined);
      out.st = {};
      for (const [k, t] of Object.entries(T)) { M.update(D.stateAt(t)); out.st[k] = M.status(); }
      // flutuadores ao longo do tempo (ondas) com a barreira inteira
      out.fy = []; for (let i = 0; i <= 40; i++) { M.update(D.stateAt(T.full + i * 0.1)); out.fy.push(M.status().floatY); }
      // conectores das pontas contínuos do fim da espera até o time-lapse (§9.6: a ponta não salta do rolo para a água)
      const THREE = await import('three'), conns = []; M.group.traverse(o => { if (o.name === 'conector') conns.push(o); });
      out.connN = conns.length; out.connStep = 0; out.connAt = null; let prev = null;
      for (let t = T.before; t <= D.BOOM_T.fast[0]; t += 1 / 30) {
        M.update(D.stateAt(t)); M.group.updateMatrixWorld(true);
        const cur = conns.map(c => c.getWorldPosition(new THREE.Vector3()));
        if (prev) cur.forEach((p, i) => { const d = p.distanceTo(prev[i]); if (d > out.connStep) { out.connStep = d; out.connAt = t; } });
        prev = cur;
      }
      M.update(D.stateAt(T.full)); out.modOpen = open(M.group);
      return out;
    } catch (e) { return { err: e.message + '\n' + e.stack }; }
  }, T);
  await b.close(); srv.close();
  ok(!r.err && errs.length === 0, `response.js monta sem erro${r.err ? ` (${r.err.slice(0, 400)})` : errs.length ? ` (${errs[0]})` : ''}`);
  if (r.err) { console.log(`\n${fails} FALHA(S)`); process.exit(1); }
  const [L, Hh, W] = r.boat.size;
  ok(r.boat.isGroup && L > 16 && L < 20 && W > 4.5 && W < 7 && Hh > 4, `responseBoat: grupo de ~18 m (${r.boat.size.map(v => v.toFixed(1)).join(' × ')})`);
  ok(r.boat.open.length === 0, `barco fechado: nenhuma aresta aberta${r.boat.open.length ? ` (${r.boat.open.slice(0, 6).map(([n, k]) => `${n}:${k}`).join(', ')})` : ''}`);
  ok(['carretel', 'rolo-popa', 'casario', 'casco'].every(n => r.boat.names.some(m => m.startsWith(n))), `carretel, rolo de popa, casario e casco no barco (${r.boat.names.slice(0, 14).join(', ')})`);
  ok(r.boomApi && r.boomOpen.length === 0, `boomModel(): { group, set } e barreira fechada${r.boomOpen.length ? ` (${r.boomOpen.slice(0, 6).map(([n, k]) => `${n}:${k}`).join(', ')})` : ''}`);
  ok(r.modApi.length === 0, `response(): { group, update, status, anchors }${r.modApi.length ? ` (falta ${r.modApi.join(', ')})` : ''}`);
  const S = r.st;
  ok(S.full.floats >= 40, `barreira inteira com ≥ 40 flutuadores (${S.full.floats})`);
  ok(S.before.floats === 0 && S.early.floats > 0 && S.early.floats < S.mid.floats && S.mid.floats <= S.full.floats, `flutuadores saem do carretel aos poucos (${S.before.floats} → ${S.early.floats} → ${S.mid.floats} → ${S.full.floats})`);
  ok(S.full.skirtTop < 0 && S.full.skirtBottom < -0.3, `saia abaixo da linha d'água (topo ${S.full.skirtTop?.toFixed(2)}, fundo ${S.full.skirtBottom?.toFixed(2)})`);
  ok(S.full.cable && S.full.connectors >= 2, `cabo de tensão e conectores nas pontas (${S.full.connectors})`);
  const fy = r.fy, dmax = Math.max(...fy.slice(1).map((v, i) => Math.abs(v - fy[i]))), rng = Math.max(...fy) - Math.min(...fy);
  ok(fy.every(v => typeof v === 'number') && rng > 0.02, `flutuadores acompanham as ondas (amplitude ${rng.toFixed(3)} m)`);
  ok(dmax <= 0.4 && rng <= 0.4, `sem saltos: |Δ| ≤ 0,4 m (passo ${dmax.toFixed(3)}, faixa ${rng.toFixed(3)})`);
  ok(S.rec.floats < S.full.floats && S.after.floats === 0, `recolhida na partida (${S.rec.floats} → ${S.after.floats})`);
  ok(S.early.reel !== S.mid.reel && S.mid.reel > S.early.reel, `carretel gira ao pagar (${S.early.reel?.toFixed(2)} → ${S.mid.reel?.toFixed(2)})`);
  ok(S.mid.guide > 0 && S.full.guide === 0, `linha ciano à frente do barco no lançamento, apagada depois (${S.mid.guide} / ${S.full.guide})`);
  ok(r.connN === 2 && r.connStep <= 0.2, `conectores das pontas sem salto até o time-lapse (passo máx. ${r.connStep?.toFixed(3)} m em ${r.connAt?.toFixed(2)} s)`);
  ok(r.modOpen.length === 0, `módulo inteiro fechado no portão${r.modOpen.length ? ` (${r.modOpen.slice(0, 6).map(([n, k]) => `${n}:${k}`).join(', ')})` : ''}`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
});
