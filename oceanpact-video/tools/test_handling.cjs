// node tools/test_handling.cjs — movimentação 4.1–4.4 (handling.js e equipment.js; spec v2 §7 Ato 6, §9.2 item 19, tabela §9.6):
//   • reach stacker com lança telescópica que estende e spreader de 20 pés cujos twistlocks entram nos cantos ISO do módulo;
//   • empilhadeira com torre duplex: os garfos sobem de 0 a 1,85 m e o estágio interno da torre acompanha;
//   • a carga só se move pelo gancho, pelo spreader travado ou pelos garfos (tabela §9.6, linha 4.1–4.4);
//   • os cones da área isolada estão no lugar antes da carga subir e ficam até ela assentar;
//   • operadores visíveis nas cabines (guindaste, reach stacker, empilhadeira) e sinaleiros fazendo os gestos de içamento
//     (içar, girar, baixar, parar) conforme a fase do guindaste;
//   • contêineres e módulos (pátio, convés do navio, módulo da reach stacker) sem caixas sobrepostas, exceto os pares declarados
//     de empilhamento (userData.cargoBox.stackOn).
// Sonda 1: o diretor (cinemática pura). Sonda 2: o mundo inteiro (index-3d.html), com window.__world.handling.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const r3 = (v) => Math.round(v * 1000) / 1000;

