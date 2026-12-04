// systems.js — as cinco unidades da Task 11 (spec v2 §9.6, linhas 1.4 e 6.1–6.4), cada uma `(tex) → { group, …, status() }`:
//   hydraulicUnit      unidade hidráulica com ramal de flange cego de 8 parafusos M16 (porcas e marcas de tinta nomeadas), manômetro
//                      e bancada do cilindro; setBolts(torque[8], marca[8]), setPressure(p), setRod(r) → status { boltsDone, pressure }
//   fireMain           rede de incêndio: bombas, rede principal, prumada, estação de mangueira ativa (válvula angular com volante,
//                      carretel, mangueira que sai do carretel, esguicho), detector de teste, aspersores e extintores
//                      → status { pressure, mist, detector }
//   confinedTank       tanque em corte com reforços, boca de visita, escada vertical, tripé com guincho e linha de vida, painel de
//                      4 gases, ventilação forçada → status { checks } (0–4)
//   hvacUnit           unidade de tratamento de ar com porta de acesso, filtro velho e novo, ventilador e carrinho de manutenção
//                      → status { filterOut } (1 − ocupação da vaga do filtro, medida pela posição dos dois filtros)
//   automationConsole  console do passadiço (tela, teclado, cadeira) e a rede de sensores: eletrocalha, descidas e 8 sensores
//                      → status { sensorsLit }
// Coordenadas: cada unidade no seu referencial (origem no piso da unidade); as constantes da coreografia (choreo.js) estão no
// referencial do navio e são convertidas aqui. Todas as malhas são fechadas (sem PlaneGeometry/TubeGeometry abertas): rótulos e
// telas são caixas finas; tubos são varreduras com tampas (parts.js). Efeitos de luz (fx.js) ficam marcados como efeito.
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roundedBox, catenary, hoseAlong, sweep, circle } from './parts.js';
import { HYD, nutOf, FIRE, TANK, AHU, HMI, HMI_KEY, SENSORS, TRAY } from './choreo.js';

