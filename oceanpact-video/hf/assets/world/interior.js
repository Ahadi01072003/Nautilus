// interior.js — sistemas internos do Parcel dos Reis em corte, revelados pelo raio-X (spec §6, 0:36–1:08):
//   1.2 praça de máquinas: grupo gerador auxiliar, bomba centrífuga e compressor com reservatório, em vista explodida;
//   1.3 quadro elétrico: portas abrem, circuitos acendem em caminho de luz, etiqueta LOTO no disjuntor bloqueado;
//   1.4 unidade hidráulica: fluido em luz pelas linhas e válvulas, cilindro estende;
//   6.1 rede de incêndio: bombas, rede principal, prumada, hidrantes e detectores; acende em vermelho e pressuriza;
//   6.2 tanque em corte: escotilha aberta, ventilação forçada, luminária; vagas para técnico e vigia (pessoas da Task 8);
//   6.3 climatização: unidade de tratamento de ar, ventilador, dutos em corte com partículas de ar, filtro trocado;
//   6.4 automação: sensores como esferas ligados por linhas a uma tela de supervisão (gráfico genérico, sem dados reais).
// Coordenadas locais do navio (x = proa, y = cima, z = boreste; bombordo, −z, é o lado das câmeras do cais).
// Tudo é função pura de t (beats de timeline.js); o grupo só aparece com a frente do raio-X sobre o navio (s.hullCut).
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { worker } from './equipment.js';
import { SPOTS, BERTH, stateAt, shipToWorld } from './director.js';
import { SERVICES, rel } from './timeline.js';

export const FLOOR_Y = 0.4;                                   // piso de corte (acima da linha d'água com folga para o arfagem)
const NEON = K.BRAND.neon, RED = 0xff2a1f, ACCENT = 0xff6a1a, ICE = 0xe8f6ff;
const toLocal = ([x, y, z]) => [-(z - BERTH.z), y, x - BERTH.x];
const B = (code) => SERVICES.find(b => b.code === code);
const pulse = (t, a, b, c, d) => K.smooth(K.range(t, a, b)) * (1 - K.smooth(K.range(t, c, d)));
const r3 = (v) => Math.round(v * 1000) / 1000;

