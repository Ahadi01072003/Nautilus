// underwater.js — subaquático (Task 9; spec 0:08–0:14 abertura e 1:17–1:26 inspeção 2.2).
//   • Abertura: superfície vista de baixo (normal animada em função de t, janela de Snell no ângulo crítico, reflexão
//     total fora dela), raios de luz, partículas em suspensão, bolhas da onda de proa, cáusticas no casco, no fundo e no
//     muro; as hélices giram com o avanço do navio.
//   • 2.2 inspeção: duas hélices de 4 pás com eixos, mancais e pé de galinha; dois lemes NACA com flap; dois túneis de
//     proa (interior desenhado por mapeamento de interior, com impelidor parado); quatro caixas de mar com grade; anodos e
//     quilhas de bojo. v2 (Task 13, spec §9.6): o mergulhador sai do convés do bote, desce pelo cabo-guia, encosta a mão
//     no bordo de fuga do leme com a lanterna na hélice, sobe pelo cabo e volta a bordo pela proa (umbilical contínuo até
//     o auxiliar); o ROV sai do berço do bote pelo turco, é arriado na água, solta e anda até o leme e a hélice com dois
//     faróis e laser; o anel de sonar varre o casco para vante. Hélices e túneis parados durante o mergulho.
// Tudo que fica no navio está no referencial dele (x = proa, y = cima, z = boreste); superfície, raios, partículas, ROV e
// bote ficam no mundo. Só aparece com a câmera debaixo d'água (s.wet), exceto o bote, a bandeira e o auxiliar.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './kit.js';
import * as fx from './fx.js';
import { DURATION, DIVE, UNDERWATER, SPOTS, BOOM, CROSSINGS, rovAt, diverAt, davitAt, guideAt, diveBoatAt, sonarAt, scanAt, sunDirAt, stateAt, toShipLocal } from './director.js';
import { rel } from './timeline.js';
import { parcelDosReis } from './vessels.js';
import { people as peopleModule, tenderRig } from './people.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2, HP = Math.PI / 2;
const r3 = (v) => Math.round(v * 1000) / 1000;
const fract = (x) => x - Math.floor(x);
const hash = (n) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);
const hot = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
const N_WATER = 1.333;
const NEON = 0x3fd0e0;

// ---------------------------------------------------------------- materiais e geometria
const MAT = {
  bronze: () => K.mat(0xb0874e, { rough: 0.28, metal: 0.9, side: THREE.DoubleSide }),
  antifoul: () => K.mat(0x8f2a22, { rough: 0.6, metal: 0.15, side: THREE.DoubleSide }),
  zinc: () => K.mat(0x9aa1a5, { rough: 0.6, metal: 0.7 }),
  steel: () => K.mat(0x3a4046, { rough: 0.5, metal: 0.6 }),
  yellow: () => K.mat(0xf2b705, { rough: 0.45 }),
  black: () => K.mat(0x1b1d20, { rough: 0.6 }),
  alu: () => K.mat(0xb8bec4, { rough: 0.35, metal: 0.8 }),
  glass: () => K.mat(0x0e1418, { rough: 0.05, metal: 0.3 }),
  lamp: () => K.mat(0xffffff, { emissive: 0xdff4ff, ei: 3.2 }),
  laser: () => K.mat(0x103018, { emissive: 0x39ff7a, ei: 3 }),
  hullGrey: () => K.mat(0x2b3035, { rough: 0.55, side: THREE.DoubleSide }),
  tube: () => K.mat(0xd9541e, { rough: 0.6 }),
  deck: () => K.mat(0x3a3f43, { rough: 0.9 }),
  white: () => K.mat(0xd8dcde, { rough: 0.4 }),
  dark: () => K.mat(0x22262a, { rough: 0.5 }),
  umb: () => K.mat(0xf2b705, { rough: 0.3, metal: 0.1 }),
  tether: () => K.mat(0xff7a1a, { rough: 0.5 }),
  rope: () => K.mat(0xd9d2b4, { rough: 0.85 }),
  gas: () => K.mat(0x3d5a3c, { rough: 0.4, metal: 0.4 }),
};
function mesh(g, m, name, cast = true) { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = true; o.userData.noEdges = true; return o; }
function cylAt(r, a, b, seg = 12, r2 = r, open = false) {   // cilindro (ou cone r→r2) entre dois pontos
  const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(r2, r, L, seg, 1, open);
  g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); return g;
}
const tubeGeo = (pts, r, seg = 40, rs = 8, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), seg, r, rs, closed);
// anel de seção retangular (duto de propulsor com espessura de parede) entre a e b: sólido fechado, raio interno ri e externo ro
function ductAt(ri, ro, a, b, seg = 18) {
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.LatheGeometry([[ri, 0], [ro, 0], [ro, L], [ri, L], [ri, 0]].map(([x, y]) => new THREE.Vector2(x, y)), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); return g;
}
// domo de câmera: meia-esfera fechada pela base (perfil eixo → borda → arco → polo), polo em +y
function domeGeo(r, seg = 18, rings = 8) {
  const prof = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= rings; i++) { const a = i / rings * HP; prof.push(new THREE.Vector2(i === rings ? 0 : r * Math.cos(a), r * Math.sin(a))); }
  return new THREE.LatheGeometry(prof, seg);
}
// haste de seção elíptica entre a e b (largura w ao longo do x do navio = sentido do escoamento, espessura th)
function strutGeo(a, b, w, th) {
  const d = b.clone().sub(a), L = d.length(), y = d.clone().normalize();
  const g = new THREE.CylinderGeometry(1, 1, L, 14); g.scale(w / 2, 1, th / 2); g.translate(0, L / 2, 0);
  const x = V(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(a)); return g;
}
// anéis fechados (mesmo número de pontos) ligados em sequência; tampas com vértices próprios
function ringLoft(rings, caps = true) {
  const n = rings[0].length, pos = [], idx = [];
  rings.forEach(r => r.forEach(p => pos.push(p.x, p.y, p.z)));
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) {
    const a = i * n + k, b = i * n + (k + 1) % n, c = (i + 1) * n + k, d = (i + 1) * n + (k + 1) % n; idx.push(a, c, b, b, c, d);
  }
  if (caps) [0, rings.length - 1].forEach((ri, e) => {
    const r = rings[ri], cen = r.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / n), b0 = pos.length / 3;
    r.forEach(p => pos.push(p.x, p.y, p.z)); pos.push(cen.x, cen.y, cen.z);
    for (let k = 0; k < n; k++) e ? idx.push(b0 + n, b0 + k, b0 + (k + 1) % n) : idx.push(b0 + n, b0 + (k + 1) % n, b0 + k);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const merge = (gs) => mergeGeometries(gs.map(g => g.index ? g.toNonIndexed() : g).map(g => { ['uv', 'uv1', 'uv2'].forEach(a => g.deleteAttribute(a)); return g; }));

// ---------------------------------------------------------------- hélices (passo fixo, 4 pás com skew e caimento)
export const PROP = { x: -45, y: -3.5, z: 3.4, R: 1.3, rh: 0.36, Pg: 2.7, n: 4, skewTip: -0.38, rakeTip: -0.12 };
function bladePoint(xi, eta) {   // eta: −0,5 bordo de fuga … +0,5 bordo de ataque
  const r0 = 0.92 * PROP.rh, r = r0 + xi * (PROP.R - r0);
  const c = PROP.R * (0.34 + 0.3 * Math.sin(2.3 * xi)) * Math.sqrt(Math.max(0, 1 - xi ** 5)) + 0.02;
  const phi = Math.atan(PROP.Pg / (TAU * r)), a = eta * c, th = PROP.skewTip * xi * xi + a * Math.cos(phi) / r;
  return V(a * Math.sin(phi) + PROP.rakeTip * xi, r * Math.cos(th), r * Math.sin(th));
}
function bladeNormal(xi, eta) {
  const e = 1e-3, p = bladePoint(xi, eta);
  const dx = bladePoint(Math.min(1, xi + e), eta).sub(p), de = bladePoint(xi, eta + e).sub(p);
  return dx.cross(de).normalize();
}
function bladeGeo() {
  const NR = 16, NC = 14, pos = [], idx = [], row = NC + 1, sheet = (NR + 1) * row;
  for (const sg of [1, -1]) for (let i = 0; i <= NR; i++) for (let j = 0; j <= NC; j++) {
    const xi = i / NR, eta = j / NC - 0.5, p = bladePoint(xi, eta), n = bladeNormal(xi, Math.max(-0.49, Math.min(0.49, eta)));
    const th = (0.075 * (1 - 0.85 * xi) + 0.006) * Math.pow(Math.max(0, 1 - (2 * eta) ** 2), 0.6);
    p.addScaledVector(n, sg * th / 2); pos.push(p.x, p.y, p.z);
  }
  for (let s = 0; s < 2; s++) for (let i = 0; i < NR; i++) for (let j = 0; j < NC; j++) {
    const a = s * sheet + i * row + j, b = a + 1, c = a + row, d = c + 1; s ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
  }
  const border = []; for (let j = 0; j <= NC; j++) border.push(NR * row + j); for (let i = NR; i >= 0; i--) border.push(i * row + NC); for (let j = NC; j >= 0; j--) border.push(j); for (let i = 0; i <= NR; i++) border.push(i * row);
  for (let k = 0; k < border.length - 1; k++) { const a = border[k], b = border[k + 1]; if (a === b) continue; idx.push(a, b, a + sheet, b, b + sheet, a + sheet); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function hubGeo() {   // cubo + cone de ré (boss cap) + concordância com o eixo, ao longo de x (+x = vante)
  const prof = [[0.001, -1.0], [0.06, -0.97], [0.16, -0.86], [0.27, -0.66], [0.34, -0.5], [0.36, -0.42], [0.36, 0.38], [0.3, 0.46], [0.2, 0.55], [0.17, 0.62], [0.001, 0.62]];
  return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24).rotateZ(-HP);
}

// ---------------------------------------------------------------- shaders
const FOG_FADE = `
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogF = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #else
    float fogF = 0.0;
  #endif`;
const VERT_W = `
  varying vec3 vW; varying vec3 vN;
  #include <fog_pars_vertex>
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
    vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
// cáusticas: filamentos curvos de luz focada (iteração de senos e cossenos, à moda das cáusticas de piscina)
// em duas escalas com deriva própria; o filamento abre e borra com a distância até a superfície
const CAUSTIC = `
  float cfil(vec2 uv, float t, float sharp) {
    vec2 p = uv * 6.2831853 - 250.0, i = p; float c = 1.0, inten = 0.005;
    for (int n = 0; n < 4; n++) {
      float tt = t * (1.0 - 3.5 / float(n + 1));
      i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
    }
    c = 1.17 - pow(c * 0.25, 1.4);
    return pow(abs(c), sharp);
  }
  float caustic(vec2 p, float t, float depth) {
    float sharp = mix(7.0, 4.0, clamp(depth / 14.0, 0.0, 1.0));
    float a = cfil(p * 0.16, t * 0.45, sharp);
    float b = cfil(p * 0.27 + vec2(3.7, 1.9), t * 0.38 + 2.0, sharp);
    return 1.6 * a + 0.9 * b + 1.4 * a * b;
  }`;
const fogUniforms = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);

// cáusticas aditivas sobre uma superfície (kind 0 casco, 1 fundo com a sombra do navio, 2 muro)
function causticMaterial(kind, shipInv) {
  return new THREE.ShaderMaterial({
    uniforms: { ...fogUniforms(), uTime: { value: 0 }, uL: { value: V(0, 1, 0) }, uLevel: { value: 0 }, uCol: { value: hot(0xa8f0ff, 1.0) }, uKind: { value: kind }, uShipInv: shipInv, uTau: { value: kind === 0 ? 2.6 : 9.0 } },
    vertexShader: VERT_W,
    fragmentShader: `
      uniform float uTime; uniform vec3 uL; uniform float uLevel; uniform vec3 uCol; uniform int uKind; uniform mat4 uShipInv; uniform float uTau;
      varying vec3 vW; varying vec3 vN;
      #include <fog_pars_fragment>
      ${CAUSTIC}
      void main() {
        vec3 N = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        float depth = max(0.0, -vW.y), under = smoothstep(0.02, 0.35, depth);
        vec2 ps = vW.xz + uL.xz / max(0.2, uL.y) * depth;          // até a superfície ao longo da luz refratada
        float c = caustic(ps * (0.8 - min(0.35, depth * 0.02)), uTime, depth);
        float face = mix(0.3, 1.0, smoothstep(-0.3, 0.6, dot(N, uL))) * (1.0 - 0.8 * smoothstep(0.2, 0.9, -N.y));
        float shade = 1.0;
        if (uKind == 1) {   // fundo: o casco tapa o sol (pegada do navio projetada ao longo da luz)
          vec3 q = (uShipInv * vec4(vW + uL * ((-2.5 - vW.y) / max(0.2, uL.y)), 1.0)).xyz;
          float hw = 9.5 * sqrt(max(0.0, 1.0 - pow(max(0.0, q.x - 28.0) / 21.5, 2.0)));
          float sd = max(abs(q.x) - 49.3, abs(q.z) - hw);
          shade = mix(0.12, 1.0, smoothstep(-1.0, 1.6, sd));
        }
        vec3 col = uCol * c * face * shade * exp(-depth / uTau) * under * uLevel;
        ${FOG_FADE}
        gl_FragColor = vec4(col * (1.0 - fogF), 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, toneMapped: false,
  });
}

// interior desenhado: túnel do propulsor (modo 0, cilindro ao longo de z) ou recesso da caixa de mar (modo 1)
function interiorMaterial(o) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...fogUniforms(), uMode: { value: o.mode }, uC: { value: new THREE.Vector2(...(o.c || [0, 0])) }, uR: { value: o.R || 1 }, uSide: { value: o.side }, uFar: { value: o.far || 0 },
      uAng: { value: 0 }, uB0: { value: V(...(o.b0 || [0, 0, 0])) }, uB1: { value: V(...(o.b1 || [0, 0, 0])) }, uBack: { value: o.back || 0 }, uLamp: o.lamp, uWater: o.water,
    },
    vertexShader: `
      varying vec3 vObj; varying vec3 vDir;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0); vObj = position; vDir = transpose(mat3(modelMatrix)) * (w.xyz - cameraPosition);
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform int uMode; uniform vec2 uC; uniform float uR; uniform float uSide; uniform float uFar; uniform float uAng;
      uniform vec3 uB0; uniform vec3 uB1; uniform float uBack; uniform vec4 uLamp; uniform vec3 uWater;
      varying vec3 vObj; varying vec3 vDir;
      #include <fog_pars_fragment>
      float lamp(vec3 h) { vec3 d = h - uLamp.xyz; return uLamp.w / (1.0 + dot(d, d)); }
      float slab(float o, float d, float lo, float hi) { return abs(d) < 1e-5 ? 1e9 : (d > 0.0 ? (hi - o) / d : (lo - o) / d); }
      void main() {
        vec3 o = vObj, d = normalize(vDir), col;
        if (uMode == 0) {
          vec2 p = o.xy - uC, q = d.xy; float qq = max(dot(q, q), 1e-6), pq = dot(p, q), cc = dot(p, p) - uR * uR;
          float tw = (-pq + sqrt(max(0.0, pq * pq - qq * cc))) / qq;
          float ti = (-d.z * uSide) > 1e-4 ? -o.z / d.z : 1e9;      // plano do impelidor em z = 0
          vec3 h = o + d * tw; bool solid = false;
          if (ti < tw) {
            vec3 m = o + d * ti; vec2 rq = (m.xy - uC) / uR; float rr = length(rq);
            float an = atan(rq.y, rq.x) - uAng, ad = abs(mod(an + 0.7854, 1.5708) - 0.7854);
            float hub = 1.0 - smoothstep(0.26, 0.29, rr);
            float bl = (1.0 - smoothstep(0.30 - 0.12 * rr, 0.34 - 0.12 * rr, ad)) * (1.0 - smoothstep(0.9, 0.95, rr));
            if (max(hub, bl) > 0.5) {
              solid = true; float dep = uSide * o.z;
              col = (hub > 0.5 ? vec3(0.018, 0.02, 0.022) * (0.7 + 0.3 * rq.y) : vec3(0.06, 0.04, 0.018) * (0.75 + 0.25 * cos(an * 4.0 + 1.0))) * exp(-dep * 0.15) + vec3(0.5, 0.45, 0.35) * lamp(m) * 0.25;
            }
          }
          if (!solid) {
            float zf = uSide * h.z, far = uSide * uFar;
            if (zf < far) col = uWater * 1.6;                          // passou da abertura do outro bordo: água
            else {
              vec2 wn = -(h.xy - uC) / uR;
              float dep = uSide * o.z - zf;
              float seam = 1.0 - 0.35 * smoothstep(0.44, 0.49, abs(fract(h.z * 1.4) - 0.5));
              col = vec3(0.022, 0.024, 0.024) * (0.55 + 0.45 * wn.y) * seam * exp(-dep * 0.3) + uWater * exp(-(zf - far) * 0.9) * 0.7 + vec3(0.5, 0.5, 0.45) * lamp(h) * 0.2;
            }
          }
        } else {
          float tx = slab(o.x, d.x, uB0.x, uB1.x), ty = slab(o.y, d.y, uB0.y, uB1.y), tz = abs(d.z) < 1e-5 ? 1e9 : (uBack - o.z) / d.z;
          if (tz < 0.0) tz = 1e9;
          float tt = min(tx, min(ty, tz)); vec3 h = o + d * tt; float dep = abs(o.z - h.z);
          if (tt == tz) {
            vec2 cc = h.xy - (uB0.xy + uB1.xy) * 0.5; float hole = smoothstep(0.24, 0.28, length(cc * vec2(1.0, 1.15)));
            col = vec3(0.02, 0.02, 0.019) * mix(0.06, 1.0, hole);
          } else col = vec3(0.026, 0.024, 0.022) * (tt == ty && d.y < 0.0 ? 1.2 : 0.8);
          col = col * exp(-dep * 0.9) + vec3(0.5, 0.5, 0.45) * lamp(h) * 0.2;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }`,
    fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

