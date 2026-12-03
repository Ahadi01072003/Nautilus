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
  const { ZONES, SPOTS } = D;
  const keys = Object.keys(ZONES);
  const T = [...new Set([rel('s1.3', 1.5), rel('climax'), rel('climax', 4.75), rel('climax', 5.13), rel('climax', 7.6), rel('s5.1', 0.095), rel('undock', 1.433), ...keys.flatMap(k => [r3(ZONES[k].t - 0.05), r3(ZONES[k].t + 1.0)])])].sort((a, b) => a - b);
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
  const tall = keys.filter(k => k !== 'quay').map(k => [k, box(k)[1][1]]);
  ok(tall.every(([, y]) => y >= 12), `caixas do navio cobrem a altura da seção (${tall.map(([k, y]) => `${k} ${r3(y)} m`).join(', ')})`);

  // ---- fluxos cais → navio pulsando, legíveis da aérea ----
  const arcs = ['water', 'power', 'waste'];
  ok(arcs.every(a => g(rel('climax', 4.75)).arcs?.[a]?.u > 0.9 && g(rel('climax', 7.6)).arcs?.[a]?.u > 0.9), `arcos de água, energia e resíduos acesos (${arcs.map(a => r3(g(rel('climax', 4.75)).arcs?.[a]?.u ?? -1))})`);
  ok(arcs.every(a => Math.abs((g(rel('climax', 5.13)).arcs?.[a]?.phase ?? 0) - (g(rel('climax', 4.75)).arcs?.[a]?.phase ?? 0)) > 0.05), `pulsos andam nos arcos (${arcs.map(a => r3((g(rel('climax', 5.13)).arcs?.[a]?.phase ?? 0) - (g(rel('climax', 4.75)).arcs?.[a]?.phase ?? 0)))})`);
  ok(arcs.every(a => (g(rel('climax', 4.75)).arcs?.[a]?.width ?? 0) >= 0.15 && (g(rel('climax', 4.75)).arcs?.[a]?.rise ?? 0) >= 6), `arcos largos e altos para a aérea (${arcs.map(a => `${r3(g(rel('climax', 4.75)).arcs?.[a]?.width ?? 0)}/${r3(g(rel('climax', 4.75)).arcs?.[a]?.rise ?? 0)}`)})`);

  console.log(`\n${fails} falha(s)`);
  process.exit(fails ? 1 : 0);
})();
