// node tools/test_director.mjs — o diretor (stateAt) é contínuo, determinístico e segue o roteiro
import { stateAt, SERVICE_CODES, CLIMAX_CODES, CRANE, CARGO, cargoAt, boomSegment, hookRing, forkliftAt, stackerAt, STACKER, SPOTS, CAM_CUTS, sunDirAt } from '../hf/assets/world/director.js';
import { DURATION, SERVICES, beat, rel } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };

// todos os escalares 0..1 do estado, com nome (para a continuidade e o intervalo)
function scalars(s) {
  const out = { under: s.under, xray: s.xray, neon: s.neon, dusk: s.dusk, dawn: s.dawn, climax: s.climax, seals: s.seals, sign: s.sign,
    thrusters: s.thrusters, moored: s.ship.moored, 'thrust.bow': s.ship.thrust.bow, 'thrust.stern': s.ship.thrust.stern, fenders: s.fenders.compress };
  for (const l of s.lines) { out['line.' + l.id] = l.tension; out['out.' + l.id] = l.out; }
  for (const [k, v] of Object.entries(s.flows)) out['flow.' + k] = v;
  for (const [k, v] of Object.entries(s.svc)) out['svc.' + k] = v;
  for (const [k, v] of Object.entries(s.safety)) out['safety.' + k] = v;
  return out;
}
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const dir = (c) => { const d = c.target.map((v, i) => v - c.pos[i]), l = Math.hypot(...d); return d.map(v => v / l); };
const nearCut = (t) => CAM_CUTS.some(c => Math.abs(t - c) <= 1 / 60 + 1e-9);

// continuidade a 60 fps
let worstCam = 0, atCam = 0, worstLook = 0, atLook = 0, worstFov = 0, worstS = 0, atS = 0, nameS = '', outOfRange = '';
let prev = stateAt(0);
for (let i = 1; i <= DURATION * 60; i++) {
  const t = i / 60, s = stateAt(t);
  if (!nearCut(t - 1 / 120)) {
    const dc = dist(prev.cam.pos, s.cam.pos); if (dc > worstCam) { worstCam = dc; atCam = t; }
    const a = dir(prev.cam), b = dir(s.cam), ang = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI;
    if (ang > worstLook) { worstLook = ang; atLook = t; }
    worstFov = Math.max(worstFov, Math.abs(prev.cam.fov - s.cam.fov));
  }
  const pa = scalars(prev), pb = scalars(s);
  for (const k of Object.keys(pb)) {
    const d = Math.abs(pb[k] - pa[k]); if (d > worstS) { worstS = d; atS = t; nameS = k; }
    if (!(pb[k] >= 0 && pb[k] <= 1) && !outOfRange) outOfRange = `${k}=${pb[k]} em ${t.toFixed(3)} s`;
  }
  prev = s;
}
ok(worstCam < 6, `câmera contínua: maior passo ${worstCam.toFixed(2)} m em ${atCam.toFixed(2)} s (fora dos cortes ${CAM_CUTS.join(', ')})`);
ok(worstLook < 3, `olhar contínuo: maior giro ${worstLook.toFixed(2)}° por quadro em ${atLook.toFixed(2)} s`);
ok(worstFov < 0.5, `fov contínuo (maior passo ${worstFov.toFixed(3)}°)`);
ok(worstS < 0.08, `escalares contínuos: maior passo ${worstS.toFixed(3)} (${nameS} em ${atS.toFixed(2)} s)`);
ok(!outOfRange, `escalares dentro de 0..1 ${outOfRange}`);

// determinismo
ok([0, 13.37, 47.5, 99.99, 134.9].every(t => JSON.stringify(stateAt(t)) === JSON.stringify(stateAt(t))), 'determinístico');
ok(Object.keys(stateAt(50).svc).length === 24 && SERVICE_CODES.length === 24, 'svc tem os 24 códigos');

