// node tools/test_coat.mjs — frentes do costado (s.hullCoat, em x local do navio: popa −49 → proa +44):
//   ferrugem onde x > treat; primer (tratado) onde paint < x < treat; pintura nova (casco azul) onde x < paint.
// 2.3: a frente do tratamento anda da popa para a proa, devagar no trecho enquadrado (o pintor acompanha).
// 2.1: a frente da pintura anda da popa para a proa; depois do 2.1 o casco está todo pintado.
import { stateAt } from '../hf/assets/world/director.js';
import { rel } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };
const hc = (t) => stateAt(t).hullCoat || {};
const tr = (t) => hc(t).treat, pa = (t) => hc(t).paint;
const fin = (v) => typeof v === 'number' && !Number.isNaN(v);
const HULL = [-49, 44];

ok(fin(tr(30)) && fin(pa(30)), `estado expõe hullCoat {treat, paint} (${tr(30)}, ${pa(30)})`);
ok([0, rel('s3.4', 3), rel('s6.2', 1.5), rel('s2.3'), rel('s2.3', 0.4)].every(t => tr(t) <= -1e3 && pa(t) <= -1e3), 'antes de 2.3 + 0,5 s o costado inteiro está com ferrugem (as duas frentes atrás da popa)');
const mono = (f, a, b) => { let prev = -Infinity; for (let t = a; t <= b; t += 1 / 60) { const v = f(t); if (v < prev - 1e-9) return false; prev = v; } return true; };
ok(mono(tr, rel('s2.3'), rel('s2.4', 1)) && mono(pa, rel('s2.3'), rel('s2.4', 1)), 'as frentes só avançam (popa → proa)');
ok(tr(rel('s2.3', 1.5)) > 11 && tr(rel('s2.3', 1.5)) < 16, `em 2.3 + 1,5 s a frente do tratamento está no trecho enquadrado (${tr(rel('s2.3', 1.5))?.toFixed?.(2)})`);
ok(tr(rel('s2.1', 0.05)) >= HULL[1] && pa(rel('s2.3', 2.9)) <= -1e3, `tratamento cobre o costado até o 2.1 antes de a pintura começar (${tr(rel('s2.1', 0.05))}, ${pa(rel('s2.3', 2.9))})`);
ok(pa(rel('s2.1', 1.5)) > 15 && pa(rel('s2.1', 1.5)) < 20, `em 2.1 + 1,5 s a frente da pintura está no trecho enquadrado (${pa(rel('s2.1', 1.5))?.toFixed?.(2)})`);
ok([rel('s2.4', 0.05), rel('s2.4', 1), rel('s2.2', 2), rel('s5.1', 3), rel('sign', 3.5)].every(t => tr(t) >= 1e3 && pa(t) >= 1e3), 'depois do 2.1 o costado está todo pintado (frentes além da proa)');
let order = true; for (let t = rel('s6.2', 1.5); t < rel('s2.2', 2); t += 1 / 60) if (pa(t) > tr(t) + 1e-9) order = false;
ok(order, 'a pintura nunca passa à frente do tratamento (paint ≤ treat)');
// nos trechos enquadrados a frente anda devagar, no passo do pintor (≤ 3 m/s)
const slow = (f, a, b) => { let m = 0; for (let t = a; t < b; t += 1 / 60) m = Math.max(m, Math.abs(f(t + 1 / 60) - f(t)) * 60); return m; };
const TR = [rel('s2.3', 1.05), rel('s2.3', 2.55)], PA = [rel('s2.1', 0.65), rel('s2.1', 2.55)];
ok(slow(tr, ...TR) <= 3 && slow(pa, ...PA) <= 3, `trechos enquadrados no passo do pintor (${slow(tr, ...TR).toFixed(2)} e ${slow(pa, ...PA).toFixed(2)} m/s)`);
// sem saltos sobre o casco fora dos trechos rápidos: a frente nunca pula mais que 4 m entre quadros a 60 fps
let jumps = 0;
for (let t = rel('s6.4'); t < rel('s2.4', 2); t += 1 / 60) for (const f of [tr, pa]) { const a = f(t), b = f(t + 1 / 60); const inA = a > HULL[0] - 2 && a < HULL[1] + 2; if (inA && Math.abs(b - a) > 4) jumps++; }
ok(jumps === 0, `frentes sem saltos sobre o casco (${jumps} saltos)`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
