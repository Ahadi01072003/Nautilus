// node tools/test_xray_world.cjs — modo raio-X no navio (xray.js): corte só no navio, gêmeos translúcidos, faixa neon na frente,
// interior cortado pelo lado raio-X, materiais noturnos/navegação preservados, ambiente escurecido e shaders que compilam com os planos.
// Sonda: xrayDemo(tex) monta o Parcel + interior + um objeto "de fora" que usa o mesmo material de kit do casco.
const { execFileSync } = require('child_process');
const path = require('path');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [30, 36.1, 38, 39.9, 50, 66, 68.2, 69.5, 75];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'xray.js', 'xrayDemo', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 400000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const g = (t) => S[t] || {};
const a = g(38);

ok(T.every(t => g(t).shaderErrors === 0), `shaders compilam com os planos do raio-X ativos (${T.map(t => g(t).shaderErrors).join(',')})`);
ok(a.shipMeshes > 5 && a.shipWithPlane === a.shipMeshes, `todo material do navio carrega o plano do casco real (${a.shipWithPlane}/${a.shipMeshes})`);
ok(a.multiMat >= 1 && a.multiMatWithPlane === a.multiMat, `malhas com vários materiais (casco: costado + bota) também cortadas (${a.multiMatWithPlane}/${a.multiMat})`);
ok(a.edgeSegments > 1000 && a.edgesClipped === true, `arestas "desenho técnico" do navio em neon, só no lado raio-X (${a.edgeSegments} segmentos)`);
ok(a.foreignHasPlane === false && a.sharedOutside === 0, 'o corte é só do navio: objeto de fora com o mesmo material de kit não é cortado');
ok(a.noTwin >= 2 && a.twins === a.shipMeshes - a.noTwin && a.instanced > 0 && a.instTwins === a.instanced, `um gêmeo raio-X por malha do navio, instanciadas inclusive; camadas do costado sem gêmeo (${a.twins}/${a.shipMeshes} − ${a.noTwin}; ${a.instTwins}/${a.instanced})`);
ok(a.skipMeshes >= 1 && a.skipWithPlane === 0 && a.skipTwins === 0, `subárvore marcada xraySkip fica sempre real: sem plano e sem gêmeo (${a.skipWithPlane}/${a.skipMeshes}, ${a.skipTwins})`);
ok(a.interiorDrawables > 50 && a.interiorWithXray === a.interiorDrawables, `interior inteiro cortado pelo lado raio-X, efeitos de luz inclusive (${a.interiorWithXray}/${a.interiorDrawables})`);
ok(a.nightClones >= 1 && a.navMapped === true, 'materiais noturnos e luzes de navegação do navio continuam acessíveis (cópias mapeadas)');
ok([30, 36.1, 69.5, 75].every(t => g(t).twinsVisible === false) && [38, 50, 66, 68.2].every(t => g(t).twinsVisible === true), 'gêmeos raio-X só enquanto a frente passa ou o casco está em raio-X');
ok(g(30).realCut <= -1e3 && g(50).realCut >= 49 && Math.abs(g(38).realCut) < 49, `plano do casco real segue s.hullCut (${g(30).realCut}, ${g(38).realCut}, ${g(50).realCut})`);
ok(g(38).band > 0.5 && g(68.2).band > 0.5 && [30, 50, 66, 75].every(t => g(t).band === 0), `faixa neon só com a frente sobre o casco (${T.map(t => g(t).band).join(',')})`);
ok(g(30).dim === 0 && g(75).dim === 0 && g(50).dim > 0.9 && g(66).dim > 0.9 && g(38).dim > 0, `ambiente escurece no raio-X (${T.map(t => g(t).dim).join(',')})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
