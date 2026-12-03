// node tools/test_hud_reserved.mjs — etiquetas 3D (hud.js) sobre o tracks.json de tools/export_screen_tracks.mjs:
//   • todo serviço do roteiro tem etiqueta (título + condição) e ela fica plenamente visível dentro do seu beat;
//   • fora do beat a etiqueta não aparece; o ponto acompanha a âncora 3D projetada (segue o objeto);
//   • em passos de 0,5 s, a caixa de cada etiqueta visível fica dentro de 1920×1080 com margem de 48 px, não cruza
//     nenhuma área reservada ativa (timeline.json › reserved, exportada pela Task 14) e não cruza outra etiqueta.
// O exportador roda antes (monta a cena no navegador e projeta com a câmera do diretor); SKIP_EXPORT=1 reaproveita o arquivo.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SERVICES } from '../hf/assets/world/timeline.js';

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
const labels = TR.labels || {};

ok(Array.isArray(TL.reserved), `timeline.json tem a lista reserved (${Array.isArray(TL.reserved) ? TL.reserved.length + ' áreas' : 'ausente'})`);
const missing = SERVICES.filter(b => !labels[b.code]).map(b => b.code);
ok(missing.length === 0, `uma etiqueta para cada um dos ${SERVICES.length} serviços (${missing.join(', ') || 'ok'})`);

// plenamente visível dentro do beat; nada fora dele
const weak = [], outside = [];
for (const b of SERVICES) {
  const L = labels[b.code] || [];
  const full = L.filter(r => r.t >= b.t0 && r.t <= b.t1 && r.o >= 0.9);
  if (full.length * TR.step < 0.5) weak.push(`${b.code} (${(full.length * TR.step).toFixed(1)} s)`);
  const out = L.filter(r => r.o > 0.001 && (r.t < b.t0 || r.t > b.t1));
  if (out.length) outside.push(`${b.code} em ${out[0].t}`);
}
ok(weak.length === 0, `cada etiqueta fica plenamente visível por ≥ 0,5 s no seu beat (${weak.join('; ') || 'ok'})`);
ok(outside.length === 0, `etiquetas só aparecem dentro do próprio beat (${outside.join('; ') || 'ok'})`);

// o ponto segue a âncora projetada
const drift = [];
for (const [code, L] of Object.entries(labels)) for (const r of L) if (r.o > 0.01 && Math.hypot(r.dot[0] - r.anchor[0], r.dot[1] - r.anchor[1]) > 0.5 && drift.length < 5) drift.push(`${code} em ${r.t}`);
ok(drift.length === 0, `o ponto acompanha a âncora 3D (${drift.join('; ') || 'ok'})`);

// caixas: margem, áreas reservadas e sobreposição, em passos de 0,5 s
const onStep = (t) => Math.abs(t * 2 - Math.round(t * 2)) < 1e-6;
const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const margin = [], reserved = [], overlap = [];
const byT = new Map();
for (const [code, L] of Object.entries(labels)) for (const r of L) if (r.o > 0.02 && onStep(r.t)) { if (!byT.has(r.t)) byT.set(r.t, []); byT.get(r.t).push({ code, ...r }); }
for (const [t, rs] of [...byT.entries()].sort((a, b) => a[0] - b[0])) {
  const act = (TL.reserved || []).filter(z => t >= z.t0 && t <= z.t1);
  for (const r of rs) {
    const [x0, y0, x1, y1] = r.box;
    if ((x0 < M - 0.5 || y0 < M - 0.5 || x1 > W - M + 0.5 || y1 > H - M + 0.5) && margin.length < 5) margin.push(`${r.code} em ${t} [${r.box.map(v => Math.round(v))}]`);
    const z = act.find(z => hit(r.box, z.rect)); if (z && reserved.length < 5) reserved.push(`${r.code} em ${t} × ${z.id || z.rect}`);
  }
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (hit(rs[i].box, rs[j].box) && overlap.length < 5) overlap.push(`${rs[i].code}/${rs[j].code} em ${t}`);
}
ok(byT.size > 0, `há etiquetas visíveis nas amostras de 0,5 s (${byT.size} instantes)`);
ok(margin.length === 0, `caixas dentro de 1920×1080 com margem de ${M} px (${margin.join('; ') || 'ok'})`);
ok(reserved.length === 0, `caixas fora das áreas reservadas ativas (${reserved.join('; ') || 'ok'})`);
ok(overlap.length === 0, `etiquetas não se cruzam (${overlap.join('; ') || 'ok'})`);

// o quadro renderizado (hf-seek) mostra as mesmas caixas que as trilhas, inclusive no primeiro quadro após um salto de tempo
const RC = TR.renderCheck || [];
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 2);
const bad = RC.filter(c => c.track.length !== c.dom.length || !c.track.every(bx => c.dom.some(d => near(bx, d)))).map(c => `${c.t} s (trilha ${c.track.length}, DOM ${c.dom.length})`);
ok(RC.length > 0 && RC.some(c => c.track.length) && bad.length === 0, `etiquetas do quadro renderizado batem com as trilhas (${RC.length ? bad.join('; ') || 'ok' : 'sem conferência'})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
