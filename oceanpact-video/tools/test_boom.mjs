// node tools/test_boom.mjs — cerco preventivo (v2, Task 7). Depois de atracar, o barco de resposta OceanPact paga a
// barreira de contenção do carretel de ré: um tripulante segura a ponta no cais junto à proa, o barco contorna o navio e
// o arco de 180° fecha no cais junto à popa. Lançamento no beat `boom` (rampa de velocidade: começo natural, meio
// acelerado no zenital); a barreira fica até a desatracação e o barco a recolhe até rel('undock', 3).
import fs from 'fs';
import * as D from '../hf/assets/world/director.js';
import { rel, beat, DURATION } from '../hf/assets/world/timeline.js';

const { stateAt, BERTH, SHIP, QUAY, DIVE } = D, BOOM = D.BOOM, BOAT = D.BOAT;
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const isN = (v) => typeof v === 'number' && Number.isFinite(v);
const span = (a, b, dt, f) => { for (let t = a; t <= b + 1e-9; t += dt) f(t); };
const B = beat('boom'), FPS = 60;

// 1) contrato
const s0 = stateAt(rel('boom', 3));
ok(!!BOOM && typeof BOOM.pointsAt === 'function' && isN(BOOM.length), 'BOOM = { pointsAt(deploy), length }');
ok(!!BOAT && isN(BOAT.length) && isN(BOAT.beam) && BOAT.length >= 15 && BOAT.length <= 21 && BOAT.length < SHIP.length / 4, `BOAT: barco de ~18 m, menor que o navio (${BOAT && BOAT.length} × ${BOAT && BOAT.beam})`);
ok(s0.boat && ['x', 'z', 'ry', 'speed', 'reel'].every(k => isN(s0.boat[k])) && typeof s0.boat.active === 'boolean', 'stateAt(t).boat = { x, z, ry, active, speed, reel }');
ok(s0.boom && isN(s0.boom.deploy) && isN(s0.boom.recover), 'stateAt(t).boom = { deploy, recover }');
if (!BOOM || !BOAT || !s0.boat || !s0.boom) { console.log(`\n${fails} FALHA(S)`); process.exit(1); }

// colisor do Parcel: células do mapa de alturas com casco (qualquer altura), passadas para o mundo pela pose do navio
const H = JSON.parse(fs.readFileSync(new URL('./colliders/parcel.json', import.meta.url)));
const CELLS = []; H.xs.forEach((lx, i) => H.zs.forEach((lz, j) => { if (H.top[i][j] != null) CELLS.push([lx, lz]); }));
const footprint = (ship) => { const c = Math.cos(ship.ry), s = Math.sin(ship.ry); return CELLS.map(([lx, lz]) => [ship.x + c * lx + s * lz, ship.z - s * lx + c * lz]); };
const FOOT0 = footprint({ x: BERTH.x, z: BERTH.z, ry: BERTH.ry });
const dist2D = (P, Q) => { let m = Infinity; for (const p of P) for (const q of Q) m = Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1])); return m; };
const visible = (s) => BOOM.pointsAt(Math.min(s.boom.deploy, 1 - s.boom.recover));

