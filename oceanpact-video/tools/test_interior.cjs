// node tools/test_interior.cjs — sistemas internos no raio-X (1.2, 1.3, 1.4, 6.1, 6.2, 6.3, 6.4): cada sistema age no
// seu beat (vista explodida, portas do quadro e LOTO, cilindro, rede de incêndio, tanque, ar e filtro, sensores e IHM),
// nada aparece fora do raio-X, e cada sistema cabe dentro do casco medido (tools/colliders/parcel.json), acima do piso de corte.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [rel('s3.4', 3), rel('section', 0.9), rel('s1.2', 1), rel('s1.2', 2), rel('s1.2', 3.9), rel('s1.3', 1.5), rel('s1.3', 2), rel('s1.4', 1.5), rel('s1.4', 2), rel('s6.1', 2.3), rel('s6.2', 1.5), rel('s6.3', 1.5), rel('s6.3', 1.6), rel('s6.3', 2), rel('s6.3', 2.8), rel('s6.4', 1.5), rel('s2.4', 1),
  // Task 10: chegada, chave na tampa 1, meio da vista explodida, fim, marcha lenta; portas, varredura e LOTO
  54, rel('s1.2', 0.45), 56.5, 58, 59.2, 59.5, 59.7, 61.5, 62.2, 62.3, 62.44, 62.9,
  // Task 11: começo, meio e fim de cada beat (1.4, 6.1–6.4)
  rel('s1.4', 0.5), rel('s1.4', 2.6), rel('s1.4', 2.8), rel('s6.1', 0.2), rel('s6.1', 1.5), rel('s6.1', 1.9), rel('s6.2', 0.3), rel('s6.2', 2.6),
  rel('s6.3', 0.2), rel('s6.3', 1.4), rel('s6.3', 2.6), rel('s6.4', 0.8), rel('s6.4', 2.6)];
// Task 11: instantes de sonda tirados da própria coreografia (toque do torquímetro e da caneta, mangueira, volante, haste de
// fumaça, linha de vida, porta e filtro da UTA, tecla do console); sem a coreografia nova o teste falha nas asserções abaixo
let CH11 = {}; try { CH11 = require('../hf/assets/world/choreo.js'); } catch (e) { /* falha adiante */ }
const scanT = (f, t0, t1, dt = 1 / 120) => { for (let t = t0; t <= t1; t += dt) if (f(t)) return Math.round(t * 1000) / 1000; return null; };
const P11 = {};
try {
  if (CH11.hydAt) { P11.click = scanT(t => CH11.hydAt(t).torque[0] > 0.5, 62, 67); P11.mark = scanT(t => { const m = CH11.hydAt(t).mark[0]; return m > 0.4 && m < 0.9; }, 62, 67); }
  if (CH11.fireAt) { P11.hose = scanT(t => { const o = CH11.fireAt(t).hose.out; return o > 0.3 && o < 0.6; }, 64, 69); P11.valve = scanT(t => { const v = CH11.fireAt(t).valve; return v > 0.3 && v < 0.7; }, 64, 69); P11.smoke = scanT(t => CH11.fireAt(t).smoke > 0.5, 64, 69); }
  if (CH11.tankAt) P11.line = scanT(t => CH11.tankAt(t).line.len > 1.6, 68, 72);
  if (CH11.ahuAt) { P11.door = scanT(t => { const d = CH11.ahuAt(t).door; return d > 0.3 && d < 1.2; }, 71, 75); P11.pull = scanT(t => { const f = CH11.ahuAt(t).filterOut; return f > 0.4 && f < 0.8; }, 71, 75); }
  if (CH11.hmiAt) P11.key = scanT(t => CH11.hmiAt(t).key > 0.5, 74, 78);
} catch (e) { /* falha adiante */ }
T.push(...new Set(Object.values(P11).filter(Number.isFinite)));
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'interior.js', 'interior', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 600000, maxBuffer: 256 << 20 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const g = (t) => S[t] || {};

