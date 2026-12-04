// node tools/test_undock.mjs — partida com propulsão própria e cena do dossiê (v2, Task 16; spec §7 Atos 7 e 8, §8, §6.5, §9.6).
// Ordem real (spec §8): o barco de resposta recolhe a barreira no carretel → o motor parte com um sopro de fumaça e as chaminés
// voltam a soltar fumaça → os amarradores tiram as alças dos cabeços com as mãos e os cabos sobem a bordo pelo guincho → o navio
// se afasta de lado só com os thrusters → gira a proa para o mar e sai com propulsão própria ao pôr do sol. Compressão de tempo
// (§6.5): o recolhimento começa em velocidade natural no quadro; a câmera vai para os amarradores e, quando o navio se afasta,
// a barreira já não está lá. Dossiê (2:08,5–2:12): entardecer, navio no cais desfocado ao fundo, câmera em deriva lenta.
import fs from 'fs';
import * as D from '../hf/assets/world/director.js';
import { crewAt, MOOR_T, MOORING, BOLLARD, heaveAt } from '../hf/assets/world/choreo.js';
import { rel, beat, DURATION } from '../hf/assets/world/timeline.js';

const { stateAt, BERTH, QUAY, FENDER, BOAT, BOOM, toShipLocal, shipToWorld } = D, U = D.UNDOCK;
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const isN = (v) => typeof v === 'number' && Number.isFinite(v);
const span = (a, b, dt, f) => { const n = Math.round((b - a) / dt); for (let k = 0; k <= n; k++) f(a + k * dt); };
const r2 = (v) => (isN(v) ? v.toFixed(2) : String(v));
const FPS = 60, DT = 1 / FPS, ST = new Map(), at = (t) => { const k = Math.round(t * 1e6); if (!ST.has(k)) ST.set(k, stateAt(t)); return ST.get(k); };
const DOS = beat('dossier'), DEP = beat('depart');

// 1) contrato: UNDOCK = { recover, start, release, leave }, stateAt(t).smokePuff e .mainEngine
const pair = (p) => Array.isArray(p) && p.length === 2 && p.every(isN) && p[0] < p[1];
ok(!!U && pair(U.recover) && isN(U.start) && pair(U.release) && pair(U.leave), `UNDOCK = { recover: [t0, t1], start, release: [t0, t1], leave: [t0, t1] } (${JSON.stringify(U)})`);
if (!U || !pair(U.recover) || !pair(U.release) || !pair(U.leave)) { console.log(`\n${fails} FALHA(S)`); process.exit(1); }
const s0 = at(rel('depart'));
ok(isN(s0.smokePuff) && s0.smokePuff >= 0 && s0.smokePuff <= 1 && isN(s0.mainEngine), 'stateAt(t).smokePuff (0–1) e stateAt(t).mainEngine');
ok(Math.abs(U.recover[0] - rel('undock')) < 1e-9 && Math.abs(U.recover[1] - D.BOOM_T.recover[1]) < 1e-9 && Math.abs(U.recover[0] - D.BOOM_T.recover[0]) < 1e-9,
  `recolhimento da barreira no beat undock e igual a BOOM_T.recover (${U.recover.map(r2)})`);

// 2) ordem (spec §8): recolher a barreira → partir o motor → largar os cabos → afastar de lado → sair
ok(U.recover[1] <= U.start + 1e-9 && U.start <= U.release[0] + 1e-9 && U.release[0] < U.leave[0] && U.leave[1] <= DURATION + 1e-9,
  `ordem recover ${r2(U.recover[1])} ≤ start ${r2(U.start)} ≤ release ${r2(U.release[0])} < leave ${r2(U.leave[0])}`);
ok(Math.abs(U.start - rel('depart')) <= 0.5, `partida do motor em ±0,5 s de rel('depart') (${r2(U.start - rel('depart'))} s)`);

// 3) barreira: recolhida até recover[1], antes de qualquer cabo soltar; ausente quando o navio se afasta
let recBad = null, recPrev = 0;
span(rel('dossier'), DURATION, DT, (t) => { const r = at(t).boom.recover; if (recBad === null && (r < recPrev - 1e-12 || (t < U.recover[0] - 1e-9 && r !== 0))) recBad = `${t.toFixed(3)} s (${r})`; recPrev = r; });
ok(recBad === null && at(U.recover[1]).boom.recover === 1, `recolhimento 0 → 1 monotônico, completo em recover[1]${recBad ? ` (${recBad})` : ''}`);
let early = null;
span(rel('dossier'), U.recover[1], DT, (t) => { const l = at(t).lines.find(x => x.tension < 0.999 || x.out < 0.999); if (early === null && l) early = `${l.id} em ${t.toFixed(3)} s (tensão ${r2(l.tension)}, out ${r2(l.out)})`; });
ok(early === null, `nenhum cabo solta antes de a barreira estar recolhida${early ? ` (${early})` : ''}`);

