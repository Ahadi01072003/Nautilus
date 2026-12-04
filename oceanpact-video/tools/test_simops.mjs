// node tools/test_simops.mjs — operações simultâneas seguras e controle de segurança visível (spec §5 e §6)
import { stateAt, SIMOPS_FORBIDDEN, RISKY, CLIMAX_CODES } from '../hf/assets/world/director.js';
import { DURATION, beat } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };

// atividade de um item da lista proibida: código de serviço, propulsores, ou transferência de combustível (3.1 + fluxo de diesel)
const level = (s, k) => k === 'thrusters' ? Math.max(s.ship.thrust.bow, s.ship.thrust.stern) : k === '3.1' ? Math.max(s.svc['3.1'], s.flows.diesel) : s.svc[k];

ok(SIMOPS_FORBIDDEN.some(([a, b]) => a === '1.1' && b === '3.1'), 'lista proibida: trabalho a quente × combustível');
ok(SIMOPS_FORBIDDEN.some(([a, b]) => a === '2.2' && b === '4.1') && SIMOPS_FORBIDDEN.some(([a, b]) => a === '2.2' && b === 'thrusters'), 'lista proibida: mergulho × içamento e × propulsores');

const clashes = [], unsafe = [];
for (let i = 0; i <= DURATION * 60; i++) {
  const t = i / 60, s = stateAt(t);
  for (const [a, b] of SIMOPS_FORBIDDEN) if (level(s, a) > 0 && level(s, b) > 0 && clashes.length < 5) clashes.push(`${a}×${b} em ${t.toFixed(2)} s`);
  for (const c of RISKY) if (s.svc[c] > 0.05 && s.safety[c] < 0.5 && unsafe.length < 5) unsafe.push(`${c} em ${t.toFixed(2)} s`);
}
ok(clashes.length === 0, `nenhuma combinação proibida ao mesmo tempo (${clashes.join('; ') || 'ok'})`);
ok(unsafe.length === 0, `todo serviço de risco aparece com o controle de segurança (${unsafe.join('; ') || 'ok'})`);
let diveInClimax = 0; for (let t = beat('climax').t0; t < beat('climax').t1; t += 1 / 60) diveInClimax = Math.max(diveInClimax, stateAt(t).svc['2.2']);
ok(diveInClimax === 0, 'sem mergulho no clímax');
let diveOutside = 0; for (let t = 0; t < DURATION; t += 1 / 30) if (t < beat('s2.2').t0 - 0.5 || t > beat('s2.2').t1 + 0.5) diveOutside = Math.max(diveOutside, stateAt(t).svc['2.2']);
ok(diveOutside === 0, 'mergulho só no ato 3 (1:17–1:26)');
ok(['1.1', '2.2', '3.1', '4.1', '5.2', '6.2'].every(c => RISKY.includes(c)), 'serviços de risco do spec na lista RISKY');
// clímax (Task 14): todos os serviços das zonas ativos ao mesmo tempo, sem par proibido entre eles e sem propulsor girando
const mid = stateAt(beat('climax').t0 + 5);
const idle = CLIMAX_CODES.filter(c => !(mid.svc[c] > 0.9));
ok(CLIMAX_CODES.length >= 10 && idle.length === 0, `clímax: os ${CLIMAX_CODES.length} serviços das zonas ativos juntos (${idle.join(', ') || 'ok'})`);
const pairIn = SIMOPS_FORBIDDEN.filter(([a, b]) => level(mid, a) > 0 && level(mid, b) > 0);
ok(pairIn.length === 0 && mid.thrusters === 0, `clímax: nenhum par proibido ativo e propulsores parados (${pairIn.map(p => p.join('×')).join('; ') || 'ok'}; thrusters ${mid.thrusters})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