// roteiro
let moored = true; for (let t = beat('s3.1').t0; t <= beat('s5.4').t1; t += 0.05) moored = moored && stateAt(t).ship.moored === 1;
ok(moored, 'navio atracado (moored = 1) do 3.1 ao fim do 5.4');
const s20 = stateAt(rel('boom', 0.5));
ok(Math.abs(s20.ship.x - 12) < 0.05 && Math.abs(s20.ship.z) < 0.05, `atracado no berço no início da barreira (boom + 0,5 s) (${s20.ship.x.toFixed(2)}, ${s20.ship.z.toFixed(2)})`);
const sEnd = stateAt(DURATION);
ok(sEnd.ship.x > 30 && sEnd.ship.moored === 0, 'no fim o navio já deixou o cais');
ok(stateAt(rel('sign', 1.76)).dusk > 0.8, 'entardecer na cartela');
// luz por ato (Task 4): amanhecer no Ato 1, dia nos Atos 2 a 5, hora dourada no clímax, entardecer da Prova em diante
const L = (t) => stateAt(t).light;
let sum1 = true; for (let t = 0; t <= DURATION; t += 0.25) { const l = L(t); sum1 = sum1 && l && Math.abs(l.dawn + l.day + l.golden + l.dusk - 1) < 1e-9 && ['dawn', 'day', 'golden', 'dusk'].every(k => l[k] >= 0); }
ok(sum1, 'light = { dawn, day, golden, dusk }, pesos ≥ 0 somando 1 em todo o filme');
ok(L(rel('under-open', 2)).dawn > 0.9 && L(rel('surface', 1)).dawn > 0.8, 'amanhecer no Ato 1 (abertura e travessia)');
ok([['dock', 4], ['s3.3', 1], ['s1.2', 1], ['s6.4', 1], ['s2.2', 1], ['s4.1', 1]].every(([id, dt]) => L(rel(id, dt)).day > 0.9), 'dia dos Atos 2 a 5 (chegada, cais, por dentro, casco) e no começo da simultaneidade');
ok(L(rel('climax', 3)).golden > 0.9, 'hora dourada no clímax');
ok(['s5.3', 's5.4', 'dossier', 'undock', 'sign'].every(id => L(rel(id, 1)).dusk > 0.9), 'entardecer da Prova em diante');
ok(stateAt(rel('climax', 3)).dawn === L(rel('climax', 3)).dawn && stateAt(rel('s5.3')).dusk === L(rel('s5.3')).dusk, 'dawn e dusk do estado = pesos da luz');
const sun = (t) => sunDirAt(stateAt(t));
ok(sun(rel('s1.2', 1))[1] > sun(rel('climax', 3))[1] && sun(rel('climax', 3))[1] > sun(rel('sign'))[1] && sun(rel('under-open'))[1] < sun(rel('s1.2', 1))[1], 'sol alto de dia, baixo na hora dourada e mais baixo no entardecer');
let foc = true; for (let t = 0.1; t < DURATION; t += 0.5) { const c = stateAt(t).cam; foc = foc && c.focus > 0 && Math.abs(c.focus - Math.hypot(...c.target.map((v, i) => v - c.pos[i]))) < 1e-6; }
ok(foc, 'cam.focus = distância da câmera ao alvo (foco do desfoque de profundidade)');
ok(stateAt(rel('under-open', 3.5)).under === 1 && stateAt(rel('s2.2', 1.67)).under === 1, 'debaixo d’água na abertura e na inspeção subaquática');
ok(stateAt(rel('s3.4', 3)).under === 0 && stateAt(rel('dossier', 0.7)).under === 0, 'acima d’água no cais e no dossiê');
ok(stateAt(rel('s6.1', 0.75)).xray > 0.99 && stateAt(rel('s3.4', 3)).xray === 0 && stateAt(rel('s2.4', 1)).xray === 0, 'raio-X só no ato Por dentro');
ok(SERVICES.every(b => stateAt((b.t0 + b.t1) / 2).svc[b.code] > 0.9), 'cada serviço ativo no meio do seu beat');
// fora do seu beat (e do clímax, para quem está nele) o serviço fica em 0
const mids = SERVICES.map(b => (b.t0 + b.t1) / 2);
const leaks = SERVICES.filter(b => mids.some(m => (m < b.t0 - 0.5 || m > b.t1 + 0.5) && stateAt(m).svc[b.code] > 0));
ok(leaks.length === 0, `serviços em 0 fora do seu beat (${leaks.map(b => b.code).join(', ') || 'ok'})`);
const sc = stateAt(rel('climax', 4.75));
ok(CLIMAX_CODES.length >= 8 && CLIMAX_CODES.every(c => sc.svc[c] > 0.5), `clímax: ${CLIMAX_CODES.length} serviços ao mesmo tempo`);
ok(sc.flows.water > 0.5 && sc.flows.power > 0.5 && sc.flows.waste > 0.5 && sc.flows.diesel === 0, 'clímax: fluxos de água, energia e resíduos pulsando; diesel parado');
ok([rel('s3.1', 2.25), rel('s3.2', 1.75), rel('s3.4', 2), rel('s3.3', 3.6)].every((t, i) => stateAt(t).flows[['diesel', 'water', 'power', 'waste'][i]] > 0.9), 'cada fluxo do cais acende no seu beat');
const s34 = stateAt(rel('s3.3', 3.6)).flows; ok(Object.values(s34).every(v => v > 0.9), 'os quatro fluxos juntos no 3.3');
ok(stateAt(rel('s1.3', 2)).thrusters === 0 && stateAt(rel('dock', 3.56)).thrusters > 0.9 && stateAt(rel('depart', 2.73)).thrusters > 0.9, 'propulsores só na atracação e na saída');