// colisor do casco (mapa de alturas medido) → pegada no mundo e teste de oclusão da linha de visada
const H = JSON.parse(fs.readFileSync(new URL('./colliders/parcel.json', import.meta.url)));
const CELLS = []; H.xs.forEach((lx, i) => H.zs.forEach((lz, j) => { if (H.top[i][j] != null) CELLS.push([lx, lz]); }));
const footprint = (sh) => { const c = Math.cos(sh.ry), s = Math.sin(sh.ry); return CELLS.map(([lx, lz]) => [sh.x + c * lx + s * lz, sh.z - s * lx + c * lz]); };
const hullAt = (sh, p) => { const [lx, ly, lz] = toShipLocal(sh, p), i = Math.round((lx - H.xs[0]) / H.step), j = Math.round((lz - H.zs[0]) / H.step); if (i < 0 || j < 0 || i >= H.xs.length || j >= H.zs.length) return false; const top = H.top[i][j], bot = H.bot[i][j]; return top != null && bot != null && ly >= bot && ly <= top; };
const occluded = (s, p) => { const c = s.cam.pos, d = Math.hypot(...p.map((v, i) => v - c[i])), n = Math.ceil(d / 0.5); for (let k = 1; k < n; k++) { const q = c.map((v, i) => v + (p[i] - v) * k / n); if (hullAt(s.ship, q)) return true; } return false; };
const v3 = { sub: (a, b) => a.map((v, i) => v - b[i]), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
const nrm = (a) => { const l = Math.hypot(...a); return a.map(v => v / l); };
const inFrame = (cam, p, m = 1) => { const f = nrm(v3.sub(cam.target, cam.pos)), r = nrm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f), d = v3.sub(p, cam.pos), z = v3.dot(d, f); if (z <= 0.3) return false; const th = Math.tan(cam.fov * Math.PI / 360) * m; return Math.abs(v3.dot(d, u) / z) <= th && Math.abs(v3.dot(d, r) / z) <= th * 16 / 9; };
const seen = (s, p) => inFrame(s.cam, p) && !occluded(s, p);
const boatPts = (b) => { const c = Math.cos(b.ry), sn = Math.sin(b.ry), out = []; for (const lx of [-BOAT.length / 2, 0, BOAT.length / 2]) for (const lz of [-BOAT.beam / 2, BOAT.beam / 2]) out.push([b.x + c * lx + sn * lz, 1.6, b.z - sn * lx + c * lz]); return out; };

// §6.5: o recolhimento começa em velocidade natural no quadro e a aceleração acontece fora dele (câmera nos amarradores)
let fastSeen = null, natSeen = 0;
span(U.recover[0], U.recover[1] + 0.8, DT, (t) => {
  const s = at(t), vis = boatPts(s.boat).some(p => seen(s, p));
  if (!vis) return;
  if (fastSeen === null && s.boat.speed > 2.5) fastSeen = `${t.toFixed(3)} s (${r2(s.boat.speed)} m/s)`;
  if (at(t + DT).boom.recover > s.boom.recover + 1e-9) natSeen += DT;
});
ok(fastSeen === null, `barco de resposta a ≤ 2,5 m/s sempre que está no quadro durante o recolhimento${fastSeen ? ` (${fastSeen})` : ''}`);
ok(natSeen >= 0.6, `o recolhimento começa à vista, em velocidade natural (${r2(natSeen)} s no quadro com a barreira subindo)`);
const sL = at(U.leave[0]);
ok(sL.boom.recover === 1, 'barreira recolhida quando o navio começa a se afastar');

