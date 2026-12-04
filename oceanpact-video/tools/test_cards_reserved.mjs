// node tools/test_cards_reserved.mjs — cartões de serviço e anéis de sonar sobre o tracks.json (spec v2 §6.4, Task 17).
// Substitui o test_hud_reserved.mjs da v1: a camada 3D deixa de desenhar etiquetas; os cartões, a linha-guia e os anéis são
// motion graphics (tools/motion_cards.py) que seguem os pontos 3D projetados por tools/export_screen_tracks.mjs:
//   • um cartão para cada um dos 24 serviços, plenamente visível por ≥ 0,5 s dentro do seu beat e só perto dele (o recuo em
//     profundidade, quando o próximo chega, pode passar do fim do beat); caixa de ~520×150 px (±10%);
//   • em toda amostra, a caixa visível fica dentro de 1920×1080 com margem de 48 px e não cruza nenhuma área reservada ativa
//     (frases e marcador de capítulo, timeline.json › reserved); no máximo um cartão pleno por vez, e dois cartões só se
//     sobrepõem na pilha (o anterior recuando atrás do próximo);
//   • o ponto 3D do cartão está na tela quando o ponto é desenhado;
//   • anéis: um por serviço na entrada do cartão (quando o ponto está na tela), um por anel do clímax (RINGS do diretor) cuja
//     âncora aparece na tela durante a vida do anel (projetada com a câmera do diretor), cada um com o caminho do centro;
//     os de serviço e de destaque nascem dentro da tela; os do clímax nascem na batida e têm o caminho na tela;
//   • a camada 3D (index-3d.html) não desenha mais nenhuma etiqueta.
// O exportador roda antes (monta a cena no navegador e projeta com a câmera do diretor); SKIP_EXPORT=1 reaproveita o arquivo.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SERVICES } from '../hf/assets/world/timeline.js';
import { RINGS, stateAt } from '../hf/assets/world/director.js';
import { TRANSITIONS } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const here = new URL('.', import.meta.url);
if (!process.env.SKIP_EXPORT) {
  try { execFileSync('node', [new URL('export_screen_tracks.mjs', here).pathname], { stdio: 'inherit', timeout: 900000 }); }
  catch (e) { ok(false, `exportador de trilhas roda (${e.message.slice(0, 200)})`); }
}
const TRF = new URL('../hf/assets/tracks.json', import.meta.url);
if (!fs.existsSync(TRF)) { ok(false, 'tracks.json existe'); console.log(`\n${fails} FALHA(S)`); process.exit(1); }
const TR = JSON.parse(fs.readFileSync(TRF));
const TL = JSON.parse(fs.readFileSync(new URL('../hf/assets/timeline.json', import.meta.url)));
const W = 1920, H = 1080, M = 48;
const cards = TR.cards || {};
const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

ok(Array.isArray(TL.reserved) && TL.reserved.length > 0, `timeline.json tem a lista reserved (${Array.isArray(TL.reserved) ? TL.reserved.length + ' áreas' : 'ausente'})`);
const missing = SERVICES.filter(b => !(cards[b.code] || []).length).map(b => b.code);
ok(SERVICES.length === 24 && missing.length === 0, `um cartão para cada um dos ${SERVICES.length} serviços (${missing.join(', ') || 'ok'})`);
const shape = Object.values(cards).flat().every(r => Number.isFinite(r.t) && Number.isFinite(r.o) && Array.isArray(r.box) && r.box.length === 4 && (r.dot === null || (Array.isArray(r.dot) && r.dot.length === 2)));
ok(Object.keys(cards).length > 0 && shape, 'cards[code] = [{ t, o, box, dot }]');

// tamanho do cartão: ~520×150 (±10%)
const size = SERVICES.flatMap(b => (cards[b.code] || []).filter(r => r.o > 0.5).slice(0, 1).map(r => ({ code: b.code, w: r.box[2] - r.box[0], h: r.box[3] - r.box[1] })))
  .filter(s => Math.abs(s.w - 520) > 52 || Math.abs(s.h - 150) > 15).map(s => `${s.code} ${s.w.toFixed(0)}×${s.h.toFixed(0)}`);
