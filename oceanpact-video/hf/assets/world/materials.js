// materials.js — biblioteca de materiais PBR do kit de realismo v2 (spec v2 §5.1).
// lib(tex) devolve oito fábricas; cada material tem:
//   • variação de rugosidade por ruído de valor em coordenada de mundo (nada de superfície "plástica" uniforme);
//   • desgaste de borda: onde a curvatura da malha é alta (chanfros de roundedBox, bordas de lathe) a cor clareia
//     para a do metal por baixo e a rugosidade sobe — curvatura = |dN| / |dP| na tela, sem mapa extra;
//   • textura triplanar do kit (kit.js › TRI) quando o projeto a carregou (tex = nomes de TRI ou objeto vazio).
// Determinístico (sem aleatório). Materiais em cache por chave: a mesma chamada devolve o mesmo material.
import * as THREE from 'three';
import * as K from './kit.js';

const WEAR_VERT_PARS = 'varying vec3 vWP;';
const WEAR_VERT = `
  vec4 wwP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wwP = instanceMatrix * wwP;
  #endif
  vWP = (modelMatrix * wwP).xyz;`;
const WEAR_FRAG_PARS = `
  varying vec3 vWP;
  uniform float wRough0; uniform float wRough1; uniform float wFreq; uniform float wEdge; uniform vec3 wEdgeColor; uniform float wTint;
  float wHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float wNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float wFbm(vec3 p) { return 0.55 * wNoise(p) + 0.3 * wNoise(p * 2.13 + 7.1) + 0.15 * wNoise(p * 4.37 + 3.3); }`;
const WEAR_FRAG = `
  {
    float wn = wFbm(vWP * wFreq);
    roughnessFactor = clamp(roughnessFactor * mix(wRough0, wRough1, wn), 0.03, 1.0);
    diffuseColor.rgb *= 1.0 + wTint * (wn - 0.5);
    vec3 wN = normalize(vNormal);
    float curv = length(fwidth(wN)) / max(length(fwidth(vViewPosition)), 1e-4);
    float edge = wEdge * smoothstep(9.0, 40.0, curv) * smoothstep(0.35, 0.65, wNoise(vWP * wFreq * 6.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, wEdgeColor, edge);
    roughnessFactor = mix(roughnessFactor, min(1.0, roughnessFactor + 0.25), edge);
  }
  #include <emissivemap_fragment>`;

// encadeia o desgaste depois do que já houver (triplanar do kit)
function wear(m, o) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.call(m) ?? '';
  const U = {
    wRough0: { value: o.rough?.[0] ?? 0.85 }, wRough1: { value: o.rough?.[1] ?? 1.15 }, wFreq: { value: o.freq ?? 1.6 },
    wEdge: { value: o.edge ?? 0 }, wEdgeColor: { value: new THREE.Color(o.edgeColor ?? 0x9a9c9e) }, wTint: { value: o.tint ?? 0.12 },
  };
  m.userData.wear = U;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = WEAR_VERT_PARS + '\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + WEAR_VERT);
    sh.fragmentShader = WEAR_FRAG_PARS + '\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', WEAR_FRAG);
  };
  m.customProgramCacheKey = () => 'wear|' + prevKey;
  m.clippingPlanes = [K.PLANES.real];
  return m;
}

export function lib(tex = {}) {
  const cache = new Map();
  // userData.shared: o material é reaproveitado por várias malhas — quem precisar mudá-lo (raio-X) clona em vez de alterar no lugar
  const get = (k, make) => { if (!cache.has(k)) { const m = make(); m.name = k; m.userData.shared = true; cache.set(k, m); } return cache.get(k); };
  const tri = (m, name, o) => { m.userData.triStrength = { aS: o.aS, nS: o.nS, rS: o.rS }; if (K.TRI[name]) K.triplanar(m, name, o); return m; };
  const std = (p) => new THREE.MeshStandardMaterial(p);
  const hex = (c) => (typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c) >>> 0;
  return {
    // tinta industrial: semibrilho, ruído leve, borda gasta mostrando o primer/aço. w escala a textura triplanar (cor, relevo
    // e rugosidade): em cores claras e vivas (amarelo de máquina) a textura de chapa pintada vira listras — máquinas usam w ≈ 0,35
    paint: (c = 0x1f5f7a, w = 1) => get(`paint:${hex(c).toString(16)}${w === 1 ? '' : `:${w}`}`, () => wear(tri(std({ color: hex(c), roughness: 0.46, metalness: 0.06 }), 'painted', { aS: 0.22 * w, nS: 0.45 * w, rS: 0.4 * w }), { rough: [0.75, 1.3], freq: 1.4, edge: 0.55, edgeColor: 0x8d8f8c, tint: 0.08 })),
    // aço galvanizado: cinza metálico fosco, manchas de zinco
    galv: () => get('galv', () => wear(tri(std({ color: 0xa7acaf, roughness: 0.42, metalness: 0.85 }), 'sheet', { aS: 0.25, nS: 0.35, rS: 0.5 }), { rough: [0.65, 1.45], freq: 2.4, tint: 0.16, edge: 0.2, edgeColor: 0xc9ccce })),
    // inox escovado: claro, rugosidade baixa com veios
    inox: () => get('inox', () => wear(std({ color: 0xc9cdd1, roughness: 0.24, metalness: 1.0 }), { rough: [0.7, 1.4], freq: 6.0, tint: 0.05 })),
    // borracha: escura, muito fosca
    rubber: () => get('rubber', () => wear(std({ color: 0x1b1c1e, roughness: 0.86, metalness: 0 }), { rough: [0.92, 1.08], freq: 3.0, tint: 0.1 })),
    // PEAD (lixeiras, bombonas): plástico tingido na massa, borda esbranquiçada pelo uso
    hdpe: (c = 0x2a6fb5) => get(`hdpe:${hex(c).toString(16)}`, () => wear(std({ color: hex(c), roughness: 0.5, metalness: 0 }), { rough: [0.8, 1.25], freq: 1.8, tint: 0.07, edge: 0.35, edgeColor: new THREE.Color(hex(c)).lerp(new THREE.Color(0xe8e8e2), 0.45).getHex() })),
    // vidro: transparente, reflexo do HDRI
    glass: () => get('glass', () => { const m = new THREE.MeshPhysicalMaterial({ color: 0xbfd6dc, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, envMapIntensity: 1.3, clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false }); return wear(m, { rough: [0.9, 1.1], freq: 4, tint: 0 }); }),
    // concreto: triplanar do kit, sem desgaste de borda (a quina já é áspera)
    concrete: () => get('concrete', () => wear(tri(std({ color: 0x9b978d, roughness: 0.9, metalness: 0 }), 'concrete', { aS: 0.7, nS: 1.0, rS: 0.6 }), { rough: [0.9, 1.1], freq: 0.6, tint: 0.14 })),
    // lona (coberturas, barreira de contenção): tecido fosco com brilho de fibra
    canvas: (c = 0xd9c25a) => get(`canvas:${hex(c).toString(16)}`, () => { const m = new THREE.MeshPhysicalMaterial({ color: hex(c), roughness: 0.92, metalness: 0, sheen: 0.3, sheenRoughness: 0.75, sheenColor: new THREE.Color(hex(c)).lerp(new THREE.Color(0xffffff), 0.35) }); return wear(m, { rough: [0.95, 1.05], freq: 5, tint: 0.1 }); }),
  };
}
