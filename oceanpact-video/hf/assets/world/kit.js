// Oficina 3D: helpers portados do artefato "Layout Logístico Ocean Pact" (O3) + o sistema de looks.
// Looks: todo material "real" é cortado pelo plano REAL (mostra x <= sweep) e todo material "wire"
// pelo plano WIRE (mostra x >= sweep). Mover `sweep` faz a varredura wireframe -> realista.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

export const CX = 167, CY = 7;
export const W = (x, y, h = 0) => new THREE.Vector3(x - CX, h, -(y - CY));

export const PLANES = {
  real: new THREE.Plane(new THREE.Vector3(-1, 0, 0), -1e5), // mostra x <= sweep
  wire: new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e5),   // mostra x >= sweep
};
// varredura ao longo de uma direção horizontal d (unitária): real mostra d·p <= s, wire mostra d·p >= s
export function setSweep(x, d = [1, 0, 0]) {
  PLANES.real.normal.set(-d[0], 0, -d[2]); PLANES.real.constant = x;
  PLANES.wire.normal.set(d[0], 0, d[2]); PLANES.wire.constant = -x;
}

export const BRAND = { teal: 0x01435d, teal2: 0x004765, deep: 0x003347, green: 0x8fc347, neon: 0x3fd0e0 };

// materiais "wire" (linhas) registrados para receber resolução e cor/opacity por quadro
export const WIRE_MATS = [];
export function wireMat(color = BRAND.neon, width = 1.4, opacity = 1) {
  const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false });
  m.clippingPlanes = [PLANES.wire];
  WIRE_MATS.push(m);
  return m;
}

// ---------- texturas PBR triplanares (cor, relevo, rugosidade) em escala real, sem depender de UV ----------
// Projeção no espaço do objeto: a textura acompanha navios e equipamentos em movimento.
// A cor da textura modula a cor do material (mantém as cores da marca e acrescenta desgaste e chapeamento).
export const TRI = {};
export function setTri(name, cfg) { TRI[name] = cfg; }
const TRI_VERT = `
  vec4 tpP = vec4(position, 1.0); vec3 tpN = normal;
  #ifdef USE_INSTANCING
    tpP = instanceMatrix * tpP; tpN = mat3(instanceMatrix) * tpN;
  #endif
  vTP = tpP.xyz; vTN = normalize(tpN);
  vOX = normalize(mat3(modelViewMatrix) * vec3(1.0, 0.0, 0.0));
  vOY = normalize(mat3(modelViewMatrix) * vec3(0.0, 1.0, 0.0));
  vOZ = normalize(mat3(modelViewMatrix) * vec3(0.0, 0.0, 1.0));`;
const TRI_PARS = `
  uniform sampler2D tA; uniform sampler2D tNm; uniform sampler2D tR;
  uniform float triS; uniform float aS; uniform float nS; uniform float rS; uniform float aMean;
  varying vec3 vTP; varying vec3 vTN; varying vec3 vOX; varying vec3 vOY; varying vec3 vOZ;
  vec3 triW(vec3 n) { vec3 b = pow(abs(n), vec3(4.0)); return b / (b.x + b.y + b.z); }`;
const TRI_MAP = `
  vec3 tN0 = normalize(vTN); vec3 tB = triW(tN0); vec3 tP = vTP * triS;
  vec3 tAl = texture2D(tA, tP.zy).rgb * tB.x + texture2D(tA, tP.xz).rgb * tB.y + texture2D(tA, tP.xy).rgb * tB.z;
  float tLum = dot(tAl, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb *= mix(1.0, tLum / aMean, aS);   // só a luminância da textura: a cor do material (marca/layout) é preservada`;
const TRI_ROUGH = `
  float roughnessFactor = roughness;
  float tRo = texture2D(tR, tP.zy).g * tB.x + texture2D(tR, tP.xz).g * tB.y + texture2D(tR, tP.xy).g * tB.z;
  roughnessFactor = clamp(mix(roughnessFactor, roughnessFactor * (0.55 + tRo), rS), 0.04, 1.0);`;
const TRI_NORMAL = `
  vec3 nX = texture2D(tNm, tP.zy).xyz * 2.0 - 1.0, nY = texture2D(tNm, tP.xz).xyz * 2.0 - 1.0, nZ = texture2D(tNm, tP.xy).xyz * 2.0 - 1.0;
  nX.xy *= nS; nY.xy *= nS; nZ.xy *= nS;
  nX = vec3(nX.xy + tN0.zy, abs(nX.z) * tN0.x);
  nY = vec3(nY.xy + tN0.xz, abs(nY.z) * tN0.y);
  nZ = vec3(nZ.xy + tN0.xy, abs(nZ.z) * tN0.z);
  vec3 tnO = normalize(nX.zyx * tB.x + nY.xzy * tB.y + nZ.xyz * tB.z);
  normal = normalize(tnO.x * vOX + tnO.y * vOY + tnO.z * vOZ);`;
function applyTri(m, name, o) {
  const P = TRI[name]; if (!P) return;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      tA: { value: P.a }, tNm: { value: P.n }, tR: { value: P.r }, triS: { value: 1 / (o.triScale ?? P.scale) },
      aS: { value: o.aS ?? P.aS ?? 0.6 }, nS: { value: o.nS ?? P.nS ?? 1 }, rS: { value: o.rS ?? P.rS ?? 0.6 }, aMean: { value: P.mean ?? 0.4 },
    });
    sh.vertexShader = 'varying vec3 vTP; varying vec3 vTN; varying vec3 vOX; varying vec3 vOY; varying vec3 vOZ;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + TRI_VERT);
    sh.fragmentShader = TRI_PARS + '\n' + sh.fragmentShader
      .replace('#include <map_fragment>', TRI_MAP)
      .replace('#include <roughnessmap_fragment>', TRI_ROUGH)
      .replace('#include <normal_fragment_maps>', TRI_NORMAL);
  };
  m.customProgramCacheKey = () => 'tri';
}
export const triplanar = applyTri;   // materials.js (kit de realismo v2) aplica o mesmo triplanar a materiais próprios

