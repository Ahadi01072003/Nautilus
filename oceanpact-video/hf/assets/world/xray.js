// xray.js — modo raio-X do Parcel dos Reis (spec §6, conceito B: 0:36–1:09).
// Uma frente plana varre o navio (s.hullCut ao longo de s.sweepDir, coordenadas do mundo):
//   • lado "real" (d·p ≥ hullCut): os materiais do navio — cópias exclusivas, para não cortar o estaleiro que usa os mesmos
//     materiais de kit — com o plano shipReal; sem sombra no lado cortado (clipShadows), para o sol entrar no interior;
//   • lado "raio-X" (d·p ≤ hullCut): um gêmeo de cada malha do navio com o material translúcido de bordas (fx.xrayMaterial),
//     faixa neon na frente da varredura e o interior inteiro (interior.js), cortado pelo plano shipXray;
//   • o ambiente escurece (dim) para os sistemas internos lerem como num espaço escuro.
// Tudo é função de s (sem estado entre quadros).
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { parcelDosReis, navLights } from './vessels.js';
import { interior } from './interior.js';
import { stateAt } from './director.js';

const XCOLOR = 0x8fe9f5;   // ciano-gelo do raio-X (próximo do neon da marca, mais frio)
const r3 = (v) => Math.round(v * 1000) / 1000;
const mats = (o) => Array.isArray(o.material) ? o.material : [o.material];

function cloneMat(src, planes) {
  const m = src.clone();
  m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey;   // triplanar do kit
  m.userData = { ...src.userData };
  m.clippingPlanes = planes; m.clipShadows = true;
  return m;
}

// faixa de luz da varredura: lâmina vertical suave, perpendicular à direção da varredura
function scanSheet() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
  const gv = x.createLinearGradient(0, 0, 0, 256); gv.addColorStop(0, 'rgba(255,255,255,0)'); gv.addColorStop(0.25, 'rgba(255,255,255,0.8)'); gv.addColorStop(0.7, 'rgba(255,255,255,1)'); gv.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gv; x.fillRect(0, 0, 64, 256);
  x.globalCompositeOperation = 'destination-in';
  const gh = x.createLinearGradient(0, 0, 64, 0); gh.addColorStop(0, 'rgba(0,0,0,0)'); gh.addColorStop(0.2, 'rgba(0,0,0,1)'); gh.addColorStop(0.8, 'rgba(0,0,0,1)'); gh.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gh; x.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(XCOLOR).multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(30, 36), m); mesh.renderOrder = 6; mesh.userData.noEdges = true; mesh.frustumCulled = false;
  return mesh;
}

