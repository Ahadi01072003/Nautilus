// node tools/test_camera_paths.mjs — a câmera não atravessa casco, cais, rebocador nem a lança do guindaste
// O casco do Parcel dos Reis é o mapa de alturas medido do modelo (tools/colliders/parcel.json,
// gerado por tools/probe_collider.cjs). Entrar no casco só é permitido no raio-X (xray > 0,5).
import fs from 'node:fs';
import { stateAt, toShipLocal, boomSegment, QUAY, TUG_BOX, BUILDINGS, QUAY_GEAR } from '../hf/assets/world/director.js';
import { DURATION } from '../hf/assets/world/timeline.js';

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
const hull = [], under = [], quay = [], boom = [], tug = [], bounds = [], bld = [], gear = [];
for (let i = 0; i <= DURATION * 30; i++) {
  const t = i / 30, s = stateAt(t), [x, y, z] = s.cam.pos;
  const [lx, ly, lz] = toShipLocal(s.ship, s.cam.pos);
  if (inHull(lx, ly, lz) && s.xray <= 0.5) hull.push(t);
  if (y < 0 && s.under <= 0.5) under.push(t);
  if (x < QUAY.edgeX + MARGIN && y < QUAY.topY + MARGIN) quay.push(t);
  const [a, b] = boomSegment(s.crane); if (segDist(s.cam.pos, a, b) < 2) boom.push(t);
  if (s.tug.active > 0) {
    const c = Math.cos(s.tug.ry), sn = Math.sin(s.tug.ry), dx = x - s.tug.x, dz = z - s.tug.z;
    const tx = dx * c - dz * sn, tz = dx * sn + dz * c;
    if (Math.abs(tx) < TUG_BOX.halfL + MARGIN && Math.abs(tz) < TUG_BOX.halfB + MARGIN && y > TUG_BOX.y0 - MARGIN && y < TUG_BOX.y1 + MARGIN) tug.push(t);
  }
  const g = inGear(s.cam.pos); if (g) gear.push(`${t.toFixed(2)} (${g.id})`);
  const hit = inBuilding(s.cam.pos); if (hit) bld.push(`${t.toFixed(2)} (${hit.id})`);
  if (y < -18 || Math.abs(x) > 600 || Math.abs(z) > 600 || Math.hypot(...s.cam.target.map((v, k) => v - s.cam.pos[k])) < 1) bounds.push(t);
}
const fmt = (a) => a.length ? `${a.length} amostras, a partir de ${a[0].toFixed(2)} s` : 'ok';
ok(hull.length === 0, `câmera fora do casco quando não há raio-X (${fmt(hull)})`);
ok(under.length === 0, `câmera abaixo d’água só com under > 0,5 (${fmt(under)})`);
ok(quay.length === 0, `câmera acima do cais (${fmt(quay)})`);
ok(boom.length === 0, `câmera a ≥ 2 m da lança do guindaste (${fmt(boom)})`);
ok(tug.length === 0, `câmera fora do rebocador (${fmt(tug)})`);
ok(bld.length === 0, `câmera fora dos prédios, torres e guindaste (${bld.length ? bld.length + ' amostras, a partir de ' + bld[0] : 'ok'})`);
ok(gear.length === 0, `câmera fora do caminhão-tanque, caçambas, ponto de água e quadro de energia (${gear.length ? gear.length + ' amostras, a partir de ' + gear[0] : 'ok'})`);
ok(bounds.length === 0, `câmera dentro do mundo, acima do fundo, olhando para um alvo (${fmt(bounds)})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