// 4) cabos: o guincho folga (tensão 1 → 0) e só então o amarrador tira a alça do cabeço com as mãos; o cabo sobe a bordo
let tBad = null, oEarly = null;
const tPrev = at(U.release[0]).lines.map(l => l.tension);
span(U.release[0], DURATION, DT, (t) => {
  at(t).lines.forEach((l, i) => {
    if (tBad === null && l.tension > tPrev[i] + 1e-12) tBad = `${l.id} sobe em ${t.toFixed(3)} s`;
    if (oEarly === null && l.out < 0.999 && l.tension > 0.05) oEarly = `${l.id} em ${t.toFixed(3)} s (tensão ${r2(l.tension)})`;
    tPrev[i] = l.tension;
  });
});
ok(tBad === null && at(U.release[1]).lines.every(l => l.tension === 0), `tensão 1 → 0 monotônica, zerada em release[1]${tBad ? ` (${tBad})` : ''}`);
ok(oEarly === null, `a alça só sai do cabeço com o cabo frouxo${oEarly ? ` (${oEarly})` : ''}`);
const liftT = MOOR_T.map((m, i) => { let tl = null; span(U.release[0], DURATION, DT, (t) => { if (tl === null && at(t).lines[i].out < 0.999) tl = t; }); return tl; });
ok(liftT.every(isN), `todas as alças saem dos cabeços (${liftT.map(r2).join(', ')})`);
const handBad = [];
liftT.forEach((tl, i) => {
  if (!isN(tl)) return;
  const c = crewAt(tl)[MOOR_T[i].catcher], top = [BOLLARD.x, BOLLARD.top, MOORING[i][1]];
  const d = Math.min(...['r', 'l'].map(k => (c.hands?.[k] && c.hw?.[k] > 0.9) ? Math.hypot(...c.hands[k].map((v, j) => v - top[j])) : Infinity));
  if (!(d <= 0.6)) handBad.push(`${MOOR_T[i].catcher} (${r2(d)} m)`);
});
ok(handBad.length === 0, `cada amarrador está com as mãos na alça quando ela sai do cabeço${handBad.length ? ` (${handBad.join(', ')})` : ''}`);
let moveFirst = null;
span(U.release[0], DURATION, DT, (t) => { const s = at(t); if (moveFirst === null && Math.hypot(s.ship.x - BERTH.x, s.ship.z - BERTH.z) > 0.2 && s.lines.some(l => l.out >= 0.95)) moveFirst = t; });
ok(moveFirst === null, `o navio só se afasta com todas as alças fora dos cabeços${moveFirst === null ? '' : ` (em ${moveFirst.toFixed(2)} s)`}`);
const sA = at(rel('depart', 3));
ok(sA.lines.every(l => l.out === 0 && l.tension === 0), `cabos a bordo em rel('depart', 3) (out ${sA.lines.map(l => r2(l.out)).join(', ')})`);
const fist = (i, t) => { const B = heaveAt(i, t).B, s = at(t); if (B.frame === 'quay') return B.p; if (B.frame === 'ship') return shipToWorld(...B.p, s.ship); if (B.frame === 'eye') { const e = D.eyeWorld(i, s.lines[i], s.ship); return e.map((v, j) => v + (B.off?.[j] || 0)); } return null; };
const far = MOOR_T.map((m, i) => { const p = fist(i, rel('depart', 3.5)), f = shipToWorld(...MOORING[i][0], at(rel('depart', 3.5)).ship); return p ? Math.hypot(...p.map((v, j) => v - f[j])) : Infinity; });
ok(far.every(d => d <= 2.5), `as retinidas sobem a bordo com as alças (pinha a ≤ 2,5 m da buzina: ${far.map(r2).join(', ')})`);

// 5) motor: sopro de fumaça na partida e as chaminés voltam a soltar fumaça
let pk = -1, tPk = null, puffBad = null;
span(rel('dossier'), DURATION, DT, (t) => { const p = at(t).smokePuff; if (!(p >= 0 && p <= 1) && puffBad === null) puffBad = t; if (p > pk) { pk = p; tPk = t; } });
ok(puffBad === null && pk > 0.9 && Math.abs(tPk - rel('depart')) <= 0.5, `sopro de fumaça máximo (${r2(pk)}) em ${r2(tPk)} s, dentro de ±0,5 s de rel('depart')`);
ok(at(U.start - 0.6).smokePuff < 0.05 && at(U.start + 2.5).smokePuff < 0.05, 'o sopro é curto (some em ~2 s)');
ok(at(rel('s3.4', 3)).mainEngine === 0 && at(U.start - 0.1).mainEngine === 0 && at(U.start + 0.1).mainEngine === 1 && at(DURATION).mainEngine === 1,
  'motor principal desligado com energia de terra e ligado da partida em diante (chaminés voltam a soltar fumaça)');

