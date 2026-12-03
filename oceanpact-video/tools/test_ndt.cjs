// node tools/test_ndt.cjs — inspeções e ensaios (ndt.js; spec 1:48–1:59, beats s5.1–s5.4):
//   5.1 macro do yoke de partículas magnéticas na solda do 1.1: as partículas fluorescentes convergem para a linha da trinca
//       em função de svc['5.1']; corte por forma (trinca → linha de base) para a tela do ultrassom, com o eco da falha subindo
//       quando a sonda chega à trinca;
//   5.2 peso de teste (bolsa d'água) suspenso no gancho do guindaste do Parcel, célula de carga com leitura gráfica sem número
//       e área isolada (safety['5.2']);
//   5.3 manômetro na bomba comparadora com calibrador digital ao lado; o ponteiro oscila e estabiliza no valor de referência;
//   5.4 turco da baleeira de bombordo inspecionado por prestador: varredura de luz pelo turco e etiqueta verde no fim.
// Nada aparece fora do ato 5 (t = 49,5 no raio-X, 100 no clímax, 125 na partida). Tudo fica no grupo do navio.
// Sonda: ndtDemo(tex) monta o Parcel (com balanço) + ndt.
const { execFileSync } = require('child_process');
const path = require('path');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [49.5, 100, 108.3, 109.0, 109.6, 110.0, 110.5, 111.3, 112.5, 113.3, 114.0, 114.6, 115.0, 115.6, 116.2, 117.2, 118.5, 125];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'ndt.js', 'ndtDemo', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 500000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-400))}`);
const g = (t) => S[t] || {};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const r3 = (v) => Math.round(v * 1000) / 1000;

(async () => {
  const D = await import('../hf/assets/world/director.js');
  const { CUTS } = await import('../hf/assets/world/timeline.js');
  const { stateAt, INSPECT, inspectAt, SPOTS, shipToWorld, toShipLocal, BERTH, camPathAt, rideShip } = D;
  ok(INSPECT && typeof inspectAt === 'function' && typeof camPathAt === 'function' && typeof rideShip === 'function', 'diretor expõe INSPECT, inspectAt, camPathAt e rideShip');
  if (!INSPECT || typeof inspectAt !== 'function') { console.log(`\n${fails} falha(s)`); process.exit(1); }
  const I = inspectAt;

  // ---- diretor: andamento dos ensaios ----
  ok(I(108.2).pm.conv < 0.05 && I(109.6).pm.conv > 0.98 && I(108.9).pm.conv > I(108.6).pm.conv,
    `5.1 convergência das partículas cresce ao longo do beat (${[108.2, 108.6, 108.9, 109.6].map(t => r3(I(t).pm.conv))})`);
  ok(CUTS.includes(INSPECT.ut.cut) && INSPECT.ut.cut > 109 && INSPECT.ut.cut < 110.2, `corte por forma da trinca para a onda do ultrassom em ${INSPECT.ut.cut} s (cortes ${CUTS})`);
  const echo = (t) => I(t).ut.echo;
  ok(echo(INSPECT.ut.cut + 0.05) < 0.15 && Math.max(...[110.2, 110.4, 110.6].map(echo)) > 0.8 && I(110.6).ut.probe > I(110.0).ut.probe,
    `5.1 ultrassom: a sonda anda pela solda e o eco da falha sobe ao chegar à trinca (${[INSPECT.ut.cut + 0.05, 110.0, 110.2, 110.4, 110.6].map(t => r3(echo(t)))})`);
  ok(I(111.1).load.fill < 0.05 && I(113.2).load.fill > 0.98 && I(113.5).load.hold > 0.9 && I(112.4).load.hold < 0.1,
    `5.2 bolsa enche durante o beat e a carga é mantida no fim (${[111.1, 112.4, 113.2].map(t => r3(I(t).load.fill))}, hold ${r3(I(113.5).load.hold)})`);
  const G = INSPECT.gauge, nd = (t) => I(t).gauge.needle;
  let peak = 0; for (let t = G.step; t < G.step + 0.8; t += 0.01) peak = Math.max(peak, nd(t));
  ok(nd(114.0) < 0.01 && Math.abs(nd(115.6) - G.target) < 0.004 && peak > G.target + 0.03 && Math.abs(I(115.6).gauge.ref - G.target) < 1e-3,
    `5.3 ponteiro sobe, passa do valor, oscila e estabiliza na referência (${r3(nd(114.0))} → pico ${r3(peak)} → ${r3(nd(115.6))}; alvo ${G.target})`);
  ok(I(115.0).gauge.ok < 0.1 && I(115.6).gauge.ok > 0.9, `5.3 calibrador marca OK só depois do ponteiro estabilizar (${r3(I(115.0).gauge.ok)}, ${r3(I(115.6).gauge.ok)})`);
  const sc = [116.2, 116.8, 117.4, 117.9].map(t => I(t).davit.scan);
  ok(sc.every((v, i) => !i || v > sc[i - 1]) && sc[0] < 0.05 && sc[3] > 0.95 && I(117.2).davit.ok === 0 && I(118.5).davit.ok > 0.9,
    `5.4 varredura percorre o turco e só então fica verde (${sc.map(r3)}, ok ${r3(I(118.5).davit.ok)})`);

  // ---- câmera presa ao navio nas inspeções (macros não tremem com o balanço) ----
  const near = (a, b) => dist(a, b) < 1e-9;
  ok([108.5, 109.2, 110.2, 112.5, 115.0, 117.5].every(t => { const s = stateAt(t), c = camPathAt(t); return near(s.cam.pos, rideShip(c.pos, s.ship, s.bob)) && near(s.cam.target, rideShip(c.target, s.ship, s.bob)); })
    && [60, 125].every(t => near(stateAt(t).cam.pos, camPathAt(t).pos)),
    'no ato 5 a câmera acompanha o balanço do navio (fora dele, não)');
  const s0 = stateAt(112.5), q = [3, 5, 7];
  const lq = toShipLocal(BERTH, q), rq = rideShip(q, s0.ship, s0.bob);
  ok(dist(rq, q) > 1e-4 && dist(rideShip(shipToWorld(...lq), { ...s0.ship }, { roll: 0, pitch: 0, heave: 0 }), q) < 1e-9, `rideShip aplica balanço e arfagem em torno do navio (${rq.map(r3)})`);

  // ---- módulo: só no ato 5, tudo no navio ----
  ok([49.5, 100, 125].every(t => g(t).visible === false) && [108.3, 112.5, 115.0, 118.5].every(t => g(t).visible === true),
    `nada fora do ato 5 (49,5 s no raio-X, clímax, partida): ${[49.5, 100, 125].map(t => g(t).visible)}`);
  ok(g(112.5).onShip === true, 'peças do ensaio no grupo do navio (acompanham balanço e partida)');

  // 5.1 partículas magnéticas
  const P0 = g(108.3).pm || {}, P1 = g(109.6).pm || {};
  ok(P0.count >= 1200 && P0.meanDist > 0.02 && P1.meanDist < 0.002 && P1.glow > P0.glow,
    `5.1 partículas convergem para a linha da trinca (${P0.count} partículas; distância média ${r3(P0.meanDist)} → ${P1.meanDist} m; brilho ${P0.glow} → ${P1.glow})`);
  ok(P1.yokeOnWeld === true && P1.crackOnToe === true && dist(SPOTS.ndt, P1.crackWorld || [1e3, 0, 0]) < 0.03,
    `5.1 yoke montado sobre o cordão do 1.1, trinca na margem do cordão, SPOTS.ndt na trinca (${(P1.crackWorld || []).map(r3)})`);
  const U0 = g(110.0).ut || {}, U1 = g(110.5).ut || {};
  ok(U1.echo > 0.8 && U0.echo < U1.echo && U1.probeOnPlate === true && Math.abs((U1.probeX ?? 0) - (U0.probeX ?? 0)) > 0.03 && U1.screen === true,
    `5.1 sonda de ultrassom na chapa, andando pela solda, eco na tela (${r3(U0.echo || 0)} → ${r3(U1.echo || 0)})`);

  // 5.2 teste de carga
  const L = g(112.5).load || {}, La = g(111.3).load || {}, Lb = g(113.3).load || {};
  ok(L.hookGap < 0.03 && L.clearance > 0.2 && L.cell === true, `5.2 bolsa pendurada no gancho do guindaste (folga ${r3(L.hookGap ?? 9)} m) com célula de carga, ${r3(L.clearance ?? 0)} m acima do convés`);
  ok(Lb.volume > 3 * La.volume && Math.abs(Lb.reading - Lb.fill) < 1e-6 && Lb.digits === false,
    `5.2 bolsa enche (${r3(La.volume || 0)} → ${r3(Lb.volume || 0)}) e a leitura gráfica acompanha, sem número`);
  ok(L.zone === true && (g(116.2).load || {}).zone === false && dist(SPOTS.loadTest, L.cellWorld || [1e3, 0, 0]) < 0.05,
    `5.2 área isolada acesa durante o teste e SPOTS.loadTest na célula de carga (${(L.cellWorld || []).map(r3)})`);

  // 5.3 calibração
  const C0 = g(114.6).gauge || {}, C1 = g(115.6).gauge || {};
  ok(Math.abs(C1.needleDeg - C1.targetDeg) < 0.5 && Math.abs(C0.needleDeg - C1.targetDeg) > 2 && dist(SPOTS.gauge, C1.dialWorld || [1e3, 0, 0]) < 0.03,
    `5.3 ponteiro do manômetro estabiliza no alvo (${r3(C0.needleDeg ?? 0)}° → ${r3(C1.needleDeg ?? 0)}°, alvo ${r3(C1.targetDeg ?? 0)}°)`);
  ok(C1.calibrator === true && C1.facingCam > 0.8, `5.3 calibrador digital ao lado e mostrador virado para a câmera (${r3(C1.facingCam ?? 0)})`);

  // 5.4 salvatagem
  const V0 = g(116.2).davit || {}, V1 = g(118.5).davit || {};
  ok(V0.tag === 'pendente' && V1.tag === 'ok' && V1.inspectorGap < 2.0 && dist(SPOTS.davit, V1.postWorld || [1e3, 0, 0]) < 0.1,
    `5.4 inspetor junto ao turco (${r3(V1.inspectorGap ?? 9)} m) e etiqueta de pendente para ok`);

  console.log(`\n${fails} falha(s)`);
  process.exit(fails ? 1 : 0);
})();