// 4.1–4.4 movimentação: guindaste de esteiras com o guincho (s.load), reach stacker com o módulo e empilhadeira
const holders = new Set(); for (let t = rel('s2.2', 3.89); t <= rel('s4.3'); t += 0.05) holders.add(stateAt(t).load?.holder);
ok(['quay', 'hook', 'deck'].every(h => holders.has(h)), `s.load.holder do fim do 2.2 ao 4.3 passa por cais, gancho e convés (${[...holders].join(', ')})`);
const parkedAt = [0, rel('s3.3', 0.5), rel('s6.2', 1.5), rel('s2.2'), rel('climax', 7.6), rel('dossier'), rel('undock', 2.87), rel('sign', 3.52)].filter(t => { const c = stateAt(t).crane; return Math.abs(c.slew - CRANE.parked.slew) > 1e-9 || Math.abs(c.luff - CRANE.parked.luff) > 1e-9; });
ok(parkedAt.length === 0, `guindaste estacionado fora da movimentação (antes do 2.2 e depois do clímax) (${parkedAt.join(', ') || 'ok'})`);
let tipGap = 0, tipAt = 0;
for (let t = rel('s2.2'); t <= rel('dossier'); t += 0.05) {
  const s = stateAt(t), L = cargoAt(t).equip; if (L.holder !== 'hook') continue;
  const tip = boomSegment(s.crane)[1], ring = [L.x, L.y + CARGO.equip.ringH, L.z];
  const g = Math.max(Math.hypot(ring[0] - tip[0], ring[2] - tip[2]) - Math.abs(s.crane.sway) * 1.2, Math.abs(tip[1] - s.crane.drop - 1.5 - ring[1]));
  if (g > tipGap) { tipGap = g; tipAt = t; }
}
ok(tipGap < 0.05, `carga no gancho pendurada sob a ponta da lança, na altura do moitão (maior desvio ${tipGap.toFixed(3)} m em ${tipAt.toFixed(2)} s)`);
const c84 = cargoAt(rel('s2.2', 4.17)).equip, c93 = cargoAt(rel('s4.3')).equip, c88 = cargoAt(rel('s4.1', 0.75)).equip;
ok(c84.holder === 'quay' && c88.holder === 'hook' && c93.holder === 'deck', `guincho do cais (fim do 2.2) ao convés (4.3) (${c84.holder} → ${c88.holder} → ${c93.holder})`);
ok(Math.hypot(c93.x - CARGO.equip.land[0], c93.y - CARGO.equip.land[1], c93.z - CARGO.equip.land[2]) < 1e-6 && Math.abs(c93.ry - Math.PI / 2) < 1e-6,
  `o guincho assenta na fundação reformada no 2.4, alinhado ao navio (${[c93.x, c93.y, c93.z].map(v => v.toFixed(2))})`);
