// node tools/test_xray.mjs — corte do casco no raio-X (s.hullCut): onde fica a frente da varredura a cada instante
// O casco real aparece onde d·p >= hullCut e o raio-X onde d·p <= hullCut (d = s.sweepDir; o navio ocupa d·p ∈ [−49, 49]).
// Ida (0:36–0:40): a frente anda da popa para a proa; volta (1:07,4–1:09): o casco real reaparece.
import { stateAt } from '../hf/assets/world/director.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };
const cut = (t) => stateAt(t).hullCut;
const HALF = 49;

ok(typeof cut(30) === 'number' && Number.isFinite(cut(30)), `estado expõe hullCut numérico (${cut(30)})`);
ok(cut(30) <= -1e3 && cut(36) <= -1e3, 'antes da varredura o casco é todo real');
let prev = -Infinity, mono = true;
for (let t = 36.2; t <= 39.8; t += 1 / 60) { const c = cut(t); if (c < prev - 1e-9) mono = false; prev = c; }
ok(mono, 'na ida a frente só avança (popa → proa)');
ok(cut(38) > -HALF && cut(38) < HALF, `em 0:38 a frente está sobre o navio (${cut(38)?.toFixed?.(1)})`);
ok([40, 44, 50, 60, 66].every(t => cut(t) >= HALF), 'casco todo em raio-X de 0:40 a 1:06');
ok(cut(68.2) > -HALF && cut(68.2) < HALF, `em 1:08,2 o casco volta ao real (frente sobre o navio: ${cut(68.2)?.toFixed?.(1)})`);
ok([69.5, 80, 110, 125, 134].every(t => cut(t) <= -1e3), 'depois de 1:09 o casco é todo real, inclusive na saída do navio');
let jumps = 0;
for (let t = 30; t < 75; t += 1 / 60) { const a = cut(t), b = cut(t + 1 / 60); if (Math.abs(a) < 60 && Math.abs(b) < 60 && Math.abs(b - a) > 3) jumps++; }
ok(jumps === 0, `frente sem saltos sobre o casco (< 3 m por quadro a 60 fps; ${jumps} saltos)`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
