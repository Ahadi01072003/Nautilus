// machinery.js — máquinas do interior com processo gradual (spec v2 §9.6, Task 10): o grupo gerador auxiliar da praça de
// máquinas (1.2) e o quadro elétrico de três armários (1.3), mais as ferramentas que as pessoas levam: chave de impacto,
// caixa de ferramentas, câmera térmica e cadeado com etiqueta LOTO.
//   auxGenerator(tex) → { group, parts, setExplode(u), setRun(u, t), pose(prog), coverSet, contours }
//     20 peças nomeadas (bloco, cabecote-1..6, tampa-valvulas-1..6, turbo, coletor, alternador, base, filtro-oleo,
//     filtro-combustivel, tubulacao); a base é a referência fixa; as tampas seguem choreo.coverPath até a manta da bancada.
//     Cada peça que se separa leva um contorno ciano (userData.contour) que acende com o afastamento.
//   switchboard(tex) → { group, doors, setDoor(u | [u]), setThermal(u | [r]), setLock(u), revealed(), lockGlow(),
//     breakers (número), lockPoint, paths, handles }
//   impactWrench(), toolbox(), irCamera(), padlock() → grupos com a origem no ponto de pega (ver cada um)
// Coordenadas: gerador no local do grupo (piso em y = 0, frente do motor em x ≈ −2,3, boreste +z); quadro no local do quadro
// (piso em y = 0, portas para −z). As constantes vêm de choreo.js (GENSET, BOARD), as mesmas da coreografia.
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { lib } from './materials.js';
import { roundedBox, bolts, hoseAlong } from './parts.js';
import { GENSET, BOARD, coverPath, WRENCH } from './choreo.js';

