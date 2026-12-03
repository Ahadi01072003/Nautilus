// node tools/test_interior.cjs — sistemas internos no raio-X (1.2, 1.3, 1.4, 6.1, 6.2, 6.3, 6.4): cada sistema age no
// seu beat (vista explodida, portas do quadro e LOTO, cilindro, rede de incêndio, tanque, ar e filtro, sensores e IHM),
// nada aparece fora do raio-X, e cada sistema cabe dentro do casco medido (tools/colliders/parcel.json), acima do piso de corte.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [rel('s3.4', 3), rel('section', 0.9), rel('s1.2', 1), rel('s1.2', 2), rel('s1.2', 3.9), rel('s1.3', 1.5), rel('s1.3', 2), rel('s1.4', 1.5), rel('s1.4', 2), rel('s6.1', 2.3), rel('s6.2', 1.5), rel('s6.3', 1.5), rel('s6.3', 1.6), rel('s6.3', 2), rel('s6.3', 2.8), rel('s6.4', 1.5), rel('s2.4', 1)];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'interior.js', 'interior', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 300000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const g = (t) => S[t] || {};

ok(g(rel('s3.4', 3)).visible === false && g(rel('s2.4', 1)).visible === false, 'fora do raio-X o interior não aparece (cais e 2.4)');
ok(g(rel('section', 0.9)).visible === true, 'o interior aparece já durante a varredura (proa cortada)');
ok([rel('s1.2', 2), rel('s1.3', 1.5), rel('s1.4', 1.5), rel('s6.1', 2.3), rel('s6.2', 1.5), rel('s6.3', 1.5), rel('s6.4', 1.5)].every(t => g(t).visible === true), 'interior visível em todos os beats do raio-X');
ok(g(rel('s1.2', 2)).explode > 0.5 && g(rel('s1.2', 2)).running && g(rel('s1.2', 1)).explode < g(rel('s1.2', 2)).explode && g(rel('s1.2', 3.9)).explode < 0.05, `1.2: vista explodida no meio do beat e peças de volta no fim (${g(rel('s1.2', 1)).explode} → ${g(rel('s1.2', 2)).explode} → ${g(rel('s1.2', 3.9)).explode})`);
ok(g(rel('s1.2', 2)).doors < 0.05 && g(rel('s1.3', 1.5)).doors > 0.9 && g(rel('s1.4', 1.5)).doors < 0.05, `1.3: portas do quadro abrem no beat e fecham depois (${g(rel('s1.2', 2)).doors}, ${g(rel('s1.3', 1.5)).doors}, ${g(rel('s1.4', 1.5)).doors})`);
ok(g(rel('s1.3', 1.5)).circuits && g(rel('s1.3', 1.5)).loto && !g(rel('s1.2', 2)).circuits, '1.3: caminhos de luz nos circuitos e etiqueta LOTO no beat');
ok(g(rel('s1.3', 2)).rod < 0.05 && g(rel('s1.4', 1.5)).rod > 0.5 && g(rel('s1.4', 1.5)).hydraulic && !g(rel('s1.3', 2)).hydraulic, `1.4: fluido em luz e cilindro estendendo (${g(rel('s1.3', 2)).rod} → ${g(rel('s1.4', 1.5)).rod})`);
ok(g(rel('s1.4', 2)).fire < 0.05 && g(rel('s6.1', 2.3)).fire > 0.9, `6.1: rede de incêndio pressurizada no beat (${g(rel('s1.4', 2)).fire} → ${g(rel('s6.1', 2.3)).fire})`);
const slot = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
ok(g(rel('s6.2', 1.5)).tank && !g(rel('s6.1', 2.3)).tank && slot(g(rel('s6.2', 1.5)).slots?.tankTech) && slot(g(rel('s6.2', 1.5)).slots?.hatchWatch), '6.2: tanque aceso com vagas para técnico e vigia de escotilha');
ok(g(rel('s6.3', 1.5)).air && g(rel('s6.3', 1.5)).fan !== g(rel('s6.3', 1.6)).fan && !g(rel('s6.2', 1.5)).air, `6.3: partículas de ar e ventilador girando (${g(rel('s6.3', 1.5)).fan} → ${g(rel('s6.3', 1.6)).fan})`);
ok(g(rel('s6.3', 1.5)).filter > 0.9 && g(rel('s6.3', 2.8)).filter < 0.05, `6.3: filtro sai e volta trocado (${g(rel('s6.3', 1.5)).filter} → ${g(rel('s6.3', 2.8)).filter})`);
ok(g(rel('s6.3', 2)).sensors === 0 && g(rel('s6.4', 1.5)).sensors >= 6 && g(rel('s6.4', 1.5)).hmi && !g(rel('s6.3', 2)).hmi, `6.4: sensores acendem e se ligam à IHM (${g(rel('s6.3', 2)).sensors} → ${g(rel('s6.4', 1.5)).sensors})`);

