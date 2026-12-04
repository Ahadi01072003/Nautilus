// world.js — monta o mundo do Estaleiro São Tomé e aplica o estado do diretor (stateAt) a cada quadro.
// Mantém do kit: HDRI, sol com sombras, cúpula do céu, névoa, água e o carregamento PBR triplanar.
// Mundo: x = leste (mar), y = cima, z = sul; água em y = 0; cais em x = 0 com topo em y = 2,5.
// Linha d'água: a origem do Parcel dos Reis fica em y = 0 (arfagem somada), a mesma referência do mapa de
// alturas medido (tools/colliders/parcel.json) que o teste de câmera usa.
// Módulos de serviço (Tasks 6–13) se registram aqui com { group, update(s), anchors? }.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as K from './kit.js';
import * as fx from './fx.js';
import { parcelDosReis, navLights } from './vessels.js';
import { catenary } from './parts.js';
import { yard } from './yard.js';
import { quayside } from './quayside.js';
import { interior } from './interior.js';
import { xray } from './xray.js';
import { people } from './people.js';
import { underwater } from './underwater.js';
import { handling } from './handling.js';
import { ndt } from './ndt.js';
import { climax } from './climax.js';
import { response } from './response.js';
import { crew } from './crew.js';
import { heaveAt } from './choreo.js';
import { SHIP, UNDERWATER, DOCK, LINE_IDS, shipToWorld, sunDirAt, eyeWorld } from './director.js';
import { rel } from './timeline.js';
import { HDRI, loadFonts } from './brand.js';

const C = (h) => new THREE.Color(h);
const PAL = {
  navy: C(0x062a3a), deep: C(0x0a3240),
  skyTopDay: C(0x5f93c4), skyHorDay: C(0xd9e6ee), skyTopDawn: C(0x3f5f8c), skyHorDawn: C(0xf0bc92),
  skyTopDusk: C(0x1d3566), skyHorDusk: C(0xf2a07a), skyTopGolden: C(0x4f78a8), skyHorGolden: C(0xf5c98e), ground: C(0x8a8f7a),
  sunDay: C(0xfff2dc), sunDawn: C(0xffb987), sunGolden: C(0xffc27a), sunDusk: C(0xff8a4c),
  hemiDay: C(0xdfeaf2), hemiDawn: C(0xe2d8d2), hemiGolden: C(0xeedcc0), hemiDusk: C(0x8f9bb8),
  underFog: C(0x0d4a59), sunWater: C(0x7fd6cc), hemiWater: C(0x5fa8b0), hemiGroundWater: C(0x0b2a30), hemiGround: C(0x6b6248),
};
const lerp = THREE.MathUtils.lerp;
const MOODS = ['dawn', 'day', 'golden', 'dusk'];
// mistura ponderada de um valor por humor de luz (pesos de stateAt(t).light)
const byLight = (L, v) => MOODS.reduce((acc, k) => acc + L[k] * v[k], 0);
const colorByLight = (out, L, c) => { out.setRGB(0, 0, 0); MOODS.forEach(k => { out.r += L[k] * c[k].r; out.g += L[k] * c[k].g; out.b += L[k] * c[k].b; }); return out; };

// ambiente: os quatro HDRIs CC0 (brand.js) misturados pelos pesos da luz numa equirretangular HDR e pré-filtrados (PMREM).
// Pesos quantizados em 1/24 e resultado em cache: a mesma mistura dá sempre o mesmo mapa (determinístico entre processos).
function envMixer(renderer, maps) {
  const rt = new THREE.WebGLRenderTarget(maps.day.image.width, maps.day.image.height, { type: THREE.HalfFloatType, depthBuffer: false });
  rt.texture.mapping = THREE.EquirectangularReflectionMapping;
  const mat = new THREE.ShaderMaterial({
    uniforms: { t0: { value: maps.dawn }, t1: { value: maps.day }, t2: { value: maps.golden }, t3: { value: maps.dusk }, w: { value: new THREE.Vector4() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D t0; uniform sampler2D t1; uniform sampler2D t2; uniform sampler2D t3; uniform vec4 w; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t0, vUv).rgb * w.x + texture2D(t1, vUv).rgb * w.y + texture2D(t2, vUv).rgb * w.z + texture2D(t3, vUv).rgb * w.w, 1.0); }',
    depthTest: false, depthWrite: false,
  });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false; scene.add(quad);
  const pm = new THREE.PMREMGenerator(renderer), cache = new Map(), Q = 24;
  return (L) => {
    const q = MOODS.map(k => Math.round(L[k] * Q)), n = q.reduce((a, b) => a + b, 0) || 1, key = q.join(',');
    if (cache.has(key)) { const e = cache.get(key); cache.delete(key); cache.set(key, e); return e.texture; }   // LRU
    mat.uniforms.w.value.set(q[0] / n, q[1] / n, q[2] / n, q[3] / n);
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(prev);
    const env = pm.fromEquirectangular(rt.texture);
    cache.set(key, env);
    if (cache.size > 16) { const [k0, e0] = cache.entries().next().value; e0.dispose(); cache.delete(k0); }
    return env.texture;
  };
}

