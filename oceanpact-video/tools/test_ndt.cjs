// node tools/test_ndt.cjs — ato Prova (ndt.js + diretor; spec v2 §7 1:52–2:08,5, §8 e tabela §9.6), Task 15:
//   5.1 END na solda do 1.1, um método por vez em janelas seguidas (VT, LP, PM, UT), sempre pela mão do inspetor: lanterna e
//       calibre, spray vermelho → pano → revelador branco → indicação vermelha, yoke + tinta fluorescente sob a luz UV, gel e
//       cabeçote de ultrassom. Cada indicação aparece no instante do resultado e onde o método toca; o material (penetrante,
//       revelador, película de partículas, gel) só cresce junto do bico da ferramenta ativa;
//   5.2 bolsa d'água no gancho do guindaste de ré, cheia pela mangueira da bomba; a curva da célula de carga cresce com o
//       enchimento até a linha de prova, com a área isolada acesa;
//   5.3 laboratório-contêiner no cais: o técnico abre a porta com a mão, entra e aciona a bomba de comparação; o ponteiro do
//       manômetro de bordo só sobe com o bombeamento e converge para o padrão; 5 pontos instrumento × padrão sobre a reta;
//   5.4 salvatagem em quatro fases (inspeção, arriamento, liberação, recolhimento): o turco gira os braços para fora, a baleeira
//       de boreste desce até a água e volta; a alavanca de liberação é puxada à vista pelo patrão e o tripulante comanda o
//       freio do guincho; balsas em casulo no trilho no quadro;
//   nenhum número em nenhum painel ou tela; nada fora do ato.
// Sonda: ndtDemo(tex) monta o Parcel (com balanço) + ndt.
const { execFileSync } = require('child_process');
const path = require('path');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const r3 = (v) => Math.round(v * 1000) / 1000;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