const NEON = K.BRAND.neon, RED = 0xff2a1f, ICE = 0xe8f6ff;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- auxiliares de geometria (também usados por interior.js)
export const P = (o, x, y, z) => { o.position.set(x, y, z); return o; };
export const cx = (r, len, m, seg = 20) => { const c = K.cyl(r, r, len, m, seg); c.rotation.z = Math.PI / 2; return c; };   // cilindro ao longo de x
export const cz = (r, len, m, seg = 20) => { const c = K.cyl(r, r, len, m, seg); c.rotation.x = Math.PI / 2; return c; };   // cilindro ao longo de z
export const grp = (...ch) => { const g = new THREE.Group(); ch.forEach(c => c && g.add(c)); return g; };
const named = (o, n) => { o.name = n; return o; };
// cantos arredondados: troca cada vértice interno por dois pontos a r dele (a Catmull-Rom faz a curva)
export function fillet(pts, r = 0.25) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = new THREE.Vector3(...pts[i - 1]), p = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]);
    const u1 = p.clone().sub(a), u2 = b.clone().sub(p), l1 = u1.length(), l2 = u2.length(), rr = Math.min(r, l1 * 0.45, l2 * 0.45);
    u1.normalize(); u2.normalize();
    if (u1.dot(u2) > 0.999) { out.push(pts[i]); continue; }
    out.push(p.clone().addScaledVector(u1, -rr).toArray(), p.clone().addScaledVector(u2, rr).toArray());
  }
  out.push(pts[pts.length - 1]); return out;
}
// tubo fechado (tampas nas pontas) passando pela polilinha com cantos arredondados
export function pipe(pts, r, m, bend = 0.25) { const mesh = hoseAlong(fillet(pts, bend), r, m); mesh.userData.noEdges = true; return mesh; }
// cilindro entre dois pontos
export function rod(a, b, r, m, seg = 12) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
  const c = K.cyl(r, r, L, m, seg); c.position.copy(A).add(B).multiplyScalar(0.5);
  c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); return c;
}
// rótulo: caixa fina com a textura só na face da frente (+z)
export function label(text, w, h, bg, fg, font = 0.36, res = 256) {
  const cv = document.createElement('canvas'); cv.width = res; cv.height = Math.max(32, Math.round(res * h / w)); const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = fg; x.font = `700 ${Math.round(cv.height * font)}px Inter, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle'; text.split('\n').forEach((l, i, a) => x.fillText(l, cv.width / 2, cv.height * (i + 0.5) / a.length + 1));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const side = K.realize(new THREE.MeshStandardMaterial({ color: new THREE.Color(bg), roughness: 0.6 }));
  const face = K.realize(new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }));
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.003), [side, side, side, side, face, side]);
  m.userData.noEdges = true; return m;
}
// disco/anel por revolução (fechado): perfil [[r, y], ...] fechado sobre si
const lathe = (prof, m, seg = 32) => { const o = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg), m); o.castShadow = o.receiveShadow = true; return o; };
const ringProf = (ri, ro, h) => [[ri, 0], [ro, 0], [ro, h], [ri, h], [ri, 0]];
const discProf = (r, h, c = 0) => [[0, 0], [r - c, 0], [r, c], [r, h - c], [r - c, h], [0, h]];
const domeProf = (r, h, n = 8) => [[0, 0], [r, 0], ...Array.from({ length: n }, (_, i) => { const a = (i + 1) / n * Math.PI / 2; return [r * Math.cos(a), h * Math.sin(a)]; })];
const invSmooth = (f) => { f = Math.min(1, Math.max(0, f)); return 0.5 - Math.sin(Math.asin(1 - 2 * f) / 3); };   // inversa do smoothstep (fx.flowLine suaviza o preenchimento)

export function mats() {
  const em = (c, k = 0.12) => ({ emissive: c, ei: k });   // auto-iluminação leve: os sistemas leem no ambiente escurecido do raio-X
  return {
    floor: K.mat(0x3a4249, { tri: 'sheet', triScale: 3, rough: 0.55, metal: 0.6, aS: 0.4, nS: 0.6 }),
    frame: K.mat(0x22282d, { rough: 0.7, metal: 0.5 }),
    walk: K.mat(0xd8a417, { rough: 0.6, ...em(0xd8a417, 0.15) }),
    engine: K.mat(0xa9b1b8, { tri: 'painted', rough: 0.5, metal: 0.35, aS: 0.3, nS: 0.3, ...em(0x6d7a86) }),
    engineDark: K.mat(0x2a2f35, { tri: 'painted', rough: 0.65, metal: 0.4, aS: 0.35 }),
    teal: K.mat(0x01435d, { tri: 'painted', rough: 0.45, metal: 0.35, aS: 0.25, nS: 0.25, ...em(0x0a6f8f, 0.2) }),
    exhaust: K.mat(0x7a6f66, { rough: 0.55, metal: 0.75 }),
    steel: K.mat(0x9aa4ae, { rough: 0.35, metal: 0.8 }),
    chrome: K.mat(0xd8dde2, { rough: 0.12, metal: 0.95 }),
    copper: K.mat(0xb87333, { rough: 0.35, metal: 0.85, ...em(0x8a4a1c, 0.25) }),
    brass: K.mat(0xc9a14a, { rough: 0.3, metal: 0.9, ...em(0x7a5a1c, 0.15) }),
    yellow: K.mat(0xd8a417, { tri: 'painted', rough: 0.55, metal: 0.3, aS: 0.3 }),
    white: K.mat(0xd9dde0, { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.2, ...em(0x8d969c) }),
    cabinet: K.mat(0x9aa3aa, { tri: 'painted', rough: 0.45, metal: 0.45, aS: 0.25, nS: 0.3, ...em(0x5f6a72) }),
    plate: K.mat(0xc9cdd0, { tri: 'sheet', rough: 0.4, metal: 0.7, aS: 0.2 }),
    breaker: K.mat(0x30363c, { rough: 0.5, metal: 0.2 }),
    hyd: K.mat(0x46607a, { tri: 'painted', rough: 0.5, metal: 0.4, aS: 0.3, ...em(0x2e4c66) }),
    alu: K.mat(0xb8bec4, { rough: 0.3, metal: 0.85 }),
    red: K.mat(0xb3201b, { tri: 'painted', rough: 0.45, metal: 0.35, aS: 0.25, ...em(0x7a0e0a, 0.3) }),
    hose: K.mat(0xc23a22, { rough: 0.75, metal: 0.05, ...em(0x6a1a0e, 0.2) }),
    tankWall: K.mat(0xbfc3c0, { tri: 'painted', rough: 0.6, metal: 0.3, aS: 0.45, nS: 0.5, ...em(0x6d726f, 0.1) }),
    sludge: K.mat(0x3b3125, { rough: 0.25, metal: 0.1 }),
    duct: K.mat(0xc7ccd0, { tri: 'sheet', triScale: 2, rough: 0.35, metal: 0.75, aS: 0.25, nS: 0.4, ...em(0x6d767c, 0.1) }),
    ahu: K.mat(0xcfd3d5, { tri: 'painted', rough: 0.5, metal: 0.35, aS: 0.2, ...em(0x7f878c) }),
    dark: K.mat(0x15191c, { rough: 0.6, metal: 0.3 }),
    rubber: K.mat(0x121314, { rough: 0.9 }),
    ventDuct: K.mat(0xe0b21a, { rough: 0.7, ...em(0xe0b21a, 0.15) }),
    paintMark: K.mat(0xffb31a, { rough: 0.5, emissive: 0xff9a00, ei: 0.35 }),
    filterDirty: K.mat(0x8c8070, { rough: 0.95 }),
    filterClean: K.mat(0xf2f0e8, { rough: 0.9, emissive: 0x8a8a84, ei: 0.15 }),
    cart: K.mat(0x1d5f8a, { tri: 'painted', rough: 0.5, metal: 0.4, aS: 0.3, ...em(0x0d3550, 0.15) }),
    glass: K.mat(0x8fb3c4, { rough: 0.1, metal: 0.2, opacity: 0.55 }),
    seat: K.mat(0x23292e, { rough: 0.85 }),
    neonM: K.mat(NEON, { rough: 0.3, emissive: NEON, ei: 2.2 }),
    redLed: K.mat(RED, { rough: 0.3, emissive: RED, ei: 2.0 }),
    lensOff: K.mat(0x2b3034, { rough: 0.25, metal: 0.2 }),
  };
}

// porca sextavada M16 com arruela, eixo z, face externa em z = 0 (o corpo fica em z > 0, na direção do flange)
function nutGeo(r = 0.0139, h = 0.015) {
  const hex = new THREE.CylinderGeometry(r, r, h, 6).rotateX(Math.PI / 2).translate(0, 0, h / 2);
  const wsh = new THREE.CylinderGeometry(r * 1.25, r * 1.25, 0.003, 18).rotateX(Math.PI / 2).translate(0, 0, h + 0.0015);
  return mergeGeometries([hex, wsh]);
}

// =================================================================== 1.4 unidade hidráulica
export function hydraulicUnit(tex = {}) {
  const M = mats(), g = new THREE.Group(); g.name = 'unidade-hidraulica';
  const at = HYD.at, Lc = (p) => [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
  // corpo da unidade (reservatório, motor e bomba em cima, filtro de retorno, bloco manifold com válvulas e manômetros)
  [-0.6, 0.6].forEach(x => [-0.38, 0.38].forEach(z => g.add(P(K.box(0.08, 0.1, 0.08, M.engineDark), x, 0.05, z))));
  g.add(P(roundedBox(1.4, 0.75, 0.9, 0.03, M.hyd), 0, 0.475, 0), P(roundedBox(1.44, 0.04, 0.94, 0.015, M.hyd), 0, 0.87, 0));
  g.add(P(K.box(0.08, 0.3, 0.02, M.dark), -0.4, 0.5, -0.46), P(K.box(0.05, 0.2, 0.01, K.mat(0xc98a1a, { rough: 0.2, emissive: 0xc98a1a, ei: 0.4 })), -0.4, 0.48, -0.47));
  const tag = label('UNIDADE\nHIDRÁULICA', 0.4, 0.18, '#01435d', '#ffffff'); tag.rotation.y = Math.PI; g.add(P(tag, 0.25, 0.55, -0.4535));
  g.add(P(cx(0.18, 0.5, M.teal, 24), -0.32, 1.1, 0.12), P(cx(0.14, 0.18, M.alu, 20), 0.02, 1.1, 0.12), P(roundedBox(0.2, 0.2, 0.2, 0.02, M.alu), 0.2, 1.1, 0.12));
  for (let k = 0; k < 10; k++) g.add(P(K.box(0.46, 0.022, 0.022, M.teal), -0.32, 1.1 + Math.cos(k * 0.628) * 0.18, 0.12 + Math.sin(k * 0.628) * 0.18));   // aletas do motor
  g.add(P(K.cyl(0.08, 0.08, 0.35, M.dark, 16), 0.52, 1.07, 0.28));
  g.add(P(roundedBox(0.52, 0.2, 0.28, 0.015, M.alu), 0.36, 1.0, -0.22));
  [0.18, 0.3, 0.42].forEach(x => { g.add(P(K.box(0.08, 0.07, 0.1, M.steel), x, 1.13, -0.22), P(K.cyl(0.04, 0.04, 0.12, M.dark, 12), x, 1.25, -0.22)); });
  [0.18, 0.36].forEach(x => { g.add(P(cz(0.05, 0.03, M.steel, 18), x, 1.0, -0.375), P(cz(0.042, 0.005, M.white, 18), x, 1.0, -0.392)); });
  // ramal de teste: tê no manifold, sobe e avança para bombordo até o par de flanges (flange de pescoço + flange cego)
  const C = Lc(HYD.c), R = HYD.R, FACE = HYD.face - at[2];                 // C = (0,55; 1,32; −0,81); face do flange cego em z = −0,792
  const spool = [[0.55, 1.0, -0.36], [0.55, 1.0, -0.5], [0.55, C[1], -0.5], [0.55, C[1], -0.705]];
  g.add(pipe(spool, 0.045, M.hyd, 0.08), P(cz(0.06, 0.04, M.hyd, 20), 0.55, 1.0, -0.38));
  const fl = new THREE.Group(); fl.name = 'flange'; fl.position.set(C[0], C[1], 0);
  const neck = lathe([[0.045, 0], [0.135, 0], [0.135, 0.022], [0.07, 0.022], [0.055, 0.05], [0.045, 0.05], [0.045, 0]], M.hyd, 40);
  neck.rotation.x = Math.PI / 2; neck.position.z = -0.748; fl.add(neck);                                   // flange de pescoço: face em −0,748 … −0,770
  const gasket = lathe(ringProf(0.05, 0.128, 0.003), M.rubber, 40); gasket.rotation.x = Math.PI / 2; gasket.position.z = -0.767; fl.add(gasket);
  const blind = lathe(discProf(0.135, 0.022, 0.003), M.hyd, 40); blind.rotation.x = Math.PI / 2; blind.position.z = -0.770; fl.add(blind);   // flange cego: −0,770 … −0,792
  g.add(fl);
  const NG = nutGeo(), nuts = [], marks = [], studs = [];
  for (let k = 0; k < 8; k++) {
    const p = Lc(nutOf(k)), a = Math.PI / 8 + k * Math.PI / 4;
    const stud = rod([p[0], p[1], -0.678], [p[0], p[1], -0.822], 0.0075, M.steel, 10); g.add(stud); studs.push(stud);
    const n = new THREE.Mesh(NG, M.steel); n.name = 'porca-' + k; n.position.set(p[0], p[1], -0.81); n.rotation.z = a; n.castShadow = true; g.add(n); nuts.push(n);
    const nb = new THREE.Mesh(NG, M.steel); nb.position.set(p[0], p[1], -0.68); nb.rotation.set(Math.PI, 0, a); g.add(nb);   // porca de trás
    // marca de tinta: atravessa a face da porca, desce a lateral e segue na face do flange (três trechos que crescem com m)
    const mk = new THREE.Group(); mk.name = 'marca-tinta-' + k; mk.position.set(C[0], C[1], 0); mk.rotation.z = a; g.add(mk);
    const seg = (n0) => { const s = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), M.paintMark); s.userData.reveal = true; s.userData.noEdges = true; s.visible = false; mk.add(s); return s; };
    marks.push({ g: mk, a: seg(), b: seg(), c: seg(), m: 0 });
  }
  // manômetro do ramal: tê para cima entre a unidade e o flange, mostrador virado para bombordo
  const G = Lc(HYD.gauge);
  g.add(pipe([[0.55, C[1], -0.62], [G[0], G[1] - 0.06, -0.62]], 0.012, M.steel, 0.02));
  const gauge = new THREE.Group(); gauge.name = 'manometro'; gauge.position.set(G[0], G[1], G[2]);
  gauge.add(P(cz(0.055, 0.035, M.steel, 28), 0, 0, 0.0), P(cz(0.048, 0.004, M.white, 28), 0, 0, -0.0185));
  for (let i = 0; i <= 8; i++) { const a = -2.3 + i * 4.6 / 8, tk = P(K.box(0.003, 0.009, 0.002, M.dark), Math.sin(-a) * 0.04, Math.cos(a) * 0.04, -0.021); tk.rotation.z = a; gauge.add(tk); }
  const needle = new THREE.Group(); needle.position.z = -0.022; needle.add(P(K.box(0.004, 0.036, 0.002, M.redLed), 0, 0.016, 0), P(cz(0.006, 0.004, M.dark, 12), 0, 0, 0)); gauge.add(needle);
  g.add(gauge);
  // bancada do cilindro: barra, haste cromada e bloco de carga que avança com a pressão
  const rig = new THREE.Group(); rig.position.set(1.9, 0, 0);
  [-0.4, 1.2].forEach(x => rig.add(P(K.box(0.14, 0.95, 0.4, M.engineDark), x, 0.475, 0)));
  rig.add(P(K.box(2.2, 0.08, 0.4, M.engineDark), 0.4, 0.04, 0));
  rig.add(P(cx(0.11, 1.0, M.hyd, 24), 0.1, 0.95, 0), P(cx(0.13, 0.06, M.steel, 24), -0.4, 0.95, 0), P(cx(0.13, 0.06, M.steel, 24), 0.6, 0.95, 0));
  const rodG = new THREE.Group(); rodG.add(P(cx(0.045, 1.0, M.chrome, 16), 0, 0, 0), P(roundedBox(0.3, 0.5, 0.45, 0.02, M.cabinet), 0.62, 0, 0), P(cx(0.07, 0.1, M.steel, 16), 0.45, 0, 0));
  rodG.position.set(0.6, 0.95, 0); rodG.userData.vmax = 3; rig.add(rodG); g.add(rig);
  const pPath = [[0.6, 1.0, -0.22], [0.9, 1.0, -0.22], [0.9, 1.25, -0.22], [1.55, 1.25, -0.22], [1.55, 1.05, -0.1], [1.6, 1.05, -0.05]];
  const tPath = [[0.6, 0.95, -0.3], [0.85, 0.95, -0.36], [0.85, 0.7, -0.36], [2.45, 0.7, -0.36], [2.45, 1.0, -0.14], [2.4, 1.05, -0.08]];
  g.add(pipe(pPath, 0.022, M.steel, 0.1), pipe(tPath, 0.022, M.steel, 0.1));

  let torque = Array(8).fill(0), pressure = 0;
  const W = 0.006, TH = 0.0015, R0 = R - 0.008;
  // trechos no referencial da marca (x = raio a partir do centro do flange, z = eixo do flange)
  const setMark = (o, m) => {
    o.m = m;
    const l1 = 0.022 * Math.min(1, m / 0.524), l2 = 0.018 * K.clamp01((m - 0.47) / 0.10), l3 = 0.018 * K.clamp01((m - 0.57) / 0.43);
    const put = (s, len, x, z, alongZ) => { s.visible = len > 1e-4; if (!s.visible) return; if (alongZ) { s.scale.set(TH, W, len); s.position.set(x, 0, z); } else { s.scale.set(len, W, TH); s.position.set(x, 0, z); } };
    put(o.a, l1, R0 + l1 / 2, -0.81 - TH / 2, false);
    put(o.b, l2, R + 0.014 + TH / 2, -0.81 + l2 / 2, true);
    put(o.c, l3, R + 0.016 + l3 / 2, FACE - TH / 2, false);
  };
  // ponta desenhada da marca (local da unidade): fim do trecho que está crescendo
  const markTip = (k) => {
    const o = marks[k], a = Math.PI / 8 + k * Math.PI / 4, m = o.m;
    const r = R0 + 0.042 * m, z = m < 0.47 ? -0.81 - TH : m < 0.57 ? K.lerp(-0.81 - TH, FACE - TH, (m - 0.47) / 0.10) : FACE - TH;
    return new THREE.Vector3(C[0] + r * Math.cos(a), C[1] + r * Math.sin(a), z);
  };
  return {
    group: g, nuts, marks, needle, rod: rodG, rodX0: 0.6, pPath, tPath, markTip, center: C,
    nutFace: (k) => new THREE.Vector3(nuts[k].position.x, nuts[k].position.y, -0.81),
    setBolts(tq, mk) { torque = tq.slice(); tq.forEach((v, k) => { nuts[k].rotation.z = Math.PI / 8 + k * Math.PI / 4 + 0.5 * v; }); mk.forEach((v, k) => setMark(marks[k], v)); },
    setPressure(p) { pressure = p; needle.rotation.z = 2.3 - 4.0 * p; },
    setRod(r) { rodG.position.x = 0.6 + 0.85 * r; },
    status: () => ({ boltsDone: torque.filter(v => v >= 1).length, pressure }),
  };
}

// =================================================================== 6.1 rede de incêndio
export function fireMain(tex = {}, o = {}) {
  const M = mats(), g = new THREE.Group(); g.name = 'rede-incendio';
  const F0 = (p) => [p[0], p[1] - 0.4, p[2]];                                // grupo no piso de corte (y = 0,4)
  const pumps = new THREE.Group(), main = new THREE.Group(), riserG = new THREE.Group(), deck = new THREE.Group(), station = new THREE.Group();
  const Z = 4.15, Y = 2.45;
  [-0.8, 0.8].forEach(z => {   // duas bombas verticais em linha (motor em cima)
    pumps.add(P(K.box(0.7, 0.1, 0.7, M.engineDark), 0, 0.05, z), P(K.cyl(0.24, 0.24, 0.5, M.red, 28), 0, 0.38, z), P(K.cyl(0.26, 0.26, 0.06, M.steel, 28), 0, 0.66, z));
    pumps.add(P(K.cyl(0.2, 0.2, 0.62, M.white, 28), 0, 1.0, z), P(K.cyl(0.21, 0.18, 0.12, M.dark, 28), 0, 1.37, z));
    for (let k = 0; k < 8; k++) pumps.add(P(K.box(0.02, 0.56, 0.02, M.white), Math.cos(k * TAU / 8) * 0.205, 1.0, z + Math.sin(k * TAU / 8) * 0.205));
    pumps.add(P(cx(0.08, 0.5, M.red, 16), 0.35, 0.38, z));
  });
  const pl = label('BOMBAS DE\nINCÊNDIO', 0.5, 0.2, '#b3201b', '#ffffff'); pl.rotation.y = Math.PI; pumps.add(P(pl, 0, 1.0, -1.01));
  const dis = [[0.6, 0.38, -0.8], [0.9, 0.38, -0.8], [0.9, Y, -0.8], [0.9, Y, Z]];
  pumps.add(pipe([[0.6, 0.38, 0.8], [0.9, 0.38, 0.8], [0.9, 0.38, -0.8]], 0.07, M.red, 0.2), pipe(dis, 0.08, M.red, 0.3));
  const pAt = o.pumpAt || [-3, 0];
  pumps.position.set(pAt[0], 0, pAt[1]);
  main.add(pipe([[-40, Y, Z], [23, Y, Z]], 0.075, M.red));
  for (let x = -38; x <= 22; x += 3) main.add(P(K.box(0.08, 0.06, 0.26, M.engineDark), x, Y - 0.1, Z + 0.12));
  // estações de mangueira de reserva na antepara do fundo
  const HY = 1.2;
  [-36, -20, -6].forEach(x => {
    deck.add(pipe([[x, Y, Z], [x, HY, Z]], 0.06, M.red));
    deck.add(P(K.cyl(0.09, 0.09, 0.2, M.red, 16), x, HY - 0.1, Z), P(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 20), M.red), x, HY - 0.1, Z - 0.16));
    deck.add(P(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 10, 24), M.red), x + 0.55, HY + 0.15, Z - 0.02), P(K.box(0.08, 0.08, 0.3, M.engineDark), x + 0.55, HY + 0.15, Z + 0.1));
  });
  // prumada para a superestrutura com armários de mangueira em cada convés
  const RX = 12, RT = 17.4;
  riserG.add(pipe([[RX, Y, Z], [RX, RT, Z]], 0.07, M.red), P(K.cyl(0.085, 0.085, 0.08, M.red, 16), RX, RT, Z), P(new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), M.red), RX, Y, Z));
  [6.2, 9.2, 13.4, 16.2].forEach(y => { riserG.add(P(K.box(0.6, 0.8, 0.25, M.red), RX + 0.55, y, 4.275), P(K.box(0.4, 0.3, 0.01, K.mat(0xe9ecee, { rough: 0.3, opacity: 0.6 })), RX + 0.55, y + 0.1, 4.14)); });
  // detectores de fumaça (cúpulas fechadas) sob os tetos reais
  [[-31, 3.0, 1.5], [-26, 3.0, 2.5], [-14, 3.0, 1.5], [-9, 2.88, 1], [8, 2.88, 2], [12, 8.0, 2], [22, 14.98, 2]].forEach(([x, y, z]) => {
    const d = lathe(domeProf(0.08, 0.05), M.white, 24); d.rotation.x = Math.PI; d.position.set(x, y - 0.4 + 0.02, z); g.add(d);
  });

  // ---- estação ativa (x ≈ 2,2): ramal → válvula angular com volante → carretel → mangueira → esguicho ----
  const wc = F0(FIRE.wheel.c), rc = F0(FIRE.reel.c), guide = F0(FIRE.guide);
  const hyd = named(new THREE.Group(), 'hidrante');
  hyd.add(pipe([[wc[0], Y, Z], [wc[0], wc[1] + 0.12, Z], [wc[0], wc[1] + 0.12, 4.05]], 0.05, M.red, 0.06));   // descida da rede até a válvula
  hyd.add(P(new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), M.red), wc[0], wc[1], 4.05));     // corpo da válvula angular
  hyd.add(P(cz(0.05, 0.1, M.red, 18), wc[0], wc[1], 3.97), P(cz(0.018, 0.12, M.brass, 14), wc[0], wc[1], 3.86));   // castelo e haste
  const wheel = named(new THREE.Group(), 'volante'); wheel.position.set(wc[0], wc[1], wc[2]);
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(FIRE.wheel.r, 0.012, 10, 32), M.red), P(cz(0.02, 0.03, M.dark, 12), 0, 0, 0));
  for (let k = 0; k < 4; k++) { const sp = P(K.box(FIRE.wheel.r * 2, 0.012, 0.012, M.red), 0, 0, 0); sp.rotation.z = k * Math.PI / 4; wheel.add(sp); }
  hyd.add(wheel);
  hyd.add(pipe([[wc[0] - 0.07, wc[1], 4.05], [rc[0] + 0.12, wc[1], 4.05], [rc[0], rc[1], 4.12]], 0.035, M.red, 0.08));   // saída até o eixo do carretel
  station.add(hyd);
  // carretel: discos laterais, tambor, mangueira enrolada, suporte na antepara (gira pagando a mangueira)
  const reelG = named(new THREE.Group(), 'carretel'); reelG.position.set(rc[0], rc[1], rc[2]);
  const reelSpin = new THREE.Group(); reelG.add(reelSpin);
  [-0.11, 0.11].forEach(dz => { const dk = lathe(ringProf(0.06, 0.3, 0.012), M.red, 40); dk.rotation.x = Math.PI / 2; dk.position.z = dz + 0.006; reelSpin.add(dk); });
  reelSpin.add(cz(0.15, 0.2, M.red, 28));
  [0.172, 0.215].forEach((r, i) => [-0.07, -0.025, 0.02, 0.065].forEach(dz => reelSpin.add(P(new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 8, 40), M.hose), 0, 0, dz + i * 0.0))));
  for (let k = 0; k < 3; k++) { const sp = P(K.box(0.02, 0.26, 0.02, M.dark), 0, 0, -0.12); sp.rotation.z = k * TAU / 3; reelSpin.add(sp); }
  reelG.add(P(cz(0.03, 0.42, M.steel, 12), 0, 0, 0.1), P(K.box(0.08, 0.5, 0.06, M.engineDark), 0, -0.2, 0.3), P(K.box(0.5, 0.08, 0.06, M.engineDark), 0, -0.42, 0.3));
  station.add(reelG);
  // guia de roletes da mangueira abaixo do carretel
  station.add(P(cx(0.018, 0.14, M.steel, 12), guide[0], guide[1] - 0.03, guide[2]), P(cx(0.018, 0.14, M.steel, 12), guide[0], guide[1] + 0.03, guide[2]), P(K.box(0.16, 0.1, 0.03, M.engineDark), guide[0], guide[1], guide[2] + 0.04));
  // mangueira: sai do tambor, passa pela guia e vai até a ponta (pendurada ou na mão); refeita a cada quadro
  const HN = 56, hoseMesh = named(sweep(HN, circle(0.022, 10), M.hose), 'mangueira'); hoseMesh.userData.noEdges = true; station.add(hoseMesh);
  const coupler = named(new THREE.Group(), 'engate'); coupler.add(P(cz(0.03, 0.05, M.alu, 16), 0, 0, 0), P(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 16), M.alu), 0, 0, -0.012)); station.add(coupler);
  // esguicho (origem no ponto de empunhadura; base a −0,12 no eixo, ponta a +0,18): engate, corpo, alavanca e bocal
  const noz = named(new THREE.Group(), 'esguicho');
  const nb = lathe([[0, -0.12], [0.032, -0.12], [0.032, -0.07], [0.026, -0.06], [0.024, 0.08], [0.019, 0.15], [0.016, 0.18], [0, 0.18]], M.red, 24); nb.rotation.x = Math.PI / 2; noz.add(nb);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.006, 6, 18), M.alu); ring.position.z = -0.1; noz.add(ring);
  const tipG = new THREE.Group(); tipG.position.z = 0.15; tipG.add(cz(0.022, 0.04, M.dark, 18)); noz.add(tipG);
  const lever = new THREE.Group(); lever.position.set(0, 0.03, 0.02); lever.add(P(K.box(0.012, 0.012, 0.11, M.dark), 0, 0.006, 0.04)); noz.add(lever);
  noz.userData.prop = 'esguicho'; coupler.userData.prop = 'engate';   // andam com a ponta da mangueira (portão "nada do nada")
  station.add(noz);
  const mist = fx.paintMist({ seed: 9, origin: [0, 0, 0], dir: [0, 0, 1], color: 0xe8f4ff, count: 320, length: 2.4, spread: 0.32 });
  mist.group.name = 'nevoa'; station.add(mist.group);
  // detector de teste: haste do teto (laje em 3,29) até a cúpula, LED que pisca depois da fumaça
  const dp = F0(FIRE.detector), det = named(new THREE.Group(), 'detector-teste');
  det.add(rod([dp[0], 2.89, dp[2]], [dp[0], dp[1] + 0.06, dp[2]], 0.012, M.steel), P(K.cyl(0.07, 0.07, 0.012, M.white, 28), dp[0], dp[1] + 0.055, dp[2]));
  const dome = lathe(domeProf(0.075, 0.05), M.white, 28); dome.rotation.x = Math.PI; dome.position.set(dp[0], dp[1] + 0.05, dp[2]); det.add(dome);
  det.add(P(new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), M.redLed), dp[0] + 0.03, dp[1] + 0.012, dp[2]));
  const led = fx.glowSprite(RED, 0.4); led.group.position.set(dp[0] + 0.03, dp[1] + 0.01, dp[2]); det.add(led.group);
  station.add(det);
  // aspersores na rede principal e dois extintores ao lado da estação
  [-0.5, 4.5].forEach(x => {
    const a = named(new THREE.Group(), 'aspersor');
    a.add(rod([x, Y - 0.07, Z - 0.02], [x, Y - 0.24, Z - 0.02], 0.014, M.red), P(K.cyl(0.018, 0.012, 0.03, M.brass, 12), x, Y - 0.26, Z - 0.02), P(K.cyl(0.03, 0.03, 0.004, M.brass, 18), x, Y - 0.3, Z - 0.02));
    a.add(rod([x - 0.014, Y - 0.26, Z - 0.02], [x - 0.014, Y - 0.298, Z - 0.02], 0.003, M.brass, 6), rod([x + 0.014, Y - 0.26, Z - 0.02], [x + 0.014, Y - 0.298, Z - 0.02], 0.003, M.brass, 6));
    station.add(a);
  });
  [2.85, 3.2].forEach(x => {
    const e = named(new THREE.Group(), 'extintor'); e.position.set(x, 0, 4.18);
    e.add(P(K.cyl(0.085, 0.085, 0.5, M.red, 24), 0, 0.3, 0), P(lathe(domeProf(0.085, 0.06), M.red, 24), 0, 0.55, 0), P(K.cyl(0.02, 0.02, 0.06, M.dark, 10), 0, 0.63, 0));
    e.add(P(K.box(0.1, 0.012, 0.02, M.dark), 0.02, 0.67, 0), P(K.box(0.012, 0.05, 0.02, M.dark), -0.03, 0.645, 0), P(K.cyl(0.09, 0.09, 0.05, M.dark, 24), 0, 0.025, 0));
    e.add(pipe([[0.0, 0.64, -0.02], [-0.06, 0.6, -0.06], [-0.09, 0.4, -0.07], [-0.08, 0.25, -0.07]], 0.008, M.rubber, 0.03));
    const lb = label('CO₂', 0.08, 0.1, '#ffffff', '#b3201b'); lb.rotation.y = Math.PI; e.add(P(lb, 0, 0.32, -0.0865));
    station.add(e);
  });
  g.add(pumps, main, riserG, deck, station);

  // rede em luz vermelha (referencial do navio; o grupo fica em y = 0,4)
  const network = [dis.map(p => [p[0] + pAt[0], p[1] + 0.4, p[2] + pAt[1]]), [[pAt[0] + 0.9, Y + 0.4, Z], [-40, Y + 0.4, Z]], [[pAt[0] + 0.9, Y + 0.4, Z], [23, Y + 0.4, Z]], [[RX, Y + 0.4, Z], [RX, RT + 0.4, Z]],
    ...[-36, -20, -6].map(x => [[x, Y + 0.4, Z], [x, HY + 0.4, Z]]), [[wc[0], Y + 0.4, Z], [wc[0], wc[1] + 0.52, Z], [wc[0], wc[1] + 0.52, 4.05]]];

  // caminho da mangueira (local do grupo): do tambor à guia e da guia à ponta, com barriga pela gravidade
  const V = (p) => new THREE.Vector3(...p), drum = V([rc[0] + 0.215 * Math.cos(-0.8), rc[1] + 0.215 * Math.sin(-0.8), rc[2] - 0.02]), G = V(guide);
  let hoseLen = 0;
  const hosePath = (end, axis) => {
    const E = V(end), A = V(axis).normalize(), d = Math.max(0.05, E.distanceTo(G));
    const B1 = G.clone().add(new THREE.Vector3(0, -0.35 * d, 0)), B2 = E.clone().addScaledVector(A, -0.3 * Math.min(d, 1.2));
    const pts = [drum.clone(), drum.clone().lerp(G, 0.5).add(new THREE.Vector3(0.01, -0.01, 0))];
    for (let i = 0; i <= HN - 3; i++) {
      const u = i / (HN - 3), w = 1 - u;
      const q = G.clone().multiplyScalar(w * w * w).addScaledVector(B1, 3 * w * w * u).addScaledVector(B2, 3 * w * u * u).addScaledVector(E, u * u * u);
      q.y -= 0.12 * Math.min(d, 1.5) * Math.sin(Math.PI * u) * Math.min(1, d / 0.5);
      pts.push(q);
    }
    return pts;
  };
  let pressure = 0, mistV = 0, detV = 0;
  const api = {
    group: g, pumps, main, riserG, deck, station, network, wheel, reel: reelG, hose: hoseMesh, nozzle: noz, coupler, mist, led, detector: dp,
    // ponta da mangueira e eixo do esguicho no local do grupo; o carretel gira o que a mangueira paga
    setHose(end, axis) {
      const pts = hosePath(end, axis); hoseMesh.setPath(pts);
      let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]);
      if (!hoseLen) hoseLen = L;
      reelSpin.rotation.z = (L - hoseLen) / 0.2;
      coupler.position.copy(pts[pts.length - 1]); coupler.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), V(axis).normalize());
      return pts[pts.length - 1];
    },
    hoseEnd: () => { const a = hoseMesh.geometry.attributes.position.array, n = HN * 10 + 1; return new THREE.Vector3(a[n * 3], a[n * 3 + 1], a[n * 3 + 2]); },
    setNozzle(pos, axis, open, twist = 1) {
      noz.position.set(...pos); noz.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), V(axis).normalize());
      ring.rotation.z = twist * Math.PI / 2; lever.rotation.x = -0.6 * open;
    },
    nozzleTip: () => noz.localToWorld(new THREE.Vector3(0, 0, 0.18)),
    setValve(theta) { wheel.rotation.z = theta; },
    setPressure(p) { pressure = p; },
    setMist(m, t = 0) {
      mistV = m; noz.updateMatrix(); mist.group.position.copy(noz.position).add(new THREE.Vector3(0, 0, 0.18).applyQuaternion(noz.quaternion)); mist.group.quaternion.copy(noz.quaternion);
      mist.update(m, t);
    },
    setDetector(d, t = 0) { detV = d; led.update(d > 0 ? d * (Math.sin(t * 12) > 0 ? 1 : 0.25) : 0, t); },
    status: () => ({ pressure, mist: mistV, detector: detV }),
  };
  api.setHose(F0(FIRE.hose0), [0, -1, 0]); api.setNozzle(F0(FIRE.hose0), [0, -1, 0], 0, 0);
  return api;
}

// =================================================================== 6.2 tanque em corte (espaço confinado)
export function confinedTank(tex = {}) {
  const M = mats(), g = new THREE.Group(); g.name = 'tanque';
  const at = TANK.at, Lc = (p) => [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
  const L = 4.4, H = 2.8, W = 3.4;
  g.add(P(K.box(L, 0.06, W, M.tankWall), 0, 0.03, 0));                                                      // fundo (topo em 0,06)
  g.add(P(K.box(L, H, 0.06, M.tankWall), 0, H / 2, W / 2), P(K.box(0.06, H, W, M.tankWall), -L / 2, H / 2, 0), P(K.box(0.06, H, W, M.tankWall), L / 2, H / 2, 0));
  g.add(P(K.box(L, 0.5, 0.06, M.tankWall), 0, 0.25, -W / 2), P(K.box(L, 0.025, 0.07, M.neonM), 0, 0.5, -W / 2));   // costado de bombordo cortado, aresta em luz
  // teto com a boca de visita (Ø 0,66) e o furo da ventilação (Ø 0,3): placa extrudada com furos
  const mh = Lc(TANK.manhole), MR = 0.33, vh = [1.3, 0.5];
  const shp = new THREE.Shape(); shp.moveTo(-L / 2, -W / 2); shp.lineTo(L / 2, -W / 2); shp.lineTo(L / 2, W / 2); shp.lineTo(-L / 2, W / 2); shp.closePath();
  const hole = (x, z, r) => { const h = new THREE.Path(); h.absarc(x, -z, r, 0, TAU, true); shp.holes.push(h); };
  hole(mh[0], mh[2], MR); hole(vh[0], vh[1], 0.15);
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(shp, { depth: 0.06, bevelEnabled: false, curveSegments: 32 }), M.tankWall);
  roof.rotation.x = -Math.PI / 2; roof.position.y = H - 0.03; roof.castShadow = roof.receiveShadow = true; g.add(roof);
  // reforços verticais nas anteparas (barras chatas)
  for (let x = -L / 2 + 0.6; x < L / 2 - 0.2; x += 0.6) g.add(named(P(K.box(0.04, H - 0.1, 0.12, M.tankWall), x, H / 2, W / 2 - 0.09), 'reforco'));
  for (let z = -W / 2 + 0.6; z < W / 2 - 0.2; z += 0.6) g.add(named(P(K.box(0.12, H - 0.1, 0.04, M.tankWall), L / 2 - 0.09, H / 2, z), 'reforco'));
  g.add(P(K.cyl(1, 1, 0.012, M.sludge, 36), 0.5, 0.066, 0.4)); g.children.at(-1).scale.set(1.5, 1, 0.9);       // borra no fundo
  // boca de visita: anel de aperto com estojos e a tampa deitada no teto
  const bv = named(new THREE.Group(), 'boca-de-visita'); bv.position.set(mh[0], H + 0.03, mh[2]);
  bv.add(lathe(ringProf(MR, MR + 0.08, 0.05), M.tankWall, 48));
  for (let k = 0; k < 12; k++) { const a = k * TAU / 12; bv.add(P(K.cyl(0.008, 0.008, 0.05, M.steel, 8), Math.cos(a) * (MR + 0.045), 0.065, Math.sin(a) * (MR + 0.045))); }
  const lid = grp(lathe(discProf(MR + 0.08, 0.022, 0.004), M.tankWall, 48)); [-0.12, 0.12].forEach(dx => lid.add(P(K.box(0.03, 0.04, 0.14, M.steel), dx, 0.04, 0)));
  lid.position.set(-1.45 - mh[0], 0, 0.25 - mh[2]); bv.add(lid);
  g.add(bv);
  // escada vertical: montantes do fundo até 1,4 m acima do teto (pega da entrada), degraus a cada 0,3 m
  const ld = Lc(TANK.ladder), lx = ld[0] + 0.02, rails = TANK.rails.map(z => z - at[2]);
  const esc = named(new THREE.Group(), 'escada');
  rails.forEach(z => esc.add(rod([lx, 0.06, z], [lx, H + 1.4, z], 0.016, M.steel, 12)));
  esc.add(rod([lx, H + 1.4, rails[0]], [lx, H + 1.4, rails[1]], 0.016, M.steel, 12));
  for (let m = 0; m < TANK.rungs; m++) { const y = TANK.rungTop - 0.3 * m - at[1] - 0.016; esc.add(rod([lx, y, rails[0]], [lx, y, rails[1]], 0.014, M.steel, 10)); }
  [0.9, 2.0].forEach(y => rails.forEach(z => esc.add(rod([lx, y, z], [-L / 2 + 0.03, y, z], 0.01, M.steel, 8))));   // estais até a antepara de ré
  g.add(esc);
  // tripé com polia no topo e guincho na perna de 300°
  const tr = named(new THREE.Group(), 'tripe'), head = Lc(TANK.head), pul = Lc(TANK.pulley);
  TANK.feet.map(Lc).forEach(f => { tr.add(rod(f, head, 0.03, M.yellow, 14), P(K.cyl(0.07, 0.07, 0.03, M.rubber, 18), f[0], f[1] + 0.015, f[2])); });
  tr.add(P(K.cyl(0.09, 0.09, 0.08, M.yellow, 20), head[0], head[1] + 0.02, head[2]));
  const sheave = cz(0.06, 0.03, M.steel, 22); sheave.position.set(pul[0], pul[1], pul[2]); tr.add(sheave, rod([head[0], head[1], head[2]], [pul[0], pul[1] + 0.05, pul[2]], 0.01, M.steel, 8));
  const wa = Lc(TANK.winch.at), ax = new THREE.Vector3(...TANK.winch.axis), hub = Lc(TANK.winch.hub);
  const winch = new THREE.Group(); winch.position.set(...wa); winch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax);
  winch.add(K.cyl(0.07, 0.07, 0.2, M.yellow, 22), P(K.cyl(0.09, 0.09, 0.02, M.yellow, 22), 0, 0.1, 0), P(K.cyl(0.09, 0.09, 0.02, M.yellow, 22), 0, -0.1, 0), P(K.box(0.2, 0.14, 0.06, M.engineDark), 0, 0, -0.08));
  tr.add(winch);
  // manivela: braço do eixo até o punho, girando no plano perpendicular ao eixo do tambor
  const crank = new THREE.Group(); crank.position.set(...hub); crank.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax);
  const arm = new THREE.Group(); crank.add(arm);
  arm.add(P(cz(0.015, 0.06, M.steel, 10), 0, 0, 0), P(K.box(0.02, TANK.winch.r + 0.02, 0.012, M.steel), 0, TANK.winch.r / 2, 0.025), P(cz(0.013, 0.08, M.rubber, 12), 0, TANK.winch.r, 0.07));   // punho em +0,07 no eixo (choreo.crankKnob)
  tr.add(crank, rod(Lc(TANK.winch.at).map((v, i) => v + ax.toArray()[i] * 0.0), pul, 0.005, M.steel, 6));   // cabo do tambor subindo pela perna até a polia
  g.add(tr);
  // linha de vida (polia → argola dorsal) e gancho
  const line = named(catenary(pul, [pul[0], pul[1] - 1, pul[2]], 0.002, 0.007, M.ventDuct, 24), 'linha-de-vida'); g.add(line);
  const hook = named(grp(new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 8, 18, Math.PI * 2), M.steel), P(K.box(0.012, 0.04, 0.012, M.steel), 0, 0.04, 0)), 'gancho'); hook.userData.prop = 'gancho-linha'; g.add(hook);
  // painel de 4 gases em pedestal sobre o teto: O2, LEL, H2S e CO acendem um a um
  const pn = Lc(TANK.panel), panel = named(new THREE.Group(), 'painel-checks'); panel.position.set(pn[0], H + 0.03, pn[2]); panel.rotation.y = Math.PI;
  panel.add(P(K.cyl(0.02, 0.02, 1.0, M.steel, 10), 0, 0.5, 0), P(K.box(0.3, 0.02, 0.2, M.engineDark), 0, 0.01, 0), P(roundedBox(0.42, 0.26, 0.06, 0.012, M.engineDark), 0, 1.1, 0));
  const pt = label('GASES', 0.16, 0.04, '#15191c', '#ffffff', 0.7); panel.add(P(pt, 0, 1.2, 0.031));
  const lamps = ['O₂', 'LEL', 'H₂S', 'CO'].map((n, i) => {
    const x = -0.15 + i * 0.1; panel.add(P(cz(0.022, 0.012, M.lensOff, 18), x, 1.1, 0.034));
    const lb = label(n, 0.07, 0.03, '#15191c', '#e8f6ff', 0.75); panel.add(P(lb, x, 1.04, 0.031));
    const gl = fx.glowSprite(0x46e07a, 0.16); gl.group.position.set(x, 1.1, 0.05); panel.add(gl.group); return gl;
  });
  g.add(panel);
  // ventilação forçada: soprador no teto e duto flexível fechado pelo furo de ventilação
  const bw = new THREE.Group(); bw.position.set(1.75, H + 0.03, 1.05);
  bw.add(P(K.box(0.62, 0.05, 0.46, M.engineDark), 0, 0.025, 0), P(cx(0.22, 0.34, M.yellow, 24), 0, 0.3, 0), P(cx(0.15, 0.22, M.dark, 18), 0.28, 0.3, 0), P(cx(0.13, 0.12, M.yellow, 18), -0.22, 0.3, 0));
  g.add(bw, pipe([[1.53, H + 0.33, 1.05], [1.3, H + 0.5, 0.8], [vh[0], H + 0.3, vh[1]], [vh[0], H - 0.3, vh[1]], [vh[0] - 0.1, 1.3, vh[1] + 0.2]], 0.11, M.ventDuct, 0.25));
  // luminária à prova de explosão pendurada
  g.add(P(K.cyl(0.006, 0.006, 0.6, M.dark, 6), 0.8, H - 0.3, 0.3), P(K.cyl(0.1, 0.12, 0.22, M.yellow, 16), 0.8, H - 0.7, 0.3));
  const lamp = fx.glowSprite(0xffd9a0, 2.6); lamp.group.position.set(0.8, H - 0.82, 0.3); g.add(lamp.group);

  let checks = 0;
  return {
    group: g, lamp, line, hook, crank: arm, lamps,
    // linha de vida e gancho (local da unidade)
    setLine(top, bottom) { line.setEnds(top, bottom, 0.002); hook.position.set(...bottom); },
    setCrank(psi) { arm.rotation.z = psi; },
    setChecks(c) { checks = c; lamps.forEach((l, i) => l.update(K.clamp01(c - i))); },
    status: () => ({ checks: Math.floor(checks + 1e-9) }),
  };
}

// =================================================================== 6.3 unidade de tratamento de ar
function filterUnit(M, media, name) {
  const f = named(new THREE.Group(), name);
  // moldura (x = espessura 0,05; y e z = 0,6) e meio pregueado; pegas na aresta da frente (−z) e na de cima
  f.add(P(K.box(0.05, 0.03, 0.6, M.engineDark), 0, 0.285, 0), P(K.box(0.05, 0.03, 0.6, M.engineDark), 0, -0.285, 0));
  f.add(P(K.box(0.05, 0.6, 0.03, M.engineDark), 0, 0, 0.285), P(K.box(0.05, 0.6, 0.03, M.engineDark), 0, 0, -0.285));
  for (let k = 0; k < 10; k++) { const p = P(K.box(0.035, 0.54, 0.058, media), k % 2 ? 0.006 : -0.006, 0, -0.245 + k * 0.0545); p.rotation.y = k % 2 ? 0.45 : -0.45; f.add(p); }
  [0.18, -0.18].forEach(y => f.add(P(K.box(0.02, 0.05, 0.02, M.dark), 0, y, -0.305)));
  [0.15, -0.15].forEach(z => f.add(P(K.box(0.02, 0.02, 0.05, M.dark), 0, 0.305, z)));
  f.userData.prop = name; f.userData.vmax = 3;
  return f;
}
export function hvacUnit(tex = {}) {
  const M = mats(), g = new THREE.Group(); g.name = 'uta';
  const at = AHU.at, Lc = (p) => [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
  // seções maciças (entrada, serpentina, ventilador) e a do filtro oca, com porta de acesso em bombordo
  [[-1.05, 0.7, 'ENTRADA'], [0.1, 0.6, 'SERPENTINA'], [0.9, 1.0, 'VENTILADOR']].forEach(([x, w, n]) => {
    g.add(P(K.box(w - 0.02, 1.4, 1.2, M.ahu), x, 0.8, 0), P(K.box(w, 0.04, 1.24, M.engineDark), x, 0.08, 0));
    const tg = label(n, Math.min(0.46, w - 0.08), 0.08, '#15191c', '#ffffff'); tg.rotation.y = Math.PI; g.add(P(tg, x, 1.38, -0.6025));
  });
  [-1.4, -0.7, -0.2, 0.4, 1.4].forEach(x => g.add(P(K.box(0.03, 1.42, 1.22, M.engineDark), x, 0.8, 0)));
  const fx0 = -0.7, fx1 = -0.2, oy0 = 0.64, oy1 = 1.30, ox0 = -0.67, ox1 = -0.27;
  g.add(P(K.box(0.5, 1.4, 0.03, M.ahu), -0.45, 0.8, 0.585), P(K.box(0.5, 0.03, 1.2, M.ahu), -0.45, 1.485, 0), P(K.box(0.5, 0.03, 1.2, M.ahu), -0.45, 0.115, 0), P(K.box(0.5, 0.04, 1.24, M.engineDark), -0.45, 0.08, 0));
  g.add(P(K.box(ox0 - fx0, 1.4, 0.03, M.ahu), (fx0 + ox0) / 2, 0.8, -0.585), P(K.box(fx1 - ox1, 1.4, 0.03, M.ahu), (ox1 + fx1) / 2, 0.8, -0.585));
  g.add(P(K.box(ox1 - ox0, oy0 - 0.1, 0.03, M.ahu), (ox0 + ox1) / 2, (0.1 + oy0) / 2, -0.585), P(K.box(ox1 - ox0, 1.5 - oy1, 0.03, M.ahu), (ox0 + ox1) / 2, (oy1 + 1.5) / 2, -0.585));
  const ftg = label('FILTRO', 0.3, 0.08, '#15191c', '#ffffff'); ftg.rotation.y = Math.PI; g.add(P(ftg, -0.45, 1.4, -0.6025));
  // trilhos do filtro (em cima e embaixo da vaga)
  const slot = new THREE.Vector3(...Lc(AHU.slot));
  [slot.y - 0.315, slot.y + 0.315].forEach(y => { g.add(P(K.box(0.012, 0.015, 1.15, M.steel), slot.x - 0.035, y, 0.0), P(K.box(0.012, 0.015, 1.15, M.steel), slot.x + 0.035, y, 0.0)); });
  // porta de acesso: dobradiça na aresta de ré, abre para bombordo; puxador a 0,40 m da dobradiça
  const D = AHU.door, door = named(new THREE.Group(), 'porta-acesso'); door.position.set(D.hinge[0], 0, D.hinge[1]);
  door.add(P(roundedBox(D.w, D.y[1] - D.y[0], 0.025, 0.006, M.ahu), D.w / 2, (D.y[0] + D.y[1]) / 2, -0.0125));
  door.add(P(K.box(0.02, 0.1, 0.012, M.dark), 0.40, D.handleY, -0.031), P(K.box(0.02, 0.012, 0.02, M.dark), 0.40, D.handleY + 0.045, -0.02), P(K.box(0.02, 0.012, 0.02, M.dark), 0.40, D.handleY - 0.045, -0.02));
  [D.y[0] + 0.1, D.y[1] - 0.1].forEach(y => door.add(P(K.cyl(0.012, 0.012, 0.08, M.steel, 10), 0, y, -0.006)));
  g.add(door);
  for (let k = 0; k < 9; k++) g.add(P(K.box(0.52, 1.2, 0.006, M.dark), 0.1, 0.8, -0.58 + k * 0.145));
  // filtros: o velho (sujo) e o novo (limpo), postos pela coreografia
  const old = filterUnit(M, M.filterDirty, 'filtro-uta'), fresh = filterUnit(M, M.filterClean, 'filtro-uta-novo'); g.add(old, fresh);
  // ventilador: grade circular em bombordo com rotor de 7 pás
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 10, 32), M.engineDark); ring.position.set(0.9, 0.8, -0.61); g.add(ring);
  const fan = named(new THREE.Group(), 'ventilador'); fan.position.set(0.9, 0.8, -0.56);
  for (let k = 0; k < 7; k++) { const b = P(K.box(0.07, 0.34, 0.015, M.alu), 0, 0.19, 0); const a = new THREE.Group(); a.rotation.z = k * TAU / 7; b.rotation.y = 0.5; a.add(b); fan.add(a); }
  fan.add(P(cz(0.08, 0.08, M.dark, 18), 0, 0, 0)); g.add(fan);
  for (let k = -3; k <= 3; k++) g.add(P(K.box(0.8, 0.012, 0.012, M.engineDark), 0.9, 0.8 + k * 0.1, -0.625));
  // dutos em canal aberto para bombordo (partículas de ar visíveis por dentro)
  const ducts = new THREE.Group();
  const channel = (x0, x1, y, w = 0.6, h = 0.42) => {
    const Lx = Math.abs(x1 - x0), xc = (x0 + x1) / 2;
    ducts.add(P(K.box(Lx, 0.025, w, M.duct), xc, y - h / 2, 0.1), P(K.box(Lx, 0.025, w, M.duct), xc, y + h / 2, 0.1), P(K.box(Lx, h, 0.025, M.duct), xc, y, 0.1 + w / 2));
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1.2) ducts.add(P(K.box(0.04, h + 0.06, 0.04, M.engineDark), x, y, 0.1 - w / 2 + 0.02));
  };
  channel(1.4, 6.2, 1.9); channel(-4.0, -1.4, 1.9);
  ducts.add(P(K.box(0.6, 0.45, 0.6, M.duct), 1.15, 1.7, 0.1), P(K.box(0.6, 0.6, 0.6, M.duct), -1.65, 1.6, 0.1));
  [3.0, 5.0].forEach(x => { ducts.add(P(K.box(0.3, 0.3, 0.3, M.duct), x, 1.45, 0.1), P(K.box(0.5, 0.03, 0.5, M.engineDark), x, 1.29, 0.1)); });
  g.add(ducts);
  // carrinho de manutenção (z = frente de quem empurra): plataforma, suporte de dois filtros, barra de empurrar e rodízios
  const C = AHU.cart, cart = named(new THREE.Group(), 'carrinho'); cart.userData.prop = 'carrinho'; cart.userData.vmax = 3;
  cart.add(P(roundedBox(0.5, 0.03, 0.8, 0.008, M.cart), 0, C.deck - 0.015, 0), P(K.box(0.46, 0.04, 0.04, M.cart), 0, C.deck - 0.05, 0.36), P(K.box(0.46, 0.04, 0.04, M.cart), 0, C.deck - 0.05, -0.36));
  [-1, 1].forEach(s => {
    cart.add(rod([s * C.barHalf, C.deck, -C.bar + 0.02], [s * C.barHalf, C.barY, -C.bar], 0.013, M.cart, 10));
    [-1, 1].forEach(e => cart.add(P(K.box(0.012, 0.12, 0.7, M.steel), s * C.slotDz + e * 0.035, C.deck + 0.06, C.slotDx)));
  });
  cart.add(rod([-C.barHalf - 0.03, C.barY, -C.bar], [C.barHalf + 0.03, C.barY, -C.bar], 0.016, M.rubber, 12));
  const wheels = [];
  [-0.2, 0.2].forEach(x => [-0.32, 0.32].forEach(z => {
    cart.add(P(K.box(0.03, C.deck - 0.13, 0.03, M.steel), x, (C.deck + 0.13) / 2 - 0.02, z));
    const w = new THREE.Group(); w.position.set(x, 0.06, z); w.add(cx(0.06, 0.03, M.rubber, 18), cx(0.03, 0.036, M.steel, 12)); cart.add(w); wheels.push(w);
  }));
  g.add(cart);
  const supply = [[0.9, 0.8, -0.3], [1.15, 1.6, 0.0], [1.6, 1.9, 0.0], [6.0, 1.9, 0.0]];
  const branch = [[2.4, 1.9, 0.0], [3.0, 1.85, 0.05], [3.0, 1.2, 0.05]];
  const ret = [[-3.9, 1.9, 0.0], [-1.7, 1.9, 0.0], [-1.6, 1.4, 0.0], [-1.2, 0.8, -0.1]];
  const occ = (f) => 1 - K.clamp01(f.position.distanceTo(slot) / 0.6);
  const put = (o, f) => { o.position.set(...f.pos); o.rotation.set(0, f.ry || 0, f.rz || 0, 'YZX'); };
  put(old, { pos: slot.toArray() }); put(fresh, { pos: [slot.x + 0.9, slot.y, slot.z - 1.6] });
  return {
    group: g, door, fan, filters: { old, fresh }, cart, ducts, supply, branch, ret, slot,
    setDoor(a) { door.rotation.y = a; },
    setFilters(o2, f2) { put(old, o2); put(fresh, f2); },
    setFan(t) { fan.rotation.z = (9 * t) % TAU; },
    setCart(pos, ry) { cart.position.set(...pos); cart.rotation.y = ry; wheels.forEach(w => { w.rotation.x = pos[0] / 0.06; }); },
    handle: () => door.localToWorld(new THREE.Vector3(0.40, D.handleY, -0.035)),
    status: () => ({ filterOut: 1 - Math.max(occ(old), occ(fresh)) }),
  };
}

// =================================================================== 6.4 console de automação e rede de sensores
export function automationConsole(tex = {}) {
  const M = mats(), g = new THREE.Group(); g.name = 'automacao';
  const at = HMI.at, Lc = (p) => [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
  g.add(P(K.box(4.2, 0.1, 4.4, M.floor), 0, -0.05, -0.1));
  // mesa com vão para as pernas: tampo em 0,77, dois gaveteiros nas pontas
  g.add(P(roundedBox(1.9, 0.05, 0.85, 0.01, M.dark), 0, 0.765, -0.05));
  [-0.72, 0.72].forEach(x => g.add(P(roundedBox(0.42, 0.74, 0.75, 0.01, M.engineDark), x, 0.37, 0)));
  g.add(P(K.box(1.0, 0.5, 0.03, M.engineDark), 0, 0.48, 0.35));
  // tela de supervisão (gráfico genérico, sem dados reais)
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360;
  const texC = new THREE.CanvasTexture(cv); texC.colorSpace = THREE.SRGBColorSpace;
  const sm = K.realize(new THREE.MeshBasicMaterial({ map: texC, toneMapped: false })), sd = M.dark;
  const scr = named(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.675, 0.004), [sd, sd, sd, sd, sd, sm]), 'tela');
  const mon = grp(P(roundedBox(1.28, 0.75, 0.05, 0.012, M.dark), 0, 0, 0.03), P(scr, 0, 0, -0.0)); mon.position.set(0, 1.25, -0.1); mon.rotation.x = 0.18; g.add(mon);
  g.add(P(K.box(0.08, 0.4, 0.08, M.dark), 0, 0.95, 0.0), P(K.box(0.3, 0.02, 0.2, M.dark), 0, 0.8, 0.0));
  const mini = grp(P(roundedBox(0.62, 0.4, 0.04, 0.01, M.dark), 0, 0, 0.02)); mini.position.set(-0.95, 1.05, 0.05); mini.rotation.set(0.2, 0.35, 0); g.add(mini);
  // teclado com a tecla de comando (laranja) que afunda
  const key = Lc(HMI_KEY), kb = named(new THREE.Group(), 'teclado'); kb.position.set(key[0] - 0.15, 0.79, key[2] + 0.01);
  kb.add(P(roundedBox(0.46, 0.02, 0.16, 0.005, M.dark), 0, 0, 0));
  for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) if (!(r === 1 && c === 10)) kb.add(P(K.box(0.028, 0.008, 0.026, M.engineDark), -0.2 + c * 0.034, 0.014, -0.05 + r * 0.033));
  const tecla = named(P(K.box(0.03, 0.01, 0.028, K.mat(0xff6a1a, { rough: 0.4, emissive: 0xff6a1a, ei: 0.5 })), key[0] - kb.position.x, 0.015, key[2] - kb.position.z), 'tecla'); kb.add(tecla);
  g.add(kb);
  // cadeira giratória (assento em 0,46) no posto do operador
  const seat = Lc(HMI.seat), ch = named(new THREE.Group(), 'cadeira'); ch.position.set(seat[0], 0, seat[2] - 0.05);
  for (let k = 0; k < 5; k++) { const a = k * TAU / 5; ch.add(rod([0, 0.07, 0], [Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3], 0.018, M.dark, 8), P(new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), M.rubber), Math.cos(a) * 0.3, 0.025, Math.sin(a) * 0.3)); }
  ch.add(P(K.cyl(0.025, 0.025, 0.36, M.chrome, 12), 0, 0.25, 0), P(roundedBox(0.48, 0.07, 0.46, 0.03, M.seat), 0, 0.43, 0));
  ch.add(P(roundedBox(0.46, 0.5, 0.06, 0.03, M.seat), 0, 0.78, -0.26), rod([0, 0.46, -0.2], [0, 0.6, -0.26], 0.02, M.dark, 8));
  [-1, 1].forEach(s => ch.add(P(K.box(0.05, 0.03, 0.26, M.dark), s * 0.27, 0.66, 0.0), P(K.box(0.03, 0.2, 0.03, M.dark), s * 0.27, 0.55, -0.08)));
  g.add(ch);
  // rede (referencial do navio): eletrocalha em trechos retos, descidas de cabo e os 8 sensores com LED
  const net = new THREE.Group(); net.name = 'rede-sensores';
  const trayM = M.alu, segs = [];
  const tray = (a, b) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), Lx = d.length(); if (Lx < 1e-3) return;
    const o = new THREE.Group(); o.name = 'eletrocalha'; o.position.copy(A).add(B).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
    const vert = Math.abs(d.y) > 0.9, w = 0.2, h = 0.06;
    o.add(P(K.box(Lx, 0.006, w, trayM), 0, -h / 2, 0), P(K.box(Lx, h, 0.006, trayM), 0, 0, w / 2), P(K.box(Lx, h, 0.006, trayM), 0, 0, -w / 2));
    if (vert) o.rotation.y = 0; net.add(o); segs.push(o); };
  const runs = Object.values(TRAY.runs);
  runs.forEach(r => { for (let i = 1; i < r.length; i++) tray(r[i - 1], r[i]); });
  const sens = SENSORS.map((s, i) => {
    const d = TRAY.drops[i]; for (let k = 1; k < d.length; k++) net.add(rod(d[k - 1], d[k], 0.012, M.dark, 8));
    const b = named(new THREE.Group(), 'sensor-' + i); b.position.set(...s.at);
    b.add(roundedBox(0.12, 0.1, 0.08, 0.015, M.white), P(K.cyl(0.02, 0.02, 0.05, M.steel, 12), 0, -0.07, 0), P(new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), M.neonM), 0, 0.02, -0.042));
    const gl = fx.glowSprite(NEON, 0.55); gl.group.position.set(0, 0.02, -0.06); b.add(gl.group); net.add(b);
    return { g: b, gl };
  });
  // sinal em luz: um traço por trecho de eletrocalha e por descida, preenchidos pela frente do sinal (s em m)
  const flows = [];
  const flowOf = (pts, s0) => { const f = fx.flowLine(pts, NEON, { width: 0.016, pulses: 3, glow: 3.0, speed: 2.2 }); net.add(f.group); flows.push({ f, s0, L: f.length }); };
  const N = TRAY.nodes, sT = (P1) => P1.slice(1).reduce((a, p, i) => a + new THREE.Vector3(...p).distanceTo(new THREE.Vector3(...P1[i])), 0);
  flowOf(TRAY.runs.trunk.map(p => [p[0], p[1] + 0.04, p[2]]), 0);
  flowOf(TRAY.runs.ahu.map(p => [p[0], p[1] + 0.04, p[2]]), TRAY.trunkBr);
  flowOf(TRAY.runs.fwd.map(p => [p[0], p[1] + 0.04, p[2]]), TRAY.trunkH);
  flowOf(TRAY.runs.aft.map(p => [p[0], p[1] + 0.04, p[2]]), TRAY.trunkH);
  SENSORS.forEach((s, i) => { const d = TRAY.drops[i]; if (d.length > 1 && sT(d) > 0.05) flowOf(d, TRAY.tapS[i] - sT(d)); });
  let shown = -1, litN = 0;
  const draw = (t, lit, n) => {
    const kk = Math.round(t * 30) * 16 + lit; if (kk === shown) return; shown = kk;
    const x = cv.getContext('2d'); x.fillStyle = '#04141a'; x.fillRect(0, 0, 640, 360);
    x.strokeStyle = 'rgba(63,208,224,0.15)'; x.lineWidth = 1; for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(30 + i * 50, 40); x.lineTo(30 + i * 50, 300); x.stroke(); } for (let j = 0; j <= 5; j++) { x.beginPath(); x.moveTo(30, 40 + j * 52); x.lineTo(430, 40 + j * 52); x.stroke(); }
    x.fillStyle = '#3fd0e0'; x.font = '600 20px Inter, sans-serif'; x.fillText('SUPERVISÃO', 30, 28);
    ['#3fd0e0', '#8fd3ff', '#eef3f5'].forEach((c, k) => { x.strokeStyle = c; x.lineWidth = 2.5; x.beginPath(); for (let i = 0; i <= 80; i++) { const u = i / 80, v = 170 + k * 40 + 28 * Math.sin(u * 9 + t * (1.2 + k * 0.4) + k * 2) * Math.min(1, lit / n + 0.2); i ? x.lineTo(30 + u * 400, v) : x.moveTo(30, v); } x.stroke(); });
    for (let i = 0; i < n; i++) { const on = i < lit; x.fillStyle = on ? '#3fd0e0' : 'rgba(238,243,245,0.18)'; x.beginPath(); x.arc(470, 56 + i * 32, 8, 0, TAU); x.fill(); x.fillStyle = on ? '#eef3f5' : 'rgba(238,243,245,0.3)'; x.font = '500 17px Inter, sans-serif'; x.fillText(`S-${String(i + 1).padStart(2, '0')}`, 490, 62 + i * 32); x.fillStyle = on ? 'rgba(63,208,224,0.7)' : 'rgba(238,243,245,0.1)'; x.fillRect(560, 50 + i * 32, 50 * (on ? 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + i)) : 0.15), 12); }
    texC.needsUpdate = true;
  };
  draw(0, 0, SENSORS.length);
  return {
    group: g, net, segs, sensors: sens, flows, tecla, draw, screenAt: [0, 1.25, -0.16],
    keyAt: () => tecla.getWorldPosition(new THREE.Vector3()),
    setKey(press) { tecla.position.y = 0.015 - 0.006 * press; },
    setSignal(s, t = 0) { flows.forEach(o => o.f.update(invSmooth((s - o.s0) / o.L), t)); },
    setLit(arr, t = 0) { litN = 0; arr.forEach((v, i) => { if (v > 0.5) litN++; sens[i]?.gl.update(v, t); }); },
    status: () => ({ sensorsLit: litN }),
  };
}

// =================================================================== ferramentas de mão da Task 11
// torquímetro de estalo: origem na boca do soquete (assenta na face da porca); soquete ao longo de −z até a catraca (0,05),
// cano ao longo de +x a partir da catraca (0,36 até a empunhadura, choreo.hydAt.wrench.grip). gira em z por phi.
export function torqueWrench() {
  const M = mats(), g = named(new THREE.Group(), 'torquimetro'); g.userData.prop = 'torquimetro';
  g.add(P(cz(0.0175, 0.042, M.chrome, 6), 0, 0, -0.021), P(cz(0.012, 0.012, M.chrome, 14), 0, 0, -0.046));
  g.add(P(roundedBox(0.06, 0.045, 0.026, 0.008, M.chrome), 0.006, 0, -0.06), P(cz(0.01, 0.006, M.dark, 12), 0.006, 0, -0.075));
  g.add(P(cx(0.011, 0.3, M.chrome, 14), 0.18, 0, -0.06), P(cx(0.014, 0.05, M.steel, 16), 0.27, 0, -0.06));
  const scale = label('Nm', 0.045, 0.012, '#d8dde2', '#15191c', 0.7, 128); scale.position.set(0.27, 0, -0.0745); scale.rotation.y = Math.PI; g.add(scale);
  g.add(P(cx(0.017, 0.12, M.rubber, 18), 0.36, 0, -0.06), P(cx(0.019, 0.012, M.rubber, 18), 0.425, 0, -0.06));
  return { group: g, grip: new THREE.Vector3(0.36, 0, -0.05) };
}
// caneta de tinta (marcador de torque): ponta em 0, corpo ao longo de +z até 0,15; segurada a 0,12 da ponta
export function paintMarker() {
  const M = mats(), g = named(new THREE.Group(), 'caneta-tinta'); g.userData.prop = 'caneta-tinta';
  const b = lathe([[0, 0], [0.003, 0.0], [0.004, 0.008], [0.009, 0.02], [0.009, 0.13], [0.0095, 0.132], [0.0095, 0.15], [0, 0.152]], M.yellow, 16);
  b.rotation.x = Math.PI / 2; g.add(b);
  g.add(P(cz(0.0035, 0.008, M.paintMark, 10), 0, 0, 0.004));
  return { group: g, hold: new THREE.Vector3(0, 0, 0.1217) };
}
// haste de teste de detector: tubo fixo (0,45 abaixo da empunhadura até 0,55 acima), tubo telescópico até o copo, copo de
// fumaça na ponta (abre para cima no eixo da haste); eixo local +y, empunhadura em 0
export function smokePole() {
  const M = mats(), g = named(new THREE.Group(), 'haste-fumaca'); g.userData.prop = 'haste-fumaca';
  g.add(P(K.cyl(0.016, 0.016, 1.0, M.alu, 14), 0, 0.05, 0), P(K.cyl(0.02, 0.02, 0.18, M.rubber, 14), 0, 0.0, 0), P(K.cyl(0.019, 0.016, 0.03, M.rubber, 14), 0, -0.44, 0));
  const inner = new THREE.Group(); inner.add(P(K.cyl(0.011, 0.011, 1.0, M.chrome, 12), 0, -0.5, 0)); g.add(inner);
  const cup = new THREE.Group();
  cup.add(lathe([[0, -0.03], [0.03, -0.03], [0.095, 0.05], [0.095, 0.075], [0.085, 0.075], [0.022, -0.016], [0, -0.016]], M.red, 28));
  cup.add(P(K.cyl(0.03, 0.03, 0.03, M.dark, 14), 0, -0.045, 0)); g.add(cup);
  const puff = fx.paintMist({ seed: 13, origin: [0, 0, 0], dir: [0, 1, 0], color: 0xcfd6da, count: 140, length: 0.22, spread: 0.9 }); cup.add(puff.group);
  return {
    group: g, cup, puff,
    // empunhadura, direção e comprimento da empunhadura ao copo (local do pai)
    set(grip, dir, len, smoke, t = 0) {
      g.position.set(...grip); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
      inner.position.y = len; cup.position.y = len; puff.update(smoke, t);
    },
  };
}