ok(g(rel('s3.4', 3)).visible === false && g(rel('s2.4', 1)).visible === false, 'fora do raio-X o interior não aparece (cais e 2.4)');
ok(g(rel('section', 0.9)).visible === true, 'o interior aparece já durante a varredura (proa cortada)');
ok([rel('s1.2', 2), rel('s1.3', 1.5), rel('s1.4', 1.5), rel('s6.1', 2.3), rel('s6.2', 1.5), rel('s6.3', 1.5), rel('s6.4', 1.5)].every(t => g(t).visible === true), 'interior visível em todos os beats do raio-X');
// Task 10 (spec §9.6): o motor fica explodido no meio do beat e montado no fim, depois entra em marcha lenta; as portas do quadro
// abrem até 1,6 rad e ficam abertas (o eletricista não as fecha: o disjuntor está bloqueado), a varredura térmica vai de 0 a 1 e o
// cadeado acende depois dela
const st = (t) => g(t), near = (a, b, e) => Math.abs(a - b) <= e;
ok(st(rel('s1.2', 0.45)).explode === 0 && st(58).explode > 0.9 && st(rel('s1.2', 3.2)).explode < 0.02, `1.2: explode 0 antes de rel(s1.2, 0,5), ~1 no meio, 0 em rel(s1.2, 3,2) (${st(rel('s1.2', 0.45)).explode} → ${st(58).explode} → ${st(rel('s1.2', 3.2)).explode})`);
ok(st(rel('s1.2', 1)).run === 0 && st(rel('s1.2', 3.5)).run > 0 && st(rel('s1.3', 2)).run > 0.9, `1.2: marcha lenta depois da revisão (run ${st(rel('s1.2', 1)).run} → ${st(rel('s1.2', 3.5)).run} → ${st(rel('s1.3', 2)).run})`);
ok(st(rel('s1.2', 2)).door === 0 && near(st(62.44).door, 1.6, 0.02) && near(st(rel('s1.4', 1.5)).door, 1.6, 0.02), `1.3: portas 0 → 1,6 rad e abertas depois (${st(rel('s1.2', 2)).door}, ${st(62.44).door}, ${st(rel('s1.4', 1.5)).door})`);
ok(st(59.5).thermal === 0 && st(61.5).thermal > 0.2 && st(61.5).thermal < 0.9 && st(62.2).thermal === 1, `1.3: varredura térmica de 0 a 1 (${st(59.5).thermal} → ${st(61.5).thermal} → ${st(62.2).thermal})`);
ok(st(62.3).lock === 0 && st(62.9).lock > 0.5 && st(rel('s1.4', 1.5)).lock > 0.5, `1.3: cadeado e etiqueta LOTO acendem depois da varredura (${st(62.3).lock} → ${st(62.9).lock})`);
ok(st(rel('s1.3', 1.5)).circuits && !st(rel('s1.2', 2)).circuits, '1.3: caminhos de luz nos barramentos com as portas abertas');
ok(g(rel('s1.3', 2)).rod < 0.05 && g(rel('s1.4', 1.5)).rod < 0.05 && g(rel('s1.4', 2.8)).rod > 0.3 && g(rel('s1.4', 2.8)).hydraulic && !g(rel('s1.4', 1.5)).hydraulic, `1.4: fluido em luz e cilindro só depois do aperto (${g(rel('s1.4', 1.5)).rod} → ${g(rel('s1.4', 2.8)).rod})`);
ok(g(rel('s1.4', 2)).fire?.pressure < 0.05 && g(rel('s6.1', 2.3)).fire?.pressure > 0.9, `6.1: rede de incêndio pressurizada no beat (${g(rel('s1.4', 2)).fire?.pressure} → ${g(rel('s6.1', 2.3)).fire?.pressure})`);
const slot = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
ok(g(rel('s6.2', 1.5)).tankLit && !g(rel('s6.1', 2.3)).tankLit && slot(g(rel('s6.2', 1.5)).slots?.tankTech) && slot(g(rel('s6.2', 1.5)).slots?.hatchWatch), '6.2: tanque aceso com vagas para técnico e vigia de escotilha');
ok(g(rel('s6.3', 1.5)).air && g(rel('s6.3', 1.5)).fan !== g(rel('s6.3', 1.6)).fan && !g(rel('s6.2', 1.5)).air, `6.3: partículas de ar e ventilador girando (${g(rel('s6.3', 1.5)).fan} → ${g(rel('s6.3', 1.6)).fan})`);
ok(g(rel('s6.3', 2)).auto?.sensorsLit === 0 && g(rel('s6.4', 2.6)).auto?.sensorsLit >= 6 && g(rel('s6.4', 2.6)).hmi && !g(rel('s6.3', 2)).hmi, `6.4: sensores acendem e se ligam à IHM (${g(rel('s6.3', 2)).auto?.sensorsLit} → ${g(rel('s6.4', 2.6)).auto?.sensorsLit})`);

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

  // ============ Task 10 · processos graduais (spec §9.6) ============
  // (a) mão, ferramenta e peça no instante do toque, medidas nos objetos desenhados (status().agree do módulo)
  const A = (t) => g(t).agree || {};
  ok(['eletricista', 'mecanico', 'mecanico-2'].every(id => id in (g(54).people || {})), `mecânicos e eletricista no interior (${Object.keys(g(54).people || {}).join(', ') || 'nenhuma'})`);
  ok(A(54).boxHand < 0.06, `1.2: o mecânico chega com a caixa de ferramentas na mão (alça a ${A(54).boxHand} m do pulso)`);
  ok(A(56.5).wrenchA < 0.05 && A(56.5).gripA < 0.06, `1.2: chave de impacto no parafuso da tampa 1 antes de ela subir (ponta a ${A(56.5).wrenchA} m; erro da mão ${A(56.5).gripA} m)`);
  ok(A(59.7).doorHand < 0.06, `1.3: a porta abre puxada pela mão (puxador a ${A(59.7).doorHand} m do pulso)`);
  ok(A(61.5).camHand < 0.08 && A(61.5).beamFromCam < 0.05, `1.3: a varredura sai da câmera térmica na mão do eletricista (câmera a ${A(61.5).camHand} m do pulso; feixe a ${A(61.5).beamFromCam} m da lente)`);
  ok(A(62.3).lockHand < 0.06 && A(62.9).lockBoard < 0.01, `1.3: cadeado levado pela mão até o disjuntor e preso nele (mão ${A(62.3).lockHand} m; disjuntor ${A(62.9).lockBoard} m)`);

  // (b) coreografia pura (choreo.js): agenda das tampas, peças, portas, varredura e LOTO
  const CH = await import('../hf/assets/world/choreo.js');
  const need = ['GENSET', 'BOARD', 'engineAt', 'toolboxAt', 'handleAt', 'boardAt', 'innerAt', 'INNER_IDS'].filter(k => !(k in CH));
  ok(!need.length, `choreo.js exporta a coreografia do interior (${need.join(', ') || 'ok'})`);
  if (!need.length) {
    const { GENSET: G, BOARD: Bd } = CH, S0 = rel('s1.2'), S1 = rel('s1.3');
    const gl = (p) => [G.at[0] + p[0], G.at[1] + p[1], G.at[2] + p[2]];
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const bolts = (k) => [-1, 1].map(s => gl([G.cyl[k] + s * G.bolt.dx, G.bolt.top, 0]));
    const who = (k) => (k < 3 ? 'mecanico' : 'mecanico-2');
    const DT = 1 / 240, T0 = 50, T1 = 66, N = Math.round((T1 - T0) / DT);
    const E = [], I = [], Bt = [];
    for (let i = 0; i <= N; i++) { const t = T0 + i * DT; E.push(CH.engineAt(t)); I.push(CH.innerAt(t)); Bt.push(CH.boardAt(t)); }
    const tOf = (i) => T0 + i * DT;
    // tampas: cada uma só sai depois de a chave do seu mecânico ficar >= 0,06 s nos parafusos dela; voltam na ordem inversa
    const lift = [], land = [], bad = [];
    for (let k = 0; k < 6; k++) {
      const i0 = E.findIndex(e => e.covers[k].p > 0); lift.push(i0 < 0 ? null : tOf(i0));
      let i1 = -1; for (let i = E.length - 1; i >= 0; i--) if (E[i].covers[k].p > 0) { i1 = i; break; } land.push(i1 < 0 ? null : tOf(i1 + 1));
      const on = (i) => { const w = E[i].wrench[who(k)]; return w && w.cover === k && bolts(k).some(b => dist(b, w.tip) < 0.005); };
      let before = 0, after = 0;
      for (let i = Math.max(0, i0 - Math.round(0.25 / DT)); i < i0; i++) if (on(i)) before += DT;
      for (let i = i1 + 1; i < Math.min(E.length, i1 + 1 + Math.round(0.2 / DT)); i++) if (on(i)) after += DT;
      if (!(before >= 0.06)) bad.push(`tampa ${k + 1} sobe sem chave (${before.toFixed(2)} s)`);
      if (!(after >= 0.06)) bad.push(`tampa ${k + 1} assenta sem aperto (${after.toFixed(2)} s)`);
    }
    ok(lift.every(Number.isFinite) && land.every(Number.isFinite) && !bad.length, `1.2: cada tampa só sobe depois que a chave gira nos seus parafusos e é apertada ao voltar (${bad.join('; ') || 'ok'})`);
    const pairs = []; for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if (lift[a] < lift[b] && !(land[a] > land[b])) pairs.push(`${a + 1}/${b + 1}`);
    ok(!pairs.length && new Set(lift).size === 6, `1.2: as tampas voltam na ordem inversa da saída (saída ${lift.map(v => v?.toFixed(2)).join(' ')}; volta ${land.map(v => v?.toFixed(2)).join(' ')}${pairs.length ? '; fora de ordem ' + pairs.join(' ') : ''})`);
    const mid = CH.engineAt(58), restBad = [];
    mid.covers.forEach((c, k) => {
      const y = G.at[1] + G.bench.top + G.bench.mat + G.cover.h / 2;
      if (!(Math.abs(c.pos[1] - y) < 0.005) || c.pos[0] < G.at[0] + G.bench.x[0] || c.pos[0] > G.at[0] + G.bench.x[1] || c.pos[2] < G.at[2] + G.bench.z[0] || c.pos[2] > G.at[2] + G.bench.z[1]) restBad.push(k + 1);
    });
    ok(!restBad.length, `1.2: no meio da revisão as tampas repousam na manta da bancada (${restBad.length ? 'fora: ' + restBad.join(', ') : 'ok'})`);
    // cabeçotes só sobem com a tampa fora e descem antes de a tampa voltar
    const headBad = [];
    E.forEach((e, i) => { for (let k = 0; k < 6; k++) if (e.parts[`cabecote-${k + 1}`] > 0 && e.covers[k].p < 1) { headBad.push(`${k + 1}@${tOf(i).toFixed(2)}`); break; } });
    ok(!headBad.length, `1.2: cabeçote só sai com a tampa já na manta (${headBad.slice(0, 4).join(', ') || 'ok'})`);
    const ex = (t) => CH.engineAt(t).explode;
    let exBad = null; E.forEach((e, i) => { const t = tOf(i); if ((t < S0 + 0.5 && e.explode !== 0) || (t >= S0 + 3.2 && e.explode > 0.005)) exBad = exBad || `${t.toFixed(3)}: ${e.explode}`; });
    ok(!exBad && ex(58) > 0.99, `1.2: explode 0 até rel(s1.2, 0,5), 1 no meio, 0 a partir de rel(s1.2, 3,2) (${exBad || ex(58)})`);
    let runBad = null; E.forEach((e, i) => { const t = tOf(i); if ((t < S0 + 3.2 && e.run !== 0) || (t > S0 + 3.6 && e.run < 0.5)) runBad = runBad || `${t.toFixed(3)}: ${e.run}`; });
    ok(!runBad, `1.2: marcha lenta só depois de tudo montado e daí em diante (${runBad || 'ok'})`);
    // pessoas: elenco, velocidade, chegada e caixa de ferramentas
    ok(['mecanico', 'mecanico-2', 'eletricista'].every(id => CH.INNER_IDS.includes(id)) && I[0].mecanico?.frame === 'ship', `elenco do interior no referencial do navio (${CH.INNER_IDS.join(', ')})`);
    let fast = null;
    for (let i = 4; i < I.length; i += 4) for (const id of CH.INNER_IDS) { const v = dist(I[i][id].pos, I[i - 4][id].pos) / (4 * DT); if (v > 2.2 && (!fast || v > fast.v)) fast = { id, t: tOf(i), v }; }
    ok(!fast, `ninguém anda mais que 2,2 m/s no interior${fast ? ` (${fast.id} ${fast.v.toFixed(2)} m/s em ${fast.t.toFixed(2)} s)` : ''}`);
    const stanceA = CH.innerAt(S0 + 0.6).mecanico.pos, stanceB = CH.innerAt(S0 + 0.6)['mecanico-2'].pos, stanceE = CH.innerAt(S1 - 0.3).eletricista.pos;
    ok(dist(CH.innerAt(S0 - 3).mecanico.pos, stanceA) > 3 && dist(CH.innerAt(S0 - 3)['mecanico-2'].pos, stanceB) > 3 && dist(CH.innerAt(S1 - 2.5).eletricista.pos, stanceE) > 2.5, '1.2/1.3: mecânicos e eletricista chegam andando ao posto (estavam longe antes do beat)');
    const tb = (t) => CH.toolboxAt(t);
    const down = (() => { for (let i = 0; i < I.length; i++) if (CH.toolboxAt(tOf(i)).frame === 'floor') return tOf(i); return null; })();
    ok(tb(S0 - 2).frame === 'hand' && tb(S0 + 2).frame === 'floor' && tb(S1 + 1.5).frame === 'hand' && down && dist(CH.innerAt(down).mecanico.hands?.l || [0, 0, 0], tb(down).pos) < 0.05,
      `1.2: caixa de ferramentas na mão na chegada, no chão durante o serviço (pousada pela mão em ${down?.toFixed(2)} s) e na mão na saída`);
    // portas: cada uma começa a abrir com a mão direita do eletricista no puxador; terminam em 1,6 rad
    const doorBad = [];
    for (let d = 0; d < Bd.n; d++) {
      for (let i = 1; i < Bt.length; i++) {
        const a0 = Bt[i - 1].doors[d], a1 = Bt[i].doors[d];
        if (a1 > a0 + 1e-6 && a1 <= 0.5) { const h = I[i].eletricista.hands?.r; if (!h || dist(h, CH.handleAt(d, a1)) > 0.03) { doorBad.push(`${d + 1}@${tOf(i).toFixed(2)}`); break; } }
      }
    }
    ok(!doorBad.length && Bt[Bt.length - 1].doors.every(a => Math.abs(a - Bd.open) < 1e-3) && Bd.open === 1.6, `1.3: o eletricista abre cada porta com a mão no puxador; todas em 1,6 rad no fim (${doorBad.join(', ') || 'ok'})`);
    // varredura: sai da câmera térmica (mão esquerda) e só colore disjuntores de armário com a porta já aberta
    const camBad = [], scanBad = [];
    Bt.forEach((b, i) => {
      if (b.beam?.on && dist(b.beam.from, I[i].eletricista.hands?.l || [0, 0, 0]) > 0.12) camBad.push(tOf(i).toFixed(2));
      Bd.breakers.forEach((br, j) => { if (b.reveal[j] > 0 && b.doors[br.cab] < 0.6) scanBad.push(`${j}@${tOf(i).toFixed(2)}`); });
    });
    ok(!camBad.length && CH.boardAt(S1 - 0.5).thermal === 0 && CH.boardAt(S1 + 2.2).thermal === 1, `1.3: varredura térmica de 0 a 1 saindo da câmera na mão (${camBad.slice(0, 3).join(', ') || 'ok'})`);
    ok(!scanBad.length, `1.3: disjuntor só ganha cor térmica depois que a porta do armário abriu (${scanBad.slice(0, 3).join(', ') || 'ok'})`);
    // LOTO: cadeado do cinto para a mão e da mão para o disjuntor, só depois da varredura completa; acende depois
    const lockOn = (() => { for (let i = 0; i < Bt.length; i++) if (Bt[i].lock.frame === 'board') return i; return -1; })();
    ok(lockOn > 0 && Bt[lockOn].thermal === 1 && CH.boardAt(S1 - 1).lock.frame === 'belt' && Bt.some(b => b.lock.frame === 'hand') && dist(I[lockOn].eletricista.hands?.r || [0, 0, 0], gl0(Bd.lockAt)) < 0.04 && Bt[lockOn].lock.glow === 0 && CH.boardAt(tOf(lockOn) + 0.4).lock.glow > 0.5,
      `1.3: cadeado e etiqueta LOTO vão do cinto à mão e ao disjuntor depois da varredura e então acendem (preso em ${lockOn > 0 ? tOf(lockOn).toFixed(2) : '—'} s)`);
    function gl0(p) { return [Bd.at[0] + p[0], Bd.at[1] + p[1], Bd.at[2] + p[2]]; }
  }

  // (c) modelos isolados (machinery.js): peças nomeadas, vista explodida reversível, contornos, malhas fechadas, quadro
  const MCH = await builderProbe();
  ok(!MCH.error, `machinery.js monta no navegador ${MCH.error || ''}`);
  if (!MCH.error) {
    const NAMES = ['bloco', ...[1, 2, 3, 4, 5, 6].map(i => `cabecote-${i}`), ...[1, 2, 3, 4, 5, 6].map(i => `tampa-valvulas-${i}`), 'turbo', 'coletor', 'alternador', 'base', 'filtro-oleo', 'filtro-combustivel', 'tubulacao'];
    ok(NAMES.every(n => MCH.parts.includes(n) && MCH.found[n]) && MCH.parts.length === NAMES.length, `auxGenerator: as ${NAMES.length} peças nomeadas existem (${NAMES.filter(n => !MCH.found[n]).join(', ') || 'todas'})`);
    const shortMove = Object.entries(MCH.move).filter(([n, d]) => n !== 'base' && !(d >= 0.2)).map(([n, d]) => `${n} ${d}`);
    ok(!shortMove.length && MCH.move.base === 0, `setExplode(1): cada peça se afasta >= 0,2 m (a base é a referência fixa) (${shortMove.join(', ') || 'ok'}; base ${MCH.move.base})`);
    ok(MCH.restore < 1e-6, `setExplode(0): tudo volta à posição montada (erro ${MCH.restore})`);
    ok(MCH.contour.ok, `contornos ciano nas peças que se separam: apagados montado, acesos explodido (${MCH.contour.bad.join(', ') || 'ok'})`);
    ok(MCH.onMat.ok, `setExplode(1): as seis tampas pousam na manta (${MCH.onMat.bad.join(', ') || 'ok'})`);
    ok(MCH.run.moved > 1e-4 && MCH.run.moved < 0.01 && MCH.run.still === 0, `setRun: vibração de marcha lenta pequena no bloco, nada parado (${MCH.run.moved}, ${MCH.run.still})`);
    ok(MCH.open.length === 0 && MCH.meshes > 40, `sem arestas abertas no gerador e no quadro (${MCH.meshes} malhas; ${MCH.open.slice(0, 5).join(', ') || 'ok'})`);
    ok(MCH.sb.doors === 3 && MCH.sb.all.every(a => Math.abs(a - 1.6) < 1e-9) && MCH.sb.one.join() === '1.6,0,0' && MCH.sb.closed.every(a => a === 0), `switchboard: três portas, setDoor 0 → 1,6 rad, uma a uma (${MCH.sb.all.join(', ')} | ${MCH.sb.one.join(', ')})`);
    ok(MCH.sb.th0 === 0 && MCH.sb.thHalf > 0 && MCH.sb.thHalf < MCH.sb.total && MCH.sb.th1 === MCH.sb.total, `switchboard: setThermal varre os disjuntores de 0 a todos (${MCH.sb.th0}, ${MCH.sb.thHalf}, ${MCH.sb.th1}/${MCH.sb.total})`);
    ok(MCH.sb.lock0 === 0 && MCH.sb.lock1 > 0.5, `switchboard: setLock acende o LOTO (${MCH.sb.lock0} → ${MCH.sb.lock1})`);
  }

  // ============ Task 11 · hidráulica, incêndio, tanque, ventilação e automação (spec §9.6 linhas 1.4, 6.1–6.4) ============
  // (a) estado de cada unidade lido do módulo montado (status() de cada construtor, reunido no status do interior)
  {
    const h = (t) => g(t).hyd || {}, f = (t) => g(t).fire || {}, k = (t) => g(t).tank || {}, a = (t) => g(t).ahu || {}, u = (t) => g(t).auto || {};
    ok(h(rel('s1.4', 0.5)).boltsDone === 0 && h(rel('s1.4', 1.5)).boltsDone > 0 && h(rel('s1.4', 1.5)).boltsDone < 8 && h(rel('s1.4', 2.6)).boltsDone === 8,
      `1.4: boltsDone 0 → parcial → 8 dentro do beat (${h(rel('s1.4', 0.5)).boltsDone}, ${h(rel('s1.4', 1.5)).boltsDone}, ${h(rel('s1.4', 2.6)).boltsDone})`);
    ok(h(rel('s1.4', 1.5)).pressure === 0 && h(rel('s1.4', 2.8)).pressure > 0.9, `1.4: pressão só sobe depois do aperto (${h(rel('s1.4', 1.5)).pressure} → ${h(rel('s1.4', 2.8)).pressure})`);
    ok(f(rel('s6.1', 0.2)).pressure < 0.05 && f(rel('s6.1', 2.3)).pressure > 0.9, `6.1: rede de incêndio pressuriza 0 → 1 (${f(rel('s6.1', 0.2)).pressure} → ${f(rel('s6.1', 2.3)).pressure})`);
    ok(f(rel('s6.1', 1.9)).mist === 0 && f(rel('s6.1', 2.3)).mist > 0.5, `6.1: névoa liga em rel(s6.1, 2) (${f(rel('s6.1', 1.9)).mist} → ${f(rel('s6.1', 2.3)).mist})`);
    ok(f(rel('s6.1', 1.5)).detector === 0 && f(rel('s6.1', 2.3)).detector > 0.5, `6.1: detector só pisca depois do teste com a haste (${f(rel('s6.1', 1.5)).detector} → ${f(rel('s6.1', 2.3)).detector})`);
    ok(k(rel('s6.2', 0.3)).checks === 0 && k(rel('s6.2', 2.6)).checks === 4, `6.2: checks 0 → 4 (${k(rel('s6.2', 0.3)).checks} → ${k(rel('s6.2', 2.6)).checks})`);
    ok(a(rel('s6.3', 0.2)).filterOut === 0 && a(rel('s6.3', 1.4)).filterOut > 0.95 && a(rel('s6.3', 2.6)).filterOut === 0, `6.3: filterOut 0 → 1 → 0 (${a(rel('s6.3', 0.2)).filterOut} → ${a(rel('s6.3', 1.4)).filterOut} → ${a(rel('s6.3', 2.6)).filterOut})`);
    ok(u(rel('s6.4', 0.8)).sensorsLit === 0 && u(rel('s6.4', 2.6)).sensorsLit >= 8, `6.4: sensores acendem em sequência (${u(rel('s6.4', 0.8)).sensorsLit} → ${u(rel('s6.4', 2.6)).sensorsLit})`);
    const cast = ['tecnico-hidraulica', 'brigadista', 'tecnico-detector', 'tecnico-tanque', 'vigia-escotilha', 'tecnico-uta', 'operador'];
    ok(cast.every(id => id in (g(rel('s6.2', 1.5)).people || {})), `elenco da Task 11 no interior (${cast.filter(id => !(id in (g(rel('s6.2', 1.5)).people || {}))).join(', ') || 'todos'})`);
    const gear = g(rel('s6.2', 1.5)).gear?.['tecnico-tanque'] || [];
    ok(['respirador', 'lanterna', 'detector', 'cinto'].every(n => gear.includes(n)), `6.2: técnico do tanque com EPI de espaço confinado (${gear.join(', ') || 'nenhum'})`);
  }
  // (b) mão, ferramenta e peça no instante do toque, medidas nos objetos desenhados
  {
    const A = (t) => (Number.isFinite(t) && g(t).agree) || {};
    ok(A(P11.click).torqueNut < 0.01 && A(P11.click).torqueHand < 0.06, `1.4: torquímetro no 1º parafuso e na mão do técnico (${P11.click}: porca ${A(P11.click).torqueNut} m; mão ${A(P11.click).torqueHand} m)`);
    ok(A(P11.mark).markerHand < 0.06 && A(P11.mark).markerStripe < 0.01, `1.4: a marca de tinta cresce na ponta da caneta na mão (${P11.mark}: mão ${A(P11.mark).markerHand} m; ponta ${A(P11.mark).markerStripe} m)`);
    ok(A(P11.hose).hoseHand < 0.06, `6.1: a mangueira sai do carretel pela mão do brigadista (${P11.hose}: ${A(P11.hose).hoseHand} m)`);
    ok(A(P11.valve).valveHand < 0.06, `6.1: o volante do hidrante gira na mão (${P11.valve}: ${A(P11.valve).valveHand} m)`);
    ok(A(P11.smoke).poleHand < 0.06 && A(P11.smoke).poleCup < 0.05, `6.1: haste de fumaça na mão e no detector (${P11.smoke}: mão ${A(P11.smoke).poleHand} m; copo ${A(P11.smoke).poleCup} m)`);
    ok(A(P11.line).lineDring < 0.03 && A(P11.line).crankHand < 0.06, `6.2: linha de vida na argola dorsal do técnico e vigia na manivela (${P11.line}: argola ${A(P11.line).lineDring} m; manivela ${A(P11.line).crankHand} m)`);
    ok(A(P11.door).doorHand < 0.06, `6.3: a porta de acesso da UTA abre pela mão (${P11.door}: ${A(P11.door).doorHand} m)`);
    ok(A(P11.pull).filterHand < 0.06, `6.3: o filtro sai pela mão do técnico (${P11.pull}: ${A(P11.pull).filterHand} m)`);
    ok(A(P11.key).keyHand < 0.06, `6.4: o operador toca o console antes do sinal (${P11.key}: ${A(P11.key).keyHand} m)`);
  }
  // (c) coreografia pura: ordem e causa de cada passo
  const need11 = ['HYD', 'hydAt', 'nutOf', 'FIRE', 'fireAt', 'TANK', 'tankAt', 'AHU', 'ahuAt', 'TRAY', 'SENSORS', 'hmiAt'].filter(k => !(k in CH));
  ok(!need11.length, `choreo.js exporta a coreografia da Task 11 (${need11.join(', ') || 'ok'})`);
  if (!need11.length) {
    const DT = 1 / 240, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
    const body = (pos, ry, [x, y, z]) => [pos[0] + x * Math.cos(ry) + z * Math.sin(ry), pos[1] + y, pos[2] - x * Math.sin(ry) + z * Math.cos(ry)];
    // 1.4 · torque em estrela, porca a porca com o torquímetro nela; marca de tinta só depois, com a caneta; pressão por último
    const done = Array(8).fill(null), mk0 = Array(8).fill(null), mk1 = Array(8).fill(null), badH = [];
    for (let t = 60; t <= 68; t += DT) {
      const h = CH.hydAt(t), h2 = CH.hydAt(t + DT);
      for (let k = 0; k < 8; k++) {
        if (done[k] == null && h.torque[k] >= 1) done[k] = t;
        if (mk1[k] == null && h.mark[k] >= 1) mk1[k] = t;
        if (h2.torque[k] > h.torque[k] + 1e-9 && !(h.wrench && h.wrench.bolt === k && dist(h.wrench.tip, CH.nutOf(k)) < 0.008)) badH.push(`porca ${k} gira sem torquímetro @${t.toFixed(3)}`);
        if (h2.mark[k] > h.mark[k] + 1e-9) { if (mk0[k] == null) mk0[k] = t; if (!(h.torque[k] >= 1) || !(h.marker && h.marker.bolt === k)) badH.push(`marca ${k} sem aperto ou sem caneta @${t.toFixed(3)}`); }
      }
    }
    const order = [...done.keys()].sort((a, b) => done[a] - done[b]);
    ok(CH.HYD.order.join() === '0,4,2,6,1,5,3,7' && done.every(Number.isFinite) && order.join() === CH.HYD.order.join(), `1.4: aperto em estrela [0,4,2,6,1,5,3,7] (${order.join(',')})`);
    ok(done.every(v => v >= rel('s1.4') && v <= rel('s6.1')), `1.4: os 8 apertos dentro do beat (${done.map(v => v?.toFixed(2)).join(' ')})`);
    ok(!badH.length && mk1.every(Number.isFinite), `1.4: cada porca só gira com o torquímetro nela e só ganha marca de tinta depois, com a caneta (${badH.slice(0, 3).join('; ') || 'ok'})`);
    const pr0 = scanT(t => CH.hydAt(t).pressure > 0, 60, 68, DT), rod0 = scanT(t => CH.hydAt(t).rod > 0, 60, 68, DT);
    ok(pr0 > Math.max(...done) && pr0 >= Math.max(...mk1) && rod0 >= pr0, `1.4: pressão sobe depois do último aperto e da última marca; o cilindro só depois (${pr0}, ${rod0})`);
    // 6.1 · a mangueira só sai com a mão na ponta; acopla antes de abrir o volante; névoa em rel(s6.1, 2); detector depois da fumaça
    const badF = []; let coupled = null, opened = null, mist0 = null, smoke0 = null, det0 = null, nozzle0 = null;
    for (let t = 64; t <= 70; t += DT) {
      const f = CH.fireAt(t), f2 = CH.fireAt(t + DT), I2 = CH.innerAt(t), b = I2.brigadista, d = I2['tecnico-detector'];
      if (Math.abs(f2.hose.out - f.hose.out) > 1e-9 && !(b.hands?.r && b.hw?.r > 0.99 && dist(b.hands.r, f.hose.end) < 0.05)) badF.push(`mangueira sem mão @${t.toFixed(3)}`);
      if (f2.valve > f.valve + 1e-9 && !(b.hands?.l && b.hw?.l > 0.99 && Math.abs(dist(b.hands.l, CH.FIRE.wheel.c) - CH.FIRE.wheel.r) < 0.04)) badF.push(`volante sem mão @${t.toFixed(3)}`);
      if (f2.pole.ext !== f.pole.ext && !(d.hands?.r && d.hw?.r > 0.99 && dist(d.hands.r, f.pole.grip) < 0.05)) badF.push(`haste sem mão @${t.toFixed(3)}`);
      if (coupled == null && f.coupled) coupled = t;
      if (opened == null && f.valve >= 1) opened = t;
      if (nozzle0 == null && f.nozzleOpen > 0) nozzle0 = t;
      if (mist0 == null && f.mist > 0) mist0 = t;
      if (smoke0 == null && f.smoke > 0) smoke0 = t;
      if (det0 == null && f.detector > 0) det0 = t;
    }
    const pulled = scanT(t => CH.fireAt(t).hose.out > 0.05, 64, 70, DT);
    ok(!badF.length, `6.1: mangueira, volante e haste só se movem na mão de quem os opera (${badF.slice(0, 3).join('; ') || 'ok'})`);
    ok(pulled && coupled && opened && nozzle0 && mist0 && pulled < coupled && coupled < opened && opened <= nozzle0 && nozzle0 <= mist0 && Math.abs(mist0 - rel('s6.1', 2)) < 0.06,
      `6.1: puxa, acopla e abre; névoa em rel(s6.1, 2) (puxa ${pulled}, acopla ${coupled}, abre ${opened}, esguicho ${nozzle0}, névoa ${mist0})`);
    ok(smoke0 && det0 && det0 - smoke0 >= 0.3 && dist(CH.fireAt(smoke0 + 0.05).pole.cup, CH.FIRE.detector) < 0.05, `6.1: detector testado com a haste de fumaça e só então pisca (fumaça ${smoke0}, pisca ${det0})`);
    // 6.2 · vigia na boca de visita; técnico desce a escada com a linha de vida pagando; checks acendem um a um
    const k0 = rel('s6.2'), k1 = rel('s6.3'), badT = [], steps = [];
    let prev = 0, y0 = null, yEnd = null;
    for (let t = k0 - 0.5; t <= k1; t += DT) {
      const k = CH.tankAt(t), I2 = CH.innerAt(t), v = I2['vigia-escotilha'], te = I2['tecnico-tanque'];
      if (t >= k0 && flat(v.pos, CH.TANK.manhole) > 1.0) badT.push(`vigia a ${flat(v.pos, CH.TANK.manhole).toFixed(2)} m @${t.toFixed(2)}`);
      if (k.clipped && dist(k.line.bottom, body(te.pos, te.ry, CH.TANK.dring)) > 0.01) badT.push(`linha fora da argola @${t.toFixed(2)}`);
      if (k.clipped && Math.abs(k.line.len - dist(k.line.top, k.line.bottom)) > 1e-6) badT.push(`comprimento @${t.toFixed(2)}`);
      if (te.pos[1] < CH.TANK.manhole[1] - 0.1 && !k.clipped) badT.push(`desce sem linha @${t.toFixed(2)}`);
      if (te.pos[1] < CH.TANK.manhole[1] - 0.1 && te.pos[1] > CH.TANK.floor + 0.1 && flat(te.pos, CH.TANK.ladder) > 0.45) badT.push(`fora da escada @${t.toFixed(2)}`);
      const c = Math.floor(k.checks + 1e-9); if (c > prev) { steps.push(t); prev = c; }
      if (t <= k0) y0 = te.pos[1]; yEnd = te.pos[1];
    }
    ok(!badT.length, `6.2: vigia na boca de visita; técnico desce pela escada preso à linha de vida que paga junto (${badT.slice(0, 3).join('; ') || 'ok'})`);
    ok(y0 >= CH.TANK.manhole[1] - 0.05 && yEnd <= CH.TANK.floor + 0.15, `6.2: técnico do teto ao fundo do tanque dentro do beat (${y0?.toFixed(2)} → ${yEnd?.toFixed(2)})`);
    ok(steps.length === 4 && steps.every((s, i) => i === 0 || s - steps[i - 1] >= 0.2) && steps[0] > k0 && steps[3] < k1, `6.2: os 4 checks acendem um a um (${steps.map(s => s.toFixed(2)).join(' ')})`);
    // 6.3 · porta pela mão no puxador; filtro velho sai e o novo entra sempre com a mão do técnico nele (no carrinho, só com o carrinho nas duas mãos)
    const badA = [];
    for (let t = 71; t <= 76; t += DT) {
      const a = CH.ahuAt(t), a2 = CH.ahuAt(t + DT), p = CH.innerAt(t)['tecnico-uta'], hs = ['l', 'r'].filter(s => p.hands?.[s] && p.hw?.[s] > 0.99).map(s => p.hands[s]);
      if (a2.door !== a.door && !hs.some(h => dist(h, CH.AHU.handleAt(a.door)) < 0.05)) badA.push(`porta @${t.toFixed(3)}`);
      // no carrinho, o filtro só anda com o carrinho empurrado pelas duas mãos na barra
      const pushed = a.cart && hs.length === 2 && a.cart.grips.every(gp => hs.some(h => dist(h, gp) < 0.06));
      for (const n of ['old', 'fresh']) if (dist(a2[n].pos, a[n].pos) > 1e-7 && !hs.some(h => CH.AHU.gripsOf(a[n]).some(gp => dist(h, gp) < 0.06)) && !(a[n].inCart && pushed)) badA.push(`filtro ${n} @${t.toFixed(3)}`);
    }
    ok(!badA.length, `6.3: porta e filtros só se movem na mão do técnico (${badA.slice(0, 3).join('; ') || 'ok'})`);
    // 6.4 · o operador toca o console; o sinal viaja pela eletrocalha e acende os sensores na ordem da distância
    const key = scanT(t => CH.hmiAt(t).key > 0.5, 74, 78, DT), lit = CH.SENSORS.map((_, i) => scanT(t => CH.hmiAt(t).lit[i] > 0.5, 74, 79, DT));
    const byDist = [...CH.SENSORS.keys()].sort((a, b) => CH.TRAY.tapS[a] - CH.TRAY.tapS[b]), byTime = [...CH.SENSORS.keys()].sort((a, b) => lit[a] - lit[b]);
    ok(CH.SENSORS.length >= 8 && lit.every(Number.isFinite) && byTime.join() === byDist.join() && key < Math.min(...lit), `6.4: sinal viaja pela eletrocalha e acende os ${CH.SENSORS.length} sensores em ordem, depois da tecla (${key}; ${lit.map(v => v?.toFixed(2)).join(' ')})`);
    const op = CH.innerAt(key);
    ok(op.operador?.pose?.name === 'seated' && op.operador.hands?.r && dist(op.operador.hands.r, CH.HMI_KEY) < 0.03, `6.4: operador sentado com a mão na tecla (${op.operador?.pose?.name})`);
    // pessoas: chegam andando (longe antes do beat), ninguém passa de 2,2 m/s no plano
    const arrive = [['tecnico-hidraulica', 's1.4', 1.2], ['brigadista', 's6.1', 1.2], ['tecnico-detector', 's6.1', 1.0], ['tecnico-tanque', 's6.2', 0.8], ['vigia-escotilha', 's6.2', 0.8], ['tecnico-uta', 's6.3', 1.2], ['operador', 's6.4', 1.0]];
    const late = arrive.filter(([id, b, d]) => !(flat(CH.innerAt(rel(b) - 1.5)[id].pos, CH.innerAt(rel(b) + 1.2)[id].pos) > d)).map(([id]) => id);
    ok(!late.length, `cada pessoa da Task 11 chega andando ao posto (${late.join(', ') || 'ok'})`);
    let fast = null;
    for (let t = 60; t <= 79; t += 4 * DT) { const a = CH.innerAt(t), b = CH.innerAt(t + 4 * DT); for (const id of CH.INNER_IDS) { const v = flat(a[id].pos, b[id].pos) / (4 * DT); if (v > 2.2 && (!fast || v > fast.v)) fast = { id, t, v }; } }
    ok(!fast, `ninguém anda mais que 2,2 m/s (60–79 s)${fast ? ` (${fast.id} ${fast.v.toFixed(2)} m/s em ${fast.t.toFixed(2)} s)` : ''}`);
  }
  // (d) modelos isolados (systems.js): peças nomeadas, setters e status, malhas fechadas
  const SY = await systemsProbe();
  ok(!SY.error, `systems.js monta no navegador ${SY.error || ''}`);
  if (!SY.error) {
    const miss = Object.entries(SY.need).filter(([, n]) => !(n.found >= n.min)).map(([k, n]) => `${k} ${n.found}/${n.min}`);
    ok(!miss.length, `peças nomeadas de cada unidade (${miss.join(', ') || 'todas'})`);
    ok(SY.hyd.b0 === 0 && SY.hyd.b8 === 8 && SY.hyd.p1 === 1 && SY.hyd.p0 === 0, `hydraulicUnit: setBolts/setPressure → status (${JSON.stringify(SY.hyd)})`);
    ok(SY.fire.p === 1 && SY.fire.m === 1 && SY.fire.d === 1 && SY.fire.z === 0, `fireMain: setPressure/setMist/setDetector → status (${JSON.stringify(SY.fire)})`);
    ok(SY.tank.c0 === 0 && SY.tank.c2 === 2 && SY.tank.c4 === 4, `confinedTank: setChecks → status (${JSON.stringify(SY.tank)})`);
    ok(SY.ahu.seated === 0 && SY.ahu.out === 1 && SY.ahu.fan, `hvacUnit: filterOut medido pela posição dos filtros; ventilador gira (${JSON.stringify(SY.ahu)})`);
    ok(SY.auto.l0 === 0 && SY.auto.l8 >= 8, `automationConsole: setLit → sensorsLit (${JSON.stringify(SY.auto)})`);
    ok(SY.open.length === 0 && SY.meshes > 120, `sem arestas abertas nas cinco unidades (${SY.meshes} malhas; ${SY.open.slice(0, 5).join(', ') || 'ok'})`);
  }
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})();