// cada sistema dentro do casco: os 8 cantos da caixa (coordenadas locais do navio) entre fundo e topo medidos, acima do piso
const H = require('./colliders/parcel.json');
const inside = ([x, y, z]) => {
  const i = Math.round((x - H.xs[0]) / H.step), j = Math.round((z - H.zs[0]) / H.step);
  const top = H.top[i]?.[j], bot = H.bot[i]?.[j];
  return top != null && bot != null && y > bot + 0.2 && y < top - 0.2;
};
const boxes = g(rel('s1.2', 2)).boxes || {}, bad = [];
for (const [id, [a, b]] of Object.entries(boxes)) {
  for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) if (!inside([x, y, z])) { bad.push(id); break; }
  if (a[1] < 0.35) bad.push(`${id} abaixo do piso`);
}
ok(Object.keys(boxes).length >= 7 && bad.length === 0, `sistemas dentro do casco e acima do piso de corte (${Object.keys(boxes).length} caixas; ${[...new Set(bad)].join(', ') || 'ok'})`);

// v2 (Task 9): salas contínuas em corte. Dentro do casco = todos os nós da grade em volta do ponto (dilatado pela folga)
// existem e o ponto, com a folga, fica entre fundo e topo medidos. A sonda monta o interior num navio substituto no berço.
const { BERTH } = { BERTH: { x: 12, z: 0 } };
const toLocal = (p) => [-(p.z - BERTH.z), p.y, p.x - BERTH.x];
function insideHull([x, y, z], c) {
  const i0 = Math.floor((x - c - H.xs[0]) / H.step + 1e-9), i1 = Math.ceil((x + c - H.xs[0]) / H.step - 1e-9);
  const j0 = Math.floor((z - c - H.zs[0]) / H.step + 1e-9), j1 = Math.ceil((z + c - H.zs[0]) / H.step - 1e-9);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const top = H.top[i]?.[j], bot = H.bot[i]?.[j];
    if (top == null || bot == null || y - c < bot - 1e-6 || y + c > top + 1e-6) return false;
  }
  return true;
}
const lattice = (a, b, step = 0.5) => { const out = []; const n = a.map((v, k) => Math.max(1, Math.ceil((b[k] - v) / step)));
  for (let i = 0; i <= n[0]; i++) for (let j = 0; j <= n[1]; j++) for (let k = 0; k <= n[2]; k++) out.push([0, 1, 2].map(q => a[q] + (b[q] - a[q]) * [i, j, k][q] / n[q]));
  return out; };
