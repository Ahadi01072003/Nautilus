// node tools/export_timeline.mjs — grava hf/assets/timeline.json a partir de timeline.js
// (para os scripts Python de títulos e áudio, que não importam módulos JS).
// As chaves dos títulos (titles, reserved, motionEvents, cut108) são de tools/make_overlays.py, que mede os textos:
// este exportador as preserva do arquivo atual (reserved começa vazio).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DURATION, ACTS, BEATS, CUTS, audioEvents } from '../hf/assets/world/timeline.js';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hf', 'assets', 'timeline.json');
const OVERLAY_KEYS = ['titles', 'reserved', 'motionEvents', 'cut108'];
let prev = {}; try { prev = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* primeiro export */ }
const data = { duration: DURATION, acts: ACTS, beats: BEATS, cuts: CUTS, reserved: [], events: audioEvents() };
for (const k of OVERLAY_KEYS) if (prev[k] !== undefined) data[k] = prev[k];
fs.writeFileSync(out, JSON.stringify(data, null, 2) + '\n');
console.log(`timeline.json: ${BEATS.length} beats, ${data.events.length} eventos → ${path.relative(process.cwd(), out)}`);