// 6) afastamento lateral só com os thrusters; x nunca volta para o cais
let xBack = null, lat = 0, weak = null, xp = at(U.release[0]).ship.x;
span(U.release[0], DURATION, DT, (t) => {
  const s = at(t).ship;
  if (xBack === null && s.x < xp - 1e-9) xBack = t;
  xp = s.x;
  const a = at(t - DT / 2).ship, b = at(t + DT / 2).ship, vx = (b.x - a.x) / DT, vz = (b.z - a.z) / DT;
  const fwd = vx * Math.cos(s.ry) - vz * Math.sin(s.ry), side = vx * Math.sin(s.ry) + vz * Math.cos(s.ry);
  if (side > 0.25 && Math.abs(fwd) < 0.5) { lat += DT; if (weak === null && !(s.thrust.bow > 0.3 && s.thrust.stern > 0.3)) weak = `${t.toFixed(2)} s (proa ${r2(s.thrust.bow)}, popa ${r2(s.thrust.stern)})`; }
});
ok(lat >= 1.0 && weak === null, `afastamento de lado com thruster de proa e azimutais (${r2(lat)} s de lado${weak ? `; fraco: ${weak}` : ''})`);
ok(xBack === null, `x nunca volta para o cais depois de largar${xBack === null ? '' : ` (volta em ${xBack.toFixed(2)} s)`}`);

// 7) colisões: o casco nunca chega mais perto do cais do que atracado; o barco nunca encosta no navio
const minX = (sh) => Math.min(...footprint(sh).map(p => p[0])), X0 = minX({ x: BERTH.x, z: BERTH.z, ry: BERTH.ry });
let quayHit = null, boatHit = null;
span(U.release[0], DURATION, 1 / 30, (t) => { const s = at(t); if (quayHit === null && minX(s.ship) < X0 - 1e-6) quayHit = `${t.toFixed(2)} s (${r2(minX(s.ship))} < ${r2(X0)})`; });
ok(quayHit === null && X0 > QUAY.edgeX + 1.5, `o casco nunca cruza o cais nem as defensas (mín. x atracado ${r2(X0)})${quayHit ? ` (${quayHit})` : ''}`);
span(U.recover[0], DURATION, 1 / 30, (t) => {
  if (boatHit) return; const s = at(t), F = footprint(s.ship), P = boatPts(s.boat);
  let d = Infinity; for (const p of P) for (const q of F) d = Math.min(d, Math.hypot(p[0] - q[0], p[2] - q[1]));
  if (!(d > 1.5)) boatHit = `${t.toFixed(2)} s (${r2(d)} m)`;
});
ok(boatHit === null, `o barco de resposta nunca chega a 1,5 m do navio na partida${boatHit ? ` (${boatHit})` : ''}`);

// 8) movimento contínuo e realista: velocidade e rumo sem saltos, ≤ 15 m/s (portão "nada do nada")
let vBad = null, vMax = 0, aMax = 0, wMax = 0, wa = 0, vPrev = null, wPrev = null;
span(U.release[0], DURATION - DT, DT, (t) => {
  const a = at(t).ship, b = at(t + DT).ship, v = [(b.x - a.x) / DT, (b.z - a.z) / DT], w = Math.atan2(Math.sin(b.ry - a.ry), Math.cos(b.ry - a.ry)) / DT;
  vMax = Math.max(vMax, Math.hypot(...v)); wMax = Math.max(wMax, Math.abs(w));
  if (vPrev) { const acc = Math.hypot(v[0] - vPrev[0], v[1] - vPrev[1]) / DT; aMax = Math.max(aMax, acc); wa = Math.max(wa, Math.abs(w - wPrev) / DT); if (vBad === null && acc > 4.5) vBad = `${t.toFixed(3)} s (${r2(acc)} m/s²)`; }
  vPrev = v; wPrev = w;
});
ok(vBad === null && vMax <= 15 && wMax <= 0.15 && wa <= 0.2, `velocidade contínua (aceleração máx. ${r2(aMax)} m/s², ${r2(vMax)} m/s, giro ${r2(wMax)} rad/s, ${r2(wa)} rad/s²)${vBad ? ` (${vBad})` : ''}`);
let vNorm = null;
span(U.release[0], DURATION - DT, DT, (t) => { const d = Math.abs(at(t + DT).ship.v - at(t).ship.v); if (vNorm === null && !(d <= 0.02)) vNorm = `${t.toFixed(3)} s (Δ ${r2(d)})`; });
ok(vNorm === null, `ship.v (esteira) contínua${vNorm ? ` (${vNorm})` : ''}`);