ok(Object.keys(cards).length > 0 && size.length === 0, `caixa de ~520×150 px, ±10% (${size.join('; ') || 'ok'})`);

// plenamente visível no beat; nada longe dele
const weak = [], outside = [];
for (const b of SERVICES) {
  const L = cards[b.code] || [];
  const full = L.filter(r => r.t >= b.t0 && r.t <= b.t1 && r.o >= 0.9);
  if (full.length * TR.step < 0.5) weak.push(`${b.code} (${(full.length * TR.step).toFixed(1)} s)`);
  const out = L.filter(r => r.o > 0.001 && (r.t < b.t0 || r.t > b.t1 + 0.85));
  if (out.length) outside.push(`${b.code} em ${out[0].t}`);
}
ok(weak.length === 0, `cada cartão fica plenamente visível por ≥ 0,5 s no seu beat (${weak.join('; ') || 'ok'})`);
ok(outside.length === 0, `cartões só aparecem do início do beat até o recuo (≤ 0,85 s depois do fim) (${outside.join('; ') || 'ok'})`);

// todas as amostras: margem, áreas reservadas ativas, um cartão pleno por vez, sobreposição só na pilha
const order = new Map(SERVICES.map((b, i) => [b.code, i]));
const byT = new Map();
for (const [code, L] of Object.entries(cards)) for (const r of L) if (r.o > 0.02) { const k = Math.round(r.t * 10); if (!byT.has(k)) byT.set(k, []); byT.get(k).push({ code, ...r }); }
const margin = [], reserved = [], twoFull = [], overlap = [], offDot = [];
let chapterZones = 0;
for (const [k, rs] of [...byT.entries()].sort((a, b) => a[0] - b[0])) {
  const t = k / 10;
  const act = (TL.reserved || []).filter(z => t >= z.t0 && t <= z.t1);
  chapterZones += act.some(z => String(z.id).startsWith('chapter')) ? 1 : 0;
  for (const r of rs) {
    const [x0, y0, x1, y1] = r.box;
    if ((x0 < M - 0.5 || y0 < M - 0.5 || x1 > W - M + 0.5 || y1 > H - M + 0.5) && margin.length < 5) margin.push(`${r.code} em ${t} [${r.box.map(v => Math.round(v))}]`);
    const z = act.find(z => hit(r.box, z.rect)); if (z && reserved.length < 5) reserved.push(`${r.code} em ${t} × ${z.id}`);
    if (r.dot && (r.do ?? 1) > 0.05 && !(r.dot[0] >= 0 && r.dot[0] <= W && r.dot[1] >= 0 && r.dot[1] <= H) && offDot.length < 5) offDot.push(`${r.code} em ${t} (${r.dot.map(v => Math.round(v))})`);
  }
  if (rs.filter(r => r.o >= 0.9).length > 1 && twoFull.length < 5) twoFull.push(`${rs.filter(r => r.o >= 0.9).map(r => r.code).join('/')} em ${t}`);
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    if (!hit(rs[i].box, rs[j].box)) continue;
    if (Math.abs(order.get(rs[i].code) - order.get(rs[j].code)) !== 1 && overlap.length < 5) overlap.push(`${rs[i].code}/${rs[j].code} em ${t}`);
  }
}
ok(byT.size > 0, `há cartões visíveis nas amostras (${byT.size} instantes)`);
ok(margin.length === 0, `caixas dentro de 1920×1080 com margem de ${M} px (${margin.join('; ') || 'ok'})`);
ok(chapterZones > 0, `as áreas reservadas incluem o marcador de capítulo (${chapterZones} instantes com cartão e capítulo)`);
ok(reserved.length === 0, `cartões fora das áreas reservadas ativas — frases e capítulo (${reserved.join('; ') || 'ok'})`);
ok(twoFull.length === 0, `no máximo um cartão pleno por vez (${twoFull.join('; ') || 'ok'})`);
ok(overlap.length === 0, `cartões só se sobrepõem na pilha, o anterior atrás do próximo (${overlap.join('; ') || 'ok'})`);
ok(offDot.length === 0, `o ponto 3D desenhado está na tela (${offDot.join('; ') || 'ok'})`);

