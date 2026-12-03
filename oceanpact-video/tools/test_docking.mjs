// node tools/test_docking.mjs — atracação com propulsão própria (v2, Task 6). Nenhum rebocador no filme: o navio chega
// paralelo ao cais, encosta de lado com os azimutais e o thruster de proa, toca as defensas devagar (elas comprimem) e os
// 6 cabos de amarração (lançante e través de proa, dois espringues, través e lançante de popa) tensionam.
import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import * as D from '../hf/assets/world/director.js';
import { rel } from '../hf/assets/world/timeline.js';

const { stateAt, BERTH } = D, DOCK = D.DOCK || { approach: [0, 0], contact: 0, lines: [0, 0] };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const at = (t) => stateAt(t);
const span = (a, b, dt, f) => { for (let t = a; t <= b + 1e-9; t += dt) f(t); };

// 1) nenhum rebocador no código do mundo, do áudio e das ferramentas (fora dos próprios testes)
let hits = '';
try { hits = execSync('grep -rilE "tug|rebocador" hf/assets/world tools/*.py tools/*.mjs', { cwd: ROOT, encoding: 'utf8' }); } catch (e) { hits = e.stdout || ''; }
const left = hits.split('\n').filter(f => f && !/(^|\/)test_[^/]*$/.test(f));
ok(left.length === 0, `nenhum rebocador fora dos testes (${left.join(', ') || 'ok'})`);
ok([0, rel('dock', 3), rel('boom', 1), rel('undock', 1), rel('depart', 3)].every(t => !('tug' in at(t))), 'stateAt não tem mais a chave tug');

// 2) o contrato da atracação
const isT = (v) => typeof v === 'number' && Number.isFinite(v);
ok(!!D.DOCK && Array.isArray(DOCK.approach) && DOCK.approach.length === 2 && DOCK.approach.every(isT) && DOCK.approach[0] < DOCK.approach[1]
  && isT(DOCK.contact) && Array.isArray(DOCK.lines) && DOCK.lines.length === 2 && DOCK.lines.every(isT) && DOCK.lines[0] < DOCK.lines[1],
  `DOCK = { approach: [t0, t1], contact, lines: [t0, t1] } (${JSON.stringify(DOCK)})`);
ok(DOCK.approach[0] < DOCK.contact && DOCK.contact < DOCK.lines[0] && DOCK.lines[1] <= rel('dock', 8.2), 'ordem: aproximação → contato → cabos, tudo até o fim da chegada');
const s0 = at(rel('dock', 2));
ok(s0.ship && s0.ship.thrust && isT(s0.ship.thrust.bow) && isT(s0.ship.thrust.stern) && s0.fenders && isT(s0.fenders.compress) && Array.isArray(s0.lines),
  'stateAt: ship.thrust { bow, stern }, fenders.compress e lines');

// 3) aproximação paralela: rumo constante, x só diminui e nunca passa do berço
const END = rel('boom', 1);
let ryBad = null, xUp = null, xIn = null, prevX = at(DOCK.approach[0]).ship.x;
span(DOCK.approach[0], END, 1 / 60, (t) => {
  const s = at(t).ship;
  if (ryBad === null && Math.abs(s.ry - BERTH.ry) > 1e-9) ryBad = t;
  if (xUp === null && s.x > prevX + 1e-9) xUp = t;
  if (xIn === null && s.x < BERTH.x - 1e-9) xIn = t;
  prevX = s.x;
});
ok(ryBad === null, `rumo constante igual a BERTH.ry da aproximação ao início do cerco${ryBad === null ? '' : ` (muda em ${ryBad.toFixed(2)} s)`}`);
ok(xUp === null, `x só diminui (deslocamento lateral rumo ao cais)${xUp === null ? '' : ` (sobe em ${xUp.toFixed(2)} s)`}`);
ok(xIn === null, `o navio nunca passa do berço (x ≥ ${BERTH.x})${xIn === null ? '' : ` (passa em ${xIn.toFixed(2)} s)`}`);

// 4) contato com as defensas em velocidade natural
const h = 1 / 120, vC = (at(DOCK.contact - h).ship.x - at(DOCK.contact + h).ship.x) / (2 * h);
ok(vC > 0.03 && vC <= 0.25, `velocidade no contato ${vC.toFixed(3)} m/s (> 0 e ≤ 0,25)`);
ok(at(DOCK.contact).ship.x > BERTH.x, 'no contato o navio ainda não chegou ao berço (as defensas ainda vão comprimir)');
const sB = at(rel('boom', 0.5)).ship;
ok(Math.abs(sB.x - BERTH.x) < 0.05 && Math.abs(sB.z - BERTH.z) < 0.05, `no berço no início do cerco (${sB.x.toFixed(3)}, ${sB.z.toFixed(3)})`);

