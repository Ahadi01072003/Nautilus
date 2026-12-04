// node tools/test_crew.mjs — coreografia das pessoas da atracação, do cerco e do Ato 3 (spec §9.6, Task 9b), sem navegador.
// choreo.js é puro: diz onde cada pessoa está (no cais, no navio ou na cabine do caminhão), em que pose e com que alvo das
// mãos, e quando cada etapa acontece. Aqui se prova a ordem dos cinco tempos (chegada → preparação → execução → resultado →
// saída) e a física simples: ninguém anda mais rápido que uma pessoa, ninguém atravessa o caminhão ou os equipamentos do cais.
import * as CH from '../hf/assets/world/choreo.js';
import * as D from '../hf/assets/world/director.js';
import { rel, DURATION } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const r2 = (v) => Math.round(v * 100) / 100;
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const { crewAt = () => ({}), truckAt = () => ({}), MOOR_T = [], ACT3 = {}, CREW_IDS = [], MOORING = [], BOLLARD = {}, toQuay } = CH;

// 1) elenco
const NEED = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'proa-1', 'meio-1', 'popa-1', 'popa-2', 'coleta', 'motorista', 'marinheiro-resposta'];
ok(NEED.every(id => CREW_IDS.includes(id)), `elenco: ${NEED.filter(id => !CREW_IDS.includes(id)).join(', ') || 'todos'} `);
const s0 = crewAt(0);
ok(CREW_IDS.length && CREW_IDS.every(id => s0[id] && ['quay', 'ship', 'truck', 'boat'].includes(s0[id].frame) && s0[id].pos?.length === 3 && Number.isFinite(s0[id].ry) && s0[id].pose?.name),
  'crewAt(t)[id] = { frame: quay|ship|truck|boat, pos, ry, pose: { name, u } }');

// 2) velocidade de gente: ≤ 2,2 m/s no referencial de cada um, o filme inteiro a 30 quadros por segundo (troca de referencial
//    só com o navio parado no berço, comparada no cais)
const FPS = 30;
let fast = null, prev = crewAt(0);
for (let i = 1; i <= DURATION * FPS; i++) {
  const t = i / FPS, cur = crewAt(t);
  for (const id of CREW_IDS) {
    const a = prev[id], b = cur[id]; if (!a || !b) continue;
    const pa = a.frame === b.frame ? a.pos : toQuay(a), pb = a.frame === b.frame ? b.pos : toQuay(b);
    const v = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]) * FPS;
    if (v > 2.2 && (!fast || v > fast.v)) fast = { id, t: r2(t), v: r2(v), f: `${a.frame}→${b.frame}` };
  }
  prev = cur;
}
ok(!fast, `ninguém anda mais que 2,2 m/s${fast ? ` (${fast.id} ${fast.v} m/s em ${fast.t} s, ${fast.f})` : ''}`);

// 3) atracação: cada amarrador está no seu posto antes de pegar a pinha, a alça chega ao cabeço pela mão dele e só então tensiona
ok(MOOR_T.length === 6 && MOOR_T.every((m, i) => m.line === D.LINE_IDS[i]), `MOOR_T: seis cabos na ordem de LINE_IDS`);
MOOR_T.forEach((m, i) => {
  const zb = MOORING[i][1], st = crewAt(m.catch - 0.4)[m.catcher], seat = crewAt((m.seat[0] + m.seat[1]) / 2)[m.catcher];
  const L = (t) => D.stateAt(t).lines[i];
  ok(m.throw < m.catch && m.catch < m.haul[0] && m.haul[1] <= m.seat[0] && m.seat[1] <= m.t0 && st?.frame === 'quay' && Math.abs(st.pos[2] - zb) < 1.2 && st.pos[0] < -0.8,
    `${m.line}: ${m.by} lança em ${r2(m.throw)}, ${m.catcher} já no posto (z ${st ? r2(st.pos[2]) : '—'} ↔ cabeço ${zb}) e pega em ${r2(m.catch)}`);
  ok(seat && dist2(seat.pos, [BOLLARD.x, 0, zb]) < 1.3 && L(m.haul[0] - 0.05).out < 0.02 && L(m.seat[0]).out < 0.9 && L(m.seat[1]).out > 0.999 && L(m.seat[1]).tension === 0 && L(m.t0 + 1.05).tension > 0.99,
    `${m.line}: alça sai de bordo puxada (out ${r2(L(m.haul[0] - 0.05).out)} → ${r2(L(m.seat[0]).out)}), ${m.catcher} a assenta no cabeço (out ${r2(L(m.seat[1]).out)}) e só então o guincho tensiona`);
});