export function xray(ship, { interior: inner = null } = {}) {
  const shipReal = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);   // mantém d·p ≥ hullCut
  const shipXray = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1e4);   // mantém d·p ≤ hullCut
  const innerRoot = inner ? (inner.root || inner.group) : null;
  // corpo translúcido discreto (só faces da frente: camadas aditivas somam rápido) + arestas de desenho técnico em neon
  const XM = fx.xrayMaterial(XCOLOR, { edge: 3.0, body: 0.012 }); XM.clippingPlanes = [shipXray]; XM.side = THREE.FrontSide;
  XM.uniforms.uBandW.value = 0.45; XM.uniforms.uColor.value.multiplyScalar(0.45); XM.uniforms.uMix.value = 0.4;
  const EM = K.wireMat(XCOLOR, 1.1, 0.5); EM.clippingPlanes = [shipXray];
  const parentOfInner = innerRoot ? innerRoot.parent : null;
  if (parentOfInner) parentOfInner.remove(innerRoot);           // arestas só do navio (o interior tem o próprio desenho)
  const edges = K.edgesOf(ship, EM, 28); if (edges) { edges.userData.noEdges = true; edges.renderOrder = 3; ship.add(edges); }
  if (parentOfInner) parentOfInner.add(innerRoot);

  // ---- navio: cópias com shipReal + gêmeos raio-X ----
  const map = new Map(), shipMeshes = [], twins = [];
  const meshes = [], skipped = [];
  // subárvores com userData.xraySkip (ex.: a cena de solda, sempre real) ficam fora do corte e sem gêmeo
  const skipOf = (o) => { for (let p = o; p && p !== ship; p = p.parent) if (p.userData.xraySkip) return true; return false; };
  ship.traverse(o => {
    if (innerRoot && (o === innerRoot)) return;
    let p = o.parent; while (p && p !== ship) { if (p === innerRoot) return; p = p.parent; }
    if (skipOf(o)) { if (o.isMesh) skipped.push(o); return; }
    const list = Array.isArray(o.material) ? o.material : [o.material];
    if (o.isMesh && (o.visible || o.userData.noXrayTwin) && !o.userData.xrayTwin && list.length && list.every(m => m && m.isMeshStandardMaterial)) meshes.push(o);
  });
  const cl = (src) => { if (!map.has(src)) map.set(src, cloneMat(src, [...(src.clippingPlanes || []), shipReal])); return map.get(src); };
  for (const o of meshes) {
    o.material = Array.isArray(o.material) ? o.material.map(cl) : cl(o.material); shipMeshes.push(o);
    if (o.userData.noXrayTwin) continue;   // camadas finas sobre o casco (ferrugem, primer): o gêmeo do casco já desenha a forma
    const tw = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, XM, o.count) : new THREE.Mesh(o.geometry, XM);
    if (o.isInstancedMesh) { tw.instanceMatrix = o.instanceMatrix; tw.computeBoundingSphere(); }
    tw.castShadow = tw.receiveShadow = false; tw.renderOrder = 3; tw.frustumCulled = o.frustumCulled; tw.userData.noEdges = true; tw.userData.xrayTwin = true; if (o.userData.open) tw.userData.open = true;   /* gêmeo de decalque também é decalque */
    o.add(tw); twins.push(tw);
  }
  const clones = [...map.values()];

  // ---- interior: cortado pelo lado raio-X (materiais de kit e compartilhados da biblioteca clonados; os únicos do interior recebem o plano no lugar) ----
  const kitMats = new Set(K.allMats()), imap = new Map(), innerDraw = [];
  if (innerRoot) innerRoot.traverse(o => {
    if (!(o.isMesh || o.isPoints || o.isSprite || o.isLine) || !o.material || Array.isArray(o.material)) return;
    const src = o.material;
    if (kitMats.has(src) || src.userData.shared) { if (!imap.has(src)) imap.set(src, cloneMat(src, [...(src.clippingPlanes || []), shipXray])); o.material = imap.get(src); }
    else if (!(src.clippingPlanes || []).includes(shipXray)) { src.clippingPlanes = [...(src.clippingPlanes || []), shipXray]; src.clipShadows = true; }
    innerDraw.push(o);
  });

  const sheet = scanSheet(), group = new THREE.Group(); group.name = 'raioX'; group.add(sheet);
  const c = new THREE.Vector3(), dv = new THREE.Vector3();
  let last = {};
  function update(s) {
    const d = s.sweepDir || [0, 0, -1], cut = s.hullCut ?? -1e4;
    dv.set(d[0], d[1] || 0, d[2]).normalize();
    shipReal.normal.copy(dv); shipReal.constant = -cut;
    shipXray.normal.copy(dv).negate(); shipXray.constant = cut;
    const on = cut > -60;
    XM.visible = on; if (edges) edges.visible = on;
    const band = on ? K.smooth(K.clamp01((55 - Math.abs(cut)) / 6)) : 0;
    XM.uniforms.uBandN.value.copy(dv); XM.uniforms.uBandC.value = cut; XM.uniforms.uBandK.value = band;
    // lâmina de luz na frente: centro do navio projetado no plano da frente
    ship.getWorldPosition(c); c.y = 11;
    sheet.position.copy(c).addScaledVector(dv, cut - dv.dot(c));
    sheet.lookAt(sheet.position.clone().add(dv));
    sheet.material.opacity = 0.16 * band; sheet.visible = band > 0.001;
    const dim = K.smooth(s.xray || 0);
    last = { twinsVisible: on, realCut: r3(cut), band: r3(band), dim: r3(dim), shipMeshes: shipMeshes.length, twins: twins.length,
      shipWithPlane: shipMeshes.filter(o => mats(o).every(m => (m.clippingPlanes || []).includes(shipReal))).length,
      multiMat: shipMeshes.filter(o => Array.isArray(o.material)).length,
      multiMatWithPlane: shipMeshes.filter(o => Array.isArray(o.material) && mats(o).every(m => (m.clippingPlanes || []).includes(shipReal))).length,
      edgeSegments: edges ? edges.geometry.attributes.instanceStart.count : 0, edgesClipped: !!edges && EM.clippingPlanes.includes(shipXray) && !EM.clippingPlanes.includes(K.PLANES.wire),
      instanced: shipMeshes.filter(o => o.isInstancedMesh).length,
      instTwins: twins.filter(t => t.isInstancedMesh && t.instanceMatrix === t.parent.instanceMatrix).length,
      interiorDrawables: innerDraw.length,
      interiorWithXray: innerDraw.filter(o => (o.material.clippingPlanes || []).includes(shipXray) && (!o.material.isShaderMaterial || o.material.clipping)).length,
      nightClones: clones.filter(m => m.userData.night).length,
      noTwin: shipMeshes.filter(o => o.userData.noXrayTwin).length, skipMeshes: skipped.length,
      skipWithPlane: skipped.filter(o => mats(o).some(m => (m.clippingPlanes || []).includes(shipReal))).length,
      skipTwins: skipped.filter(o => o.children.some(c => c.userData.xrayTwin)).length };
  }
  update(stateAt(0));
  return {
    group, update, status: () => last, clones, planes: { shipReal, shipXray },
    cloneOf: (m) => map.get(m) || imap.get(m) || m,
    get dim() { return last.dim; },
  };
}

