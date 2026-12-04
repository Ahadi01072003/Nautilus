// node tools/test_camera_paths.mjs — a câmera não atravessa casco, cais nem a lança do guindaste
// O casco do Parcel dos Reis é o mapa de alturas medido do modelo (tools/colliders/parcel.json,
// gerado por tools/probe_collider.cjs). Entrar no casco só é permitido no raio-X (xray > 0,5).
import fs from 'node:fs';
import { stateAt, toShipLocal, boomSegment, QUAY, BUILDINGS, QUAY_GEAR, cargoAt, stackerAt, forkliftAt, shipToWorld, STACKER, CARGO, SHIP, SPOTS, INSPECT, rideShip } from '../hf/assets/world/director.js';
import { DURATION, rel } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };

const H = JSON.parse(fs.readFileSync(new URL('./colliders/parcel.json', import.meta.url)));
const MARGIN = 0.8;
// dentro do casco? (coordenadas locais do navio; célula da grade com topo/fundo medidos, dilatada pela margem)
function inHull(lx, ly, lz) {
  const i0 = Math.floor((lx - MARGIN - H.xs[0]) / H.step), i1 = Math.ceil((lx + MARGIN - H.xs[0]) / H.step);
  const j0 = Math.floor((lz - MARGIN - H.zs[0]) / H.step), j1 = Math.ceil((lz + MARGIN - H.zs[0]) / H.step);
  for (let i = Math.max(0, i0); i <= Math.min(H.xs.length - 1, i1); i++)
    for (let j = Math.max(0, j0); j <= Math.min(H.zs.length - 1, j1); j++) {
      const top = H.top[i][j], bot = H.bot[i][j];
      if (top !== null && bot !== null && ly >= bot - MARGIN && ly <= top + MARGIN) return true;
    }
  return false;
}
function segDist(p, a, b) {
  const ab = b.map((v, i) => v - a[i]), ap = p.map((v, i) => v - a[i]);
  const u = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
  return Math.hypot(...p.map((v, i) => v - (a[i] + ab[i] * u)));
}

ok(inHull(-36, 2, 0) && inHull(30, 15, 0) && !inHull(-36, 8, 0) && !inHull(0, 2, 14), 'sonda do casco: convés de ré, superestrutura e lado de fora');

ok(Array.isArray(BUILDINGS) && BUILDINGS.length >= 5 && BUILDINGS.every(b => b.id && b.box[0].every((v, k) => v < b.box[1][k])), 'prédios do estaleiro definidos como caixas (mín < máx)');
ok(QUAY_GEAR.length >= 4 && QUAY_GEAR.every(b => b.box[0].every((v, k) => v < b.box[1][k])), 'equipamentos do cais definidos como caixas (mín < máx)');
const inGear = (p) => QUAY_GEAR.find(b => p.every((v, k) => v > b.box[0][k] - MARGIN && v < b.box[1][k] + MARGIN));
const inBuilding = (p) => BUILDINGS.find(b => p.every((v, k) => v > b.box[0][k] - MARGIN && v < b.box[1][k] + MARGIN));
const hull = [], under = [], quay = [], boom = [], bounds = [], bld = [], gear = [];
for (let i = 0; i <= DURATION * 30; i++) {
  const t = i / 30, s = stateAt(t), [x, y, z] = s.cam.pos;
  const [lx, ly, lz] = toShipLocal(s.ship, s.cam.pos);
  if (inHull(lx, ly, lz) && s.xray <= 0.5) hull.push(t);
  if (y < 0 && s.under <= 0.5) under.push(t);
  if (x < QUAY.edgeX + MARGIN && y < QUAY.topY + MARGIN) quay.push(t);
  const [a, b] = boomSegment(s.crane); if (segDist(s.cam.pos, a, b) < 2) boom.push(t);
  const g = inGear(s.cam.pos); if (g) gear.push(`${t.toFixed(2)} (${g.id})`);
  const hit = inBuilding(s.cam.pos); if (hit) bld.push(`${t.toFixed(2)} (${hit.id})`);
  if (y < -18 || Math.abs(x) > 600 || Math.abs(z) > 600 || Math.hypot(...s.cam.target.map((v, k) => v - s.cam.pos[k])) < 1) bounds.push(t);
}
const fmt = (a) => a.length ? `${a.length} amostras, a partir de ${a[0].toFixed(2)} s` : 'ok';