const ROOMS = ['engine', 'switchgear', 'tanks', 'hvac', 'deckshop'];
const rooms = g(rel('s1.2', 2)).rooms || {};
ok(JSON.stringify(Object.keys(rooms)) === JSON.stringify(ROOMS) && ROOMS.every(id => rooms[id]?.box?.min && rooms[id]?.box?.max), `as 5 salas existem, na ordem, com caixa no mundo (${Object.keys(rooms).join(', ') || 'nenhuma'})`);
const roomBad = [];
for (const id of ROOMS) {
  const b = rooms[id]?.box; if (!b) continue;
  const p = [toLocal(b.min), toLocal(b.max)], a = [0, 1, 2].map(k => Math.min(p[0][k], p[1][k])), c = [0, 1, 2].map(k => Math.max(p[0][k], p[1][k]));
  const vol = (c[0] - a[0]) * (c[1] - a[1]) * (c[2] - a[2]);
  if (!(vol > 60)) roomBad.push(`${id} pequena (${vol.toFixed(0)} m³)`);
  const out = lattice(a, c).filter(q => !insideHull(q, 0.3));
  if (out.length) roomBad.push(`${id} fora em ${out.length} pontos (ex.: ${out[0].map(v => v.toFixed(1)).join(', ')})`);
}
ok(Object.keys(rooms).length === 5 && roomBad.length === 0, `cada sala dentro do colisor do casco com folga de 0,3 m (${roomBad.join('; ') || 'ok'})`);
// salas contínuas: as três do porão (praça de máquinas, quadro, tanques) encostam uma na outra ao longo do navio
const span = (id) => { const b = rooms[id]?.box; if (!b) return null; const xs = [toLocal(b.min)[0], toLocal(b.max)[0]]; return [Math.min(...xs), Math.max(...xs)]; };
const chain = ['engine', 'switchgear', 'tanks'].map(span);
ok(chain.every(Boolean) && Math.abs(chain[0][1] - chain[1][0]) < 0.6 && Math.abs(chain[1][1] - chain[2][0]) < 0.6, `porão contínuo: máquinas → quadro → tanques sem vão (${chain.map(s => s && s.map(v => v.toFixed(1)).join('…')).join(' | ')})`);
// nenhum objeto interno fora do casco: caixa de cada malha visível na pose de repouso (cantos e grade de 0,5 m)
const parts = g(rel('s1.2', 2)).parts || [], outside = [];
for (const [name, a, c] of parts) if (lattice(a, c, 1).some(q => !insideHull(q, 0))) outside.push(name);
ok(parts.length > 50 && outside.length === 0, `nenhum objeto interno fora do casco (${parts.length} malhas; ${[...new Set(outside)].slice(0, 6).join(', ') || 'ok'}${outside.length > 6 ? ` … +${outside.length - 6}` : ''})`);

// a câmera entra no casco no raio-X: nunca dentro de um sistema (caixas na pose do instante, peças da vista explodida inclusive),
// da prumada de incêndio ou de um hidrante, com folga para o plano de recorte próximo
(async () => {
  const { stateAt } = await import('../hf/assets/world/director.js');
  const M = 0.35, hits = [];
  for (let f = rel('s1.1') * 30; f <= rel('s2.3', 1.5) * 30; f++) {
    const t = f / 30, s = stateAt(t); if (!(s.xray > 0 || Math.abs(s.hullCut) < 60)) continue;   // só com o corte aberto
    const [x, y, z] = s.cam.pos, p = [-(z - s.ship.z), y - (s.bob?.heave || 0), x - s.ship.x];
    const tk = [rel('s1.2', 2), rel('s1.3', 1.5), rel('s1.4', 1.5), rel('s6.1', 2.3), rel('s6.2', 1.5), rel('s6.3', 1.5), rel('s6.4', 1.5)].reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
    for (const [id, [a, b]] of Object.entries(g(tk).obstacles || {}))
      if (p.every((v, i) => v > a[i] - M && v < b[i] + M)) { hits.push(`${t.toFixed(2)}s em ${id}`); break; }
  }
  ok(Object.keys(g(rel('s1.2', 2)).obstacles || {}).length >= 15 && hits.length === 0, `câmera fora dos sistemas internos (${hits.length} quadros${hits.length ? ': ' + hits.slice(0, 4).join(', ') : ''})`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})();
