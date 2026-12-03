// node tools/export_timeline.mjs — grava hf/assets/timeline.json a partir de timeline.js
// (para os scripts Python de títulos e áudio, que não importam módulos JS)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DURATION, ACTS, BEATS, CUTS, RESERVED, audioEvents } from '../hf/assets/world/timeline.js';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hf', 'assets', 'timeline.json');
const data = { duration: DURATION, acts: ACTS, beats: BEATS, cuts: CUTS, reserved: RESERVED, events: audioEvents() };
fs.writeFileSync(out, JSON.stringify(data, null, 2) + '\n');
console.log(`timeline.json: ${BEATS.length} beats, ${data.events.length} eventos → ${path.relative(process.cwd(), out)}`);
