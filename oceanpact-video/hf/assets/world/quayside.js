// quayside.js — serviços de cais (spec v2 §6, 0:32–0:50; reaparecem no clímax):
//   3.1 combustível: caminhão-tanque, mangote com linha âmbar, bandejas de contenção, kit de emergência, cones e perímetro;
//   3.2 água potável: hidrômetro com mostrador girando (ponteiro e totalizador gráficos, sem valor real) e mangote azul;
//   3.4 energia de terra: quadro com tela de quatro checks (tensão, frequência, aterramento, conexão) que acendem um a um,
//       3 cabos amarelos; as chaminés param no quarto check;
//   3.3 resíduos: estação de coleta seletiva com as 10 lixeiras da CONAMA 275 (bins.js) e a linha verde-acinzentada do navio.
// v2 Task 8: tudo de peças fechadas e arredondadas (parts.js, lathes e cilindros fechados; carreta de equipment.js), sem
// BoxGeometry de quina viva; placas e mostradores são decalques (userData.open). Cores de função só nas linhas luminosas
// (spec §5). Os acessórios do costado e a fumaça vão no grupo do navio (opts.ship); sem navio (model_shot), num grupo no
// berço com a mesma pose.
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { lib } from './materials.js';
import { roundedBox, hoseAlong, sweep, circle } from './parts.js';
import { truck } from './equipment.js';
import { wheelieBin, wasteBins } from './bins.js';
import { SPOTS, BERTH, QUAY, stateAt, mainEngineAt, smokePuffAt } from './director.js';
import { rel } from './timeline.js';
import { truckAt, DOOR, HOSE_PATHS, hoseAt, ACT3, FLOW_START } from './choreo.js';

const Y0 = QUAY.topY;
export const FLOW_COLORS = { diesel: 0xffa630, water: 0x8fdcff, power: 0xffd84a, waste: 0x8fc98a };
// berço → local do navio (x = proa, z = boreste): x_l = −z, z_l = x − BERTH.x
const toLocal = ([x, y, z]) => [-(z - BERTH.z), y, x - BERTH.x];

// energia de terra: os quatro checks acendem um a um depois que o cabo conecta; os motores param no quarto
export const POWER_CHECKS = Object.freeze([['TENSÃO', 0.35], ['FREQUÊNCIA', 0.75], ['ATERRAMENTO', 1.15], ['CONEXÃO', 1.55]].map(([label, d]) => Object.freeze({ label, t: rel('s3.4', d) })));
// motor principal (director.mainEngineAt): para no quarto check e volta a funcionar na partida (Task 16)
const engineOn = (te) => mainEngineAt(te) === 1;

// mangotes e cabos (spec §9.6): estendidos pela mão de quem os puxa (choreo.hoseAt): o trecho já no chão segue o trajeto a
// partir do lado que paga, e uma alça curta vai do fim do trecho até a mão; recolhidos pelo mesmo caminho no fim
function liveHose(path, r, mat, name, n = 180) {
  const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const Lc = curve.getLength(), Lp = path.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - path[i][0], q[1] - path[i][1], q[2] - path[i][2]), 0);
  const mesh = sweep(n, circle(r, 10), mat); mesh.name = name; mesh.userData.noEdges = true; mesh.frustumCulled = false; mesh.visible = false;
  let key = '';
  const pts = [], out = Array.from({ length: n }, () => new THREE.Vector3()), A = new THREE.Vector3(), H = new THREE.Vector3();
  const set = (laid, hand) => {
    const k = K.clamp01(laid / Lp), k2 = `${k.toFixed(4)}|${hand ? hand.map(v => v.toFixed(3)).join(',') : '-'}`;
    if (k2 === key) return; key = k2;
    pts.length = 0;
    if (k > 0.0005) { const m = Math.max(2, Math.ceil(120 * k)); for (let i = 0; i <= m; i++) pts.push(curve.getPointAt(k * i / m)); }
    if (hand) {   // alça do fim do trecho até a mão, pendendo um pouco
      A.copy(pts.length ? pts[pts.length - 1] : curve.getPointAt(0)); H.set(...hand);
      const d = A.distanceTo(H), sag = Math.min(0.45, 0.12 + 0.18 * d);
      if (!pts.length) pts.push(A.clone());
      for (let i = 1; i <= 16; i++) { const u = i / 16; pts.push(A.clone().lerp(H, u).setY(A.y + (H.y - A.y) * u - sag * 4 * u * (1 - u))); }
    }
    mesh.visible = pts.length >= 2; if (!mesh.visible) return;
    // reamostra em n pontos por comprimento de arco
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const T = cum[cum.length - 1] || 1e-6; let j = 0;
    for (let i = 0; i < n; i++) { const s = T * i / (n - 1); while (j < cum.length - 2 && cum[j + 1] < s) j++; const f = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]); out[i].copy(pts[j]).lerp(pts[j + 1], K.clamp01(f)); }
    mesh.setPath(out);
  };
  return { mesh, set, L: Lp };
}

