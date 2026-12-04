// Contrato do HyperFrames (adaptado do exemplo path-traced-3d, modo raster):
// setup numa promessa em window.__hf.buildReady; cada quadro é desenhado só no hf-seek, a partir do tempo.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { createWorld } from './world.js';
import { stateAt, CROSSINGS } from './director.js';
import { BEATS } from './timeline.js';
import { createHud } from './hud.js';
import { CROSS_GLSL, crossingUniforms, setCrossingUniforms, crossingPass } from './crossing.js';

const READY_KEY = 'estaleiro-world';
const root = document.querySelector('[data-composition-id]');
const canvas = document.getElementById('world');
const width = Number(root.dataset.width), height = Number(root.dataset.height);
const vars = window.__hyperframes?.getVariables?.() ?? {};
const quality = vars.quality === 'final' ? 'final' : 'preview';
const scale = quality === 'final' ? 1 : 0.75;   // prévia v2: 3D em 1440×810 (spec v2 §10: no mínimo 1440×810)
const AO_OFF = new URLSearchParams(location.search).get('ao') === '0';   // só para a comparação do tools/test_post.cjs
const CROSS_OFF = new URLSearchParams(location.search).get('crossing') === '0';   // só para a comparação do tools/test_crossing.cjs

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(scale);
renderer.setSize(width, height, false);
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.outputColorSpace = THREE.SRGBColorSpace;

let world, composer, composerDry, cross, bloom, gtao, dof, shaft, grade, hud, shownTime = null;
// Math.random com semente durante a construção (ruído do GTAO idêntico em todos os workers de render)
function withSeededRandom(seed, build) {
  const nativeRandom = Math.random; let st = seed >>> 0;
  Math.random = () => { st = (st + 0x6d2b79f5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { return build(); } finally { Math.random = nativeRandom; }
}
// etalonagem final: contraste suave, split-tone (sombras azul-petróleo, altas luzes âmbar), vinheta e grão determinístico
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.32 }, uGrain: { value: 0.035 }, uRes: { value: new THREE.Vector2(1920, 1080) }, uWet: { value: 0 }, uSplit: { value: 0 }, ...crossingUniforms() },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uVig; uniform float uGrain; uniform vec2 uRes; uniform float uWet; uniform float uSplit; varying vec2 vUv;
    ${CROSS_GLSL}
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // na travessia a etalonagem subaquática vale por pixel: só abaixo da linha d'água da lente (mesma onda do passe)
      float wv = uSplit > 0.5 ? 1.0 - crossDry(crossLensDepth(vUv)) : uWet;
      if (wv > 0.0) {                                                    // debaixo d'água: o vermelho some, leve névoa azul-esverdeada
        vec2 px = 1.6 / uRes; vec3 b = (texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb) * 0.25;
        vec3 w = mix(c, b, 0.35) * vec3(0.8, 1.0, 1.05);
        float lw = dot(w, vec3(0.2126, 0.7152, 0.0722));
        c = mix(c, mix(w, vec3(lw) * vec3(0.86, 1.04, 1.08), 0.18), wv);
      }
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, c * vec3(0.93, 1.0, 1.04), (1.0 - l) * 0.35);           // sombras levemente azul-petróleo
      c = mix(c, c * vec3(1.04, 1.01, 0.95), l * 0.30);                  // altas luzes levemente âmbar
      c = (c - 0.5) * 1.06 + 0.5;                                          // contraste
      vec2 d = vUv - 0.5; c *= 1.0 - uVig * smoothstep(0.25, 0.85, length(d * vec2(1.0, 0.85)));
      float g = hash(floor(vUv * uRes) + floor(uTime * 60.0) * 1.7) - 0.5; c += g * uGrain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};
