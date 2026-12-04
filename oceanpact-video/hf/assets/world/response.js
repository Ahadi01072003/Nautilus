// response.js — barco de resposta OceanPact e barreira de contenção (spec v2 §6.5, Task 7).
//   responseBoat(tex)  barco de ~18 m: casco próprio (loft fechado), casario com vidros, mastro e radar, carretel hidráulico
//                      com a barreira enrolada, rolo de popa, bordas, cabeços e logo no costado. Proa em +x, boreste em +z, linha
//                      d'água em y = 0. Todas as malhas fechadas (portão de integridade); só decalques e esteira são abertos.
//   boomModel()        barreira: flutuadores amarelos a cada 1,5 m (InstancedMesh), manga entre eles, saia abaixo da linha d'água,
//                      cabo de tensão no pé da saia e conectores de alumínio nas pontas; set(deploy, recover, pts, t) refaz tudo.
//   response(tex, o)   módulo do mundo: segue o diretor (s.boat, s.boom) — lançamento pelo rolo de popa, ponta puxada pela equipe
//                      do cais, linha ciano à frente do barco no zenital, recolhimento na desatracação.
import * as THREE from 'three';
import * as K from './kit.js';
import { lib } from './materials.js';
import { roundedBox, sweep, circle, hoseAlong, bolts } from './parts.js';
import { BOOM, BOOM_T, QUAY, stateAt } from './director.js';
import { rel } from './timeline.js';
import { pullAt, BOOM_TIE, BOOM_UNTIE } from './choreo.js';

const TAU = Math.PI * 2;
const shade = (m) => { m.castShadow = true; m.receiveShadow = true; m.userData.solid = true; return m; };
const named = (m, n) => { m.name = n; return m; };
const cyl = (r1, r2, h, mat, seg = 20) => shade(new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat));
const cylZ = (r, h, mat, seg = 24) => shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2), mat));
const put = (o, x, y, z) => { o.position.set(x, y, z); return o; };