const cache = new Map();
export function mat(color, o = {}) {
  const k = color + JSON.stringify({ ...o, map: o.map ? o.map.uuid : null });
  if (!cache.has(k)) {
    const m = new THREE.MeshStandardMaterial({
      color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0.05, side: o.side ?? THREE.FrontSide,
      transparent: !!o.opacity, opacity: o.opacity ?? 1, emissive: o.emissive ?? 0x000000,
      emissiveIntensity: o.ei ?? 1, flatShading: !!o.flat, map: o.map ?? null,
    });
    m.clippingPlanes = [PLANES.real];
    if (o.tri) applyTri(m, o.tri, o);
    if (o.night) m.userData.night = o.night; // emissive que acende ao anoitecer
    cache.set(k, m);
  }
  return cache.get(k);
}
export const allMats = () => [...cache.values()];
export function realize(m) { m.clippingPlanes = [PLANES.real]; return m; }

const shade = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
export function box(w, h, d, m) { return shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)); }
export const cyl = (r1, r2, h, m, seg = 16) => shade(new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m));
export const lathe = (profile, m, seg = 20) => shade(new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), m));
export function extrude(pts, h, m, y0 = 0) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); return shade(new THREE.Mesh(g, m));
}
// loft: seções fechadas ao longo de x; cada seção = { x, pts: [[y, z], ...] }
export function loft(sections, m, capEnds = true) {
  const K = sections[0].pts.length, pos = [], idx = [];
  sections.forEach(s => s.pts.forEach(([y, z]) => pos.push(s.x, y, z)));
  for (let i = 0; i < sections.length - 1; i++) for (let k = 0; k < K; k++) {
    const a = i * K + k, b = i * K + (k + 1) % K, c = (i + 1) * K + k, d = (i + 1) * K + (k + 1) % K;
    idx.push(a, c, b, b, c, d);
  }
  if (capEnds) [0, sections.length - 1].forEach((i, e) => {
    const ring = sections[i].pts.map(([y, z]) => new THREE.Vector2(z, y)), tris = THREE.ShapeUtils.triangulateShape(ring, []);
    tris.forEach(([p, q, r]) => e ? idx.push(i * K + p, i * K + q, i * K + r) : idx.push(i * K + p, i * K + r, i * K + q));
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return shade(new THREE.Mesh(g, m));
}
export const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };
export const group = (...ch) => { const g = new THREE.Group(); ch.flat().forEach(c => c && g.add(c)); return g; };

// decalque de texto ou imagem (pintura no costado, nomes)
export function decal(text, w, h, o = {}) {
  const cv = document.createElement('canvas'), px = 512; cv.width = px; cv.height = Math.max(32, Math.round(px * h / w));
  const x = cv.getContext('2d');
  if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, cv.width, cv.height); }   // etiqueta com fundo
  x.fillStyle = o.color || '#ffffff';
  x.font = `${o.weight || 700} ${Math.round(cv.height * (o.size || 0.62))}px ${o.font || 'Montserrat, Inter, sans-serif'}`;
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, cv.width / 2, cv.height / 2 + 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = realize(new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: o.double ? THREE.DoubleSide : THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}
export function imageDecal(texture, w, h) {
  const m = realize(new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

export function shapeFrom(ring, holes = []) {
  const s = new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x - CX, y - CY)));
  holes.forEach(h => s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x - CX, y - CY)))));
  return s;
}
export function slab(shape, base, depth) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, base, 0);
  return g;
}
// UV planar em metros (para texturas que se repetem no chão)
export function planarUV(geom, scale = 1 / 20) {
  const p = geom.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[2 * i] = p.getX(i) * scale; uv[2 * i + 1] = p.getZ(i) * scale; }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geom;
}

// arestas de todas as malhas de um grupo, no espaço do grupo, como linhas grossas "wire"
export function edgesOf(root, material, threshold = 28) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), out = [], m4 = new THREE.Matrix4(), v = new THREE.Vector3();
  root.traverse(o => {
    if (!o.isMesh || o.userData.noEdges || o.geometry.type === 'PlaneGeometry') return;
    m4.multiplyMatrices(inv, o.matrixWorld);
    const eg = new THREE.EdgesGeometry(o.geometry, threshold), a = eg.attributes.position;
    if (o.isInstancedMesh) {
      const im = new THREE.Matrix4();
      for (let k = 0; k < o.count; k++) {
        o.getMatrixAt(k, im); const mm = m4.clone().multiply(im);
        for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(mm); out.push(v.x, v.y, v.z); }
      }
    } else {
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m4); out.push(v.x, v.y, v.z); }
    }
    eg.dispose();
  });
  if (!out.length) return null;
  const g = new LineSegmentsGeometry(); g.setPositions(out);
  const l = new LineSegments2(g, material); l.computeLineDistances?.(); l.frustumCulled = false;
  return l;
}
// linhas grossas a partir de uma lista plana de segmentos [x0,y0,z0,x1,y1,z1,...]
export function segLines(flat, material) {
  const g = new LineSegmentsGeometry(); g.setPositions(flat);
  const l = new LineSegments2(g, material); l.frustumCulled = false; return l;
}

// gerador determinístico (nada de Math.random sem semente)
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = t => Math.max(0, Math.min(1, t));
export const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const range = (t, a, b) => clamp01((t - a) / (b - a));