// 5) defensas: 0 antes do contato, comprimidas (0 < c ≤ 1) depois, enquanto o navio está no berço
let fBefore = null, fAfter = null;
span(DOCK.approach[0], DOCK.contact - 0.01, 1 / 60, (t) => { const c = (at(t).fenders?.compress ?? NaN); if (fBefore === null && c !== 0) fBefore = `${c} em ${t.toFixed(2)} s`; });
span(DOCK.contact + 0.02, rel('dossier', 2), 1 / 30, (t) => { const c = (at(t).fenders?.compress ?? NaN); if (fAfter === null && !(c > 0 && c <= 1)) fAfter = `${c} em ${t.toFixed(2)} s`; });
ok(fBefore === null, `defensas sem compressão antes do contato${fBefore ? ` (${fBefore})` : ''}`);
ok(fAfter === null, `defensas comprimidas (0 < c ≤ 1) do contato ao dossiê${fAfter ? ` (${fAfter})` : ''}`);

// 5b) cada defensa comprime conforme o costado na sua altura: a face livre fica onde o costado (meia-boca hb0 na faixa das
// defensas) toca no contato; no trecho reto a deflexão é compress × rated, na proa afilada nada encosta
const F = D.FENDER || {}, defl = D.fenderDeflection || (() => NaN), xc = at(DOCK.contact).ship.x;
ok(Math.abs(F.face - (xc - F.hb0)) < 1e-9, `face livre das defensas (x ${F.face}) = costado no contato (${(xc - F.hb0).toFixed(3)})`);
ok(Math.abs(defl(0.5, 0) - 0.5 * F.rated) < 1e-9 && Math.abs(defl(0.5, -20) - 0.5 * F.rated) < 1e-9, `trecho reto: deflexão = compress × rated (${defl(0.5, 0)})`);
ok(defl(0.5, 30) === 0 && defl(0.5, 60) === 0 && defl(0.5, -60) === 0 && defl(0, 0) === 0, 'proa afilada, fora do navio e sem compressão: deflexão 0');
ok(defl(0.47, -44) > 0 && defl(0.47, -44) < defl(0.47, 0), `popa arredondada encosta menos (${defl(0.47, -44).toFixed(3)} < ${defl(0.47, 0).toFixed(3)})`);

// 6) os 6 cabos: frouxos (0) antes de DOCK.lines[0], tensos (≥ 0,9) em rel('dock', 8)
const IDS = ['lancante-proa', 'traves-proa', 'espringue-vante', 'espringue-re', 'traves-popa', 'lancante-popa'];
const lines = (t) => at(t).lines || [], L8 = lines(rel('dock', 8));
ok(L8.length === 6 && IDS.every(id => L8.some(l => l.id === id)), `6 cabos com ids ${IDS.join(', ')} (${L8.map(l => l.id).join(', ')})`);
let early = null, range01 = null;
span(DOCK.approach[0], DOCK.lines[0] - 0.01, 1 / 60, (t) => { const l = lines(t).find(x => x.tension !== 0); if (early === null && l) early = `${l.id} ${l.tension} em ${t.toFixed(2)} s`; });
span(0, rel('sign', 4), 1 / 10, (t) => { const l = lines(t).find(x => !(x.tension >= 0 && x.tension <= 1)); if (range01 === null && l) range01 = `${l.id} ${l.tension} em ${t.toFixed(1)} s`; });
ok(early === null, `tensão 0 antes de DOCK.lines[0]${early ? ` (${early})` : ''}`);
ok(L8.length === 6 && L8.every(l => l.tension >= 0.9), `todos tensos em rel('dock', 8) (${L8.map(l => l.tension.toFixed(2)).join(', ')})`);
ok(range01 === null, `tensões sempre entre 0 e 1${range01 ? ` (${range01})` : ''}`);

// 7) propulsão: thruster de proa forte enquanto o navio anda de lado; tudo desligado com o navio parado e amarrado
let weak = null, nLat = 0;
span(DOCK.approach[0], DOCK.contact, 1 / 60, (t) => {
  const vx = (at(t - h).ship.x - at(t + h).ship.x) / (2 * h);
  if (vx > 0.5) { nLat++; const b = at(t).ship.thrust?.bow; if (weak === null && !(b > 0.3)) weak = `${b.toFixed(2)} em ${t.toFixed(2)} s (vx ${vx.toFixed(2)})`; }
});
ok(nLat > 60 && weak === null, `thrust.bow > 0,3 durante o deslocamento lateral (${nLat} quadros${weak ? `; fraco: ${weak}` : ''})`);
let idle = null;
span(rel('boom', 1), rel('dossier', 2), 1 / 30, (t) => {
  const s = at(t), still = Math.abs(s.ship.x - BERTH.x) < 1e-9 && Math.abs(s.ship.z - BERTH.z) < 1e-9;
  if (idle === null && (!still || s.ship.thrust?.bow !== 0 || s.ship.thrust?.stern !== 0)) idle = `${t.toFixed(2)} s (x ${s.ship.x.toFixed(3)}, bow ${s.ship.thrust?.bow}, stern ${s.ship.thrust?.stern})`;
});
ok(idle === null, `navio parado no berço com os propulsores desligados do cerco ao dossiê${idle ? ` (${idle})` : ''}`);
let thr = null;
span(0, rel('sign', 4), 1 / 10, (t) => { const s = at(t), m = Math.max(s.ship.thrust?.bow, s.ship.thrust?.stern); if (thr === null && !(Math.abs(s.thrusters - m) <= 1e-12)) thr = t; });
ok(thr === null, `s.thrusters = maior dos dois propulsores (SIMOPS e áudio)${thr === null ? '' : ` (difere em ${thr.toFixed(1)} s)`}`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