const NEON = K.BRAND.neon, ACCENT = 0xff6a1a;
const P = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const cx = (r, len, m, seg = 24) => { const c = K.cyl(r, r, len, m, seg); c.rotation.z = Math.PI / 2; return c; };   // cilindro ao longo de x
const cz = (r, len, m, seg = 24) => { const c = K.cyl(r, r, len, m, seg); c.rotation.x = Math.PI / 2; return c; };   // cilindro ao longo de z
const rb = (w, h, d, r, m) => roundedBox(w, h, d, r, m);
const grp = (name, ...ch) => { const g = new THREE.Group(); if (name) g.name = name; ch.forEach(c => c && g.add(c)); return g; };
// parafusos sextavados em pontos dados (InstancedMesh fechado de parts.bolts), cabeça para +y
function boltsAt(pts, r, m) {
  const im = bolts(pts.length, r, 0, m), M4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  pts.forEach((p, i) => { im.getMatrixAt(i, M4); const s = new THREE.Vector3(); const v = new THREE.Vector3(); M4.decompose(v, q, s); M4.compose(new THREE.Vector3(...p), q, s); im.setMatrixAt(i, M4); });
  im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.computeBoundingBox?.();
  return im;
}
function label(text, w, h, bg, fg, font = 0.36, res = 256) {
  const cv = document.createElement('canvas'); cv.width = res; cv.height = Math.max(32, Math.round(res * h / w)); const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = fg; x.font = `700 ${Math.round(cv.height * font)}px Montserrat, Inter, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle'; text.split('\n').forEach((l, i, a) => x.fillText(l, cv.width / 2, cv.height * (i + 0.5) / a.length + 1));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), K.realize(new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 })));
  m.userData.noEdges = true; m.userData.open = true;   // etiqueta: plano, não sólido
  return m;
}
// material próprio (animado por referência: o raio-X anexa o plano no lugar, sem clonar)
const own = (o) => K.realize(new THREE.MeshStandardMaterial(o));

function mats(tex) {
  const L = lib(tex);
  return {
    gray: L.paint(0x8f989f), teal: L.paint(0x01435d), dark: L.paint(0x2b3137), skid: L.paint(0x23282d), red: L.paint(0xb3201b),
    yellow: L.paint(0xd8a417), cabinet: L.paint(0xb9c0c5), galv: L.galv(), inox: L.inox(), rubber: L.rubber(),
    blanket: K.mat(0xc9c4b4, { rough: 0.85, metal: 0.05 }),                                   // manta térmica do coletor (tecido de sílica)
    exhaust: K.mat(0x6f655c, { rough: 0.5, metal: 0.8 }), chrome: K.mat(0xd8dde2, { rough: 0.12, metal: 0.95 }),
    copper: K.mat(0xb87333, { rough: 0.35, metal: 0.85 }), alu: K.mat(0xb8bec4, { rough: 0.3, metal: 0.85 }),
    black: K.mat(0x16191c, { rough: 0.55, metal: 0.2 }), plate: K.mat(0xc9cdd0, { tri: 'sheet', rough: 0.4, metal: 0.7, aS: 0.2 }),
    breaker: K.mat(0x2c3238, { rough: 0.5, metal: 0.15 }), white: K.mat(0xe4e7e9, { rough: 0.45 }), orange: K.mat(0xe2701c, { rough: 0.45, metal: 0.1 }),
    wood: K.mat(0x8a6a48, { rough: 0.8 }), mat: K.mat(0x1c1f22, { rough: 0.95 }), screen: K.mat(0x0b2a33, { rough: 0.2, emissive: 0x1d6f80, ei: 0.6 }),
  };
}

// contorno ciano de uma peça (fora do portão de sólidos e do "nada do nada": é desenho técnico, aceso pela vista explodida)
function contourOf(part) {
  const c = K.edgesOf(part, K.wireMat(NEON, 1.6, 0), 28);
  if (!c) return null;
  c.userData.fx = true; c.userData.open = true; c.userData.noEdges = true; c.renderOrder = 5; c.visible = false;
  part.add(c); part.userData.contour = c; return c;
}

// ============================ grupo gerador auxiliar (1.2) ============================
export function auxGenerator(tex = {}) {
  const M = mats(tex), G = GENSET, group = new THREE.Group(); group.name = 'grupo-gerador';
  const vib = new THREE.Group(); vib.name = 'gerador-coxins'; group.add(vib);   // tudo o que vibra sobre os coxins
  const parts = {}, base0 = {}, dirs = {};
  const part = (name, g, at, dir, parent = vib) => { g.name = name; g.position.set(...at); parent.add(g); parts[name] = g; base0[name] = g.position.clone(); dirs[name] = new THREE.Vector3(...dir); return g; };

  // ---- base (fixa): longarinas do skid, travessas, coxins de borracha e cárter ----
  const base = grp(null);
  [-0.36, 0.36].forEach(z => { base.add(P(rb(3.9, 0.16, 0.08, 0.01, M.skid), -0.35, 0.08, z)); base.add(P(K.box(3.86, 0.012, 0.1, M.skid), -0.35, 0.166, z)); });
  [-2.2, -0.9, 0.4, 1.5].forEach(x => base.add(P(K.box(0.08, 0.1, 0.64, M.skid), x, 0.06, 0)));
  const MOUNT_X = [-1.6, -0.2, 0.7, 1.3];
  MOUNT_X.forEach(x => [-0.36, 0.36].forEach(z => { base.add(P(K.cyl(0.055, 0.065, 0.07, M.rubber, 16), x, 0.207, z)); base.add(P(K.cyl(0.07, 0.07, 0.012, M.galv, 16), x, 0.178, z)); }));
  base.add(P(rb(2.0, 0.26, 0.56, 0.03, M.dark), -0.85, 0.37, 0));                                   // cárter
  base.add(P(boltsAt([[-1.75, 0, -0.3], [-1.25, 0, -0.3], [-0.75, 0, -0.3], [-0.25, 0, -0.3], [0.05, 0, -0.3]].map(([x, , z]) => [x, 0.5, z]), 0.01, M.galv), 0, 0, 0));
  base.add(P(cz(0.02, 0.05, M.galv, 12), -1.6, 0.3, -0.29));                                      // bujão de dreno
  part('base', base, [0, 0, 0], [0, 0, 0], group);

  // ---- bloco: cárter superior, bloco dos cilindros, nervuras, tampa da distribuição, polia, carcaça do volante, pés ----
  const bloco = grp(null);
  bloco.add(P(rb(2.2, 0.35, 0.82, 0.03, M.gray), -0.85, 0.675, 0));                               // carcaça do virabrequim (0,5–0,85)
  bloco.add(P(rb(2.2, 0.35, 0.66, 0.025, M.gray), -0.85, 1.025, 0));                              // bloco dos cilindros (0,85–1,2)
  for (let i = 0; i <= 6; i++) [-1, 1].forEach(s => bloco.add(P(K.box(0.03, 0.3, 0.03, M.gray), -1.87 + i * 0.34, 1.02, s * 0.335)));   // nervuras entre cilindros
  bloco.add(P(rb(0.1, 0.62, 0.72, 0.02, M.gray), -2.0, 0.86, 0));                                  // tampa da distribuição
  const pulley = grp('polia', cx(0.16, 0.06, M.black, 28), P(cx(0.11, 0.07, M.galv, 24), -0.01, 0, 0), P(cx(0.03, 0.09, M.chrome, 12), -0.02, 0, 0));
  for (let k = 0; k < 4; k++) { const sp = P(K.box(0.02, 0.24, 0.025, M.galv), -0.035, 0, 0); sp.rotation.x = k * Math.PI / 4; pulley.add(sp); }
  pulley.position.set(-2.1, 0.72, 0); bloco.add(pulley);
  bloco.add(P(cx(0.48, 0.2, M.gray, 40), 0.35, 0.86, 0));                                          // carcaça do volante (sino)
  const ring = boltsAt(Array.from({ length: 10 }, (_, k) => { const a = (k + 0.5) / 10 * Math.PI * 2; return [Math.cos(a) * 0.44, 0, Math.sin(a) * 0.44]; }), 0.012, M.galv);
  ring.rotation.z = Math.PI / 2; bloco.add(P(ring, 0.25, 0.86, 0));                                // parafusos do sino na face dianteira (cabeças para −x)
  [-1.6, -0.2].forEach(x => [-1, 1].forEach(s => bloco.add(P(K.box(0.14, 0.26, 0.08, M.gray), x, 0.37, s * 0.36))));   // pés do motor sobre os coxins
  // bombordo (lado das câmeras, rente: os mecânicos se debruçam aqui): bomba injetora baixa, vareta de óleo e tubos finos
  bloco.add(P(rb(0.9, 0.16, 0.1, 0.02, M.dark), -1.0, 0.95, -0.38));
  for (let i = 0; i < 6; i++) bloco.add(P(hoseAlong([[-1.4 + i * 0.16, 1.03, -0.4], [-1.4 + i * 0.16, 1.12, -0.37], [G.cyl[i] - 0.06, 1.22, -0.33]], 0.005, M.chrome), 0, 0, 0));   // linhas de injeção
  bloco.add(P(K.cyl(0.006, 0.006, 0.42, M.yellow, 8), -0.3, 0.98, -0.42), P(K.cyl(0.018, 0.018, 0.03, M.yellow, 12), -0.3, 1.2, -0.42));   // vareta de óleo
  bloco.add(P(label('MOTOR AUXILIAR 6L', 0.4, 0.07, '#01435d', '#ffffff', 0.5, 512), -0.85, 0.7, -0.4105)); bloco.children.at(-1).rotation.y = Math.PI;
  part('bloco', bloco, [0, 0, 0], [0, 0.28, 0]);

  // ---- cabeçotes, um por cilindro, com parafusos fora da tampa ----
  for (let k = 0; k < 6; k++) {
    const h = grp(null, rb(0.32, 0.16, 0.62, 0.012, M.gray));
    h.add(boltsAt([[-0.1, 0.08, -0.27], [0.1, 0.08, -0.27], [-0.1, 0.08, 0.27], [0.1, 0.08, 0.27]], 0.011, M.galv));
    h.add(P(cz(0.035, 0.05, M.gray, 16), 0, -0.01, 0.31));                                         // ressalto da saída de escape
    part(`cabecote-${k + 1}`, h, [G.cyl[k], 1.28, 0], [(k - 2.5) * 0.05, 0.73, 0]);
  }

  // ---- tampas de válvulas (teal da marca): origem no centro, parafuso central de fixação no topo ----
  const coverSet = [];
  for (let k = 0; k < 6; k++) {
    const C = G.cover, c = grp(null, rb(C.w, C.h, C.d, 0.022, M.teal));
    [-0.09, 0.09].forEach(z => c.add(P(rb(C.w - 0.06, 0.012, 0.02, 0.005, M.teal), 0, C.h / 2 + 0.006, z)));   // nervuras
    c.add(P(rb(C.w + 0.012, 0.012, C.d + 0.012, 0.005, M.black), 0, -C.h / 2 + 0.006, 0));           // junta de borracha
    if (k === 0) c.add(P(K.cyl(0.026, 0.026, 0.022, M.yellow, 16), 0, C.h / 2 + 0.011, 0.14));       // bocal de óleo
    const bolt = grp('parafuso-tampa', bolts(1, G.bolt.r, 0, M.galv)); bolt.position.set(G.bolt.dx, C.h / 2, 0); c.add(bolt);
    const cp = coverPath(k, 0);
    part(`tampa-valvulas-${k + 1}`, c, cp.pos, [0, 0, 0]);
    coverSet.push({ group: c, bolt, boltTop: new THREE.Vector3(G.bolt.dx, G.bolt.top - C.y, 0) });
  }

  // ---- turbocompressor (frente, alto, boreste) com saída de escape isolada e filtro de ar ----
  const turbo = grp(null);
  const snail = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.055, 12, 28), M.exhaust); snail.castShadow = true; turbo.add(snail);   // carcaça da turbina
  turbo.add(P(cz(0.07, 0.08, M.exhaust, 20), 0, 0, 0));
  turbo.add(P(cz(0.05, 0.08, M.galv, 18), 0, 0, -0.08));                                           // mancal central
  const comp = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.045, 12, 28), M.alu); comp.position.z = -0.16; comp.castShadow = true; turbo.add(comp);
  turbo.add(P(cz(0.06, 0.06, M.alu, 18), 0, 0, -0.16));
  turbo.add(P(K.cyl(0.075, 0.075, 0.26, M.blanket, 20), 0, 0.2, 0.0), P(K.cyl(0.08, 0.08, 0.02, M.galv, 20), 0, 0.335, 0));   // saída de escape com manta
  turbo.add(P(cx(0.1, 0.22, M.black, 24), 0.0, 0.0, -0.32), P(cx(0.104, 0.02, M.galv, 24), -0.1, 0, -0.32), P(cx(0.104, 0.02, M.galv, 24), 0.1, 0, -0.32));   // filtro de ar
  turbo.add(P(hoseAlong([[0, 0, -0.2], [0, 0, -0.25], [0, 0, -0.3]], 0.04, M.rubber), 0, 0, 0));
  part('turbo', turbo, [-2.12, 1.45, 0.42], [0, 0.3, 0.25]);

  // ---- coletor de escape a boreste: tubo com manta térmica e seis ramais flangeados até os cabeçotes ----
  const col = grp(null);
  col.add(P(cx(0.095, 2.0, M.blanket, 28), 0.85, 0, 0));                                            // centro em x −0,85 (relativo)
  for (let k = 0; k < 6; k++) { const x = G.cyl[k] + 1.7; col.add(P(cz(0.04, 0.1, M.exhaust, 16), x, 0.02, -0.12)); col.add(P(cz(0.055, 0.012, M.exhaust, 16), x, 0.02, -0.165)); }
  [-1.0, 0.0, 1.0].forEach(x => col.add(P(cx(0.1, 0.03, M.galv, 28), 0.85 + x, 0, 0)));              // cintas da manta
  col.add(P(hoseAlong([[-0.15, 0, 0], [-0.3, 0.05, -0.01], [-0.4, 0.15, 0.0]], 0.07, M.exhaust), 0, 0, 0));   // curva até a turbina
  part('coletor', col, [-1.7, 1.26, 0.44], [0, 0.3, 0.25]);

  // ---- filtros (baixos, a boreste): óleo (cartucho rosqueado) e combustível (com copo decantador) ----
  const fo = grp(null, P(K.box(0.08, 0.08, 0.06, M.gray), 0, 0.07, -0.05), K.lathe([[0, -0.11], [0.058, -0.11], [0.065, -0.095], [0.065, 0.06], [0.05, 0.075], [0, 0.075]], M.orange, 28));
  [-0.06, -0.02, 0.02].forEach(y => fo.add(P(new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.004, 6, 28), M.orange).rotateX(Math.PI / 2), 0, y, 0)));
  part('filtro-oleo', fo, [-0.9, 0.62, 0.5], [0, 0.15, 0.3]);
  const fc = grp(null, P(K.box(0.07, 0.07, 0.05, M.gray), 0, 0.08, -0.04), K.lathe([[0, -0.03], [0.045, -0.03], [0.048, 0.07], [0, 0.07]], M.white, 24));
  fc.add(K.lathe([[0, -0.12], [0.03, -0.11], [0.042, -0.06], [0.042, -0.03], [0, -0.03]], M.alu, 24));
  part('filtro-combustivel', fc, [-1.5, 0.66, 0.48], [0, 0.15, 0.3]);

  // ---- tubulação a boreste: água de arrefecimento (teal) e combustível (fino, cobre) com abraçadeiras ----
  const tub = grp(null);
  tub.add(hoseAlong([[-2.02, 0.92, 0.3], [-1.95, 1.0, 0.46], [-1.6, 1.02, 0.47], [0.0, 1.02, 0.47], [0.18, 0.98, 0.42], [0.24, 0.9, 0.34]], 0.028, M.teal));
  tub.add(hoseAlong([[-1.5, 0.74, 0.47], [-1.4, 0.86, 0.47], [-0.4, 0.88, 0.47], [-0.25, 0.95, 0.4], [-0.2, 0.98, 0.34]], 0.009, M.copper));
  [-1.4, -0.8, -0.2].forEach(x => tub.add(P(K.box(0.03, 0.09, 0.04, M.galv), x, 0.97, 0.45)));
  part('tubulacao', tub, [0, 0, 0], [0, 0.1, 0.3]);

  // ---- alternador (teal): carcaça aletada, caixa de bornes com lâmpada de marcha, tampa ventilada, pés ----
  const alt = grp(null, cx(0.45, 1.1, M.teal, 48));
  for (let k = 0; k < 9; k++) alt.add(P(cx(0.47, 0.025, M.teal, 48), -0.48 + k * 0.12, 0, 0));
  alt.add(P(cx(0.4, 0.06, M.dark, 40), 0.58, 0, 0));
  for (let k = 0; k < 8; k++) { const l = P(K.box(0.02, 0.05, 0.5, M.black), 0.615, -0.2 + k * 0.057, 0); alt.add(l); }   // venezianas da tampa
  const fan = grp('ventoinha'); for (let k = 0; k < 6; k++) { const b = P(K.box(0.012, 0.3, 0.06, M.galv), 0, 0.15, 0); const arm = grp(null, b); arm.rotation.x = k * Math.PI / 3; fan.add(arm); }
  fan.add(cx(0.05, 0.03, M.galv, 16)); fan.position.set(0.635, 0, 0); alt.add(fan);
  alt.add(P(rb(0.36, 0.22, 0.32, 0.02, M.teal), 0.05, 0.53, 0));                                   // caixa de bornes
  const runMat = own({ color: 0x1a3a1a, roughness: 0.3, emissive: 0x8fc347, emissiveIntensity: 0 });
  const lamp = P(new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), runMat), 0.1, 0.55, -0.165); alt.add(lamp);
  alt.add(P(label('GERADOR AUX.\n450 kVA', 0.24, 0.1, '#ffffff', '#01435d', 0.32), -0.06, 0.53, -0.1605)); alt.children.at(-1).rotation.y = Math.PI;
  [0.7 - 1.0, 1.3 - 1.0].forEach(x => [-1, 1].forEach(s => alt.add(P(K.box(0.12, 0.36, 0.1, M.teal), x, -0.44, s * 0.36))));   // pés até os coxins (0,24–0,60)
  part('alternador', alt, [1.0, 0.86, 0], [0.7, 0, 0]);

  // ---- bancada a boreste com manta de borracha (fixa) ----
  const B = G.bench, bx = (B.x[0] + B.x[1]) / 2, bz = (B.z[0] + B.z[1]) / 2, bw = B.x[1] - B.x[0], bd = B.z[1] - B.z[0];
  const bench = grp('bancada', P(rb(bw, 0.04, bd, 0.008, M.wood), bx, B.top - 0.02, bz), P(K.box(bw - 0.06, 0.03, bd - 0.06, M.dark), bx, 0.25, bz));
  [B.x[0] + 0.05, B.x[1] - 0.05].forEach(x => [B.z[0] + 0.05, B.z[1] - 0.05].forEach(z => bench.add(P(K.box(0.05, B.top - 0.04, 0.05, M.dark), x, (B.top - 0.04) / 2, z))));
  const manta = P(K.box(bw - 0.06, B.mat, bd - 0.06, M.mat), bx, B.top + B.mat / 2, bz); manta.name = 'manta'; bench.add(manta);
  group.add(bench);

  // contornos (depois de tudo montado, cada um no espaço da própria peça)
  group.updateMatrixWorld(true);
  const NAMES = Object.keys(parts), contours = {};
  for (const n of NAMES) if (n !== 'base') contours[n] = contourOf(parts[n]);
  // equipamento acompanhado pelo portão "nada do nada": tampas voam até a bancada (pico 8,9 m/s → vmax 10); as demais deslizam
  // (cabeçotes no pico 4,6 m/s → vmax 5)
  for (const n of NAMES) if (n !== 'base') { parts[n].userData.prop = n; parts[n].userData.vmax = n.startsWith('tampa') ? 10 : 5; }

  const runParts = { pulley, fan, lamp: runMat };
  function pose(prog = {}) {
    for (const n of NAMES) {
      if (n === 'base') continue;
      const u = prog[n] ?? 0, o = parts[n];
      if (n.startsWith('tampa-valvulas-')) { const k = +n.slice(15) - 1, c = coverPath(k, u); o.position.set(...c.pos); o.rotation.set(c.tilt, 0, 0); }
      else o.position.copy(base0[n]).addScaledVector(dirs[n], u);
      const c = contours[n]; if (c) { c.material.opacity = 0.85 * u; c.visible = u > 0; }
    }
  }
  const setExplode = (u) => pose(Object.fromEntries(NAMES.map(n => [n, n === 'base' ? 0 : u])));
  // marcha lenta: os coxins deixam o conjunto tremer ~1,5 mm; polia e ventoinha giram; a lâmpada de marcha acende
  function setRun(u, t = 0) {
    vib.position.set(Math.sin(t * 2 * Math.PI * 23) * 0.0012 * u, Math.sin(t * 2 * Math.PI * 31 + 1) * 0.0015 * u, Math.sin(t * 2 * Math.PI * 27 + 2) * 0.001 * u);
    pulley.rotation.x = -t * 45 * u; fan.rotation.x = -t * 45 * u;
    runMat.emissiveIntensity = 2.2 * u;
  }
  setExplode(0); setRun(0, 0);
  return { group, parts: NAMES, setExplode, setRun, pose, coverSet, contours, runParts };
}

// ============================ quadro elétrico de três armários (1.3) ============================
// paleta "ironbow" da câmera térmica: frio (azul-violeta) → quente (laranja → branco)
const IRON = [[0.0, 0x10002a], [0.2, 0x4b0f8f], [0.4, 0xb0207a], [0.6, 0xe0532a], [0.8, 0xf6a313], [1.0, 0xfff6c8]];
function ironbow(v) {
  const c = new THREE.Color();
  for (let i = 1; i < IRON.length; i++) if (v <= IRON[i][0]) { const k = (v - IRON[i - 1][0]) / (IRON[i][0] - IRON[i - 1][0]); return c.set(IRON[i - 1][1]).lerp(new THREE.Color(IRON[i][1]), k); }
  return c.set(IRON[IRON.length - 1][1]);
}
export function switchboard(tex = {}) {
  const M = mats(tex), Bd = BOARD, g = new THREE.Group(); g.name = 'quadro-eletrico';
  const { n: N, W, H, D } = Bd, xs = Bd.xs, doors = [], handles = [], paths = [];
  for (let i = 0; i < N; i++) {
    const x = xs(i);
    g.add(P(K.box(W, 0.1, D, M.black), x, 0.05, 0));                                               // soleira
    g.add(P(K.box(W, 0.04, D, M.cabinet), x, H + 0.08, 0));                                        // teto do armário
    g.add(P(K.box(W, H, 0.03, M.cabinet), x, H / 2 + 0.1, D / 2 - 0.015));                         // fundo
    g.add(P(K.box(0.03, H, D, M.cabinet), x - W / 2 + 0.015, H / 2 + 0.1, 0));                     // lateral esquerda
    g.add(P(K.box(W - 0.08, H - 0.3, 0.02, M.plate), x, H / 2 + 0.1, Bd.plate + 0.01));             // placa de montagem
    [0.3, H - 0.05].forEach(y => g.add(P(K.box(W - 0.06, 0.03, 0.03, M.cabinet), x, y, -D / 2 + 0.015)));   // travessas do vão da porta
  }
  g.add(P(K.box(0.03, H, D, M.cabinet), xs(N - 1) + W / 2 - 0.015, H / 2 + 0.1, 0));                // lateral direita
  // disjuntores (posições de choreo.BOARD.breakers): geral (ACB) no armário 1, caixas moldadas nos outros dois
  const brk = Bd.breakers;
  brk.forEach((b, j) => {
    const [x, y, z] = b.pos;
    if (b.cab === 0) {
      g.add(P(rb(0.56, 0.46, 0.13, 0.015, M.breaker), x, y, Bd.plate - 0.065));
      g.add(P(rb(0.14, 0.05, 0.05, 0.01, M.black), x, y - 0.15, z - 0.02), P(K.box(0.2, 0.09, 0.006, M.screen), x + 0.12, y + 0.13, z - 0.003));
      g.add(P(label('ACB 1600 A', 0.18, 0.04, '#2c3238', '#ffffff', 0.6), x - 0.12, y + 0.14, z - 0.002)); g.children.at(-1).rotation.y = Math.PI;
    } else {
      g.add(P(rb(0.14, 0.22, 0.07, 0.01, M.breaker), x, y, Bd.plate - 0.035));
      g.add(P(K.box(0.03, 0.05, 0.03, j === Bd.hot ? M.red : M.white), x, y + 0.02, z - 0.015));   // alavanca
    }
  });
  // aba de bloqueio (amarela, com furo) no disjuntor quente: o cadeado passa por ela
  const hotP = brk[Bd.hot].pos, lockAt = Bd.lockAt;
  const tabY = lockAt[1] - 0.007, x0 = hotP[0] - 0.045, x1 = hotP[0] + 0.004;
  g.add(P(rb(0.06, 0.085, 0.02, 0.006, M.yellow), hotP[0] - 0.01, lockAt[1] + 0.03, hotP[2] - 0.006));       // garra sobre a alavanca
  g.add(P(K.box(0.012, 0.006, 0.05, M.yellow), x0 + 0.006, tabY, (hotP[2] + lockAt[2]) / 2 - 0.004));             // haste até a frente
  g.add(P(K.box(x1 - x0, 0.006, 0.026, M.yellow), (x0 + x1) / 2, tabY, lockAt[2]));                                 // aba (o furo fica em x − 0,016)
  const lockPoint = new THREE.Object3D(); lockPoint.name = 'olhal-loto'; lockPoint.position.set(...lockAt); g.add(lockPoint);
  // barramentos de cobre no alto (à vista com as portas abertas) e eletrocalha acima do quadro
  [0, 1, 2].forEach(k => g.add(P(K.box(W * N - 0.1, 0.04, 0.012, M.copper), 0, H - 0.08 - k * 0.06, Bd.plate - 0.03)));
  [-0.25, 0.25].forEach(z => g.add(P(K.box(W * N, 0.06, 0.02, M.galv), 0, H + 0.6, z)));
  for (let x = -1.3; x <= 1.3; x += 0.26) g.add(P(K.box(0.03, 0.02, 0.5, M.galv), x, H + 0.57, 0));
  [-0.12, 0, 0.12].forEach(z => g.add(P(cx(0.032, W * N, M.black, 10), 0, H + 0.64, z)));
  [-0.9, 0, 0.9].forEach(x => g.add(P(K.cyl(0.045, 0.045, 0.5, M.black, 10), x, H + 0.35, 0.1)));
  // caminhos de luz: do barramento a cada fileira de disjuntores (um por armário, acendem quando a porta passa de 1 rad)
  for (let i = 0; i < N; i++) { const x = xs(i); paths.push([[x - 0.32, H - 0.1, Bd.plate - 0.05], [x - 0.32, 0.45, Bd.plate - 0.05], [x + 0.3, 0.45, Bd.plate - 0.05]]); }
  // portas: dobradiça na aresta esquerda (vista de frente), abrem para −z; puxador do lado direito
  const [hx, hy, ho] = Bd.handle;
  for (let i = 0; i < N; i++) {
    const hinge = new THREE.Group(); hinge.name = `porta-${i + 1}`; hinge.position.set(xs(i) - W / 2, hy, Bd.face);
    const dw = W - 0.012, door = P(rb(dw, H - 0.04, 0.026, 0.006, M.cabinet), dw / 2 + 0.004, 0.0, 0); hinge.add(door);
    for (let k = 0; k < 6; k++) hinge.add(P(K.box(0.3, 0.012, 0.01, M.black), dw / 2, -0.75 + k * 0.035, -0.016));   // veneziana
    [-0.85, 0.85].forEach(y => hinge.add(P(K.cyl(0.008, 0.008, 0.09, M.chrome, 10), 0, y, -0.004)));   // dobradiças
    const handle = grp(`puxador-${i + 1}`, P(rb(0.022, 0.15, 0.018, 0.006, M.black), 0, 0, 0));
    [-0.06, 0.06].forEach(y => handle.add(P(K.box(0.014, 0.014, 0.024, M.black), 0, y, 0.016)));
    handle.position.set(hx, 0, -ho); hinge.add(handle);
    const tag = label(`QE-${i + 1}`, 0.2, 0.07, '#01435d', '#ffffff', 0.55); tag.position.set(dw / 2, 0.8, -0.0135); tag.rotation.y = Math.PI; hinge.add(tag);
    const warn = label('⚡ 440 V', 0.18, 0.08, '#ffd21a', '#111111', 0.5); warn.position.set(dw / 2, 0.6, -0.0135); warn.rotation.y = Math.PI; hinge.add(warn);
    if (i === 0) hinge.add(P(cz(0.05, 0.02, M.white, 24), dw / 2 - 0.15, 0.25, -0.02), P(cz(0.05, 0.02, M.white, 24), dw / 2 + 0.15, 0.25, -0.02));   // voltímetro e amperímetro
    g.add(hinge); doors.push(hinge); handles.push(handle);
  }
  // camada térmica: placas sobre a face de cada disjuntor, cor da paleta ironbow pela temperatura; escala 0 até a varredura
  const temps = brk.map((b, j) => j === Bd.hot ? 1.0 : b.cab === 0 ? 0.62 : 0.18 + 0.32 * ((j * 37) % 11) / 10);
  const thermalMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const thermal = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.004), thermalMat, brk.length); thermal.name = 'camada-termica';
  thermal.userData.fx = true; thermal.userData.open = true; thermal.userData.noEdges = true; thermal.renderOrder = 5; thermal.frustumCulled = false;
  brk.forEach((b, j) => thermal.setColorAt(j, ironbow(temps[j])));
  g.add(thermal);
  const M4 = new THREE.Matrix4(), Q0 = new THREE.Quaternion(), V0 = new THREE.Vector3(), S0 = new THREE.Vector3();
  let nRevealed = 0;
  function setThermal(u) {
    const R = Array.isArray(u) ? u : brk.map((_, j) => K.clamp01(u * brk.length - j));
    nRevealed = 0;
    brk.forEach((b, j) => {
      const r = R[j] ?? 0, [w, h] = b.cab === 0 ? [0.56, 0.46] : [0.14, 0.22];
      if (r > 0) nRevealed++;
      V0.set(b.pos[0], b.pos[1], b.pos[2] - 0.004); S0.set(w * r + 1e-5, h * r + 1e-5, r + 1e-5);
      M4.compose(V0, Q0, S0); thermal.setMatrixAt(j, M4);
    });
    thermal.instanceMatrix.needsUpdate = true; thermal.visible = nRevealed > 0;
  }
  // LOTO: brilho laranja no olhal quando o cadeado fecha
  const glow = fx.glowSprite(ACCENT, 0.45); glow.group.position.set(lockAt[0], lockAt[1] - 0.04, lockAt[2] - 0.05); g.add(glow.group);
  let glowU = 0;
  const setLock = (u) => { glowU = K.clamp01(u); glow.update(glowU); };
  const setDoor = (u) => doors.forEach((d, i) => { const v = Array.isArray(u) ? (u[i] ?? 0) : u; d.rotation.y = Bd.open * v; });
  setDoor(0); setThermal(0); setLock(0);
  return { group: g, doors, handles, paths, setDoor, setThermal, setLock, revealed: () => nRevealed, lockGlow: () => glowU, breakers: brk.length, lockPoint };
}

// ============================ ferramentas ============================
// chave de impacto a bateria: origem na ponta do soquete, cano para +y, punho e bateria para −z (choreo.WRENCH.grip)
export function impactWrench(tex = {}) {
  const M = mats(tex), g = new THREE.Group(); g.name = 'chave-impacto'; g.userData.prop = 'chave-impacto'; g.userData.vmax = 12;
  const sock = grp('soquete', P(K.cyl(0.013, 0.013, 0.05, M.chrome, 6), 0, 0.025, 0), P(K.cyl(0.009, 0.009, 0.015, M.chrome, 12), 0, 0.055, 0)); g.add(sock);
  g.add(P(K.cyl(0.028, 0.032, 0.07, M.black, 20), 0, 0.095, 0), P(K.cyl(0.034, 0.034, 0.11, M.orange, 20), 0, 0.185, 0), P(K.cyl(0.03, 0.03, 0.02, M.black, 20), 0, 0.25, 0));
  g.add(P(rb(0.034, 0.042, 0.13, 0.012, M.black), WRENCH.grip[0], WRENCH.grip[1], WRENCH.grip[2] + 0.01));   // punho (pistola)
  g.add(P(rb(0.016, 0.022, 0.03, 0.005, M.dark), 0, WRENCH.grip[1] - 0.025, -0.05));                         // gatilho
  g.add(P(rb(0.075, 0.06, 0.085, 0.01, M.dark), 0, WRENCH.grip[1] - 0.012, -0.2), P(rb(0.077, 0.012, 0.087, 0.004, M.orange), 0, WRENCH.grip[1] - 0.04, -0.2));   // bateria
  return { group: g, socket: sock };
}
// caixa de ferramentas sanfonada: origem na pega da alça (no piso, a alça fica a GENSET.boxH); eixo longo em z
export function toolbox(tex = {}) {
  const M = mats(tex), g = new THREE.Group(); g.name = 'caixa-ferramentas'; g.userData.prop = 'caixa-ferramentas'; g.userData.vmax = 12;
  const H = GENSET.boxH, bh = 0.3;
  g.add(P(rb(0.25, bh, 0.5, 0.02, M.red), 0, -H + bh / 2, 0), P(rb(0.255, 0.035, 0.505, 0.01, M.red), 0, -H + bh + 0.015, 0));
  g.add(P(K.box(0.257, 0.012, 0.48, M.black), 0, -H + bh * 0.62, 0));                               // frisos das bandejas
  [-0.21, 0.21].forEach(z => g.add(P(K.box(0.03, 0.02, 0.03, M.galv), 0, -H + bh + 0.04, z), P(K.cyl(0.008, 0.008, H - bh - 0.05, M.chrome, 10), 0, -(H - bh - 0.05) / 2 - 0.0, z)));
  g.add(P(cz(0.014, 0.44, M.black, 14), 0, 0, 0));                                                    // pega da alça
  [-0.16, 0.16].forEach(z => g.add(P(K.box(0.05, 0.035, 0.02, M.galv), 0.0, -H + bh * 0.85, z - 0.0).translateX(0.128)));   // fechos
  return { group: g };
}
// câmera térmica de mão: origem na pega; lente para +z, tela para −z
export const CAM_LENS = [0, 0.075, 0.105];
export function irCamera(tex = {}) {
  const M = mats(tex), g = new THREE.Group(); g.name = 'camera-termica'; g.userData.prop = 'camera-termica'; g.userData.vmax = 12;
  g.add(P(rb(0.075, 0.085, 0.17, 0.015, M.dark), 0, 0.075, 0.02), P(rb(0.077, 0.02, 0.15, 0.006, M.yellow), 0, 0.12, 0.02));
  g.add(P(cz(0.024, 0.03, M.black, 20), CAM_LENS[0], CAM_LENS[1], CAM_LENS[2] - 0.012), P(cz(0.018, 0.004, M.screen, 20), CAM_LENS[0], CAM_LENS[1], CAM_LENS[2] + 0.004));
  g.add(P(K.box(0.06, 0.05, 0.004, M.screen), 0, 0.08, -0.067));                                      // tela
  g.add(P(rb(0.036, 0.1, 0.045, 0.012, M.black), 0, -0.01, -0.01));                                     // pega
  return { group: g, lens: new THREE.Vector3(...CAM_LENS) };
}
// cadeado de bloqueio com etiqueta "PERIGO — NÃO OPERE": origem no topo do arco
export function padlock(tex = {}) {
  const M = mats(tex), g = new THREE.Group(); g.name = 'cadeado-loto'; g.userData.prop = 'cadeado-loto'; g.userData.vmax = 12;
  const r = 0.016, arc = Array.from({ length: 9 }, (_, i) => { const a = Math.PI * i / 8; return [Math.cos(a) * r, -r + Math.sin(a) * r, 0]; });
  g.add(hoseAlong([[r, -0.045, 0], ...arc, [-r, -0.045, 0]], 0.0035, M.chrome));                   // arco (plano xy; a perna esquerda passa no furo)
  g.add(P(rb(0.048, 0.05, 0.024, 0.006, M.red), 0, -0.07, 0));
  g.add(P(hoseAlong([[0, -0.095, 0], [0.004, -0.12, -0.004], [0.008, -0.14, -0.004]], 0.0012, M.black), 0, 0, 0));
  const tag = label('PERIGO\nNÃO OPERE', 0.07, 0.12, '#c81e1e', '#ffffff', 0.3); tag.position.set(0.008, -0.205, -0.006); tag.rotation.y = Math.PI; g.add(tag);
  return { group: g };
}