function mats(tex) {
  const L = lib(tex);
  return {
    L,
    hose: K.mat(0x17191b, { rough: 0.8, metal: 0.05 }),
    waterHose: K.mat(0x1d4f9c, { rough: 0.55, metal: 0.05 }),
    cable: K.mat(0xd9a90e, { rough: 0.6 }),
    steel: L.galv(), inox: L.inox(), rubber: L.rubber(), concrete: L.concrete(),
    tank: K.mat(0xc9cdd0, { tri: 'sheet', triScale: 6, rough: 0.35, metal: 0.75, aS: 0.2, nS: 0.25 }),
    dark: K.mat(0x2a2f35, { tri: 'painted', rough: 0.65, metal: 0.4, aS: 0.35 }),
    tray: K.mat(0xd2a01a, { tri: 'painted', rough: 0.6, metal: 0.4, aS: 0.4, nS: 0.5 }),
    red: K.mat(0xb3201b, { rough: 0.45, metal: 0.2 }),
    orange: K.mat(0xe2621b, { rough: 0.6 }),
    white: K.mat(0xe9ecee, { rough: 0.6 }),
    cabinet: K.mat(0x8e979e, { tri: 'painted', rough: 0.5, metal: 0.45, aS: 0.3, nS: 0.4 }),
    blue: K.mat(0x1f5aa6, { tri: 'painted', rough: 0.55, metal: 0.3, aS: 0.3 }),
    brass: K.mat(0xb08d3a, { rough: 0.35, metal: 0.85 }),
  };
}
const shade = (m) => { m.castShadow = m.receiveShadow = true; m.userData.noEdges = true; return m; };
const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };
const named = (o, n) => { o.name = n; return o; };
const rb = (w, h, d, r, m) => { const o = roundedBox(w, h, d, r, m); o.userData.noEdges = true; return o; };
const cylY = (r, h, m, seg = 16) => shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m));
const cylX = (r, h, m, seg = 16) => shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg).rotateZ(Math.PI / 2), m));
const cylZ = (r, h, m, seg = 16) => shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2), m));
const torus = (R, r, m, seg = 32) => shade(new THREE.Mesh(new THREE.TorusGeometry(R, r, 8, seg), m));
const hose = (pts, r, m, name) => { const h = hoseAlong(pts, r, m); h.name = name; h.userData.noEdges = true; return h; };
// revela um tubo do início ao fim (cresce ao longo do caminho; as tampas são os últimos índices)
const reveal = (mesh, k) => { const n = mesh.geometry.index.count, c = k >= 0.999 ? n : Math.floor(n * K.clamp01(k) / 6) * 6; mesh.geometry.setDrawRange(0, c); mesh.visible = c > 0; };
// placa impressa (decalque): fundo, moldura e texto
function placard(text, w, h, bg, fg) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * h / w); const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(4, 4, cv.width - 8, cv.height - 8);
  const lines = text.split('\n'), font = (px) => `700 ${px}px Montserrat, Inter, sans-serif`;
  let px = Math.round(cv.height * 0.42 / Math.max(1, lines.length * 0.62)); x.font = font(px);
  while (px > 10 && Math.max(...lines.map(l => x.measureText(l).width)) > cv.width - 28) x.font = font(--px);   // cabe na largura
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  lines.forEach((l, i, a) => x.fillText(l, cv.width / 2, cv.height * (i + 0.5) / a.length + 2));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), K.realize(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })));
  m.userData.noEdges = true; m.userData.open = true; m.name = 'placa'; return m;
}
// losango de risco classe 3 (líquido inflamável): fundo vermelho, chama e algarismo brancos
function diamond(s) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d');
  x.translate(128, 128); x.rotate(Math.PI / 4); x.fillStyle = '#c8201b'; x.fillRect(-88, -88, 176, 176); x.strokeStyle = '#ffffff'; x.lineWidth = 7; x.strokeRect(-80, -80, 160, 160); x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(128, 46); x.bezierCurveTo(160, 86, 168, 110, 150, 134); x.bezierCurveTo(146, 116, 138, 108, 132, 104); x.bezierCurveTo(136, 124, 126, 138, 114, 140); x.bezierCurveTo(98, 126, 98, 96, 128, 46); x.fill();
  x.fillRect(92, 146, 72, 6); x.font = '800 52px Montserrat, Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('3', 128, 192);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), K.realize(new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })));
  m.userData.noEdges = true; m.userData.open = true; m.name = 'placa-risco'; return m;
}

