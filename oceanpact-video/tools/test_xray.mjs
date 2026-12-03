// node tools/test_xray.mjs — corte do casco no raio-X (s.hullCut): onde fica a frente da varredura a cada instante
// O casco real aparece onde d·p >= hullCut e o raio-X onde d·p <= hullCut (d = s.sweepDir; o navio ocupa d·p ∈ [−49, 49]).
// Ida (corte de seção, section + 0,15 → + 2,85 s): a frente anda da popa para a proa; volta (fim do 6.4 → 2.3 + 1 s): o casco real reaparece.
import { stateAt } from '../hf/assets/world/director.js';
import { rel } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };
const cut = (t) => stateAt(t).hullCut;
const HALF = 49;

ok(typeof cut(30) === 'number' && Number.isFinite(cut(30)), `estado expõe hullCut numérico (${cut(30)})`);
ok(cut(rel('s3.4', 3)) <= -1e3 && cut(rel('section')) <= -1e3, 'antes da varredura o casco é todo real');
let prev = -Infinity, mono = true;
for (let t = rel('section', 0.15); t <= rel('section', 2.85); t += 1 / 60) { const c = cut(t); if (c < prev - 1e-9) mono = false; prev = c; }
ok(mono, 'na ida a frente só avança (popa → proa)');
ok(cut(rel('section', 1.5)) > -HALF && cut(rel('section', 1.5)) < HALF, `no meio da varredura a frente está sobre o navio (${cut(rel('section', 1.5))?.toFixed?.(1)})`);
ok([rel('section', 2.9), rel('s1.1', 2), rel('s1.3', 1), rel('s6.2', 1.5), rel('s6.4', 1)].every(t => cut(t) >= HALF), 'casco todo em raio-X do fim da varredura ao 6.4');
ok(cut(rel('s2.3', 0.2)) > -HALF && cut(rel('s2.3', 0.2)) < HALF, `no início do 2.3 o casco volta ao real (frente sobre o navio: ${cut(rel('s2.3', 0.2))?.toFixed?.(1)})`);
ok([rel('s2.3', 1.5), rel('s2.2', 2), rel('s5.1', 3), rel('s5.4', 2), rel('sign', 3.5)].every(t => cut(t) <= -1e3), 'depois do 2.3 + 1 s o casco é todo real, inclusive na saída do navio');
let jumps = 0;
for (let t = rel('s3.4', 3); t < rel('s2.4'); t += 1 / 60) { const a = cut(t), b = cut(t + 1 / 60); if (Math.abs(a) < 60 && Math.abs(b) < 60 && Math.abs(b - a) > 3) jumps++; }
ok(jumps === 0, `frente sem saltos sobre o casco (< 3 m por quadro a 60 fps; ${jumps} saltos)`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