// varredura: faixa neon que atravessa a peça ao longo de n (de d0 a d1) e deixa uma grade fraca no que já passou
function scanMaterial(shipInv) {
  return new THREE.ShaderMaterial({
    uniforms: { ...fogUniforms(), uShipInv: shipInv, uN: { value: V(0, 1, 0) }, uT: { value: V(1, 0, 0) }, uD: { value: 0 }, uDir: { value: 1 }, uMin: { value: V() }, uMax: { value: V() }, uLevel: { value: 0 }, uCol: { value: hot(NEON, 3) } },
    vertexShader: `
      uniform mat4 uShipInv; varying vec3 vS;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0); vS = (uShipInv * w).xyz;
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uN; uniform vec3 uT; uniform float uD; uniform float uDir; uniform vec3 uMin; uniform vec3 uMax; uniform float uLevel; uniform vec3 uCol;
      varying vec3 vS;
      #include <fog_pars_fragment>
      void main() {
        vec3 lo = smoothstep(uMin, uMin + 0.12, vS), hi = 1.0 - smoothstep(uMax - 0.12, uMax, vS);
        float m = lo.x * lo.y * lo.z * hi.x * hi.y * hi.z;
        float sd = (dot(vS, uN) - uD) * uDir;                            // > 0: ainda não varrido
        float band = exp(-sd * sd / 0.0025) + 0.35 * exp(-sd * sd / 0.04);
        float g = max(smoothstep(0.93, 1.0, abs(sin(dot(vS, uN) * 15.708))), smoothstep(0.93, 1.0, abs(sin(dot(vS, uT) * 15.708))));
        float trail = step(sd, 0.0) * (0.06 + 0.3 * g) * exp(sd * 0.9);
        vec3 col = uCol * (band + trail) * m * uLevel;
        ${FOG_FADE}
        gl_FragColor = vec4(col * (1.0 - fogF), 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, toneMapped: false,
  });
}

// pontos com tamanho em metros (mesma escala do fx) — disco suave ou anel de bolha
function softPointsMat(color, ring, additive) {
  return fx.trackPoints(new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color }, uRing: { value: ring }, uScale: { value: 1484 } },
    vertexShader: `attribute float aSize; attribute float aAlpha; varying float vA; uniform float uScale;
      void main() { vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / max(0.1, -mv.z); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uRing; varying float vA;
      void main() { vec2 c = gl_PointCoord * 2.0 - 1.0; float r = dot(c, c); if (r > 1.0) discard;
        float disc = 1.0 - smoothstep(0.2, 1.0, r);
        float rim = smoothstep(0.55, 0.9, r) * (1.0 - smoothstep(0.9, 1.0, r)) + 0.5 * smoothstep(0.0, 0.08, 0.08 - length(c - vec2(-0.35, 0.35)));
        gl_FragColor = vec4(uColor, mix(disc, rim + 0.08, uRing) * vA); }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false,
  }));
}
function pointCloud(n, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1));
  const p = new THREE.Points(g, mat); p.frustumCulled = false; p.renderOrder = 5; return p;
}
const touch = (p) => { const a = p.geometry.attributes; a.position.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = true; };

