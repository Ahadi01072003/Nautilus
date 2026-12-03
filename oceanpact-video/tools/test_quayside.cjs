// node tools/test_quayside.cjs — serviços de cais (3.1–3.4): cada fluxo aparece no seu beat, os quatro juntos em 0:34,
// a contenção acompanha o diesel, o medidor gira, as chaminés param com a energia de terra e voltam na saída.
const { execFileSync } = require('child_process');
const path = require('path');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [19, 22, 25.5, 26, 27, 29, 34, 50, 104, 125];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'quayside.js', 'quayside', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 300000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const on = (t) => S[t] ? Object.entries(S[t].flows).filter(([, v]) => v).map(([k]) => k).sort().join(',') : '?';
ok(on(19) === '', `0:19: nenhum fluxo ainda (${on(19)})`);
ok(on(22) === 'diesel', `0:22: só o diesel (${on(22)})`);
ok(on(25.5) === 'diesel,water', `0:25,5: água entra, diesel segue (${on(25.5)})`);
ok(on(29) === 'diesel,power,water', `0:29: energia entra (${on(29)})`);
ok(on(34) === 'diesel,power,waste,water', `0:34: os quatro fluxos juntos (${on(34)})`);
ok(on(50) === '', `0:50: fluxos do cais apagados no raio-X (${on(50)})`);
ok(on(104) === 'power,waste,water', `1:44 (clímax): água, energia e resíduos; diesel parado (${on(104)})`);
ok(S[22]?.containment && !S[19]?.containment && !S[104]?.containment, 'contenção e kit de emergência só com o diesel');
ok(S[22]?.hoses.diesel > 0.99 && S[50]?.hoses.diesel < 0.01 && S[50]?.hoses.water > 0.99 && S[50]?.hoses.power > 0.99, 'mangote de diesel solto depois do abastecimento; água e energia seguem conectadas');
ok(S[19]?.hoses && Object.values(S[19].hoses).every(v => v < 0.01) && Object.values(S[125]?.hoses || { x: 1 }).every(v => v < 0.01), 'nada conectado antes da atracação e na saída');
ok(S[25.5]?.meter !== S[26]?.meter && typeof S[26]?.meter === 'number', `medidor de água gira (${S[25.5]?.meter} → ${S[26]?.meter})`);
ok(S[27]?.smoke && S[29] && !S[29].smoke && !S[50].smoke && S[125]?.smoke, 'chaminés soltam fumaça até a energia de terra, param, e voltam na saída');
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
