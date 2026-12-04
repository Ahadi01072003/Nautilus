// node tools/test_gradual.cjs — portão "nada do nada" (spec §9.6, pedido do cliente em 3/12): o filme inteiro a 30 fps com a câmera
// do diretor. Dentro do quadro e fora de corte de câmera, nenhuma pessoa ou equipamento aparece/some de um quadro para o outro, salta
// mais que a velocidade possível (pessoa 3 m/s; equipamento, userData.vmax) ou muda de escala. Violações que pertencem a módulos que
// tasks posteriores refazem ficam em tools/gradual-exceptions.json com a task dona; a lista só encolhe (entrada que não ocorre mais falha).
const { scan } = require('./gradual_scan.cjs');
const EXC = require('./gradual-exceptions.json');
const { DURATION } = require('../hf/assets/world/timeline.js');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
// equipamentos que andam no filme e precisam ser acompanhados (userData.prop) e vistos no quadro do diretor
const PROPS = ['navio', 'barco-resposta', 'barreira-ponta', 'retinida-lancante-proa', 'retinida-espringue-vante', 'saco-lixo', 'plataforma', 'plataforma-cesto', 'portalo',
  'caminhao-tanque', 'rov', 'guincho-carga', 'gancho-guindaste', 'modulo-20pes', 'reach-stacker', 'empilhadeira', 'palete'];
// marcados mesmo quando a câmera do diretor não os enquadra (as retinidas de popa e de través ficam fora do quadro)
const TAGGED = ['retinida-lancante-proa', 'retinida-traves-proa', 'retinida-espringue-vante', 'retinida-espringue-re', 'retinida-traves-popa', 'retinida-lancante-popa', 'boia-cabo'];
const show = (v) => `${v.id} ${v.kind} t=${v.t}${v.path ? ` (${v.path})` : ''}${v.d != null ? ` d=${v.d}` : ''}`;

scan({ t0: 0, t1: DURATION, fps: 30, movers: true }).then(r => {
  ok(!r.errs.length, `mundo monta e o filme roda sem erro ${r.errs.slice(0, 2).join(' | ')}`);
  const noActor = r.figures.filter(f => !f.actor), ids = r.figures.map(f => f.actor).filter(Boolean), dup = ids.filter((a, i) => ids.indexOf(a) !== i);
  ok(r.figures.length >= 8 && !noActor.length && !dup.length, `toda pessoa tem userData.actor único (${r.figures.length} pessoas; sem: ${noActor.map(f => f.name).join(', ') || '—'}; repetidos: ${[...new Set(dup)].join(', ') || '—'})`);
  ok(!r.movers.length, `todo objeto que anda (> 1 m) é pessoa, equipamento marcado ou efeito (${r.movers.map(m => `${m.path} ${m.d} m`).slice(0, 8).join('; ') || '—'})`);
  const missing = PROPS.filter(p => !(r.tracked[p]?.kind === 'prop' && r.tracked[p].frames > 0));
  ok(!missing.length, `equipamentos acompanhados e vistos no quadro (${missing.join(', ') || 'todos'})`);
  const untagged = TAGGED.filter(p => r.tracked[p]?.kind !== 'prop');
  ok(!untagged.length, `retinidas e boia marcadas como equipamento (${untagged.join(', ') || 'todas'})`);
  const V = [...r.pops, ...r.jumps, ...r.scales];
  const match = (e, v) => e.id === v.id && e.kind === v.kind && v.t >= e.t0 - 1e-6 && v.t <= e.t1 + 1e-6;
  const bad = V.filter(v => !EXC.some(e => match(e, v)));
  ok(!bad.filter(v => v.kind === 'pop').length, `nada aparece nem some dentro do quadro: ${bad.filter(v => v.kind === 'pop').map(show).join('; ') || 'ok'}`);
  ok(!bad.filter(v => v.kind === 'salto').length, `ninguém salta mais que a velocidade possível: ${bad.filter(v => v.kind === 'salto').map(show).join('; ') || 'ok'}`);
  ok(!bad.filter(v => v.kind === 'escala').length, `ninguém muda de escala dentro do quadro: ${bad.filter(v => v.kind === 'escala').map(show).join('; ') || 'ok'}`);
  const stale = EXC.filter(e => !V.some(v => match(e, v)));
  ok(!stale.length, `toda exceção ainda ocorre (resolvida sai da lista): ${stale.map(e => `${e.id} ${e.kind} ${e.t0}–${e.t1} (${e.owner})`).join('; ') || 'ok'}`);
  const early = EXC.filter(e => !/^Task (1[0-9]|2[0-2])$/.test(e.owner || ''));
  ok(!early.length, `exceções só de tasks posteriores (10–22): ${early.map(e => `${e.id} → ${e.owner}`).join('; ') || 'ok'}`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
}).catch(e => { console.log('FAIL varredura:', e.message); process.exit(1); });