// velocidades críveis: carga pendurada até 6 m/s; gancho até 7 m/s e ponta da lança até 9 m/s sempre que aparecem no quadro
const sub3 = (p, q) => p.map((v, i) => v - q[i]), dot3 = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], nrm3 = (p) => { const l = Math.hypot(...p); return p.map(v => v / l); };
const cross3 = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const inFrame = (cam, p) => { const f = nrm3(sub3(cam.target, cam.pos)), r = nrm3(cross3(f, [0, 1, 0])), u = cross3(r, f), d = sub3(p, cam.pos), z = dot3(d, f); if (z <= 0) return false; const th = Math.tan(cam.fov * Math.PI / 360); return Math.abs(dot3(d, r) / z) <= th * 16 / 9 && Math.abs(dot3(d, u) / z) <= th; };
let loadV = 0, loadVAt = 0, hookV = 0, hookVAt = 0, tipV = 0, tipVAt = 0;
for (let t = rel('s2.2'); t < rel('dossier'); t += 1 / 60) {
  const a = stateAt(t), b = stateAt(t + 1 / 60), ca = cargoAt(t).equip, cb = cargoAt(t + 1 / 60).equip;
  if (ca.holder === 'hook' && cb.holder === 'hook') { const v = Math.hypot(cb.x - ca.x, cb.y - ca.y, cb.z - ca.z) * 60; if (v > loadV) { loadV = v; loadVAt = t; } }
  const ha = hookRing(a.crane), hb = hookRing(b.crane), [fa, ta] = boomSegment(a.crane), [, tb] = boomSegment(b.crane);
  if (inFrame(a.cam, ha)) { const v = Math.hypot(...sub3(hb, ha)) * 60; if (v > hookV) { hookV = v; hookVAt = t; } }
  if ([0.5, 0.75, 1].some(k => inFrame(a.cam, fa.map((v, i) => v + (ta[i] - v) * k)))) { const v = Math.hypot(...sub3(tb, ta)) * 60; if (v > tipV) { tipV = v; tipVAt = t; } }
}
ok(loadV < 6, `carga pendurada a no máximo 6 m/s (${loadV.toFixed(2)} m/s em ${loadVAt.toFixed(2)} s)`);
ok(hookV < 7, `gancho em quadro a no máximo 7 m/s (${hookV.toFixed(2)} m/s em ${hookVAt.toFixed(2)} s)`);
ok(tipV < 9, `ponta da lança a no máximo 9 m/s quando a metade de cima da lança está no quadro (${tipV.toFixed(2)} m/s em ${tipVAt.toFixed(2)} s)`);
// folga sobre o convés: guincho e módulo passam ao menos 0,25 m acima da borda falsa, dos contêineres, da cesta, do guindaste de bordo e da fundação
const OBST = [   // [lx0, lx1, lz0, lz1, topo] no referencial do navio (vessels.js, people.js)
  ['borda falsa BB', -49.4, -12, -8.6, -7.8, 4.98], ['borda falsa BE', -49.4, -12, 7.8, 8.6, 4.98],
  ['contêiner 1', -44.03, -37.97, -6.62, -4.18, 5.99], ['contêiner 2', -44.03, -37.97, -3.97, -1.53, 5.99], ['contêiner 3', -36.53, -30.47, -6.62, -4.18, 5.99],
  ['cesta', -29.3, -26.3, -6.2, -4.2, 4.65], ['guindaste de bordo', -23, -18, 3.4, 7, 9.9], ['fundação', -32.8, -31.2, 1.4, 2.6, 3.85],
];
const footprint = (x, z, ry, sx, sz) => { const c = Math.cos(ry), s = Math.sin(ry); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + c * a * sx / 2 + s * b * sz / 2, z - s * a * sx / 2 + c * b * sz / 2]); };
const overlaps = (pts, [x0, x1, z0, z1]) => { const lx = pts.map(p => -p[1]), lz = pts.map(p => p[0] - 12); return Math.max(...lx) > x0 && Math.min(...lx) < x1 && Math.max(...lz) > z0 && Math.min(...lz) < z1; };
let clash = '';
for (let t = rel('s2.2', 3.89); t < rel('climax', 6) && !clash; t += 1 / 30) {
  const L = cargoAt(t).equip, st = stackerAt(t);
  const items = [];
  if (L.holder === 'hook') items.push(['guincho', footprint(L.x, L.z, L.ry, CARGO.equip.size[0], CARGO.equip.size[2]), L.y, ['fundação']]);
  if (st.box.holder === 'stacker') items.push(['módulo', footprint(st.box.x, st.box.z, st.box.ry, ...STACKER.box.size.filter((_, i) => i !== 1)), st.box.y, []]);
  for (const [nm, pts, y, skip] of items) for (const [on, x0, x1, z0, z1, top] of OBST) {
    if (skip.includes(on)) continue;
    if (overlaps(pts, [x0, x1, z0, z1]) && y < top + 0.25) { clash = `${nm} sobre ${on} em ${t.toFixed(2)} s (base ${y.toFixed(2)} m, topo ${top} m)`; break; }
  }
}
ok(!clash, `cargas livres dos obstáculos do convés (${clash || 'ok'})`);
// lingada: o anel mestre fica no gancho enquanto engatado e repousa sobre a carga antes do engate e depois da soltura
let ringOff = 0, ringOffAt = '', ringLow = 0, ringJump = 0, prevRing = null;
for (let t = rel('s2.2'); t <= rel('climax', 1.33); t += 1 / 60) {
  const s = stateAt(t), L = cargoAt(t).equip, hr = hookRing(s.crane), r = L.ring, rest = L.y + CARGO.equip.size[1] + 0.06;
  if (L.engaged) { const g = Math.hypot(r[0] - hr[0], r[1] - hr[1], r[2] - hr[2]); if (g > ringOff) { ringOff = g; ringOffAt = t.toFixed(2); } }
  else ringLow = Math.max(ringLow, Math.abs(r[1] - rest));
  if (r[1] < rest - 1e-6) ringLow = Math.max(ringLow, rest - r[1]);
  if (prevRing) ringJump = Math.max(ringJump, Math.hypot(...r.map((v, i) => v - prevRing[i])) * 60);
  prevRing = r;
}
ok(ringOff < 0.05, `anel mestre no gancho enquanto engatado (maior desvio ${ringOff.toFixed(3)} m, ${ringOffAt || '-'})`);
ok(ringLow < 0.01, `anel mestre repousa sobre a carga quando solto e nunca a atravessa (${ringLow.toFixed(3)} m)`);
ok(ringJump < 8, `anel mestre sem saltos (máx. ${ringJump.toFixed(2)} m/s)`);
ok(!cargoAt(rel('s2.2', 1.67)).equip.engaged && cargoAt(rel('s4.1')).equip.engaged && !cargoAt(rel('s4.2', 2.5)).equip.engaged, 'engate do guincho do fim do 2.2 ao 4.2');
// 4.3 reach stacker: do pátio à beira do cais, pousa o módulo no convés; pneus longe da beira; lança dentro do curso
const st93 = stackerAt(rel('s4.2', 1)), st97 = stackerAt(rel('s4.4', 1)), B = STACKER.box;
ok(st93.box.holder === 'stacker' && st97.box.holder === 'deck' && Math.hypot(st97.box.x - B.land[0], st97.box.y - B.land[1], st97.box.z - B.land[2]) < 1e-6 && Math.abs(st97.box.ry - Math.PI / 2) < 1e-6,
  `módulo da reach stacker ao convés (4.2: ${st93.box.holder}; 4.4: ${st97.box.holder} em ${[st97.box.x, st97.box.y, st97.box.z].map(v => v.toFixed(2))})`);