function skyDome() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: PAL.skyTopDay.clone() }, hor: { value: PAL.skyHorDay.clone() }, bot: { value: PAL.ground.clone() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 hor; uniform vec3 bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(hor, top, pow(clamp(h*1.6,0.0,1.0), 0.6)) : mix(hor, bot, clamp(-h*6.0,0.0,1.0)); gl_FragColor = vec4(c,1.0); }',
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), m); s.name = 'ceu'; s.frustumCulled = false; s.renderOrder = -10;
  return s;
}
function wakeTexture() {  // esteira em V: espuma branca com ruído, mais densa junto à popa (do kit)
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const x = cv.getContext('2d'); let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const v = rnd(), along = Math.pow(v, 0.7) * 512, spread = 18 + along * 0.42, side = rnd() < 0.5 ? -1 : 1, edge = rnd() < 0.6;
    const px = 128 + side * (edge ? spread * (0.85 + 0.15 * rnd()) : spread * rnd() * 0.5), a = (1 - along / 512) * (edge ? 0.55 : 0.28);
    x.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`; x.beginPath(); x.ellipse(px, along, 1.5 + rnd() * 3, 3 + rnd() * 6, 0, 0, 6.283); x.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function foamTexture() {  // espuma circular dos propulsores laterais (borbulhas brancas em anel irregular)
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'), r = K.rng(77);
  for (let i = 0; i < 1800; i++) {
    const a = r() * 6.283, d = Math.pow(r(), 0.6) * 118, al = 0.5 * (1 - d / 128) * (0.4 + 0.6 * r());
    x.fillStyle = `rgba(255,255,255,${al.toFixed(3)})`; x.beginPath(); x.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 1 + r() * 4, 1 + r() * 3, a, 0, 6.283); x.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// cabos de amarração: [ponto no navio (local x, y, z; z < 0 = bombordo, lado do cais), z do cabeço no cais]
const MOORING = [
  [[45.5, 9.6, -6.2], -64], [[42, 9.6, -8.4], -48],     // lançante e través de proa
  [[8, 8.9, -10.3], 16], [[-14, 5.0, -10.4], -16],     // espringues (de vante para ré e de ré para vante)
  [[-41, 5.0, -10.1], 48], [[-47, 5.0, -8.6], 64],     // través e lançante de popa
];

export async function createWorld(renderer, { width, height, quality }) {
  const final = quality === 'final';
  await loadFonts();   // Montserrat carregada antes de qualquer decalque em canvas
  const tl = new THREE.TextureLoader();
  const load = async (url, srgb = true, rep = true) => { const t = await tl.loadAsync(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  const optional = (url) => load(url, true, false).catch(() => null);   // ex.: logo horizontal do casco (pendência 1)
  const [grass, sand, waterNormal, symbolWhite, logoLight, hullLogo] = await Promise.all([
    load('assets/tex/aerial_grass_rock.jpg'), load('assets/tex/aerial_beach_01.jpg'), load('assets/tex/waternormals.jpg', false),
    load('assets/brand/symbol-white.png', true, false), load('assets/brand/logo-light.webp', true, false), optional('assets/brand/hull-logo.png'),
  ]);
  const tex = { grass, sand, waterNormal, symbolWhite, logoLight, hullLogo };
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
  K.setSweep(1e6, [1, 0, 0]);   // tudo no look realista; o raio-X (Task 7) usa planos próprios do navio

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.5, 6000);
  const hdrMaps = Object.fromEntries(await Promise.all(MOODS.map(async k => { const h = await new HDRLoader().loadAsync(HDRI[k]); h.mapping = THREE.EquirectangularReflectionMapping; return [k, h]; })));
  const envAt = envMixer(renderer, hdrMaps);
  scene.environment = envAt({ dawn: 1, day: 0, golden: 0, dusk: 0 }); scene.environmentIntensity = 0.9;
  const hemi = new THREE.HemisphereLight(0xdfeaf2, 0x6b6248, 0.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dc, 3.0);
  sun.castShadow = true; sun.shadow.mapSize.set(final ? 4096 : 2048, final ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -300, right: 300, top: 260, bottom: -260, near: 10, far: 1800 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.5; scene.add(sun); scene.add(sun.target);
  sun.target.position.set(-40, 0, 0);
  const sky = skyDome(); scene.add(sky); sky.userData.fx = true;   // céu some debaixo d'água (fundo, não objeto: fora do portão "nada do nada")
  scene.fog = new THREE.Fog(PAL.skyHorDay.clone(), 700, 3800);

  // ---- terreno: campo atrás do pátio, enrocamento fora do muro de cais, morros ao longe, fundo do mar ----
  const grassG = new THREE.PlaneGeometry(3000, 6000).rotateX(-Math.PI / 2).translate(-1500, 2.3, 0); K.planarUV(grassG, 1 / 60);
  const grassM = K.realize(new THREE.MeshStandardMaterial({ map: grass, color: 0x9a9c88, roughness: 0.95 }));
  const ground = new THREE.Mesh(grassG, grassM); ground.receiveShadow = true; scene.add(ground);
  const rockM = K.mat(0x6c675f, { tri: 'concrete', triScale: 1.6, rough: 0.95, aS: 1.0, nS: 2.2 });
  [[150, 1500], [-1500, -150]].forEach(([z0, z1]) => {
    const len = z1 - z0, run = Math.hypot(10, 8.3), rv = new THREE.Mesh(new THREE.PlaneGeometry(run, len).rotateX(-Math.PI / 2), rockM);
    rv.rotation.z = -Math.atan2(8.3, 10); rv.position.set(5, 2.3 - 4.15, (z0 + z1) / 2); rv.receiveShadow = true; scene.add(rv);
  });
  const hillM = K.realize(new THREE.MeshStandardMaterial({ color: 0x5b6446, roughness: 1, map: grass }));
  [[-900, -500, 420, 60], [-1300, 200, 600, 110], [-1050, 900, 520, 80], [-1600, -1100, 700, 140], [-700, 1500, 380, 55]].forEach(([x, z, r, h]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), hillM); m.scale.set(r, h, r * 0.7); m.position.set(x, 2.2, z); scene.add(m);
  });
  const bedG = new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2).translate(2000, -14, 0); K.planarUV(bedG, 1 / 25);
  const bed = new THREE.Mesh(bedG, K.realize(new THREE.MeshStandardMaterial({ map: sand, color: 0x5d6a5e, roughness: 1 }))); bed.receiveShadow = true; scene.add(bed);

  // ---- água (do kit): física, espelhada no céu, normal animada (vista de baixo: underwater.js) ----
  waterNormal.repeat.set(60, 60);
  const waterM = K.realize(new THREE.MeshPhysicalMaterial({ color: 0x0b4d63, roughness: 0.06, metalness: 0, normalMap: waterNormal, normalScale: new THREE.Vector2(0.4, 0.4), clearcoat: 0.35, clearcoatRoughness: 0.12, side: THREE.FrontSide }));   // de baixo quem desenha é underwater.js
  // ondulação fina junto da câmera (v2, travessia §9.4): o mapa de normais em ladrilhos de 100 m fica liso a 1 m da lente e a
  // água rasante vira um espelho branco; duas amostras finas (≈4 m e ≈1,7 m) somem com a distância (8–60 m)
  // wLow: câmera rente à água (< 1 m, travessia) — mais uma escala, ladrilhos de 0,5 m e declive forte, nos 4 m junto da lente
  const wLow = { value: 0 };
  waterM.onBeforeCompile = (sh) => {
    sh.uniforms.wOff = { value: waterNormal.offset }; sh.uniforms.wLow = wLow;
    sh.vertexShader = 'varying vec2 vWXZ;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = 'varying vec2 vWXZ; uniform vec2 wOff; uniform float wLow;\n' + sh.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
  float wLowK = 0.0; vec2 wD3 = vec2(0.0);
  {
    float nearK = 1.0 - smoothstep(8.0, 60.0, length(vViewPosition));
    if (nearK > 0.0) {
      vec2 duv = vWXZ * 0.25 + wOff * 7.0;
      vec2 d1 = texture2D(normalMap, duv).xy * 2.0 - 1.0, d2 = texture2D(normalMap, duv * 2.3 + vec2(0.37, 0.71) - wOff * 11.0).xy * 2.0 - 1.0;
      vec2 dd = (d1 + d2 * 0.7) * 0.45 * nearK;
      float lowK = wLow * (1.0 - smoothstep(0.6, 4.0, length(vViewPosition)));
      if (lowK > 0.0) { vec2 d3 = texture2D(normalMap, vWXZ * 2.1 + vec2(0.13, 0.57) + wOff * 23.0).xy * 2.0 - 1.0; dd += d3 * 1.3 * lowK; wLowK = lowK; wD3 = d3; }
      vec3 tx = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz), tz = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
      normal = normalize(normal + tx * dd.x + tz * dd.y);
      clearcoatNormal = normalize(clearcoatNormal + tx * dd.x * 0.6 + tz * dd.y * 0.6);
    }
  }`).replace('#include <dithering_fragment>', `#include <dithering_fragment>
  // rente à água o reflexo do horizonte é quase uniforme (Fresnel ≈ 1): as faces das ondulações que olham para a lente mostram
  // o corpo d'água (escuro) e as outras o céu — estrias claras e escuras
  if (wLowK > 0.0) gl_FragColor.rgb *= mix(1.0, 0.5 + 0.65 * clamp(0.5 + 0.6 * (wD3.x * 0.6 + wD3.y * 0.8), 0.0, 1.0), wLowK * 0.85);`);
  };
  waterM.customProgramCacheKey = () => 'water-detail';
  const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), waterM); water.receiveShadow = true; water.position.set(1500, 0, 0); scene.add(water);

  // ---- estaleiro ----
  const modules = [];
  const register = (mod) => { if (mod.group && !mod.group.parent) scene.add(mod.group); modules.push(mod); return mod; };
  const Y = register(yard(tex));

  // ---- navio-herói (atraca e desatraca só com os próprios propulsores) ----
  const parcel = parcelDosReis(tex); scene.add(parcel); parcel.userData.prop = 'navio'; parcel.userData.vmax = 15;   // portão "nada do nada"
  let navMats = navLights(parcel, 33, 19.4, 10.8, [26, 30.2, 0]);
  const Q = register(quayside(tex, { ship: parcel }));   // serviços de cais 3.1–3.4 (acessórios do costado e fumaça no navio)
  const I = register(interior(tex, { ship: parcel }));   // sistemas internos em corte (1.2–1.4, 6.1–6.4), no grupo do navio
  const P = register(people(tex, { ship: parcel, interior: I }));   // pessoas e manutenção externa (1.1, 2.1, 2.3, 2.4; equipe do tanque 6.2) — antes do raio-X
  const X = register(xray(parcel, { interior: I }));     // corte de seção: meia-casca de bombordo em linhas, a de lá real, interior no trecho varrido
  navMats = navMats.flatMap(m => [X.cloneOf(m), X.farOf(m)]);   // o navio passou a usar cópias dos materiais (real e metade de lá)
  const U = register(underwater(tex, { ship: parcel, diver: P.at.diver, diverRig: P.rigs.diver }));   // abertura submersa e 2.2 (apêndices fora do raio-X)
  const H = register(handling(tex, { ship: parcel }));   // movimentação 4.1–4.4 (depois do raio-X: cargas no convés sem gêmeos)
  const N = register(ndt(tex, { ship: parcel }));        // inspeções e ensaios 5.1–5.4 (depois do raio-X; tudo no grupo do navio)
  const C = register(climax(tex, { ship: parcel }));     // clímax: volumes de luz das zonas e arcos dos fluxos (depois do raio-X)
  const RB = register(response(tex, {}));               // barco de resposta e barreira de contenção (cerco no atracar, recolhe na partida)
  const CR = register(crew(tex, { ship: parcel, truck: Q.truck, boat: RB.parts.boat }));   // equipe da coreografia (§9.6): depois dos pais, que ela segue
  const wakeTex = wakeTexture(), foamTex = foamTexture();
  const mkWater = (map, w, l) => { const m = K.realize(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0 })); const p = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), m); p.userData.noEdges = true; p.renderOrder = 2; return p; };
  const wakeS = mkWater(wakeTex, 40, 160); wakeS.rotation.y = -Math.PI / 2; wakeS.position.set(-49 - 80, 0.04, 0); parcel.add(wakeS);
  // espuma do thruster de proa (túnel em x 38,6) e dos azimutais de popa: sai pelo bordo oposto ao movimento lateral
  const foams = [38.6, -44].map(x => { const f = mkWater(foamTex, 16, 16); f.position.set(x, 0.05, 0); f.userData.fx = true; parcel.add(f); return f; });   // espuma: efeito de água (troca de bordo com opacidade 0)

  // ---- cabos de amarração: catenária da buzina do navio ao cabeço. A alça sai de bordo e chega ao cabeço (s.lines[i].out);
  // o guincho tensiona (tension): frouxo, o cabo quase toca a água; tenso, fica quase reto ----
  const ropeM = K.mat(0x4a5a66, { rough: 0.9 }), BOLLARD_Y = 3.15;
  const vA = new THREE.Vector3(), vE = new THREE.Vector3(), vF = new THREE.Vector3();
  const sagFor = (a, e, k) => { const L = a.distanceTo(e); return K.lerp(Math.max(0.02, Math.min(0.14 * L + 0.4, (a.y + e.y) / 2 - 0.35)), 0.008 * L, k); };
  const keyOf = (...v) => v.map(x => x.toFixed(3)).join(',');
  // sempre à vista: com out = 0 a alça está na buzina (o cabo vem de bordo); sai puxada pela retinida e volta a bordo na partida
  const ropes = MOORING.map(([, zb]) => { const m = catenary([0, 5, 0], [-0.95, BOLLARD_Y, zb], 1, 0.04, ropeM, 40); m.userData.noEdges = true; m.userData.key = ''; scene.add(m); return m; });
  // vA: a buzina; vE: a alça (director.eyeWorld: buzina → cabeço com out; na partida sai do cabeço e volta a bordo)
  const eyeAt = (i, s) => { const [p] = MOORING[i]; vA.set(...shipToWorld(p[0], p[1] + s.bob.heave, p[2], s.ship)); return vE.set(...eyeWorld(i, s.lines[i], s.ship, s.bob.heave)); };
  function updateRopes(s) {
    s.lines.forEach((l, i) => {
      const r = ropes[i];
      eyeAt(i, s);
      const sag = sagFor(vA, vE, l.tension), key = keyOf(vA.x, vA.y, vA.z, vE.x, vE.y, vE.z, sag);
      if (r.userData.key !== key) { r.userData.key = key; r.setEnds(vA, vE, sag); }
    });
  }
  // ---- retinidas (uma por cabo, choreo.heaveAt): a ponta presa na alça; a pinha na mão de quem lança (no convés) → voa até as
  // mãos erguidas do amarrador → segue nas mãos dele enquanto puxa a alça → largada no chão junto ao cabeço ----
  const heaveM = K.mat(0xe2c85a, { rough: 0.8 }), fistM = K.mat(0x23435f, { rough: 0.95 });
  const heaves = MOORING.map((_, i) => {
    const line = catenary([0, 5, 0], [1, 5, 0], 0.2, 0.011, heaveM, 24), fist = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), fistM);
    line.userData.noEdges = fist.userData.noEdges = true; line.userData.key = ''; scene.add(line, fist);
    fist.name = 'pinha'; fist.userData.prop = 'retinida-' + LINE_IDS[i]; fist.userData.vmax = 25;
    return { i, line, fist };
  });
  const vH = new THREE.Vector3(), vH2 = new THREE.Vector3();
  const specW = (q, out) => q.frame === 'ship' ? parcel.localToWorld(out.set(...q.p)) : out.set(...q.p);
  function updateHeaves(s) {
    parcel.updateWorldMatrix(false, false);
    heaves.forEach(h => {
      const { B } = heaveAt(h.i, s.t), fly = B.frame === 'blend';
      eyeAt(h.i, s);   // vE: a alça
      if (fly) { specW(B.a, vH); specW(B.b, vH2); vH.lerp(vH2, B.k); vH.y += B.arc; }
      else if (B.frame === 'eye') vH.copy(vE).add(vH2.set(...(B.off || [0, 0, 0])));   // na partida a pinha segue presa à alça que sobe a bordo
      else specW(B, vH);
      h.fist.position.copy(vH);
      const d = vE.distanceTo(vH), sag = fly ? 0.05 + 0.15 * B.k : Math.min(0.5, 0.05 + 0.06 * d);
      const key = keyOf(vE.x, vE.y, vE.z, vH.x, vH.y, vH.z, sag);
      if (h.line.userData.key !== key) { h.line.userData.key = key; h.line.setEnds(vE, vH, sag); }
    });
  }

  // superfícies brancas não ofuscam: limita o albedo (linear) de todo material iluminado (do kit)
  const seen = new Set();
  scene.traverse(o => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      if (!m || seen.has(m) || !(m.isMeshStandardMaterial) || !m.color || m.emissiveIntensity > 0.9 || m === waterM) return; seen.add(m);
      const c = m.color, l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, cap = 0.42;
      if (l > cap) c.multiplyScalar(cap / l);
      if (l > 0.35) m.roughness = Math.max(m.roughness, 0.6);
    });
  });
  const nightMats = [...K.allMats(), ...X.clones].filter(m => m.userData.night);
  const placeShip = (g, sh, k) => { g.position.set(sh.x, k.heave, sh.z); g.rotation.set(k.roll, sh.ry, k.pitch, 'YXZ'); };
  const sz = new THREE.Vector2(), sunDir = new THREE.Vector3();

  function update(s) {
    const t = s.t;
    // câmera: plano de recorte próximo acompanha a distância ao alvo (macros a 4 m e aéreas a 200 m)
    camera.position.set(...s.cam.pos); camera.lookAt(...s.cam.target);
    const dist = Math.hypot(...s.cam.target.map((v, i) => v - s.cam.pos[i]));
    // rente à água o plano próximo também acompanha a altura da câmera: senão corta a superfície logo abaixo da lente e o
    // casco submerso aparece por baixo (saída d'água da abertura e do 2.2)
    camera.near = THREE.MathUtils.clamp(Math.min(dist * 0.05, 0.15 + 0.6 * Math.abs(s.cam.pos[1])), 0.15, 2.0); camera.fov = s.cam.fov; camera.updateProjectionMatrix();
    camera.updateMatrixWorld();   // project() (HUD) roda antes do render: sem isto usaria a câmera do quadro anterior
    // navio, esteira, espuma dos propulsores, cabos
    placeShip(parcel, s.ship, s.bob);
    parcel.userData.coat.update(s);   // ferrugem → primer → pintura no costado (planos do navio refeitos pela pose)
    wakeS.material.opacity = 0.85 * Math.min(1, s.ship.v);
    // propulsores: na atracação a água sai por boreste; na saída, por bombordo. Quando só a popa empurra (saída para o mar),
    // a espuma dos azimutais passa do través para trás do espelho de popa
    const side = t < rel('section') ? 1 : -1, th = s.ship.thrust, lat = th.stern > 0 ? Math.min(1, th.bow / th.stern) : 1;
    foams.forEach((f, i) => {
      const k = i === 0 ? th.bow : th.stern, l = i === 0 ? 1 : lat;
      f.position.set(i === 0 ? 38.6 : -44 - 10 * (1 - l), 0.05, side * (SHIP.beam / 2 + 6) * l);
      f.rotation.y = 0.6 * t + i; f.material.opacity = 0.8 * k * (0.75 + 0.25 * Math.sin(7.3 * t + i * 2));
    });
    updateRopes(s); updateHeaves(s);
    // módulos (estaleiro e serviços)
    modules.forEach(m => m.update(s));
    // luz: amanhecer, dia, hora dourada e entardecer misturados pelos pesos do diretor (HDRI, sol, hemisfério e céu juntos)
    const L = s.light, d = L.dusk;
    scene.environment = envAt(L);
    sunDir.set(...sunDirAt(s));
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 900);
    colorByLight(sun.color, L, { dawn: PAL.sunDawn, day: PAL.sunDay, golden: PAL.sunGolden, dusk: PAL.sunDusk });
    sun.intensity = byLight(L, { dawn: 1.7, day: 2.5, golden: 2.2, dusk: 1.0 });
    hemi.intensity = byLight(L, { dawn: 0.42, day: 0.55, golden: 0.46, dusk: 0.4 });
    colorByLight(hemi.color, L, { dawn: PAL.hemiDawn, day: PAL.hemiDay, golden: PAL.hemiGolden, dusk: PAL.hemiDusk }); hemi.groundColor.copy(PAL.hemiGround);
    scene.environmentIntensity = byLight(L, { dawn: 0.65, day: 0.95, golden: 0.8, dusk: 0.5 });
    const u = sky.material.uniforms;
    colorByLight(u.top.value, L, { dawn: PAL.skyTopDawn, day: PAL.skyTopDay, golden: PAL.skyTopGolden, dusk: PAL.skyTopDusk });
    colorByLight(u.hor.value, L, { dawn: PAL.skyHorDawn, day: PAL.skyHorDay, golden: PAL.skyHorGolden, dusk: PAL.skyHorDusk });
    u.bot.value.copy(PAL.ground);
    // corte de seção (v2): cais, céu e água seguem em cena — só um leve recuo da luz ambiente (X.dim ≤ 0,2) para as linhas
    // ciano e as telas lerem; o céu, a névoa e o fundo não mudam
    const xd = X.dim;
    if (xd > 0) { hemi.intensity *= 1 - 0.5 * xd; scene.environmentIntensity *= 1 - 0.5 * xd; }
    // debaixo d'água (underwater.js): ao cruzar a superfície a câmera troca de uma vez névoa, céu e luz (s.wet)
    const w = s.wet ?? 0;
    scene.fog.color.copy(u.hor.value).lerp(PAL.underFog, w);
    scene.fog.near = lerp(700, UNDERWATER.fogNear, w); scene.fog.far = lerp(3800, UNDERWATER.fogFar, w);
    sky.visible = w < 0.999; scene.background = w > 0.001 ? scene.fog.color : null;
    if (w > 0) {
      sun.color.lerp(PAL.sunWater, w); sun.intensity *= 1 - 0.45 * w;
      hemi.color.lerp(PAL.hemiWater, w); hemi.groundColor.lerp(PAL.hemiGroundWater, w); hemi.intensity *= 1 + 0.2 * w;
      scene.environmentIntensity *= 1 - 0.65 * w;
    }
    waterM.envMap = scene.environment; waterM.envMapIntensity = 0.6 * scene.environmentIntensity;   // água rasante: o horizonte dos HDRIs estouraria no espelho
    const night = K.smooth((d - 0.35) / 0.5);
    nightMats.forEach(m => { m.emissiveIntensity = m.userData.night * night; });
    navMats.forEach(m => { m.emissiveIntensity = 0.2 + 3.5 * night; });
    // pontos das partículas em metros (fx) e espessura das linhas wire na resolução real
    renderer.getDrawingBufferSize(sz);
    fx.setPointScale(sz.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
    K.WIRE_MATS.forEach(m => m.resolution.copy(sz));
    wLow.value = 1 - K.smooth((Math.abs(s.cam.pos[1]) - 0.1) / 0.9);
    const wt = s.wt ?? t; waterNormal.offset.set(wt * 0.012, wt * 0.007);   // relógio da água: acelera no time-lapse do cerco (§6.5)
  }

  const pv = new THREE.Vector3();
  const project = (x, y, z) => { pv.set(x, y, z).project(camera); return { x: (pv.x * 0.5 + 0.5) * width, y: (-pv.y * 0.5 + 0.5) * height, visible: pv.z < 1 && Math.abs(pv.x) < 1.1 && Math.abs(pv.y) < 1.1 }; };
  const hudExtra = { anchors: { ...Y.anchors, ...Q.anchors, ...I.anchors, ...P.anchors, ...U.anchors, ...H.anchors, ...N.anchors, ...C.anchors } };
  // de dia só o que é HDR (fluxos, faíscas, telas) passa do limiar; ao entardecer as luzes acesas também
  const bloomFor = s => 0.06 + 0.3 * s.dusk + 0.5 * s.neon + 0.15 * s.xray + 0.16 * (s.wet ?? 0) + 0.12 * s.climax;   // debaixo d'água a janela de Snell, os faróis e as varreduras brilham
  const bloomThreshold = s => 1.25 - 0.35 * s.dusk - 0.2 * s.neon - 0.1 * (s.wet ?? 0);
  return { scene, camera, update, project, hudExtra, bloomFor, bloomThreshold, register, parcel, yard: Y, quayside: Q, interior: I, people: P, xray: X, underwater: U, handling: H, ndt: N, climax: C, tex };
}
