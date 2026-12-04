// node tools/test_coat.mjs — pintura do costado por cobertura no tempo (spec §9.6, Task 12; hf/assets/world/coat.js).
// O painel enquadrado (bombordo) recebe jato → primer → tinta em passadas horizontais; o resto do casco é pintado fora do quadro.
//   • área nova de cada camada, entre quadros, só a ≤ 0,8 m do bico daquele quadro, e só com o bico aberto;
//   • ordem das camadas em todo ponto (primer só sobre metal jateado, tinta só sobre primer); nada abaixo da linha d'água;
//   • brilho úmido cai com o tempo desde a passada (≈ 1,5 s);
//   • plataforma: chega e sai rodando (sem salto), sapatas baixas só parada, talabarte preso antes de o cesto sair do chão;
//   • o que muda fora do quadro (resto do casco, mangueiras) muda quando a câmera do diretor não vê o lugar;
//   • a câmera do diretor vê o bico trabalhando em toda passada.
import { stateAt, shipToWorld, BERTH } from '../hf/assets/world/director.js';
import { rel } from '../hf/assets/world/timeline.js';
import * as C from '../hf/assets/world/coat.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };
const r3 = (v) => Math.round(v * 1000) / 1000;
const API = ['coverAt', 'wetAt', 'nozzleAt', 'mewpAt', 'panelCover', 'coatUniforms'];
ok(API.every(k => typeof C[k] === 'function') && C.STROKES?.length >= 6 && C.FILL && Array.isArray(C.SWAPS), `coat.js expõe ${API.join(', ')}, STROKES, FILL e SWAPS (${API.filter(k => typeof C[k] !== 'function').join(', ') || 'ok'})`);
if (fails) { console.log(`\n${fails} FALHA(S)`); process.exit(1); }

const { coverAt, wetAt, nozzleAt, mewpAt, STROKES, FILL, SWAPS, PANEL, WATERLINE } = C;
const side = PANEL.side, DT = 1 / 60;
const T0 = rel('s6.4', 1), T1 = Math.min(FILL.port, FILL.stbd) - 0.05;     // trecho do painel (antes de qualquer pintura fora do quadro)
// grade do painel com folga de 0,5 m em volta
const GRID = []; for (let x = PANEL.x[0] - 0.5; x <= PANEL.x[1] + 0.5 + 1e-9; x += 0.04) for (let y = PANEL.rows[1] - 0.8; y <= PANEL.rows[0] + 0.8 + 1e-9; y += 0.04) GRID.push([x, y]);

// ---------------------------------------------------------------- área nova perto do bico; nada com o bico fechado; ordem das camadas
let far = 0, closed = 0, order = 0, worst = 0, firstFar = '', firstOrder = '';
let prev = GRID.map(([x, y]) => coverAt(side, x, y, T0).a);
for (let t = T0 + DT; t <= T1; t += DT) {
  const nz = nozzleAt(t), nzp = nozzleAt(t - DT), open = nz.on || nzp.on;
  const cur = GRID.map(([x, y]) => coverAt(side, x, y, t).a);
  for (let i = 0; i < GRID.length; i++) {
    const [x, y] = GRID[i], a = cur[i], b = prev[i];
    for (let k = 0; k < 3; k++) if (a[k] > b[k] + 1e-4) {
      if (!open) closed++;
      const d = Math.hypot(x - nz.x, y - nz.y); worst = Math.max(worst, d);
      if (d > 0.8) { far++; firstFar ||= `t=${r3(t)} (${r3(x)}, ${r3(y)}) camada ${k} a ${r3(d)} m do bico`; }
    }
    if ((a[1] > 0.01 && a[0] < 0.9) || (a[2] > 0.01 && a[1] < 0.5)) { order++; firstOrder ||= `t=${r3(t)} (${r3(x)}, ${r3(y)}) ${a.map(r3)}`; }
  }
  prev = cur;
}
ok(far === 0, `área nova de cada camada a ≤ 0,8 m do bico do quadro (pior ${r3(worst)} m${firstFar ? '; ' + firstFar : ''})`);
ok(closed === 0, `cobertura não cresce com o bico fechado (${closed} pontos)`);
ok(order === 0, `ordem das camadas: primer só sobre metal jateado, tinta só sobre primer (${order} pontos${firstOrder ? '; ' + firstOrder : ''})`);
const end = C.panelCover(T1);
ok(end.every(v => v > 0.55) && C.panelCover(rel('s2.3', 0.3)).every(v => v === 0), `painel começa enferrujado e termina com as três camadas (${C.panelCover(T1).map(r3)})`);
// as camadas entram cada uma no seu beat: jato e primer no 2.3, tinta no 2.1
const firstOn = (k) => STROKES.find(s => s.layer === k).t0, lastOff = (k) => STROKES.filter(s => s.layer === k).at(-1).t1;
ok(firstOn(0) >= rel('s2.3') && lastOff(1) <= rel('s2.1', 0.05) && firstOn(2) >= rel('s2.1') && lastOff(2) <= rel('s2.1', 2.2),
  `jato e primer no 2.3, tinta no 2.1 (jato ${r3(firstOn(0))}, primer até ${r3(lastOff(1))}, tinta ${r3(firstOn(2))}–${r3(lastOff(2))})`);