let stV = 0, boxV = 0, edge = -99, boomBad = '', prevSt = stackerAt(rel('s2.2'));
for (let t = rel('s2.2') + 1 / 60; t < rel('climax', 6); t += 1 / 60) {
  const q = stackerAt(t);
  stV = Math.max(stV, Math.abs(q.x - prevSt.x) * 60); boxV = Math.max(boxV, Math.hypot(q.box.x - prevSt.box.x, q.box.y - prevSt.box.y) * 60);
  edge = Math.max(edge, q.x + STACKER.wheelR);
  if (q.boom.len < STACKER.boom[0] - 1e-6 || q.boom.len > STACKER.boom[1] + 1e-6 || q.boom.angle < -0.05 || q.boom.angle > 0.95) boomBad = `${t.toFixed(2)} s: ${q.boom.len.toFixed(2)} m, ${q.boom.angle.toFixed(2)} rad`;
  prevSt = q;
}
ok(stV < 5 && boxV < 5, `reach stacker a no máximo 5 m/s e módulo a no máximo 5 m/s (${stV.toFixed(2)}; ${boxV.toFixed(2)})`);
ok(edge < -1.0, `pneus dianteiros a mais de 1 m da beira do cais (frente em x = ${edge.toFixed(2)})`);
ok(!boomBad, `lança da reach stacker dentro do curso (${STACKER.boom.join('–')} m; 0–0,95 rad) (${boomBad || 'ok'})`);
// cilindros de elevação (chassi → travessa sob a lança): o curso pedido cabe no cilindro (camisa + haste sobrepostas)
{
  const C = STACKER.cyl; let lo = 99, hi = -99, cabHit = '';
  for (let t = rel('s2.2'); t <= rel('climax', 1.5); t += 0.02) {
    const { angle } = stackerAt(t).boom, c = Math.cos(angle), s = Math.sin(angle);
    const bx = STACKER.pivot[0] + C.at[0] * c - C.at[1] * s, by = STACKER.pivot[1] + C.at[0] * s + C.at[1] * c;
    const L = Math.hypot(bx - C.mount[0], by - C.mount[1]); lo = Math.min(lo, L); hi = Math.max(hi, L);
    const xRoof = C.mount[0] + (bx - C.mount[0]) * (STACKER.cab.roof - C.mount[1]) / (by - C.mount[1]);
    if (xRoof - C.r < STACKER.cab.x[1] + 0.05) cabHit = `${t.toFixed(2)} s: x = ${xRoof.toFixed(2)} no teto`;
  }
  ok(lo >= C.body + 0.1 && hi <= C.body + C.rod - 0.3, `curso dos cilindros de elevação cabe na camisa + haste (${lo.toFixed(2)}–${hi.toFixed(2)} m; ${C.body} + ${C.rod})`);
  ok(!cabHit, `cilindros de elevação passam à frente da cabine (${cabHit || 'ok'})`);
}
const fk = [rel('s2.2', 4.33), rel('s4.2', 2), rel('s4.4', 2.9)].map(forkliftAt), drop = SPOTS.forkliftDrop;
ok(fk[0].x < -50 && fk[1].x > fk[0].x && Math.hypot(fk[2].forks[0] - drop[0], fk[2].forks[2] - drop[2]) < 0.8 && fk[2].lift < 0.2,
  `empilhadeira sai do galpão e deixa o palete no costado (${fk.map(f => f.x.toFixed(1)).join(' → ')}; garfos em ${fk[2].forks.map(v => v.toFixed(1))})`);
let fkJump = 0; for (let t = rel('s2.2'); t < rel('climax', 6); t += 1 / 60) { const a = forkliftAt(t), b = forkliftAt(t + 1 / 60); fkJump = Math.max(fkJump, Math.hypot(b.x - a.x, b.z - a.z) * 60); }
ok(fkJump < 6, `empilhadeira a no máximo 6 m/s (${fkJump.toFixed(2)} m/s)`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