// normal map de reserva (sonda sem texturas): soma de senos em RGB
function fallbackNormal() {
  const n = 128, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i / n * TAU, v = j / n * TAU;
    const dx = 0.5 * Math.cos(u * 3 + v) + 0.3 * Math.cos(u * 5 - v * 2), dy = 0.5 * Math.cos(v * 3 - u) + 0.3 * Math.cos(v * 4 + u * 2);
    const l = Math.hypot(dx, dy, 2.2), k = (j * n + i) * 4;
    d[k] = 128 + 127 * dx / l; d[k + 1] = 128 + 127 * dy / l; d[k + 2] = 128 + 127 * 2.2 / l; d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
function foulingTexture() {   // incrustação no muro de cais: faixa escura logo abaixo da linha d'água, manchas
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const x = cv.getContext('2d'), r = K.rng(907);
  x.clearRect(0, 0, 512, 256);
  for (let i = 0; i < 900; i++) {
    const px = r() * 512, py = Math.pow(r(), 1.6) * 256, a = 0.5 * (1 - py / 256) * (0.3 + 0.7 * r());
    x.fillStyle = r() < 0.6 ? `rgba(38,52,28,${a.toFixed(3)})` : `rgba(64,52,34,${a.toFixed(3)})`;
    x.beginPath(); x.ellipse(px, py, 3 + r() * 14, 2 + r() * 7, r() * 3, 0, TAU); x.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
function flagTexture() {   // bandeira Alfa (CIS "A"): branca na tralha, azul com rabo de andorinha no batente
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 210; const x = cv.getContext('2d');
  x.clearRect(0, 0, 256, 210);
  x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, 128, 210);
  x.fillStyle = '#0b3d91'; x.beginPath(); x.moveTo(128, 0); x.lineTo(256, 0); x.lineTo(176, 105); x.lineTo(256, 210); x.lineTo(128, 210); x.closePath(); x.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- módulo
export function underwater(tex = {}, { ship, diver = null, diverRig = null } = {}) {
  const group = new THREE.Group(); group.name = 'subaquatico';
  const H = ship.userData.hull;
  const shipInv = { value: new THREE.Matrix4() };            // compartilhado pelos shaders (mundo → navio)
  const water = { value: new THREE.Color(0x0b3b48).multiplyScalar(0.9) };
  const lampU = { value: new THREE.Vector4(0, 0, 0, 0) };    // luz do ROV no referencial do navio (interiores desenhados)
  const app = new THREE.Group(); app.name = 'apendices'; app.userData.xraySkip = true; ship.add(app);
  const scanSrc = { proa: [H.mesh], caixa: [H.mesh], leme: [], helice: [] };

  // ---- hélices, cubos, eixos, mancais, pé de galinha
  const blade = bladeGeo(), bladeSet = (side) => {
    const gs = []; for (let k = 0; k < PROP.n; k++) { const g = blade.clone(); if (side < 0) { g.scale(1, 1, -1); const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const a = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = a; } } g.rotateX(side * k * TAU / PROP.n); gs.push(g); }
    const m = mergeGeometries(gs); m.computeVertexNormals(); return m;
  };
  const tipTheta = PROP.skewTip, Rm = fract((HP - tipTheta) / (TAU / PROP.n)) * (TAU / PROP.n);   // ângulo atracado: uma pá aponta para +z
  const props = [1, -1].map(side => {
    const g = new THREE.Group(); g.name = side > 0 ? 'helice-be' : 'helice-bb'; g.position.set(PROP.x, PROP.y, side * PROP.z);
    const bl = mesh(bladeSet(side), MAT.bronze(), 'pas'), hub = mesh(hubGeo(), MAT.bronze(), 'cubo');
    g.add(bl, hub); app.add(g);
    if (side > 0) scanSrc.helice.push(bl, hub);
    return { g, side, blades: bl };
  });
  const shaftG = [];
  [1, -1].forEach(side => {
    const z = side * PROP.z, y = PROP.y;
    shaftG.push(cylAt(0.16, V(-35.5, y, z), V(-44.6, y, z), 16));
    shaftG.push(cylAt(0.46, V(-34.4, y, z), V(-37.9, y, z), 20, 0.21));   // bosso do tubo telescópico
    shaftG.push(cylAt(0.28, V(-42.55, y, z), V(-43.45, y, z), 18));        // mancal do pé de galinha
    [-1, 1].forEach(k => shaftG.push(strutGeo(V(-43, y + 0.15, z + k * 0.12), V(-43, -2.12, z + k * 0.85), 0.42, 0.11)));
  });
  app.add(mesh(merge(shaftG), MAT.antifoul(), 'eixos'));

  // ---- lemes (NACA 0018, corpo + flap articulado, chapa de topo inferior, anodos)
  const RUD = { le: -46.45, c: 2.45, top: -0.8, bot: -4.6, t: 0.18 };
  const naca = (u) => 5 * RUD.t * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
  const profile = (u0, u1, n, z, y, sc = 1) => {
    const up = [], dn = [];
    for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * (1 - Math.cos(i / n * Math.PI)) / 2, x = RUD.le - u * RUD.c, h = Math.max(0.004, naca(u) * RUD.c) * sc; up.push(V(x, y, z + h)); dn.push(V(x, y, z - h)); }
    return [...up, ...dn.reverse().slice(1, -1)];
  };
  const rudders = [1, -1].map(side => {
    const z = side * PROP.z, g = new THREE.Group(); g.name = side > 0 ? 'leme-be' : 'leme-bb';
    const span = (u0, u1) => ringLoft([0, 1, 2, 3, 4].map(k => profile(u0, u1, 18, z, RUD.top + (RUD.bot - RUD.top) * k / 4)));
    const body = mesh(span(0, 0.72), MAT.antifoul(), 'leme'), flap = mesh(span(0.735, 1), MAT.antifoul(), 'flap');
    const plate = mesh(ringLoft([profile(0, 1, 18, z, RUD.bot, 1.35), profile(0, 1, 18, z, RUD.bot - 0.05, 1.35)]), MAT.antifoul(), 'chapa');
    const an = merge([-1, 1].map(s => new THREE.BoxGeometry(0.42, 0.22, 0.06).translate(RUD.le - 0.55, -2.9, z + s * (naca(0.22) * RUD.c + 0.03))));
    g.add(body, flap, plate, mesh(an, MAT.zinc(), 'anodo')); app.add(g);
    if (side > 0) scanSrc.leme.push(body, flap, plate);
    return { g, side };
  });

  // ---- quilhas de bojo (a 45° do bojo, meia-nau) e anodos do casco
  const bkG = [];
  [1, -1].forEach(side => {
    const n = V(0, -Math.SQRT1_2, side * Math.SQRT1_2), base = V(0, -3.856, side * 8.856).addScaledVector(n, -0.03);
    const sh = new THREE.Shape([new THREE.Vector2(-16, 0), new THREE.Vector2(8, 0), new THREE.Vector2(6.4, 0.42), new THREE.Vector2(-14.4, 0.42)]);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false }).translate(0, 0, -0.0125);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(V(1, 0, 0), n, V(1, 0, 0).cross(n)).setPosition(base)); bkG.push(g);
  });
  app.add(mesh(merge(bkG), MAT.antifoul(), 'quilhas-de-bojo'));
  const anG = [];
  [1, -1].forEach(side => {
    [-20, 0, 20].forEach(x => anG.push(new THREE.BoxGeometry(0.6, 0.14, 0.07).translate(x, -1.9, side * (H.zs(x, -1.9) + 0.035))));
    [-40.5, -38].forEach(x => anG.push(new THREE.BoxGeometry(0.6, 0.07, 0.14).translate(x, H.keelAt(x) - 0.035, side * 5.6)));
  });
  app.add(mesh(merge(anG), MAT.zinc(), 'anodos'));

  // ---- túneis de proa: abertura no casco com interior desenhado, aro e barras de grade
  const TUN = { xs: [37.5, 40.0], y: -2.4, R: 0.9 };
  const tunnels = [], tunnelMats = [];
  let onHullTun = 0;
  TUN.xs.forEach(xc => [1, -1].forEach(side => {
    const NR = 5, NA = 48, pos = [], idx = [];
    for (let i = 0; i <= NR; i++) for (let a = 0; a < NA; a++) {
      const rho = TUN.R * i / NR, al = a / NA * TAU, x = xc + rho * Math.cos(al), y = TUN.y + rho * Math.sin(al), z = side * (H.zs(x, y) + 0.015);
      pos.push(x, y, z); if (i === NR) onHullTun = Math.max(onHullTun, Math.abs(Math.abs(z) - H.zs(x, y)));
    }
    for (let i = 0; i < NR; i++) for (let a = 0; a < NA; a++) { const p = i * NA + a, q = i * NA + (a + 1) % NA, r = p + NA, s = q + NA; side > 0 ? idx.push(p, q, r, q, s, r) : idx.push(p, r, q, q, r, s); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = interiorMaterial({ mode: 0, c: [xc, TUN.y], R: TUN.R, side, far: -side * H.zs(xc, TUN.y), lamp: lampU, water });
    const disc = mesh(g, m, 'tunel-proa', false); disc.renderOrder = 1; app.add(disc); tunnelMats.push(m);
    const ring = []; for (let a = 0; a <= 64; a++) { const al = a / 64 * TAU, x = xc + (TUN.R + 0.02) * Math.cos(al), y = TUN.y + (TUN.R + 0.02) * Math.sin(al); ring.push(V(x, y, side * (H.zs(x, y) + 0.012))); }
    const bars = [-0.54, -0.18, 0.18, 0.54].map(dy => { const hw = Math.sqrt(TUN.R ** 2 - dy * dy) - 0.02, pts = []; for (let k = 0; k <= 10; k++) { const x = xc - hw + 2 * hw * k / 10; pts.push(V(x, TUN.y + dy, side * (H.zs(x, TUN.y + dy) + 0.03))); } return tubeGeo(pts, 0.022, 20, 6); });
    const rim = mesh(merge([tubeGeo(ring, 0.03, 96, 6, true), ...bars]), MAT.antifoul(), 'aro-tunel'); app.add(rim);
    if (side > 0) scanSrc.proa.push(disc, rim);
    tunnels.push({ xc, side, disc, rim });
  }));

  // ---- caixas de mar: recesso desenhado, grade de barras chatas e moldura no costado plano
  const CH = { xs: [2.0, -2.2], y0: -2.22, y1: -1.28, w: 1.7, face: 9.512, back: 8.85 };
  const chests = [];
  CH.xs.forEach(xc => [1, -1].forEach(side => {
    const yc = (CH.y0 + CH.y1) / 2, h = CH.y1 - CH.y0, zf = side * CH.face;
    const fg = new THREE.PlaneGeometry(CH.w, h); if (side < 0) fg.rotateY(Math.PI); fg.translate(xc, yc, zf);
    const face = mesh(fg, interiorMaterial({ mode: 1, side, b0: [xc - CH.w / 2, CH.y0, 0], b1: [xc + CH.w / 2, CH.y1, 0], back: side * CH.back, lamp: lampU, water }), 'caixa-de-mar', false);
    const gr = [];
    for (let k = 1; k < 12; k++) gr.push(new THREE.BoxGeometry(0.032, h, 0.04).translate(xc - CH.w / 2 + CH.w * k / 12, yc, zf + side * 0.02));
    gr.push(new THREE.BoxGeometry(CH.w + 0.12, 0.06, 0.05).translate(xc, CH.y1 + 0.03, zf + side * 0.02), new THREE.BoxGeometry(CH.w + 0.12, 0.06, 0.05).translate(xc, CH.y0 - 0.03, zf + side * 0.02));
    gr.push(new THREE.BoxGeometry(0.06, h, 0.05).translate(xc - CH.w / 2 - 0.03, yc, zf + side * 0.02), new THREE.BoxGeometry(0.06, h, 0.05).translate(xc + CH.w / 2 + 0.03, yc, zf + side * 0.02));
    const grill = mesh(merge(gr), MAT.antifoul(), 'grade-caixa-de-mar');
    app.add(face, grill); chests.push({ xc, side, face, grill, z: zf });
    if (side > 0) scanSrc.caixa.push(grill);
  }));

  // ---- superfície vista de baixo: janela de Snell (refração água → ar), reflexão total fora dela
  const nrm = tex.waterNormal || fallbackNormal();
  const surfM = new THREE.ShaderMaterial({
    uniforms: {
      ...fogUniforms(), uN: { value: nrm }, uO1: { value: new THREE.Vector2() }, uO2: { value: new THREE.Vector2() },
      uZen: { value: hot(0xbfe8f2, 1.25) }, uHor: { value: hot(0x7fc2cc, 0.6) }, uDeep: { value: new THREE.Color(0x0d4a59) },
      uSun: { value: V(0, 1, 0) }, uSunCol: { value: hot(0xfff2dc, 6) }, uTint: { value: new THREE.Color(0.62, 0.92, 1.0) },
    },
    vertexShader: `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D uN; uniform vec2 uO1; uniform vec2 uO2; uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uDeep; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uTint;
      varying vec3 vW;
      #include <fog_pars_fragment>
      void main() {
        vec3 n1 = texture2D(uN, vW.xz * 0.085 + uO1).xyz * 2.0 - 1.0, n2 = texture2D(uN, vW.xz * 0.027 + uO2).xyz * 2.0 - 1.0;
        vec3 Nup = normalize(vec3(n1.x + n2.x, 5.0, n1.y + n2.y));
        vec3 Vd = normalize(vW - cameraPosition);
        vec3 r = refract(Vd, -Nup, ${N_WATER.toFixed(3)});
        float cosi = clamp(dot(Vd, Nup), 0.0, 1.0), sin2t = ${(N_WATER * N_WATER).toFixed(4)} * (1.0 - cosi * cosi);
        float F = sin2t >= 1.0 ? 1.0 : 0.0204 + 0.9796 * pow(1.0 - sqrt(1.0 - sin2t), 5.0);
        vec3 sky = (mix(uHor, uZen, pow(clamp(r.y, 0.0, 1.0), 0.6)) + uSunCol * pow(max(dot(normalize(r + vec3(0.0, 1e-4, 0.0)), uSun), 0.0), 350.0)) * uTint;
        sky *= 0.82 + 0.36 * clamp(0.5 + (n1.x - n2.y) * 0.9, 0.0, 1.0);   // a ondulação quebra a luz do céu dentro da janela
        gl_FragColor = vec4(mix(sky, uDeep, F), 1.0);
        #include <fog_fragment>
      }`,
    fog: true, side: THREE.FrontSide,
  });
  const surface = mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(HP), surfM, 'superficie-de-baixo', false);
  surface.position.set(1500, -0.012, 0); surface.receiveShadow = false; surface.frustumCulled = false; surface.userData.fx = true; group.add(surface);
  const SNELL = THREE.MathUtils.radToDeg(Math.asin(1 / N_WATER));

  // ---- cáusticas: casco (mesma forma), fundo (com a sombra do navio) e muro de cais (com incrustação)
  const caHull = mesh(H.mesh.geometry, causticMaterial(0, shipInv), 'causticas-casco', false); caHull.renderOrder = 2; H.mesh.add(caHull);
  const bedG = new THREE.PlaneGeometry(140, 240, 1, 1).rotateX(-HP).translate(70, -13.96, 0);
  const caBed = mesh(bedG, causticMaterial(1, shipInv), 'causticas-fundo', false); caBed.renderOrder = 2; group.add(caBed);
  const wallG = new THREE.PlaneGeometry(300, 13.85).rotateY(HP).translate(0.05, -13.9 / 2 - 0.05, 0);
  const caWall = mesh(wallG, causticMaterial(2, shipInv), 'causticas-muro', false); caWall.renderOrder = 2; group.add(caWall);
  const foulT = foulingTexture(); foulT.repeat.set(12, 1);
  const foul = mesh(new THREE.PlaneGeometry(300, 3.2).rotateY(HP).translate(0.03, -1.65, 0), K.realize(new THREE.MeshStandardMaterial({ map: foulT, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 })), 'incrustacao-muro', false);
  group.add(foul);
  const caustics = [caHull, caBed, caWall]; caustics.forEach(c => { c.userData.fx = true; });   // luz na superfície das peças (portão gradual: efeito)

  // ---- raios de luz (quads aditivos em volta da câmera, presos ao mundo em ladrilhos de 72 m)
  const NRAY = 36, rayPos = new Float32Array(NRAY * 4 * 3), rayUv = new Float32Array(NRAY * 4 * 2), rayA = new Float32Array(NRAY * 4), rayIdx = [];
  for (let i = 0; i < NRAY; i++) { rayUv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); const b = i * 4; rayIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  const rayG = new THREE.BufferGeometry(); rayG.setAttribute('position', new THREE.BufferAttribute(rayPos, 3)); rayG.setAttribute('uv', new THREE.BufferAttribute(rayUv, 2)); rayG.setAttribute('aA', new THREE.BufferAttribute(rayA, 1)); rayG.setIndex(rayIdx);
  const rayM = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: hot(0xc8f6ff, 1.0) }, uLevel: { value: 0 } },
    vertexShader: `attribute float aA; varying vec2 vUv; varying float vA; void main() { vUv = uv; vA = aA; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uLevel; varying vec2 vUv; varying float vA;
      void main() { float ac = sin(3.14159 * vUv.x); ac *= ac * ac; float al = pow(1.0 - vUv.y, 1.4) * smoothstep(0.0, 0.3, vUv.y);   // nasce difuso junto à superfície, sem ponta
        gl_FragColor = vec4(uCol * ac * al * vA * uLevel, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
  const rays = new THREE.Mesh(rayG, rayM); rays.name = 'raios-de-luz'; rays.userData.fx = true; rays.frustumCulled = false; rays.renderOrder = 4; group.add(rays);

  // ---- partículas em suspensão (neve marinha), presas em volta da câmera no shader
  const NSNOW = 3500, snowG = new THREE.BufferGeometry(), sp = new Float32Array(NSNOW * 3), ss = new Float32Array(NSNOW), sd = new Float32Array(NSNOW);
  { const R = K.rng(4242); for (let i = 0; i < NSNOW; i++) { sp.set([R() * 36 - 18, R() * 36 - 18, R() * 36 - 18], i * 3); ss[i] = 0.008 + 0.026 * Math.pow(R(), 2); sd[i] = R(); } }
  snowG.setAttribute('position', new THREE.BufferAttribute(sp, 3)); snowG.setAttribute('aSize', new THREE.BufferAttribute(ss, 1)); snowG.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  const snowM = fx.trackPoints(new THREE.ShaderMaterial({
    uniforms: { uCam: { value: V() }, uTime: { value: 0 }, uScale: { value: 1484 }, uLevel: { value: 0 }, uColor: { value: new THREE.Color(0x9fc9c6) } },
    vertexShader: `attribute float aSize; attribute float aSeed; uniform vec3 uCam; uniform float uTime; uniform float uScale; uniform float uLevel; varying float vA;
      void main() {
        vec3 p = position + vec3(0.15 * sin(uTime * 0.3 + aSeed * 6.0), -0.03 * uTime, 0.15 * cos(uTime * 0.23 + aSeed * 4.0));
        p = uCam + mod(p - uCam + 18.0, 36.0) - 18.0;
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
        gl_PointSize = aSize * uScale / max(0.1, d);
        vA = uLevel * smoothstep(0.25, 1.0, d) * (1.0 - smoothstep(9.0, 17.0, length(p - uCam))) * step(p.y, -0.06) * step(-13.9, p.y);
      }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; void main() { vec2 c = gl_PointCoord * 2.0 - 1.0; float r = dot(c, c); if (r > 1.0) discard; gl_FragColor = vec4(uColor, 0.55 * vA * (1.0 - smoothstep(0.25, 1.0, r))); }`,
    transparent: true, depthWrite: false, toneMapped: false,
  }));
  const snow = new THREE.Points(snowG, snowM); snow.name = 'particulas'; snow.userData.fx = true; snow.frustumCulled = false; snow.renderOrder = 5; group.add(snow);

  // ---- bolhas: onda de proa (no navio) e lente da câmera nas travessias da superfície
  const NBOW = 260, bowPts = pointCloud(NBOW, softPointsMat(hot(0xd8f4ff, 1.3), 1, true)); bowPts.name = 'bolhas-proa'; bowPts.userData.fx = true; ship.add(bowPts);
  const NLENS = 60, lensPts = pointCloud(NLENS, softPointsMat(hot(0xd8f4ff, 1.1), 1, true)); lensPts.name = 'bolhas-lente'; lensPts.userData.fx = true; group.add(lensPts);
  // bolhas presas na lente: ao mergulhar (logo depois de a lente afundar) e antes de romper a superfície subindo
  const LENS_WIN = CROSSINGS.map(w => (w.dir < 0 ? [w.t0, w.t1 + 0.7] : [w.t0 - 0.6, w.t0 + 0.05]));

  // ---- ROV (frente = +z local): flutuador, placas, propulsores vetorizados, domo da câmera, faróis, laser, manipulador
  const rov = rovModel(); rov.group.userData.prop = 'rov'; rov.group.userData.vmax = 4.5; group.add(rov.group);
  const rovSpot = new THREE.SpotLight(0xdff4ff, 0, 16, 0.55, 0.6, 1.6); rovSpot.position.set(0, 0.06, 0.55); rov.group.add(rovSpot, rovSpot.target); rovSpot.target.position.set(0, -0.3, 6);
  const tether = mesh(new THREE.BufferGeometry(), MAT.tether(), 'cabo-rov', false); tether.visible = false; tether.userData.open = true; group.add(tether);
  const float = mesh(new THREE.SphereGeometry(0.22, 14, 10).scale(1, 0.6, 1), MAT.tether(), 'boia-cabo'); float.visible = false; float.userData.prop = 'boia-cabo'; float.userData.vmax = 2; group.add(float);
  const laserG = new THREE.BufferGeometry(); laserG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const laser = new THREE.Mesh(laserG, new THREE.MeshBasicMaterial({ color: hot(0x39ff7a, 2.2), transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  laser.name = 'laser-rov'; laser.frustumCulled = false; laser.visible = false; group.add(laser);

  // ---- bote de apoio (RIB) com a bandeira Alfa e o auxiliar segurando o umbilical
  const boat = boatModel(); group.add(boat.group);
  const umb = mesh(new THREE.BufferGeometry(), MAT.umb(), 'umbilical-bote'); umb.visible = false; umb.userData.open = true; group.add(umb);

  // ---- cabo-guia (olhal de proa do bote → lastro) e anel de sonar
  const guideLine = mesh(new THREE.BufferGeometry(), MAT.rope(), 'cabo-guia', false); guideLine.visible = false; guideLine.userData.open = true; group.add(guideLine);
  const guideWeight = mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.32, 14), MAT.dark(), 'lastro-cabo-guia'); guideWeight.visible = false; group.add(guideWeight);
  const sonarM = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: hot(NEON, 2.4) }, uLevel: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uLevel; varying vec2 vUv; void main() { float e = 0.55 + 0.45 * sin(vUv.x * 60.0); gl_FragColor = vec4(uCol * uLevel * e, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const sonarRing = new THREE.Mesh(new THREE.BufferGeometry(), sonarM); sonarRing.name = 'anel-sonar'; sonarRing.userData.fx = true; sonarRing.userData.noEdges = true; sonarRing.frustumCulled = false; sonarRing.visible = false; ship.add(sonarRing);

  // ---- mergulhador (v2): pessoa articulada em pé no referencial dela; o diretor dá posição, guinada, inclinação e mãos
  const dvState = { ok: !!diver, handKey: '' }, dvInner = diver ? diver.children[0] : null;   // dvInner: a figura (pés na origem)
  const tmpM2 = new THREE.Matrix4(), tmpM3 = new THREE.Matrix4(), tmpM4 = new THREE.Matrix4();
  const TORCH_DIR = V(0, 0.95, 0.3).normalize();   // lanterna na mão direita, para a frente das mãos erguidas
  let torchLight = null, torchGlow = null, torchMesh = null, HELMET_EX = V(0, 1.86, -0.05), HELMET_UMB = V(-0.19, 1.75, 0.02);
  // ponto q da pessoa (pés na origem, frente +z) no mundo, para um estado de diverAt (mesma conta do diretor)
  const personPt = (q, de) => {
    let x = q.x, y = q.y - 1, z = q.z; const c = Math.cos(de.tilt), sn = Math.sin(de.tilt), cy = Math.cos(de.yaw), sy = Math.sin(de.yaw);
    [y, z] = [y * c - z * sn, y * sn + z * c]; [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    return V(x + de.pos[0], y + de.pos[1], z + de.pos[2]);
  };
  const NDVB = 110, dvBubPts = pointCloud(NDVB, softPointsMat(hot(0xcfefff, 1.6), 1, true)); dvBubPts.name = 'bolhas-mergulhador'; dvBubPts.userData.fx = true; dvBubPts.visible = false; group.add(dvBubPts);
  if (diver) {
    // v1 deitava a figura; agora o diretor inclina. A origem do 'mergulhador' fica na pelve (pivô do diretor, 1 m acima dos pés):
    // é ela que o portão "nada do nada" acompanha — os pés varrem um arco quando ele vira de bruços
    const inner = dvInner; inner.rotation.set(0, 0, 0); inner.position.set(0, -1, 0); inner.updateMatrix();
    diver.matrixAutoUpdate = false;
    diver.traverse(o => { if (o.name === 'umbilical' || o.name === 'lanterna-mergulho') o.visible = false; });   // umbilical e lanterna desenhados aqui, seguindo o corpo
    torchMesh = mesh(new THREE.BufferGeometry(), MAT.dark(), 'lanterna-mergulho-v2', false); inner.add(torchMesh);
    torchLight = new THREE.SpotLight(0xfff1d8, 0, 9, 0.42, 0.5, 1.7); inner.add(torchLight, torchLight.target);
    torchGlow = fx.glowSprite(0xfff1d8, 0.35); inner.add(torchGlow.group);
    if (diverRig?.pts?.HC) { HELMET_EX = diverRig.pts.HC(0.06, 0.16, -0.08); HELMET_UMB = diverRig.pts.HC(-0.19, 0.0, 0.02); }
  }

  // ---- varreduras nas peças (cópias aditivas que dividem a geometria das peças)
  const SCAN = {
    proa: { n: [0, 1, 0], t: [1, 0, 0], d: [-3.6, -1.2], box: [[35.8, -3.7, 0.5], [41.9, -1.0, 5]], laser: (d) => [[36.0, d, H.zs(36.0, d) + 0.05], [41.6, d, H.zs(41.6, d) + 0.05]] },
    caixa: { n: [1, 0, 0], t: [0, 1, 0], d: [3.4, -3.6], box: [[-3.8, -2.6, 8.8], [3.8, -0.9, 9.9]], laser: null },
    leme: { n: [0, 1, 0], t: [1, 0, 0], d: [-1.3, -4.7], box: [[-49.3, -4.9, 2.8], [-46.2, -1.0, 4.0]], laser: (d) => [[RUD.le, d, PROP.z + 0.06], [RUD.le - RUD.c + 0.05, d, PROP.z + 0.02]] },
    helice: { n: [0, 0, 1], t: [0, 1, 0], d: [5.0, 1.8], box: [[-46.3, -5, 1.8], [-43.6, -2, 5]], laser: (d) => { const h = Math.sqrt(Math.max(0, PROP.R ** 2 - (d - PROP.z) ** 2)); return [[PROP.x + 0.05, PROP.y - h, d], [PROP.x + 0.05, PROP.y + h, d]]; } },
  };
  const scanMats = {};
  for (const [part, cfg] of Object.entries(SCAN)) {
    const m = scanMaterial(shipInv); m.uniforms.uN.value.set(...cfg.n); m.uniforms.uT.value.set(...cfg.t); m.uniforms.uMin.value.set(...cfg.box[0]); m.uniforms.uMax.value.set(...cfg.box[1]);
    m.uniforms.uDir.value = Math.sign(cfg.d[1] - cfg.d[0]); scanMats[part] = m;
    scanSrc[part].forEach(src => { const c = new THREE.Mesh(src.geometry, m); c.name = 'varredura-' + part; c.renderOrder = 3; c.userData.noEdges = true; c.visible = false; src.add(c); });
  }

  // ---- giro dos túneis: integral de s.thrusters (tabela a 30 Hz)
  const TH_DT = 1 / 30, thAng = [0];
  for (let t = 0; t < DURATION + 1; t += TH_DT) thAng.push(thAng[thAng.length - 1] + 9 * stateAt(t).thrusters * TH_DT);
  const tunnelAngle = (t) => { const f = Math.max(0, t) / TH_DT, i = Math.min(thAng.length - 2, Math.floor(f)); return K.lerp(thAng[i], thAng[i + 1], f - i); };
  const propAngle = (s) => Rm - s.ship.z * TAU / 9;   // gira com o avanço do navio (9 m por volta); atracado volta ao ângulo Rm

  // ---------------------------------------------------------------- quadro
  const tmpM = new THREE.Matrix4(), tmpV = V(), tmpV2 = V(), up = V(0, 1, 0);
  const shafts = { level: 0, dir: V(0, 1, 0) };
  const last = { t: 0, wet: 0, lw: V(0, 1, 0), rovStop: -1, rovPos: V(), rovFwd: V(), boatOn: false, dvOn: false, umbTop: V(), umbGap: 99, scan: { part: null, level: 0 }, laser: false, bowLevel: 0, dvLevel: 0, propSpin: 0, tunSpin: 0, offset: [0, 0] };
  const w2s = (p) => tmpV.copy(p).applyMatrix4(shipInv.value);
  function update(s) {
    const t = s.t, wet = s.wet ?? 0, cam = V(...s.cam.pos);
    ship.updateWorldMatrix(true, false); shipInv.value.copy(ship.matrixWorld).invert();
    last.t = t; last.wet = wet; last.s = s;
    // luz do sol refratada (aponta para o sol, dentro d'água)
    const sd0 = sunDirAt(s), lw = V(sd0[0] / N_WATER, 0, sd0[2] / N_WATER); lw.y = Math.sqrt(Math.max(0.05, 1 - lw.x * lw.x - lw.z * lw.z)); lw.normalize(); last.lw.copy(lw);
    // feixes em tela: fortes quando a câmera olha para a superfície e para o lado do sol refratado
    const vd = V(...s.cam.target).sub(V(...s.cam.pos)).normalize(), pitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(vd.y, -1, 1)));
    shafts.level = wet * K.smooth((pitch - 10) / 25) * K.smooth((vd.dot(lw) - 0.05) / 0.5); shafts.dir.copy(lw);
    // superfície, cáusticas, raios, partículas
    surface.visible = wet > 0.001;
    surfM.uniforms.uO1.value.set(t * 0.02, t * 0.013); surfM.uniforms.uO2.value.set(-t * 0.015, t * 0.021); last.offset = [t * 0.02, t * 0.013];
    surfM.uniforms.uSun.value.set(...sd0);
    const dawnK = 1 - 0.2 * s.dawn - 0.6 * s.dusk; surfM.uniforms.uZen.value.copy(hot(0xbfe8f2, 1.25 * dawnK)); surfM.uniforms.uHor.value.copy(hot(0x7fc2cc, 0.6 * dawnK));   // de baixo, a janela de Snell segue clara ao amanhecer
    caustics.forEach(c => { c.visible = wet > 0.001; c.material.uniforms.uLevel.value = wet * (0.55 + 0.45 * (1 - s.dawn)); c.material.uniforms.uTime.value = t; c.material.uniforms.uL.value.copy(lw); });
    foul.visible = true;   // incrustação no muro: sempre desenhada (de cima a água opaca a esconde; sem troca no quadro)
    rays.visible = wet > 0.001; rayM.uniforms.uLevel.value = wet * (0.85 + 0.15 * (1 - s.dawn));
    if (rays.visible) {
      const dl = lw.clone().negate();
      for (let i = 0; i < NRAY; i++) {
        const hx = hash(i * 3 + 1) * 56 + 0.6 * Math.sin(0.05 * t + i), hz = hash(i * 3 + 2) * 56 + 0.6 * Math.cos(0.04 * t + i * 2);
        const x = cam.x + ((((hx - cam.x) % 56) + 56) % 56) - 28, z = cam.z + ((((hz - cam.z) % 56) + 56) % 56) - 28;
        const top = V(x, -0.03, z), L = 18 + 14 * hash(i + 9), wd = 0.8 + 2.2 * hash(i + 3), bot = top.clone().addScaledVector(dl, L);
        const mid = top.clone().lerp(bot, 0.35), hd = Math.hypot(mid.x - cam.x, mid.z - cam.z);
        const lp = toShipLocal(s.ship, [x, 0, z]), underShip = Math.abs(lp[0]) < 50 && Math.abs(lp[2]) < 10.6;
        const a = underShip || x < 0.4 ? 0 : 0.13 * (0.55 + 0.45 * Math.sin(0.7 * t + 6 * hash(i))) * (1 - K.smooth((hd - 18) / 12)) * K.smooth((hd - 5) / 7);   // de perto o feixe some (não vira barra)
        const side = V().crossVectors(dl, tmpV2.copy(mid).sub(cam)).normalize();
        const p = [top.clone().addScaledVector(side, -wd / 2), top.clone().addScaledVector(side, wd / 2), bot.clone().addScaledVector(side, -wd * 1.5), bot.clone().addScaledVector(side, wd * 1.5)];   // o feixe abre ao descer
        p.forEach((v, k) => { rayPos.set([v.x, v.y, v.z], (i * 4 + k) * 3); rayA[i * 4 + k] = a; });
      }
      rayG.attributes.position.needsUpdate = rayG.attributes.aA.needsUpdate = true;
    }
    snow.visible = wet > 0.001; snowM.uniforms.uCam.value.copy(cam); snowM.uniforms.uTime.value = t; snowM.uniforms.uLevel.value = wet;
    // hélices e túneis
    props.forEach(p => { p.g.rotation.x = p.side * propAngle(s); });
    const ta = tunnelAngle(t); tunnelMats.forEach((m, i) => { m.uniforms.uAng.value = (i % 2 ? -1 : 1) * ta; });
    { const a = stateAt(Math.max(0, t - 1 / 120)), b = stateAt(Math.min(DURATION, t + 1 / 120)); last.propSpin = Math.abs(propAngle(b) - propAngle(a)) / Math.max(1e-6, b.t - a.t); }
    last.tunSpin = 9 * (s.thrusters || 0);
    // bolhas da proa: ar arrastado pela onda de proa, correndo para ré pelos dois bordos
    const bowLevel = Math.min(1, s.ship.v || 0) * wet; last.bowLevel = bowLevel;
    bowPts.visible = bowLevel > 0.001;
    if (bowPts.visible) {
      const a = bowPts.geometry.attributes, flow = 6 * Math.min(1, s.ship.v || 0);
      for (let i = 0; i < NBOW; i++) {
        const life = 2.2 + hash(i + 7), age = fract((t + hash(i) * 10) / life) * life, side = i % 2 ? 1 : -1;
        const x = 47.6 - 1.6 * hash(i + 1) - flow * 0.7 * age, y = Math.min(-0.15, -0.25 - 2.4 * hash(i + 2) + 0.3 * age);
        const z = side * (H.zs(x, y) + 0.12 + 0.6 * hash(i + 3) * age / life);
        a.position.array.set([x, y, z], i * 3); a.aSize.array[i] = (0.02 + 0.05 * hash(i + 4)) * (1 + 0.5 * age / life);
        a.aAlpha.array[i] = bowLevel * 0.85 * K.smooth(age / 0.25) * (1 - K.smooth((age - life + 0.6) / 0.6));
      }
      touch(bowPts);
    }
    // bolhas na lente (câmera cruzando a superfície)
    const lw0 = LENS_WIN.find(([a, b]) => t >= a && t < b), lensLevel = lw0 ? wet * Math.sin(Math.PI * (t - lw0[0]) / (lw0[1] - lw0[0])) : 0;
    lensPts.visible = lensLevel > 0.001;
    if (lensPts.visible) {
      const f = V(...s.cam.target).sub(cam).normalize(), r = V().crossVectors(f, up).normalize(), u = V().crossVectors(r, f), th = Math.tan(THREE.MathUtils.degToRad(s.cam.fov) / 2), a = lensPts.geometry.attributes;
      for (let i = 0; i < NLENS; i++) {
        const dz = 0.7 + 0.8 * hash(i + 11), age = fract(hash(i + 12) + (t - lw0[0]) * (0.25 + 0.4 * hash(i + 13)));
        const px = (hash(i + 14) * 2 - 1) * th * dz * 1.7, py = (age * 2 - 1) * th * dz * 1.1;
        const p = cam.clone().addScaledVector(f, dz).addScaledVector(r, px + 0.02 * Math.sin(6 * age + i)).addScaledVector(u, py);
        a.position.array.set([p.x, p.y, p.z], i * 3); a.aSize.array[i] = 0.006 + 0.016 * hash(i + 15); a.aAlpha.array[i] = lensLevel * 0.9;
      }
      touch(lensPts);
    }
    // bote de apoio (balanço do diretor: os pontos do turco, do olhal e do mergulhador batem com o desenho)
    const [b0, b1] = DIVE.boat.window, bOn = t >= b0 && t < b1; last.boatOn = bOn; boat.group.visible = bOn;
    const BS = diveBoatAt(t);
    boat.group.position.set(...BS.pos); boat.group.rotation.set(BS.rot[0], BS.rot[1], BS.rot[2], 'YXZ');
    const dav = davitAt(t); boat.davit.rotation.y = dav.angle;
    boat.group.updateMatrixWorld(true);
    // cabo-guia: do olhal de proa do bote ao lastro, com uma barriga leve para vante
    guideLine.visible = guideWeight.visible = bOn;
    if (bOn) {
      const gd = guideAt(t), A = V(...gd.top), Bt = V(...gd.bottom), M1 = A.clone().lerp(Bt, 0.35).add(V(0.05, 0, -0.08)), M2 = A.clone().lerp(Bt, 0.7).add(V(0.04, 0, -0.06));
      guideLine.geometry.dispose(); guideLine.geometry = tubeGeo([A, M1, M2, Bt], 0.008, 48, 5);
      guideWeight.position.copy(Bt).add(V(0, -0.16, 0));
    }
    // ROV: do berço do bote pelo turco até a água; solto, anda até o leme e a hélice
    const rs = rovAt(t); last.rov = rs;
    rov.group.visible = rs.visible;
    rovSpot.intensity = rs.visible ? 40 * rs.lights : 0;
    rov.lamps.forEach(l => l.update(rs.visible ? rs.lights : 0)); rov.cones.forEach(c => { c.material.uniforms.uLevel.value = rs.visible ? rs.lights : 0; c.visible = rs.visible && rs.lights > 0.001; });
    if (rs.visible) {
      const wp = V(...rs.world), wl = V(...rs.look);
      rov.group.position.copy(wp); rov.group.lookAt(wl); rov.group.updateMatrixWorld(true);
      last.rovPos.copy(wp); rov.group.getWorldDirection(last.rovFwd);
      lampU.value.set(...w2s(rov.group.localToWorld(V(0, 0.06, 0.9))).toArray(), 0.9 * rs.lights);
      // cabo: guincho no pé do turco → topo do poste → ponta do braço → ROV (reto enquanto pendurado, com barriga depois de soltar)
      const B = (x, y, z) => boat.group.localToWorld(V(x, y, z)), D = DIVE.davit;
      const winch = B(D.post[0] + 0.12, 1.02, D.post[2]), postTop = B(D.post[0], D.h + 0.04, D.post[2]), tip = V(...rs.tip).add(V(0, -0.06, 0));
      const a0 = rov.group.localToWorld(V(0, 0.36, -0.22)), k = rs.released ? K.smooth((t - DIVE.rov.lower[1]) / 0.8) : 0;
      const E = V(tip.x, Math.min(-0.15, a0.y + 0.4), tip.z), a1 = rov.group.localToWorld(V(0, 0.55, -0.9));
      const st = (u) => a0.clone().lerp(tip, u);   // reto (pendurado)
      const P1 = st(0.2).lerp(a1, k), P3 = st(0.75).lerp(E, k), P2 = st(0.45).lerp(a1.clone().lerp(E, 0.5).add(V(0, -0.55, 0)), k);
      const P4 = st(0.92).lerp(tip.clone().lerp(E, 0.35), k);
      tether.geometry.dispose(); tether.geometry = tubeGeo([a0, P1, P2, P3, P4, tip, postTop, winch], 0.012, 90, 5); tether.visible = true;
      // laser: liga o emissor à faixa da varredura nas peças que o ROV inspeciona (leme e hélice)
      const sc = scanAt(t), cfg = sc.part && SCAN[sc.part];
      last.laser = !!(cfg && cfg.laser && sc.level > 0 && rs.released && (sc.part === 'leme' || sc.part === 'helice'));
      laser.visible = last.laser;
      if (last.laser) {
        const d = K.lerp(cfg.d[0], cfg.d[1], sc.u), [e1, e2] = cfg.laser(d).map(p => ship.localToWorld(V(...p))), em = rov.group.localToWorld(rov.laserPt.clone());
        laserG.attributes.position.array.set([em.x, em.y, em.z, e1.x, e1.y, e1.z, e2.x, e2.y, e2.z]); laserG.attributes.position.needsUpdate = true;
        laser.material.opacity = 0.16 * sc.level;
      }
    } else { tether.visible = false; laser.visible = false; last.laser = false; lampU.value.w = 0; }
    float.visible = false;
    // varreduras
    const sc = scanAt(t); last.scan = { part: sc.part, level: sc.level };
    for (const [part, m] of Object.entries(scanMats)) {
      const on = sc.part === part && sc.level > 0; m.uniforms.uLevel.value = on ? sc.level : 0;
      if (on) m.uniforms.uD.value = K.lerp(SCAN[part].d[0], SCAN[part].d[1], sc.u);
      scanSrc[part].forEach(src => src.children.forEach(c => { if (c.material === m) c.visible = on; }));
    }
    // anel de sonar: seção do casco no x local do anel, da popa para a proa
    const so = sonarAt(t); last.sonar = so;
    sonarRing.visible = so.level > 0.001;
    if (sonarRing.visible) {
      const x = so.x, yk = H.keelAt(x), pts = [];
      for (let i = 0; i <= 28; i++) {   // bombordo (linha d'água) → quilha → boreste, 0,35 m fora do casco
        const u = i / 28, side = u < 0.5 ? -1 : 1, v = Math.abs(u - 0.5) * 2, y = K.lerp(yk, -0.15, v);
        const z = side * (H.zs(x, Math.max(yk + 0.05, y)) * Math.sin(HP * Math.min(1, v * 1.6)) + 0.35);
        pts.push(V(x, y - (1 - v) * 0.35, z));
      }
      sonarRing.geometry.dispose(); sonarRing.geometry = tubeGeo(pts, 0.035, 80, 6);
      sonarM.uniforms.uLevel.value = so.level;
    }
    // mergulhador (pessoa articulada; pose, mãos e lanterna do diretor)
    const d = diverAt(t); last.diver = d;
    last.dvOn = !!diver && d.visible;
    if (diver) {
      diver.visible = d.visible;
      const M = new THREE.Matrix4().makeTranslation(...d.pos).multiply(tmpM2.makeRotationY(d.yaw)).multiply(tmpM3.makeRotationX(d.tilt));
      const parentInv = diver.parent ? tmpM.copy(diver.parent.matrixWorld).invert() : tmpM.identity();
      diver.matrix.copy(parentInv).multiply(M); diver.matrixWorldNeedsUpdate = true;
      const hk = d.hands.l.join() + d.hands.r.join();
      if (hk !== dvState.handKey) { dvState.handKey = hk; diverRig.setHands({ l: V(...d.hands.l), r: V(...d.hands.r) }); }
      // lanterna na mão direita, apontada para a frente das mãos (de bruços: para vante)
      const hR = V(...d.hands.r), tb = hR.clone().add(V(0, 0.03, 0.03)), tl = tb.clone().add(TORCH_DIR.clone().multiplyScalar(0.16));
      torchMesh.geometry.dispose(); torchMesh.geometry = cylAt(0.03, tb, tl, 12);
      torchLight.position.copy(tl); torchGlow.group.position.copy(tl);
      diver.updateMatrixWorld(true); torchLight.target.position.copy(dvInner.worldToLocal(V(...DIVE.hub)));
      torchLight.intensity = d.visible ? 14 * d.torch : 0; torchGlow.update(d.visible ? 0.8 * d.torch : 0);
      // exaustão do capacete: cada bolha sai de onde o capacete estava quando ela nasceu e sobe até a superfície ou o casco
      const bubOn = d.visible && d.inWater; last.dvLevel = bubOn ? 1 : 0;
      dvBubPts.visible = bubOn;
      if (bubOn) {
        const a = dvBubPts.geometry.attributes;
        for (let i = 0; i < NDVB; i++) {
          const life = 1.6 + 1.4 * hash(i + 41), age = fract((t + hash(i + 42) * 9) / life) * life, te = t - age, de = diverAt(te);
          const ex = personPt(HELMET_EX, de), y = ex.y + (0.7 + 0.5 * hash(i + 43)) * age, w = 0.08 * Math.sin(3 * age + i);
          const lp = toShipLocal(s.ship, [ex.x, y, ex.z]), under = lp[0] > -49.3 && Math.abs(lp[2]) < H.zs(Math.max(-49.3, lp[0]), -0.5);
          const cap = under ? H.keelAt(lp[0]) - 0.06 : -0.04;
          a.position.array.set([ex.x + w, y, ex.z + 0.6 * w], i * 3); a.aSize.array[i] = (0.012 + 0.028 * hash(i + 44)) * (1 + 0.6 * age / life);
          a.aAlpha.array[i] = de.visible && de.inWater && y < cap ? 0.85 * K.smooth(age / 0.12) : 0;
        }
        touch(dvBubPts);
      }
      // umbilical: lateral do capacete → atrás das costas → por fora do flutuador de boreste → mãos do auxiliar → bobina
      umb.visible = d.visible && bOn;
      if (umb.visible) {
        const toW = (p) => p.clone().applyMatrix4(dvInner.matrixWorld);
        const e0 = toW(HELMET_UMB), ext = toW(HELMET_UMB.clone().add(V(-0.05, -0.25, -0.45)));
        const B = (x, y, z) => boat.group.localToWorld(V(x, y, z));
        const kW = K.smooth((0.6 - d.pos[1]) / 1.0);   // 0 no convés (umbilical direto às mãos do auxiliar), 1 na água
        const top = B(0.82, 0.74, -2.95), entry = B(1.25, -0.28, -3.0).lerp(ext, 1 - kW), sag = ext.clone().lerp(entry, 0.5); sag.y = Math.min(ext.y, entry.y) - 0.5 * kW;
        const hR2 = boat.tender.group.localToWorld(boat.tender.hands.r.clone()), hL2 = boat.tender.group.localToWorld(boat.tender.hands.l.clone()), coil = B(-0.45, 0.62, -1.15);
        const topK = top.clone().lerp(hR2.clone().lerp(ext, 0.5), 1 - kW);
        umb.geometry.dispose(); umb.geometry = tubeGeo([e0, ext, sag, entry, topK, hR2, hL2, coil], 0.022, 160, 6);
        last.umbTop.copy(top);
        const tl2 = boat.group.worldToLocal(top.clone()); last.umbGap = Math.max(0, boat.tubePts.reduce((m, p) => Math.min(m, p.distanceTo(tl2)), 1e9) - boat.tubeR);
      }
    }
  }

  // ---------------------------------------------------------------- status (tools/test_underwater.cjs)
  const bb = new THREE.Box3();
  const visibleNow = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const box = (o) => { o.updateWorldMatrix(true, true); bb.setFromObject(o); return [bb.min.toArray().map(r3), bb.max.toArray().map(r3)]; };
  const localBox = (o, a, b) => {   // caixa local (sem cones de luz) levada ao mundo
    o.updateWorldMatrix(true, false); bb.makeEmpty();
    for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) bb.expandByPoint(V(x, y, z).applyMatrix4(o.matrixWorld));
    return [bb.min.toArray().map(r3), bb.max.toArray().map(r3)];
  };
  function status() {
    const t = last.t, wet = last.wet;
    // folga das pás para o casco (pior caso na volta inteira: raio de cada vértice)
    let tipClear = 1e9; { const pa = props[0].blades.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), rho = Math.hypot(pa.getY(i), pa.getZ(i)); tipClear = Math.min(tipClear, H.keelAt(PROP.x + x) - (PROP.y + rho)); } }
    let embedded = true; for (let u = 0; u <= 1.0001; u += 0.1) { const x = RUD.le - u * RUD.c; if (!(RUD.top > H.keelAt(x))) embedded = false; }
    const chestDev = chests.reduce((m, c) => Math.max(m, Math.abs(Math.abs(c.z) - H.zs(c.xc, -1.75))), 0);
    const out = {
      wet: r3(wet),
      surface: { visible: surface.visible, offset: last.offset.map(r3), snell: r3(SNELL) },
      rays: { level: rays.visible ? r3(rayM.uniforms.uLevel.value) : 0, count: NRAY },
      shafts: { level: r3(shafts.level), dir: shafts.dir.toArray().map(v => +v.toFixed(4)) },
      snow: { level: snow.visible ? r3(snowM.uniforms.uLevel.value) : 0, count: NSNOW, center: snowM.uniforms.uCam.value.toArray().map(r3) },
      caustics: { hull: caHull.visible ? r3(caHull.material.uniforms.uLevel.value) : 0, bed: caBed.visible ? r3(caBed.material.uniforms.uLevel.value) : 0, wall: caWall.visible ? r3(caWall.material.uniforms.uLevel.value) : 0, sharesHull: caHull.geometry === H.mesh.geometry },
      bubbles: { bow: r3(last.bowLevel), diver: r3(last.dvLevel) },
      props: { count: props.length, blades: PROP.n, spin: r3(last.propSpin), tipClear: r3(tipClear) },
      rudders: { count: rudders.length, embedded },
      tunnels: { openings: tunnels.length, spin: r3(last.tunSpin), onHull: r3(onHullTun) },
      seaChests: { count: chests.length, onHull: r3(chestDev) },
      scan: { part: last.scan.part, level: r3(last.scan.level), laser: last.laser },
    };
    // ROV: berço, turco, faróis e a peça que ele inspeciona
    const rs = last.rov || {}, rv = { visible: !!rs.visible, lights: r3(rovSpot.intensity), headlights: rs.visible && rs.lights > 0.05 ? rov.lamps.length : 0, onBoat: !!rs.onBoat, hanging: !!rs.hanging };
    if (rv.visible) {
      const P = last.rovPos, tgt = rs.part === 'leme' ? V(...DIVE.rudder) : rs.part === 'helice' ? V(...DIVE.hub) : null;
      rv.near = rs.part; if (tgt) { rv.nearDist = r3(P.distanceTo(tgt)); rv.facing = r3(last.rovFwd.dot(tgt.clone().sub(P).normalize())); }
      rv.pos = P.toArray().map(r3);
    }
    out.rov = rv;
    out.sonar = { active: !!last.sonar?.active, x: r3(last.sonar?.x ?? 0), level: r3(last.sonar?.level ?? 0) };
    out.rudders.angle = r3(rudders[0].g.rotation.y);
    // mergulhador: cabo-guia, mão no cabo e no leme, lanterna na hélice, umbilical até o bote
    const d = last.diver || {}, dv = { visible: !!diver && visibleNow(diver) };
    if (diver && d.pos) {
      const g = d.guide, cleat = boat.group.localToWorld(V(...DIVE.guide.top)), hl = V(...d.handL);
      const segDist = (p, a, b) => { const ab = b.clone().sub(a), u = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); return p.distanceTo(a.clone().addScaledVector(ab, u)); };
      const teA = ship.localToWorld(V(RUD.le - RUD.c, RUD.top, PROP.z)), teB = ship.localToWorld(V(RUD.le - RUD.c, RUD.bot, PROP.z));
      const tl = torchMesh ? V().setFromMatrixPosition(torchLight.matrixWorld) : V(), td = TORCH_DIR.clone().transformDirection(diver.matrixWorld), hub = V(...DIVE.hub);
      Object.assign(dv, {
        pos: d.pos.map(r3), phase: d.phase, inBoat: !!d.inBoat, inWater: !!d.inWater,
        guide: { top: g.top.map(r3), cleat: cleat.toArray().map(r3), bottom: g.bottom.map(r3) },
        handToGuide: r3(segDist(hl, V(...g.top), V(...g.bottom))), handToRudder: r3(segDist(hl, teA, teB)), torchToProp: r3(td.dot(hub.clone().sub(tl).normalize())),
        umbilicalTop: last.umbTop.toArray().map(r3), umbilicalToBoat: r3(last.umbGap),
      });
    }
    out.diver = dv;
    // bote e bandeira
    const fl = boat.flag; fl.updateWorldMatrix(true, false); bb.setFromObject(fl);
    out.boat = { visible: boat.group.visible, tender: !!boat.tender && visibleNow(boat.tender.group),
      flag: { visible: visibleNow(fl), rigid: !fl.userData.cloth, height: r3(bb.max.y - bb.min.y), swallowtail: true, colors: ['white', 'blue'], y: r3((bb.max.y + bb.min.y) / 2) } };
    out.alphaFlag = boat.group.visible && visibleNow(fl);
    // saia da barreira em silhueta: pontos da saia (0,12–0,62 m abaixo da linha d'água) dentro do quadro e da visibilidade
    { const s = last.s, c = V(...s.cam.pos), f = V(...s.cam.target).sub(c).normalize(), r = V().crossVectors(f, up).normalize(), u = V().crossVectors(r, f), th = Math.tan(THREE.MathUtils.degToRad(s.cam.fov) / 2);
      let vis = false;
      if (wet > 0.5 && s.boom?.deploy > 0) for (const [x, z] of BOOM.pointsAt(s.boom.deploy, 2)) {
        const d = V(x, -0.37, z).sub(c), zz = d.dot(f); if (zz < 0.5 || zz > UNDERWATER.fogFar) continue;
        if (Math.abs(d.dot(r) / (zz * th * 16 / 9)) < 1 && Math.abs(d.dot(u) / (zz * th)) < 1) { vis = true; break; }
      }
      out.skirtVisible = vis; }
    // obstáculos (caixas no mundo) para o teste de câmera
    const obstacles = {};
    if (rov.group.visible) obstacles.rov = localBox(rov.group, [-0.4, -0.3, -0.56], [0.4, 0.36, 0.8]);
    if (guideWeight.visible) obstacles.lastro = box(guideWeight);
    if (diver && visibleNow(diver)) obstacles.diver = box(diver);
    if (boat.group.visible) obstacles.boat = box(boat.group);
    props.forEach(p => { obstacles[p.g.name] = box(p.g); });
    rudders.forEach(r => { obstacles[r.g.name] = box(r.g); });
    out.obstacles = obstacles;
    return out;
  }
  update(stateAt(0));
  return { group, update, status, shafts, props, rudders, tunnels, chests, rov, boat, anchors: { '2.2': SPOTS.propeller, '2.2-proa': SPOTS.bowThruster, '2.2-caixa': SPOTS.seaChest } };   // 2.2: leme e hélice (ROV e mergulhador); proa e caixas pelo sonar
}

// ---------------------------------------------------------------- ROV
function rovModel() {
  const g = new THREE.Group(); g.name = 'rov';
  const yel = MAT.yellow(), blk = MAT.black(), alu = MAT.alu();
  g.add(mesh(new RoundedBoxGeometry(0.72, 0.2, 0.98, 3, 0.05).translate(0, 0.21, 0), yel, 'flutuador'));
  g.add(mesh(new RoundedBoxGeometry(0.5, 0.05, 0.6, 2, 0.02).translate(0, 0.33, -0.05), MAT.black(), 'tampa'));
  [-1, 1].forEach(s => g.add(mesh(new RoundedBoxGeometry(0.03, 0.42, 1.0, 2, 0.012).translate(s * 0.355, -0.02, 0), blk, 'placa-lateral')));
  const bars = [];
  [[-0.38, -0.2], [0.38, -0.2], [-0.38, 0.06], [0.38, 0.06], [0, -0.21]].forEach(([z, y]) => bars.push(cylAt(0.018, V(-0.34, y, z), V(0.34, y, z), 8)));
  [-0.25, 0.25].forEach(x => bars.push(cylAt(0.016, V(x, -0.22, -0.45), V(x, -0.22, 0.45), 8)));   // esquis
  g.add(mesh(merge(bars), alu, 'travessas'));
  // propulsores: 4 horizontais vetorizados (45°) e 1 vertical atravessando o flutuador
  const thr = (pos, dir, r) => {
    const a = pos.clone().addScaledVector(dir, -0.08), b = pos.clone().addScaledVector(dir, 0.08);
    return [ductAt(r * 0.86, r, a, b, 18), cylAt(r * 0.35, pos.clone().addScaledVector(dir, -0.05), pos.clone().addScaledVector(dir, 0.04), 10), cylAt(0.008, pos.clone().addScaledVector(dir, 0.0).add(V(0, -r, 0)), pos.clone().add(V(0, r, 0)), 6)];
  };
  const tg = [];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => tg.push(...thr(V(sx * 0.24, -0.08, sz * 0.34), V(sx, 0, sz * -1).normalize(), 0.062)));
  tg.push(...thr(V(0, 0.18, 0.05), V(0, 1, 0), 0.075));
  g.add(mesh(merge(tg), blk, 'propulsores'));
  // câmera com domo, faróis, laser, manipulador
  g.add(mesh(cylAt(0.075, V(0, -0.02, 0.36), V(0, -0.02, 0.5), 16), MAT.dark(), 'camera'));
  g.add(mesh(domeGeo(0.08).rotateX(HP).translate(0, -0.02, 0.5), MAT.glass(), 'domo'));
  const lamps = [], cones = [];
  [-1, 1].forEach(s => {
    const p = V(s * 0.22, 0.06, 0.47);
    g.add(mesh(cylAt(0.042, p.clone().add(V(0, 0, -0.08)), p, 14), MAT.dark(), 'farol'));
    const lens = mesh(new THREE.CircleGeometry(0.034, 16).translate(p.x, p.y, p.z + 0.002), MAT.lamp(), 'lente-farol', false); lens.userData.open = true; g.add(lens);   // decalque emissivo sobre a face do farol
    const gl = fx.glowSprite(0xcfefff, 0.45); gl.group.position.copy(p).add(V(0, 0, 0.03)); g.add(gl.group); lamps.push(gl);
    const cg = new THREE.ConeGeometry(1.0, 4.2, 24, 1, true).rotateX(-HP).translate(0, 0, 2.1);
    const cm = new THREE.ShaderMaterial({
      uniforms: { uLevel: { value: 0 }, uCol: { value: hot(0xcfefff, 0.5) } },
      vertexShader: `varying float vZ; varying vec3 vNv; varying vec3 vVv; void main() { vZ = position.z / 4.2; vec4 mv = modelViewMatrix * vec4(position, 1.0); vNv = normalize(normalMatrix * normal); vVv = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uLevel; uniform vec3 uCol; varying float vZ; varying vec3 vNv; varying vec3 vVv;
        void main() { float a = pow(1.0 - vZ, 1.8) * smoothstep(0.0, 0.08, vZ) * pow(abs(dot(normalize(vNv), normalize(vVv))), 1.5); gl_FragColor = vec4(uCol * a * uLevel, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    const cone = new THREE.Mesh(cg, cm); cone.name = 'cone-luz'; cone.position.copy(p); cone.rotation.x = 0.06; cone.rotation.y = -s * 0.05; cone.renderOrder = 4; cone.userData.noEdges = true; g.add(cone); cones.push(cone);
  });
  const laserPt = V(0, -0.15, 0.5);
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.04, 0.06).translate(laserPt.x, laserPt.y, laserPt.z - 0.03), MAT.laser(), 'laser'));
  const arm = [cylAt(0.018, V(0.12, -0.22, 0.3), V(0.12, -0.27, 0.56), 8), cylAt(0.015, V(0.12, -0.27, 0.56), V(0.12, -0.22, 0.72), 8), cylAt(0.008, V(0.1, -0.22, 0.72), V(0.09, -0.2, 0.79), 6), cylAt(0.008, V(0.14, -0.22, 0.72), V(0.15, -0.2, 0.79), 6)];
  g.add(mesh(merge(arm), alu, 'manipulador'));
  g.add(mesh(new RoundedBoxGeometry(0.16, 0.1, 0.12, 2, 0.02).translate(0, 0.2, -0.47), MAT.dark(), 'terminacao-cabo'));
  g.visible = false;
  return { group: g, lamps, cones, laserPt };
}