// feixes de luz debaixo d'água (espalhamento em tela, à moda de Mitchell): a luz da janela de Snell é arrastada
// em direção ao sol refratado e o casco, escuro, recorta os feixes; listras lentas imitam a quebra pelas ondas
const ShaftShader = {
  uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector2(0.5, 1.2) }, uLevel: { value: 0 }, uAspect: { value: 16 / 9 }, uTime: { value: 0 }, uCol: { value: new THREE.Color(0.55, 0.9, 1.0) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uLevel; uniform float uAspect; uniform float uTime; uniform vec3 uCol; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 d = vUv - uSun; float len = length(d * vec2(uAspect, 1.0));
      vec2 stp = d / max(length(d), 1e-4) * min(length(d), 0.55) / 24.0;
      vec2 q = vUv - stp * hash(gl_FragCoord.xy); float acc = 0.0, w = 1.0;
      for (int i = 0; i < 24; i++) {
        vec3 sc = texture2D(tDiffuse, q).rgb; float lum = dot(sc, vec3(0.2126, 0.7152, 0.0722));
        acc += smoothstep(0.18, 0.55, lum) * w; w *= 0.95; q -= stp;
      }
      acc /= 13.5;
      float a = atan(d.y, d.x * uAspect);
      float stripes = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(a * 23.0 + uTime * 0.35), 2.0) * (0.6 + 0.4 * sin(a * 9.0 - uTime * 0.23));
      stripes = mix(0.8, stripes, smoothstep(0.1, 0.5, len));   // junto do sol a luz é difusa, as listras só aparecem longe dele
      c += uCol * acc * stripes * uLevel * 0.5;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
const pixel = new Uint8Array(4);
function waitForGpu() { const gl = renderer.getContext(); renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); }

async function setup() {
  world = await createWorld(renderer, { width, height, quality });
  // v2 (Task 17): a camada 3D não desenha etiquetas; os cartões e anéis são motion graphics que seguem estas trilhas
  hud = createHud(root, world.hudExtra);
  window.__hudExtra = world.hudExtra; // leitura para ferramentas de verificação (tools/), não afeta o render
  window.__world = world; window.__renderer = renderer;   // portão de integridade (tools/test_integrity, integrity_views)
  // trilhas dos cartões e anéis (tools/export_screen_tracks.mjs): só a câmera do diretor, sem desenhar
  const aim = (time) => {
    const s = stateAt(time), c = world.camera;
    c.position.set(...s.cam.pos); c.lookAt(...s.cam.target); c.fov = s.cam.fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
    return s;
  };
  window.__cardTrack = (time) => hud.track(aim(time), world.project);
  // ponto 3D projetado com a câmera do diretor: [x, y, z] ou o código de um serviço (a âncora dele, que pode se mover);
  // front: o ponto está à frente da câmera (mesmo fora do quadro), para um anel que nasce fora e entra na tela
  const viewP = new THREE.Vector3();
  window.__projectAt = (time, p) => {
    const s = aim(time), q = typeof p === 'string' ? hud.anchorOf(p, s) : p;
    if (!q) return null;
    const r = world.project(q[0], q[1], q[2]);
    r.front = viewP.set(q[0], q[1], q[2]).applyMatrix4(world.camera.matrixWorldInverse).z < -world.camera.near;
    return r;
  };
  const rt = new THREE.WebGLRenderTarget(width * scale, height * scale, { type: THREE.HalfFloatType, samples: quality === 'final' ? 4 : 2 });
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(scale); composer.setSize(width, height);
  composer.addPass(new RenderPass(world.scene, world.camera));
  gtao = withSeededRandom(7, () => new GTAOPass(world.scene, world.camera, width * scale, height * scale));
  gtao.updateGtaoMaterial({ radius: 3.5, distanceExponent: 1.6, thickness: 2.5, scale: 1.0, samples: quality === 'final' ? 16 : 8 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: quality === 'final' ? 16 : 6 });
  gtao.blendIntensity = 0; gtao.enabled = false;
  composer.addPass(gtao);
  // desfoque de profundidade nos planos fechados (spec v2 §6): foco em cam.focus, só liga abaixo de ~14 m
  dof = new BokehPass(world.scene, world.camera, { focus: 10, aperture: 0, maxblur: 0.006 }); dof.enabled = false;
  composer.addPass(dof);
  // travessia da superfície (spec v2 §9.4): com a lente parte molhada o quadro seco sai de um compositor próprio (mesma
  // AO e profundidade de campo) e o passe compõe seco/molhado por pixel com menisco, refração e, depois de subir, gotas
  cross = crossingPass(THREE, ShaderPass, { width: width * scale, height: height * scale, ownDry: false });
  composer.addPass(cross);
  composerDry = new EffectComposer(renderer, new THREE.WebGLRenderTarget(width * scale, height * scale, { type: THREE.HalfFloatType, samples: quality === 'final' ? 4 : 2 }));
  composerDry.renderToScreen = false; composerDry.setPixelRatio(scale); composerDry.setSize(width, height);
  composerDry.addPass(new RenderPass(world.scene, world.camera)); composerDry.addPass(gtao); composerDry.addPass(dof);
  shaft = new ShaderPass(ShaftShader); shaft.uniforms.uAspect.value = width / height; shaft.enabled = false;
  composer.addPass(shaft);
  bloom = new UnrealBloomPass(new THREE.Vector2(width * scale, height * scale), 0.3, 0.5, 0.97);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  grade = new ShaderPass(GradeShader); grade.uniforms.uRes.value.set(width * scale, height * scale);
  composer.addPass(grade);
  const s = stateAt(0); world.update(s);
  await renderer.compileAsync(world.scene, world.camera);
  // aquece os shaders de todas as fases (um instante no meio de cada beat) antes do primeiro quadro
  for (const b of BEATS) { applyPost(stateAt((b.t0 + b.t1) / 2)); composer.render(); }
  if (CROSSINGS.length) renderFrame(stateAt((CROSSINGS[0].t0 + CROSSINGS[0].t1) / 2));   // e o passe de travessia (seco + molhado)
  waitForGpu();
}