(async () => {
  const { rel, beat } = await import('../hf/assets/world/timeline.js');
  const D = await import('../hf/assets/world/director.js');
  const { stateAt, INSPECT, inspectAt, SPOTS, QUAY, camPathAt, rideShip } = D;
  ok(INSPECT && typeof inspectAt === 'function' && INSPECT.methods?.length === 4 && INSPECT.calib?.pts?.length === 5 && INSPECT.davit?.phases?.length === 5,
    'diretor expõe INSPECT (methods ×4, calib.pts ×5, davit.phases) e inspectAt');
  if (!INSPECT?.methods || !INSPECT?.davit?.phases || !INSPECT?.calib?.pts) { console.log(`\n${fails} falha(s)`); process.exit(1); }
  const I = inspectAt, MT = INSPECT.methods, PH = INSPECT.davit.phases, B51 = beat('s5.1'), B53 = beat('s5.3'), B54 = beat('s5.4');
  const frames = (a, b, fps = 60) => { const out = []; for (let i = Math.ceil(a * fps); i <= Math.floor(b * fps); i++) out.push(i / fps); return out; };

  // ================================================================ diretor
  // ---- 5.1 métodos em janelas seguidas, cada indicação no instante do resultado
  ok(MT.map(m => m.key).join(' ') === 'VT LP PM UT' && MT.every((m, i) => m.t0 < m.result && m.result < m.t1 && (!i || Math.abs(m.t0 - MT[i - 1].t1) < 1e-9))
    && Math.abs(MT[0].t0 - rel('tide', 0.55)) < 1e-9 && Math.abs(MT[3].t1 - B51.t1) < 1e-9,
    `5.1 janelas VT, LP, PM, UT seguidas do corte da Maré ao fim do beat (${MT.map(m => `${m.key} ${r3(m.t0)}–${r3(m.t1)}`).join(', ')})`);
  const seq = frames(MT[0].t0 - 0.3, B51.t1 + 0.3).map(t => I(t).method);
  ok(seq.every((m, i) => !i || m >= seq[i - 1] || (seq[i - 1] === 3 && m === -1)) && MT.every((m, k) => I((m.t0 + m.t1) / 2).method === k) && I(MT[0].t0 - 0.05).method === -1 && I(B51.t1 + 0.05).method === -1,
    `5.1 método ativo em ordem (${MT.map((m, k) => I((m.t0 + m.t1) / 2).method).join(',')}; fora do beat ${I(MT[0].t0 - 0.05).method}/${I(B51.t1 + 0.05).method})`);
  ok(MT.every((m, k) => I(m.result - 0.05).ind[k] < 0.05 && I(m.result + 0.25).ind[k] > 0.9),
    `5.1 cada indicação surge no instante do resultado (${MT.map((m, k) => `${m.key} ${r3(I(m.result - 0.05).ind[k])}→${r3(I(m.result + 0.25).ind[k])}`).join(', ')})`);
  const st = frames(MT[1].t0, MT[1].t1).map(t => I(t).lp.stage);
  ok(st.every((v, i) => !i || v >= st[i - 1]) && [0, 1, 2].every(v => st.includes(v)) && I(MT[1].result - 0.02).lp.stage === 1 && I(MT[1].result + 0.02).lp.stage === 2,
    `5.1 LP passa por 0 (penetrante) → 1 (revelador) → 2 (indicação, no resultado) (${[...new Set(st)].join('→')})`);
  ok(I(MT[2].t0).pm.conv < 0.05 && I(MT[2].result).pm.conv > 0.98 && I((MT[2].t0 + MT[2].result) / 2).pm.conv > I(MT[2].t0 + 0.1).pm.conv,
    `5.1 PM: partículas convergem até o resultado (${[MT[2].t0, (MT[2].t0 + MT[2].result) / 2, MT[2].result].map(t => r3(I(t).pm.conv))})`);
  ok(I(MT[3].t0 + 0.05).ut.echo < 0.15 && I(MT[3].result).ut.echo > 0.8 && I(MT[3].result).ut.probe > I(MT[3].t0 + 0.4).ut.probe,
    `5.1 UT: o cabeçote anda pela solda e o eco sobe no resultado (${r3(I(MT[3].t0 + 0.05).ut.echo)} → ${r3(I(MT[3].result).ut.echo)})`);

  // ---- 5.2 a curva cresce com o enchimento até a linha de prova, área isolada acesa
  const LT = frames(beat('s5.2').t0, beat('s5.2').t1, 30), Ls = LT.map(t => I(t).load);
  ok(Ls.every((l, i) => Math.abs(l.curve - l.fill) < 1e-9 && (!i || (l.fill >= Ls[i - 1].fill - 1e-12 && l.curve <= 1 + 1e-9))) && Ls[0].fill < 0.01 && Math.max(...Ls.map(l => l.curve)) > 0.999,
    `5.2 a curva acompanha o enchimento e chega à linha de prova (${r3(Ls[0].curve)} → ${r3(Math.max(...Ls.map(l => l.curve)))})`);
  const dark = LT.filter((t, i) => Ls[i].curve > 0.01 && stateAt(t).safety['5.2'] < 0.9);
  ok(dark.length === 0, `5.2 área isolada acesa enquanto há carga (${dark.length ? 'apagada em ' + dark[0].toFixed(2) : 'ok'})`);

  // ---- 5.3 porta, bombeamento, ponteiro e pontos sobre a reta
  const G = INSPECT.gauge, strokes = G.strokes;
  ok(strokes.length === 5 && I(strokes[0][0]).lab.door > 0.99 && I(B53.t0 + 0.3).lab.door < 0.05, `5.3 porta do laboratório abre antes da primeira bombada (${r3(I(B53.t0 + 0.3).lab.door)} → ${r3(I(strokes[0][0]).lab.door)}; ${strokes.length} bombadas)`);
  const pumping = (t) => strokes.some(([a, b]) => t >= a && t <= b + 0.1);
  const rise = []; frames(B53.t0, B53.t1).forEach((t, i, a) => { if (i && I(t).gauge.needle - I(a[i - 1]).gauge.needle > 0.002 && !pumping(t)) rise.push(t); });
  ok(rise.length === 0, `5.3 o ponteiro só sobe com o bombeamento (${rise.length ? rise.length + ' quadros, a partir de ' + rise[0].toFixed(3) : 'ok'})`);
  const end = I(B53.t1 - 0.05);
  ok(Math.abs(end.gauge.needle - end.gauge.ref) < 0.005 && end.gauge.ref > 0.9, `5.3 ponteiro converge para o padrão (${r3(end.gauge.needle)} / ${r3(end.gauge.ref)})`);
  const pts = INSPECT.calib.pts, cp = frames(B53.t0, B53.t1, 30).map(t => I(t).calib.points);
  ok(pts.every(([s, r], i) => Math.abs(r - s) <= 0.02 && (!i || s > pts[i - 1][0])) && cp.every((v, i) => Number.isInteger(v) && (!i || v >= cp[i - 1])) && cp[cp.length - 1] === 5 && cp[0] === 0,
    `5.3 pontos instrumento × padrão chegam a 5 sobre a reta (±0,02) (${pts.map(([s, r]) => `${r3(s)}/${r3(r)}`).join(' ')}; ${cp[0]} → ${cp[cp.length - 1]})`);
  const early = G.marks.filter((m, k) => Math.abs(I(m).gauge.needle - pts[k][1]) > 0.006);
  ok(G.marks.length === 5 && early.length === 0, `5.3 cada ponto só marca com o ponteiro assentado (${early.map(r3).join(', ') || 'ok'})`);

  // ---- 5.4 fases em ordem, baleeira desce e volta, liberação na fase 2
  ok(PH.length === 5 && PH.every((t, i) => !i || t > PH[i - 1]) && Math.abs(PH[0] - B54.t0) < 1e-9 && Math.abs(PH[4] - B54.t1) < 1e-9, `5.4 quatro fases cobrem o beat (${PH.map(r3).join(' · ')})`);
  const ph = frames(B54.t0, B54.t1 - 1e-3).map(t => I(t).davit.phase);
  ok(ph.every((v, i) => !i || v >= ph[i - 1]) && [0, 1, 2, 3].every(v => ph.includes(v)), `5.4 Inspeção → Arriamento → Liberação → Recolhimento em ordem (${[...new Set(ph)].join('→')})`);
  ok([0, 1, 2, 3].every(k => I(PH[k] - 0.02).davit.steps[k] < 0.01 && I(PH[k + 1] - 0.02).davit.steps[k] > 0.99), `5.4 cada passo completa na sua fase (${[0, 1, 2, 3].map(k => r3(I(PH[k + 1] - 0.02).davit.steps[k])).join(', ')})`);
  const lw = frames(B54.t0, B54.t1).map(t => I(t).lifeboat.lowered);
  ok(lw[0] < 0.001 && Math.max(...lw) > 0.999 && lw[lw.length - 1] < 0.001 && I(INSPECT.davit.release).lifeboat.lowered > 0.999, `5.4 a baleeira desce até a água e volta (${r3(lw[0])} → ${r3(Math.max(...lw))} → ${r3(lw[lw.length - 1])})`);
  ok(INSPECT.davit.release > PH[2] && INSPECT.davit.release < PH[3] && I(INSPECT.davit.release - 0.01).release === 0 && I(INSPECT.davit.release + 0.01).release === 1,
    `5.4 liberação do gancho dentro da fase Liberação (${r3(INSPECT.davit.release)} em ${r3(PH[2])}–${r3(PH[3])})`);
  ok(I(PH[1] + 0.02).davit.swing < 0.05 && I(PH[2] - 0.02).davit.swing > 0.99 && I(B54.t1 - 0.02).davit.swing < 0.01, `5.4 braços do turco giram para fora e voltam (${[PH[1] + 0.02, PH[2] - 0.02, B54.t1 - 0.02].map(t => r3(I(t).davit.swing))})`);

  // ---- câmera: anda com o navio no 5.1, 5.2 e 5.4; parada no cais no 5.3
  const near = (a, b) => dist(a, b) < 1e-9;
  ok([MT[0].result, MT[2].result, rel('s5.2', 1.5), rel('s5.4', 2)].every(t => { const s = stateAt(t), c = camPathAt(t); return near(s.cam.pos, rideShip(c.pos, s.ship, s.bob)); })
    && [rel('s5.3', 0.6), rel('s5.3', 2.8), rel('undock', 1.433)].every(t => near(stateAt(t).cam.pos, camPathAt(t).pos)),
    'câmera acompanha o balanço do navio no 5.1, 5.2 e 5.4 e fica parada no cais no 5.3');

  // ================================================================ módulo (navegador)
  const TS = [...new Set([rel('s1.3', 1.5), rel('climax', 0.95), rel('undock', 1.433),
    MT[0].result, ...[0.2, 0.5, 0.8].map(u => INSPECT.lp.red[0] + u * (INSPECT.lp.red[1] - INSPECT.lp.red[0])), ...[0.3, 0.7].map(u => INSPECT.lp.dev[0] + u * (INSPECT.lp.dev[1] - INSPECT.lp.dev[0])), MT[1].result + 0.25,
    ...[0.3, 0.7].map(u => INSPECT.pm.ink[0] + u * (INSPECT.pm.ink[1] - INSPECT.pm.ink[0])), MT[2].t0 + 0.12, MT[2].result + 0.2, ...[0.3, 0.7].map(u => INSPECT.ut.gel[0] + u * (INSPECT.ut.gel[1] - INSPECT.ut.gel[0])), MT[3].t0 + 0.6, MT[3].result,
    rel('s5.2', 0.3), rel('s5.2', 1.5), rel('s5.2', 2.4), B53.t0 + 0.3, (INSPECT.lab.door[0] + INSPECT.lab.door[1]) / 2, strokes[2][0], ...strokes.map(([a, b]) => (a + b) / 2), B53.t1 - 0.05,
    B54.t0 + 0.4, (PH[1] + PH[2]) / 2, INSPECT.davit.lower[1] - 0.05, INSPECT.davit.release - 0.02, INSPECT.davit.release + 0.3, (PH[3] + PH[4]) / 2, B54.t1 - 0.05].map(r3))].sort((a, b) => a - b);
  let log = '';
  try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'ndt.js', 'ndtDemo', '["$tex"]', JSON.stringify(TS)], { encoding: 'utf8', timeout: 600000 }); }
  catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
  const line = log.split('\n').find(l => l.startsWith('STATUS '));
  const S = line ? JSON.parse(line.slice(7)) : {};
  ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-400))}`);
  if (!line || S.error) { console.log(`\n${fails} falha(s)`); process.exit(1); }
  const g = (t) => S[r3(t)] || {};

  ok([rel('s1.3', 1.5), rel('climax', 0.95), rel('undock', 1.433)].every(t => g(t).visible === false) && [MT[0].result, rel('s5.2', 1.5), strokes[2][0], B54.t0 + 0.4].map(r3).every(t => g(t).visible === true),
    `nada fora do ato Prova (${[rel('s1.3', 1.5), rel('climax', 0.95), rel('undock', 1.433)].map(t => g(t).visible)})`);
  const digits = TS.filter(t => g(t).digits !== false);
  ok(digits.length === 0, `nenhum número em nenhum painel ou tela (${digits.length ? 'com dígitos em ' + digits.join(', ') : 'ok'})`);
  const loose = TS.flatMap(t => Object.entries(g(t).held || {}).filter(([, h]) => h.gap > 0.04).map(([k, h]) => `${t} ${k} ${h.tool} ${r3(h.gap)} m`));
  ok(loose.length === 0 && Object.keys(g(MT[0].result).held || {}).length === 2, `5.1 cada ferramenta ativa presa à mão do inspetor (${loose.slice(0, 3).join('; ') || 'ok'})`);

  // 5.1 VT: a luz rasante e o calibre tocam a solda; a indicação aparece onde a luz está
  const V = g(MT[0].result).vt || {};
  ok(V.lightToCrack < 0.03 && V.gaugeOnBead === true && (g(MT[0].result).held?.r?.tool === 'lanterna') && (g(MT[0].result).held?.l?.tool === 'calibre'),
    `5.1 VT: lanterna rasante na trinca (${r3(V.lightToCrack ?? 9)} m) e calibre no cordão`);
  // 5.1 LP: penetrante e revelador crescem junto do bico; a indicação vermelha sobre a trinca
  const lpGap = (k) => TS.filter(t => t >= INSPECT.lp[k][0] && t <= INSPECT.lp[k][1]).map(t => Math.abs((g(t).lp?.[k + 'Front'] ?? 9) - (g(t).lp?.[k + 'Nozzle'] ?? -9)));
  ok(lpGap('red').length === 3 && lpGap('red').every(d => d < 0.03) && lpGap('dev').length === 2 && lpGap('dev').every(d => d < 0.03),
    `5.1 LP: penetrante e revelador só crescem junto do bico da lata (${[...lpGap('red'), ...lpGap('dev')].map(r3).join(', ')})`);
  const Lp = g(MT[1].result + 0.25).lp || {};
  ok(Lp.indication > 0.8 && Lp.indOnCrack === true && Lp.dev > 0.99, `5.1 LP: indicação vermelha sobre a trinca no revelador branco (${r3(Lp.indication ?? 0)})`);
  // 5.1 PM: película de tinta cresce junto do bico, yoke montado sobre a trinca, partículas convergem
  const pmGap = TS.filter(t => t >= INSPECT.pm.ink[0] && t <= INSPECT.pm.ink[1]).map(t => Math.abs((g(t).pm?.filmFront ?? 9) - (g(t).pm?.inkNozzle ?? -9)));
  ok(pmGap.length === 2 && pmGap.every(d => d < 0.03), `5.1 PM: película fluorescente só cresce junto do bico (${pmGap.map(r3).join(', ')})`);
  const P0 = g(MT[2].t0 + 0.12).pm || {}, P1 = g(MT[2].result + 0.2).pm || {};
  ok(P1.count >= 1200 && P1.meanDist < 0.002 && P1.glow > (P0.glow ?? 1) && P1.yokeOnWeld === true && P1.crackOnToe === true && dist(SPOTS.ndt, P1.crackWorld || [1e3, 0, 0]) < 0.03,
    `5.1 PM: yoke sobre a trinca e partículas na linha (${P1.count} partículas, distância média ${P1.meanDist} m)`);
  // 5.1 UT: gel junto do bico; cabeçote na chapa, na trinca no resultado, eco na tela
  const utGap = TS.filter(t => t >= INSPECT.ut.gel[0] && t <= INSPECT.ut.gel[1]).map(t => Math.abs((g(t).ut?.gelFront ?? 9) - (g(t).ut?.gelNozzle ?? -9)));
  ok(utGap.length === 2 && utGap.every(d => d < 0.03), `5.1 UT: o gel só cresce junto do bico da bisnaga (${utGap.map(r3).join(', ')})`);
  const U0 = g(MT[3].t0 + 0.6).ut || {}, U1 = g(MT[3].result).ut || {};
  ok(U1.echo > 0.8 && U1.probeOnPlate === true && U1.probeToCrack < 0.06 && Math.abs((U1.probeX ?? 0) - (U0.probeX ?? 0)) > 0.03 && U1.screen === true && U1.screenToProbe < 0.7,
    `5.1 UT: cabeçote anda até a trinca (${r3(U1.probeToCrack ?? 9)} m) e o eco aparece na tela ao lado (${r3(U1.screenToProbe ?? 9)} m)`);

  // 5.2 teste de carga
  const L = g(rel('s5.2', 1.5)).load || {}, La = g(rel('s5.2', 0.3)).load || {}, Lb = g(rel('s5.2', 2.4)).load || {};
  ok(L.hookGap < 0.03 && L.clearance > 0.2 && L.cell === true && L.hoseToValve < 0.03, `5.2 bolsa no gancho com célula de carga e mangueira da bomba na válvula (${r3(L.hookGap ?? 9)} m, ${r3(L.hoseToValve ?? 9)} m)`);
  ok(Lb.volume > 3 * La.volume && Math.abs(Lb.reading - I(rel('s5.2', 2.4)).load.curve) < 1e-6 && L.zone === true && (g(B54.t0 + 0.4).load || {}).zone === false && dist(SPOTS.loadTest, L.cellWorld || [1e3, 0, 0]) < 0.05,
    `5.2 bolsa enche (${r3(La.volume || 0)} → ${r3(Lb.volume || 0)} m³), mostrador acompanha a curva e área isolada acesa`);

  // 5.3 laboratório no cais
  const C0 = g(B53.t0 + 0.3).lab || {}, Cd = g((INSPECT.lab.door[0] + INSPECT.lab.door[1]) / 2).lab || {}, C1 = g(B53.t1 - 0.05).lab || {};
  ok(C1.onQuay === true && C1.world?.[0] < QUAY.edgeX - 1 && Math.abs((C1.world?.[1] ?? 0) - QUAY.topY) < 0.05, `5.3 laboratório-contêiner no cais (${(C1.world || []).map(r3)})`);
  { // o laboratório divide o cais com a reach stacker estacionada do 4.3: nenhuma interseção em planta, folga de passagem ≥ 0,5 m
    const LB = INSPECT.lab, env = D.STACKER?.env, lb = [LB.at[0] - LB.L / 2, LB.at[0] + LB.L / 2, LB.at[2] - LB.W / 2, LB.at[2] + LB.W / 2];
    const gap = (a, b) => Math.max(b[0] - a[1], a[0] - b[1], b[2] - a[3], a[2] - b[3]);
    let g0 = -Infinity; if (env) { g0 = Infinity; for (const t of frames(LB.cut[0], LB.cut[1], 4)) { const st = D.stackerAt(t); g0 = Math.min(g0, gap(lb, [st.x + env.rear, st.x + env.front, st.z - env.halfW, st.z + env.halfW])); } }
    ok(g0 >= 0.5, `5.3 laboratório no cais livre da reach stacker estacionada (folga ${r3(g0)} m ≥ 0,5)`);
  }
  ok(C0.door < 0.1 && C1.door > 1.4 && Cd.handOnDoor < 0.06, `5.3 porta abre pela mão do técnico (${r3(C0.door ?? 9)} → ${r3(C1.door ?? 0)} rad; mão ${r3(Cd.handOnDoor ?? 9)} m)`);
  const lev = strokes.map(([a, b]) => g((a + b) / 2).lab?.handOnLever ?? 9);
  ok(lev.every(d => d < 0.05), `5.3 técnico na alavanca da bomba em cada bombada (${lev.map(r3).join(', ')})`);
  const Gq = g(B53.t1 - 0.05).gauge || {};
  ok(Math.abs(Gq.needleDeg - Gq.targetDeg) < 1 && Gq.calibrator === true && Gq.hoses === true && dist(SPOTS.gauge, Gq.dialWorld || [1e3, 0, 0]) < 0.03 && Gq.facingCam > 0.6,
    `5.3 manômetro de bordo ligado ao calibrador, ponteiro no padrão (${r3(Gq.needleDeg ?? 0)}° / ${r3(Gq.targetDeg ?? 0)}°), virado para a câmera (${r3(Gq.facingCam ?? 0)})`);

  // 5.4 salvatagem
  const W0 = g(B54.t0 + 0.4).davit || {}, Wl = g(INSPECT.davit.lower[1] - 0.05).davit || {}, Wr0 = g(INSPECT.davit.release - 0.02).davit || {}, Wr1 = g(INSPECT.davit.release + 0.3).davit || {}, Wend = g(B54.t1 - 0.05).davit || {};
  ok(W0.inspectorGap < 2 && W0.hooked === true && W0.swingDeg < 2, `5.4 inspeção com a baleeira estivada e o inspetor junto do turco (${r3(W0.inspectorGap ?? 9)} m)`);
  ok(Wl.swingDeg > 60 && Wl.boatInner > Wl.hullZ + 0.3 && Math.abs(Wl.keelY - Wl.waterKeelY) < 0.3 && Wl.winchGap < 0.06,
    `5.4 braços para fora (${r3(Wl.swingDeg ?? 0)}°), baleeira por fora do costado (${r3(Wl.boatInner ?? 0)} > ${r3(Wl.hullZ ?? 0)} m) chegando à água, freio na mão do tripulante (${r3(Wl.winchGap ?? 9)} m)`);
  ok(Wr0.hooked === true && Wr0.coxswainGap < 0.05 && Wr1.hooked === false && Wr1.hookGap > 0.15 && Wr1.lever > Wr0.lever + 0.5,
    `5.4 o patrão puxa a alavanca à vista e os gatos soltam (${r3(Wr0.lever ?? 0)} → ${r3(Wr1.lever ?? 0)} rad; folga ${r3(Wr1.hookGap ?? 0)} m)`);
  ok(Wend.hooked === true && Wend.swingDeg < 2 && Wend.stowed === true, `5.4 baleeira recolhida e estivada no fim (${r3(Wend.swingDeg ?? 9)}°)`);
  const rafts = TS.filter(t => t >= B54.t0 && t <= B54.t1).map(t => g(t).davit?.raftsInView ?? 0);
  ok(Math.max(...rafts) >= 2, `5.4 balsas em casulo no trilho aparecem no quadro (máx. ${Math.max(...rafts)})`);
  ok(dist(SPOTS.davit, Wend.headWorld || [1e3, 0, 0]) < 0.3, `SPOTS.davit no cabeço do turco de boreste (${(Wend.headWorld || []).map(r3)})`);

  console.log(`\n${fails} falha(s)`);
  process.exit(fails ? 1 : 0);
})();