// ---------------------------------------------------------------- bote de apoio (RIB 7,2 m; proa em −z, boreste em +x)
function boatModel() {
  const g = new THREE.Group(); g.name = 'bote-apoio';
  const L0 = -3.8, L1 = 3.4, width = (z) => { const u = (z - L0) / (L1 - L0); return 1.0 * Math.sqrt(Math.max(0, 1 - Math.pow(1 - Math.min(1, u / 0.5), 2))); };
  const keel = (z) => { const u = (z - L0) / (L1 - L0); return -0.35 + 0.5 * Math.pow(1 - Math.min(1, u / 0.35), 2); };
  const rings = [];
  for (let k = 0; k <= 24; k++) {
    const z = L0 + 0.02 + (L1 - L0 - 0.02) * k / 24, w = Math.max(0.02, width(z)), yk = keel(z);
    rings.push([V(0, yk, z), V(0.5 * w, yk + 0.12, z), V(w, -0.05, z), V(w * 1.02, 0.36, z), V(-w * 1.02, 0.36, z), V(-w, -0.05, z), V(-0.5 * w, yk + 0.12, z)]);
  }
  const hull = mesh(ringLoft(rings), MAT.hullGrey(), 'casco-bote'); g.add(hull);
  const deck = []; for (let k = 0; k <= 16; k++) { const z = L0 + 0.5 + (L1 - L0 - 0.55) * k / 16, w = width(z) * 0.95; deck.push([V(-w, 0.34, z), V(w, 0.34, z), V(w, 0.32, z), V(-w, 0.32, z)]); }
  g.add(mesh(ringLoft(deck), MAT.deck(), 'convés-bote'));
  // flutuadores (tubo laranja em U), pontas cônicas na popa
  const tubePts = []; const TR = 0.28;
  for (let k = 0; k <= 20; k++) { const z = L1 + 0.1 - (L1 + 0.1 - L0 - 0.15) * k / 20; tubePts.push(V(-(width(Math.min(L1, z)) + 0.14), 0.42, z)); }
  tubePts.push(V(0, 0.46, L0 - 0.12));
  for (let k = 20; k >= 0; k--) { const z = L1 + 0.1 - (L1 + 0.1 - L0 - 0.15) * k / 20; tubePts.push(V(width(Math.min(L1, z)) + 0.14, 0.42, z)); }
  const tubeCurve = new THREE.CatmullRomCurve3(tubePts);
  const tg = [new THREE.TubeGeometry(tubeCurve, 120, TR, 14, false)];
  [-1, 1].forEach(s => tg.push(new THREE.ConeGeometry(TR, 0.4, 14).rotateX(HP).translate(s * (width(L1) + 0.14), 0.42, L1 + 0.3)));
  g.add(mesh(merge(tg), MAT.tube(), 'flutuadores'));
  const tubeSamples = tubeCurve.getSpacedPoints(240);
  // console, para-brisa, assento, mastro com a bandeira Alfa rígida
  g.add(mesh(new RoundedBoxGeometry(0.75, 0.9, 0.62, 3, 0.06).translate(0, 0.79, 0.25), MAT.white(), 'console'));
  g.add(mesh(new THREE.BoxGeometry(0.72, 0.36, 0.02).rotateX(-0.45).translate(0, 1.36, -0.02), MAT.glass(), 'para-brisa'));
  g.add(mesh(new RoundedBoxGeometry(0.6, 0.75, 0.45, 3, 0.06).translate(0, 0.72, 1.05), MAT.dark(), 'assento'));
  g.add(mesh(cylAt(0.035, V(0, 1.2, 0.48), V(0, 3.0, 0.48), 10), MAT.alu(), 'mastro'));
  const flagT = flagTexture();
  const flagM = new THREE.MeshStandardMaterial({ map: flagT, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, emissive: 0x000000, emissiveIntensity: 1.0 });
  K.realize(flagM);
  const fw = 1.25, fh = 1.05;
  // plano da bandeira voltado para ré e boreste (lado de onde a câmera sai da água atrás da popa)
  const flag = mesh(new THREE.PlaneGeometry(fw, fh).translate(fw / 2 + 0.04, 0, 0), flagM, 'bandeira-alfa'); flag.position.set(0, 2.42, 0.48); flag.rotation.y = 0.38; g.add(flag);
  const frame = mesh(new THREE.BoxGeometry(0.03, fh + 0.04, 0.03).translate(0.03, 0, 0), MAT.alu(), 'moldura-bandeira'); frame.position.copy(flag.position); frame.rotation.copy(flag.rotation); g.add(frame);
  // motores de popa
  [-0.45, 0.45].forEach(x => {
    g.add(mesh(new RoundedBoxGeometry(0.42, 0.55, 0.55, 3, 0.1).translate(x, 0.85, L1 + 0.35), MAT.white(), 'motor'));
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.55, 0.26).translate(x, 0.32, L1 + 0.4), MAT.dark(), 'rabeta'));
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.62, 0.2).translate(x, -0.25, L1 + 0.42), MAT.dark(), 'perna'));
  });
  // bobina do umbilical, painel de gases, cilindros, escada de mergulho (bombordo)
  const coil = []; for (let k = 0; k < 4; k++) coil.push(new THREE.TorusGeometry(0.38, 0.026, 8, 28).rotateX(HP).translate(-0.45, 0.39 + 0.055 * k, -1.15));
  g.add(mesh(merge(coil), MAT.umb(), 'bobina-umbilical'));
  g.add(mesh(new THREE.BoxGeometry(0.55, 0.62, 0.12).translate(-0.62, 0.75, 0.62), MAT.dark(), 'painel-gases'));
  [-0.12, 0.08, 0.28].forEach(dx => g.add(mesh(new THREE.CircleGeometry(0.06, 16).rotateY(HP).translate(-0.62 + dx, 0.85, 0.62).rotateY(0), MAT.white(), 'manometro', false)));
  [0, 1].forEach(k => g.add(mesh(cylAt(0.09, V(0.6, 0.36, 0.7 + 0.22 * k), V(0.6, 1.25, 0.7 + 0.22 * k), 14), MAT.gas(), 'cilindro')));
  const lad = [];
  [-0.2, 0.2].forEach(dz => lad.push(tubeGeo([V(-1.2, 0.75, 0.9 + dz), V(-1.45, 0.85, 0.9 + dz), V(-1.55, 0.3, 0.9 + dz), V(-1.5, -1.3, 0.9 + dz)], 0.02, 30, 6)));
  for (let k = 0; k < 4; k++) lad.push(cylAt(0.015, V(-1.53, -0.2 - 0.32 * k, 0.7), V(-1.53, -0.2 - 0.32 * k, 1.1), 6));
  g.add(mesh(merge(lad), MAT.alu(), 'escada-mergulho'));
  // auxiliar de mergulho, olhando para vante (−z), atrás do berço do ROV
  const tender = tenderRig(); tender.group.position.set(0.35, 0.34, -1.75); tender.group.rotation.y = Math.PI; g.add(tender.group);
  // turco do ROV a bombordo (DIVE.davit): sela presa ao flutuador, poste, guincho e braço que gira por vante
  const Dv = DIVE.davit, [px, , pz] = Dv.post;
  g.add(mesh(new RoundedBoxGeometry(0.42, 0.06, 0.34, 2, 0.02).translate(px + 0.14, 0.66, pz), MAT.alu(), 'sela-turco'));
  g.add(mesh(cylAt(0.055, V(px, 0.64, pz), V(px, Dv.h + 0.05, pz), 14), MAT.yellow(), 'poste-turco'));
  g.add(mesh(cylAt(0.11, V(px + 0.03, 1.02, pz - 0.13), V(px + 0.03, 1.02, pz + 0.13), 16), MAT.dark(), 'guincho-turco'));
  const davit = new THREE.Group(); davit.name = 'braco-turco'; davit.position.set(px, Dv.h, pz);
  davit.add(mesh(new RoundedBoxGeometry(Dv.arm + 0.1, 0.09, 0.08, 2, 0.02).translate(Dv.arm / 2, 0.02, 0), MAT.yellow(), 'braco'));
  davit.add(mesh(cylAt(0.03, V(0.05, -0.32, 0), V(Dv.arm * 0.55, 0.0, 0), 8), MAT.yellow(), 'escora'));
  davit.add(mesh(cylAt(0.06, V(Dv.arm, -0.03, -0.035), V(Dv.arm, -0.03, 0.035), 14), MAT.dark(), 'roldana'));
  g.add(davit);
  // berço do ROV no convés (dois trilhos de borracha sob os esquis)
  const [cx, , cz] = DIVE.rov.cradle;
  [-0.25, 0.25].forEach(dx => g.add(mesh(new RoundedBoxGeometry(0.08, 0.04, 0.9, 2, 0.015).translate(cx + dx, 0.355, cz), MAT.black(), 'berco-rov')));
  // olhal de proa do cabo-guia: braço curto de alumínio que afasta o cabo do flutuador
  const eye = V(...DIVE.guide.top);
  g.add(mesh(cylAt(0.025, V(0, 0.64, -3.45), eye.clone().add(V(0, 0.02, 0.05)), 10), MAT.alu(), 'braco-olhal'));
  g.add(mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 18).translate(eye.x, eye.y, eye.z), MAT.alu(), 'olhal-cabo-guia'));
  g.visible = false;
  return { group: g, hull, flag, tender, davit, tubePts: tubeSamples, tubeR: TR };
}

// ---------------------------------------------------------------- sonda (tools/test_underwater.cjs, renders isolados)
export function underwaterDemo(tex = {}) {
  const group = new THREE.Group();
  const ship = parcelDosReis(tex); group.add(ship);
  const P = peopleModule(tex, { ship }); group.add(P.group);
  const U = underwater(tex, { ship, diver: P.at.diver, diverRig: P.rigs.diver }); group.add(U.group);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-60, 80, -40); group.add(sun, sun.target);
  group.add(new THREE.HemisphereLight(0xdfeaf2, 0x2b4a52, 0.6));
  const place = (s) => { const sh = s.ship, k = s.bob; ship.position.set(sh.x, k.heave, sh.z); ship.rotation.set(k.roll, sh.ry, k.pitch, 'YXZ'); };
  const update = (s) => { place(s); group.updateMatrixWorld(true); P.update(s); U.update(s); };
  const status = () => U.status();
  const set = ({ t = rel('s2.2', 4.33) } = {}) => update(stateAt(t));
  update(stateAt(rel('s2.2', 4.33)));
  return { group, update, status, set, underwater: U, people: P };
}
