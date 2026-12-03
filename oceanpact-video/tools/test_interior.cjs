// node tools/test_interior.cjs — sistemas internos no raio-X (1.2, 1.3, 1.4, 6.1, 6.2, 6.3, 6.4): cada sistema age no
// seu beat (vista explodida, portas do quadro e LOTO, cilindro, rede de incêndio, tanque, ar e filtro, sensores e IHM),
// nada aparece fora do raio-X, e cada sistema cabe dentro do casco medido (tools/colliders/parcel.json), acima do piso de corte.
const { execFileSync } = require('child_process');
const path = require('path');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [30, 45, 46, 47.9, 49.5, 50, 52.5, 53, 56, 60, 63.5, 63.6, 64, 64.8, 66.5, 75];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'interior.js', 'interior', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 300000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const g = (t) => S[t] || {};

ok(g(30).visible === false && g(75).visible === false, 'fora do raio-X o interior não aparece (0:30 e 1:15)');
ok([46, 49.5, 52.5, 56, 60, 63.5, 66.5].every(t => g(t).visible === true), 'interior visível em todos os beats do raio-X');
ok(g(46).explode > 0.5 && g(46).running && g(45).explode < g(46).explode && g(47.9).explode < 0.05, `1.2: vista explodida no meio do beat e peças de volta no fim (${g(45).explode} → ${g(46).explode} → ${g(47.9).explode})`);
ok(g(46).doors < 0.05 && g(49.5).doors > 0.9 && g(52.5).doors < 0.05, `1.3: portas do quadro abrem no beat e fecham depois (${g(46).doors}, ${g(49.5).doors}, ${g(52.5).doors})`);
ok(g(49.5).circuits && g(49.5).loto && !g(46).circuits, '1.3: caminhos de luz nos circuitos e etiqueta LOTO no beat');
ok(g(50).rod < 0.05 && g(52.5).rod > 0.5 && g(52.5).hydraulic && !g(50).hydraulic, `1.4: fluido em luz e cilindro estendendo (${g(50).rod} → ${g(52.5).rod})`);
ok(g(53).fire < 0.05 && g(56).fire > 0.9, `6.1: rede de incêndio pressurizada no beat (${g(53).fire} → ${g(56).fire})`);
const slot = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
ok(g(60).tank && !g(56).tank && slot(g(60).slots?.tankTech) && slot(g(60).slots?.hatchWatch), '6.2: tanque aceso com vagas para técnico e vigia de escotilha');
ok(g(63.5).air && g(63.5).fan !== g(63.6).fan && !g(60).air, `6.3: partículas de ar e ventilador girando (${g(63.5).fan} → ${g(63.6).fan})`);
ok(g(63.5).filter > 0.9 && g(64.8).filter < 0.05, `6.3: filtro sai e volta trocado (${g(63.5).filter} → ${g(64.8).filter})`);
ok(g(64).sensors === 0 && g(66.5).sensors >= 6 && g(66.5).hmi && !g(64).hmi, `6.4: sensores acendem e se ligam à IHM (${g(64).sensors} → ${g(66.5).sensors})`);

// cada sistema dentro do casco: os 8 cantos da caixa (coordenadas locais do navio) entre fundo e topo medidos, acima do piso
const H = require('./colliders/parcel.json');
const inside = ([x, y, z]) => {
  const i = Math.round((x - H.xs[0]) / H.step), j = Math.round((z - H.zs[0]) / H.step);
  const top = H.top[i]?.[j], bot = H.bot[i]?.[j];
  return top != null && bot != null && y > bot + 0.2 && y < top - 0.2;
};
const boxes = g(46).boxes || {}, bad = [];
for (const [id, [a, b]] of Object.entries(boxes)) {
  for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) if (!inside([x, y, z])) { bad.push(id); break; }
  if (a[1] < 0.35) bad.push(`${id} abaixo do piso`);
}
ok(Object.keys(boxes).length >= 7 && bad.length === 0, `sistemas dentro do casco e acima do piso de corte (${Object.keys(boxes).length} caixas; ${[...new Set(bad)].join(', ') || 'ok'})`);

// a câmera entra no casco no raio-X: nunca dentro de um sistema (caixas na pose do instante, peças da vista explodida inclusive),
// da prumada de incêndio ou de um hidrante, com folga para o plano de recorte próximo
(async () => {
  const { stateAt } = await import('../hf/assets/world/director.js');
  const M = 0.35, hits = [];
  for (let f = 40 * 30; f <= 69.5 * 30; f++) {
    const t = f / 30, s = stateAt(t); if (!(s.hullCut > -60)) continue;
    const [x, y, z] = s.cam.pos, p = [-(z - s.ship.z), y - (s.bob?.heave || 0), x - s.ship.x];
    const tk = [46, 49.5, 52.5, 56, 60, 63.5, 66.5].reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
    for (const [id, [a, b]] of Object.entries(g(tk).obstacles || {}))
      if (p.every((v, i) => v > a[i] - M && v < b[i] + M)) { hits.push(`${t.toFixed(2)}s em ${id}`); break; }
  }
  ok(Object.keys(g(46).obstacles || {}).length >= 15 && hits.length === 0, `câmera fora dos sistemas internos (${hits.length} quadros${hits.length ? ': ' + hits.slice(0, 4).join(', ') : ''})`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})();
