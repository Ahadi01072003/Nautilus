// node tools/test_climax.cjs — clímax de simultaneidade (climax.js; spec v2 §7, beat 'climax'):
//   zonas separadas (cais, popa, meia-nau, proa) acendem uma a uma nos tempos de ZONES como volumes de luz,
//   cada serviço do clímax fica dentro da caixa da sua zona, e os fluxos cais → navio (água, energia, resíduos)
//   viram arcos largos que pulsam (legíveis da aérea). Nada aparece fora do clímax.
// Sonda: climaxDemo(tex) monta o Parcel (com balanço) + climax.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const r3 = (v) => Math.round(v * 1000) / 1000;

(async () => {
  const D = await import('../hf/assets/world/director.js');
  const { beat } = require('../hf/assets/world/timeline.js');
  const { ZONES, SPOTS, CLIMAX_CODES = [], RINGS = [] } = D;
  const keys = Object.keys(ZONES);

  // ---- Task 14 (spec v2 §7, 1:44–1:52): anéis de sonar no tempo da música, barra da janela de atracação, hora dourada ----
  // grade da música temporária (make_audio.py: 100 BPM, batida de 0,6 s) presa ao impacto do clímax, em rel('climax', 0,38)
  const BEAT = 0.6, IMPACT = rel('climax', 0.38), CLB = beat('climax');
  const onGrid = (t) => { const k = (t - IMPACT) / BEAT; return Math.abs(k - Math.round(k)) < 1e-6; };
  ok(Array.isArray(RINGS) && RINGS.length === CLIMAX_CODES.length && CLIMAX_CODES.every(c => RINGS.filter(r => r.code === c).length === 1),
    `um anel de sonar por serviço do clímax (${RINGS.length} anéis para ${CLIMAX_CODES.length} serviços)`);
  ok(RINGS.every((r, i) => i === 0 || r.t > RINGS[i - 1].t) && RINGS.every(r => r.t >= CLB.t0 && r.t < CLB.t1), `anéis em ordem e dentro do clímax (${RINGS.map(r => `${r.code}@${r.t.toFixed(2)}`).join(' ')})`);
  ok(RINGS.length > 0 && RINGS.every(r => onGrid(r.t)) && keys.every(k => onGrid(ZONES[k].t)), `anéis e zonas no tempo da música (batida de 0,6 s desde ${IMPACT.toFixed(2)} s)`);
  const zoneOfCode = (c) => keys.find(k => ZONES[k].codes.includes(c));
  ok(RINGS.length > 0 && RINGS.every(r => zoneOfCode(r.code) && r.t >= ZONES[zoneOfCode(r.code)].t), 'cada anel dispara depois que a sua zona acende');
  ok(RINGS.length > 0 && RINGS.every(r => Array.isArray(r.anchor) && r.anchor.length === 3 && r.anchor.every(Number.isFinite)), 'cada anel tem âncora no mundo');
  // barra da janela de atracação: draw 0 → 1 monotônico; os ícones encaixam quando o anel do serviço dispara
  let mono = true, prevDraw = -1, slotsOk = true, wrong = '';
  for (let i = Math.round((CLB.t0 - 1) * 30); i <= Math.round((CLB.t1 + 1) * 30); i++) {
    const t = i / 30, w = D.stateAt(t).window || {};
    if (!(w.draw >= prevDraw - 1e-9) || !(w.draw >= 0 && w.draw <= 1)) mono = false; prevDraw = w.draw;
    const want = RINGS.filter(r => r.t <= t).map(r => r.code).join(',');
    if (!Array.isArray(w.slots) || w.slots.join(',') !== want) { if (slotsOk) wrong = `${t.toFixed(2)}: ${JSON.stringify(w.slots)} ≠ [${want}]`; slotsOk = false; }
  }
  const W = (t) => D.stateAt(t).window || {};
  ok(mono && W(CLB.t0 - 0.5).draw === 0 && W(CLB.t1 - 0.5).draw === 1, `barra da janela: draw monotônico de 0 (antes do clímax) a 1 (fim do clímax) (${W(CLB.t0 - 0.5).draw} → ${W(rel('climax', 4)).draw?.toFixed?.(3)} → ${W(CLB.t1 - 0.5).draw})`);
  ok(slotsOk && W(CLB.t1 - 0.5).slots?.length === CLIMAX_CODES.length, `ícones dos serviços encaixam na barra no anel de cada um ${wrong}`);
  const gold = D.stateAt(rel('climax', 4)).light?.golden ?? 0;
  ok(gold > 0.8, `hora dourada no meio do clímax (golden ${gold.toFixed(3)})`);
  const TL = (() => { try { return JSON.parse(require('fs').readFileSync(path.join(__dirname, '..', 'hf', 'assets', 'timeline.json'), 'utf8')); } catch { return {}; } })();
  ok(TL.climax && Array.isArray(TL.climax.rings) && TL.climax.rings.length === RINGS.length && TL.climax.window && TL.climax.window.t1 > TL.climax.window.t0,
    `timeline.json › climax = { rings, window } para os painéis (${TL.climax ? `${TL.climax.rings?.length} anéis` : 'ausente'})`);
  const T = [...new Set([rel('s1.3', 1.5), rel('climax'), rel('climax', 4.75), rel('climax', 5.13), rel('climax', 7.6), rel('s5.1', 0.095), rel('undock', 1.433), ...keys.flatMap(k => [r3(ZONES[k].t - 0.05), r3(ZONES[k].t + 1.0)]), ...RINGS.flatMap(r => [r3(r.t - 0.05), r3(r.t + 0.3), r3(r.t + 0.8)])])].sort((a, b) => a - b);
  let log = '';
  try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'climax.js', 'climaxDemo', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 500000 }); }
  catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
  const line = log.split('\n').find(l => l.startsWith('STATUS '));
  const S = line ? JSON.parse(line.slice(7)) : {};
  ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-400))}`);
  if (!line || S.error) { console.log(`\n${fails} falha(s)`); process.exit(1); }
  const g = (t) => S[t] || {};
  const zu = (t, k) => g(t).zones?.[k]?.u ?? -1;

  // ---- fora do clímax: nada ----
  const off = [rel('s1.3', 1.5), rel('climax'), rel('s5.1', 0.095), rel('undock', 1.433)].filter(t => g(t).visible || keys.some(k => zu(t, k) > 0.001) || Object.values(g(t).arcs || {}).some(a => a.u > 0.001));
  ok(off.length === 0, `nada aparece fora do clímax (${off.join(', ') || 'ok'})`);

  // ---- zonas acendem uma a uma, nos tempos de ZONES ----
  const seq = keys.map(k => [k, zu(r3(ZONES[k].t - 0.05), k), zu(r3(ZONES[k].t + 1.0), k)]);
  ok(seq.every(([, a, b]) => a >= 0 && a < 0.01 && b > 0.95), `zonas acendem em sequência (${seq.map(([k, a, b]) => `${k} ${r3(a)}→${r3(b)}`).join('; ')})`);
  ok([rel('climax', 4.75), rel('climax', 7.6)].every(t => keys.every(k => zu(t, k) > 0.99)), `todas as zonas acesas no meio do clímax (${keys.map(k => `${k} ${r3(zu(rel('climax', 4.75), k))}`).join(', ')})`);

  // ---- anéis de sonar no 3D: nenhum antes do seu tempo; depois ele nasce pequeno e cresce (onda que se expande) ----
  const rg = (t, c) => g(r3(t)).rings?.[c] || { u: 0, r: 0 };
  const ringBad = RINGS.filter(r => !(rg(r.t - 0.05, r.code).u < 0.001 && rg(r.t + 0.3, r.code).u > 0.3 && rg(r.t + 0.8, r.code).r > rg(r.t + 0.3, r.code).r + 1 && rg(r.t + 0.3, r.code).r < 4)).map(r => `${r.code} ${r3(rg(r.t - 0.05, r.code).u)}/${r3(rg(r.t + 0.3, r.code).u)} r ${r3(rg(r.t + 0.3, r.code).r)}→${r3(rg(r.t + 0.8, r.code).r)}`);
  ok(RINGS.length > 0 && ringBad.length === 0, `anéis de sonar nascem no tempo e crescem a partir da âncora (${ringBad.join('; ') || 'ok'})`);

  // ---- zonas separadas: caixas sem sobreposição (folga ≥ 1 m no plano) ----
  const box = (k) => g(rel('climax', 4.75)).zones[k].box;
  const gap = (a, b) => Math.max(b[0][0] - a[1][0], a[0][0] - b[1][0], b[0][2] - a[1][2], a[0][2] - b[1][2]);
  const pairs = []; keys.forEach((a, i) => keys.slice(i + 1).forEach(b => pairs.push([a, b, gap(box(a), box(b))])));
  ok(pairs.every(([, , d]) => d >= 1), `caixas das zonas separadas (${pairs.map(([a, b, d]) => `${a}/${b} ${r3(d)} m`).join('; ')})`);

  // ---- cada serviço do clímax com ponto conhecido fica dentro da caixa da sua zona ----
  const SPOT = { '3.2': SPOTS.waterPoint, '3.4': SPOTS.shoreBox, '3.3': SPOTS.skips, '4.4': SPOTS.forkliftDrop, '1.2': SPOTS.engine, '1.3': SPOTS.panel,
    '6.2': SPOTS.tank, '2.1': SPOTS.paint, '6.3': SPOTS.hvac, '6.4': SPOTS.bridge };
  const inside = (p, b) => p[0] >= b[0][0] && p[0] <= b[1][0] && p[2] >= b[0][2] && p[2] <= b[1][2];
  const out = keys.flatMap(k => ZONES[k].codes.filter(c => SPOT[c] && !inside(SPOT[c], box(k))).map(c => `${c} fora de ${k}`));
  ok(out.length === 0, `serviços dentro das caixas das suas zonas (${out.join('; ') || 'ok'})`);
  const ringOut = RINGS.filter(r => { const k = zoneOfCode(r.code); return !k || !inside(r.anchor, box(k)); }).map(r => `${r.code} (${r.anchor.map(v => v.toFixed(1))})`);
  ok(RINGS.length > 0 && ringOut.length === 0, `âncoras dos anéis dentro das caixas das suas zonas (${ringOut.join('; ') || 'ok'})`);
  const tall = keys.filter(k => k !== 'quay').map(k => [k, box(k)[1][1]]);
  ok(tall.every(([, y]) => y >= 12), `caixas do navio cobrem a altura da seção (${tall.map(([k, y]) => `${k} ${r3(y)} m`).join(', ')})`);

  // ---- fluxos cais → navio pulsando, legíveis da aérea ----
  const arcs = ['water', 'power', 'waste'];
  ok(arcs.every(a => g(rel('climax', 4.75)).arcs?.[a]?.u > 0.9 && g(rel('climax', 7.6)).arcs?.[a]?.u > 0.9), `arcos de água, energia e resíduos acesos (${arcs.map(a => r3(g(rel('climax', 4.75)).arcs?.[a]?.u ?? -1))})`);
  ok(arcs.every(a => Math.abs((g(rel('climax', 5.13)).arcs?.[a]?.phase ?? 0) - (g(rel('climax', 4.75)).arcs?.[a]?.phase ?? 0)) > 0.05), `pulsos andam nos arcos (${arcs.map(a => r3((g(rel('climax', 5.13)).arcs?.[a]?.phase ?? 0) - (g(rel('climax', 4.75)).arcs?.[a]?.phase ?? 0)))})`);
  ok(arcs.every(a => (g(rel('climax', 4.75)).arcs?.[a]?.width ?? 0) >= 0.15 && (g(rel('climax', 4.75)).arcs?.[a]?.rise ?? 0) >= 6), `arcos largos e altos para a aérea (${arcs.map(a => `${r3(g(rel('climax', 4.75)).arcs?.[a]?.width ?? 0)}/${r3(g(rel('climax', 4.75)).arcs?.[a]?.rise ?? 0)}`)})`);

  // ---- luz não faz sombra: volumes, anéis e arcos aditivos ficam fora do passe de normais do GTAO (senão viram paredes pretas) ----
  ok(g(rel('climax', 4.75)).lightInAO === 0, `luzes do clímax fora da oclusão de ambiente (${g(rel('climax', 4.75)).lightInAO ?? 'sem contagem'} malhas aditivas no passe do GTAO)`);

  console.log(`\n${fails} falha(s)`);
  process.exit(fails ? 1 : 0);
})();
