// node tools/test_quayside.cjs — serviços de cais (3.1–3.4): cada fluxo aparece no seu beat, os quatro juntos no 3.3,
// a contenção acompanha o diesel, o medidor gira, as chaminés param com a energia de terra e voltam na saída.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [rel('dock', 5.778), rel('s3.1', 2.25), rel('s3.2', 1.75), rel('s3.2', 2.333), rel('s3.4'), rel('s3.4', 2), rel('s3.3', 3.6), rel('s1.3', 2), rel('climax', 4.75), rel('undock', 1.433)];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'quayside.js', 'quayside', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 300000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const on = (t) => S[t] ? Object.entries(S[t].flows).filter(([, v]) => v).map(([k]) => k).sort().join(',') : '?';
ok(on(rel('dock', 5.778)) === '', `atracação: nenhum fluxo ainda (${on(rel('dock', 5.778))})`);
ok(on(rel('s3.1', 2.25)) === 'diesel', `3.1: só o diesel (${on(rel('s3.1', 2.25))})`);
ok(on(rel('s3.2', 1.75)) === 'diesel,water', `3.2: água entra, diesel segue (${on(rel('s3.2', 1.75))})`);
ok(on(rel('s3.4', 2)) === 'diesel,power,water', `3.4: energia entra (${on(rel('s3.4', 2))})`);
ok(on(rel('s3.3', 3.6)) === 'diesel,power,waste,water', `3.3: os quatro fluxos juntos (${on(rel('s3.3', 3.6))})`);
ok(on(rel('s1.3', 2)) === '', `Por dentro: fluxos do cais apagados (${on(rel('s1.3', 2))})`);
ok(on(rel('climax', 4.75)) === 'power,waste,water', `clímax: água, energia e resíduos; diesel parado (${on(rel('climax', 4.75))})`);
ok(S[rel('s3.1', 2.25)]?.containment && !S[rel('dock', 5.778)]?.containment && !S[rel('climax', 4.75)]?.containment, 'contenção e kit de emergência só com o diesel');
ok(S[rel('s3.1', 2.25)]?.hoses.diesel > 0.99 && S[rel('s1.3', 2)]?.hoses.diesel < 0.01 && S[rel('s1.3', 2)]?.hoses.water > 0.99 && S[rel('s1.3', 2)]?.hoses.power > 0.99, 'mangote de diesel solto depois do abastecimento; água e energia seguem conectadas');
ok(S[rel('dock', 5.778)]?.hoses && Object.values(S[rel('dock', 5.778)].hoses).every(v => v < 0.01) && Object.values(S[rel('undock', 1.433)]?.hoses || { x: 1 }).every(v => v < 0.01), 'nada conectado antes da atracação e na saída');
ok(S[rel('s3.2', 1.75)]?.meter !== S[rel('s3.2', 2.333)]?.meter && typeof S[rel('s3.2', 2.333)]?.meter === 'number', `medidor de água gira (${S[rel('s3.2', 1.75)]?.meter} → ${S[rel('s3.2', 2.333)]?.meter})`);
ok(S[rel('s3.4')]?.smoke && S[rel('s3.4', 2)] && !S[rel('s3.4', 2)].smoke && !S[rel('s1.3', 2)].smoke && S[rel('undock', 1.433)]?.smoke, 'chaminés soltam fumaça até a energia de terra, param, e voltam na saída');
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