(async () => {
  const D = await import('../hf/assets/world/director.js');
  const { LIFTS, STACKER, FORKLIFT, cargoAt, stackerAt, forkliftAt, stateAt } = D;

  // ---------------- sonda 1: diretor ----------------
  // a carga só anda presa: guincho no gancho (lingada engatada), módulo no spreader travado, palete nos garfos
  const loose = [];
  let prev = null;
  for (let i = Math.round(rel('s2.2') * 60); i <= Math.round(rel('climax', 2) * 60); i++) {
    const t = i / 60, L = cargoAt(t).equip, st = stackerAt(t), f = forkliftAt(t);
    const cur = { w: [L.x, L.y, L.z], m: [st.box.x, st.box.y, st.box.z], p: [f.pallet.x, f.pallet.y, f.pallet.z] };
    if (prev) {
      const mv = (k) => Math.hypot(...cur[k].map((v, j) => v - prev.c[k][j])) > 1e-4;
      // presa = lingada engatada no gancho; no quadro da pega (91,39 s) o holder ainda diz 'quay', mas a lingada já está tensa
      if (mv('w') && !(prev.L.engaged && (prev.L.holder === 'hook' || prev.L.taut))) loose.push(`guincho ${t.toFixed(2)} (${prev.L.holder})`);
      if (mv('m') && !(prev.st.box.holder === 'stacker' && prev.st.twist > 0.5)) loose.push(`módulo ${t.toFixed(2)} (${prev.st.box.holder})`);
      if (mv('p') && prev.f.pallet.on !== 'fork') loose.push(`palete ${t.toFixed(2)} (${prev.f.pallet.on})`);
    }
    prev = { c: cur, L, st, f };
  }
  ok(!loose.length, `a carga só se move pelo gancho, pelo spreader travado ou pelos garfos (${loose.slice(0, 4).join('; ') || 'ok'})`);
  // gestos do sinaleiro seguem a fase do guindaste (D.signalAt: { cais, conves } → gesto)
  const SIG = typeof D.signalAt === 'function', E = LIFTS.equip;
  const mid = (a) => (a[0] + a[1]) / 2;
  const want = [[mid(E.take), 'cais', 'hoist'], [mid([E.up[0], Math.min(E.up[1], E.go[0] + 0.3)]), 'cais', 'hoist'], [mid([E.up[1], E.down[0]]), 'conves', 'swing'],
    [E.down[0] + 0.6, 'conves', 'lower'], [mid(E.slack), 'conves', 'stop']];
  const got = SIG ? want.map(([t, who]) => D.signalAt(t)[who]) : [];
  ok(SIG && want.every(([, , g], i) => got[i] === g), `sinaleiros: içar na pega, girar no trânsito, baixar na descida, parar no assentamento (${SIG ? want.map(([t, w, g], i) => `${w}@${t.toFixed(2)} ${got[i]}${got[i] === g ? '' : `≠${g}`}`).join('; ') : 'sem signalAt'})`);

  // ---------------- sonda 2: mundo inteiro ----------------
  const ROOT = path.join(__dirname, '..', 'hf');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.css': 'text/css' };
  const srv = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let W = { error: 'sem resultado' };
  const errs = [];
  try {
    const page = await b.newPage({ viewport: { width: 480, height: 270 } });
    page.on('pageerror', e => errs.push(e.message));
    await page.addInitScript(() => { window.__hyperframes = { getVariables: () => ({ quality: 'preview' }) }; });
    await page.goto(`http://localhost:${srv.address().port}/index-3d.html`, { waitUntil: 'load', timeout: 600000 });
    await page.waitForFunction(() => window.__hf?.buildReady?.['estaleiro-world'], null, { timeout: 900000 });
    await page.evaluate(() => window.__hf.buildReady['estaleiro-world']);
    const T = {
      carry: [rel('s4.3', 0.2), rel('s4.3', 1.0), rel('s4.3', 1.8), rel('s4.3', 2.4)], boxes: [rel('s4.1'), rel('s4.2', 2), rel('s4.3', 1.5), rel('s4.4', 0.5), rel('s4.4', 2.8), rel('climax', 4)],
      cones: [LIFTS.equip.up[0] - 0.4, mid(LIFTS.equip.up), mid(LIFTS.equip.go), LIFTS.equip.down[1] - 0.05, STACKER.raise[0] - 0.4, mid(STACKER.reach), STACKER.lower[1] - 0.05],
      ops: { 'operador-guindaste': [mid(LIFTS.equip.go), rel('s4.2', 1)], 'operador-reach': [rel('s4.3', 1), rel('s4.4', 0.2)], 'operador-empilhadeira': [rel('s4.4', 1), rel('s4.4', 2.5)] },
      sig: [mid(E.take), E.up[0] + 0.4, mid([E.up[1], E.down[0]]), E.down[0] + 0.6, mid(E.slack)],
      span: [rel('s4.3'), rel('s4.4', 0.3)],
    };
    W = await page.evaluate(async (T) => {
      const THREE = await import('three');
      const { stateAt } = await import('./assets/world/director.js');
      const w = window.__world, H = w.handling, scene = w.scene;
      const at = (t) => { w.update(stateAt(t)); scene.updateMatrixWorld(true); };
      const out = { hasProbe: !!(H?.parts?.stacker?.probe && H?.parts?.fork?.probe) };
      if (!out.hasProbe) return out;
      const V = (v) => [v.x, v.y, v.z];
      // reach stacker: comprimento da lança ao longo do 4.3 e twistlocks × cantos ISO do módulo carregado
      const lens = []; for (let t = T.span[0]; t <= T.span[1]; t += 1 / 15) { at(t); lens.push(H.parts.stacker.probe().len); }
      out.lenMin = Math.min(...lens); out.lenMax = Math.max(...lens);
      out.locks = T.carry.map(t => {
        at(t); const p = H.parts.stacker.probe(), m = H.parts.module, B = m.userData.cargoBox.size;
        const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, c]) => V(new THREE.Vector3(a * (B[0] / 2 - 0.1035), B[1], c * (B[2] / 2 - 0.0905)).applyMatrix4(m.matrixWorld)));
        const d = p.locks.map(l => Math.min(...corners.map(c => Math.hypot(l[0] - c[0], l[1] - c[1], l[2] - c[2]))));
        return { t, d: Math.max(...d), span: [Math.hypot(...p.locks[0].map((v, i) => v - p.locks[1][i])), Math.hypot(...p.locks[0].map((v, i) => v - p.locks[2][i]))].sort((a, b) => a - b) };
      });
      // empilhadeira: varredura da torre duplex (restaura a pose do filme depois)
      at(T.ops['operador-empilhadeira'][0]);
      const F = H.parts.fork, base = F.group.position.y;
      out.fork = [0, 0.9, 1.85].map(l => { F.set({ lift: l }); F.group.updateMatrixWorld(true); const p = F.probe(); return { l, fork: p.forkY - base, inner: p.innerTop - base, outer: p.outerTop - base }; });
      // cones no lugar antes da subida e até o assentamento
      out.cones = T.cones.map(t => { at(t); const st = H.status(); return { t, c41: st.cones?.['4.1'], c43: st.cones?.['4.3'], n41: st.cones?.n41, n43: st.cones?.n43 }; });
      // operadores nas cabines: visíveis (visibilidade efetiva) e dentro do volume da cabine
      const visible = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
      const byActor = {}; scene.traverse(o => { if (o.userData.actor) byActor[o.userData.actor] = o; });
      out.ops = Object.fromEntries(Object.entries(T.ops).map(([a, ts]) => [a, ts.map(t => { at(t); const o = byActor[a]; if (!o) return { t, missing: true }; const cab = o.userData.cab?.(); const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); return { t, vis: visible(o), d: cab ? p.distanceTo(new THREE.Vector3(...cab)) : null }; })]));
      // sinaleiros: gesto pela mão direita em relação ao ombro (içar: acima da cabeça; baixar: abaixo do ombro, braço para fora)
      out.sig = T.sig.map(t => { at(t); const st = H.status(); return { t, ...(st.signal || {}) }; });
      // caixas de carga: OBB de cada userData.cargoBox no mundo; sobreposição por eixos separadores (folga 2 cm)
      const boxes = (t) => { at(t); const L = []; scene.traverse(o => { const c = o.userData.cargoBox; if (!c || !visible(o)) return; const m = o.matrixWorld, e = m.elements;
        const ax = [new THREE.Vector3(e[0], e[1], e[2]), new THREE.Vector3(e[4], e[5], e[6]), new THREE.Vector3(e[8], e[9], e[10])], sc = ax.map(a => a.length()); ax.forEach(a => a.normalize());
        const ctr = new THREE.Vector3(0, c.center ? 0 : c.size[1] / 2, 0).applyMatrix4(m);
        L.push({ id: c.id, stackOn: c.stackOn || null, ctr, ax, h: c.size.map((s, i) => Math.max(0, s * sc[i] / 2 - 0.01)) }); }); return L; };
      const sep = (A, B) => { const axes = [...A.ax, ...B.ax]; A.ax.forEach(a => B.ax.forEach(bb => { const c = new THREE.Vector3().crossVectors(a, bb); if (c.lengthSq() > 1e-8) axes.push(c.normalize()); }));
        const d = new THREE.Vector3().subVectors(B.ctr, A.ctr);
        return axes.some(n => { const ra = A.h.reduce((s, h, i) => s + h * Math.abs(A.ax[i].dot(n)), 0), rb = B.h.reduce((s, h, i) => s + h * Math.abs(B.ax[i].dot(n)), 0); return Math.abs(d.dot(n)) > ra + rb; }); };
      out.boxes = T.boxes.map(t => { const L = boxes(t), hits = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const A = L[i], B = L[j]; if (A.stackOn === B.id || B.stackOn === A.id) continue; if (!sep(A, B)) hits.push(`${A.id}×${B.id}`); } return { t, n: L.length, ids: L.map(x => x.id), hits }; });
      return out;
    }, T);
  } catch (e) { W = { error: e.message }; }
  await b.close(); srv.close();
  ok(!errs.length && !W.error, `mundo monta e a sonda roda ${W.error || errs.slice(0, 2).join(' | ')}`);
  ok(W.hasProbe, 'reach stacker e empilhadeira expõem probe() (lança, twistlocks, garfos e torre)');
  if (!W.hasProbe) { console.log(`\n${fails} falha(s)`); process.exit(1); }

  ok(W.lenMax - W.lenMin >= 2, `reach stacker: a lança telescópica estende no 4.3 (${r3(W.lenMin)} → ${r3(W.lenMax)} m)`);
  ok(W.locks.every(l => l.d < 0.03 && Math.abs(l.span[0] - 2.259) < 0.03 && Math.abs(l.span[1] - 5.853) < 0.03),
    `spreader de 20 pés: twistlocks nos cantos ISO (2,259 × 5,853 m) do módulo carregado (${W.locks.map(l => `${r3(l.d)} m; ${l.span.map(r3).join('×')}`).join(' / ')})`);
  const fk = W.fork;
  ok(Math.abs(fk[0].fork) < 0.03 && Math.abs(fk[2].fork - 1.85) < 0.03 && fk[1].fork > fk[0].fork && fk[2].fork > fk[1].fork, `empilhadeira: garfos de 0 a 1,85 m (${fk.map(f => r3(f.fork)).join(' → ')})`);
  ok(fk[2].inner > fk[0].inner + 0.5 && Math.abs(fk[2].outer - fk[0].outer) < 1e-6 && fk[2].inner > fk[2].outer, `empilhadeira: torre duplex, estágio interno sobe acima do externo fixo (interno ${fk.map(f => r3(f.inner)).join(' → ')}; externo ${r3(fk[0].outer)})`);
  ok(W.cones.every(c => c.c41 === undefined ? false : (c.t <= LIFTS.equip.down[1] ? c.c41 === c.n41 && c.n41 >= 6 : true)) && W.cones.filter(c => c.t >= STACKER.raise[0] - 0.5).every(c => c.c43 === c.n43 && c.n43 >= 4),
    `cones da área isolada no lugar antes da carga subir e até ela assentar (${W.cones.map(c => `${c.t.toFixed(2)}: ${c.c41}/${c.n41}, ${c.c43}/${c.n43}`).join('; ')})`);
  const opBad = Object.entries(W.ops).flatMap(([a, rows]) => rows.filter(r => r.missing || !r.vis || !(r.d < 1.3)).map(r => `${a}@${r.t.toFixed(2)} ${r.missing ? 'ausente' : `vis ${r.vis} d ${r.d && r3(r.d)}`}`));
  ok(!opBad.length, `operadores visíveis nas cabines do guindaste, da reach stacker e da empilhadeira (${opBad.join('; ') || 'ok'})`);
  const sg = W.sig, G = ['hoist', 'hoist', 'swing', 'lower', 'stop'];
  const sigOk = sg.every((s, i) => s.gesture === G[i]) && sg[0].hand > 0.25 && sg[3].hand < -0.1 && Math.abs(sg[4].hand) < 0.15 && sg[4].spread > 1.2;
  ok(sigOk, `sinaleiro faz os gestos (mão direita acima da cabeça ao içar, abaixo do ombro ao baixar, braços abertos no parar) (${sg.map(s => `${s.gesture} ${r3(s.hand ?? NaN)}/${r3(s.spread ?? NaN)}`).join('; ')})`);
  const bx = W.boxes;
  ok(bx.every(x => x.n >= 6 && x.ids.includes('modulo-20pes')), `caixas de carga marcadas no pátio, no convés e o módulo (${bx.map(x => x.n).join(', ')})`);
  ok(bx.every(x => !x.hits.length), `contêineres e módulos sem caixas sobrepostas, exceto pares de empilhamento (${bx.filter(x => x.hits.length).map(x => `${x.t.toFixed(2)}: ${x.hits.slice(0, 3).join(', ')}`).join('; ') || 'ok'})`);

  console.log(`\n${fails} falha(s)`);
  process.exit(fails ? 1 : 0);
})();
