// node tools/test_xray.mjs — corte de seção (v2): onde fica o plano ciano a cada instante.
// Coordenadas no eixo do navio (x local: popa −49 → proa +44). s.sweepX é a posição do plano; s.hullCut é o corte vigente:
// a meia-casca próxima (bombordo, lado do cais) vira linhas onde x local ≥ hullCut; hullCut ≥ 1e3 = nada cortado.
// Ida (beat 'section'): o plano anda da proa para a popa; volta (fim do 6.4 → 2.3 + 1 s): o casco real reaparece.
import { stateAt } from '../hf/assets/world/director.js';
import { rel, beat } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };
const cut = (t) => stateAt(t).hullCut, sx = (t) => stateAt(t).sweepX;
const BOW = 44, STERN = -49, SEC = beat('section');

ok([30, SEC.t0 + 1.5, rel('s6.2', 1)].every(t => Number.isFinite(cut(t)) && Number.isFinite(sx(t))), `estado expõe hullCut e sweepX numéricos (${cut(30)}, ${sx(30)})`);
ok(cut(rel('s3.4', 3)) >= 1e3 && cut(SEC.t0) >= 1e3, 'antes da varredura nada é cortado (casco todo real)');

// sentido proa → popa: sweepX nunca cresce dentro do beat e cruza o navio inteiro
let prev = Infinity, mono = true, first = null, last = null;
for (let t = SEC.t0; t <= SEC.t1 + 1e-9; t += 1 / 60) {
  const v = sx(t); if (v > prev + 1e-9) mono = false; prev = v;
  if (Math.abs(v) < 1e3) { if (first === null) first = v; last = v; }
}
ok(mono, 'sweepX não cresce durante o beat section (o plano só anda para a popa)');
ok(first !== null && first >= BOW && last <= STERN, `o plano entra pela proa e sai pela popa (${first?.toFixed(1)} → ${last?.toFixed(1)})`);
const mid = sx(SEC.t0 + 1.5);
ok(mid > STERN && mid < BOW, `no meio do beat o plano está sobre o navio (${mid.toFixed(1)})`);
ok(stateAt(SEC.t0 + 1.5).sweepDir?.[0] < 0, 'sweepDir aponta para a popa (−x local)');
let follow = true;
for (let t = SEC.t0; t <= SEC.t1; t += 1 / 30) { const s = stateAt(t); if (Math.abs(s.sweepX) < 1e3 && Math.abs(s.hullCut - s.sweepX) > 1e-9) follow = false; }
ok(follow, 'durante a varredura o corte acompanha o plano (hullCut = sweepX)');

ok([SEC.t1 + 0.05, rel('s1.1', 2), rel('s1.3', 1), rel('s6.2', 1.5), rel('s6.4', 1)].every(t => cut(t) <= STERN), 'navio inteiro em corte do fim da varredura ao 6.4');
const back = cut(rel('s2.3', 0.2));
ok(back > STERN && back < BOW, `no início do 2.3 o casco real está voltando (frente sobre o navio: ${back.toFixed(1)})`);
ok([rel('s2.3', 1.5), rel('s2.2', 2), rel('s5.1', 3), rel('s5.4', 2), rel('sign', 3.5)].every(t => cut(t) >= 1e3), 'depois do 2.3 + 1 s nada é cortado, inclusive na saída do navio');

let jumps = 0;
for (let t = rel('s3.4', 3); t < rel('s2.4'); t += 1 / 60) { const a = cut(t), b = cut(t + 1 / 60); if (Math.abs(a) < 60 && Math.abs(b) < 60 && Math.abs(b - a) > 3) jumps++; }
ok(jumps === 0, `frente sem saltos sobre o casco (< 3 m por quadro a 60 fps; ${jumps} saltos)`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