// sw: estado do mundo desenhado (na travessia, uma vez seco e uma vez molhado); s: estado do quadro (pós contínuo)
function applyPost(s, sw = s) {
  world.update(sw);
  bloom.strength = world.bloomFor(s);
  bloom.threshold = world.bloomThreshold(s);
  // oclusão ambiente na prévia (menos amostras) e na final, acima d'água
  const ao = AO_OFF ? 0 : 1 - s.under;
  gtao.enabled = ao > 0.001; gtao.blendIntensity = 0.95 * ao * ao * (3 - 2 * ao);
  // 0 a 14 m ou mais; 1 a 5 m ou menos. Rente à água (travessia) some: a superfície a 0,4 m da lente viraria uma faixa lisa
  const near = THREE.MathUtils.smoothstep(14 - (s.cam.focus ?? 99), 0, 9) * THREE.MathUtils.smoothstep(Math.abs(s.cam.pos[1]), 0.15, 0.75);
  dof.enabled = near > 0.01;
  if (dof.enabled) { const u = dof.uniforms; u.focus.value = s.cam.focus; u.aperture.value = 0.00032 * near; u.maxblur.value = 0.006 * near; }
  grade.uniforms.uTime.value = s.t;
  grade.uniforms.uVig.value = 0.3 + 0.12 * s.under;
  grade.uniforms.uWet.value = s.wet ?? 0;
  // passe de travessia: divisão por pixel com a lente parte molhada; depois de subir, só as gotas
  world.camera.updateMatrixWorld();
  const split = !CROSS_OFF && s.wet > 1e-4 && s.wet < 1 - 1e-4;
  // a máscara da lente usa a câmera do quadro (s.cam), não a deslocada do desenho seco/molhado
  maskCam.position.set(...s.cam.pos); maskCam.lookAt(...s.cam.target); maskCam.fov = s.cam.fov; maskCam.updateMatrixWorld();
  cross.setState(s, maskCam, width / height);
  cross.enabled = !CROSS_OFF && (split || (s.crossing?.drops ?? 0) > 0.002);
  grade.uniforms.uSplit.value = split ? 1 : 0;
  if (split) setCrossingUniforms(grade.uniforms, maskCam, s.wt ?? s.t, width / height);
  // os feixes saem da janela de Snell: na travessia o mundo molhado os desenha inteiros, e o nível segue a fração molhada
  const sh = world.underwater?.shafts, lvl = sh ? sh.level * (split ? s.wet : 1) : 0;
  shaft.enabled = lvl > 0.001;
  if (shaft.enabled) {
    world.camera.updateMatrixWorld();
    const p = world.camera.position.clone().addScaledVector(sh.dir, 1000).project(world.camera);
    shaft.uniforms.uSun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5); shaft.uniforms.uLevel.value = lvl; shaft.uniforms.uTime.value = s.t;
  }
}