// 2) o arco: na água, longe do casco, fechado no cais junto à proa e junto à popa, contornando o navio (180°)
const P1 = BOOM.pointsAt(1);
ok(Array.isArray(P1) && P1.length >= 50 && P1.every(p => p.length === 2 && isN(p[0]) && isN(p[1])), `pointsAt(1): lista de [x, z] (${P1.length} pontos)`);
ok(P1.every(p => p[0] > QUAY.edgeX), 'todo o arco na água (x > borda do cais)');
const dHull = dist2D(P1, FOOT0);
ok(dHull > 1.5, `arco a mais de 1,5 m do casco (mín. ${dHull.toFixed(2)} m)`);
let partial = null; for (let f = 0.05; f < 1; f += 0.05) { const d = dist2D(BOOM.pointsAt(f), FOOT0); if (partial === null && !(d > 1.5)) partial = `${f.toFixed(2)}: ${d.toFixed(2)} m`; }
ok(partial === null, `arco parcial também longe do casco${partial ? ` (${partial})` : ''}`);
const half = SHIP.length / 2, [a0, a1] = [P1[0], P1[P1.length - 1]];
ok(Math.abs(a0[0] - QUAY.edgeX) <= 0.5 && Math.abs(a1[0] - QUAY.edgeX) <= 0.5, `extremos a ≤ 0,5 m da borda do cais (${a0[0].toFixed(2)}, ${a1[0].toFixed(2)})`);
ok(a0[1] < BERTH.z - half && a0[1] > BERTH.z - half - 15, `primeiro extremo junto à proa (z ${a0[1].toFixed(1)}; proa em ${(BERTH.z - half).toFixed(1)})`);
ok(a1[1] > BERTH.z + half && a1[1] < BERTH.z + half + 25, `último extremo junto à popa (z ${a1[1].toFixed(1)}; popa em ${(BERTH.z + half).toFixed(1)})`);
const tan = (P, i, j) => { const v = [P[j][0] - P[i][0], P[j][1] - P[i][1]], l = Math.hypot(...v); return v.map(x => x / l); };
const T0 = tan(P1, 0, 3), T1 = tan(P1, P1.length - 4, P1.length - 1);
ok(T0[0] > 0.7 && T1[0] < -0.7, `arco de 180°: sai do cais para o mar e volta para o cais (${T0.map(v => v.toFixed(2))} → ${T1.map(v => v.toFixed(2))})`);
ok(Math.max(...P1.map(p => p[0])) > BERTH.x + SHIP.beam / 2 + 1.5, 'o arco passa por fora do costado de boreste');
const pf = BOOM.pointsAt(0.5), pfEnd = pf[pf.length - 1], mid = P1.reduce((best, p) => Math.abs(p[1] - pfEnd[1]) < Math.abs(best[1] - pfEnd[1]) && p[0] > 10 ? p : best, P1[0]);
ok(Math.hypot(pfEnd[0] - mid[0], pfEnd[1] - mid[1]) < 2, 'pointsAt(f) é o começo do arco completo (a barreira ocupa o mesmo caminho)');
ok(BOOM.pointsAt(0).length <= 1 || dist2D(BOOM.pointsAt(0), [a0]) < 0.01, 'pointsAt(0): só a ponta no cais');

// 3) lançamento no beat boom: 0 → 1, monotônico; inteiro até a desatracação; recolhido até rel('undock', 3)
let mono = null, prev = -1;
span(B.t0, B.t1, 1 / FPS, (t) => { const d = stateAt(t).boom.deploy; if (mono === null && d < prev - 1e-12) mono = t; prev = d; });
ok(stateAt(B.t0).boom.deploy === 0 && stateAt(B.t0 - 0.5).boom.deploy === 0, 'deploy = 0 no início do beat boom (e antes)');
ok(mono === null, `deploy monotônico no beat boom${mono === null ? '' : ` (cai em ${mono.toFixed(3)} s)`}`);
let full = null; span(B.t1, rel('undock'), 1 / 10, (t) => { const s = stateAt(t); if (full === null && !(s.boom.deploy === 1 && s.boom.recover === 0)) full = `${t.toFixed(1)} s (deploy ${s.boom.deploy}, recover ${s.boom.recover})`; });
ok(full === null, `barreira inteira do fim do beat boom até rel('undock', 0)${full ? ` (${full})` : ''}`);
let rm = null, rp = -1; span(rel('undock'), DURATION, 1 / FPS, (t) => { const r = stateAt(t).boom.recover; if (rm === null && r < rp - 1e-12) rm = t; rp = r; });
ok(rm === null, 'recover monotônico');
let gone = null; span(rel('undock', 3), DURATION, 1 / 10, (t) => { if (gone === null && visible(stateAt(t)).length > 1) gone = t; });
ok(stateAt(rel('undock', 3)).boom.recover === 1 && gone === null, `barreira recolhida até rel('undock', 3) e não volta${gone === null ? '' : ` (volta em ${gone.toFixed(1)} s)`}`);

