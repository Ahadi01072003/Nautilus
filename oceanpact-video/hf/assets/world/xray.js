// xray.js — corte de seção do Parcel dos Reis (spec v2 §7, 0:50–0:53, e o ato "Por dentro" até o 2.3).
// Um plano ciano transversal anda da proa para a popa (s.sweepX, eixo do navio: popa −49 → proa +44). No trecho já varrido
// (x local ≥ s.hullCut) a meia-casca próxima — bombordo, z local < 0, o lado do cais e das câmeras — se desfaz em linhas e o
// interior em corte aparece; a metade de lá continua real, com cor, luz e sombra. Cais, céu e água seguem em cena.
// Cada malha do navio vira três camadas que se completam sem se sobrepor:
//   • real   — materiais do navio clonados (o estaleiro usa os mesmos do kit) + plano A, "ainda não varrido" (x ≤ hullCut);
//   • longe  — cópia com os planos V, "varrido" (x ≥ hullCut), e L, "boreste" (z ≥ 0): o casco de lá, em dupla face para o
//              lado de dentro aparecer pelo corte;
//   • linhas — gêmeo com o material translúcido de bordas (fx.xrayMaterial) + planos V e P, "bombordo" (z ≤ 0), e as arestas
//              de desenho técnico; faixa ciano na frente da varredura.
// O interior (interior.js) leva só o plano V: entra com a varredura e nunca é cortado pela linha de centro.
// Os planos são escritos no espaço do navio e levados ao mundo pela matriz do navio a cada quadro (acompanham arfagem e balanço).
// Sem sombra no lado cortado (clipShadows): o sol da tarde, do lado do cais, entra nas salas. Tudo é função de s.
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { parcelDosReis, navLights } from './vessels.js';
import { interior } from './interior.js';
import { stateAt } from './director.js';

const XCOLOR = K.BRAND.neon;   // ciano da marca (#3fd0e0): contornos e varreduras
const OFF = 1e3;               // |hullCut| acima disto = corte fechado (nada varrido) ou aberto de ponta a ponta
const r3 = (v) => Math.round(v * 1000) / 1000;
const mats = (o) => Array.isArray(o.material) ? o.material : [o.material];

function cloneMat(src, planes, o = {}) {
  const m = src.clone();
  m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey;   // triplanar do kit
  m.userData = { ...src.userData };
  m.clippingPlanes = planes; m.clipShadows = true;
  if (o.side !== undefined) m.side = o.side;
  return m;
}

// o plano ciano: lâmina transversal com borda suave e retícula técnica; veste a seção do navio no x do plano (perfil abaixo)
function scanSheet() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
  const gv = x.createLinearGradient(0, 0, 0, 256); gv.addColorStop(0, 'rgba(255,255,255,0)'); gv.addColorStop(0.12, 'rgba(255,255,255,0.9)'); gv.addColorStop(0.88, 'rgba(255,255,255,1)'); gv.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gv; x.fillRect(0, 0, 128, 256);
  x.globalCompositeOperation = 'destination-in';
  const gh = x.createLinearGradient(0, 0, 128, 0); gh.addColorStop(0, 'rgba(0,0,0,0)'); gh.addColorStop(0.12, 'rgba(0,0,0,1)'); gh.addColorStop(0.88, 'rgba(0,0,0,1)'); gh.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gh; x.fillRect(0, 0, 128, 256);
  x.globalCompositeOperation = 'source-over'; x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 1;   // retícula técnica fina
  for (let i = 16; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); }
  for (let j = 16; j < 256; j += 16) { x.beginPath(); x.moveTo(0, j); x.lineTo(128, j); x.stroke(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(XCOLOR).multiplyScalar(1.4), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); mesh.renderOrder = 6; mesh.frustumCulled = false;   // escala = seção do navio no x do plano
  mesh.userData.noEdges = true; mesh.userData.open = true;   // lâmina de luz, não sólido
  return mesh;
}