// passadas horizontais de ~1,2 m, de cima para baixo, 50 % de sobreposição (faixas de 0,5 m a cada 0,25 m)
const strokesOk = STROKES.every(s => Math.abs(Math.abs(s.xb - s.xa) - 1.2) < 0.05) &&
  [0, 1, 2].every(k => { const ys = STROKES.filter(s => s.layer === k).map(s => s.y); return ys[0] === Math.max(...ys) && Math.abs(ys[0] - ys[1] - 0.25) < 1e-6; });
ok(strokesOk, `passadas horizontais de 1,2 m, de cima para baixo, faixas sobrepostas pela metade (${STROKES.map(s => `${s.layer}:${r3(s.y)}`).join(' ')})`);
// primeira demão translúcida (~0,6), sobreposição opaca
const cMid = coverAt(side, 19, (PANEL.rows[0] + PANEL.rows[1]) / 2, T1).a[2], cTop = coverAt(side, 19, PANEL.rows[0] + 0.2, T1).a[2];
ok(cTop > 0.5 && cTop < 0.7 && cMid > 0.85, `tinta: uma demão ≈ 0,6, sobreposição opaca (${r3(cTop)} / ${r3(cMid)})`);

// ---------------------------------------------------------------- nada abaixo da linha d'água (nem depois de pintado o casco)
let below = 0;
for (const t of [rel('s2.3', 2), rel('s2.1', 1.5), FILL.port + 1, FILL.stbd + 1, rel('sign', 2)]) for (const sd of [-1, 1]) for (let x = -49; x <= 44; x += 3) for (let y = 0; y < WATERLINE - 1e-6; y += 0.1) if (coverAt(sd, x, y, t).a.some(v => v > 0)) below++;
ok(below === 0 && coverAt(-1, 0, WATERLINE + 0.2, FILL.port + 0.1).a.every(v => v === 1) && coverAt(1, 0, WATERLINE + 0.2, FILL.stbd + 0.1).a.every(v => v === 1), `nada pintado abaixo da linha d'água; casco todo pintado depois (${below})`);

// ---------------------------------------------------------------- brilho úmido
let wetBad = 0, wetN = 0;
for (const [x, y] of [[18.8, PANEL.rows[0]], [19.3, PANEL.rows[1]], [19.0, PANEL.mid]]) {
  const last = coverAt(side, x, y, T1).last[2]; wetN++;
  let pw = 2;
  for (let t = last; t <= last + 2.5; t += DT) { const w = wetAt(side, x, y, t); if (w > pw + 1e-9) wetBad++; pw = w; }
  if (!(wetAt(side, x, y, last + 0.1) > 0.7 && wetAt(side, x, y, last + 1.6) < 0.02)) wetBad++;
}
ok(wetBad === 0 && wetN === 3, `brilho úmido decresce desde a última passada e some em ~1,5 s (${wetBad})`);