// 4) caminhão-tanque: chega de ré e para antes de a porta abrir; o motorista sai da cabine pela porta aberta
const TT = CH.TRUCK_T || {};
let moving = null;
for (let t = 0; t <= DURATION; t += 1 / FPS) { const k = truckAt(t); if (k.door > 0.001 && Math.abs(k.v) > 1e-6 && moving === null) moving = r2(t); }
ok(truckAt(0).z > D.SPOTS.truck[2] + 15 && Math.abs(truckAt(TT.drive?.[1] ?? 0).z - D.SPOTS.truck[2]) < 1e-6 && truckAt(TT.drive?.[1] ?? 0).v === 0 && moving === null,
  `caminhão chega de ré e para no posto (z ${r2(truckAt(0).z)} → ${r2(truckAt(TT.drive?.[1] ?? 0).z)}); porta só abre parado${moving !== null ? ` (aberta andando em ${moving} s)` : ''}`);
const drv = (t) => crewAt(t).motorista;
ok(drv(1)?.frame === 'truck' && drv((TT.door?.[1] ?? 0) + 2)?.frame === 'quay' && TT.down?.[0] >= TT.door?.[0] + 0.2, `motorista sentado na cabine enquanto o caminhão anda e desce depois que a porta abre`);

// 5) Ato 3: engate antes da válvula, válvula antes do fluxo; plugues antes dos checks; o saco desce o portaló e volta a bordo
const A = ACT3, F = (t) => D.stateAt(t).flows;
const zeroUntil = (k, t1) => { for (let t = rel('s3.1', -4); t < t1 - 1e-6; t += 1 / FPS) if (F(t)[k] > 0) return r2(t); return null; };
ok(A.diesel && A.diesel.connect[1] <= A.diesel.drag[0] && A.diesel.drag[1] <= A.diesel.hand[0] && A.diesel.hand[1] <= A.diesel.couple[0] && A.diesel.couple[1] <= A.diesel.valve[0] && zeroUntil('diesel', A.diesel.valve[1]) === null && F(A.diesel.valve[1] + 1.3).diesel > 0.99,
  `3.1: conecta no caminhão → arrasta → entrega → engata (${A.diesel?.couple}) → válvula (${A.diesel?.valve}) → linha âmbar`);
ok(A.water && A.water.drag[1] <= A.water.lift[0] && A.water.lift[1] <= A.water.couple[0] && A.water.couple[1] <= A.water.valve[0] && zeroUntil('water', A.water.valve[1]) === null && F(A.water.valve[1] + 1.3).water > 0.99,
  `3.2: mangote arrastado → erguido → engate apertado (${A.water?.couple}) → válvula (${A.water?.valve}) → água`);
ok(A.power && A.power.lower[1] <= A.power.pick[0] && A.power.pick[1] <= A.power.drag[0] && A.power.drag[1] <= A.power.plug[0] && A.power.plug[1] < rel('s3.4', 0.35) && zeroUntil('power', A.power.plug[1]) === null,
  `3.4: cabos baixados → puxados → plugados (${A.power?.plug}) antes do 1º check (${r2(rel('s3.4', 0.35))})`);
const W = A.waste || {}, col = (t) => crewAt(t).coleta;
const dep = col(rel('s3.3', 1.4)), stance = W.stance || [0, 0, 0];
ok(col(W.down?.[0] - 0.01)?.frame === 'ship' && col(W.down?.[1] + 0.5)?.frame === 'quay' && dep?.frame === 'quay' && dist2(dep.pos, stance) < 0.08 && col(W.aboard + 0.5)?.frame === 'ship',
  `3.3: coleta desce o portaló (${W.down}), chega à lixeira em 3.3+1,4 (${dep ? dep.pos.map(r2) : '—'} ↔ ${stance.map(r2)}) e volta a bordo (${W.aboard})`);