// anéis de sonar: um por serviço (entrada do cartão), um por anel do clímax
const rings = TR.rings || [];
const rshape = rings.every(r => Number.isFinite(r.t) && Number.isFinite(r.x) && Number.isFinite(r.y) && typeof r.code === 'string' && Array.isArray(r.path) && r.path.length >= 10);
ok(rings.length > 0 && rshape, `tracks.json › rings = [{ t, x, y, code, path }] (${rings.length} anéis)`);
const times = TR.cardTimes || {};
const svcMiss = SERVICES.filter(b => {
  const tin = times[b.code]?.tin; if (!Number.isFinite(tin)) return true;
  const L = cards[b.code] || [], s = L.find(r => Math.abs(r.t - tin) < 0.051 && r.dot);
  return s && !rings.some(r => r.code === b.code && Math.abs(r.t - tin) < 0.051);
}).map(b => b.code);
ok(Object.keys(times).length === 24 && svcMiss.length === 0, `um anel na entrada de cada cartão com o ponto na tela (${svcMiss.join(', ') || 'ok'})`);
// âncora de um anel do clímax na tela com a câmera do diretor (câmera pinhole 16:9, fov vertical), a cada 0,1 s da vida do anel
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((acc, v, i) => acc + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a); return a.map(v => v / l); };
const onScreen = (t, p) => {
  const c = stateAt(t).cam, f = unit(sub(c.target, c.pos)), rt = unit(cross(f, [0, 1, 0])), up = cross(rt, f), d = sub(p, c.pos);
  const z = dot(d, f), th = Math.tan(c.fov * Math.PI / 360); if (z <= 0.1) return false;
  const x = W / 2 * (1 + dot(d, rt) / z / (th * W / H)), y = H / 2 * (1 - dot(d, up) / z / th);
  return x >= 0 && x <= W && y >= 0 && y <= H;
};
const ringEnd = (t) => { const tr = TRANSITIONS.find(x => x.cut > t && x.t0 < t + 2.1); return tr ? tr.cut : t + 2.1; };
const seen = RINGS.filter(R => { for (let u = R.t; u <= ringEnd(R.t) + 1e-6; u += 0.1) if (onScreen(u, R.anchor)) return true; return false; });
const unseen = RINGS.filter(R => !seen.includes(R)).map(R => `${R.code}@${R.t}`);
const climaxMiss = seen.filter(R => !rings.some(r => r.code === R.code && Math.abs(r.t - R.t) < 0.051)).map(R => `${R.code}@${R.t}`);
ok(RINGS.length === 12 && seen.length >= 10 && climaxMiss.length === 0, `um anel para cada anel do clímax com a âncora na tela (${seen.length}/12; ${climaxMiss.join(', ') || 'ok'}${unseen.length ? `; âncora fora do quadro: ${unseen.join(', ')}` : ''})`);
const rOff = rings.filter(r => r.kind !== 'climax' && !(r.x >= 0 && r.x <= W && r.y >= 0 && r.y <= H)).map(r => `${r.code}@${r.t}`);
ok(rOff.length === 0, `anéis de serviço e de destaque nascem dentro da tela (${rOff.join(', ') || 'ok'})`);
const cOff = rings.filter(r => r.kind === 'climax' && !r.path.some(([, x, y]) => x >= 0 && x <= W && y >= 0 && y <= H)).map(r => `${r.code}@${r.t}`);
ok(cOff.length === 0, `anéis do clímax passam pela tela durante a vida (${cOff.join(', ') || 'ok'})`);

// a camada 3D não desenha etiquetas
const LC = TR.layerCheck || [];
ok(LC.length > 0 && LC.every(c => c.hud === 0), `a camada 3D não desenha etiquetas (${LC.map(c => `${c.t} s: ${c.hud}`).join('; ') || 'sem conferência'})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