// ---------- 3.1: caminhão-tanque (carreta de equipment.js + tanque elíptico em lathe fechado, passarela, válvulas) ----------
function tanker(M) {
  const g = truck(0xeef0f1); g.name = 'caminhao-tanque';
  // tanque: perfil com tampos abaulados, pontas no eixo (sólido fechado), girado para o eixo x e achatado em z
  const prof = [[0, -6.63], [0.6, -6.58], [0.95, -6.47], [1.12, -6.36], [1.18, -6.25], [1.18, 6.25], [1.12, 6.36], [0.95, 6.47], [0.6, 6.58], [0, 6.63]].map(([r, y]) => new THREE.Vector2(r, y));
  g.add(at(named(shade(new THREE.Mesh(new THREE.LatheGeometry(prof, 40).rotateZ(-Math.PI / 2).scale(1, 1, 0.92), M.tank)), 'tanque'), -1.9, 2.75, 0));
  for (let x = -7.6; x <= 3.8; x += 2.85) g.add(at(named(shade(new THREE.Mesh(new THREE.TorusGeometry(1.19, 0.035, 8, 48).rotateY(Math.PI / 2).scale(1, 1, 0.925), M.steel)), 'tanque-anel'), x, 2.75, 0));
  [-7, -1.9, 3.2].forEach(x => g.add(at(rb(0.5, 0.32, 2.0, 0.05, M.dark), x, 1.6, 0)));                    // berços sobre o chassi
  g.add(at(rb(10.5, 0.05, 0.6, 0.02, M.steel), -1.9, 3.97, 0));                                             // passarela no topo
  [-6, -3, 0, 2.6].forEach(x => { g.add(at(cylY(0.28, 0.16, M.steel, 20), x, 4.0, 0)); g.add(at(cylY(0.3, 0.04, M.steel, 20), x, 4.09, 0)); });   // bocas de visita
  [-1, 1].forEach(s => {
    for (let x = -7.2; x <= 3.4; x += 2.6) g.add(at(cylY(0.022, 0.55, M.steel, 8), x, 4.25, s * 0.3));
    g.add(at(cylX(0.024, 10.6, M.steel, 8), -1.9, 4.52, s * 0.3)); g.add(at(cylX(0.02, 10.6, M.steel, 8), -1.9, 4.26, s * 0.3));
  });
  // armário de válvulas traseiro, três válvulas com volante, escada
  g.add(at(rb(1.4, 0.9, 2.5, 0.06, M.dark), -8.6, 1.25, 0));
  const valves = {};
  [-0.6, 0, 0.6].forEach(z => { g.add(at(cylX(0.07, 0.3, M.brass, 12), -9.42, 1.1, z));
    const w = new THREE.Group(); w.name = 'valvula'; at(w, -9.58, 1.1, z); g.add(w); valves[z] = w;   // volante com três raios (gira na abertura)
    w.add(shade(new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.014, 6, 20).rotateY(Math.PI / 2), M.red)));
    for (let k = 0; k < 3; k++) { const sp = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 6), M.red)); sp.rotation.x = k * Math.PI / 3; w.add(sp); } });
  g.userData.valves = valves;
  // porta do motorista (lado −z, dobradiça na frente): painel com janela e maçaneta sobre um vão escuro, que aparece ao abrir
  const cabM = K.mat(0xeef0f1, { rough: 0.3, metal: 0.4 }), glassM = K.mat(0x152330, { rough: 0.05, metal: 0.85 }), voidM = K.mat(0x0a0c0f, { rough: 0.95 });
  const [hx, hz] = DOOR.hinge, dw = DOOR.width;
  g.add(at(named(rb(dw - 0.04, 2.08, 0.012, 0.004, voidM), 'porta-vao'), hx - dw / 2, 2.27, hz - 0.03));
  const door = new THREE.Group(); door.name = 'porta-motorista'; at(door, hx, 0, hz - 0.055); g.add(door);
  door.add(at(rb(dw, 2.12, 0.04, 0.012, cabM), -dw / 2, 2.27, 0), at(rb(0.86, 0.68, 0.012, 0.006, glassM), -dw / 2 + 0.06, 3.0, -0.024));
  door.add(at(rb(0.2, 0.05, 0.04, 0.015, M.inox), -dw + 0.2, 2.32, -0.035));
  g.userData.door = door;
  [-0.22, 0.22].forEach(z => g.add(at(cylY(0.022, 2.5, M.steel, 8), -8.78, 2.95, z)));
  for (let y = 1.95; y < 4.2; y += 0.3) g.add(at(cylZ(0.016, 0.44, M.steel, 8), -8.78, y, 0));
  // placas: painel laranja ONU 30/1202 (diesel), losango classe 3 e "INFLAMÁVEL" nas laterais; painel e losango atrás
  [-1, 1].forEach(s => {
    const p = placard('30\n1202', 0.42, 0.32, '#ff7a1a', '#111'); p.position.set(-1.9, 2.4, s * 1.1); p.rotation.y = s > 0 ? 0 : Math.PI; g.add(p);
    const f = placard('INFLAMÁVEL', 1.6, 0.34, '#ffffff', '#b3201b'); f.position.set(2.5, 2.9, s * 1.1); f.rotation.y = s > 0 ? 0 : Math.PI; g.add(f);
    const dm = diamond(0.42); dm.position.set(-0.9, 2.45, s * 1.1); dm.rotation.y = s > 0 ? 0 : Math.PI; g.add(dm);
  });
  const rp = placard('30\n1202', 0.42, 0.32, '#ff7a1a', '#111'); rp.position.set(-9.31, 1.45, -0.85); rp.rotation.y = -Math.PI / 2; g.add(rp);
  const rd = diamond(0.36); rd.position.set(-9.31, 1.45, 0.88); rd.rotation.y = -Math.PI / 2; g.add(rd);
  return g;
}
function cone(M) {
  const g = new THREE.Group(); g.name = 'cone';
  g.add(at(rb(0.42, 0.04, 0.42, 0.015, M.rubber), 0, 0.02, 0));
  g.add(at(shade(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.16, 0.7, 16), M.orange)), 0, 0.39, 0));
  g.add(at(shade(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.105, 0.14, 16), M.white)), 0, 0.44, 0));
  return g;
}
// bandeja de contenção: fundo e quatro bordas arredondadas
function tray(w, d, M) {
  const g = new THREE.Group(); g.name = 'bandeja-contencao';
  g.add(at(rb(w, 0.04, d, 0.015, M.tray), 0, 0.02, 0));
  [-1, 1].forEach(s => { g.add(at(rb(w, 0.14, 0.04, 0.015, M.tray), 0, 0.07, s * (d / 2 - 0.02))); g.add(at(rb(0.04, 0.14, d - 0.08, 0.015, M.tray), s * (w / 2 - 0.02), 0.07, 0)); });
  return g;
}
// kit de emergência: contentor amarelo de 240 L (o mesmo das lixeiras) e extintor de pó ao lado
function spillKit(M, tex) {
  const g = new THREE.Group(); g.name = 'kit-emergencia';
  const bin = wheelieBin({ id: 'kit', label: 'KIT DE\nEMERGÊNCIA', color: 0xf2c418 }, tex); bin.group.rotation.y = Math.PI / 2; g.add(bin.group);
  const prof = [[0, 0], [0.085, 0], [0.09, 0.02], [0.09, 0.5], [0.075, 0.56], [0.03, 0.6], [0, 0.6]].map(([r, y]) => new THREE.Vector2(r, y));
  const ext = new THREE.Group(); ext.name = 'extintor'; ext.position.set(0.15, 0, 0.62); g.add(ext);
  ext.add(shade(new THREE.Mesh(new THREE.LatheGeometry(prof, 20), M.red)));
  ext.add(at(cylY(0.03, 0.08, M.dark, 10), 0, 0.64, 0), at(rb(0.16, 0.025, 0.035, 0.01, M.dark), 0.04, 0.69, 0));
  ext.add(hose([[0.02, 0.63, 0.02], [0.1, 0.55, 0.06], [0.1, 0.25, 0.08], [0.06, 0.12, 0.09]], 0.012, M.rubber, 'extintor-mangueira'));
  return g;
}