export function xray(ship, { interior: inner = null } = {}) {
  // planos no espaço do navio (L*) e as cópias no mundo, que vão para os materiais
  const LA = new THREE.Plane(new THREE.Vector3(-1, 0, 0), OFF * 10), LV = new THREE.Plane(new THREE.Vector3(1, 0, 0), -OFF * 10);
  const LP = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), LL = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const A = LA.clone(), V = LV.clone(), Pn = LP.clone(), Lf = LL.clone();
  const innerRoot = inner ? (inner.root || inner.group) : null;
  // linhas: corpo translúcido discreto (só faces da frente: camadas aditivas somam rápido) + arestas de desenho técnico
  const XM = fx.xrayMaterial(XCOLOR, { edge: 3.0, body: 0.012 }); XM.clippingPlanes = [V, Pn]; XM.side = THREE.FrontSide;
  XM.uniforms.uBandW.value = 0.45; XM.uniforms.uColor.value.multiplyScalar(0.5); XM.uniforms.uMix.value = 0.45;
  const EM = K.wireMat(XCOLOR, 1.1, 0.55); EM.clippingPlanes = [V, Pn];
  const parentOfInner = innerRoot ? innerRoot.parent : null;
  if (parentOfInner) parentOfInner.remove(innerRoot);           // arestas só do navio (o interior tem o próprio desenho)
  const edges = K.edgesOf(ship, EM, 28); if (edges) { edges.userData.noEdges = true; edges.renderOrder = 3; ship.add(edges); }
  if (parentOfInner) parentOfInner.add(innerRoot);

  // ---- navio: cópias reais com A, cópias "longe" com V + L, gêmeos de linhas com V + P ----
  const map = new Map(), farMap = new Map(), shipMeshes = [], twins = [], fars = [];
  const meshes = [], skipped = [];
  // subárvores com userData.xraySkip (ex.: a cena de solda, sempre real) ficam fora do corte, sem gêmeo e sem cópia
  const skipOf = (o) => { for (let p = o; p && p !== ship; p = p.parent) if (p.userData.xraySkip) return true; return false; };
  ship.traverse(o => {
    if (innerRoot && (o === innerRoot)) return;
    let p = o.parent; while (p && p !== ship) { if (p === innerRoot) return; p = p.parent; }
    if (skipOf(o)) { if (o.isMesh) skipped.push(o); return; }
    const list = mats(o);
    if (o.isMesh && (o.visible || o.userData.noXrayTwin) && !o.userData.xrayTwin && !o.userData.xrayFar && list.length && list.every(m => m && m.isMeshStandardMaterial)) meshes.push(o);
  });
  const cl = (src) => { if (!map.has(src)) map.set(src, cloneMat(src, [...(src.clippingPlanes || []), A])); return map.get(src); };
  const cf = (src) => { if (!farMap.has(src)) farMap.set(src, cloneMat(src, [...(src.clippingPlanes || []), V, Lf], { side: THREE.DoubleSide })); return farMap.get(src); };
  const share = (dst, o) => { if (o.isInstancedMesh) { dst.instanceMatrix = o.instanceMatrix; dst.computeBoundingSphere(); } dst.frustumCulled = o.frustumCulled; };
  for (const o of meshes) {
    const src = o.material;
    o.material = Array.isArray(src) ? src.map(cl) : cl(src); shipMeshes.push(o);
    const fm = Array.isArray(src) ? src.map(cf) : cf(src);
    const far = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, fm, o.count) : new THREE.Mesh(o.geometry, fm);
    share(far, o); far.castShadow = o.castShadow; far.receiveShadow = o.receiveShadow; far.renderOrder = o.renderOrder;
    far.userData = { noEdges: true, xrayFar: true, open: true }; far.visible = false;   // casca cortada vista por dentro (dupla face): aberta de propósito; a geometria é a mesma da malha real, que o portão de integridade já confere
    o.add(far); fars.push(far);
    if (o.userData.noXrayTwin) continue;   // camadas finas sobre o casco (ferrugem, primer): o gêmeo do casco já desenha a forma
    const tw = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, XM, o.count) : new THREE.Mesh(o.geometry, XM);
    share(tw, o); tw.castShadow = tw.receiveShadow = false; tw.renderOrder = 3;
    tw.userData.noEdges = true; tw.userData.xrayTwin = true; if (o.userData.open) tw.userData.open = true;   /* gêmeo de decalque também é decalque */
    o.add(tw); twins.push(tw);
  }
  const clones = [...map.values(), ...farMap.values()];

  // perfil da seção em passos de 1 m no eixo do navio: topo e meia-boca pelos vértices das malhas (as malhas fundidas por
  // material cobrem o navio todo, a caixa delas não serve); instanciadas pela caixa de cada instância. O plano ciano veste a seção.
  const prof = new Map(), inv = new THREE.Matrix4(), bb = new THREE.Box3(), M4 = new THREE.Matrix4(), IM = new THREE.Matrix4(), pv = new THREE.Vector3();
  const bump = (x, y, az) => { const k = Math.round(x), c = prof.get(k) || { top: 0, hb: 0 }; if (y > c.top) c.top = y; if (az > c.hb) c.hb = az; prof.set(k, c); };
  ship.updateWorldMatrix(true, true); inv.copy(ship.matrixWorld).invert();
  for (const o of shipMeshes) {
    const pos = o.geometry?.attributes?.position; if (!o.visible || !pos) continue;
    M4.multiplyMatrices(inv, o.matrixWorld);
    if (o.isInstancedMesh) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, IM); bb.copy(o.geometry.boundingBox).applyMatrix4(IM).applyMatrix4(M4); for (let x = Math.floor(bb.min.x); x <= Math.ceil(bb.max.x); x++) bump(x, bb.max.y, Math.max(Math.abs(bb.min.z), Math.abs(bb.max.z))); }
      continue;
    }
    for (let i = 0; i < pos.count; i++) { pv.fromBufferAttribute(pos, i).applyMatrix4(M4); bump(pv.x, pv.y, Math.abs(pv.z)); }
  }
  const TOP_MAX = 24.8;   // heliponto e passadiço: mastro e antenas não esticam o plano para o céu
  const section = (x) => { let top = 0, hb = 0; for (let k = Math.floor(x) - 1; k <= Math.floor(x) + 1; k++) { const c = prof.get(k); if (c) { top = Math.max(top, c.top); hb = Math.max(hb, c.hb); } } return { top: Math.min(top, TOP_MAX), hb }; };

  // ---- interior: só o plano V (materiais de kit e compartilhados da biblioteca clonados; os únicos do interior recebem o plano) ----
  const kitMats = new Set(K.allMats()), imap = new Map(), innerDraw = [];
  if (innerRoot) innerRoot.traverse(o => {
    if (!(o.isMesh || o.isPoints || o.isSprite || o.isLine) || !o.material || Array.isArray(o.material)) return;
    const src = o.material;
    if (kitMats.has(src) || src.userData.shared) { if (!imap.has(src)) imap.set(src, cloneMat(src, [...(src.clippingPlanes || []), V])); o.material = imap.get(src); }
    else if (!(src.clippingPlanes || []).includes(V)) { src.clippingPlanes = [...(src.clippingPlanes || []), V]; src.clipShadows = true; }
    innerDraw.push(o);
  });

  const sheet = scanSheet(), group = new THREE.Group(); group.name = 'raioX'; group.add(sheet); sheet.userData.fx = true;   // plano de varredura: luz, fora do portão "nada do nada"
  const BELOW = -0.6, sc = new THREE.Vector3(), nW = new THREE.Vector3(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);   // abaixo da linha d'água a água esconde
  let last = {};
  // quem desenha um ponto local do navio (status e teste): real, longe, linhas, interior
  const keep = (planes, p) => planes.every(pl => pl.distanceToPoint(p) >= 0);
  const PROBE = { bowNear: [30, 2, -5], bowFar: [30, 2, 5], sternNear: [-30, 2, -5], sternFar: [-30, 2, 5] };
  const wp = new THREE.Vector3();
  function update(s) {
    const cut = s.hullCut ?? OFF * 10;
    LA.constant = cut; LV.constant = -cut;
    ship.updateWorldMatrix(true, false);
    const M = ship.matrixWorld;
    A.copy(LA).applyMatrix4(M); V.copy(LV).applyMatrix4(M); Pn.copy(LP).applyMatrix4(M); Lf.copy(LL).applyMatrix4(M);
    const on = cut < 60;   // algum trecho do navio já varrido
    XM.visible = on; if (edges) edges.visible = on;
    for (const f of fars) f.visible = on;
    for (const t of twins) t.visible = on;
    // a faixa ciano só com a frente sobre o casco (±49,3): some ao chegar a ±50,5, onde a varredura para (SECTION em director.js)
    const band = on ? K.smooth(K.clamp01((50.5 - Math.abs(cut)) / 3)) : 0;
    XM.uniforms.uBandN.value.copy(V.normal); XM.uniforms.uBandC.value = -V.constant; XM.uniforms.uBandK.value = band;
    // o plano ciano: sobre a frente, perpendicular ao eixo do navio, do tamanho da seção naquele x (some fora do casco)
    const sec = section(cut), h = sec.top - BELOW + 0.6;
    sc.set(cut, BELOW + h / 2, 0).applyMatrix4(M); sheet.position.copy(sc);
    nW.copy(V.normal); q.setFromUnitVectors(Z, nW); sheet.quaternion.copy(q);
    sheet.scale.set(2 * sec.hb + 0.8, h, 1);
    sheet.material.opacity = 0.22 * band; sheet.visible = band > 0.001 && sec.hb > 0.5;
    const dim = 0.2 * K.smooth(s.xray || 0);
    const regions = {};
    for (const [k, p] of Object.entries(PROBE)) {
      wp.set(...p).applyMatrix4(M);
      regions[k] = { real: keep([A], wp), far: keep([V, Lf], wp) && on, twin: keep([V, Pn], wp) && on, inner: !!innerRoot && keep([V], wp) && on };
    }
    last = { twinsVisible: on, realCut: r3(cut), band: r3(band), dim: r3(dim), regions, shipMeshes: shipMeshes.length, twins: twins.length,
      twinsNear: twins.filter(t => t.material.clippingPlanes.includes(Pn) && t.material.clippingPlanes.includes(V)).length,
      farCopies: fars.length, farWithPlanes: fars.filter(f => mats(f).every(m => m.clippingPlanes.includes(V) && m.clippingPlanes.includes(Lf))).length,
      shipWithPlane: shipMeshes.filter(o => mats(o).every(m => (m.clippingPlanes || []).includes(A))).length,
      multiMat: shipMeshes.filter(o => Array.isArray(o.material)).length,
      multiMatWithPlane: shipMeshes.filter(o => Array.isArray(o.material) && mats(o).every(m => (m.clippingPlanes || []).includes(A))).length,
      edgeSegments: edges ? edges.geometry.attributes.instanceStart.count : 0,
      edgesClipped: !!edges && EM.clippingPlanes.includes(V) && EM.clippingPlanes.includes(Pn) && !EM.clippingPlanes.includes(K.PLANES.wire),
      instanced: shipMeshes.filter(o => o.isInstancedMesh).length,
      instTwins: twins.filter(t => t.isInstancedMesh && t.instanceMatrix === t.parent.instanceMatrix).length,
      interiorDrawables: innerDraw.length,
      interiorWithSwept: innerDraw.filter(o => (o.material.clippingPlanes || []).includes(V) && (!o.material.isShaderMaterial || o.material.clipping)).length,
      interiorWithNear: innerDraw.filter(o => (o.material.clippingPlanes || []).includes(Pn)).length,
      nightClones: clones.filter(m => m.userData.night).length,
      noTwin: shipMeshes.filter(o => o.userData.noXrayTwin).length, skipMeshes: skipped.length,
      skipWithPlane: skipped.filter(o => mats(o).some(m => [A, V, Lf].some(pl => (m.clippingPlanes || []).includes(pl)))).length,
      skipTwins: skipped.filter(o => o.children.some(c => c.userData.xrayTwin || c.userData.xrayFar)).length };
  }
  update(stateAt(0));
  return {
    group, update, status: () => last, clones, planes: { ahead: A, swept: V, near: Pn, far: Lf, shipReal: A, shipXray: V },
    cloneOf: (m) => map.get(m) || imap.get(m) || m,
    farOf: (m) => farMap.get(m) || m,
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
  const keepG = new THREE.Group(); keepG.userData.xraySkip = true; keepG.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), K.mat(0xff6a1a, { rough: 0.5 }))); keepG.position.set(-40, 4, -8); ship.add(keepG);
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true; sun.position.set(60, 80, 40); group.add(sun, sun.target);
  const X = xray(ship, { interior: inner }); group.add(X.group);
  const navMesh = []; ship.traverse(o => { if (o.isMesh && navMats.some(m => X.cloneOf(m) === o.material || X.farOf(m) === o.material)) navMesh.push(o); });
  const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90;
  const renderer = new THREE.WebGLRenderer({ canvas }); renderer.localClippingEnabled = true; renderer.shadowMap.enabled = true;
  let shaderErrors = 0; renderer.debug.onShaderError = () => { shaderErrors++; };
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 2000); cam.position.set(-40, 30, 60); cam.lookAt(12, 6, 0);
  const update = (s) => { X.update(s); inner.update(s); };
  const status = () => {
    const parent = group.parent; scene.add(group); renderer.render(scene, cam); if (parent) parent.add(group);
    const clones = new Set(X.clones); let sharedOutside = 0;
    group.traverse(o => { if (o.isMesh && mats(o).some(m => clones.has(m))) { let p = o; while (p && p !== ship) p = p.parent; if (!p) sharedOutside++; } });
    return { ...X.status(), shaderErrors, foreignHasPlane: [X.planes.ahead, X.planes.swept].some(pl => (foreign.material.clippingPlanes || []).includes(pl)), sharedOutside,
      navMapped: navMats.every(m => X.cloneOf(m) !== m && X.farOf(m) !== m) && navMesh.length === 2 * navMats.length };
  };
  return { group, update, status, xray: X };
}
