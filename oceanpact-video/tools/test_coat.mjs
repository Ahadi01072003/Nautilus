// node tools/test_coat.mjs — frentes do costado (s.hullCoat, em x local do navio: popa −49 → proa +44):
//   ferrugem onde x > treat; primer (tratado) onde paint < x < treat; pintura nova (casco azul) onde x < paint.
// 2.3 (1:08–1:11): a frente do tratamento anda da popa para a proa, devagar no trecho enquadrado (o pintor acompanha).
// 2.1 (1:11–1:14): a frente da pintura anda da popa para a proa; depois de 1:14 o casco está todo pintado.
import { stateAt } from '../hf/assets/world/director.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };
const hc = (t) => stateAt(t).hullCoat || {};
const tr = (t) => hc(t).treat, pa = (t) => hc(t).paint;
const fin = (v) => typeof v === 'number' && !Number.isNaN(v);
const HULL = [-49, 44];

ok(fin(tr(30)) && fin(pa(30)), `estado expõe hullCoat {treat, paint} (${tr(30)}, ${pa(30)})`);
ok([0, 30, 60, 68, 68.4].every(t => tr(t) <= -1e3 && pa(t) <= -1e3), 'antes de 1:08,5 o costado inteiro está com ferrugem (as duas frentes atrás da popa)');
const mono = (f, a, b) => { let prev = -Infinity; for (let t = a; t <= b; t += 1 / 60) { const v = f(t); if (v < prev - 1e-9) return false; prev = v; } return true; };
ok(mono(tr, 68, 75) && mono(pa, 68, 75), 'as frentes só avançam (popa → proa)');
ok(tr(69.5) > 11 && tr(69.5) < 16, `em 1:09,5 a frente do tratamento está no trecho enquadrado (${tr(69.5)?.toFixed?.(2)})`);
ok(tr(71.05) >= HULL[1] && pa(70.9) <= -1e3, `tratamento cobre o costado até 1:11 antes de a pintura começar (${tr(71.05)}, ${pa(70.9)})`);
ok(pa(72.5) > 15 && pa(72.5) < 20, `em 1:12,5 a frente da pintura está no trecho enquadrado (${pa(72.5)?.toFixed?.(2)})`);
ok([74.05, 75, 80, 110, 134].every(t => tr(t) >= 1e3 && pa(t) >= 1e3), 'depois de 1:14 o costado está todo pintado (frentes além da proa)');
let order = true; for (let t = 60; t < 80; t += 1 / 60) if (pa(t) > tr(t) + 1e-9) order = false;
ok(order, 'a pintura nunca passa à frente do tratamento (paint ≤ treat)');
// nos trechos enquadrados a frente anda devagar, no passo do pintor (≤ 3 m/s)
const slow = (f, a, b) => { let m = 0; for (let t = a; t < b; t += 1 / 60) m = Math.max(m, Math.abs(f(t + 1 / 60) - f(t)) * 60); return m; };
ok(slow(tr, 69.05, 70.55) <= 3 && slow(pa, 71.65, 73.55) <= 3, `trechos enquadrados no passo do pintor (${slow(tr, 69.05, 70.55).toFixed(2)} e ${slow(pa, 71.65, 73.55).toFixed(2)} m/s)`);
// sem saltos sobre o casco fora dos trechos rápidos: a frente nunca pula mais que 4 m entre quadros a 60 fps
let jumps = 0;
for (let t = 66; t < 76; t += 1 / 60) for (const f of [tr, pa]) { const a = f(t), b = f(t + 1 / 60); const inA = a > HULL[0] - 2 && a < HULL[1] + 2; if (inA && Math.abs(b - a) > 4) jumps++; }
ok(jumps === 0, `frentes sem saltos sobre o casco (${jumps} saltos)`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