// Task 10: sonda dos modelos isolados (machinery.js) numa página em branco com o importmap do three
async function builderProbe() {
  const fs = require('fs'), http = require('http'), { chromium } = require('playwright');
  const HF = path.join(__dirname, '..', 'hf');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.css': 'text/css' };
  const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (u === '/__blank.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
    const p = path.join(HF, decodeURIComponent(u));
    fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await b.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(`http://localhost:${srv.address().port}/__blank.html`);
    const r = await page.evaluate(async () => {
      try {
        const THREE = await import('three');
        const { auxGenerator, switchboard } = await import('./assets/world/machinery.js');
        const { openEdges } = await import('./assets/world/integrity.js');
        const r3 = (v) => Math.round(v * 1e4) / 1e4;
        const G = auxGenerator({}), out = { parts: G.parts, found: {}, move: {}, open: [], meshes: 0 };
        const P = {}, Q = {}, wp = (o) => { o.updateWorldMatrix(true, false); return o.getWorldPosition(new THREE.Vector3()); };
        G.setExplode(0); G.setRun(0, 0); G.group.updateMatrixWorld(true);
        for (const n of G.parts) { const o = G.group.getObjectByName(n); out.found[n] = !!o; if (o) { P[n] = wp(o); Q[n] = o.getWorldQuaternion(new THREE.Quaternion()); } }
        G.setExplode(1); G.group.updateMatrixWorld(true);
        for (const n of G.parts) { const o = G.group.getObjectByName(n); if (o) out.move[n] = r3(wp(o).distanceTo(P[n])); }
        // contornos acesos e tampas na manta, com tudo explodido
        const bad = [], mat = new THREE.Box3().setFromObject(G.group.getObjectByName('manta')), onBad = [];
        for (const n of G.parts) { if (n === 'base') continue; const c = G.group.getObjectByName(n).userData.contour; if (!c || !(c.material.opacity >= 0.6)) bad.push(n + '↑'); }
        for (let i = 1; i <= 6; i++) {
          const bb = new THREE.Box3().setFromObject(G.group.getObjectByName(`tampa-valvulas-${i}`)), c = bb.getCenter(new THREE.Vector3());
          if (!(Math.abs(bb.min.y - mat.max.y) < 0.01 && c.x > mat.min.x && c.x < mat.max.x && c.z > mat.min.z && c.z < mat.max.z)) onBad.push(i);
        }
        G.setExplode(0); G.group.updateMatrixWorld(true);
        let err = 0; for (const n of G.parts) { const o = G.group.getObjectByName(n); err = Math.max(err, wp(o).distanceTo(P[n]), 1 - Math.abs(o.getWorldQuaternion(new THREE.Quaternion()).dot(Q[n]))); }
        out.restore = err;
        for (const n of G.parts) { if (n === 'base') continue; const c = G.group.getObjectByName(n).userData.contour; if (!c || c.material.opacity !== 0) bad.push(n + '↓'); }
        out.contour = { ok: !bad.length, bad }; out.onMat = { ok: !onBad.length, bad: onBad };
        // marcha lenta: o bloco vibra pouco com run = 1 e nada se mexe com run = 0
        const bl = G.group.getObjectByName('bloco');
        G.setRun(1, 0.013); G.group.updateMatrixWorld(true); const a = wp(bl);
        G.setRun(1, 0.031); G.group.updateMatrixWorld(true); const c2 = wp(bl);
        G.setRun(0, 0.031); G.group.updateMatrixWorld(true); const z0 = wp(bl);
        out.run = { moved: r3(a.distanceTo(c2)), still: r3(z0.distanceTo(P.bloco)) };
        // quadro elétrico
        const S = switchboard({});
        const ang = () => S.doors.map(h => r3(Math.abs(h.rotation.y)));
        S.setDoor(1); const all = ang(); S.setDoor([1, 0, 0]); const one = ang(); S.setDoor(0); const closed = ang();
        S.setThermal(0); const th0 = S.revealed(); S.setThermal(0.5); const thHalf = S.revealed(); S.setThermal(1); const th1 = S.revealed();
        S.setLock(0); const lock0 = S.lockGlow(); S.setLock(1); const lock1 = S.lockGlow();
        out.sb = { doors: S.doors.length, all, one, closed, th0, thHalf, th1, total: S.breakers, lock0, lock1 };
        // malhas fechadas (planos de etiqueta e efeitos marcados userData.open ficam de fora)
        for (const root of [G.group, S.group]) root.traverse(o => { if (!o.isMesh || o.userData.open || o.isLineSegments2) return; out.meshes++; const n = openEdges(o); if (n) out.open.push(`${o.name || o.parent?.name || o.geometry.type}:${n}`); });
        return out;
      } catch (e) { return { error: e.message + ' ' + (e.stack || '').split('\n')[1] }; }
    });
    if (errs.length && !r.error) r.error = errs[0];
    return r;
  } finally { await b.close(); srv.close(); }
}

