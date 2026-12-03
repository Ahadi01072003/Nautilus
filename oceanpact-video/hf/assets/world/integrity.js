// integrity.js — portão de integridade 3D (spec v2 §5.3). Três verificações baratas, sem render:
//   openEdges(mesh)      arestas usadas por um só triângulo depois de soldar vértices (malha "solid" tem de dar 0)
//   checkTextures(root)  mapas sem imagem ou com imagem 0×0 (textura vazia = preto/branco no render)
//   overlaps(items, pairs) pares de objetos que não podem se cruzar (ex.: barreira × casco)
// Convenção: mesh.userData.solid = true → precisa ser fechada; mesh.userData.open = true → isenta (planos,
// decalques, água, cabos). Sem marca, a malha é tratada como sólida (a lista de exceções guarda as atuais).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function openEdges(mesh, tol = 1e-4) {
  const src = mesh.isBufferGeometry ? mesh : mesh.geometry;
  if (!src || !src.attributes.position) return 0;
  // soldar só pela posição: normais e UVs diferentes nas quinas não abrem a malha
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position.clone());
  if (src.index) g.setIndex(src.index.clone());
  g = mergeVertices(g, tol);
  const idx = g.index, n = idx.count;
  const count = new Map();
  for (let i = 0; i + 2 < n; i += 3) {
    const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
    if (a === b || b === c || a === c) continue;   // triângulo degenerado não conta
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      count.set(k, (count.get(k) || 0) + 1);
    }
  }
  let open = 0; for (const c of count.values()) if (c === 1) open++;
  g.dispose();
  return open;
}

const MAP_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'clearcoatNormalMap'];
const imageOk = (img) => {
  if (!img) return false;
  if (Array.isArray(img)) return img.length > 0 && img.every(imageOk);   // cubemap
  const w = img.width ?? img.videoWidth ?? 0, h = img.height ?? img.videoHeight ?? 0;
  return w > 0 && h > 0;
};
export function checkTextures(root) {
  const bad = [];
  root.traverse((o) => {
    if (!o.material) return;
    for (const m of [].concat(o.material)) {
      const label = `${o.name || o.type}/${m.name || m.type}`;
      for (const k of MAP_KEYS) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture && !imageOk(t.image)) bad.push(`${label}.${k}`); }
      if (m.uniforms) for (const [k, u] of Object.entries(m.uniforms)) {
        const t = u && u.value; if (t && t.isTexture && !t.isRenderTargetTexture && !imageOk(t.image)) bad.push(`${label}.${k}`);
      }
    }
  });
  return bad;
}

// sobreposição real (não só encostar): interseção com espessura > eps nos três eixos
export function overlaps(items, pairs, eps = 1e-3) {
  const by = new Map(items.map(i => [i.name, i.box]));
  const out = [];
  for (const [a, b] of pairs) {
    const A = by.get(a), B = by.get(b); if (!A || !B || A.isEmpty() || B.isEmpty()) continue;
    const I = A.clone().intersect(B);
    if (!I.isEmpty() && I.max.x - I.min.x > eps && I.max.y - I.min.y > eps && I.max.z - I.min.z > eps) out.push(`${a} × ${b}`);
  }
  return out;
}