// 4.1–4.4: a câmera não entra nas máquinas e cargas do ato 4 (caixas que giram em y, com a margem) e o assunto de cada beat
// fica no quadro (furo de agulha 16:9): guincho no 4.1, fundação no 4.2, módulo no 4.3, empilhadeira e palete no 4.4
const inObb = (p, c, h, ry) => { const dx = p[0] - c[0], dz = p[2] - c[2], cs = Math.cos(ry), sn = Math.sin(ry); const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; return Math.abs(lx) < h[0] + MARGIN && Math.abs(p[1] - c[1]) < h[1] + MARGIN && Math.abs(lz) < h[2] + MARGIN; };
const v3 = { sub: (a, b) => a.map((v, i) => v - b[i]), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
const nrm = (a) => { const l = Math.hypot(...a); return a.map(v => v / l); };
const inFrame = (cam, p, m = 0.92) => { const f = nrm(v3.sub(cam.target, cam.pos)), r = nrm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f), d = v3.sub(p, cam.pos), z = v3.dot(d, f); if (z <= 0) return false; const th = Math.tan(cam.fov * Math.PI / 360) * m; return Math.abs(v3.dot(d, r) / z) <= th * 16 / 9 && Math.abs(v3.dot(d, u) / z) <= th; };
const Y0 = QUAY.topY, kit = [], unseen = [];
const FOUND = shipToWorld(-32, SHIP.deckY + 0.44, 2);
// (as passagens de câmera entre beats, 0,7–0,9 s, ficam fora das janelas; o 2.2 segue sem corte até o 4.1: a câmera fica no
// mergulhador subindo ao bote até rel('s4.1', 0,35) e gira para o guindaste — o guincho entra no quadro em ~rel('s4.1', 0,55))
const SUBJECT = [[rel('s4.1', 0.6), rel('s4.2'), '4.1 guincho', t => { const q = cargoAt(t).equip; return [q.x, q.y + 0.6, q.z]; }], [rel('s4.2', 0.2), rel('s4.2', 2.8), '4.2 fundação', () => FOUND],
  [rel('s4.3', 0.6), rel('s4.4', 0.3), '4.3 módulo', t => { const b = stackerAt(t).box; return [b.x, b.y + 1.3, b.z]; }], [rel('s4.4', 1.2), rel('climax', 0.19), '4.4 empilhadeira', t => { const f = forkliftAt(t); return [f.forks[0], Y0 + 0.8, f.forks[2]]; }]];
for (let i = Math.round(rel('s2.2') * 30); i <= Math.round(rel('climax', 4.75) * 30); i++) {
  const t = i / 30, s = stateAt(t), p = s.cam.pos, L = cargoAt(t).equip, st = stackerAt(t), f = forkliftAt(t);
  const c = Math.cos(st.ry), sn = Math.sin(st.ry), head = [st.spreader[0], st.spreader[1] + STACKER.hang, st.z], piv = [st.x + STACKER.pivot[0], Y0 + STACKER.pivot[1], st.z];
  const hit = inObb(p, [L.x, L.y + CARGO.equip.size[1] / 2, L.z], CARGO.equip.size.map(v => v / 2), L.ry) ? 'guincho'
    : inObb(p, [st.box.x, st.box.y + STACKER.box.size[1] / 2, st.box.z], STACKER.box.size.map(v => v / 2), st.box.ry) ? 'módulo'
    : inObb(p, [st.x - 3.7 * c, Y0 + 1.5, st.z + 3.7 * sn], [4.8, 1.6, 2.1], st.ry) || segDist(p, piv, head) < 0.6 + MARGIN ? 'reach stacker'
    : inObb(p, [f.x - 0.25 * Math.cos(f.ry), Y0 + 1.17, f.z + 0.25 * Math.sin(f.ry)], [1.45, 1.17, 0.56], f.ry) ? 'empilhadeira' : null;
  if (hit) kit.push(`${t.toFixed(2)} (${hit})`);
  const sub = SUBJECT.find(([a, b]) => t >= a && t <= b); if (sub && !inFrame(s.cam, sub[3](t))) unseen.push(`${t.toFixed(2)} (${sub[2]})`);
}
ok(kit.length === 0, `câmera fora das máquinas e cargas do ato 4 (${kit.length ? kit.length + ' amostras, a partir de ' + kit[0] : 'ok'})`);
ok(unseen.length === 0, `assunto de cada beat do ato Simultaneidade no quadro (${unseen.length ? unseen.length + ' amostras, a partir de ' + unseen[0] + ' até ' + unseen[unseen.length - 1] : 'ok'})`);
// 5.1–5.4: o ensaio de cada beat no quadro (câmera e ponto andam com o balanço do navio); 5.1 e 5.3 são macros (spec §Movimento)
// v2 Task 15: 5.1 percorre o cordão (VT, LP, PM na trinca; UT com cabeçote e tela), 5.3 no laboratório do cais (sem balanço)
const SUB5 = INSPECT?.methods && rideShip ? [[rel('tide', 0.73), INSPECT.methods[3].t0, '5.1 trinca', SPOTS.ndt, 0.9, true], [INSPECT.methods[3].t0 + 0.3, rel('s5.2'), '5.1 tela do ultrassom', SPOTS.utScreen, 1.4, true],
  [rel('s5.2', 0.9), rel('s5.2', 2.6), '5.2 célula de carga', SPOTS.loadTest, 30, true], [rel('s5.3', 1.6), rel('s5.3', 3.4), '5.3 manômetro', SPOTS.gauge, 1.2, false], [rel('s5.4', 0.3), rel('s5.4', 0.6), '5.4 turco', SPOTS.davit, 30, true]] : [];