// Task 11: sonda das unidades isoladas (systems.js)
async function systemsProbe() {
  const fs = require('fs'), http = require('http'), { chromium } = require('playwright');
  const HF = path.join(__dirname, '..', 'hf');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.css': 'text/css' };
  const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (u === '/__blank.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
    const p = path.join(HF, decodeURIComponent(u));
    fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await b.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(`http://localhost:${srv.address().port}/__blank.html`);
    const r = await page.evaluate(async () => {
      try {
        const SYS = await import('./assets/world/systems.js');
        const { openEdges } = await import('./assets/world/integrity.js');
        const out = { need: {}, open: [], meshes: 0 };
        const H = SYS.hydraulicUnit({}), F = SYS.fireMain({}), T = SYS.confinedTank({}), A = SYS.hvacUnit({}), U = SYS.automationConsole({});
        const count = (root, re) => { let n = 0; root.traverse(o => { if (re.test(o.name)) n++; }); return n; };
        const need = (k, root, re, min = 1) => { out.need[k] = { found: count(root, re), min }; };
        need('flange', H.group, /^flange$/); need('porca', H.group, /^porca-\d$/, 8); need('marca-tinta', H.group, /^marca-tinta-\d$/, 8); need('manometro', H.group, /^manometro$/);
        need('hidrante', F.group, /^hidrante$/); need('mangueira', F.group, /^mangueira$/); need('carretel', F.group, /^carretel$/); need('aspersor', F.group, /^aspersor$/);
        need('detector', F.group, /^detector-teste$/); need('extintor', F.group, /^extintor$/, 2);
        need('reforco', T.group, /^reforco$/, 8); need('boca-de-visita', T.group, /^boca-de-visita$/); need('escada', T.group, /^escada$/); need('tripe', T.group, /^tripe$/); need('painel-checks', T.group, /^painel-checks$/);
        need('porta-acesso', A.group, /^porta-acesso$/); need('ventilador', A.group, /^ventilador$/); need('filtro-uta', A.group, /^filtro-uta$/); need('filtro-uta-novo', A.group, /^filtro-uta-novo$/);
        need('tela', U.group, /^tela$/); need('teclado', U.group, /^teclado$/); need('cadeira', U.group, /^cadeira$/);
        H.setBolts(Array(8).fill(0), Array(8).fill(0)); H.setPressure(0); const b0 = H.status().boltsDone, p0 = H.status().pressure;
        H.setBolts(Array(8).fill(1), Array(8).fill(1)); H.setPressure(1); out.hyd = { b0, p0, b8: H.status().boltsDone, p1: H.status().pressure };
        F.setPressure(0); F.setMist(0); F.setDetector(0); const z = F.status().pressure + F.status().mist + F.status().detector;
        F.setPressure(1); F.setMist(1); F.setDetector(1); out.fire = { p: F.status().pressure, m: F.status().mist, d: F.status().detector, z };
        T.setChecks(0); const c0 = T.status().checks; T.setChecks(2.5); const c2 = T.status().checks; T.setChecks(4); out.tank = { c0, c2, c4: T.status().checks };
        A.setFilters({ pos: A.slot.toArray(), rz: 0 }, { pos: [A.slot.x + 0.9, A.slot.y, A.slot.z - 1.6], rz: 0.1 }); const seated = A.status().filterOut;
        A.setFilters({ pos: [A.slot.x - 0.6, A.slot.y - 0.2, A.slot.z - 1.5], rz: 0.1 }, { pos: [A.slot.x + 0.9, A.slot.y, A.slot.z - 1.6], rz: 0.1 }); const outF = A.status().filterOut;
        A.setFan(0); const f0 = A.group.getObjectByName('ventilador').rotation.z; A.setFan(1.3); const fan = A.group.getObjectByName('ventilador').rotation.z !== f0;
        out.ahu = { seated, out: outF, fan };
        U.setLit(Array(8).fill(0)); const l0 = U.status().sensorsLit; U.setLit(Array(8).fill(1)); out.auto = { l0, l8: U.status().sensorsLit };
        for (const root of [H.group, F.group, T.group, A.group, U.group]) root.traverse(o => { if (!o.isMesh || o.userData.open || o.isLineSegments2) return; out.meshes++; const n = openEdges(o); if (n) out.open.push(`${o.name || o.parent?.name || o.geometry.type}:${n}`); });
        return out;
      } catch (e) { return { error: e.message + ' ' + (e.stack || '').split('\n')[1] }; }
    });
    if (errs.length && !r.error) r.error = errs[0];
    return r;
  } finally { await b.close(); srv.close(); }
}
