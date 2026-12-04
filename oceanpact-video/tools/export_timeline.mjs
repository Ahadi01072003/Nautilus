// node tools/export_timeline.mjs — grava hf/assets/timeline.json a partir de timeline.js
// (para os scripts Python de títulos e áudio, que não importam módulos JS), com os eventos e curvas de áudio.
// As chaves dos títulos (titles, reserved, motionEvents, panels) são de tools/make_overlays.py, que mede os textos:
// este exportador as preserva do arquivo atual (reserved começa vazio).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DURATION, ACTS, BEATS, CUTS, CHAPTERS, TRANSITIONS, audioEvents, audioEnv, rel } from '../hf/assets/world/timeline.js';
import * as D from '../hf/assets/world/director.js';
import { TANK, DEPOSIT } from '../hf/assets/world/choreo.js';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hf', 'assets', 'timeline.json');
const OVERLAY_KEYS = ['titles', 'reserved', 'motionEvents', 'panels'];
let prev = {}; try { prev = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* primeiro export */ }
const data = { duration: DURATION, acts: ACTS, beats: BEATS, cuts: CUTS, chapters: CHAPTERS, transitions: TRANSITIONS, reserved: [] };
for (const k of OVERLAY_KEYS) if (prev[k] !== undefined) data[k] = prev[k];
// áudio: motion (dos títulos) + etiquetas 3D + roteiro + mundo 3D (o diretor entra como parâmetro); curva under para a mixagem
data.events = audioEvents(data.motionEvents || [], D);
data.audioEnv = audioEnv(D);
// clímax (Task 14): anéis de sonar (um por serviço das zonas, no tempo da música) e o intervalo em que a barra da janela de
// atracação se desenha; os painéis da Task 18 projetam as âncoras e encaixam os ícones nos tempos dos anéis
data.climax = { rings: D.RINGS.map(({ t, code, anchor }) => ({ t, code, anchor })), window: { ...D.BERTH_WINDOW, beat: D.MUSIC.beat, impact: D.MUSIC.impact } };
// painéis vivos (Task 18): os instantes da ação 3D em que cada painel se desenha — lâmpadas do detector de gás, saco que cai
// na lixeira, métodos e varredura do END, enchimento e carga mantida da bolsa, patamares da calibração e fases do turco
const I = D.INSPECT;
data.sync = { gas: TANK.checks, waste: { land: rel('s3.3', DEPOSIT.release + DEPOSIT.fall) }, ndt: { methods: I.methods, ut: I.ut }, load: I.load,
  calib: { marks: I.gauge.marks, pts: I.calib.pts }, davit: { phases: I.davit.phases, release: I.davit.release, hoist: I.davit.hoist } };
fs.writeFileSync(out, JSON.stringify(data, null, 2) + '\n');
console.log(`timeline.json: ${BEATS.length} beats, ${data.events.length} eventos → ${path.relative(process.cwd(), out)}`);
