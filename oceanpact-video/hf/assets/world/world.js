// Monta o mundo (base, navios, equipamentos, looks) e aplica o estado do diretor a cada quadro.
// Regra: nada aparece do nada — todo objeto existe desde o início e só se revela com o wireframe/varredura,
// ou entra em cena se movendo.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import * as K from './kit.js';
import { buildSite, reelMesh, expansion, G5_SHIFT_Y } from './site.js';
import { parcelDosReis, ilhaDoMosqueiro, tug as tugModel, navLights } from './vessels.js';
import { crawlerCrane, spmt, truck, underRoller, pipeStand, excavatorShear, worker, reelDriver } from './equipment.js';
import { mainWarehouse, warehouse5000 } from './galpoes.js';
import { SPOTS, FLOWS, CUT, SHIP_ROUTES, ZONES, SWEEP, T, CRANE2, G5 } from './director.js';
import layout from '../layout.js';

const C = (h) => new THREE.Color(h);
const PAL = {
  paper: C(0xe9eef1), ink: C(0x01435d), navy: C(0x062a3a), neon: C(0x3fd0e0), green: C(0x8fc347),
  skyTopDay: C(0x5f93c4), skyHorDay: C(0xd9e6ee), skyTopDusk: C(0x1d3566), skyHorDusk: C(0xf2a07a),
  sunDay: C(0xfff2dc), sunDusk: C(0xff8a4c),
};
const clamp01 = t => Math.max(0, Math.min(1, t));
const easeIO = t => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

function paperTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const x = cv.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1024, 1024);
  x.strokeStyle = 'rgba(1,67,93,0.08)'; x.lineWidth = 1;
  for (let i = 0; i <= 1024; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 1024); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(1024, i); x.stroke(); }
  x.strokeStyle = 'rgba(1,67,93,0.18)'; x.lineWidth = 2;
  for (let i = 0; i <= 1024; i += 256) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 1024); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(1024, i); x.stroke(); }
  x.fillStyle = 'rgba(1,67,93,0.4)';
  for (let i = 0; i <= 1024; i += 128) for (let j = 0; j <= 1024; j += 128) { x.beginPath(); x.arc(i, j, 3, 0, 6.283); x.fill(); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function glowTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(160,250,255,0.95)'); g.addColorStop(0.45, 'rgba(63,208,224,0.35)'); g.addColorStop(1, 'rgba(63,208,224,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function wakeTexture() {  // esteira em V: espuma branca com ruído, mais densa junto à popa
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const x = cv.getContext('2d'); let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const v = rnd(), along = Math.pow(v, 0.7) * 512, spread = 18 + along * 0.42, side = rnd() < 0.5 ? -1 : 1, edge = rnd() < 0.6;
    const px = 128 + side * (edge ? spread * (0.85 + 0.15 * rnd()) : spread * rnd() * 0.5), a = (1 - along / 512) * (edge ? 0.55 : 0.28);
    x.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`; x.beginPath(); x.ellipse(px, along, 1.5 + rnd() * 3, 3 + rnd() * 6, 0, 0, 6.283); x.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function stripeTubeTexture() { // marcas do tramo: mostram o deslocamento do flexível
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8; const x = cv.getContext('2d');
  x.fillStyle = '#2b3036'; x.fillRect(0, 0, 64, 8); x.fillStyle = '#d6a21e'; x.fillRect(0, 0, 6, 8); x.fillStyle = '#3a4048'; x.fillRect(30, 0, 3, 8);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function stripeRunTexture() { // mesmas marcas, ao longo do comprimento (eixo v do cilindro)
  const cv = document.createElement('canvas'); cv.width = 8; cv.height = 64; const x = cv.getContext('2d');
  x.fillStyle = '#2b3036'; x.fillRect(0, 0, 8, 64); x.fillStyle = '#d6a21e'; x.fillRect(0, 0, 8, 6); x.fillStyle = '#3a4048'; x.fillRect(0, 30, 8, 3);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function skyDome() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: PAL.skyTopDay.clone() }, hor: { value: PAL.skyHorDay.clone() }, bot: { value: C(0x8a8f7a) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 hor; uniform vec3 bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(hor, top, pow(clamp(h*1.6,0.0,1.0), 0.6)) : mix(hor, bot, clamp(-h*6.0,0.0,1.0)); gl_FragColor = vec4(c,1.0); }',
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), m); s.frustumCulled = false; s.renderOrder = -10;
  return s;
}

// ---------- desenho da planta: várias canetas, cada uma num grupo, em encadeamento contínuo ----------
const DRAW_GROUPS = [   // v4: começa sob a íris da abertura (o pino do mapa abre na folha) e mantém o ritmo da v3
  { g: 0, t0: 4.6, t1: 6.6 },    // terreno, cais e cotas (desenhados sob a abertura: o contorno do pino é o mesmo, na mesma posição)
  { g: 1, t0: 7.7, t1: 11.0 },   // vias
  { g: 2, t0: 8.6, t1: 13.4 },   // edificações
  { g: 3, t0: 9.6, t1: 14.4 },   // áreas
  { g: 4, t0: 12.0, t1: 15.0 },  // cercas
];
function chain(segs) { // ordena por vizinho mais próximo a partir do segmento mais a oeste (traço contínuo)
  if (!segs.length) return [];
  const left = segs.slice(), out = [];
  let cur = left.reduce((m, s) => (Math.min(s.a[0], s.b[0]) < Math.min(m.a[0], m.b[0]) ? s : m), left[0]);
  let end = cur.a[0] <= cur.b[0] ? cur.b : cur.a; if (cur.a[0] > cur.b[0]) cur = { ...cur, a: cur.b, b: cur.a };
  left.splice(left.findIndex(s => s.a === cur.a || s.b === cur.a), 1); out.push(cur);
  while (left.length) {
    let bi = 0, bd = Infinity, flip = false;
    for (let i = 0; i < left.length; i++) { const s = left[i], da = Math.hypot(s.a[0] - end[0], s.a[1] - end[1]), db = Math.hypot(s.b[0] - end[0], s.b[1] - end[1]); if (da < bd) { bd = da; bi = i; flip = false; } if (db < bd) { bd = db; bi = i; flip = true; } }
    const s = left.splice(bi, 1)[0], o = flip ? { ...s, a: s.b, b: s.a } : s; out.push(o); end = o.b;
  }
  return out;
}
function dimSegments(terreno) { // cotas (sem números) e seta de norte, no estilo de prancha técnica
  const xs = terreno.map(p => p[0]), ys = terreno.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), off = 16, tk = 4, out = [];
  const L = (a, b) => out.push({ a, b, h: 0.6, g: 0 });
  L([x0, y1 + off], [x1, y1 + off]); [x0, x1].forEach(x => { L([x, y1 + 3], [x, y1 + off + tk]); L([x - tk, y1 + off - tk], [x + tk, y1 + off + tk]); });
  L([x0 - off, y0], [x0 - off, y1]); [y0, y1].forEach(y => { L([x0 - 3, y], [x0 - off - tk, y]); L([x0 - off - tk, y - tk], [x0 - off + tk, y + tk]); });
  const nx = x0 - 26, ny = y1 + 40; L([nx, ny - 14], [nx, ny + 16]); L([nx, ny + 16], [nx - 6, ny + 4]); L([nx, ny + 16], [nx + 6, ny + 4]);
  for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283, b = (k + 1) / 24 * 6.283; L([nx + 11 * Math.cos(a), ny + 11 * Math.sin(a)], [nx + 11 * Math.cos(b), ny + 11 * Math.sin(b)]); }
  return out;
}

export async function createWorld(renderer, { width, height, quality }) {
  const final = quality === 'final';
  const tl = new THREE.TextureLoader();
  const load = async (url, srgb = true, rep = true) => { const t = await tl.loadAsync(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  const [grass, sand, concrete, asphalt, waterNormal, symbolWhite, logoLight, logoCboLight, logoCboDark, facadeOP, facadeEQ, facadeSB, logoCboHoriz] = await Promise.all([
    load('assets/tex/aerial_grass_rock.jpg'), load('assets/tex/aerial_beach_01.jpg'), load('assets/tex/concrete_floor_02.jpg'),
    load('assets/tex/asphalt_02.jpg'), load('assets/tex/waternormals.jpg', false), load('assets/brand/symbol-white.png', true, false), load('assets/brand/logo-light.webp', true, false),
    load('assets/brand/logo-cbo-light.png', true, false), load('assets/brand/logo-cbo-dark.png', true, false),
    load('assets/brand/facade-oceanpact-log.png', true, false), load('assets/brand/equinor.png', true, false), load('assets/brand/subsea-base.png', true, false),
    load('assets/brand/logo-cbo-horiz-light.png', true, false),
  ]);
  const tex = { grass, sand, concrete, asphalt, waterNormal, symbolWhite, logoLight, logoCboLight, logoCboDark, facadeOP, facadeEQ, facadeSB, logoCboHoriz };
  const meanOf = (t) => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(t.image, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let s = 0; for (let i = 0; i < d.length; i += 4) { const lin = v => Math.pow(v / 255, 2.2); s += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]); } return s / 256; };
  const pbr = async (name) => { const [a, n, r] = await Promise.all([load(`assets/tex/${name}_Diffuse.jpg`), load(`assets/tex/${name}_nor_gl.jpg`, false), load(`assets/tex/${name}_Rough.jpg`, false)]); return { a, n, r, mean: Math.max(0.02, meanOf(a)) }; };
  const [sheet, cont, plate, rusty, asph, conc, shutter] = await Promise.all(['box_profile_metal_sheet', 'container_side', 'metal_plate', 'rusty_painted_metal', 'aerial_asphalt_01', 'dirty_concrete', 'painted_metal_shutter'].map(pbr));
  K.setTri('sheet', { ...sheet, scale: 2.4, aS: 0.55, nS: 1.4, rS: 0.7 });
  K.setTri('container', { ...cont, scale: 2.6, aS: 0.6, nS: 1.3, rS: 0.6 });
  K.setTri('hull', { ...plate, scale: 3.5, aS: 0.35, nS: 0.9, rS: 0.5 });
  K.setTri('painted', { ...rusty, scale: 2.2, aS: 0.45, nS: 0.8, rS: 0.6 });
  K.setTri('asphalt', { ...asph, scale: 9, aS: 0.85, nS: 1.0, rS: 0.5 });
  K.setTri('concrete', { ...conc, scale: 4, aS: 0.7, nS: 1.0, rS: 0.6 });
  K.setTri('shutter', { ...shutter, scale: 3, aS: 0.5, nS: 1.2, rS: 0.6 });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, width / height, 1, 9000);
  const hdr = await new HDRLoader().loadAsync('assets/tex/sky_1k.hdr');
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
  scene.environment = env; scene.environmentIntensity = 0.9;
  const hemi = new THREE.HemisphereLight(0xdfeaf2, 0x6b6248, 0.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dc, 3.0);
  sun.castShadow = true; sun.shadow.mapSize.set(final ? 4096 : 2048, final ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -340, right: 340, top: 260, bottom: -260, near: 10, far: 1600 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.5; scene.add(sun); scene.add(sun.target);
  const sky = skyDome(); scene.add(sky);
  scene.fog = new THREE.Fog(PAL.skyHorDay.clone(), 700, 3800);

  // ---- base ----
  const site = buildSite(layout, tex);
  scene.add(site.root);
  // ---- v5b: galpões detalhados (substituem o 'B' e o 'O11' do layout; o galpão oil spill volta a ser o do layout; o contorno continua na planta) ----
  const galM = mainWarehouse({ facade: { op: tex.facadeOP, eq: tex.facadeEQ, sb: tex.facadeSB } }), gal5 = warehouse5000({ length: G5.length, dest: G5.dest, mirror: G5.mirror });
  galM.group.position.set(92.4, 0, 71.0); gal5.group.position.set(G5.cx, 0, G5.cz); gal5.group.rotation.y = G5.ry; if (G5.mirror) gal5.group.scale.z = -1;
  galM.group.userData = { ...galM.group.userData, cx: 92.4, kind: 'galpao2', id: 'B' };
  gal5.group.userData = { ...gal5.group.userData, cx: G5.cx, kind: 'galpao2', id: 'O11' };
  site.root.add(galM.group, gal5.group); site.buildings.push(galM.group, gal5.group);
  const galLights = [...(galM.lights || []).map(l => [l, 'main']), ...(gal5.lights || []).map(l => [l, 'g5'])];
  galLights.forEach(([l]) => { l.userData.base = l.intensity; if (!l.parent) scene.add(l); l.visible = false; });
  const wireM = K.wireMat(PAL.neon.getHex(), final ? 1.6 : 1.1, 1);
  // o 5.000 (projeto) não tem arestas no wireframe: até ser apresentado é só a área demarcada
  const buildings = site.buildings.map(g => { const e = g.userData.id === 'O11' ? null : K.edgesOf(g, wireM); if (e) g.add(e); g.userData.edges = e; return g; });

  // ---- folha técnica e desenho da planta ----
  const paperTex = paperTexture(); paperTex.repeat.set(36, 36);
  const paperMat = new THREE.MeshBasicMaterial({ map: paperTex, color: PAL.paper.clone(), transparent: true, depthWrite: true, fog: false });
  paperMat.clippingPlanes = [K.PLANES.wire];
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600).rotateX(-Math.PI / 2), paperMat); paper.position.y = 0.34; paper.renderOrder = -1; scene.add(paper);
  const W3 = (p, h) => K.W(p[0], p[1], h);
  const allSegs = site.outline.concat(dimSegments(layout.terreno));
  const glowTex = glowTexture();
  const pens = DRAW_GROUPS.map(G => {
    const segs = chain(allSegs.filter(s => s.g === G.g)), flat = [], cum = [0];
    segs.forEach(s => { const A = W3(s.a, s.h), B = W3(s.b, s.h); flat.push(A.x, A.y, A.z, B.x, B.y, B.z); cum.push(cum[cum.length - 1] + Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1])); });
    const main = new LineMaterial({ color: PAL.ink.getHex(), linewidth: final ? 3.0 : 2.2, transparent: true, depthWrite: false }); main.clippingPlanes = [K.PLANES.wire]; K.WIRE_MATS.push(main);
    const halo = new LineMaterial({ color: PAL.neon.getHex(), linewidth: final ? 12 : 8, transparent: true, opacity: 0.3, depthWrite: false }); halo.clippingPlanes = [K.PLANES.wire]; K.WIRE_MATS.push(halo);
    const lines = K.segLines(flat, main), glow = K.segLines(flat, halo); glow.renderOrder = 1; lines.renderOrder = 2; scene.add(glow, lines);
    const penM = new LineMaterial({ color: PAL.ink.getHex(), linewidth: final ? 3.0 : 2.2, transparent: true, depthWrite: false }); penM.clippingPlanes = [K.PLANES.wire]; K.WIRE_MATS.push(penM);
    const pen = K.segLines([0, 0, 0, 0, 0, 0.001], penM); pen.renderOrder = 3; scene.add(pen);
    const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, blending: THREE.NormalBlending }));
    tip.scale.set(26, 26, 1); tip.renderOrder = 4; scene.add(tip);
    return { ...G, segs, cum, total: cum[cum.length - 1], lines, glow, main, halo, pen, penM, tip };
  });

  // ---- navios ----
  const parcel = parcelDosReis(tex); const pe = K.edgesOf(parcel, wireM); if (pe) parcel.add(pe);
  const mosq = ilhaDoMosqueiro(tex); const me = K.edgesOf(mosq.group, wireM); if (me) mosq.group.add(me);
  mosq.group.remove(mosq.reels[0]);
  const third = parcelDosReis(tex, 'PARCEL DAS PAREDES'); const te = K.edgesOf(third, wireM); if (te) third.add(te);
  const tugG = tugModel(); tugG.position.set(-30, 0.25, 31); third.add(tugG);
  const wakeTex = wakeTexture();
  const mkWake = (len, wid) => { const m = K.realize(new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false, opacity: 0 })); const w = new THREE.Mesh(new THREE.PlaneGeometry(wid, len), m); w.rotation.x = -Math.PI / 2; w.rotation.z = Math.PI / 2; w.userData.noEdges = true; return w; };
  const wake3 = mkWake(170, 44); wake3.position.set(-49 - 85, 0.38, 0); third.add(wake3);
  const wakeT = mkWake(60, 16); wakeT.position.set(-15 - 30, 0.12, 0); tugG.add(wakeT);
  const navMats = [...navLights(parcel, 33, 19.4, 10.8, [26, 30.2, 0]), ...navLights(mosq.group, 31.5, 16.2, 11.6, [28, 28.6, 0]), ...navLights(third, 33, 19.4, 10.8, [26, 30.2, 0])];
  [parcel, mosq.group, third].forEach(s => { s.position.y = -0.7; scene.add(s); });

  // ---- operação de flexíveis ----
  const crane = crawlerCrane(); crane.group.position.set(...SPOTS.crane); scene.add(crane.group);
  const ce = K.edgesOf(crane.group, wireM); if (ce) crane.group.add(ce);
  const spmt1 = spmt(), spmt2 = spmt(); [spmt1, spmt2].forEach(s => { const e = K.edgesOf(s, wireM); if (e) s.add(e); scene.add(s); });
  const reelA = reelMesh(10, 5, 0x1e2a3a, 0x24364a); scene.add(reelA);
  const reelB = reelMesh(10, 5, 0xd0682a, 0x1f2937); scene.add(reelB);
  // ---- v5b: 2º guindaste alinhado ao Parcel das Paredes: descomissiona uma bobina para os calços do cais (ANM só dentro dos galpões) ----
  const crane2 = crawlerCrane(); crane2.group.position.set(...CRANE2.pos); scene.add(crane2.group);
  { const e = K.edgesOf(crane2.group, wireM); if (e) crane2.group.add(e); }
  const coil2 = reelMesh(10, 5, 0x2b3a2f, 0x2a3038); scene.add(coil2);
  const chocks = new THREE.Group(); scene.add(chocks);
  { const cm = K.mat(0x6b4a2b, { rough: 0.85 }); [-1, 1].forEach(sd => { const w = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.55, 0.9), cm); w.position.set(CRANE2.place[0], CRANE2.place[1] + 0.27, CRANE2.place[2] + sd * 2.05); w.castShadow = w.receiveShadow = true; chocks.add(w); }); }

  // ---- zona de corte: under rollers, tramos, tesoura, peças, operários ----
  const Y0 = SPOTS.floorY, zone = new THREE.Group(); scene.add(zone);
  const tubeTex = stripeTubeTexture();
  // linhas horizontais (leste → oeste): under roller na ponta leste, bobina com eixo norte-sul, tramo correndo para oeste
  // v5: reel drivers do layout (Bobina em reel driver) no lugar dos under rollers: a bobina gira no eixo norte-sul e o tramo sai por baixo para oeste
  const RD = layout.elements.find(e => e.p?.mo?.b === 'reeldriver')?.p?.mo || {};
  const mkLine = (L, reelColor) => {
    const ur = reelDriver({ ...RD }); ur.position.set(L.reelX, Y0, L.z); zone.add(ur);   // cores do layout (estrutura amarela, bobina azul)
    ur.userData.setLoaded?.(true);
    const reel = ur.userData.reel, ry = ur.userData.reelCenter.y;
    for (let x = L.standTo; x < L.reelX - 7.5; x += 3.2) { const st = pipeStand(); st.position.set(x, Y0, L.z); st.rotation.y = Math.PI / 2; zone.add(st); }
    const ex = ur.userData.payoutExit, sy = Y0 + 1.46;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(L.reelX + ex.x, Y0 + ex.y, L.z), new THREE.Vector3(L.reelX + ex.x - 2.0, Y0 + ex.y - 0.25, L.z), new THREE.Vector3(L.reelX - 8.6, sy + 0.25, L.z), new THREE.Vector3(L.reelX - 10.2, sy + 0.04, L.z), new THREE.Vector3(L.reelX - 11.5, sy, L.z)]);
    const tm = K.realize(new THREE.MeshStandardMaterial({ map: tubeTex.clone(), roughness: 0.55, metalness: 0.1 })); tm.map.repeat.set(12, 1); tm.map.needsUpdate = true;
    const tubeUp = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.24, 12, false), tm); tubeUp.castShadow = true; zone.add(tubeUp);
    return { L, ur, reel, tm, sy, ry };
  };
  const lineA = mkLine(CUT.lineA, 0x1e2a3a), lineB = mkLine(CUT.lineB, 0x23324a);
  const runGeo = new THREE.CylinderGeometry(0.24, 0.24, 1, 12); runGeo.rotateZ(Math.PI / 2);   // eixo ao longo de x
  const runMat = () => K.realize(new THREE.MeshStandardMaterial({ map: stripeRunTexture(), roughness: 0.55, metalness: 0.1 }));
  const runA = new THREE.Mesh(runGeo, runMat()), freeA = new THREE.Mesh(runGeo, runMat()), runB = new THREE.Mesh(runGeo, runMat());
  [runA, freeA, runB].forEach(m => { m.castShadow = true; zone.add(m); });
  const pieceGeo = new THREE.CylinderGeometry(0.24, 0.24, CUT.lineA.piece, 12); pieceGeo.rotateZ(Math.PI / 2);
  const pieceM = K.realize(new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.55 }));
  const pieces = CUT.lineA.cuts.map(() => { const m = new THREE.Mesh(pieceGeo, pieceM); m.castShadow = true; m.visible = false; zone.add(m); return m; });
  const exc = excavatorShear(); exc.group.position.set(CUT.excavator.x, Y0, CUT.excavator.z); zone.add(exc.group);
  [[158, 133.5, 2.4], [186, 131.5, -1.0], [176, 110.4, 3.0]].forEach(([x, z, r]) => { const w = worker(r); w.position.set(x, Y0, z); zone.add(w); });
  [[160, 144.5], [165, 144.5]].forEach(([x, z], i) => { const r = reelMesh(4.4, 3, i ? 0xd0682a : 0x2a4f7a); r.position.set(x, Y0 + 2.2, z); zone.add(r); });
  const ze = K.edgesOf(zone, wireM); if (ze) zone.add(ze);

  // ---- caminhões circulando no anel viário ----
  const trucks = [truck(0xe8e8e8), truck(0x1f4f8a)]; trucks.forEach(t => { const e = K.edgesOf(t, wireM); if (e) t.add(e); scene.add(t); });

  // ---- rotas da operação (trilhas de luz no piso) ----
  const mkFlow = (P, color) => {
    const pts = []; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2)); for (let k = 0; k < n; k++) { const u = k / n; pts.push([a[0] + (b[0] - a[0]) * u, a[1], a[2] + (b[2] - a[2]) * u]); } }
    pts.push(P[P.length - 1]);
    const flat = []; for (let i = 0; i < pts.length - 1; i++) flat.push(...pts[i], ...pts[i + 1]);
    const m = new LineMaterial({ color, linewidth: final ? 6 : 4, transparent: true, opacity: 1, depthWrite: false }); K.WIRE_MATS.push(m);
    const l = K.segLines(flat, m); l.renderOrder = 5; scene.add(l); return { l, m, n: pts.length - 1 };
  };
  const flowD = mkFlow(FLOWS.decom.pts, PAL.green.getHex()), flowC = mkFlow(FLOWS.com.pts, PAL.neon.getHex());
  // ---- faixa de luz da varredura ----
  const gcv = document.createElement('canvas'); gcv.width = 4; gcv.height = 256; const gx = gcv.getContext('2d'); const gr = gx.createLinearGradient(0, 256, 0, 0);
  gr.addColorStop(0, 'rgba(120,240,255,1)'); gr.addColorStop(0.25, 'rgba(63,208,224,0.45)'); gr.addColorStop(1, 'rgba(63,208,224,0)'); gx.fillStyle = gr; gx.fillRect(0, 0, 4, 256);
  const curtainM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gcv), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  // a barra: cortina vertical + linha no chão + brilho largo, todos no plano da varredura (entra fora do quadro, já acesa)
  const bar = new THREE.Group(); bar.rotation.y = Math.atan2(SWEEP.dir[0], SWEEP.dir[2]); scene.add(bar);
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(5200, 90), curtainM); curtain.position.y = 45; bar.add(curtain);
  const hcv = document.createElement('canvas'); hcv.width = 4; hcv.height = 256; const hx = hcv.getContext('2d'); const hg = hx.createLinearGradient(0, 0, 0, 256);
  hg.addColorStop(0, 'rgba(63,208,224,0)'); hg.addColorStop(0.42, 'rgba(63,208,224,0.35)'); hg.addColorStop(0.5, 'rgba(220,255,255,1)'); hg.addColorStop(0.58, 'rgba(143,195,71,0.35)'); hg.addColorStop(1, 'rgba(143,195,71,0)'); hx.fillStyle = hg; hx.fillRect(0, 0, 4, 256);
  const floorGlowM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hcv), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(5200, 70).rotateX(-Math.PI / 2), floorGlowM); floorGlow.position.y = 0.9; bar.add(floorGlow);
  // núcleo em HDR (acima de 1) para continuar brilhando com o limiar de bloom alto durante a varredura
  const coreM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8ffff).multiplyScalar(2.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const core = new THREE.Mesh(new THREE.PlaneGeometry(5200, 1.6).rotateX(-Math.PI / 2), coreM); core.position.y = 1.0; bar.add(core);
  [curtain, floorGlow, core].forEach(m => { m.frustumCulled = false; m.renderOrder = 8; });

  // ---- rotas de atracação (realidade aumentada sobre o mar, só no wireframe) ----
  const routeObjs = Object.entries(SHIP_ROUTES).map(([k, Rt]) => {
    const pts = Rt.pts.slice().reverse();   // do berço de giro para trás: instanceCount = trecho que falta navegar
    const flat = []; for (let i = 0; i < pts.length - 1; i++) flat.push(pts[i][0], 0.9, pts[i][1], pts[i + 1][0], 0.9, pts[i + 1][1]);
    const m = new LineMaterial({ color: PAL.green.getHex(), linewidth: final ? 5 : 3.4, transparent: true, opacity: 0, depthWrite: false, dashed: true, dashSize: 7, gapSize: 5 }); m.clippingPlanes = [K.PLANES.wire]; K.WIRE_MATS.push(m);
    const line = K.segLines(flat, m); line.computeLineDistances(); line.renderOrder = 6; scene.add(line);
    const Lh = (k === 'mosq' ? 87 : 98.6) / 2 + 1.5, Bh = (k === 'mosq' ? 18.8 : 19) / 2 + 1.0, [bx, bz] = Rt.berth;
    const box = [[bx - Bh, bz - Lh], [bx + Bh, bz - Lh], [bx + Bh, bz + Lh], [bx - Bh, bz + Lh]], bf = [];
    for (let i = 0; i < 4; i++) { const a = box[i], b = box[(i + 1) % 4]; bf.push(a[0], 0.9, a[1], b[0], 0.9, b[1]); }
    const tip = bx + Bh + 1.5; bf.push(Rt.slideFrom - 6, 0.9, bz, tip, 0.9, bz, tip, 0.9, bz, tip + 6, 0.9, bz - 4, tip, 0.9, bz, tip + 6, 0.9, bz + 4);   // seta do deslocamento lateral
    const bm = new LineMaterial({ color: PAL.neon.getHex(), linewidth: final ? 4 : 2.8, transparent: true, opacity: 0, depthWrite: false }); bm.clippingPlanes = [K.PLANES.wire]; K.WIRE_MATS.push(bm);
    const boxL = K.segLines(bf, bm); boxL.renderOrder = 6; scene.add(boxL);
    return { k, src: Rt.pts, line, m, boxL, bm, n: pts.length - 1 };
  });

  // ---- setorização: cada categoria acende com preenchimento translúcido e contorno luminoso ----
  const ringOfE = e => e.p?.b?.length ? e.p.b[0][0] : e.g?.length ? e.g[0][0] : null;
  const toPlan = (x, z) => [x + K.CX, K.CY - z];
  const rectPlan = (x0, x1, z0, z1) => [toPlan(x0, z0), toPlan(x1, z0), toPlan(x1, z1), toPlan(x0, z1)];
  const topOf = {}; site.buildings.forEach(g => { if (g.userData.id) { const b = new THREE.Box3().setFromObject(g); topOf[g.userData.id] = b.max.y; } });
  const zp = Object.fromEntries(ZONES.map(z => [z.key, []]));
  const XP = expansion(layout), cen = r => [r.reduce((a, p) => a + p[0], 0) / r.length, r.reduce((a, p) => a + p[1], 0) / r.length];
  layout.elements.forEach(e => {
    let r = ringOfE(e); const b = e.p?.mo?.b || ''; if (!r || r.length < 3) return;
    // v5c: nada dentro das áreas de expansão futura; o 5.000 no lote novo; a armazenagem 6 sem o trecho do 5.000
    if (XP.inExcl(cen(r))) return;
    if (e.id === 'O11') r = r.map(p => [p[0], p[1] + G5_SHIFT_Y]);
    if (e.k === 'area' && /^Armazenagem aberta/.test(e.t)) { r = XP.clipSouth(r); if (e.id === 'O10') r = XP.clipXmin(r, 128.4); if (r.length < 3) return; }
    const top = (topOf[e.id] || 6) + 0.6;
    if (e.k === 'area' && e.t === 'Cais') zp.cais.push({ r, h: 0.8 });
    else if (e.k === 'area' && /^Armazenagem aberta/.test(e.t)) zp.armaz.push({ r, h: 0.8 });
    else if (e.k === 'edificacao' && b === 'baias') zp.baias.push({ r: e.id === 'Emx5187kxy8z' ? rectPlan(-56.5, 152.5, 108.7, 148.4) : r, h: 7.2 });
    else if (e.k === 'edificacao' && /^galpao/.test(b)) zp.galpoes.push({ r, h: top });
    else if (e.k === 'edificacao' && b === 'predio') zp.predios.push({ r, h: top });
  });
  zp.corte.push({ r: rectPlan(152.9, 205.0, 109.2, 146.9), h: 0.8 });
  const polyArea = r => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const zoneObjs = ZONES.map((Z, zi) => {
    const fillM = new THREE.MeshBasicMaterial({ color: Z.color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const lineM = new LineMaterial({ color: Z.color, linewidth: final ? 4.5 : 3.2, transparent: true, opacity: 0, depthWrite: false }); K.WIRE_MATS.push(lineM);
    const haloM = new LineMaterial({ color: Z.color, linewidth: final ? 16 : 11, transparent: true, opacity: 0, depthWrite: false }); K.WIRE_MATS.push(haloM);
    const grp = new THREE.Group(); grp.visible = false; scene.add(grp); const flat = []; let best = null;
    zp[Z.key].forEach(({ r, h }) => {
      const sh = new THREE.Shape(r.map(([x, y]) => new THREE.Vector2(x - K.CX, y - K.CY)));
      const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); g.translate(0, h, 0);
      const m = new THREE.Mesh(g, fillM); m.renderOrder = 7; grp.add(m);
      for (let i = 0; i < r.length; i++) { const a = K.W(r[i][0], r[i][1], h + 0.05), b = K.W(r[(i + 1) % r.length][0], r[(i + 1) % r.length][1], h + 0.05); flat.push(a.x, a.y, a.z, b.x, b.y, b.z); }
      const A = polyArea(r); if (!best || A > best.A) { const c = r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]); best = { A, at: [c[0] - K.CX, h + 2, -(c[1] - K.CY)] }; }
    });
    if (flat.length) { const halo = K.segLines(flat, haloM), line = K.segLines(flat, lineM); halo.renderOrder = 7; line.renderOrder = 8; grp.add(halo, line); }
    return { Z, zi, grp, fillM, lineM, haloM, at: best ? best.at : [0, 0, 0] };
  });

  // ---- luzes do cais acendem em sequência ao entardecer, com poças de luz no piso ----
  const pcv = document.createElement('canvas'); pcv.width = pcv.height = 128; const px = pcv.getContext('2d'); const pg = px.createRadialGradient(64, 64, 0, 64, 64, 64);
  pg.addColorStop(0, 'rgba(255,226,170,0.95)'); pg.addColorStop(0.35, 'rgba(255,200,130,0.45)'); pg.addColorStop(1, 'rgba(255,190,120,0)'); px.fillStyle = pg; px.fillRect(0, 0, 128, 128);
  const poolTex = new THREE.CanvasTexture(pcv); poolTex.colorSpace = THREE.SRGBColorSpace;
  const lampsSorted = site.lamps.slice().sort((a, b) => a.getWorldPosition(new THREE.Vector3()).z - b.getWorldPosition(new THREE.Vector3()).z);
  const lampFx = lampsSorted.map((hd, i) => {
    hd.material = hd.material.clone();
    const p = hd.getWorldPosition(new THREE.Vector3());
    const pm = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(34, 34).rotateX(-Math.PI / 2), pm); pool.position.set(p.x + 1.5, 0.5, p.z); pool.renderOrder = 5; scene.add(pool);
    return { hd, pm, delay: i / Math.max(1, lampsSorted.length - 1) };
  });

  // superfícies brancas não ofuscam: limita o albedo (linear) de todo material iluminado
  const seen = new Set();
  scene.traverse(o => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      if (!m || seen.has(m) || !(m.isMeshStandardMaterial) || !m.color || m.emissiveIntensity > 0.9) return; seen.add(m);
      const c = m.color, l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, cap = 0.42;
      if (l > cap) c.multiplyScalar(cap / l);
      if (l > 0.35) m.roughness = Math.max(m.roughness, 0.6);
    });
  });
  const nightMats = K.allMats().filter(m => m.userData.night);
  const beacons = [spmt1.userData.beacon, spmt2.userData.beacon, crane.beacon].filter(Boolean);
  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
  const riseOf = (rise, cx) => K.smooth((rise * 1.6) - ((cx + 260) / 760) * 0.6);
  const placeShip = (g, sh, k) => { g.position.set(sh.x, -0.7 + k.heave, sh.z); g.rotation.set(k.roll, sh.ry, k.pitch, 'YXZ'); };

  function update(s) {
    const t = s.t;
    camera.position.set(...s.cam.pos); camera.lookAt(...s.cam.target);
    if (camera.fov !== s.cam.fov) { camera.fov = s.cam.fov; camera.updateProjectionMatrix(); }
    // matrizes já neste quadro: o HUD projeta antes do render (sem isso usaria a câmera do quadro anterior)
    camera.updateMatrixWorld();
    K.setSweep(s.sweepX, SWEEP.dir);
    // folha e desenho da planta
    paper.visible = s.real < 1; paperMat.opacity = s.paper;
    paperMat.color.copy(PAL.paper).lerp(PAL.navy, s.paperDark);
    const ink = PAL.ink.clone().lerp(PAL.neon, s.paperDark);
    pens.forEach(P => {
      const p = easeIO((t - P.t0) / (P.t1 - P.t0)), target = p * P.total, show = s.real < 1 && t >= P.t0;
      let k = 0; while (k < P.segs.length && P.cum[k + 1] <= target) k++;
      P.lines.geometry.instanceCount = k; P.glow.geometry.instanceCount = k;
      P.lines.visible = P.glow.visible = show && k > 0;
      P.main.color.copy(ink); P.main.opacity = 1 - 0.5 * s.wire; P.halo.opacity = (0.3 + 0.2 * s.paperDark) * (1 - 0.6 * s.wire);
      const drawing = show && p > 0 && p < 1 && k < P.segs.length;
      P.pen.visible = drawing; P.tip.visible = drawing;
      if (drawing) {
        const sg = P.segs[k], f = (target - P.cum[k]) / Math.max(1e-6, P.cum[k + 1] - P.cum[k]);
        const A = W3(sg.a, sg.h), B = W3([sg.a[0] + (sg.b[0] - sg.a[0]) * f, sg.a[1] + (sg.b[1] - sg.a[1]) * f], sg.h);
        P.pen.geometry.setPositions([A.x, A.y, A.z, B.x, B.y, B.z]); P.penM.color.copy(ink);
        P.tip.position.set(B.x, B.y + 0.4, B.z); P.tip.material.opacity = 0.95 * Math.min(1, (t - P.t0) * 2, (P.t1 - t) * 2);
      }
    });
    wireM.opacity = s.wire; wireM.visible = s.wire > 0;
    buildings.forEach(g => { g.scale.y = Math.max(0.002, riseOf(s.rise, g.userData.cx)); });
    // navios (surgem com o wireframe ainda no mar e chegam navegando; o 3º se aproxima com rebocador)
    placeShip(parcel, s.ships.parcel, s.bob); placeShip(mosq.group, s.ships.mosq, { roll: -s.bob.roll * 0.9, pitch: s.bob.pitch * 1.1, heave: -s.bob.heave * 0.8 });
    placeShip(third, s.ships.third, { roll: s.bob.roll * 1.4, pitch: s.bob.pitch, heave: s.bob.heave * 1.2 });
    [parcel, mosq.group, third].forEach(g => { g.visible = s.wire > 0 || s.real > 0; });
    tugG.position.set(s.ships.tug.x, 0.25, s.ships.tug.z); tugG.rotation.y = s.ships.tug.ry;
    wake3.material.opacity = 0.85 * s.ships.third.v; wakeT.material.opacity = 0.7 * s.ships.third.v; wakeT.position.x = -45;
    // rotas de atracação: o trecho que falta navegar, tracejado em movimento; berço e seta do deslocamento lateral
    routeObjs.forEach(R => {
      const sh = s.ships[R.k], vis = s.routes * s.wire;
      R.line.visible = R.boxL.visible = vis > 0.001;
      if (!R.line.visible) return;
      let j = 0, bd = Infinity; R.src.forEach((p, i) => { const d = (p[0] - sh.x) ** 2 + (p[1] - sh.z) ** 2; if (d < bd) { bd = d; j = i; } });
      R.line.geometry.instanceCount = sh.phase <= 1 ? Math.max(0, R.n - j) : 0;
      R.m.opacity = 0.95 * vis; R.m.dashOffset = -t * 14;
      R.bm.opacity = vis * (0.45 + 0.55 * Math.max(sh.slide, sh.phase >= 1 ? 0.35 : 0));
    });
    // guindaste, SPMTs e bobinas
    crane.set({ slew: s.op.slew, boom: s.op.boom, drop: s.op.drop, sway: s.op.sway.off });
    spmt1.position.set(...s.op.spmt1); spmt1.rotation.y = s.op.spmt1Ry;
    spmt2.position.set(...s.op.spmt2); spmt2.rotation.y = s.op.spmt2Ry;
    [spmt1, spmt2].forEach(sp => sp.updateMatrixWorld(true));
    const onDeck = (sp) => v3.set(0, sp.userData.deckTop + 5, 0).applyMatrix4(sp.matrixWorld);
    const place = (reel, holder) => {
      if (holder === 'ship') { mosq.group.updateMatrixWorld(true); reel.position.copy(mosq.group.localToWorld(v3.set(-4, 11.6, 0))); reel.quaternion.copy(mosq.group.quaternion); }
      else if (holder === 'hook') { crane.hookWorld(v3); reel.position.set(v3.x, v3.y - 5, v3.z); reel.rotation.set(0, Math.PI / 2, 0); }
      else { const sp = holder === 'spmt1' ? spmt1 : spmt2; reel.position.copy(onDeck(sp)); reel.rotation.set(0, sp.rotation.y, 0); }
    };
    place(reelA, s.op.reelA); place(reelB, s.op.reelB);
    crane.group.scale.y = Math.max(0.002, riseOf(s.rise, SPOTS.crane[0]));
    // v5: 2º guindaste e ANM (convés do navio → gancho → calços no cais)
    const c2 = s.crane2;
    crane2.set({ slew: c2.slew, boom: c2.boom, drop: c2.drop, sway: c2.sway.off });
    crane2.group.scale.y = Math.max(0.002, riseOf(s.rise, CRANE2.pos[0]));
    if (c2.anm === 'ship') { third.updateMatrixWorld(true); coil2.position.copy(third.localToWorld(v3.set(...CRANE2.pickLocal))); coil2.quaternion.copy(third.quaternion); }
    else if (c2.anm === 'hook') { crane2.hookWorld(v3); coil2.position.set(v3.x, v3.y - 5, v3.z); coil2.rotation.set(0, Math.PI / 2, 0); }
    else { coil2.position.set(CRANE2.place[0], CRANE2.place[1] + 5, CRANE2.place[2]); coil2.rotation.set(0, Math.PI / 2, 0); }
    coil2.visible = third.visible && s.real > 0.5; chocks.visible = s.real > 0.5;
    // v5: galpões (cobertura que abre, obra camada por camada, pórtico com a ANM, luzes internas só nas cenas internas)
    const gm = s.gal.main, g5 = s.gal.g5;
    galM.setCutaway(gm.cut); galM.setDoors(gm.doorW, gm.doorE); galM.animate(Math.max(0, gm.t));
    // pórtico do 5.000: tarefa do diretor (área de troca → quadrante demarcado → sai vazio pelo portão norte)
    gal5.setBuild(g5.build); gal5.setCutaway(g5.cut); gal5.setDoors({ w: g5.doorW, e: g5.doorE, a: g5.doorA }); gal5.setJob(g5.job);
    galLights.forEach(([l, w]) => { const k = w === 'main' ? gm.lights : g5.lights; l.visible = k > 0.003; l.intensity = l.userData.base * k; });
    // zona de corte
    const c = s.cut;
    // o tramo sai por baixo da bobina para oeste: a base do enrolamento anda para −x (rotação negativa em z)
    [[lineA, c.feedA], [lineB, c.feedB]].forEach(([ln, f]) => { const r = ln.ur.userData.reelCenter.y - ln.ur.userData.payout.y; ln.ur.userData.spin(-f / r); });
    [lineA, lineB].forEach((ln, i) => { const f = i ? c.feedB : c.feedA; ln.tm.map.offset.x = -f / 1.1; });
    // trecho reto ao longo de x: marcas correm para oeste, espaçadas a cada 1 m
    const setRun = (m, z, y, x0, x1, feed) => { const L = Math.max(0.01, x1 - x0); m.position.set((x0 + x1) / 2, y, z); m.scale.set(L, 1, 1); m.material.map.repeat.set(1, L); m.material.map.offset.y = (feed + x0) % 1; };
    const A = CUT.lineA, Bl = CUT.lineB;
    setRun(runA, A.z, lineA.sy, A.cutX, A.reelX - 11.5, c.feedA);
    setRun(freeA, A.z, lineA.sy, A.cutX - c.freeLen, A.cutX, c.feedA); freeA.visible = c.freeLen > 0.02;
    setRun(runB, Bl.z, lineB.sy, Math.max(Bl.standTo, Bl.endX0 - c.feedB), Bl.reelX - 11.5, c.feedB);
    pieces.forEach((m, k) => {
      const pc = c.pieces[k]; m.visible = !!pc; if (!pc) return;
      const from = v3.set(A.cutX - A.piece / 2, lineA.sy, A.z), to = v4.set(CUT.stack.x, Y0 + 0.24 + Math.floor(k / 3) * 0.44, CUT.stack.z0 + (k % 3) * 0.5);
      const u = pc.u; m.position.set(from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u + Math.sin(Math.PI * u) * 0.9, from.z + (to.z - from.z) * u); m.rotation.x = u * 4.0;
    });
    exc.pose(v3.set(A.cutX - CUT.excavator.x, lineA.sy - Y0 - 0.45 + (1 - c.reach) * 1.4, A.z - CUT.excavator.z), c.jaw);
    // caminhões
    trucks.forEach((tk, i) => { const p = s.trucks[i]; tk.position.set(p.x, Y0, p.z); tk.rotation.y = p.ry; });
    // trilhas da operação e varredura
    [[flowD, s.flowDecom], [flowC, s.flowCom]].forEach(([f, v]) => { f.l.geometry.instanceCount = Math.max(1, Math.floor(Math.min(1, v * 1.15) * f.n)); f.l.visible = v > 0.001; f.m.opacity = Math.min(1, v * 3); });
    bar.position.set(SWEEP.dir[0] * s.sweepX, 0, SWEEP.dir[2] * s.sweepX); bar.visible = s.sweepGlow > 0.001;
    curtainM.opacity = 0.55 * s.sweepGlow; floorGlowM.opacity = 0.7 * s.sweepGlow; coreM.opacity = s.sweepGlow;
    // setorização
    zoneObjs.forEach(Zo => {
      const v = s.zones[Zo.zi]; Zo.grp.visible = v > 0.001; if (!Zo.grp.visible) return;
      const flash = Math.exp(-Math.pow((t - Zo.Z.t - 0.45) / 0.35, 2));
      Zo.fillM.opacity = 0.24 * v + 0.22 * flash * v; Zo.lineM.opacity = v; Zo.haloM.opacity = (0.28 + 0.4 * flash) * v;
    });
    // luz: dia → entardecer
    const d = s.dusk;
    const el = THREE.MathUtils.lerp(0.75, 0.07, d), az = THREE.MathUtils.lerp(-2.35, -2.9, d);
    sun.position.set(Math.cos(az) * 900 * Math.cos(el), 900 * Math.sin(el), Math.sin(az) * 900 * Math.cos(el));
    sun.color.copy(PAL.sunDay).lerp(PAL.sunDusk, d); sun.intensity = THREE.MathUtils.lerp(2.5, 1.0, d);
    hemi.intensity = THREE.MathUtils.lerp(0.55, 0.4, d); hemi.color.setHex(0xdfeaf2).lerp(PAL.skyTopDusk, d * 0.6);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.95, 0.5, d);
    const u = sky.material.uniforms, pre = 1 - s.real;
    u.top.value.copy(PAL.skyTopDay).lerp(PAL.skyTopDusk, d).lerp(PAL.navy, pre);
    u.hor.value.copy(PAL.skyHorDay).lerp(PAL.skyHorDusk, d).lerp(PAL.navy, pre);
    u.bot.value.setHex(0x8a8f7a).lerp(PAL.navy, pre);   // abaixo do horizonte também fica azul-noite antes da varredura
    scene.fog.color.copy(u.hor.value);
    const night = K.smooth((d - 0.35) / 0.5);
    nightMats.forEach(m => { m.emissiveIntensity = m.userData.night * night; });
    lampFx.forEach(L => { const on = K.smooth((night * 1.5 - L.delay * 0.5) / 0.35); L.hd.material.emissiveIntensity = (L.hd.material.userData.night || 6) * on; L.pm.opacity = 0.75 * on; });
    navMats.forEach(m => { m.emissiveIntensity = 0.2 + 3.5 * night; });
    beacons.forEach((b, i) => b.userData.blink(t, i * 0.37, d));
    exc.beacon.material.emissiveIntensity = (0.4 + 0.6 * d) * (0.4 + 4 * Math.pow(Math.max(0, Math.sin((t * 2.2 + 0.8) * Math.PI * 2)), 6));
    const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
    K.WIRE_MATS.forEach(m => m.resolution.copy(sz));
    tex.waterNormal.offset.set(t * 0.012, t * 0.007);
  }

  const pv = new THREE.Vector3();
  const project = (x, y, z) => { pv.set(x, y, z).project(camera); return { x: (pv.x * 0.5 + 0.5) * width, y: (-pv.y * 0.5 + 0.5) * height, visible: pv.z < 1 && Math.abs(pv.x) < 1.1 && Math.abs(pv.y) < 1.1 }; };
  const hudExtra = { zones: zoneObjs.map(Zo => ({ key: Zo.Z.key, label: Zo.Z.label, color: Zo.Z.color, t: Zo.Z.t, at: Zo.at })) };
  // durante a varredura o limiar sobe: só a barra (HDR) brilha; telhados brancos não estouram
  return { scene, camera, update, project, hudExtra, bloomFor: s => 0.08 + 0.9 * s.wireMix * s.wireMix * s.wire + 0.16 * s.sweepGlow + 0.5 * s.dusk, bloomThreshold: s => 0.97 + 0.6 * s.sweepGlow };
}