// 4) barco: nunca cruza o navio; fica perto da ponta durante o lançamento
const inBox = (b, p, m) => { const c = Math.cos(b.ry), s = Math.sin(b.ry), dx = p[0] - b.x, dz = p[1] - b.z; const lx = c * dx - s * dz, lz = s * dx + c * dz; return Math.abs(lx) < BOAT.length / 2 + m && Math.abs(lz) < BOAT.beam / 2 + m; };
// (com o navio no berço; a saída do navio depois do recolhimento é da Task 16 — UNDOCK, test_undock)
let cross = null;
span(0, DURATION, 1 / 30, (t) => { if (cross) return; const s = stateAt(t); if (Math.hypot(s.ship.x - BERTH.x, s.ship.z - BERTH.z) > 1e-6) return; const hit = footprint(s.ship).find(p => inBox(s.boat, p, 0.5)); if (hit) cross = `${t.toFixed(2)} s (célula ${hit.map(v => v.toFixed(1))})`; });
let nAt = 0; span(rel('boom'), rel('undock'), 1 / 30, (t) => { const s = stateAt(t); if (Math.hypot(s.ship.x - BERTH.x, s.ship.z - BERTH.z) <= 1e-6) nAt++; });
ok(cross === null && nAt > 30 * 100, `caixa do barco nunca cruza o colisor do navio atracado${cross ? ` (${cross})` : ''}`);
let quayHit = null;
span(rel('boom'), DURATION, 1 / 30, (t) => { if (quayHit) return; const b = stateAt(t).boat, c = Math.cos(b.ry), s = Math.sin(b.ry);
  for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const lx = u * BOAT.length / 2, lz = v * BOAT.beam / 2, x = b.x + c * lx + s * lz; if (x < QUAY.edgeX + 0.3) { quayHit = `${t.toFixed(2)} s (x ${x.toFixed(2)})`; break; } } });
ok(quayHit === null, `barco sempre na água, sem encostar no muro do cais${quayHit ? ` (${quayHit})` : ''}`);
let far = null;
span(B.t0, B.t1, 1 / FPS, (t) => { const s = stateAt(t); if (!(s.boom.deploy > 0 && s.boom.deploy < 1) || far) return; const P = BOOM.pointsAt(s.boom.deploy), tip = P[P.length - 1], d = Math.hypot(s.boat.x - tip[0], s.boat.z - tip[1]); if (d > 25) far = `${t.toFixed(2)} s (${d.toFixed(1)} m)`; });
ok(far === null, `barco a ≤ 25 m da ponta da barreira durante o lançamento${far ? ` (${far})` : ''}`);

// 5) rampa de velocidade da ponta: natural no primeiro segundo, acelerada no meio
const sp = (t) => (stateAt(t + 1 / 240).boom.deploy - stateAt(t - 1 / 240).boom.deploy) * BOOM.length * 120;
let v1 = 0, vmax = 0; span(B.t0 + 0.01, B.t0 + 1, 1 / FPS, (t) => { v1 = Math.max(v1, sp(t)); }); span(B.t0, B.t1, 1 / FPS, (t) => { vmax = Math.max(vmax, sp(t)); });
ok(v1 > 0.2 && v1 <= 2.5, `ponta a velocidade natural no primeiro segundo (${v1.toFixed(2)} m/s, ≤ 2,5)`);
ok(vmax >= 3 * v1, `trecho acelerado: máximo ≥ 3× o do primeiro segundo (${vmax.toFixed(1)} m/s)`);