// ---------- 3.2: hidrômetro em linha (registro, flanges, corpo de latão, mostrador com ponteiro girando) ----------
// mostrador voltado para +z local; a saída do mangote fica em +x local (outlet)
function waterPoint(M) {
  const g = new THREE.Group(); g.name = 'hidrometro';
  const Y = 0.95;
  g.add(at(rb(1.5, 0.1, 0.9, 0.03, M.concrete), 0, 0.05, 0));
  g.add(at(cylY(0.065, 0.85, M.blue, 16), -0.55, 0.525, 0), at(shade(new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 10), M.blue)), -0.55, Y, 0));
  g.add(at(cylX(0.065, 1.15, M.blue, 16), 0.025, Y, 0));
  // registro de gaveta no tubo de subida: corpo, haste e volante vermelho com raios
  g.add(at(rb(0.2, 0.24, 0.2, 0.05, M.blue), -0.55, 0.45, 0), at(cylZ(0.022, 0.22, M.inox, 10), -0.55, 0.45, 0.2));
  g.add(at(torus(0.12, 0.018, M.red, 28), -0.55, 0.45, 0.31));
  for (let k = 0; k < 3; k++) { const s = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 6), M.red)); s.position.set(-0.55, 0.45, 0.31); s.rotation.z = k * Math.PI / 3; g.add(s); }
  // flanges com parafusos
  [-0.3, 0.42].forEach(x => { g.add(at(cylX(0.12, 0.035, M.blue, 24), x, Y, 0));
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.add(at(cylX(0.012, 0.06, M.inox, 6), x, Y + Math.cos(a) * 0.09, Math.sin(a) * 0.09)); } });
  // corpo do hidrômetro (latão), bocais, aro cromado, mostrador e visor
  const body = new THREE.Group(); body.name = 'hidrometro-corpo'; body.position.set(0.06, Y, 0); g.add(body);
  body.add(cylZ(0.24, 0.2, M.brass, 32), at(cylX(0.09, 0.62, M.brass, 18), 0, 0, 0));
  body.add(at(torus(0.235, 0.022, M.inox, 40), 0, 0, 0.1));
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.222, 48), K.realize(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 })));
  dial.position.z = 0.101; dial.userData.open = true; dial.userData.noEdges = true; dial.name = 'hidrometro-mostrador'; body.add(dial);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.226, 0.226, 0.014, 40).rotateX(Math.PI / 2), K.realize(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1 })));
  glass.position.z = 0.112; glass.name = 'hidrometro-visor'; body.add(glass);
  g.add(at(cylY(0.04, 0.62, M.steel, 10), 0.06, 0.41, 0));                                  // suporte do corpo
  // engate rápido na saída e placa "ÁGUA POTÁVEL" em dois postes atrás
  g.add(at(cylX(0.085, 0.12, M.inox, 18), 0.66, Y, 0), at(rb(0.03, 0.14, 0.04, 0.01, M.inox), 0.66, Y + 0.12, 0.05));
  [-0.4, 0.4].forEach(x => g.add(at(cylY(0.025, 1.45, M.steel, 8), x, 0.8, -0.32)));
  g.add(at(rb(0.92, 0.26, 0.03, 0.01, M.blue), 0, 1.42, -0.32));
  const lbl = placard('ÁGUA POTÁVEL', 0.86, 0.2, '#1f5aa6', '#ffffff'); lbl.position.set(0, 1.42, -0.303); g.add(lbl);
  let shown = null;
  const draw = (v) => {   // mostrador: totalizador de 6 dígitos (o último rola), ponteiro e estrela de vazão girando
    const key = v.toFixed(2); if (key === shown) return; shown = key;
    const x = cv.getContext('2d'), C = 256;
    x.fillStyle = '#f3efe4'; x.fillRect(0, 0, 512, 512);
    x.strokeStyle = '#1b1d20'; x.lineCap = 'round';
    for (let i = 0; i < 50; i++) { const a = i / 50 * Math.PI * 2, r0 = i % 5 ? 214 : 198; x.lineWidth = i % 5 ? 3 : 6; x.beginPath(); x.moveTo(C + Math.sin(a) * r0, C - Math.cos(a) * r0); x.lineTo(C + Math.sin(a) * 230, C - Math.cos(a) * 230); x.stroke(); }
    x.fillStyle = '#1b1d20'; x.font = '700 30px Montserrat, Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; x.fillText(String(i), C + Math.sin(a) * 172, C - Math.cos(a) * 172); }
    x.font = '800 34px Montserrat, Inter, sans-serif'; x.fillText('m³', C, 330);
    // totalizador
    x.fillStyle = '#121416'; x.fillRect(C - 132, 150, 264, 62);
    const n = Math.floor(v), f = v - n, ds = String(n).padStart(6, '0').slice(-6);
    x.font = '700 46px Inter, monospace';
    for (let i = 0; i < 6; i++) {
      const cx = C - 110 + i * 44; x.save(); x.beginPath(); x.rect(cx - 20, 154, 40, 54); x.clip();
      x.fillStyle = i < 5 ? '#ffffff' : '#ff4b3a';
      if (i < 5) x.fillText(ds[i], cx, 183); else { x.fillText(ds[5], cx, 183 - f * 54); x.fillText(String((+ds[5] + 1) % 10), cx, 183 + 54 - f * 54); }
      x.restore();
    }
    // estrela de vazão (pequena, gira rápido) e ponteiro vermelho
    const sa = v / 6 * Math.PI * 2; x.save(); x.translate(C, 390); x.rotate(sa); x.fillStyle = '#c8201b';
    for (let k = 0; k < 6; k++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(-7, -26); x.lineTo(7, -26); x.closePath(); x.fill(); } x.restore();
    const pa = (v / 50) * Math.PI * 2; x.save(); x.translate(C, C); x.rotate(pa); x.fillStyle = '#d4231d';
    x.beginPath(); x.moveTo(-9, 30); x.lineTo(0, -200); x.lineTo(9, 30); x.closePath(); x.fill(); x.restore();
    x.fillStyle = '#1b1d20'; x.beginPath(); x.arc(C, C, 16, 0, Math.PI * 2); x.fill();
    tex.needsUpdate = true;
  };
  return { group: g, draw, outlet: [0.72, Y, 0] };
}