// Sonda de teste (tools/test_xray_world.cjs): Parcel + interior + objeto "de fora" com o mesmo material de kit do casco.
// Renderiza num contexto próprio a cada status() para pegar erros de compilação dos shaders com os planos ativos.
export function xrayDemo(tex = {}) {
  const group = new THREE.Group();
  const ship = parcelDosReis(tex); ship.position.set(12, 0, 0); ship.rotation.y = Math.PI / 2; group.add(ship);
  const navMats = navLights(ship, 33, 19.4, 10.8, [26, 30.2, 0]);
  const inner = interior(tex, { ship });
  let hullMat = null; ship.traverse(o => { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!hullMat && o.isMesh && o.visible && K.allMats().includes(m)) hullMat = m; });
  const foreign = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), hullMat); foreign.position.set(-20, 3, 0); group.add(foreign);
  const keep = new THREE.Group(); keep.userData.xraySkip = true; keep.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), K.mat(0xff6a1a, { rough: 0.5 }))); keep.position.set(-40, 4, -8); ship.add(keep);
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true; sun.position.set(60, 80, 40); group.add(sun, sun.target);
  const X = xray(ship, { interior: inner }); group.add(X.group);
  const navMesh = []; ship.traverse(o => { if (o.isMesh && navMats.some(m => X.cloneOf(m) === o.material)) navMesh.push(o); });
  const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90;
  const renderer = new THREE.WebGLRenderer({ canvas }); renderer.localClippingEnabled = true; renderer.shadowMap.enabled = true;
  let shaderErrors = 0; renderer.debug.onShaderError = () => { shaderErrors++; };
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 2000); cam.position.set(-40, 30, 60); cam.lookAt(12, 6, 0);
  const update = (s) => { X.update(s); inner.update(s); };
  const status = () => {
    const parent = group.parent; scene.add(group); renderer.render(scene, cam); if (parent) parent.add(group);
    const clones = new Set(X.clones); let sharedOutside = 0;
    group.traverse(o => { if (o.isMesh && mats(o).some(m => clones.has(m))) { let p = o; while (p && p !== ship) p = p.parent; if (!p) sharedOutside++; } });
    return { ...X.status(), shaderErrors, foreignHasPlane: (foreign.material.clippingPlanes || []).includes(X.planes.shipReal), sharedOutside,
      navMapped: navMats.every(m => X.cloneOf(m) !== m) && navMesh.length === navMats.length };
  };
  return { group, update, status, xray: X };
}
