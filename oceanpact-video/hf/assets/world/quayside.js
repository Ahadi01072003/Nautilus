// quayside.js — serviços de cais (spec §6, 0:20–0:36; reaparecem no clímax):
//   3.1 combustível: caminhão-tanque, mangote com linha âmbar, bandejas de contenção, kit de emergência, cones e perímetro;
//   3.2 água potável: ponto de água com totalizador (número gráfico rolando, sem valor real) e mangote azul;
//   3.4 energia de terra: quadro de conexão com 3 cabos amarelos; as chaminés param de soltar fumaça com a energia;
//   3.3 resíduos: 4 caçambas segregadas por cor (CONAMA 275) e linhas verde-acinzentadas do navio até cada uma.
// Cores de função só nas linhas luminosas (spec §5). Os acessórios do costado e a fumaça vão no grupo do navio
// (opts.ship); sem navio (model_shot), num grupo no berço com a mesma pose.
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { truck } from './equipment.js';
import { SPOTS, BERTH, QUAY, stateAt } from './director.js';
import { rel } from './timeline.js';

const Y0 = QUAY.topY;
export const FLOW_COLORS = { diesel: 0xffa630, water: 0x8fdcff, power: 0xffd84a, waste: 0x8fc98a };
// berço → local do navio (x = proa, z = boreste): x_l = −z, z_l = x − BERTH.x
const toLocal = ([x, y, z]) => [-(z - BERTH.z), y, x - BERTH.x];

// primeiro instante em que a energia de terra passa de 0,9: a partir dele os motores param (sem estado por quadro)
const POWER_ON = (() => { for (let t = rel('s3.4', -2); t < rel('section'); t += 1 / 60) if (stateAt(t).flows.power > 0.9) return t; return rel('s3.4', 1); })();
const engineOn = (te) => te < POWER_ON || te > 121.6;

// conexões: mangote cresce do cais até o navio e é recolhido no fim
const CONNECT = { diesel: [rel('s3.1', -0.4), rel('s3.1', 0.15), rel('section', 0.6), rel('section', 1.05)],
                  water: [rel('s3.2', -0.45), rel('s3.2', 0.18), rel('dossier', 2.52), rel('dossier', 2.94)],
                  power: [rel('s3.4', -0.47), rel('s3.4', 0.15), rel('dossier', 2.38), rel('dossier', 2.8)] };
const linkAt = (t, [a, b, c, d]) => K.smooth(K.range(t, a, b)) * (1 - K.smooth(K.range(t, c, d)));