ok(typeof CH.bagAt === 'function' && CH.bagAt(W.bag?.[0] - 0.1)?.frame === 'ship' && CH.bagAt(rel('s3.3', 3))?.frame === 'bin', 'saco: no convés antes de ser pego, dentro da lixeira depois do depósito');

// cerco: a1 chega ao cunho de proa e amarra a ponta da barreira logo no começo do lançamento, antes do time-lapse (§9.6)
const TIE = CH.BOOM_TIE || [], a1t = TIE.length ? crewAt(TIE[0] + 0.05).a1 : null;
ok(TIE.length === 2 && TIE[0] <= rel('boom', 1.3) && TIE[1] <= D.BOOM_T.fast[0] - 0.5 && a1t?.pose.name === 'crouch' && dist2(a1t.pos, [-1.2, 0, -60]) < 0.4,
  `cerco: a1 amarra a ponta da barreira no cunho de proa em ${TIE.map(r2)} (time-lapse em ${r2(D.BOOM_T.fast[0])}; a1 ${a1t ? `${a1t.pose.name} em ${a1t.pos.map(r2)}` : '—'})`);

// 6) ninguém dentro do caminhão nem dos equipamentos do cais; folga de 2 m da empilhadeira e da reach stacker
const inBox = (p, [[x0, , z0], [x1, , z1]], m = 0.25) => p[0] > x0 - m && p[0] < x1 + m && p[2] > z0 - m && p[2] < z1 + m;
let hit = null;
for (let t = 0; t <= DURATION && !hit; t += 0.25) {
  const C = crewAt(t), tk = truckAt(t), fk = D.forkliftAt(t), sk = D.stackerAt(t);
  const truckBox = [[D.SPOTS.truck[0] - D.TRUCK.halfW, 0, tk.z + D.TRUCK.len[0]], [D.SPOTS.truck[0] + D.TRUCK.halfW, 0, tk.z + D.TRUCK.len[1]]];
  for (const id of CREW_IDS) {
    const c = C[id]; if (c.frame !== 'quay') continue;
    // a caixa da estação de coleta (teste de câmera) inclui a faixa de acesso à frente das lixeiras: para gente vale do rosto das lixeiras para trás
    const gear = D.QUAY_GEAR.filter(g => g.id !== 'caminhao').map(g => [g.id, g.id === 'cacambas' ? [[D.SPOTS.skips[0] - 0.35, 0, g.box[0][2]], g.box[1]] : g.box]);
    const boxes = [['caminhao', truckBox], ...gear];
    // caixas dos equipamentos giram: os cantos ficam vazios, vale o ponto dos pés (o caminhão tem folga de 0,25 m)
    const b = boxes.find(([id, bx]) => inBox(c.pos, bx, id === 'caminhao' ? 0.25 : 0)); if (b) { hit = `${id} dentro de ${b[0]} em ${r2(t)} s`; break; }
    if (Math.hypot(c.pos[0] - fk.x, c.pos[2] - fk.z) < 2.6) { hit = `${id} a ${r2(Math.hypot(c.pos[0] - fk.x, c.pos[2] - fk.z))} m da empilhadeira em ${r2(t)} s`; break; }
    if (Math.abs(c.pos[2] - sk.z) < 2.2 && c.pos[0] > sk.x - 4 && c.pos[0] < sk.x + 6) { hit = `${id} na reach stacker em ${r2(t)} s`; break; }
    if (c.pos[0] > -0.35) { hit = `${id} na borda do cais (x ${r2(c.pos[0])}) em ${r2(t)} s`; break; }
  }
}
ok(!hit, `folga do caminhão, dos equipamentos do cais e das máquinas${hit ? ` (${hit})` : ''}`);
ok(D.SPOTS.truck[2] === CH.TRUCK_PARK[2] && D.SPOTS.truck[0] === CH.TRUCK_PARK[0], 'choreo e diretor concordam no posto do caminhão');

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