// 6) continuidade a 60 fps e velocidade coerente com o movimento
let jump = null, spBad = null, pb = stateAt(0);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
for (let i = 1; i <= Math.round(DURATION * FPS); i++) {
  const t = i / FPS, s = stateAt(t), dp = Math.hypot(s.boat.x - pb.boat.x, s.boat.z - pb.boat.z);
  const bad = dp > 2.5 ? `barco ${dp.toFixed(2)} m` : Math.abs(wrap(s.boat.ry - pb.boat.ry)) > 0.15 ? `rumo ${wrap(s.boat.ry - pb.boat.ry).toFixed(3)} rad`
    : Math.abs(s.boom.deploy - pb.boom.deploy) > 0.02 ? `deploy ${(s.boom.deploy - pb.boom.deploy).toFixed(3)}` : Math.abs(s.boom.recover - pb.boom.recover) > 0.03 ? `recover ${(s.boom.recover - pb.boom.recover).toFixed(3)}` : null;
  if (bad && jump === null) jump = `${t.toFixed(3)} s: ${bad}`;
  const qa = stateAt(t - 0.5 / FPS).boat, qb = stateAt(t + 0.5 / FPS).boat, dc = Math.hypot(qb.x - qa.x, qb.z - qa.z) * FPS;   // deslocamento no quadro centrado em t
  if (spBad === null && Math.abs(s.boat.speed - dc) > 0.15 * dc + 0.3) spBad = `${t.toFixed(2)} s (speed ${s.boat.speed.toFixed(2)}, medido ${dc.toFixed(2)})`;
  pb = s;
}
ok(jump === null, `barco e barreira contínuos a 60 fps${jump ? ` (${jump})` : ''}`);
ok(spBad === null, `boat.speed acompanha o deslocamento (espuma e som)${spBad ? `: ${spBad}` : ''}`);
let idle = null; span(B.t1 + 0.5, rel('dossier'), 1 / 10, (t) => { const b = stateAt(t).boat; if (idle === null && (b.active || b.speed > 1e-9)) idle = t; });
ok(idle === null, `barco parado em espera depois do cerco${idle === null ? '' : ` (anda em ${idle.toFixed(1)} s)`}`);
ok(stateAt(rel('boom', 2)).boat.active && stateAt(rel('undock', 1)).boat.active, 'barco com o motor ligado ao lançar e ao recolher');

// 7) a barreira não toca o navio enquanto ele está amarrado, e o bote de mergulho fica dentro do cerco
let touch = null;
span(B.t0, rel('undock'), 1 / 10, (t) => { if (touch) return; const s = stateAt(t), P = visible(s); if (P.length > 1) { const d = dist2D(P, footprint(s.ship)); if (!(d > 1.5)) touch = `${t.toFixed(1)} s (${d.toFixed(2)} m)`; } });
ok(touch === null, `barreira a mais de 1,5 m do navio atracado${touch ? ` (${touch})` : ''}`);
const rib = []; const [rx, , rz] = DIVE.boat.pos; for (let x = rx - 1.5; x <= rx + 1.5; x += 0.5) for (let z = rz - 3.8; z <= rz + 3.6; z += 0.4) rib.push([x, z]);
const dRib = dist2D(P1, rib);
ok(dRib > 1, `bote de apoio do mergulho dentro do cerco, longe da barreira (${dRib.toFixed(2)} m)`);
let reelBad = null, r0 = stateAt(B.t0).boat.reel;
span(B.t0, B.t1, 1 / 30, (t) => { const r = stateAt(t).boat.reel; if (reelBad === null && r < r0 - 1e-9) reelBad = t; r0 = r; });
ok(reelBad === null && stateAt(rel('boom', 5)).boat.reel > stateAt(rel('boom', 0.5)).boat.reel, 'carretel gira enquanto paga a barreira');

// linha ciano: com a guia acesa (> 0,5) e o barco ainda lançando, a cabeça da guia fica ≥ 10 m à frente da proa (rota planejada
// visível no zenital, não escondida sob o casco) até o fim do arco
let guideHid = null;
span(rel('boom', 3.4), D.BOOM_T.hand - 0.05, 1 / 30, (t) => {
  const s = stateAt(t), g = s.boom.guide, paid = s.boom.deploy * BOOM.length, bow = paid + BOAT.lead + BOAT.length;
  if (guideHid === null && g.opacity > 0.5 && g.head * BOOM.length < Math.min(BOOM.length, bow + 10)) guideHid = `${t.toFixed(2)} s (cabeça ${(g.head * BOOM.length).toFixed(1)} m, proa ${bow.toFixed(1)} m)`;
});
ok(guideHid === null, `guia ciano à frente da proa do barco no zenital${guideHid ? ` (${guideHid})` : ''}`);