// 9) saída: ao fim de depart o navio deixou o berço com a proa para o mar; no fim do filme está longe
const sE = at(DEP.t1), clear = minX(sE.ship) - X0, bowX = Math.cos(sE.ship.ry);
const vE = (() => { const a = at(DEP.t1 - DT).ship, b = at(DEP.t1 + DT).ship; return ((b.x - a.x) * Math.cos(sE.ship.ry) - (b.z - a.z) * Math.sin(sE.ship.ry)) / (2 * DT); })();
ok(clear >= 8 && bowX >= Math.sin(6 * Math.PI / 180) && vE >= 3, `fim de depart: ${r2(clear)} m de água entre o casco e o cais, proa ${r2(Math.asin(Math.max(-1, Math.min(1, bowX))) * 180 / Math.PI)}° para o mar, ${r2(vE)} m/s à frente`);
const dEnd = Math.hypot(at(DURATION).ship.x - BERTH.x, at(DURATION).ship.z - BERTH.z);
ok(dEnd >= 45, `no fim do filme o navio está a ${r2(dEnd)} m do berço (≥ 45)`);

// 10) dossiê: entardecer, navio atracado e desfocado ao fundo, câmera em deriva lenta com foco definido
let dBad = null, drift = 0, look = 0, focusBad = null, shipOut = null;
const DR = [rel('dossier', 1.3), DOS.t1 - 0.3];
span(DOS.t0, DOS.t1, DT, (t) => {
  const s = at(t);
  if (dBad === null && !(s.light.dusk > 0.6 && s.ship.x === BERTH.x && s.ship.z === BERTH.z && s.lines.every(l => l.tension === 1))) dBad = t;
  if (!isN(s.cam.focus)) focusBad = `${t.toFixed(2)} s (foco ${s.cam.focus})`;
});
span(DR[0], DR[1] - DT, DT, (t) => {
  const a = at(t).cam, b = at(t + DT).cam;
  drift = Math.max(drift, Math.hypot(...b.pos.map((v, i) => v - a.pos[i])) / DT);
  const fa = nrm(v3.sub(a.target, a.pos)), fb = nrm(v3.sub(b.target, b.pos));
  look = Math.max(look, Math.acos(Math.min(1, v3.dot(fa, fb))) * 180 / Math.PI / DT);
  const s = at(t), dShip = Math.hypot(...s.cam.pos.map((v, i) => v - [BERTH.x, 8, BERTH.z][i]));
  const near = s.cam.focus < 14 && Math.abs(s.cam.pos[1]) > 0.75;
  if (focusBad === null && !(s.cam.focus <= 6 && dShip >= 4 * s.cam.focus && near)) focusBad = `${t.toFixed(2)} s (foco ${r2(s.cam.focus)} m, navio a ${r2(dShip)} m)`;
  if (shipOut === null && !inFrame(s.cam, [BERTH.x, 8, BERTH.z])) shipOut = t;
});
ok(dBad === null, `dossiê ao entardecer (dusk > 0,6) com o navio atracado${dBad === null ? '' : ` (falha em ${dBad.toFixed(2)} s)`}`);
ok(drift <= 1.5 && look <= 5, `câmera em deriva lenta no dossiê (${r2(drift)} m/s, ${r2(look)}°/s)`);
ok(focusBad === null, `foco definido e raso no dossiê: navio desfocado ao fundo${focusBad ? ` (${focusBad})` : ''}`);
ok(shipOut === null, `navio no quadro durante o dossiê${shipOut === null ? '' : ` (sai em ${shipOut.toFixed(2)} s)`}`);
const fU = at(rel('undock', 0.6)).cam, dU = Math.hypot(...fU.target.map((v, i) => v - fU.pos[i]));
ok(Math.abs(fU.focus - dU) < 1e-6, `o foco volta ao assunto na partida (foco ${r2(fU.focus)} m = alvo ${r2(dU)} m)`);

// 11) portão "nada do nada": a Task 16 não deixa exceções
const EX = JSON.parse(fs.readFileSync(new URL('./gradual-exceptions.json', import.meta.url)));
const mine = EX.filter(e => e.owner === 'Task 16');
ok(mine.length === 0, `nenhuma exceção da Task 16 em gradual-exceptions.json (${mine.map(e => `${e.id} ${e.t0}–${e.t1}`).join(', ') || 'ok'})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
