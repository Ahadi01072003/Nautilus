// node tools/export_screen_tracks.mjs → hf/assets/tracks.json
// Projeta na tela (1920×1080) pontos do mundo 3D ao longo do tempo do vídeo, com a mesma câmera do diretor:
// contornos dos galpões e a caixa do pórtico 50 t, para os motion graphics do HyperFrames acompanharem o 3D.
import fs from 'fs';
import * as THREE from '../hf/assets/vendor/three/build/three.module.js';
import { stateAt, T, toVideo, G5, J5 } from '../hf/assets/world/director.js';
const cam = new THREE.PerspectiveCamera(34, 16 / 9, 1, 20000), v = new THREE.Vector3();
const proj = (s, p) => { cam.position.set(...s.cam.pos); cam.lookAt(...s.cam.target); cam.fov = s.cam.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); v.set(...p).project(cam); return [+((v.x * 0.5 + 0.5) * 1920).toFixed(1), +((-v.y * 0.5 + 0.5) * 1080).toFixed(1), v.z < 1 ? 1 : 0]; };
const quad = (x0, x1, z0, z1, y) => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
const box = (x0, x1, y0, y1, z0, z1) => [x0, x1].flatMap(x => [y0, y1].flatMap(y => [z0, z1].map(z => [x, y, z])));
function track(t0, t1, dt, pointsAt) {
  const out = [];
  for (let t = t0; t <= t1 + 1e-6; t += dt) { const s = stateAt(t); out.push([+t.toFixed(3), pointsAt(s).map(p => proj(s, p))]); }
  return out;
}
const V = x => +toVideo(x).toFixed(3);
const gM = [V(T.galMain[0]), V(T.galMain[1])], g5 = [V(T.gal5000[0]), V(T.gal5000[1])];
// v5c: áreas de expansão futura (só sinalização gráfica na montagem): o polígono "Futura área de Expansão" da planta e o retângulo a noroeste
import LAYOUT from '../hf/assets/layout.json' with { type: 'json' };
const expEl = LAYOUT.elements.find(e => e.id === 'Emx3b5itvcuk');
const EXP_TRI = expEl.g[0][0].map(p => [p[0] - 167, 0.45, -(p[1] - 7)]);
const EXP_RECT = [[-236, 0.45, -149.5], [-89.6, 0.45, -149.5], [-89.6, 0.45, -50.2], [-236, 0.45, -50.2]];
const out = {
  note: 'pontos projetados [x, y, naFrente] por tempo do vídeo (s); amostras a cada 0,1 s',
  mainFoot: track(gM[0], gM[0] + 3.2, 0.1, () => quad(20.3, 164.5, 55.9, 86.1, 0.3)),
  mainRoof: track(gM[0], gM[0] + 3.2, 0.1, () => quad(20.3, 164.5, 55.9, 86.1, 11.5)),
  // v5b: 5.000 no O11 (girado 90°): local (x, z) → mundo (cx + z, cz − x)
  g5Foot: track(V(93.0), V(96.2), 0.1, () => quad(G5.cx - 20.8, G5.cx + 20.8, G5.cz - 48.7, G5.cz + 48.7, 0.3)),
  expTriA: track(41.2, 44.4, 0.1, () => EXP_TRI), expRectA: track(41.2, 44.4, 0.1, () => EXP_RECT),
  gantry: track(V(J5.in[0] + 1.6), V(J5.out[0] + 1.2), 0.1, s => { const zc = G5.cz - s.gal.g5.job.x; return box(G5.cx - 19.25, G5.cx - 1.25, 4.2, 11.6, zc - 2.2, zc + 2.2); }),   // espelhado: vão B–C a oeste
};
fs.writeFileSync(new URL('../hf/assets/tracks.json', import.meta.url), JSON.stringify(out));
const last = a => a[a.length - 1][1].map(p => p.slice(0, 2).join(',')).join(' ');
console.log('tracks.json', Object.fromEntries(Object.entries(out).filter(([k]) => k !== 'note').map(([k, a]) => [k, a.length])));
console.log('mainFoot@start', out.mainFoot[0][1].map(p => p.slice(0, 2).join(',')).join(' '), '| g5Foot@start', out.g5Foot[0][1].map(p => p.slice(0, 2).join(',')).join(' '), '| gantry@end', last(out.gantry));