// ---------------------------------------------------------------- plataforma e pintor
const M = (t) => mewpAt(t);
const m0 = M(0);
const KEYS = ['chassis', 'drive', 'outriggers', 'basket', 'yaw', 'raise', 'clipped', 'aboard'];
ok(KEYS.every(k => m0[k] !== undefined), `mewpAt(t) expõe ${KEYS.join(', ')} (${KEYS.filter(k => m0[k] === undefined).join(', ') || 'ok'})`);
let jump = 0, legs = 0, bmax = 0, cmax = 0, unclipped = 0, early = '', boomMoving = 0;
for (let t = 0; t < 145; t += 1 / 30) {
  const a = M(t), b = M(t + 1 / 30);
  const dc = Math.hypot(b.chassis[0] - a.chassis[0], b.chassis[2] - a.chassis[2]) * 30, db = Math.hypot(...b.basket.map((v, i) => v - a.basket[i])) * 30;
  cmax = Math.max(cmax, dc); bmax = Math.max(bmax, db);
  if (dc > 1.6) jump++;
  if (dc > 1e-4 && (a.outriggers > 0 || b.outriggers > 0)) legs++;
  if (db - dc > 1e-3 && a.outriggers < 1) boomMoving++;
  if ((a.raise > 0 || a.basket[1] > 2.5 + 0.2) && a.aboard && !a.clipped) { unclipped++; early ||= `t=${r3(t)}`; }
  if (a.raise > 0 && !a.aboard) { unclipped++; early ||= `t=${r3(t)} sem pintor`; }
}
ok(jump === 0 && bmax <= 2.2, `plataforma e cesto sem salto (chassi até ${r3(cmax)} m/s ≤ 1,6; cesto até ${r3(bmax)} m/s ≤ 2,2)`);
ok(legs === 0 && boomMoving === 0, `sapatas no chão só com a plataforma parada; lança só se mexe com as sapatas baixas (${legs}, ${boomMoving})`);
ok(unclipped === 0, `talabarte preso antes de o cesto sair do chão, e o cesto só sobe com o pintor (${unclipped}${early ? ' ' + early : ''})`);
const zA = M(rel('section', -4)).chassis[2], zP = M(rel('s2.3', 1)).chassis[2], zB = M(C.PAINT_T.leave[1] + 0.5).chassis[2];
ok(zA < zP - 4 && zB < zP - 4 && C.PAINT_T.leave[1] < rel('s4.4') && M(rel('section', -4)).drive === 0 && M(rel('section', 2.95)).drive === 1, `plataforma chega rodando pelo cais e vai embora rodando (z ${r3(zA)} → ${r3(zP)} → ${r3(zB)})`);
ok(M(rel('s2.3', 1.5)).basket[1] >= 4.4 && M(rel('s2.1', 1.0)).basket[1] >= 4.4 && M(rel('s2.4', 1)).raise === 0, `cesto na altura de trabalho (piso ≥ 4,4 m, ≥ 1,9 m acima do cais) e de volta ao chão (${r3(M(rel('s2.3', 1.5)).basket[1])}, ${r3(M(rel('s2.1', 1.0)).basket[1])})`);

// ---------------------------------------------------------------- câmera do diretor: vê o bico em toda passada; não vê o que muda fora do quadro
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map(v => v / l); };
// ponto em quadro (16:9, fov vertical do diretor, margem m em NDC); n = normal (frente voltada para a câmera) ou null
function seen(t, p, n = null, m = 0) {
  const s = stateAt(t), cam = s.cam, f = norm(sub(cam.target, cam.pos)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const d = sub(p, cam.pos), z = dot(d, f); if (z <= 0.1) return false;
  const th = Math.tan((cam.fov * Math.PI / 180) / 2), x = dot(d, r) / (z * th * 16 / 9), y = dot(d, u) / (z * th);
  if (Math.abs(x) > 1 - m || Math.abs(y) > 1 - m) return false;
  return !n || dot(n, sub(cam.pos, p)) > 0;
}
const shipN = (sd) => { const a = shipToWorld(0, 0, 0), b = shipToWorld(0, 0, sd); return norm(sub(b, a)); };
const hullPt = (sd, x, y, zs = 10.5) => shipToWorld(x, y, sd * zs);
let blind = 0, blindAt = '';
for (const s of STROKES) for (let t = s.t0; t <= s.t1; t += DT) { const nz = nozzleAt(t); if (!seen(t, hullPt(side, nz.x, nz.y), shipN(side), 0.08)) { blind++; blindAt ||= `t=${r3(t)}`; } }
ok(blind === 0, `câmera do diretor vê o bico em toda passada (${blind} quadros${blindAt ? ' ' + blindAt : ''})`);
// resto do casco: pintado num instante em que nenhum ponto daquele bordo está no quadro de frente para a câmera
const fillSeen = [];
for (const [sd, F] of [[-1, FILL.port], [1, FILL.stbd]]) for (const t of [F - 1 / 30, F, F + 1 / 30])
  for (let x = -49; x <= 44; x += 1) for (let y = 1.4; y <= 8.4; y += 0.5) for (const zs of [10.5, 8, 5]) if (seen(t, hullPt(sd, x, y, zs), shipN(sd))) { fillSeen.push(`${sd < 0 ? 'BB' : 'BE'} t=${r3(t)} x=${x}`); break; }
ok(fillSeen.length === 0, `resto do casco pintado fora do quadro (${fillSeen.slice(0, 3).join('; ') || 'ok'})`);
const swapSeen = SWAPS.filter(w => [w.t - 1 / 30, w.t, w.t + 1 / 30].some(t => w.at.some(p => seen(t, p, null, -0.1))));
ok(SWAPS.length >= 2 && swapSeen.length === 0, `trocas fora do quadro: ${SWAPS.map(w => `${w.what} ${r3(w.t)}`).join(', ')} (${swapSeen.map(w => w.what).join(', ') || 'nenhuma vista'})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