// quadro: na travessia (lente parte molhada) o mundo é desenhado seco no compositor seco e depois molhado no principal;
// o passe de travessia compõe os dois por pixel. Fora dela, um desenho só.
// O plano d'água do mundo é plano (y = 0) e a lente vê a onda: com o centro óptico abaixo de 0 a parte seca da lente veria o
// mundo de baixo do plano (casco submerso "no ar"). O seco é desenhado de pelo menos CROSS_LIFT acima da água e o molhado de pelo
// menos CROSS_LIFT abaixo (mesma direção de olhar); o deslocamento só vale para a faixa que ainda é fina e some nas pontas da janela.
const CROSS_LIFT = 0.03;
const maskCam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 10);
const camAtY = (st, y) => (y === st.cam.pos[1] ? st : { ...st, cam: { ...st.cam, pos: [st.cam.pos[0], y, st.cam.pos[2]], target: [st.cam.target[0], st.cam.target[1] + y - st.cam.pos[1], st.cam.target[2]] } });
function renderFrame(s) {
  if (!CROSS_OFF && s.wet > 1e-4 && s.wet < 1 - 1e-4) {
    const y = s.cam.pos[1];
    applyPost(s, camAtY({ ...s, wet: 0 }, Math.max(y, CROSS_LIFT)));
    composerDry.render();
    cross.uniforms.tDry.value = composerDry.readBuffer.texture;
    applyPost(s, camAtY({ ...s, wet: 1 }, Math.min(y, -CROSS_LIFT)));
  } else applyPost(s);
  composer.render();
}

function draw(time) {
  if (time === shownTime) return;
  shownTime = null;
  const s = stateAt(time);
  renderFrame(s);
  waitForGpu();
  shownTime = time;
}

const ready = setup();
// depuração: câmera livre para inspecionar modelos (não usada no render)
window.__debugShot = (time, pos, target, fov = 30) => { const s = stateAt(time); applyPost(s); cross.enabled = false; grade.uniforms.uSplit.value = 0; world.camera.position.set(...pos); world.camera.lookAt(...target); world.camera.fov = fov; world.camera.updateProjectionMatrix(); composer.render(); waitForGpu(); };
window.__post = () => ({ composer, composerDry, cross, dof, gtao, grade, shaft, bloom });   // depuração (tools/), não afeta o render
window.__renderInfo = { quality, scale, ao: !AO_OFF, crossing: !CROSS_OFF, width: Math.round(width * scale), height: Math.round(height * scale) };   // lido pelo render_world.cjs
window.__hf = window.__hf || {};
window.__hf.buildReady = window.__hf.buildReady || {};
window.__hf.buildReady[READY_KEY] = ready;
let queue = ready;
window.addEventListener('hf-seek', (event) => {
  const { time } = event.detail;
  queue = queue.catch(() => {}).then(() => ready).then(() => draw(time));
  event.detail.waitUntil(queue);
});
// visualização fora do HyperFrames (debug): ?t=12
const qt = new URLSearchParams(location.search).get('t');
if (qt !== null && !window.__hyperframes) ready.then(() => draw(Number(qt)));