// ---------- 3.4: quadro de energia de terra (gabinete, tela de checks, tomadas na lateral +x, placa de alta tensão) ----------
function shoreBox(M) {
  const g = new THREE.Group(); g.name = 'quadro-terra';
  g.add(at(rb(2.6, 0.14, 1.2, 0.04, M.concrete), 0, 0.07, 0));
  g.add(at(rb(2.4, 2.0, 0.9, 0.05, M.cabinet), 0, 1.14, 0), at(rb(2.58, 0.08, 1.08, 0.03, M.dark), 0, 2.18, 0));
  [-0.6, 0.6].forEach(x => { g.add(at(rb(1.12, 1.82, 0.03, 0.012, M.cabinet), x, 1.14, 0.46)); g.add(at(rb(0.04, 0.22, 0.04, 0.012, M.inox), x + (x < 0 ? 0.5 : -0.5), 1.1, 0.49)); });
  for (let k = 0; k < 5; k++) g.add(at(rb(0.03, 0.05, 0.6, 0.012, M.dark), -1.215, 1.5 + k * 0.1, 0));   // venezianas na lateral −x
  // tomadas na lateral +x (os cabos saem daqui)
  const sockets = [-0.25, 0, 0.25].map(z => { g.add(at(cylX(0.11, 0.18, M.dark, 18), 1.29, 0.6, z)); g.add(at(cylX(0.12, 0.03, M.brass, 18), 1.39, 0.6, z)); return [1.42, 0.6, z]; });
  // tela de checks na porta esquerda: moldura e tela (decalque emissivo redesenhado quando muda)
  g.add(at(rb(0.98, 0.8, 0.03, 0.012, M.dark), -0.6, 1.42, 0.485));
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 416;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.748), K.realize(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
  screen.position.set(-0.6, 1.42, 0.502); screen.userData.open = true; screen.userData.noEdges = true; screen.name = 'quadro-terra-tela'; g.add(screen);
  const hv = placard('PERIGO\nALTA TENSÃO', 0.55, 0.4, '#ffd21a', '#111'); hv.position.set(0.6, 1.6, 0.478); g.add(hv);
  let shown = -1;
  const setChecks = (n) => {
    if (n === shown) return; shown = n;
    const x = cv.getContext('2d'); x.fillStyle = '#071116'; x.fillRect(0, 0, 512, 416);
    x.fillStyle = '#3fd0e0'; x.font = '800 34px Montserrat, Inter, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText('ENERGIA DE TERRA', 30, 42);
    x.fillStyle = 'rgba(63,208,224,0.35)'; x.fillRect(30, 70, 452, 3);
    POWER_CHECKS.forEach((c, i) => {
      const y = 122 + i * 80, on = i < n;
      x.beginPath(); x.arc(64, y, 26, 0, Math.PI * 2); x.fillStyle = on ? '#8fc347' : '#1d2a30'; x.fill();
      x.lineWidth = 4; x.strokeStyle = on ? '#cdeba8' : '#33434a'; x.stroke();
      if (on) { x.strokeStyle = '#0b1a07'; x.lineWidth = 7; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(51, y + 1); x.lineTo(61, y + 11); x.lineTo(79, y - 10); x.stroke(); }
      x.fillStyle = on ? '#e9f6dc' : '#5d6e75'; x.font = '700 36px Montserrat, Inter, sans-serif'; x.fillText(c.label, 112, y + 2);
    });
    tex.needsUpdate = true;
  };
  setChecks(0);
  return { group: g, setChecks, sockets };
}