function mats() {
  return {
    hose: K.mat(0x17191b, { rough: 0.8, metal: 0.05 }),
    waterHose: K.mat(0x1d4f9c, { rough: 0.55, metal: 0.05 }),
    cable: K.mat(0xd9a90e, { rough: 0.6 }),
    steel: K.mat(0x9aa4ae, { rough: 0.35, metal: 0.8 }),
    tank: K.mat(0xc9cdd0, { tri: 'sheet', triScale: 6, rough: 0.35, metal: 0.75, aS: 0.2, nS: 0.25 }),
    dark: K.mat(0x2a2f35, { tri: 'painted', rough: 0.65, metal: 0.4, aS: 0.35 }),
    tray: K.mat(0xd2a01a, { tri: 'painted', rough: 0.6, metal: 0.4, aS: 0.4, nS: 0.5 }),
    red: K.mat(0xb3201b, { rough: 0.45, metal: 0.2 }),
    orange: K.mat(0xe2621b, { rough: 0.6 }),
    white: K.mat(0xe9ecee, { rough: 0.6 }),
    cabinet: K.mat(0x8e979e, { tri: 'painted', rough: 0.5, metal: 0.45, aS: 0.3, nS: 0.4 }),
    blue: K.mat(0x1f5aa6, { tri: 'painted', rough: 0.55, metal: 0.3, aS: 0.3 }),
    panel: K.mat(0x0d1418, { rough: 0.3, metal: 0.2 }),
    brass: K.mat(0xb08d3a, { rough: 0.35, metal: 0.85 }),
    rubber: K.mat(0x121314, { rough: 0.9 }),
  };
}
const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };
const tubeAlong = (pts, r, m, seg = 64) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'); const mesh = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 10, false), m); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.noEdges = true; return mesh; };
// revela um tubo do início ao fim (cresce ao longo do caminho)
const reveal = (mesh, k) => { const n = mesh.geometry.index.count, c = Math.floor(n * K.clamp01(k) / 6) * 6; mesh.geometry.setDrawRange(0, c); mesh.visible = c > 0; };
function placard(text, w, h, bg, fg) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * h / w); const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(4, 4, cv.width - 8, cv.height - 8);
  x.fillStyle = fg; x.font = `700 ${Math.round(cv.height * 0.42)}px Inter, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  text.split('\n').forEach((l, i, a) => x.fillText(l, cv.width / 2, cv.height * (i + 0.5) / a.length + 2));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), K.realize(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })));
  m.userData.noEdges = true; return m;
}

// ---------- 3.1: caminhão-tanque (carreta do kit + tanque elíptico, passarela, válvulas e placas de risco) ----------
function tanker(M) {
  const g = truck(0xeef0f1);
  const tank = K.cyl(1.18, 1.18, 12.6, M.tank, 28); tank.rotation.z = Math.PI / 2; tank.scale.set(1, 1, 0.92); tank.position.set(-1.9, 2.75, 0); g.add(tank);
  [-8.2, 4.4].forEach(x => { const cap = new THREE.Mesh(new THREE.SphereGeometry(1.18, 24, 12), M.tank); cap.scale.set(0.28, 1, 0.92); cap.position.set(x, 2.75, 0); cap.castShadow = true; g.add(cap); });
  for (let x = -7.6; x <= 3.8; x += 2.85) { const ring = K.cyl(1.2, 1.2, 0.08, M.steel, 28); ring.rotation.z = Math.PI / 2; ring.scale.set(1, 1, 0.93); ring.position.set(x, 2.75, 0); g.add(ring); }
  [-7, -1.9, 3.2].forEach(x => g.add(at(K.box(0.5, 0.3, 2.0, M.dark), x, 1.62, 0)));                // berços sobre a prancha
  g.add(at(K.box(10.5, 0.05, 0.6, M.dark), -1.9, 3.98, 0));                                  // passarela no topo
  [-6, -3, 0, 2.6].forEach(x => g.add(at(K.cyl(0.28, 0.28, 0.18, M.steel, 14), x, 3.98, 0))); // bocas de visita
  [-1, 1].forEach(s => { for (let x = -7.2; x <= 3.4; x += 2.6) g.add(at(K.box(0.04, 0.55, 0.04, M.steel), x, 4.25, s * 0.3)); g.add(at(K.box(10.6, 0.04, 0.04, M.steel), -1.9, 4.5, s * 0.3)); });
  g.add(at(K.box(1.4, 0.9, 2.5, M.dark), -8.9 + 0.3, 1.25, 0));                              // armário de válvulas traseiro
  [-0.6, 0, 0.6].forEach(z => g.add(at(K.cyl(0.07, 0.07, 0.35, M.brass, 10), -9.45, 1.1, z)));
  // placas: painel laranja ONU 30/1202 (diesel) e "INFLAMÁVEL" nas laterais e na traseira
  [-1, 1].forEach(s => { const p = placard('30\n1202', 0.42, 0.32, '#ff7a1a', '#111'); p.position.set(-1.9, 2.4, s * 1.1); p.rotation.y = s > 0 ? 0 : Math.PI; g.add(p);
    const f = placard('INFLAMÁVEL', 1.6, 0.34, '#ffffff', '#b3201b'); f.position.set(2.5, 2.9, s * 1.1); f.rotation.y = s > 0 ? 0 : Math.PI; g.add(f); });
  const rp = placard('30\n1202', 0.42, 0.32, '#ff7a1a', '#111'); rp.position.set(-9.315, 1.5, 0); rp.rotation.y = -Math.PI / 2; g.add(rp);
  g.traverse(o => { if (o.isMesh) o.userData.noEdges = true; });
  return g;
}
function cone(M) {
  const g = new THREE.Group();
  g.add(at(K.box(0.42, 0.04, 0.42, M.rubber), 0, 0.02, 0));
  const c = K.cyl(0.03, 0.16, 0.7, M.orange, 16); c.position.y = 0.39; g.add(c);
  const b = K.cyl(0.075, 0.105, 0.14, M.white, 16); b.position.y = 0.44; g.add(b);
  return g;
}
function spillKit(M) {   // contentor amarelo de 240 L com rodas + extintor de pó ao lado
  const g = new THREE.Group();
  g.add(at(K.box(0.72, 1.0, 0.58, M.tray), 0, 0.55, 0), at(K.box(0.78, 0.06, 0.64, M.tray), 0, 1.08, 0));
  [-0.25, 0.25].forEach(z => { const w = K.cyl(0.1, 0.1, 0.06, M.rubber, 12); w.rotation.x = Math.PI / 2; w.position.set(-0.3, 0.1, z); g.add(w); });
  const p = placard('KIT DE\nEMERGÊNCIA', 0.6, 0.36, '#ffd21a', '#111'); p.position.set(0.37, 0.7, 0); p.rotation.y = Math.PI / 2; g.add(p);
  const ext = K.cyl(0.09, 0.09, 0.62, M.red, 14); ext.position.set(0.15, 0.31, 0.62); g.add(ext);
  g.add(at(K.cyl(0.035, 0.035, 0.1, M.dark, 8), 0.15, 0.67, 0.62));
  return g;
}

// ---------- 3.2: ponto de água: coluna com registro e totalizador com visor digital ----------
function waterPoint(M) {
  const g = new THREE.Group();
  g.add(at(K.box(1.2, 0.08, 0.9, M.cabinet), 0, 0.04, 0));
  const col = K.cyl(0.12, 0.12, 0.95, M.blue, 14); col.position.set(-0.3, 0.55, 0); g.add(col);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 16), M.red); wheel.position.set(-0.3, 1.08, 0); wheel.rotation.x = Math.PI / 2; g.add(wheel);
  g.add(at(K.box(0.62, 1.15, 0.36, M.cabinet), 0.32, 0.65, 0));                            // gabinete do medidor
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.175), K.realize(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
  screen.position.set(0.32, 0.98, 0.185); screen.userData.noEdges = true; g.add(screen);
  const lbl = placard('ÁGUA POTÁVEL', 0.5, 0.1, '#1f5aa6', '#ffffff'); lbl.position.set(0.32, 0.78, 0.185); g.add(lbl);
  let shown = null;
  const draw = (v) => {   // totalizador: 6 dígitos; o último rola verticalmente (número gráfico, sem valor real)
    const key = v.toFixed(2); if (key === shown) return; shown = key;
    const x = cv.getContext('2d'); x.fillStyle = '#04141a'; x.fillRect(0, 0, 512, 160);
    x.font = '700 104px Inter, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#7fe3ff';
    const n = Math.floor(v), f = v - n, ds = String(n).padStart(6, '0').slice(-6);
    for (let i = 0; i < 5; i++) x.fillText(ds[i], 46 + i * 70, 84);
    x.save(); x.beginPath(); x.rect(400, 14, 78, 136); x.clip(); x.fillStyle = '#ffffff';
    x.fillText(ds[5], 46 + 5 * 70, 84 - f * 120); x.fillText(String((+ds[5] + 1) % 10), 46 + 5 * 70, 84 + 120 - f * 120); x.restore();
    x.fillStyle = 'rgba(127,227,255,0.5)'; x.font = '600 26px Inter, sans-serif'; x.fillText('m³ × 0,01', 440, 150 - 8);
    tex.needsUpdate = true;
  };
  return { group: g, draw };
}

// ---------- 3.4: quadro de conexão de energia de terra (gabinete, tomadas e placa de alta tensão) ----------
function shoreBox(M) {
  const g = new THREE.Group();
  g.add(at(K.box(2.6, 0.12, 1.2, M.cabinet), 0, 0.06, 0));
  g.add(at(K.box(2.4, 2.0, 0.9, M.cabinet), 0, 1.12, 0), at(K.box(2.5, 0.08, 1.0, M.dark), 0, 2.16, 0));
  [-0.6, 0.6].forEach(x => g.add(at(K.box(1.08, 1.8, 0.02, M.cabinet), x, 1.12, 0.46)));
  [-0.5, 0, 0.5].forEach(x => { const s = K.cyl(0.13, 0.13, 0.22, M.dark, 14); s.rotation.x = Math.PI / 2; s.position.set(x, 0.6, 0.55); g.add(s); });
  const hv = placard('PERIGO\nALTA TENSÃO', 0.55, 0.4, '#ffd21a', '#111'); hv.position.set(0.6, 1.6, 0.475); g.add(hv);
  const id = placard('ENERGIA DE TERRA', 0.9, 0.16, '#01435d', '#ffffff'); id.position.set(-0.6, 1.8, 0.475); g.add(id);
  return g;
}

// ---------- 3.3: caçamba (perfil trapezoidal, reforços e olhais) ----------
function skip(M, color, label) {
  const g = new THREE.Group(), m = K.mat(color, { tri: 'painted', rough: 0.6, metal: 0.35, aS: 0.45, nS: 0.6 });
  const prof = new THREE.Shape([new THREE.Vector2(-1.8, 0), new THREE.Vector2(1.8, 0), new THREE.Vector2(2.2, 1.35), new THREE.Vector2(-2.2, 1.35)]);
  const geo = new THREE.ExtrudeGeometry(prof, { depth: 1.9, bevelEnabled: false }).translate(0, 0, -0.95);
  const body = new THREE.Mesh(geo, m); body.position.y = 0.12; body.castShadow = body.receiveShadow = true; g.add(body);
  const inner = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.05, 1.7), K.mat(0x2b2722, { rough: 0.95 })); inner.position.y = 1.2; g.add(inner);
  [-1.2, 0, 1.2].forEach(x => g.add(at(K.box(0.12, 1.3, 1.96, m), x, 0.78, 0)));
  [-1, 1].forEach(s => g.add(at(K.box(0.5, 0.12, 2.0, M.dark), s * 1.2, 0.06, 0)));
  const p = placard(label, 1.3, 0.34, '#ffffff', '#15191c'); p.position.set(0, 0.85, 0.98); g.add(p);
  return g;
}

export function quayside(tex = {}, opts = {}) {
  const M = mats(), group = new THREE.Group(); group.name = 'servicosCais';
  // grupo do navio: acessórios do costado e fumaça acompanham o casco
  let shipG = opts.ship;
  if (!shipG) { shipG = new THREE.Group(); shipG.position.set(BERTH.x, 0, BERTH.z); shipG.rotation.y = BERTH.ry; group.add(shipG); }
  const onShip = new THREE.Group(); onShip.name = 'servicosCais:costado'; shipG.add(onShip);
  const fitting = (p, w, h) => { const [lx, ly, lz] = toLocal(p); const b = K.box(w, h, 0.35, M.dark); b.position.set(lx, ly, lz - 0.05); b.userData.noEdges = true; onShip.add(b);
    const f = K.cyl(0.14, 0.14, 0.12, M.steel, 12); f.rotation.x = Math.PI / 2; f.position.set(lx, ly, lz - 0.28); onShip.add(f); };
  fitting(SPOTS.manifold, 0.7, 0.45); fitting(SPOTS.waterInlet, 0.5, 0.4); fitting(SPOTS.wasteOutlet, 0.6, 0.45);
  { const [lx, ly, lz] = toLocal(SPOTS.shoreInlet); const b = K.box(1.1, 1.0, 0.3, M.cabinet); b.position.set(lx, ly, lz - 0.05); b.userData.noEdges = true; onShip.add(b);
    const hv = placard('SHORE\nPOWER', 0.5, 0.36, '#ffd21a', '#111'); hv.position.set(lx, ly + 0.2, lz - 0.21); hv.rotation.y = Math.PI; onShip.add(hv); }

  // ---- 3.1 combustível ----
  // caminhão paralelo ao cais; o mangote sai do armário traseiro, passa pela bandeja e cruza o cais até a tomada de bordo
  const [tx, , tz] = SPOTS.truck, d = SPOTS.truckDir, [mx, my, mz] = SPOTS.manifold;
  const tk = tanker(M); tk.position.set(tx, Y0, tz); tk.rotation.y = -d * Math.PI / 2; group.add(tk);   // x local (cabine) → +z·d
  const rz = tz - 9.45 * d, sg = Math.sign(rz - mz), front = tz + 9.05 * d;                              // bocal traseiro; sg = sentido traseira → tomada
  const p2 = [tx + 2.6, Y0 + 0.08, rz - 2.6 * sg];
  const dieselPath = [[tx, Y0 + 1.1, rz], [tx + 0.9, Y0 + 0.22, rz - 1.0 * sg], p2,
    [-2.4, Y0 + 0.08, K.lerp(p2[2], mz, 0.62)], [-0.9, Y0 + 0.12, mz + 1.3 * sg], [-0.2, Y0 + 0.5, mz + 0.55 * sg], [0.7, Y0 + 1.3, mz + 0.2 * sg], [mx - 0.15, my, mz]];
  const dieselHose = tubeAlong(dieselPath, 0.06, M.hose, 96); group.add(dieselHose);
  const dieselFlow = fx.flowLine(dieselPath, FLOW_COLORS.diesel, { width: 0.068, pulses: 5 }); group.add(dieselFlow.group);
  group.add(at(K.box(1.4, 0.14, 1.1, M.tray), tx + 0.9, Y0 + 0.07, rz - 1.0 * sg), at(K.box(1.2, 0.14, 1.0, M.tray), -0.9, Y0 + 0.07, mz + 1.3 * sg));   // bandejas de contenção
  const kit = spillKit(M); kit.position.set(tx + 3.6, Y0, rz + 1.6 * sg); kit.rotation.y = -0.4; group.add(kit);
  [[tx - 2.4, rz - 1.1 * sg], [tx + 2.4, rz - 1.1 * sg + 0.6], [tx - 2.4, front + 1.1 * d], [tx + 2.4, front + 1.1 * d], [-0.9, mz + 3.4 * sg], [-0.9, mz - 1.2 * sg]].forEach(([x, z]) => { const c = cone(M); c.position.set(x, Y0, z); group.add(c); });
  const zA = Math.min(mz - 1.8 * sg, front + 1.8 * d), zB = Math.max(mz - 1.8 * sg, front + 1.8 * d);
  const zone = fx.perimeter([[tx - 2.9, zA], [-0.4, zA], [-0.4, zB], [tx - 2.9, zB]], 0xff6a1a, { y: Y0 + 0.03, width: 0.14 }); group.add(zone.group);

  // ---- 3.2 água potável ----
  const [wx, , wz] = SPOTS.waterPoint;
  const wp = waterPoint(M); wp.group.position.set(wx + 0.6, Y0, wz + 1.2); wp.group.rotation.y = -Math.PI / 4; group.add(wp.group);
  const waterPath = [[wx + 0.2, Y0 + 0.5, wz + 1.0], [wx + 1.2, Y0 + 0.05, wz + 1.3], [-1.4, Y0 + 0.06, wz + 1.4], [-0.4, Y0 + 0.3, wz + 1.6], [0.7, Y0 + 1.2, wz + 1.85], [SPOTS.waterInlet[0] - 0.15, SPOTS.waterInlet[1], SPOTS.waterInlet[2]]];
  const waterHose = tubeAlong(waterPath, 0.045, M.waterHose); group.add(waterHose);
  const waterFlow = fx.flowLine(waterPath, FLOW_COLORS.water, { width: 0.052, pulses: 4, glow: 2.0 }); group.add(waterFlow.group);

  // ---- 3.4 energia de terra ----
  const [px, , pz] = SPOTS.shoreBox;
  const box = shoreBox(M); box.position.set(px, Y0, pz); box.rotation.y = Math.PI / 2; group.add(box);   // frente voltada para o cais (+x)
  const cables = [-0.5, 0, 0.5].map((o, i) => {
    const path = [[px + 0.55, Y0 + 0.6, pz - o], [px + 1.6, Y0 + 0.07, pz - o * 1.2 + 0.2], [K.lerp(px + 1.6, -2.0, 0.5), Y0 + 0.07, pz + 0.55 - o * 0.9], [-2.0, Y0 + 0.07, pz + 0.9 - o * 0.6], [-0.4, Y0 + 0.35, pz + 1.4 - o * 0.4], [0.7, Y0 + 1.8, pz + 1.8 - o * 0.3], [SPOTS.shoreInlet[0] - 0.2, SPOTS.shoreInlet[1] - 0.25, SPOTS.shoreInlet[2] - o * 0.3]];
    const m = tubeAlong(path, 0.055, M.cable); group.add(m); return { m, path, i };
  });
  const powerFlow = fx.flowLine(cables[1].path, FLOW_COLORS.power, { width: 0.064, pulses: 6 }); group.add(powerFlow.group);
  // fumaça das três descargas da chaminé (coordenadas locais do navio; o vento leva para ré e para boreste)
  const smoke = fx.smoke({ seed: 11, origins: [-1.15, 0, 1.15].map((z, i) => [6.75, 23.55 + i * 0.25 - Math.abs(z) * 0.1, z]), dir: [-1, 0.35, 0], drift: [-1.6, 0, 0.7], emit: engineOn });
  onShip.add(smoke.group);

  // ---- 3.3 resíduos segregados ----
  const [sx, , sz] = SPOTS.skips;
  const SKIPS = [[0x1f5aa6, 'PAPEL'], [0xb3201b, 'PLÁSTICO'], [0xd8a417, 'METAL'], [0xe2621b, 'PERIGOSOS']];
  const wasteFlows = SKIPS.map(([c, l], i) => {
    const z = sz - 6 + i * 4, s = skip(M, c, l); s.position.set(sx, Y0, z); s.rotation.y = Math.PI / 2; group.add(s);   // placas voltadas para o cais
    const o = SPOTS.wasteOutlet, path = [[o[0] - 0.2, o[1], o[2]], [o[0] - 2.6, o[1] + 3.2, o[2] + 4.5 + i * 0.8], [sx + 4, Y0 + 5.6, z], [sx + 0.4, Y0 + 1.9, z]];   // arco alto, a norte da traseira do caminhão
    const f = fx.flowLine(path, FLOW_COLORS.waste, { width: 0.05, pulses: 3, speed: 0.7, glow: 1.5 }); group.add(f.group); return f;
  });

  // medidor: conta enquanto a água corre (3.2 → corte de seção; clímax → corte da Maré), 41,7 L/s
  const WATER = [[rel('s3.2', 0.2), rel('section', 0.45)], [rel('climax', 0.38), rel('tide', 0.55)]];
  const meterAt = (t) => 1234 + WATER.reduce((m, [a, b]) => m + 41.7 * K.clamp01((t - a) / (b - a)) * (b - a), 0);
  let last = null;
  function update(s) {
    const t = s.t, f = s.flows;
    const links = { diesel: linkAt(t, CONNECT.diesel), water: linkAt(t, CONNECT.water), power: linkAt(t, CONNECT.power) };
    reveal(dieselHose, links.diesel); reveal(waterHose, links.water); cables.forEach(c => reveal(c.m, K.clamp01(links.power * 1.15 - c.i * 0.07)));
    dieselFlow.update(Math.min(f.diesel, links.diesel), t); waterFlow.update(Math.min(f.water, links.water), t); powerFlow.update(Math.min(f.power, links.power), t);
    wasteFlows.forEach((w, i) => w.update(K.clamp01(f.waste * 1.3 - i * 0.1), t));
    zone.update(s.safety['3.1'], t);
    smoke.update(1, t);
    const m = meterAt(t); wp.draw(m);
    last = { t, links, m };
  }
  update(stateAt(0));
  const status = () => ({
    flows: { diesel: dieselFlow.group.visible, water: waterFlow.group.visible, power: powerFlow.group.visible, waste: wasteFlows.some(w => w.group.visible) },
    hoses: { ...last.links }, containment: zone.group.visible && stateAt(last.t).safety['3.1'] > 0.5, meter: +last.m.toFixed(3), smoke: engineOn(last.t),
  });
  const anchors = { '3.1': [dieselPath[3][0], Y0 + 1.2, dieselPath[3][2]], '3.2': [wx + 0.9, Y0 + 1.1, wz + 1.2], '3.4': SPOTS.shoreInlet, '3.3': [sx, Y0 + 1.6, sz] };
  const set = ({ t = rel('s3.3', 3.6) } = {}) => update(stateAt(t));   // model_shot: pose num instante
  return { group, update, set, status, anchors, smoke: smoke.group };
}