// a câmera passa a ≥ 3 m das defensas do cais (célula a cada 12 m de z −138 a +138, do muro até x 2,8, y 0,1–2,4, ±1 m em z)
let camFender = null;
span(rel('dock'), rel('s3.1'), 1 / 30, (t) => {
  const [x, y, z] = stateAt(t).cam.pos, k = Math.round((z + 138) / 12), fz = -138 + 12 * Math.max(0, Math.min(23, k));
  const d = Math.hypot(Math.max(0, x - 2.8, -x), Math.max(0, 0.1 - y, y - 2.4), Math.max(0, Math.abs(z - fz) - 1));
  if (camFender === null && d < 3) camFender = `${t.toFixed(2)} s (${d.toFixed(2)} m da defensa em z ${fz})`;
});
ok(camFender === null, `câmera longe das defensas do cais no cerco${camFender ? ` (${camFender})` : ''}`);

// a câmera nunca entra no barco de resposta (caixa de 18 × 5,6 m, do fundo ao radar, com 1,5 m de folga)
let camIn = null;
span(rel('boom', -1), rel('depart', 1), 1 / 30, (t) => {
  const s = stateAt(t), b = s.boat, [x, y, z] = s.cam.pos, dx = x - b.x, dz = z - b.z, c = Math.cos(b.ry), sn = Math.sin(b.ry);
  const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
  if (camIn === null && Math.abs(lx) < BOAT.length / 2 + 1.5 && Math.abs(lz) < BOAT.beam / 2 + 1.5 && y < 5.9 + 1.5) camIn = t;
});
ok(camIn === null, `câmera fora do barco de resposta${camIn === null ? '' : ` (entra em ${camIn.toFixed(2)} s)`}`);

// §6.5 e §9.6 (Task 9b): o time-lapse do lançamento só acontece com a câmera no alto. No plano fechado do carretel, com a
// equipe no cais, o barco anda em velocidade natural, e a água acelera junto no zenital (relógio da água stateAt(t).wt).
const LAPSE0 = D.BOOM_T.fast[0];
let closeFast = null;
span(B.t0, LAPSE0, 1 / 30, (t) => { const v = stateAt(t).boat.speed; if (closeFast === null && v > 2.5) closeFast = `${t.toFixed(2)} s (${v.toFixed(1)} m/s)`; });
ok(closeFast === null && LAPSE0 >= rel('boom', 2.7), `plano fechado do carretel: barco a ≤ 2,5 m/s até o time-lapse (${LAPSE0.toFixed(2)} s)${closeFast ? ` (${closeFast})` : ''}`);
let lowLapse = null;
span(B.t0, B.t1, 1 / 30, (t) => { const s = stateAt(t); if (lowLapse === null && s.boat.speed > 12 && s.cam.pos[1] < 15) lowLapse = `${t.toFixed(2)} s (${s.boat.speed.toFixed(1)} m/s, câmera a ${s.cam.pos[1].toFixed(1)} m)`; });
ok(lowLapse === null, `time-lapse do barco (> 12 m/s) só com a câmera a ≥ 15 m de altura${lowLapse ? ` (${lowLapse})` : ''}`);
const wt = (t) => stateAt(t).wt, wRate = (t) => (wt(t + 1e-3) - wt(t - 1e-3)) / 2e-3, LMID = (D.BOOM_T.fast[0] + D.BOOM_T.fast[1]) / 2;
let wBad = null;
span(0, DURATION - 1 / 30, 1 / 30, (t) => { const d = wt(t + 1 / 30) - wt(t); if (wBad === null && !(d > 0 && d <= 10 / 30 + 1e-9)) wBad = `${t.toFixed(2)} s (Δ ${d})`; });
ok(isN(wt(0)) && Math.abs(wRate(rel('boom', 1)) - 1) < 1e-3 && Math.abs(wRate(rel('s3.1', 1)) - 1) < 1e-3 && wRate(LMID) >= 5 && wBad === null,
  `água acelera junto no time-lapse: ritmo ${isN(wt(0)) ? wRate(rel('boom', 1)).toFixed(2) : '—'} no carretel, ${isN(wt(0)) ? wRate(LMID).toFixed(1) : '—'}× no zenital, 1 depois; contínuo${wBad ? ` (${wBad})` : ''}`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