// ---------- casco: seções fechadas de popa (x −9) a proa (x +9), tampas nas pontas ----------
export const HULL = {
  len: 18, half: 2.8,
  hb: (x) => x <= 1 ? 2.8 : 0.06 + 2.74 * Math.pow(Math.max(0, 1 - Math.pow((x - 1) / 8, 1.8)), 0.62),
  sheer: (x) => 1.35 + (x > 1 ? 0.5 * ((x - 1) / 8) ** 2 : 0),
  keel: (x) => x > 2 ? -1.05 + 1.45 * ((x - 2) / 7) ** 2 : -1.05 + 0.3 * ((2 - x) / 11) ** 2,
  chine: (x) => x > 1 ? -0.5 + 0.95 * Math.pow((x - 1) / 8, 1.6) : -0.5 + 0.1 * ((1 - x) / 10),
};
// anel de 18 pontos [y, z]: centro do convés, 8 de boreste, quilha, 8 de bombordo (espelhados)
function hullRing(x) {
  const hb = HULL.hb(x), ys = HULL.sheer(x), yk = HULL.keel(x), yc = Math.max(yk + 0.04, HULL.chine(x));
  const S = [[ys, hb * 0.5], [ys, hb], [ys - 0.07, hb], [ys - 0.42, hb * 0.995], [K.lerp(ys - 0.42, yc, 0.55), hb * 0.988], [yc, hb * 0.97], [yc - 0.06, hb * 0.9], [yk + (yc - yk) * 0.45, hb * 0.45]];
  return [[ys, 0], ...S, [yk, 0], ...S.slice().reverse().map(([y, z]) => [y, -z])];
}
function hullGeometry() {
  const xs = []; for (let i = 0; i <= 44; i++) { const u = i / 44; xs.push(-9 + 18 * (u < 0.5 ? u : 0.5 + (u - 0.5) * (1 - 0.25 * (u - 0.5)) / 0.875)); }
  xs[xs.length - 1] = 9;
  const R = 18, pos = [], deck = [], side = [];
  xs.forEach(x => hullRing(x).forEach(([y, z]) => pos.push(x, y, z)));
  for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k < R; k++) {
    const a = i * R + k, b = i * R + (k + 1) % R, c = (i + 1) * R + k, d = (i + 1) * R + (k + 1) % R;
    const isDeck = k === 0 || k === 1 || k === R - 2 || k === R - 1;   // faixas entre o centro do convés e a borda
    (isDeck ? deck : side).push(a, b, c, b, d, c);
  }
  // tampas (espelho de popa e roda de proa) em leque por um vértice central
  const caps = [];
  [0, xs.length - 1].forEach((i, e) => {
    const ring = hullRing(xs[i]), cy = ring.reduce((s, p) => s + p[0], 0) / R, c = pos.length / 3;
    pos.push(xs[i], cy, 0);
    for (let k = 0; k < R; k++) { const a = i * R + k, b = i * R + (k + 1) % R; e ? caps.push(c, a, b) : caps.push(c, b, a); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // orientação: volume com sinal positivo = normais para fora; senão inverte todos os triângulos
  const all = [...deck, ...side, ...caps];
  let vol = 0; for (let i = 0; i < all.length; i += 3) {
    const p = (j) => new THREE.Vector3(pos[all[j] * 3], pos[all[j] * 3 + 1], pos[all[j] * 3 + 2]);
    vol += p(i).dot(p(i + 1).cross(p(i + 2)));
  }
  const flip = (l) => { if (vol >= 0) return l; const o = []; for (let i = 0; i < l.length; i += 3) o.push(l[i], l[i + 2], l[i + 1]); return o; };
  const D = flip(deck), Sd = flip([...side, ...caps]);
  g.setIndex([...D, ...Sd]); g.addGroup(0, D.length, 0); g.addGroup(D.length, Sd.length, 1);
  g.computeVertexNormals();
  return g;
}
// pintura do casco por altura local: antiincrustante vermelho, faixa de bota branca, casco azul OceanPact, faixa verde sob a borda
function hullPaint() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.08 });
  const U = { uTeal: { value: new THREE.Color(K.BRAND.teal) }, uGreen: { value: new THREE.Color(K.BRAND.green) }, uRed: { value: new THREE.Color(0x9a2c27) }, uBoot: { value: new THREE.Color(0xe9ecea) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHP; uniform vec3 uTeal, uGreen, uRed, uBoot;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float ys = 1.35 + (vHP.x > 1.0 ? 0.5 * pow((vHP.x - 1.0) / 8.0, 2.0) : 0.0);
        vec3 hc = uTeal;
        if (vHP.y < ys - 0.07 && vHP.y > ys - 0.42) hc = uGreen;
        if (vHP.y < 0.24) hc = uBoot;
        if (vHP.y < 0.15) hc = uRed;
        diffuseColor.rgb *= hc;`);
  };
  m.customProgramCacheKey = () => 'response-hull-paint';
  return m;
}

const UNIT_CYL_Z = new THREE.CylinderGeometry(1, 1, 1, 36).rotateX(Math.PI / 2);
export function responseBoat(tex = {}) {
  const L = lib(tex), g = new THREE.Group(); g.name = 'barco-resposta'; g.userData.prop = 'barco-resposta'; g.userData.vmax = 70;   // limite declarado: o time-lapse do lançamento no zenital (§6.5, pico ~65 m/s)
  const deckMat = L.paint(0x5f676b), white = K.realize(new THREE.MeshPhysicalMaterial({ color: 0xeef1f0, roughness: 0.32, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.12 })), teal = L.paint(K.BRAND.teal), yellow = L.canvas(0xf2c230);
  const galv = L.galv(), inox = L.inox(), rubber = L.rubber();
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x14232b, roughness: 0.06, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4 });
  const orange = L.paint(0xf06a1d), hydro = L.paint(0x2b2f33);
  const lamp = (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.2, roughness: 0.3 });

  // casco
  const hull = named(shade(new THREE.Mesh(hullGeometry(), [deckMat, hullPaint()])), 'casco'); g.add(hull);
  // defensa de borda: verdugo de borracha acompanhando a borda dos dois lados
  [1, -1].forEach(s => {
    const pts = []; for (let x = -8.85; x <= 8.2; x += 0.35) pts.push([x, HULL.sheer(x) - 0.12, s * (HULL.hb(x) + 0.07)]);
    g.add(named(hoseAlong(pts, 0.11, rubber), 'casco-verdugo'));
  });
  // borda falsa a ré (convés de trabalho) e no espelho, com vão para o rolo
  const ys = HULL.sheer(0);
  [1, -1].forEach(s => g.add(named(put(roundedBox(8.2, 0.9, 0.12, 0.05, white), -4.9, ys + 0.45, s * 2.72), 'casco-borda')));
  [1, -1].forEach(s => g.add(named(put(roundedBox(0.12, 0.9, 1.4, 0.05, white), -8.9, ys + 0.45, s * 2.1), 'casco-borda')));
  // cabeços de amarração e escotilhas no convés de trabalho
  [[-7.6, 2.2], [-7.6, -2.2], [-1.4, 2.25], [-1.4, -2.25], [7.0, 0.55], [7.0, -0.55]].forEach(([x, z]) => {
    g.add(named(put(cyl(0.13, 0.13, 0.42, galv, 16), x, HULL.sheer(x) + 0.21, z), 'cabeco'));
    g.add(named(put(cyl(0.17, 0.17, 0.04, galv, 16), x, HULL.sheer(x) + 0.44, z), 'cabeco'));
  });
  g.add(named(put(roundedBox(1.1, 0.12, 1.1, 0.04, galv), -2.5, ys + 0.06, 0), 'escotilha'));
  // balaústre de proa: corrimão inox e balaústres
  [1, -1].forEach(s => {
    const pts = []; for (let x = 4.6; x <= 8.5; x += 0.3) pts.push([x, HULL.sheer(x) + 0.9, s * Math.max(0.08, HULL.hb(x) - 0.12)]);
    pts.push([8.75, HULL.sheer(8.75) + 0.9, 0]);
    g.add(named(hoseAlong(pts, 0.025, inox), 'balaustre'));
    for (let x = 4.8; x <= 8.4; x += 0.9) g.add(named(put(cyl(0.02, 0.02, 0.9, inox, 8), x, HULL.sheer(x) + 0.45, s * Math.max(0.1, HULL.hb(x) - 0.12)), 'balaustre'));
  });

  // casario: corpo branco, faixa de vidro escuro, teto com aba, porta a ré
  const cx = 2.4, base = HULL.sheer(cx);
  g.add(named(put(roundedBox(4.6, 2.2, 4.0, 0.22, white), cx, base + 1.1, 0), 'casario'));
  g.add(named(put(roundedBox(4.7, 0.72, 4.1, 0.12, glass), cx + 0.03, base + 1.62, 0), 'vidro'));
  g.add(named(put(roundedBox(5.1, 0.14, 4.3, 0.06, white), cx + 0.1, base + 2.27, 0), 'teto'));
  // montantes das janelas (frente e laterais) sobre a faixa de vidro
  [-0.9, 0, 0.9].forEach(z => g.add(named(put(roundedBox(0.06, 0.74, 0.1, 0.02, white), cx + 2.37, base + 1.62, z), 'vidro-montante')));
  [1, -1].forEach(s => [-1.6, -0.5, 0.6, 1.7].forEach(x => g.add(named(put(roundedBox(0.1, 0.74, 0.06, 0.02, white), cx + x, base + 1.62, s * 2.05), 'vidro-montante'))));
  g.add(named(put(roundedBox(0.6, 0.1, 4.2, 0.04, teal), cx + 2.55, base + 2.2, 0), 'teto-aba'));
  g.add(named(put(roundedBox(0.08, 1.75, 0.8, 0.03, L.paint(0xc9cfd1)), cx - 2.32, base + 0.95, 1.1), 'casario-porta'));
  // boias salva-vidas nas laterais do casario
  [1, -1].forEach(s => { const r = named(shade(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 10, 24), orange)), 'boia'); r.position.set(cx - 1.2, base + 0.85, s * 2.03); g.add(r); });
  // balsa salva-vidas em casulo sobre o teto, mastro com radar, holofote, luzes de navegação
  const roof = base + 2.34;
  const raft = named(shade(new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.9, 6, 16).rotateZ(Math.PI / 2), white)), 'balsa'); raft.position.set(cx - 1.2, roof + 0.34, 1.2); g.add(raft);
  g.add(named(put(roundedBox(1.0, 0.12, 0.5, 0.03, galv), cx - 1.2, roof + 0.06, 1.2), 'balsa-berco'));
  g.add(named(put(cyl(0.07, 0.1, 1.7, white, 12), cx - 0.4, roof + 0.85, 0), 'mastro'));
  g.add(named(put(roundedBox(0.9, 0.08, 0.08, 0.02, white), cx - 0.4, roof + 1.2, 0), 'mastro-verga'));
  const radar = new THREE.Group(); radar.name = 'radar'; radar.position.set(cx - 0.4, roof + 1.78, 0); g.add(radar);
  radar.add(named(put(cyl(0.16, 0.16, 0.16, white, 16), 0, 0, 0), 'radar-base'));
  radar.add(named(put(roundedBox(1.7, 0.1, 0.18, 0.04, white), 0, 0.14, 0), 'radar-antena'));
  g.add(named(put(roundedBox(0.09, 0.09, 0.09, 0.02, lamp(0xfff6dd)), cx - 0.4, roof + 2.0, 0), 'luz-tope'));
  g.add(named(put(roundedBox(0.12, 0.1, 0.06, 0.02, lamp(0x2fe06a)), cx + 0.9, roof - 0.1, 2.18), 'luz-boreste'));
  g.add(named(put(roundedBox(0.12, 0.1, 0.06, 0.02, lamp(0xff3030)), cx + 0.9, roof - 0.1, -2.18), 'luz-bombordo'));
  const spot = new THREE.Group(); spot.position.set(cx + 1.9, roof + 0.18, 0); g.add(spot);
  spot.add(named(put(cyl(0.05, 0.05, 0.22, galv, 10), 0, 0, 0), 'holofote'));
  const head = named(shade(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 16).rotateZ(Math.PI / 2), galv)), 'holofote'); head.position.set(0.05, 0.2, 0); spot.add(head);
  // chaminés gêmeas a ré do casario
  [1, -1].forEach(s => {
    g.add(named(put(cyl(0.12, 0.12, 2.6, inox, 14), cx - 2.55, base + 1.3, s * 1.55), 'escape'));
    g.add(named(put(cyl(0.15, 0.15, 0.08, hydro, 14), cx - 2.55, base + 2.62, s * 1.55), 'escape'));
  });

  // carretel hidráulico (eixo em z) com a barreira enrolada; gira com reel
  const drumX = -5.2, drumY = ys + 1.27;
  [1, -1].forEach(s => {
    g.add(named(put(roundedBox(0.5, 1.3, 0.14, 0.04, galv), drumX, ys + 0.65, s * 1.42), 'carretel-suporte'));
    g.add(named(put(roundedBox(1.4, 0.1, 0.4, 0.03, galv), drumX, ys + 0.05, s * 1.42), 'carretel-suporte'));
  });
  g.add(named(put(cylZ(0.2, 0.36, hydro, 18), drumX, drumY, 1.67), 'carretel-motor'));
  g.add(named(put(hoseAlong([[drumX, drumY - 0.1, 1.85], [drumX + 0.4, ys + 0.6, 2.0], [drumX + 1.4, ys + 0.12, 2.1]], 0.035, rubber), 0, 0, 0), 'carretel-mangueira'));
  const reel = new THREE.Group(); reel.name = 'carretel'; reel.position.set(drumX, drumY, 0); g.add(reel);
  reel.add(named(cylZ(0.45, 2.5, galv, 28), 'carretel-tambor'));
  [1, -1].forEach(s => {
    reel.add(named(put(cylZ(1.15, 0.06, teal, 40), 0, 0, s * 1.27), 'carretel-flange'));
    const b = bolts(8, 0.035, 0.8, galv); b.name = 'carretel-parafusos'; b.rotation.x = Math.PI / 2; b.position.z = s * 1.31; reel.add(b);
    reel.add(named(put(roundedBox(1.9, 0.1, 0.03, 0.01, galv), 0, 0, s * 1.31), 'carretel-raio'));
  });
  const wound = named(shade(new THREE.Mesh(UNIT_CYL_Z, yellow)), 'carretel-barreira'); wound.scale.set(1.0, 1.0, 2.4); reel.add(wound);
  const stripe = named(shade(new THREE.Mesh(UNIT_CYL_Z, L.canvas(0x3a3a36))), 'carretel-barreira'); stripe.scale.set(1.004, 1.004, 0.08); reel.add(stripe);
  // rolo de popa com mancais
  g.add(named(put(cylZ(0.18, 2.6, galv, 24), -8.82, ys + 0.2, 0), 'rolo-popa'));
  [1, -1].forEach(s => g.add(named(put(roundedBox(0.42, 0.5, 0.12, 0.04, teal), -8.82, ys + 0.12, s * 1.38), 'rolo-popa-mancal')));

  // logo no costado (decalque aberto, iluminado)
  [1, -1].forEach(s => {
    let d;
    if (tex.hullLogo) {
      const m = K.realize(new THREE.MeshStandardMaterial({ map: tex.hullLogo, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
      d = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6 / 8.15), m);
    } else d = K.decal('OCEANPACT', 4.6, 0.56, { color: '#ffffff' });
    d.name = 'logo-costado'; d.userData.open = true; d.position.set(-3.4, 0.62, s * (HULL.hb(-3.4) * 0.99 + 0.02)); d.rotation.y = s > 0 ? 0 : Math.PI;
    g.add(d);
  });

  g.userData.parts = { reel, wound, stripe, radar };
  // fill ∈ [0, 1]: quanto da barreira ainda está no tambor; rot: giro do tambor (rad)
  g.setReel = (fill, rot) => {
    const r = 0.46 + 0.56 * K.clamp01(fill);
    wound.visible = stripe.visible = fill > 0.01;
    wound.scale.set(r, r, 2.4); stripe.scale.set(r + 0.004, r + 0.004, 0.08);
    reel.rotation.z = rot;
  };
  g.setRadar = (t) => { radar.rotation.y = t * 2.4; };
  g.setReel(1, 0);
  return g;
}

// ---------- barreira de contenção ----------
const BN = 240;                       // pontos do caminho reamostrado (fixo: as malhas não são recriadas)
const FLOAT_STEP = 1.5;
const waveY = (s, t) => 0.07 * Math.sin(0.35 * s - 1.3 * t) + 0.03 * Math.sin(0.9 * s + 2.1 * t);
export const BOOM_SECTION = { floatR: 0.2, floatY: 0.08, skirt: [-0.12, -0.62], cable: -0.64 };
export function boomModel() {
  const group = new THREE.Group(); group.name = 'barreira';
  const yellow = lib({}).canvas(0xf2c230), skirtM = lib({}).canvas(0xe0b326), cableM = lib({}).galv(), alu = lib({}).inox();
  const maxFloats = Math.ceil(BOOM.length / FLOAT_STEP) + 2;
  const fGeo = new THREE.CapsuleGeometry(BOOM_SECTION.floatR, 0.7, 4, 12).rotateZ(Math.PI / 2);
  const floats = named(shade(new THREE.InstancedMesh(fGeo, yellow, maxFloats)), 'barreira-flutuadores'); floats.count = 0; floats.frustumCulled = false; group.add(floats);
  const sleeve = named(sweep(BN, circle(0.11, 10), yellow), 'barreira-manga');
  const [s0, s1] = BOOM_SECTION.skirt, th = 0.0125;
  const skirt = named(sweep(BN, [[s0, -th], [s0, th], [s1, th], [s1, -th]], skirtM), 'saia');
  const cable = named(sweep(BN, circle(0.022, 6).map(([n, b]) => [n + BOOM_SECTION.cable, b]), cableM), 'cabo');
  [sleeve, skirt, cable].forEach(m => { m.frustumCulled = false; group.add(m); });
  const conn = [0, 1].map(i => { const c = named(roundedBox(0.28, 0.86, 0.3, 0.05, alu), 'conector'); group.add(c); return c; });
  conn[1].userData.prop = 'barreira-ponta'; conn[1].userData.vmax = 70;   // a ponta livre anda com o barco no time-lapse do zenital (§6.5)
  const P = Array.from({ length: BN }, () => new THREE.Vector3()), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S1 = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
  let st = { floats: 0, floatY: 0, skirtTop: 0, skirtBottom: 0, cable: false, connectors: 0, length: 0, tip: null, tipT: null, end0T: null };

  // pts: [[x, z], ...] do extremo fixo (proa) até a ponta livre; reamostra em BN pontos por comprimento de arco
  function set(deploy, recover, pts, t) {
    const n = pts.length, cum = [0];
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const len = cum[n - 1] || 0;
    const show = n > 1 && len > 0.05;
    sleeve.visible = skirt.visible = cable.visible = show;   // os conectores ficam: guardados no rolo de popa (response) até o lançamento
    if (!show) { floats.count = 0; st = { floats: 0, floatY: 0, skirtTop: 0, skirtBottom: 0, cable: false, connectors: 0, length: 0, tip: null, tipT: null, end0T: null }; return st; }
    const at = (s) => {   // posição [x, z] e tangente no comprimento s
      let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
      const a = pts[lo], b = pts[hi], k = (s - cum[lo]) / Math.max(1e-9, cum[hi] - cum[lo]), tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
      return [a[0] + tx * k, a[1] + tz * k, tx / l, tz / l];
    };
    let top = -Infinity;
    for (let i = 0; i < BN; i++) { const s = len * i / (BN - 1), [x, z] = at(s), y = waveY(s, t); P[i].set(x, y, z); top = Math.max(top, y); }
    sleeve.setPath(P); skirt.setPath(P); cable.setPath(P);
    // flutuadores: um a cada 1,5 m a partir de 0,6 m do extremo fixo, alinhados com a tangente, meio afundados
    let c = 0, fy = 0;
    for (let s = 0.6; s <= len - 0.1 && c < maxFloats; s += FLOAT_STEP, c++) {
      const [x, z, tx, tz] = at(s), y = waveY(s, t) + BOOM_SECTION.floatY;
      Q.setFromAxisAngle(Y, Math.atan2(-tz, tx)); M.compose(V.set(x, y, z), Q, S1); floats.setMatrixAt(c, M);
      if (c === 10 || (c < 10)) fy = y;
    }
    floats.count = c; floats.instanceMatrix.needsUpdate = true; floats.computeBoundingSphere();
    // conectores nas duas pontas
    [[0, 1], [len, -1]].forEach(([s, d], i) => {
      const [x, z, tx, tz] = at(s); conn[i].position.set(x - tx * 0.12 * d, waveY(s, t) - 0.22, z - tz * 0.12 * d); conn[i].rotation.set(0, Math.atan2(-tz, tx), 0);
    });
    const e = at(len), b0 = at(0);
    st = { floats: c, floatY: fy, skirtTop: top + s0, skirtBottom: top + s1, cable: cable.visible && group.visible, connectors: 2, length: len,
      tip: [e[0], waveY(len, t), e[1]], tipT: [e[2], e[3]], end0: [b0[0], waveY(0, t), b0[1]] };
    return st;
  }
  return { group, set, conn, status: () => st, floats };
}

// ---------- texturas da esteira e da guia ----------
function wakeTexture() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const x = cv.getContext('2d');
  x.clearRect(0, 0, 256, 512);
  // espuma em V a partir da popa (topo da textura) e o rastro turbulento da hélice no meio
  for (let i = 0; i < 900; i++) {
    const v = Math.pow((i * 0.618) % 1, 0.8), side = i % 2 ? 1 : -1, spread = 18 + 100 * v, jitter = Math.sin(i * 12.9898) * 10;
    const a = 0.5 * (1 - v);
    x.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    x.beginPath(); x.arc(128 + side * spread + jitter, 8 + v * 500, 3 + 5 * v, 0, TAU); x.fill();
    x.fillStyle = `rgba(235,248,250,${(a * 0.9).toFixed(3)})`;
    x.beginPath(); x.arc(128 + jitter * 1.6 * v, 8 + v * 500, 6 + 18 * v, 0, TAU); x.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function dashTexture() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 16; const x = cv.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(0.55, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0.35)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 16);
  const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; return t;
}
// planos rentes à água (fita da guia, esteira) ficam fora do passe de normais do GTAO (main.js), que só esconde pontos e linhas:
// a 4–6 cm da água viravam um vinco preto. isLine2 só é lido pelos passes de pós; o renderizador desenha a malha normalmente.
const noAO = (m) => { m.isLine2 = true; return m; };
// fita plana sobre a água (aberta): pontos [x, y, z] e largura; uv.x = comprimento/rep
function ribbon(n, width, mat) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 2 * 3), uv = new Float32Array(n * 2 * 2), idx = [];
  for (let i = 0; i + 1 < n; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  const mesh = noAO(new THREE.Mesh(g, mat)); mesh.userData.open = true; mesh.frustumCulled = false; mesh.renderOrder = 5;
  mesh.setPath = (P, rep = 6) => {
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const p = P[i], q = P[Math.min(n - 1, i + 1)], r = P[Math.max(0, i - 1)], tx = q[0] - r[0], tz = q[2] - r[2], l = Math.hypot(tx, tz) || 1, nx = -tz / l * width / 2, nz = tx / l * width / 2;
      if (i) acc += Math.hypot(p[0] - P[i - 1][0], p[2] - P[i - 1][2]);
      pos.set([p[0] + nx, p[1], p[2] + nz, p[0] - nx, p[1], p[2] - nz], i * 6); uv.set([acc / rep, 0, acc / rep, 1], i * 4);
    }
    g.attributes.position.needsUpdate = true; g.attributes.uv.needsUpdate = true; g.computeBoundingSphere();
  };
  return mesh;
}

// ---------- módulo ----------
const QY = 2.5;
export function response(tex = {}, opts = {}) {
  const group = new THREE.Group(); group.name = 'resposta';
  const boat = responseBoat(tex); group.add(boat); boat.rotation.order = 'YXZ';
  const bm = boomModel(); group.add(bm.group);
  const L = lib(tex), yellow = L.canvas(0xf2c230), rope = L.canvas(0xe8e2cf), galv = L.galv();

  // esteira: plano aberto atrás da popa (segue posição e rumo do barco, sem balanço)
  const wakeG = new THREE.Group(); wakeG.name = 'esteira'; wakeG.userData.fx = true; group.add(wakeG);   // efeito de água (segue o barco)
  const wakeTex = wakeTexture();
  const wakeMat = new THREE.MeshBasicMaterial({ map: wakeTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const wake = noAO(new THREE.Mesh(new THREE.PlaneGeometry(9, 22).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), wakeMat));
  wake.position.set(-9 - 11, 0.04, 0); wake.userData.open = true; wake.renderOrder = 3; wakeG.add(wake);
  const bowFoam = noAO(new THREE.Mesh(new THREE.PlaneGeometry(6, 5).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), wakeMat));
  bowFoam.position.set(7.5, 0.05, 0); bowFoam.scale.set(-1, 1, 1); bowFoam.userData.open = true; wakeG.add(bowFoam);

  // trecho da barreira subindo pelo rolo até o carretel (enquanto o barco segura a ponta)
  const lead = named(sweep(24, circle(0.17, 10), yellow), 'barreira-lancamento'); lead.frustumCulled = false; group.add(lead);
  // cabo de puxar a ponta (equipe do cais no lançamento; guincho do barco na retomada)
  const pull = named(sweep(20, circle(0.022, 6), rope), 'cabo-puxada'); pull.frustumCulled = false; group.add(pull);
  // cabos das pontas até os cunhos no cais
  const cleats = BOOM.ends.map(([, z], i) => { const c = named(put(roundedBox(0.5, 0.16, 0.18, 0.05, galv), QUAY.edgeX - 0.55, QY + 0.08, z), 'cunho-barreira'); group.add(c); return c; });
  // cabo da ponta de proa: a1 o leva do conector ao cunho (choreo: agachado no cunho 24,0–25,2); a ponta de popa fica no cabo de puxar
  const TIE0 = BOOM_TIE, CLEAT0 = new THREE.Vector3(QUAY.edgeX - 0.55, QY + 0.18, BOOM.ends[0][1]);
  const endRope = named(sweep(12, circle(0.025, 6), rope), 'cabo-ponta'); endRope.frustumCulled = false; endRope.visible = false; group.add(endRope);
  // linha ciano (zenital): núcleo e halo sobre a água, traços correndo no sentido do lançamento
  const dash = dashTexture();
  const gMat = (op, w) => new THREE.MeshBasicMaterial({ color: new THREE.Color(K.BRAND.neon).multiplyScalar(w), map: dash, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const guideCore = ribbon(80, 1.6, gMat(1, 2.2)), guideHalo = ribbon(80, 6.0, gMat(0.25, 1.4));
  [guideCore, guideHalo].forEach(m => { m.name = 'guia-barreira'; group.add(m); });

  const W = new THREE.Vector3(), tmp = [];
  const worldOf = (x, y, z) => boat.localToWorld(W.set(x, y, z)).clone();
  let last = null;
  function update(s) {
    const t = s.t, b = s.boat, B = s.boom;
    if (!b || !B) { group.visible = false; return; }
    group.visible = true;
    // barco: pose do diretor, balanço leve e trim com a velocidade (limitado no time-lapse)
    const v = Math.min(b.speed, 4), sq = Math.min(1, v / 3);
    boat.position.set(b.x, 0.03 * Math.sin(1.1 * t) - 0.04 * sq, b.z);
    boat.rotation.set(0.018 * Math.sin(0.9 * t + 0.4), b.ry, 0.01 * Math.sin(0.7 * t + 1) + 0.035 * sq);
    boat.updateMatrixWorld(true);
    const fill = b.fill;   // diretor: paga a barreira no lançamento (1 → 0) e enrola tudo de volta na retomada (0 → 1)
    boat.setReel(fill, -b.reel); boat.setRadar(t);
    wakeG.position.set(b.x, 0, b.z); wakeG.rotation.y = b.ry;
    const wa = K.smooth(K.clamp01(b.speed / 1.2)) * (b.active ? 1 : 0);
    wakeMat.opacity = 0.85 * wa; wakeG.visible = wa > 0.01;
    wake.scale.set(1, 1, 0.6 + 0.4 * wa);
    // barreira visível: do extremo fixo até a fração lançada (menos o recolhido)
    const f = Math.min(B.deploy, 1 - B.recover), pts = BOOM.pointsAt(f);
    const bs = bm.set(B.deploy, B.recover, pts, t);
    // antes do lançamento (e depois da retomada) o barco espera de popa para o cais no início do arco, com a ponta da barreira já na
    // água junto ao cais: os conectores ficam ali (onde o lançamento os encontra, sem salto) e o trecho sobe pelo rolo até o tambor
    const stowed = !(bs.length > 0.05), A0 = BOOM.at(0);
    if (stowed) bm.conn.forEach((c, i) => { const d = i ? -1 : 1; c.position.set(A0.p[0] - A0.T[0] * 0.12 * d, waveY(0, t) - 0.22, A0.p[1] - A0.T[1] * 0.12 * d); c.rotation.set(0, Math.atan2(-A0.T[1], A0.T[0]), 0); });
    const tipV = stowed ? new THREE.Vector3(A0.p[0], waveY(0, t), A0.p[1]) : new THREE.Vector3(...bs.tip);
    // trecho de lançamento: da ponta, sobe pelo rolo de popa até o tambor; ao largar a ponta ele corre para a água (e volta na retomada)
    const kc = t < BOOM_T.hand ? 0 : t < BOOM_T.pickup ? K.smooth(K.range(t, BOOM_T.hand, BOOM_T.hand + 0.6)) : 1 - K.smooth(K.range(t, BOOM_T.pickup, BOOM_T.pickup + 0.6));
    const held = kc < 0.999;
    lead.visible = held;
    if (held) {
      const tip = tipV.clone(), roll = worldOf(-8.82, HULL.sheer(0) + 0.4, 0).lerp(tip, kc), drum = worldOf(-5.2, HULL.sheer(0) + 1.27 + 0.46 + 0.56 * fill, 0).lerp(tip, kc);
      const P = [];
      for (let k = 0; k < 24; k++) {
        const u = k / 23;
        if (u < 0.55) { const w = u / 0.55; P.push(tip.clone().lerp(roll, w).setY(K.lerp(tip.y, roll.y, Math.pow(w, 1.8)))); }
        else { const w = (u - 0.55) / 0.45; P.push(roll.clone().lerp(drum, w).setY(K.lerp(roll.y, drum.y, Math.sin(w * Math.PI / 2)) + 0.12 * Math.sin(w * Math.PI))); }
      }
      // evita pontos coincidentes (ponta encostada no rolo)
      for (let k = 1; k < 24; k++) if (P[k].distanceTo(P[k - 1]) < 1e-3) P[k].x += 1e-3 * k;
      lead.setPath(P);
    }
    // cabo de puxar a ponta (choreo.pullAt): na mão do marinheiro → lançado a a6 → puxado → amarrado no cunho de popa;
    // na retomada vai da ponta ao rolo do barco
    const picking = t >= BOOM_T.recover[0] && t < BOOM_T.pickup;
    pull.visible = t < BOOM_T.pickup;
    if (pull.visible) {
      const sp = pullAt(t), wp = (q) => q.frame === 'boat' ? worldOf(...q.p) : new THREE.Vector3(...q.p);
      const a = tipV.clone(), c = picking ? worldOf(-8.85, HULL.sheer(0) + 0.45, 0) : sp.frame === 'blend' ? wp(sp.a).lerp(wp(sp.b), sp.k).add(new THREE.Vector3(0, sp.arc, 0)) : wp(sp);
      const span = a.distanceTo(c), P = [];
      for (let k = 0; k < 20; k++) { const u = k / 19, p = a.clone().lerp(c, u); p.y -= Math.min(0.6, 0.02 * span) * Math.sin(Math.PI * u); P.push(p); }
      pull.setPath(P);
    }
    // cabo da ponta de proa: cresce do conector até o cunho enquanto a1 o amarra; no dossiê a1 desamarra e ele volta ao conector
    const kt = stowed ? 0 : K.smooth(K.range(t, ...TIE0)) * (1 - K.smooth(K.range(t, ...BOOM_UNTIE)));
    endRope.visible = kt > 0.01;
    if (endRope.visible) {
      const e0 = new THREE.Vector3(...bs.end0), e1 = e0.clone().lerp(CLEAT0, kt), P = [];
      for (let k = 0; k < 12; k++) { const u = k / 11, q = e0.clone().lerp(e1, u); q.y = K.lerp(e0.y, e1.y, Math.pow(u, 1.6)) - 0.15 * kt * Math.sin(Math.PI * u); q.x += 1e-3 * k; P.push(q); }
      endRope.setPath(P);
    }
    // linha ciano: da ponta lançada até a cabeça da guia
    const go = B.guide.opacity, f0 = Math.min(B.deploy, B.guide.head), f1 = B.guide.head, on = go > 0.001 && f1 - f0 > 1e-4;
    guideCore.visible = guideHalo.visible = on;
    if (on) {
      tmp.length = 0;
      for (let k = 0; k < 80; k++) { const q = BOOM.at(K.lerp(f0, f1, k / 79)).p; tmp.push([q[0], 0.06, q[1]]); }
      guideCore.setPath(tmp, 8); guideHalo.setPath(tmp, 8);
      guideCore.material.opacity = go; guideHalo.material.opacity = 0.25 * go;
      dash.offset.x = -t * 1.6;
    }
    last = { s, bs, go: on ? go : 0 };
  }
  update(stateAt(0));
  const status = () => ({
    floats: last.bs.floats, floatY: last.bs.floatY, skirtTop: last.bs.skirtTop, skirtBottom: last.bs.skirtBottom,
    cable: !!last.bs.cable, connectors: last.bs.connectors, reel: last.s.boat.reel, guide: last.go,
    boat: { x: last.s.boat.x, z: last.s.boat.z, ry: last.s.boat.ry }, lead: lead.visible, pull: pull.visible,
  });
  const anchors = { boat: [QUAY.edgeX + 12.7, 4.5, BOOM.ends[0][1] + 4.8], tip: [BOOM.at(BOOM.hand).p[0], 1.2, BOOM.at(BOOM.hand).p[1]] };
  const set = ({ t = rel('boom', 5) } = {}) => update(stateAt(t));   // model_shot: pose num instante
  return { group, update, set, status, anchors, parts: { boat, boom: bm } };
}
