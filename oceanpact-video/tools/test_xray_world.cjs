// node tools/test_xray_world.cjs — modo raio-X no navio (xray.js): corte só no navio, gêmeos translúcidos, faixa neon na frente,
// interior cortado pelo lado raio-X, materiais noturnos/navegação preservados, ambiente escurecido e shaders que compilam com os planos.
// Sonda: xrayDemo(tex) monta o Parcel + interior + um objeto "de fora" que usa o mesmo material de kit do casco.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [rel('s3.4', 3), rel('section', 0.075), rel('section', 1.5), rel('section', 2.925), rel('s1.3', 2), rel('s6.4', 1), rel('s2.3', 0.2), rel('s2.3', 1.5), rel('s2.4', 1)];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'xray.js', 'xrayDemo', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 400000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const g = (t) => S[t] || {};
const a = g(rel('section', 1.5));

ok(T.every(t => g(t).shaderErrors === 0), `shaders compilam com os planos do raio-X ativos (${T.map(t => g(t).shaderErrors).join(',')})`);
ok(a.shipMeshes > 5 && a.shipWithPlane === a.shipMeshes, `todo material do navio carrega o plano do casco real (${a.shipWithPlane}/${a.shipMeshes})`);
ok(a.multiMat >= 1 && a.multiMatWithPlane === a.multiMat, `malhas com vários materiais (casco: costado + bota) também cortadas (${a.multiMatWithPlane}/${a.multiMat})`);
ok(a.edgeSegments > 1000 && a.edgesClipped === true, `arestas "desenho técnico" do navio em neon, só no lado raio-X (${a.edgeSegments} segmentos)`);
ok(a.foreignHasPlane === false && a.sharedOutside === 0, 'o corte é só do navio: objeto de fora com o mesmo material de kit não é cortado');
ok(a.noTwin >= 2 && a.twins === a.shipMeshes - a.noTwin && a.instanced > 0 && a.instTwins === a.instanced, `um gêmeo raio-X por malha do navio, instanciadas inclusive; camadas do costado sem gêmeo (${a.twins}/${a.shipMeshes} − ${a.noTwin}; ${a.instTwins}/${a.instanced})`);
ok(a.skipMeshes >= 1 && a.skipWithPlane === 0 && a.skipTwins === 0, `subárvore marcada xraySkip fica sempre real: sem plano e sem gêmeo (${a.skipWithPlane}/${a.skipMeshes}, ${a.skipTwins})`);
ok(a.interiorDrawables > rel('s1.3', 2) && a.interiorWithXray === a.interiorDrawables, `interior inteiro cortado pelo lado raio-X, efeitos de luz inclusive (${a.interiorWithXray}/${a.interiorDrawables})`);
ok(a.nightClones >= 1 && a.navMapped === true, 'materiais noturnos e luzes de navegação do navio continuam acessíveis (cópias mapeadas)');
ok([rel('s3.4', 3), rel('section', 0.075), rel('s2.3', 1.5), rel('s2.4', 1)].every(t => g(t).twinsVisible === false) && [rel('section', 1.5), rel('s1.3', 2), rel('s6.4', 1), rel('s2.3', 0.2)].every(t => g(t).twinsVisible === true), 'gêmeos raio-X só enquanto a frente passa ou o casco está em raio-X');
ok(g(rel('s3.4', 3)).realCut <= -1e3 && g(rel('s1.3', 2)).realCut >= 49 && Math.abs(g(rel('section', 1.5)).realCut) < 49, `plano do casco real segue s.hullCut (${g(rel('s3.4', 3)).realCut}, ${g(rel('section', 1.5)).realCut}, ${g(rel('s1.3', 2)).realCut})`);
ok(g(rel('section', 1.5)).band > 0.5 && g(rel('s2.3', 0.2)).band > 0.5 && [rel('s3.4', 3), rel('s1.3', 2), rel('s6.4', 1), rel('s2.4', 1)].every(t => g(t).band === 0), `faixa neon só com a frente sobre o casco (${T.map(t => g(t).band).join(',')})`);
ok(g(rel('s3.4', 3)).dim === 0 && g(rel('s2.4', 1)).dim === 0 && g(rel('s1.3', 2)).dim > 0.9 && g(rel('s6.4', 1)).dim > 0.9 && g(rel('section', 1.5)).dim > 0, `ambiente escurece no raio-X (${T.map(t => g(t).dim).join(',')})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