// ---------- auxiliares de geometria ----------
const P = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const cx = (r, len, m, seg = 20) => { const c = K.cyl(r, r, len, m, seg); c.rotation.z = Math.PI / 2; return c; };   // cilindro ao longo de x
const cz = (r, len, m, seg = 20) => { const c = K.cyl(r, r, len, m, seg); c.rotation.x = Math.PI / 2; return c; };   // cilindro ao longo de z
const grp = (...ch) => { const g = new THREE.Group(); ch.forEach(c => c && g.add(c)); return g; };
// cantos arredondados: troca cada vértice interno por dois pontos a r dele (a Catmull-Rom faz a curva)
function fillet(pts, r = 0.25) {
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
function pipe(pts, r, m, bend = 0.25) {
  const c = new THREE.CatmullRomCurve3(fillet(pts, bend).map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(c, Math.max(24, Math.ceil(c.getLength() * 6)), r, 10, false), m);
  mesh.castShadow = mesh.receiveShadow = true; mesh.userData.noEdges = true; return mesh;
}
const flow = (pts, color, o = {}) => fx.flowLine(fillet(pts, o.bend ?? 0.25), color, o);
function label(text, w, h, bg, fg, font = 0.36) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.max(32, Math.round(256 * h / w)); const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = fg; x.font = `700 ${Math.round(cv.height * font)}px Inter, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle'; text.split('\n').forEach((l, i, a) => x.fillText(l, cv.width / 2, cv.height * (i + 0.5) / a.length + 1));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), K.realize(new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 })));
  m.userData.noEdges = true; return m;
}

function mats() {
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
    yellow: K.mat(0xd8a417, { tri: 'painted', rough: 0.55, metal: 0.3, aS: 0.3 }),
    white: K.mat(0xd9dde0, { tri: 'painted', rough: 0.5, metal: 0.3, aS: 0.2, ...em(0x8d969c) }),
    cabinet: K.mat(0x9aa3aa, { tri: 'painted', rough: 0.45, metal: 0.45, aS: 0.25, nS: 0.3, ...em(0x5f6a72) }),
    plate: K.mat(0xc9cdd0, { tri: 'sheet', rough: 0.4, metal: 0.7, aS: 0.2 }),
    breaker: K.mat(0x30363c, { rough: 0.5, metal: 0.2 }),
    hyd: K.mat(0x46607a, { tri: 'painted', rough: 0.5, metal: 0.4, aS: 0.3, ...em(0x2e4c66) }),
    alu: K.mat(0xb8bec4, { rough: 0.3, metal: 0.85 }),
    red: K.mat(0xb3201b, { tri: 'painted', rough: 0.45, metal: 0.35, aS: 0.25, ...em(0x7a0e0a, 0.3) }),
    tankWall: K.mat(0xbfc3c0, { tri: 'painted', rough: 0.6, metal: 0.3, aS: 0.45, nS: 0.5, ...em(0x6d726f, 0.1) }),
    sludge: K.mat(0x3b3125, { rough: 0.25, metal: 0.1 }),
    duct: K.mat(0xc7ccd0, { tri: 'sheet', triScale: 2, rough: 0.35, metal: 0.75, aS: 0.25, nS: 0.4, ...em(0x6d767c, 0.1) }),
    ahu: K.mat(0xcfd3d5, { tri: 'painted', rough: 0.5, metal: 0.35, aS: 0.2, ...em(0x7f878c) }),
    dark: K.mat(0x15191c, { rough: 0.6, metal: 0.3 }),
    rubber: K.mat(0x121314, { rough: 0.9 }),
    ventDuct: K.mat(0xe0b21a, { rough: 0.7, ...em(0xe0b21a, 0.15) }),
    neonM: K.mat(NEON, { rough: 0.3, emissive: NEON, ei: 2.2 }),
    redLed: K.mat(RED, { rough: 0.3, emissive: RED, ei: 2.0 }),
  };
}

// partes móveis da vista explodida: base + direção·e, com giro contínuo opcional
function mover(list, o, dir = [0, 0, 0], spin = null, tilt = null) {
  list.push({ o, base: o.position.clone(), r0: o.rotation.clone(), dir: new THREE.Vector3(...dir), spin, tilt }); return o;
}

// ======================= 1.2 praça de máquinas =======================
function genset(M, mv) {
  const g = new THREE.Group();
  [-0.5, 0.5].forEach(z => g.add(P(K.box(4.9, 0.22, 0.16, M.engineDark), 0, 0.11, z)));
  [-2.2, -0.8, 0.8, 2.2].forEach(x => { g.add(P(K.box(0.14, 0.18, 1.12, M.engineDark), x, 0.11, 0)); [-0.5, 0.5].forEach(z => g.add(P(K.cyl(0.07, 0.08, 0.08, M.rubber, 10), x, 0.26, z))); });
  // motor diesel de 6 cilindros em linha (frente em x = −2,3)
  g.add(P(K.box(2.1, 0.3, 0.62, M.engineDark), -1.2, 0.42, 0));                         // cárter
  g.add(P(K.box(2.2, 0.6, 0.86, M.engine), -1.2, 0.87, 0));                             // bloco inferior
  g.add(P(K.box(2.0, 0.42, 0.74, M.engine), -1.2, 1.38, 0));                            // bloco dos cilindros
  for (let i = 0; i < 6; i++) g.add(P(K.box(0.05, 0.38, 0.78, M.engineDark), -2.05 + i * 0.34, 1.38, 0));   // nervuras
  const head = P(K.box(2.0, 0.2, 0.8, M.engine), -1.2, 1.69, 0); g.add(head); mover(mv, head, [0, 0.65, 0], null, ['z', 0.06]);   // cabeçote
  [-1.86, -1.2, -0.54].forEach((x, i) => { const rc = grp(P(K.box(0.6, 0.13, 0.46, M.teal), 0, 0, 0)); for (let k = -2; k <= 2; k++) rc.add(P(K.box(0.56, 0.02, 0.02, M.engineDark), 0, 0.07, k * 0.08)); rc.position.set(x, 1.86, 0); g.add(rc); mover(mv, rc, [0, 1.15 + i * 0.12, 0], null, ['x', 0.12 * (i - 1)]); });
  // coletor de escape (bombordo) com 6 ramais
  const ex = grp(cx(0.07, 2.0, M.exhaust, 12)); for (let i = 0; i < 6; i++) ex.add(P(cz(0.045, 0.18, M.exhaust, 10), -0.85 + i * 0.34, 0, 0.1));
  ex.position.set(-1.2, 1.48, -0.5); g.add(ex); mover(mv, ex, [0, 0.25, -0.55]);
  // turbocompressor (caracol) + filtro de ar, na frente
  const tb = new THREE.Group();
  const snail = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.08, 10, 24), M.exhaust); snail.castShadow = true; tb.add(snail);
  tb.add(P(cz(0.12, 0.24, M.alu, 18), 0, 0, 0.12));
  const wheel = P(cz(0.09, 0.03, M.chrome, 12), 0, 0, -0.1); tb.add(wheel);
  tb.add(P(cx(0.15, 0.36, M.dark, 18), -0.3, 0.05, 0.12));                              // filtro de ar
  tb.position.set(-2.45, 1.58, -0.3); g.add(tb); mover(mv, tb, [-0.45, 0.35, -0.8], ['z', 22]);
  const hx = grp(cx(0.16, 1.4, M.teal, 18), P(cx(0.18, 0.08, M.engineDark, 18), -0.7, 0, 0), P(cx(0.18, 0.08, M.engineDark, 18), 0.7, 0, 0));
  hx.position.set(-1.2, 1.27, 0.58); g.add(hx); mover(mv, hx, [0, 0.6, 0.45]);          // trocador de calor
  const pul = grp(cx(0.22, 0.06, M.engineDark, 24), P(cx(0.16, 0.08, M.steel, 20), -0.06, 0, 0));
  for (let k = 0; k < 4; k++) { const sp = P(K.box(0.02, 0.36, 0.04, M.steel), -0.04, 0, 0); sp.rotation.x = k * Math.PI / 4; pul.add(sp); }
  pul.position.set(-2.36, 0.8, 0); g.add(pul); mover(mv, pul, [-0.5, 0, 0], ['x', 14]);   // polia e amortecedor
  g.add(P(cx(0.5, 0.24, M.engineDark, 28), -0.05, 0.92, 0));                           // carcaça do volante
  // alternador (teal da marca): carcaça desliza para a frente; o rotor sai girando
  const alt = grp(cx(0.47, 1.3, M.teal, 32));
  for (let k = -2; k <= 2; k++) alt.add(P(cx(0.49, 0.04, M.engineDark, 32), k * 0.26, 0, 0));
  alt.add(P(K.box(0.48, 0.3, 0.42, M.teal), 0.05, 0.6, 0), P(cx(0.42, 0.05, M.dark, 28), 0.66, 0, 0));
  alt.position.set(0.75, 0.92, 0); g.add(alt); mover(mv, alt, [1.1, 0, 0]);
  const rotor = grp(cx(0.33, 1.05, M.copper, 24)); for (let k = 0; k < 8; k++) { const b = P(K.box(1.0, 0.05, 0.08, M.steel), 0, 0, 0); b.rotation.x = k * Math.PI / 4; b.position.set(0, Math.cos(k * Math.PI / 4) * 0.3, Math.sin(k * Math.PI / 4) * 0.3); rotor.add(b); }
  rotor.add(P(cx(0.06, 1.7, M.chrome, 12), 0, 0, 0));
  rotor.position.set(0.75, 0.92, 0); g.add(rotor); mover(mv, rotor, [2.0, 0, 0], ['x', 9]);
  return g;
}
function pump(M, mv) {
  const g = new THREE.Group();
  g.add(P(K.box(1.8, 0.12, 0.64, M.engineDark), 0, 0.06, 0));
  const mot = grp(cx(0.24, 0.62, M.teal, 24), P(cx(0.25, 0.14, M.dark, 24), -0.38, 0, 0), P(K.box(0.2, 0.16, 0.18, M.teal), 0, 0.28, 0));
  for (let k = 0; k < 10; k++) { const f = P(K.box(0.56, 0.03, 0.03, M.teal), 0, Math.cos(k * 0.628) * 0.245, Math.sin(k * 0.628) * 0.245); mot.add(f); }
  [-0.18, 0.18].forEach(z => mot.add(P(K.box(0.5, 0.08, 0.08, M.engineDark), 0, -0.24, z)));
  mot.position.set(-0.45, 0.38, 0); g.add(mot); mover(mv, mot, [-0.4, 0, 0]);
  g.add(P(K.box(0.3, 0.2, 0.28, M.yellow), 0.02, 0.38, 0), P(cx(0.1, 0.3, M.engineDark, 16), 0.28, 0.38, 0));   // proteção do acoplamento (amarela) e mancal
  const vol = new THREE.Group();
  const scroll = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.1, 12, 28), M.red); scroll.rotation.y = Math.PI / 2; scroll.castShadow = true; vol.add(scroll);
  vol.add(P(cx(0.22, 0.2, M.red, 24), 0, 0, 0), P(K.cyl(0.075, 0.075, 0.42, M.red, 14), 0, 0.3, 0.06), P(K.cyl(0.12, 0.12, 0.03, M.steel, 16), 0, 0.52, 0.06));
  vol.add(P(cx(0.09, 0.32, M.red, 16), 0.24, 0, 0), P(cx(0.14, 0.03, M.steel, 18), 0.4, 0, 0));
  vol.position.set(0.58, 0.38, 0); g.add(vol); mover(mv, vol, [0.75, 0.1, 0]);
  const imp = grp(cx(0.17, 0.03, M.copper, 24)); for (let k = 0; k < 6; k++) { const v = P(K.box(0.05, 0.15, 0.02, M.copper), 0.02, 0, 0); v.rotation.x = k * Math.PI / 3; v.position.set(0.02, Math.cos(k * Math.PI / 3) * 0.08, Math.sin(k * Math.PI / 3) * 0.08); imp.add(v); }
  imp.position.set(0.56, 0.38, 0); g.add(imp); mover(mv, imp, [0.38, 0, 0], ['x', 16]);
  return g;
}
function compressor(M, mv) {
  const g = new THREE.Group();
  g.add(P(K.box(1.35, 0.1, 0.92, M.engineDark), 0, 0.05, 0));
  g.add(P(K.box(1.32, 1.15, 0.03, M.cabinet), 0, 0.68, 0.44), P(K.box(0.03, 1.15, 0.9, M.cabinet), -0.65, 0.68, 0), P(K.box(0.03, 1.15, 0.9, M.cabinet), 0.65, 0.68, 0));
  const top = P(K.box(1.36, 0.05, 0.94, M.cabinet), 0, 1.28, 0); g.add(top); mover(mv, top, [0, 0.85, 0], null, ['z', 0.12]);
  const front = grp(K.box(1.3, 1.12, 0.03, M.cabinet)); for (let k = 0; k < 6; k++) front.add(P(K.box(0.5, 0.03, 0.02, M.dark), 0.3, 0.3 - k * 0.07, -0.02));
  front.add(P(label('COMPRESSOR\nDE AR', 0.42, 0.16, '#01435d', '#ffffff'), -0.32, 0.36, -0.02)); front.children.at(-1).rotation.y = Math.PI;
  front.position.set(0, 0.68, -0.45); g.add(front); mover(mv, front, [0, 0.15, -0.8]);
  // elemento de parafuso (dois rotores que giram), motor e separador de óleo
  [-0.12, 0.12].forEach((z, i) => { const sc = grp(cx(0.11, 0.58, M.alu, 16)); for (let k = 0; k < 5; k++) { const ln = P(K.box(0.6, 0.02, 0.025, M.steel), 0, 0, 0); ln.rotation.x = k * 1.256 + i; ln.position.set(0, Math.cos(k * 1.256 + i) * 0.11, Math.sin(k * 1.256 + i) * 0.11); sc.add(ln); } sc.position.set(-0.15, 0.78, z); g.add(sc); mover(mv, sc, [0, 0.35, -0.25], ['x', i ? -12 : 12]); });
  g.add(P(cx(0.19, 0.5, M.teal, 20), 0.35, 0.5, 0), P(K.cyl(0.12, 0.12, 0.6, M.white, 16), 0.38, 0.95, 0.22));
  // reservatório de ar vertical (tampos abaulados, pés, manômetro, válvula de segurança)
  const rv = new THREE.Group();
  rv.add(P(K.cyl(0.36, 0.36, 1.25, M.white, 28), 0, 0.95, 0));
  [0.325, 1.575].forEach((y, i) => { const d = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 10, 0, Math.PI * 2, i ? 0 : Math.PI / 2, Math.PI / 2), M.white); d.scale.y = 0.42; d.position.y = y; d.castShadow = true; rv.add(d); });
  [0, 2.09, 4.19].forEach(a => rv.add(P(K.box(0.06, 0.34, 0.06, M.engineDark), Math.cos(a) * 0.26, 0.17, Math.sin(a) * 0.26)));
  rv.add(P(cz(0.06, 0.03, M.white, 16), 0, 1.15, -0.37), P(K.cyl(0.03, 0.03, 0.14, M.alu, 8), 0, 1.78, 0));
  rv.add(P(label('AR\n30 bar', 0.28, 0.2, '#ffffff', '#15191c'), 0, 0.78, -0.365)); rv.children.at(-1).rotation.y = Math.PI;
  rv.position.set(-1.15, 0, 0.1); g.add(rv);
  g.add(pipe([[-0.6, 1.0, 0.25], [-0.85, 1.0, 0.25], [-0.85, 1.2, 0.1], [-0.82, 1.2, 0.1]], 0.03, M.steel, 0.08));
  return g;
}

// ======================= 1.3 quadro elétrico =======================
function switchboard(M) {
  const g = new THREE.Group(), N = 4, W = 0.8, H = 2.1, D = 0.6, doors = [], paths = [];
  const xs = (i) => (i - (N - 1) / 2) * W;
  for (let i = 0; i < N; i++) {
    const x = xs(i);
    g.add(P(K.box(W, 0.1, D, M.dark), x, 0.05, 0), P(K.box(W, 0.04, D, M.cabinet), x, H + 0.08, 0), P(K.box(W, H, 0.04, M.cabinet), x, H / 2 + 0.1, D / 2 - 0.02));
    g.add(P(K.box(0.03, H, D, M.cabinet), x - W / 2 + 0.015, H / 2 + 0.1, 0));
    g.add(P(K.box(W - 0.08, H - 0.25, 0.02, M.plate), x, H / 2 + 0.1, D / 2 - 0.08));
    const pz = D / 2 - 0.1;   // frente da placa de montagem
    if (i === 0) {   // disjuntor geral (ACB): caixa grande com alavanca e visor
      g.add(P(K.box(0.56, 0.46, 0.26, M.breaker), x, 1.15, pz - 0.13), P(K.box(0.12, 0.05, 0.06, M.dark), x, 1.0, pz - 0.29), P(K.box(0.18, 0.1, 0.01, M.neonM), x + 0.12, 1.3, pz - 0.265));
    } else {
      for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
        g.add(P(K.box(0.12, 0.17, 0.08, M.breaker), x - 0.24 + c * 0.16, 0.55 + r * 0.29, pz - 0.04));
        g.add(P(K.box(0.03, 0.05, 0.04, M.white), x - 0.24 + c * 0.16, 0.57 + r * 0.29, pz - 0.1));
      }
    }
    // caminho de luz: do barramento até cada fileira e aos prensa-cabos
    paths.push([[x, H - 0.1, pz - 0.14], [x, 0.45, pz - 0.14], [x, 0.2, pz - 0.04]]);
    // porta articulada na aresta de ré (abre para bombordo, −z)
    const hinge = new THREE.Group(); hinge.position.set(x - W / 2 + 0.01, H / 2 + 0.1, -D / 2 - 0.015);
    const door = P(K.box(W - 0.02, H - 0.04, 0.025, M.cabinet), (W - 0.02) / 2, 0, 0); hinge.add(door);
    hinge.add(P(K.box(0.03, 0.18, 0.04, M.dark), W - 0.1, 0, -0.03), P(K.box(0.3, 0.2, 0.01, M.dark), (W - 0.02) / 2, -0.6, -0.014));
    const tag = label(`QE-${i + 1}`, 0.22, 0.08, '#01435d', '#ffffff'); tag.position.set((W - 0.02) / 2, 0.82, -0.015); tag.rotation.y = Math.PI; hinge.add(tag);
    const warn = label('⚡ 440 V', 0.2, 0.09, '#ffd21a', '#111111'); warn.position.set((W - 0.02) / 2, 0.62, -0.015); warn.rotation.y = Math.PI; hinge.add(warn);
    g.add(hinge); doors.push(hinge);
  }
  // barramentos de cobre no alto, de ponta a ponta
  [0, 1, 2].forEach(k => g.add(P(K.box(W * N - 0.1, 0.05, 0.012, M.copper), 0, H - 0.05 - k * 0.07, D / 2 - 0.2)));
  paths.unshift([[xs(0), 1.15, D / 2 - 0.24], [xs(0), H - 0.1, D / 2 - 0.24], [xs(N - 1), H - 0.1, D / 2 - 0.24]]);
  // eletrocalha até o teto (escada com feixe de cabos)
  [-0.25, 0.25].forEach(z => g.add(P(K.box(W * N, 0.06, 0.02, M.steel), 0, H + 0.6, z)));
  for (let x = -1.5; x <= 1.5; x += 0.3) g.add(P(K.box(0.03, 0.02, 0.5, M.steel), x, H + 0.57, 0));
  [-0.12, 0, 0.12].forEach(z => g.add(P(cx(0.035, W * N, M.dark, 8), 0, H + 0.64, z)));
  [-1.1, -0.3, 0.5, 1.3].forEach(x => g.add(P(K.cyl(0.05, 0.05, 0.5, M.dark, 8), x, H + 0.35, 0.1)));
  // LOTO: cadeado vermelho, etiqueta "PERIGO — NÃO OPERE" e garra amarela no disjuntor bloqueado (seção 3)
  const loto = new THREE.Group(), lx = xs(2) - 0.08, ly = 0.57 + 2 * 0.29, lz = D / 2 - 0.1 - 0.13;
  loto.add(P(K.box(0.07, 0.03, 0.02, M.yellow), 0, 0.05, 0), P(K.box(0.055, 0.065, 0.03, M.red), 0, -0.04, -0.01));
  const sh = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 12, Math.PI), M.chrome); sh.position.set(0, 0, -0.01); loto.add(sh);
  const tg = label('PERIGO\nNÃO OPERE', 0.08, 0.14, '#c81e1e', '#ffffff', 0.3); tg.position.set(0.015, -0.16, -0.03); tg.rotation.y = Math.PI; loto.add(tg);
  loto.position.set(lx, ly, lz); g.add(loto);
  const lotoGlow = fx.glowSprite(ACCENT, 0.5); lotoGlow.group.position.set(lx, ly - 0.1, lz - 0.06); g.add(lotoGlow.group);
  return { group: g, doors, paths, loto, lotoGlow };
}

// ======================= 1.4 unidade hidráulica e cilindro =======================
function hydraulics(M) {
  const g = new THREE.Group();
  [-0.6, 0.6].forEach(x => [-0.38, 0.38].forEach(z => g.add(P(K.box(0.08, 0.1, 0.08, M.engineDark), x, 0.05, z))));
  g.add(P(K.box(1.4, 0.75, 0.9, M.hyd), 0, 0.475, 0), P(K.box(1.44, 0.04, 0.94, M.hyd), 0, 0.87, 0));
  g.add(P(K.box(0.08, 0.3, 0.02, M.dark), -0.4, 0.5, -0.46), P(K.box(0.05, 0.2, 0.01, K.mat(0xc98a1a, { rough: 0.2, emissive: 0xc98a1a, ei: 0.4 })), -0.4, 0.48, -0.47));   // visor de nível (óleo âmbar)
  g.add(P(label('UNIDADE\nHIDRÁULICA', 0.4, 0.18, '#01435d', '#ffffff'), 0.25, 0.55, -0.456)); g.children.at(-1).rotation.y = Math.PI;
  g.add(P(cx(0.18, 0.5, M.teal, 20), -0.32, 1.1, 0.12), P(cx(0.14, 0.18, M.alu, 18), 0.02, 1.1, 0.12), P(K.box(0.2, 0.2, 0.2, M.alu), 0.2, 1.1, 0.12));
  g.add(P(K.cyl(0.08, 0.08, 0.35, M.dark, 14), 0.52, 1.07, 0.28));                                         // filtro de retorno
  g.add(P(K.box(0.52, 0.2, 0.28, M.alu), 0.36, 1.0, -0.22));                                                // bloco manifold
  [0.18, 0.3, 0.42, 0.54].forEach(x => { g.add(P(K.box(0.08, 0.07, 0.1, M.steel), x, 1.13, -0.22), P(K.cyl(0.04, 0.04, 0.12, M.dark, 12), x, 1.25, -0.22)); });   // válvulas solenoides
  [0.22, 0.46].forEach(x => { g.add(P(cz(0.05, 0.03, M.steel, 16), x, 1.0, -0.38), P(cz(0.042, 0.005, M.white, 16), x, 1.0, -0.4)); });                        // manômetros
  // bancada do cilindro: barra, haste cromada e bloco de carga que avança
  const rig = new THREE.Group(); rig.position.set(1.9, 0, 0);
  [-0.4, 1.2].forEach(x => rig.add(P(K.box(0.14, 0.95, 0.4, M.engineDark), x, 0.475, 0)));
  rig.add(P(K.box(2.2, 0.08, 0.4, M.engineDark), 0.4, 0.04, 0));
  rig.add(P(cx(0.11, 1.0, M.hyd, 20), 0.1, 0.95, 0), P(cx(0.13, 0.06, M.steel, 20), -0.4, 0.95, 0), P(cx(0.13, 0.06, M.steel, 20), 0.6, 0.95, 0));
  const rod = new THREE.Group(); rod.add(P(cx(0.045, 1.0, M.chrome, 14), 0, 0, 0), P(K.box(0.3, 0.5, 0.45, M.cabinet), 0.62, 0, 0), P(cx(0.07, 0.1, M.steel, 14), 0.45, 0, 0));
  rod.position.set(0.6 + 0.0, 0.95, 0); rig.add(rod); g.add(rig);
  // linhas de pressão (P) e retorno (T) do manifold às duas câmaras do cilindro
  const pPath = [[0.6, 1.0, -0.22], [0.9, 1.0, -0.22], [0.9, 1.25, -0.22], [1.55, 1.25, -0.22], [1.55, 1.05, -0.1], [1.6, 1.05, -0.05]];
  const tPath = [[0.6, 0.95, -0.3], [0.85, 0.95, -0.36], [0.85, 0.7, -0.36], [2.45, 0.7, -0.36], [2.45, 1.0, -0.14], [2.4, 1.05, -0.08]];
  g.add(pipe(pPath, 0.022, M.steel, 0.1), pipe(tPath, 0.022, M.steel, 0.1));
  return { group: g, rod, pPath, tPath, rodX0: 0.6 };
}

// ======================= 6.1 rede de incêndio =======================
function fireNet(M) {
  const g = new THREE.Group(), pumps = new THREE.Group(), main = new THREE.Group(), riserG = new THREE.Group(), deck = new THREE.Group();
  const Z = -7.0, Y = 2.45;   // sob o convés principal de ré (topo do casco em y local 3,4 → teto livre ≈ 3,0 acima do piso)
  [-0.8, 0.8].forEach(z => {   // duas bombas verticais em linha (motor em cima)
    pumps.add(P(K.box(0.7, 0.1, 0.7, M.engineDark), 0, 0.05, z), P(K.cyl(0.24, 0.24, 0.5, M.red, 24), 0, 0.38, z), P(K.cyl(0.26, 0.26, 0.06, M.steel, 24), 0, 0.66, z));
    pumps.add(P(K.cyl(0.2, 0.2, 0.62, M.white, 24), 0, 1.0, z), P(K.cyl(0.21, 0.18, 0.12, M.dark, 24), 0, 1.37, z));
    pumps.add(P(cx(0.08, 0.5, M.red, 14), 0.35, 0.38, z));
  });
  pumps.add(P(label('BOMBAS DE\nINCÊNDIO', 0.5, 0.2, '#b3201b', '#ffffff'), 0, 1.0, -1.03)); pumps.children.at(-1).rotation.y = Math.PI;
  const dis = [[0.6, 0.38, -0.8], [0.9, 0.38, -0.8], [0.9, Y, -0.8], [0.9, Y, Z]];
  pumps.add(pipe([[0.6, 0.38, 0.8], [0.9, 0.38, 0.8], [0.9, 0.38, -0.8]], 0.07, M.red, 0.2), pipe(dis, 0.08, M.red, 0.3));
  main.add(pipe([[-40, Y, Z], [23, Y, Z]], 0.075, M.red));
  for (let x = -38; x <= 22; x += 3) main.add(P(K.box(0.06, 0.25, 0.12, M.engineDark), x, Y + 0.16, Z));       // suportes
  // ramais até hidrantes no convés (válvula angular com volante e mangueira enrolada)
  const hyd = [-36, -20, -6];
  hyd.forEach(x => {
    deck.add(pipe([[x, Y, Z], [x, Y + 1.25, Z]], 0.06, M.red));
    deck.add(P(K.cyl(0.09, 0.09, 0.2, M.red, 14), x, Y + 1.35, Z), P(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 16), M.red), x, Y + 1.5, Z));
    deck.children.at(-1).rotation.x = Math.PI / 2;
    const reel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 20), M.red); reel.position.set(x + 0.5, Y + 1.35, Z); reel.rotation.y = Math.PI / 2; deck.add(reel);
  });
  // prumada para a superestrutura com armários de mangueira em cada convés
  const RX = 12, RZ = -5.6;
  riserG.add(pipe([[RX, Y, Z], [RX, Y, RZ]], 0.07, M.red), pipe([[RX, Y, RZ], [RX, 16.5, RZ]], 0.07, M.red));   // derivação + prumada (curva: luva)
  riserG.add(P(new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), M.red), RX, Y, RZ));
  [6.2, 9.2, 12.2, 15.2].forEach(y => { riserG.add(P(K.box(0.6, 0.8, 0.25, M.red), RX + 0.5, y, RZ - 0.1)); riserG.add(P(K.box(0.4, 0.3, 0.01, K.mat(0xe9ecee, { rough: 0.3, opacity: 0.6 })), RX + 0.5, y + 0.1, RZ - 0.23)); });
  g.add(pumps, main, riserG, deck);
  // detectores de fumaça (cúpulas no teto) com LED vermelho
  const DET = [[-31, 2.88, -1], [-26, 2.88, 1.5], [-14, 2.88, -1], [-9, 2.88, 1], [-3, 2.88, 2], [8, 2.88, -2], [12, 8.3, -2], [22, 14.6, -2]];
  const leds = DET.map(([x, y, z]) => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.white); d.position.set(x, y, z); g.add(d);
    const gl = fx.glowSprite(RED, 0.45); gl.group.position.set(x, y - 0.08, z); g.add(gl.group); return gl;
  });
  const network = [dis.map(p => [p[0] - 3, p[1] + FLOOR_Y, p[2]]), [[-3 + 0.9, Y + FLOOR_Y, Z], [-40, Y + FLOOR_Y, Z]], [[-3 + 0.9, Y + FLOOR_Y, Z], [23, Y + FLOOR_Y, Z]], [[RX, Y + FLOOR_Y, Z], [RX, Y + FLOOR_Y, RZ], [RX, 16.5 + FLOOR_Y, RZ]],
    ...hyd.map(x => [[x, Y + FLOOR_Y, Z], [x, Y + 1.25 + FLOOR_Y, Z]])];
  return { group: g, pumps, main, riserG, deck, leds, network };
}

// ======================= 6.2 tanque em corte =======================
function tank(M) {
  const g = new THREE.Group(), L = 4.4, H = 2.8, W = 3.4;
  g.add(P(K.box(L, 0.06, W, M.tankWall), 0, 0.03, 0));                                                     // fundo
  g.add(P(K.box(L, H, 0.06, M.tankWall), 0, H / 2, W / 2), P(K.box(0.06, H, W, M.tankWall), -L / 2, H / 2, 0), P(K.box(0.06, H, W, M.tankWall), L / 2, H / 2, 0));
  g.add(P(K.box(L, 0.5, 0.06, M.tankWall), 0, 0.25, -W / 2));                                              // costado de bombordo cortado
  g.add(P(K.box(L, 0.025, 0.07, M.neonM), 0, 0.5, -W / 2));                                                // aresta do corte em luz
  // teto com abertura de visita (0,6 × 0,6) em x = −1,2, z = −0,6
  const hx = -1.2, hz = -0.6;
  g.add(P(K.box(L / 2 + hx - 0.3, 0.06, W, M.tankWall), (-L / 2 + hx - 0.3) / 2, H, 0), P(K.box(L / 2 - hx - 0.3, 0.06, W, M.tankWall), (L / 2 + hx + 0.3) / 2, H, 0));
  g.add(P(K.box(0.6, 0.06, W / 2 + hz - 0.3, M.tankWall), hx, H, (-W / 2 + hz - 0.3) / 2), P(K.box(0.6, 0.06, W / 2 - hz - 0.3, M.tankWall), hx, H, (W / 2 + hz + 0.3) / 2));
  for (let x = -L / 2 + 0.6; x < L / 2; x += 0.6) g.add(P(K.box(0.04, H - 0.1, 0.12, M.tankWall), x, H / 2, W / 2 - 0.09));   // reforços
  for (let z = -W / 2 + 0.6; z < W / 2; z += 0.6) g.add(P(K.box(0.12, H - 0.1, 0.04, M.tankWall), L / 2 - 0.09, H / 2, z));
  const sl = new THREE.Mesh(new THREE.CircleGeometry(1, 28), M.sludge); sl.rotation.x = -Math.PI / 2; sl.scale.set(1.5, 0.9, 1); sl.position.set(0.5, 0.065, 0.4); g.add(sl);   // borra no fundo
  // braçola, tampa aberta e escada
  [[0, -0.33], [0, 0.33]].forEach(([dx, dz]) => g.add(P(K.box(0.72, 0.25, 0.06, M.tankWall), hx + dx, H + 0.15, hz + dz)));
  [[-0.33, 0], [0.33, 0]].forEach(([dx, dz]) => g.add(P(K.box(0.06, 0.25, 0.72, M.tankWall), hx + dx, H + 0.15, hz + dz)));
  const lid = new THREE.Group(); lid.position.set(hx - 0.36, H + 0.28, hz); const lp = P(K.box(0.74, 0.04, 0.74, M.tankWall), -0.37, 0, 0); lid.add(lp); lid.rotation.z = -1.9; g.add(lid);
  [-0.18, 0.18].forEach(dz => g.add(P(K.box(0.03, H, 0.03, M.steel), hx + 0.24, H / 2, hz + dz)));
  for (let y = 0.3; y < H; y += 0.3) g.add(P(K.box(0.03, 0.03, 0.36, M.steel), hx + 0.24, y, hz));
  // ventilação forçada: soprador sobre o teto (lado oposto ao vigia) e duto flexível amarelo que entra pela escotilha
  const bw = new THREE.Group(); bw.position.set(hx + 1.45, H + 0.03, hz + 0.1);
  bw.add(P(K.box(0.62, 0.05, 0.46, M.engineDark), 0, 0.025, 0), P(cx(0.22, 0.34, M.yellow, 20), 0, 0.3, 0), P(cx(0.15, 0.22, M.dark, 16), 0.28, 0.3, 0), P(cx(0.13, 0.12, M.yellow, 16), -0.22, 0.3, 0));
  [-0.2, 0.2].forEach(z => bw.add(P(K.box(0.05, 0.12, 0.05, M.engineDark), 0, 0.1, z))); g.add(bw);
  const vd = new THREE.CatmullRomCurve3([[hx + 1.17, H + 0.33, hz + 0.1], [hx + 0.75, H + 0.6, hz + 0.02], [hx + 0.12, H + 0.45, hz - 0.04], [hx - 0.02, H - 0.1, hz], [hx - 0.05, 1.6, hz], [hx + 0.2, 0.7, hz + 0.3]].map(p => new THREE.Vector3(...p)));
  const vm = new THREE.Mesh(new THREE.TubeGeometry(vd, 64, 0.12, 12, false), M.ventDuct); vm.castShadow = true; g.add(vm);
  for (let k = 0.05; k < 1; k += 0.06) { const p = vd.getPointAt(k), tg = vd.getTangentAt(k); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.012, 5, 14), M.yellow); ring.position.copy(p); ring.lookAt(p.clone().add(tg)); g.add(ring); }
  // luminária à prova de explosão pendurada
  g.add(P(K.cyl(0.006, 0.006, 0.6, M.dark, 6), 0.8, H - 0.3, 0.3), P(K.cyl(0.1, 0.12, 0.22, M.yellow, 14), 0.8, H - 0.7, 0.3));
  const lamp = fx.glowSprite(0xffd9a0, 2.6); lamp.group.position.set(0.8, H - 0.82, 0.3); g.add(lamp.group);
  const det = fx.glowSprite(ACCENT, 0.35); g.add(det.group);   // detector de gás no peito do técnico (posicionado em update)
  const slots = { tankTech: [0.55, 0.06, 0.15], hatchWatch: [hx - 0.75, H + 0.03, hz - 0.35] };
  return { group: g, lamp, det, slots };
}

// ======================= 6.3 climatização =======================
function hvac(M) {
  const g = new THREE.Group();
  g.add(P(K.box(9.5, 0.12, 4.6, M.floor), 1.6, -0.06, 0.6));                                             // piso técnico
  // UTA: plenum de entrada, filtro, serpentina e ventilador (x de −1,4 a 1,4), portas de acesso em bombordo
  const secs = [[-1.05, 0.7, 'ENTRADA'], [-0.45, 0.5, 'FILTRO'], [0.1, 0.6, 'SERPENTINA'], [0.9, 1.0, 'VENTILADOR']];
  secs.forEach(([x, w, n]) => {
    g.add(P(K.box(w - 0.02, 1.4, 1.2, M.ahu), x, 0.8, 0));
    g.add(P(K.box(w, 0.04, 1.24, M.engineDark), x, 0.08, 0), P(K.box(0.03, 1.42, 1.22, M.engineDark), x - w / 2, 0.8, 0));
    const tg = label(n, Math.min(0.46, w - 0.08), 0.08, '#15191c', '#ffffff'); tg.position.set(x, 1.38, -0.605); tg.rotation.y = Math.PI; g.add(tg);
  });
  [-1.05, 0.1].forEach(x => g.add(P(K.box(0.04, 0.18, 0.05, M.dark), x + 0.2, 0.8, -0.62)));
  for (let k = 0; k < 9; k++) g.add(P(K.box(0.52, 1.2, 0.006, M.dark), 0.1, 0.8, -0.58 + k * 0.145));      // aletas da serpentina
  // filtro: moldura com meio pregueado que sai por bombordo e volta trocado
  const filt = new THREE.Group(), media = [];
  filt.add(P(K.box(0.12, 1.24, 0.04, M.engineDark), 0, 0, -0.5), P(K.box(0.12, 1.24, 0.04, M.engineDark), 0, 0, 0.5), P(K.box(0.12, 0.04, 1.04, M.engineDark), 0, 0.6, 0), P(K.box(0.12, 0.04, 1.04, M.engineDark), 0, -0.6, 0));
  const dirty = K.mat(0x8c8070, { rough: 0.95 }), clean = K.mat(0xf2f0e8, { rough: 0.9, emissive: 0x8a8a84, ei: 0.15 });
  // dois meios pregueados (sujo e limpo) trocados por visibilidade — nunca troca de material em tempo de execução (o raio-X clona os materiais)
  const pleats = (m) => { const gp = new THREE.Group(); for (let k = 0; k < 12; k++) { const pl = P(K.box(0.07, 1.16, 0.075, m), (k % 2 ? 0.02 : -0.02), 0, -0.45 + k * 0.082); pl.rotation.y = k % 2 ? 0.5 : -0.5; gp.add(pl); } filt.add(gp); return gp; };
  media.push(pleats(dirty), pleats(clean));
  filt.position.set(-0.45, 0.8, 0); g.add(filt);
  filt.add(P(K.box(0.1, 0.08, 0.06, M.dark), 0, 0.3, -0.56));                                              // puxador
  // ventilador: grade circular em bombordo com rotor de 7 pás que gira
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 8, 28), M.engineDark); ring.position.set(0.9, 0.8, -0.61); g.add(ring);
  const fan = new THREE.Group(); fan.position.set(0.9, 0.8, -0.56);
  for (let k = 0; k < 7; k++) { const b = P(K.box(0.07, 0.34, 0.015, M.alu), 0, 0.19, 0); const arm = new THREE.Group(); arm.rotation.z = k * Math.PI * 2 / 7; b.rotation.y = 0.5; arm.add(b); fan.add(arm); }
  fan.add(P(cz(0.08, 0.08, M.dark, 16), 0, 0, 0)); g.add(fan);
  for (let k = -3; k <= 3; k++) g.add(P(K.box(0.8, 0.012, 0.012, M.engineDark), 0.9, 0.8 + k * 0.1, -0.625));   // grade
  // dutos em corte (canal aberto para bombordo, partículas visíveis por dentro)
  const ducts = new THREE.Group();
  const channel = (x0, x1, y, w = 0.6, h = 0.42) => {
    const L = Math.abs(x1 - x0), xc = (x0 + x1) / 2;
    ducts.add(P(K.box(L, 0.025, w, M.duct), xc, y - h / 2, 0.1), P(K.box(L, 0.025, w, M.duct), xc, y + h / 2, 0.1), P(K.box(L, h, 0.025, M.duct), xc, y, 0.1 + w / 2));
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1.2) ducts.add(P(K.box(0.04, h + 0.06, 0.04, M.engineDark), x, y, 0.1 - w / 2 + 0.02));   // flanges
  };
  channel(1.4, 6.2, 1.9); channel(-4.0, -1.4, 1.9);
  ducts.add(P(K.box(0.6, 0.45, 0.6, M.duct), 1.15, 1.7, 0.1));                                             // descarga do ventilador
  [3.0, 5.0].forEach(x => { ducts.add(P(K.box(0.3, 0.3, 0.3, M.duct), x, 1.45, 0.1), P(K.box(0.5, 0.03, 0.5, M.engineDark), x, 1.29, 0.1)); });   // difusores
  ducts.add(P(K.box(0.6, 0.6, 0.6, M.duct), -1.65, 1.6, 0.1));
  g.add(ducts);
  const supply = [[0.9, 0.8, -0.3], [1.15, 1.6, 0.0], [1.6, 1.9, 0.0], [6.0, 1.9, 0.0]];
  const branch = [[2.4, 1.9, 0.0], [3.0, 1.85, 0.05], [3.0, 1.2, 0.05]];
  const ret = [[-3.9, 1.9, 0.0], [-1.7, 1.9, 0.0], [-1.6, 1.4, 0.0], [-1.2, 0.8, -0.1]];
  return { group: g, filt, media, fan, ducts, supply, branch, ret };
}

// ======================= 6.4 automação =======================
function hmi(M) {
  const g = new THREE.Group();
  g.add(P(K.box(4.2, 0.1, 3.0, M.floor), 0, -0.05, 0.4));
  g.add(P(K.box(1.8, 0.75, 0.75, M.engineDark), 0, 0.375, 0), P(K.box(1.9, 0.05, 0.85, M.dark), 0, 0.77, -0.05));
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.675), K.realize(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
  const bezel = P(K.box(1.28, 0.75, 0.05, M.dark), 0, 0, 0.03);
  const mon = grp(bezel, scr); scr.position.z = 0.0; scr.rotation.y = Math.PI; bezel.position.z = 0.03;
  mon.position.set(0, 1.25, -0.1); mon.rotation.x = 0.18; g.add(mon);
  g.add(P(K.box(0.08, 0.4, 0.08, M.dark), 0, 0.95, 0.0));
  const mini = grp(P(K.box(0.62, 0.4, 0.04, M.dark), 0, 0, 0.02)); mini.position.set(-0.95, 1.05, 0.05); mini.rotation.set(0.2, 0.35, 0); g.add(mini);
  let shown = -1;
  const draw = (t, lit, n) => {   // gráfico genérico: grade, 3 curvas que rolam com t, barras e lista de sensores (sem valores reais)
    const key = Math.round(t * 30) * 16 + lit; if (key === shown) return; shown = key;
    const x = cv.getContext('2d'); x.fillStyle = '#04141a'; x.fillRect(0, 0, 640, 360);
    x.strokeStyle = 'rgba(63,208,224,0.15)'; x.lineWidth = 1; for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(30 + i * 50, 40); x.lineTo(30 + i * 50, 300); x.stroke(); } for (let j = 0; j <= 5; j++) { x.beginPath(); x.moveTo(30, 40 + j * 52); x.lineTo(430, 40 + j * 52); x.stroke(); }
    x.fillStyle = '#3fd0e0'; x.font = '600 20px Inter, sans-serif'; x.fillText('SUPERVISÃO', 30, 28);
    const cols = ['#3fd0e0', '#8fd3ff', '#eef3f5'];
    cols.forEach((c, k) => { x.strokeStyle = c; x.lineWidth = 2.5; x.beginPath(); for (let i = 0; i <= 80; i++) { const u = i / 80, v = 170 + k * 40 + 28 * Math.sin(u * 9 + t * (1.2 + k * 0.4) + k * 2) * Math.min(1, lit / n + 0.2); i ? x.lineTo(30 + u * 400, v) : x.moveTo(30, v); } x.stroke(); });
    for (let i = 0; i < n; i++) { const on = i < lit; x.fillStyle = on ? '#3fd0e0' : 'rgba(238,243,245,0.18)'; x.beginPath(); x.arc(470, 56 + i * 32, 8, 0, Math.PI * 2); x.fill(); x.fillStyle = on ? '#eef3f5' : 'rgba(238,243,245,0.3)'; x.font = '500 17px Inter, sans-serif'; x.fillText(`S-${String(i + 1).padStart(2, '0')}`, 490, 62 + i * 32); x.fillStyle = on ? 'rgba(63,208,224,0.7)' : 'rgba(238,243,245,0.1)'; x.fillRect(560, 50 + i * 32, 50 * (on ? 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + i)) : 0.15), 12); }
    tex.needsUpdate = true;
  };
  draw(0, 0, 8);
  return { group: g, draw, screenAt: [0, 1.25, -0.16] };
}

export function interior(tex = {}, opts = {}) {
  const M = mats(), root = new THREE.Group(); root.name = 'interior';
  const L = (k) => toLocal(SPOTS[k]), mv = [];
  // piso de corte (chapa xadrez escura, linhas de caverna e faixas de circulação amarelas)
  const floorPts = [[-42, -7.2], [-36, -8.6], [16, -8.6], [24, -6.4], [24, 6.4], [16, 8.6], [-36, 8.6], [-42, 7.2]];
  const fg = new THREE.ExtrudeGeometry(new THREE.Shape(floorPts.map(([x, z]) => new THREE.Vector2(x, z))), { depth: 0.12, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, FLOOR_Y, 0);
  const floor = new THREE.Mesh(fg, M.floor); floor.receiveShadow = true; floor.userData.noEdges = true; root.add(floor);
  for (let x = -40.8; x < 23; x += 2.4) root.add(P(K.box(0.05, 0.006, x < -35 || x > 16 ? 13 : 16.6, M.frame), x, FLOOR_Y + 0.003, 0));
  [-5.2, 5.2].forEach(z => root.add(P(K.box(60, 0.008, 0.08, M.walk), -8, FLOOR_Y + 0.004, z)));

  const systems = {};
  const place = (id, g, [x, , z], ry = 0, y = FLOOR_Y) => { g.position.set(x, y, z); g.rotation.y = ry; root.add(g); systems[id] = g; return g; };
  // 1.2: compressor, grupo gerador e bomba em fila ao longo do navio, de frente para bombordo
  const [ex, , ez] = L('engine');
  place('compressor', compressor(M, mv), [ex - 5.0, 0, ez - 0.6]);
  place('genset', genset(M, mv), [ex - 0.4, 0, ez - 0.4]);
  place('pump', pump(M, mv), [ex + 4.6, 0, ez - 0.6]);
  // 1.3 a 6.4
  const sb = switchboard(M); place('switchboard', sb.group, L('panel'));
  const hy = hydraulics(M); place('hpu', hy.group, [L('hpu')[0] - 1.0, 0, L('hpu')[2]]);
  const fn = fireNet(M); fn.group.position.set(0, FLOOR_Y, 0); root.add(fn.group); fn.pumps.position.set(L('firePump')[0], 0, L('firePump')[2]);
  systems.firePumps = fn.pumps; systems.fireMain = fn.main;
  const tk = tank(M); place('tank', tk.group, L('tank'));
  const hv = hvac(M); place('ahu', hv.group, L('hvac'), 0, L('hvac')[1]);
  systems.ducts = hv.ducts;
  const hm = hmi(M); place('hmi', hm.group, L('bridge'), 0, L('bridge')[1] - 0.8);

  // personagens-base no tanque (kit); a Task 8 troca por técnico com EPI completo e vigia (people.at.tankTech/hatchWatch)
  const tech = worker(Math.PI); tech.position.set(...tk.slots.tankTech); tk.group.add(tech);
  const watch = worker(Math.PI * 0.85); watch.position.set(...tk.slots.hatchWatch); tk.group.add(watch);
  tk.det.group.position.set(tk.slots.tankTech[0], tk.slots.tankTech[1] + 1.25, tk.slots.tankTech[2] - 0.16);

  // linhas de luz (cores: neon do raio-X nos sistemas; vermelho na rede de incêndio; laranja na segurança)
  const toRoot = (g, pts) => pts.map(p => new THREE.Vector3(...p).applyMatrix4(g.matrix).toArray());
  root.updateMatrixWorld(true);
  const circuits = sb.paths.map((p, i) => flow(toRoot(sb.group, p), NEON, { width: 0.012, pulses: 6, glow: 3.6, bend: 0.06 }));
  const hydP = flow(toRoot(hy.group, hy.pPath), NEON, { width: 0.03, pulses: 5, bend: 0.08 }), hydT = flow(toRoot(hy.group, hy.tPath), NEON, { width: 0.026, pulses: 3, glow: 1.8, bend: 0.08 });
  const fire = fn.network.map((p) => flow(p, RED, { width: 0.095, pulses: 4, glow: 3.0, speed: 1.4, bend: 0.3 }));
  const air = [hv.supply, hv.branch, hv.ret].map((p, i) => fx.stream(fillet(toRoot(hv.group, p), 0.2), { seed: 11 + i, count: i === 1 ? 50 : 150, speed: 2.2, spread: 0.13, size: 0.06, color: ICE }));
  // sensores (esferas) e linhas até a IHM pelo tronco de cabos do teto
  const SENS = [[-28, 2.9, -1.4], [-44, 2.4, 0], [-14, 2.95, -2.6], [-8.4, 1.9, -2.4], [-3, 2.3, -1.4], [8, 3.0, -3.4], [22, 13.7, -2.7], [40, 1.6, 0]];
  const hmiAt = new THREE.Vector3(...hm.screenAt).applyMatrix4(hm.group.matrix).toArray();
  const sensors = SENS.map(([x, y, z], i) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), M.neonM); s.position.set(x, y, z); root.add(s);
    const gl = fx.glowSprite(NEON, 0.9); gl.group.position.set(x, y, z); root.add(gl.group);
    const trunkY = y > 6 ? y + 0.6 : 3.2;
    const path = y > 6 ? [[x, y, z], [x, trunkY, z], [30, trunkY, -0.6], [30, hmiAt[1] - 0.6, -0.6], [hmiAt[0], hmiAt[1] - 0.6, hmiAt[2] + 0.4], hmiAt]
      : [[x, y, z], [x, trunkY, z], [x, trunkY, -0.6 - i * 0.05], [30, trunkY, -0.6 - i * 0.05], [30, hmiAt[1] - 0.6, -0.6], [hmiAt[0], hmiAt[1] - 0.6, hmiAt[2] + 0.4], hmiAt];
    const line = flow(path, NEON, { width: 0.022, pulses: 5, glow: 2.6, speed: 1.6, bend: 0.4 });
    return { s, gl, line };
  });
  [...circuits, hydP, hydT, ...fire, ...air, ...sensors.map(s => s.line)].forEach(f => root.add(f.group));

  // caixas de cada sistema (coordenadas locais do navio), medidas em repouso
  root.updateMatrixWorld(true);
  const boxes = {};
  for (const [id, g] of Object.entries(systems)) { const b = new THREE.Box3().setFromObject(g); boxes[id] = [b.min.toArray().map(r3), b.max.toArray().map(r3)]; }

  // pose: no grupo do navio (acompanha arfagem e balanço) ou num navio substituto no berço (model_shot, sondas)
  let group = root;
  if (opts.ship) opts.ship.add(root);
  else { group = new THREE.Group(); group.position.set(BERTH.x, 0, BERTH.z); group.rotation.y = BERTH.ry; group.add(root); }

  const b12 = B('1.2'), b13 = B('1.3'), b14 = B('1.4'), b61 = B('6.1'), b62 = B('6.2'), b63 = B('6.3'), b64 = B('6.4');
  let last = {};
  function update(s) {
    const t = s.t, sv = s.svc;
    root.visible = s.hullCut > -60;
    // 1.2 vista explodida (as peças giram e se separam, depois voltam)
    const e = pulse(t, b12.t0 + 0.7, b12.t0 + 1.8, b12.t1 - 1.3, b12.t1 - 0.3);
    for (const p of mv) {
      p.o.position.copy(p.base).addScaledVector(p.dir, e);
      p.o.rotation.copy(p.r0);
      if (p.spin) p.o.rotation[p.spin[0]] += p.spin[1] * t;
      if (p.tilt) p.o.rotation[p.tilt[0]] += p.tilt[1] * e;
    }
    // 1.3 portas, caminhos de luz e LOTO
    const doors = pulse(t, b13.t0 + 0.4, b13.t0 + 1.2, b13.t1 - 0.6, b13.t1 + 0.1);
    sb.doors.forEach(h => { h.rotation.y = doors * 1.85; });
    const cFill = K.smooth(K.range(t, b13.t0 + 1.0, b13.t0 + 1.9)) * (doors > 0.5 ? 1 : 0);
    circuits.forEach((c, i) => c.update(K.clamp01(cFill * 1.25 - i * 0.06), t));
    const loto = sv['1.3'] ?? 0; sb.loto.visible = loto > 0.02; sb.loto.scale.setScalar(Math.max(0.001, K.smooth(loto * 1.4)));
    sb.lotoGlow.update(loto * (0.75 + 0.25 * Math.sin(t * 6)), t);
    // 1.4 fluido em luz e cilindro
    const hFill = K.smooth(K.range(t, b14.t0 + 0.2, b14.t0 + 1.0)) * (sv['1.4'] ?? 0);
    hydP.update(hFill, t); hydT.update(K.clamp01(hFill * 1.2 - 0.2), t);
    const rod = pulse(t, b14.t0 + 0.6, b14.t0 + 1.8, b14.t1 - 0.5, b14.t1 + 0.3);
    hy.rod.position.x = hy.rodX0 + rod * 0.85;
    // 6.1 rede de incêndio pressuriza a partir das bombas
    const fFill = K.smooth(K.range(t, b61.t0 + 0.3, b61.t0 + 2.2)) * (sv['6.1'] ?? 0);
    fire.forEach((f, i) => f.update(K.clamp01(fFill * 1.3 - (i ? 0.15 + 0.05 * i : 0)), t));
    fn.leds.forEach((l, i) => l.update(fFill > 0.5 ? (0.55 + 0.45 * (Math.sin(t * 7 + i) > 0 ? 1 : 0.3)) * (sv['6.1'] ?? 0) : 0, t));
    // 6.2 tanque: luminária e detector de gás
    const tk2 = sv['6.2'] ?? 0; tk.lamp.update(tk2, t); tk.det.update(tk2 * (0.7 + 0.3 * Math.sin(t * 5)), t);
    // 6.3 ar, ventilador e filtro trocado
    const a = sv['6.3'] ?? 0; air.forEach(f => f.update(a, t));
    const fan = (9 * t) % (Math.PI * 2); hv.fan.rotation.z = fan;
    const filter = pulse(t, b63.t0 + 0.6, b63.t0 + 1.2, b63.t0 + 1.9, b63.t0 + 2.5);
    hv.filt.position.z = -filter * 1.15; hv.filt.position.y = 0.8 + filter * 0.05;
    const swapped = t >= b63.t0 + 1.55; hv.media[0].visible = !swapped; hv.media[1].visible = swapped;
    // 6.4 sensores acendem em sequência e ligam-se à IHM
    const live = (sv['6.4'] ?? 0) > 0.05;
    let lit = 0;
    sensors.forEach((o, i) => {
      const k = live ? K.smooth(K.range(t, b64.t0 + 0.2 + i * 0.18, b64.t0 + 0.5 + i * 0.18)) * (sv['6.4'] ?? 0) : 0;
      if (k > 0.5) lit++;
      o.gl.update(k, t); o.s.scale.setScalar(0.5 + 0.5 * k); o.line.update(K.clamp01(k * 1.1), t);
    });
    hm.draw(t, lit, sensors.length);
    last = { visible: root.visible, explode: r3(e), running: (sv['1.2'] ?? 0) > 0.05, doors: r3(doors), circuits: cFill > 0.05 && doors > 0.5, loto: loto > 0.5,
      hydraulic: hFill > 0.05, rod: r3(rod), fire: r3(fFill), tank: tk2 > 0.5, slots: tk.slots, air: a > 0.3, fan: r3(fan), filter: r3(filter), sensors: lit, hmi: lit > 0, boxes };
  }
  update(stateAt(0));
  const set = ({ t = rel('s1.2', 2) } = {}) => { update(stateAt(t)); root.visible = true; };   // model_shot: pose num instante, sempre visível
  // âncoras do HUD em coordenadas do mundo (navio no berço; a arfagem de 4 cm não pesa no rótulo)
  // obstáculos para a câmera (teste): caixas na pose atual, no espaço do navio — sistemas, prumada e cada peça dos hidrantes
  const inv = new THREE.Matrix4(), bb = new THREE.Box3();
  const obstacles = () => {
    group.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); const out = {};
    const add = (id, o) => { bb.setFromObject(o).applyMatrix4(inv); if (!bb.isEmpty()) out[id] = [bb.min.toArray().map(r3), bb.max.toArray().map(r3)]; };
    for (const [id, o] of Object.entries(systems)) add(id, o);
    fn.riserG.children.forEach((o, i) => add(`prumada${i}`, o)); fn.deck.children.forEach((o, i) => add(`hidrante${i}`, o));
    return out;
  };
  return { group, root, update, set, status: () => ({ ...last, obstacles: obstacles() }), slots: tk.slots, tank: tk.group, placeholders: [tech, watch], det: tk.det, anchors: {
    '1.2': SPOTS.engine, '1.3': SPOTS.panel, '1.4': SPOTS.hpu, '6.1': SPOTS.firePump, '6.2': SPOTS.tank, '6.3': SPOTS.hvac,
    // 6.4: a etiqueta começa na IHM do passadiço e desce com a câmera até o sensor da superestrutura (SENS[6])
    '6.4': (s) => { const a = SPOTS.bridge, b = shipToWorld(...SENS[6]), u = K.smooth(K.range(s.t, b64.t0 + 0.6, b64.t0 + 1.6)); return a.map((v, i) => K.lerp(v, b[i], u)); } } };
}