export function quayside(tex = {}, opts = {}) {
  const M = mats(tex), group = new THREE.Group(); group.name = 'servicosCais';
  // grupo do navio: acessórios do costado e fumaça acompanham o casco
  let shipG = opts.ship;
  if (!shipG) { shipG = new THREE.Group(); shipG.position.set(BERTH.x, 0, BERTH.z); shipG.rotation.y = BERTH.ry; group.add(shipG); }
  const onShip = new THREE.Group(); onShip.name = 'servicosCais:costado'; shipG.add(onShip);
  const fitting = (p, w, h) => { const [lx, ly, lz] = toLocal(p); onShip.add(at(rb(w, h, 0.35, 0.04, M.dark), lx, ly, lz - 0.05));
    const f = cylZ(0.14, 0.12, M.steel, 14); f.position.set(lx, ly, lz - 0.28); onShip.add(f); };
  fitting(SPOTS.manifold, 0.7, 0.45); fitting(SPOTS.waterInlet, 0.5, 0.4); fitting(SPOTS.wasteOutlet, 0.6, 0.45);
  { const [lx, ly, lz] = toLocal(SPOTS.shoreInlet); onShip.add(at(rb(1.1, 1.0, 0.3, 0.04, M.cabinet), lx, ly, lz - 0.05));
    const hv = placard('SHORE\nPOWER', 0.5, 0.36, '#ffd21a', '#111'); hv.position.set(lx, ly + 0.2, lz - 0.21); hv.rotation.y = Math.PI; onShip.add(hv); }

  // ---- 3.1 combustível ----
  // caminhão paralelo ao cais; o mangote sai do armário traseiro, passa pela bandeja e cruza o cais até a tomada de bordo
  const [tx, , tz] = SPOTS.truck, d = SPOTS.truckDir, [mx, my, mz] = SPOTS.manifold;
  const tk = tanker(M); tk.position.set(tx, Y0, truckAt(0).z); tk.rotation.y = -d * Math.PI / 2; group.add(tk);   // x local (cabine) → +z·d
  tk.userData.prop = 'caminhao-tanque'; tk.userData.vmax = 4.5;   // chega de ré (choreo.truckAt) e estaciona antes de abrir a porta
  const rz = tz - 9.45 * d, sg = Math.sign(rz - mz), front = tz + 9.05 * d;                              // bocal traseiro; sg = sentido traseira → tomada
  const p2 = [tx + 2.6, Y0 + 0.08, rz - 2.6 * sg];
  const dieselPath = HOSE_PATHS.diesel;   // o mesmo trajeto que a coreografia usa (do volante do meio até a tomada de bordo)
  const dieselHose = liveHose(dieselPath, 0.06, M.hose, 'mangote-diesel'); group.add(dieselHose.mesh);
  const dieselFlow = fx.flowLine(dieselPath, FLOW_COLORS.diesel, { width: 0.068, pulses: 5 }); group.add(dieselFlow.group);
  group.add(at(tray(1.4, 1.1, M), tx + 0.9, Y0, rz - 1.0 * sg), at(tray(1.2, 1.0, M), -0.9, Y0, mz + 1.3 * sg));   // bandejas de contenção
  const kit = spillKit(M, tex); kit.position.set(tx + 3.6, Y0, rz + 1.6 * sg); kit.rotation.y = -0.4; group.add(kit);
  [[tx - 2.4, rz - 1.1 * sg], [tx + 2.4, rz - 1.1 * sg + 0.6], [tx - 2.4, front + 1.1 * d], [tx + 2.4, front + 1.1 * d], [-0.9, mz + 3.4 * sg], [-0.9, mz - 1.2 * sg]].forEach(([x, z]) => { const c = cone(M); c.position.set(x, Y0, z); group.add(c); });
  const zA = Math.min(mz - 1.8 * sg, front + 1.8 * d), zB = Math.max(mz - 1.8 * sg, front + 1.8 * d);
  const zone = fx.perimeter([[tx - 2.9, zA], [-0.4, zA], [-0.4, zB], [tx - 2.9, zB]], 0xff6a1a, { y: Y0 + 0.03, width: 0.14 }); group.add(zone.group);

  // ---- 3.2 água potável ----
  const [wx, , wz] = SPOTS.waterPoint;
  const wp = waterPoint(M); wp.group.position.set(wx + 0.6, Y0, wz + 1.2); wp.group.rotation.y = -Math.PI / 4; group.add(wp.group);
  wp.group.updateMatrix(); const wo = new THREE.Vector3(...wp.outlet).applyMatrix4(wp.group.matrix);
  const waterPath = HOSE_PATHS.water;
  const waterHose = liveHose(waterPath, 0.045, M.waterHose, 'mangote-agua'); group.add(waterHose.mesh);
  const waterFlow = fx.flowLine(waterPath, FLOW_COLORS.water, { width: 0.052, pulses: 4, glow: 2.0 }); group.add(waterFlow.group);

  // ---- 3.4 energia de terra ----
  // quadro com a frente (tela de checks) voltada para a câmera do 3.4, a noroeste; tomadas na lateral que olha o cais
  const [px, , pz] = SPOTS.shoreBox;
  const box = shoreBox(M); box.group.position.set(px, Y0, pz); box.group.rotation.y = -0.75; group.add(box.group); box.group.updateMatrix();
  const out = new THREE.Vector3(Math.cos(-0.75), 0, -Math.sin(-0.75));   // lateral +x do quadro no mundo
  // cabos: pagos do carretel de bordo (o trajeto começa na tomada do navio) até as tomadas do quadro; a energia corre do quadro ao navio
  const cables = HOSE_PATHS.power.map((path, i) => { const c = liveHose(path, 0.055, M.cable, 'cabo-energia'); group.add(c.mesh); return { ...c, path, i }; });
  const powerFlow = fx.flowLine([...cables[1].path].reverse(), FLOW_COLORS.power, { width: 0.064, pulses: 6 }); group.add(powerFlow.group);
  // fumaça das três descargas da chaminé (coordenadas locais do navio; o vento leva para ré e para boreste)
  const STACKS = [-1.15, 0, 1.15].map((z, i) => [6.75, 23.55 + i * 0.25 - Math.abs(z) * 0.1, z]);
  const smoke = fx.smoke({ seed: 11, origins: STACKS, dir: [-1, 0.35, 0], drift: [-1.6, 0, 0.7], emit: engineOn });
  // partida do motor (director.smokePuffAt): um sopro escuro e denso sobe das três descargas, abre e se dissipa; a fumaça
  // normal segue depois
  const puff = fx.smoke({ seed: 23, origins: STACKS, dir: [-0.6, 1, 0], speed: 5, rise: 2.2, drift: [-1.6, 0, 0.7], rate: 16, life: 4.5,
    size0: 1.2, size1: 9, color: 0x2b2826, alpha: 0.75, emit: (te) => smokePuffAt(te) > 0.3 });
  onShip.add(smoke.group, puff.group);

  // ---- 3.3 resíduos: estação de coleta seletiva com as 10 lixeiras (frentes para o lado de terra, fila ao longo do cais) ----
  const [sx, , sz] = SPOTS.skips;
  const station = wasteBins(tex); station.group.position.set(sx, Y0, sz); station.group.rotation.y = -Math.PI / 2; group.add(station.group);
  const o = SPOTS.wasteOutlet, wastePath = [[o[0] - 0.2, o[1], o[2]], [o[0] - 2.6, o[1] + 3.2, o[2] + 4.5], [sx + 4, Y0 + 5.6, sz - 1.5], [sx + 0.3, Y0 + 3.0, sz], [sx - 0.25, Y0 + 1.5, sz]];   // arco alto, a norte da traseira do caminhão
  const wasteFlow = fx.flowLine(wastePath, FLOW_COLORS.waste, { width: 0.06, pulses: 4, speed: 0.7, glow: 1.6 }); group.add(wasteFlow.group);

  // medidor: conta enquanto a água corre (3.2 → corte de seção; clímax → corte da Maré), 41,7 L/s
  const WATER = [[FLOW_START.water, rel('section', 0.45)], [rel('climax', 0.38), rel('tide', 0.55)]];
  const meterAt = (t) => 1234 + WATER.reduce((m, [a, b]) => m + 41.7 * K.clamp01((t - a) / (b - a)) * (b - a), 0);
  let last = null;
  function update(s) {
    const t = s.t, f = s.flows;
    // caminhão: chega de ré, para; porta abre e fecha; o volante da válvula principal gira na abertura (3.1)
    const k = truckAt(t); tk.position.z = k.z; tk.userData.door.rotation.y = -DOOR.open * k.door;
    tk.userData.valves[-0.6].rotation.x = 1.4 * Math.PI * 2 * K.smooth(K.range(t, ...ACT3.diesel.valve));
    const H = hoseAt(t);
    dieselHose.set(H.diesel.laid, H.diesel.hand); waterHose.set(H.water.laid, H.water.hand); cables.forEach((c, i) => c.set(H.power[i].laid, H.power[i].hand));
    const links = { diesel: K.clamp01(H.diesel.laid / dieselHose.L), water: K.clamp01(H.water.laid / waterHose.L), power: Math.min(...cables.map((c, i) => K.clamp01(H.power[i].laid / c.L))) };
    dieselFlow.update(Math.min(f.diesel, links.diesel), t); waterFlow.update(Math.min(f.water, links.water), t); powerFlow.update(Math.min(f.power, links.power), t);
    wasteFlow.update(K.clamp01(f.waste * 1.3), t);
    zone.update(s.safety['3.1'], t);
    smoke.update(1, t); puff.update(1, t);
    const checks = links.power > 0.99 ? POWER_CHECKS.filter(c => t >= c.t).length : 0; box.setChecks(checks);
    station.update(s);
    const m = meterAt(t); wp.draw(m);
    last = { t, links, m, checks };
  }
  update(stateAt(0));
  const status = () => ({
    flows: { diesel: dieselFlow.group.visible, water: waterFlow.group.visible, power: powerFlow.group.visible, waste: wasteFlow.group.visible },
    hoses: { ...last.links }, containment: zone.group.visible && stateAt(last.t).safety['3.1'] > 0.5, meter: +last.m.toFixed(3), smoke: engineOn(last.t),
    checks: last.checks, bins: station.status().bins.length, pedal: station.status().pedal,
  });
  // 3.3: âncora na lixeira do depósito (o cartão do HUD fica à esquerda dela, fora da placa "Coleta seletiva")
  station.group.updateMatrix(); const dep = new THREE.Vector3(...station.anchors.deposit).applyMatrix4(station.group.matrix).toArray();
  const anchors = { '3.1': [dieselPath[3][0], Y0 + 1.2, dieselPath[3][2]], '3.2': [wx + 0.9, Y0 + 1.1, wz + 1.2], '3.4': SPOTS.shoreInlet, '3.3': dep };
  const set = ({ t = rel('s3.3', 3.6) } = {}) => update(stateAt(t));   // model_shot: pose num instante
  return { group, update, set, status, anchors, smoke: smoke.group, truck: tk };
}
