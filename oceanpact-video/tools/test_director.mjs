// node tools/test_director.mjs — o diretor (stateAt) é contínuo, determinístico e segue o roteiro
import { stateAt, SERVICE_CODES, CLIMAX_CODES } from '../hf/assets/world/director.js';
import { DURATION, SERVICES, CUTS, beat } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };

// todos os escalares 0..1 do estado, com nome (para a continuidade e o intervalo)
function scalars(s) {
  const out = { under: s.under, xray: s.xray, neon: s.neon, dusk: s.dusk, dawn: s.dawn, climax: s.climax, seals: s.seals, sign: s.sign,
    thrusters: s.thrusters, moored: s.ship.moored, tug: s.tug.active };
  for (const [k, v] of Object.entries(s.flows)) out['flow.' + k] = v;
  for (const [k, v] of Object.entries(s.svc)) out['svc.' + k] = v;
  for (const [k, v] of Object.entries(s.safety)) out['safety.' + k] = v;
  return out;
}
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const dir = (c) => { const d = c.target.map((v, i) => v - c.pos[i]), l = Math.hypot(...d); return d.map(v => v / l); };
const nearCut = (t) => CUTS.some(c => Math.abs(t - c) <= 1 / 60 + 1e-9);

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
ok(worstCam < 6, `câmera contínua: maior passo ${worstCam.toFixed(2)} m em ${atCam.toFixed(2)} s (fora dos cortes ${CUTS.join(', ')})`);
ok(worstLook < 3, `olhar contínuo: maior giro ${worstLook.toFixed(2)}° por quadro em ${atLook.toFixed(2)} s`);
ok(worstFov < 0.5, `fov contínuo (maior passo ${worstFov.toFixed(3)}°)`);
ok(worstS < 0.08, `escalares contínuos: maior passo ${worstS.toFixed(3)} (${nameS} em ${atS.toFixed(2)} s)`);
ok(!outOfRange, `escalares dentro de 0..1 ${outOfRange}`);

// determinismo
ok([0, 13.37, 47.5, 99.99, 134.9].every(t => JSON.stringify(stateAt(t)) === JSON.stringify(stateAt(t))), 'determinístico');
ok(Object.keys(stateAt(50).svc).length === 24 && SERVICE_CODES.length === 24, 'svc tem os 24 códigos');

// roteiro
let moored = true; for (let t = beat('s3.1').t0; t <= beat('s5.4').t1; t += 0.05) moored = moored && stateAt(t).ship.moored === 1;
ok(moored, 'navio atracado (moored = 1) de 0:20 a 1:59');
const s20 = stateAt(20);
ok(Math.abs(s20.ship.x - 12) < 0.05 && Math.abs(s20.ship.z) < 0.05, `atracado no berço em 0:20 (${s20.ship.x.toFixed(2)}, ${s20.ship.z.toFixed(2)})`);
const sEnd = stateAt(DURATION);
ok(sEnd.ship.x > 30 && sEnd.ship.moored === 0, 'no fim o navio já deixou o cais');
ok(stateAt(132).dusk > 0.8, 'entardecer em 2:12');
ok(stateAt(16).dawn > 0.8 && stateAt(60).dawn < 0.2, 'amanhecer no cais, dia no raio-X');
ok(stateAt(11).under === 1 && stateAt(80).under === 1, 'debaixo d’água em 0:11 e 1:20');
ok(stateAt(30).under === 0 && stateAt(120).under === 0, 'acima d’água em 0:30 e 2:00');
ok(stateAt(55).xray > 0.99 && stateAt(30).xray === 0 && stateAt(75).xray === 0, 'raio-X só no ato 3, de 0:40 a 1:08');
ok(SERVICES.every(b => stateAt((b.t0 + b.t1) / 2).svc[b.code] > 0.9), 'cada serviço ativo no meio do seu beat');
// fora do seu beat (e do clímax, para quem está nele) o serviço fica em 0
const mids = SERVICES.map(b => (b.t0 + b.t1) / 2);
const leaks = SERVICES.filter(b => mids.some(m => (m < b.t0 - 0.5 || m > b.t1 + 0.5) && stateAt(m).svc[b.code] > 0));
ok(leaks.length === 0, `serviços em 0 fora do seu beat (${leaks.map(b => b.code).join(', ') || 'ok'})`);
const sc = stateAt(104);
ok(CLIMAX_CODES.length >= 8 && CLIMAX_CODES.every(c => sc.svc[c] > 0.5), `clímax: ${CLIMAX_CODES.length} serviços ao mesmo tempo`);
ok(sc.flows.water > 0.5 && sc.flows.power > 0.5 && sc.flows.waste > 0.5 && sc.flows.diesel === 0, 'clímax: fluxos de água, energia e resíduos pulsando; diesel parado');
ok([22, 25.5, 29, 34].every((t, i) => stateAt(t).flows[['diesel', 'water', 'power', 'waste'][i]] > 0.9), 'cada fluxo do cais acende no seu beat');
const s34 = stateAt(34).flows; ok(Object.values(s34).every(v => v > 0.9), 'os quatro fluxos juntos em 0:34');
ok(stateAt(50).thrusters === 0 && stateAt(18).thrusters > 0.9 && stateAt(128).thrusters > 0.9, 'propulsores só na atracação e na saída');

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