const unseen5 = [], far5 = [];
for (let i = Math.round(rel('tide') * 30); i <= Math.round(rel('dossier') * 30); i++) {
  const t = i / 30, s = stateAt(t), sub = SUB5.find(([a, b]) => t >= a && t <= b); if (!sub) continue;
  const p = sub[5] ? rideShip(sub[3], s.ship, s.bob) : sub[3];
  if (!inFrame(s.cam, p)) unseen5.push(`${t.toFixed(2)} (${sub[2]})`);
  if (Math.hypot(...v3.sub(p, s.cam.pos)) > sub[4]) far5.push(`${t.toFixed(2)} (${sub[2]} a ${Math.hypot(...v3.sub(p, s.cam.pos)).toFixed(2)} m)`);
}
ok(SUB5.length === 5 && unseen5.length === 0, `ensaio de cada beat do ato Prova no quadro (${unseen5.length ? unseen5.length + ' amostras, a partir de ' + unseen5[0] + ' até ' + unseen5[unseen5.length - 1] : SUB5.length ? 'ok' : 'diretor sem INSPECT/rideShip'})`);
ok(SUB5.length === 5 && far5.length === 0, `macros da Prova: trinca a < 0,9 m, tela a < 1,4 m, manômetro a < 1,2 m (${far5.length ? far5.length + ' amostras, a partir de ' + far5[0] : SUB5.length ? 'ok' : 'diretor sem INSPECT/rideShip'})`);
// clímax (Task 14, spec 1:44–1:52): o drone sobe e recua sobre o cais em hora dourada — altitude e distância ao navio só
// crescem do fim do 4.4 até o corte da Maré, e ele fica sobre o cais/pátio (x < borda do cais) depois de subir
const MID = shipToWorld(0, 0, 0), climb = [], recede = [], overSea = [];
let y0c = null, d0c = null, y1c = 0, d1c = 0, prevY = -Infinity, prevD = -Infinity;
for (let i = Math.round(rel('climax') * 30); i < Math.round(rel('tide', 0.55) * 30); i++) {
  const t = i / 30, p = stateAt(t).cam.pos, d = Math.hypot(...v3.sub(p, MID));
  if (p[1] < prevY - 1e-3) climb.push(t); if (d < prevD - 1e-3) recede.push(t);
  if (t >= rel('climax', 1.33) && p[0] > QUAY.edgeX) overSea.push(t);
  prevY = p[1]; prevD = d; if (y0c === null) { y0c = p[1]; d0c = d; } y1c = p[1]; d1c = d;
}
ok(!climb.length && y1c - y0c >= 40, `clímax: a câmera só sobe (${y0c.toFixed(1)} → ${y1c.toFixed(1)} m${climb.length ? `; desce em ${fmt(climb)}` : ''})`);
ok(!recede.length && d1c - d0c >= 60, `clímax: a câmera só se afasta do navio (${d0c.toFixed(1)} → ${d1c.toFixed(1)} m${recede.length ? `; aproxima em ${fmt(recede)}` : ''})`);
ok(!overSea.length, `clímax: o drone recua sobre o cais e o pátio (${fmt(overSea)})`);
// torres de iluminação (mastros de 30 m): a câmera nunca passa rente a elas (o "poste prateado" do 4.1)
const masts = BUILDINGS.filter(b => b.kind === 'mast'), nearMast = [];
for (let i = 0; i <= DURATION * 30; i++) {
  const t = i / 30, p = stateAt(t).cam.pos;
  for (const b of masts) { const cx = (b.box[0][0] + b.box[1][0]) / 2, cz = (b.box[0][2] + b.box[1][2]) / 2; if (p[1] < b.box[1][1] + 3 && Math.hypot(p[0] - cx, p[2] - cz) < 10) { nearMast.push(`${t.toFixed(2)} (${b.id})`); break; } }
}
ok(!nearMast.length, `câmera a ≥ 10 m das torres de iluminação (${nearMast.length ? nearMast.length + ' amostras, ' + nearMast[0] + ' até ' + nearMast[nearMast.length - 1] : 'ok'})`);
ok(hull.length === 0, `câmera fora do casco quando não há raio-X (${fmt(hull)})`);
ok(under.length === 0, `câmera abaixo d’água só com under > 0,5 (${fmt(under)})`);
ok(quay.length === 0, `câmera acima do cais (${fmt(quay)})`);
ok(boom.length === 0, `câmera a ≥ 2 m da lança do guindaste (${fmt(boom)})`);
ok(bld.length === 0, `câmera fora dos prédios, torres e guindaste (${bld.length ? bld.length + ' amostras, a partir de ' + bld[0] : 'ok'})`);
ok(gear.length === 0, `câmera fora do caminhão-tanque, caçambas, ponto de água e quadro de energia (${gear.length ? gear.length + ' amostras, a partir de ' + gear[0] : 'ok'})`);
ok(bounds.length === 0, `câmera dentro do mundo, acima do fundo, olhando para um alvo (${fmt(bounds)})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
