// parts.js — peças de detalhe do kit de realismo v2 (spec v2 §5.1). Todas as malhas são fechadas (passam no
// portão de integridade: openEdges === 0) e não usam aleatoriedade.
//   roundedBox(w, h, d, r, mat)        caixa de quinas arredondadas, contorno exato w × h × d
//   bolts(n, r, ringR, mat)            n cabeças sextavadas num anel (InstancedMesh, count === n), no plano XZ
//   flange(r, thick, boltN, mat)       flange com furação: anel + parafusos, eixo Y
//   catenary(a, b, sag, r, mat, segs)  cabo pendurado entre a e b, flecha `sag` no meio; setSag(s) muda sem recriar;
//                                      setEnds(a, b, sag?) move os extremos (cabo preso a um navio que se move)
//   hoseAlong(points, r, mat)          mangueira suave passando pelos pontos, com pontas fechadas
//   sweep(n, profile, mat)             perfil fechado [[n, b], ...] (N = cima, B = lateral) varrido por um caminho de n pontos;
//                                      setPath(points) refaz a malha a cada quadro (barreira, saia, cabo); circle(r, k) = perfil redondo
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const shade = (m) => { m.castShadow = true; m.receiveShadow = true; m.userData.solid = true; return m; };

export function roundedBox(w, h, d, r, mat) {
  const rr = Math.max(1e-4, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  return shade(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, rr), mat));
}

// cabeça sextavada com arruela: prisma de 6 lados sobre disco fino (os dois fechados, unidos numa geometria)
function boltGeometry(r) {
  const head = new THREE.CylinderGeometry(r, r, r * 0.7, 6).translate(0, r * 0.35 + r * 0.12, 0);
  const washer = new THREE.CylinderGeometry(r * 1.35, r * 1.35, r * 0.12, 16).translate(0, r * 0.06, 0);
  return mergeClosed([washer, head]);
}
// junta geometrias fechadas numa só (cada parte continua fechada → o todo também)
function mergeClosed(list) {
  let n = 0; const pos = [], nor = [], idx = [];
  for (const g0 of list) {
    const g = g0.index ? g0 : g0.toNonIndexed();
    const p = g.attributes.position.array, q = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(q[i]); }
    const ix = g.index ? g.index.array : [...Array(p.length / 3).keys()];
    for (let i = 0; i < ix.length; i++) idx.push(ix[i] + n);
    n += p.length / 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx);
  return out;
}

export function bolts(n, r, ringR, mat) {
  const im = new THREE.InstancedMesh(boltGeometry(r), mat, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    q.setFromAxisAngle(y, -a + Math.PI / 6);
    m.compose(new THREE.Vector3(Math.cos(a) * ringR, 0, Math.sin(a) * ringR), q, s);
    im.setMatrixAt(i, m);
  }
  im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
  return shade(im);
}

export function flange(r, thick, boltN, mat) {
  const ri = r * 0.55, g = new THREE.Group();
  // anel por revolução de um perfil fechado (furo central, chanfro externo)
  const c = Math.min(thick * 0.25, (r - ri) * 0.15);
  const prof = [[ri, 0], [r - c, 0], [r, c], [r, thick - c], [r - c, thick], [ri, thick], [ri, 0]].map(([x, yy]) => new THREE.Vector2(x, yy));
  const ring = shade(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), mat)); g.add(ring);
  const b = bolts(boltN, Math.max(0.004, (r - ri) * 0.16), (r + ri) / 2, mat); b.position.y = thick; g.add(b);
  return g;
}

// ---- tubo fechado ao longo de uma polilinha (transporte paralelo do referencial; tampas nas duas pontas) ----
function tubeFrames(P) {
  const n = P.length, T = [], N = [], B = [];
  for (let i = 0; i < n; i++) T.push(P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize());
  const up = Math.abs(T[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  N[0] = up.clone().sub(T[0].clone().multiplyScalar(up.dot(T[0]))).normalize();
  for (let i = 1; i < n; i++) {
    const v = N[i - 1].clone().sub(T[i].clone().multiplyScalar(N[i - 1].dot(T[i])));
    N[i] = v.lengthSq() > 1e-12 ? v.normalize() : N[i - 1].clone();
  }
  for (let i = 0; i < n; i++) B[i] = T[i].clone().cross(N[i]).normalize();
  return { T, N, B };
}
function tubeGeometry(P, r, radial) {
  const n = P.length, g = new THREE.BufferGeometry();
  const pos = new Float32Array((n * radial + 2) * 3), idx = [];
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + (j + 1) % radial, c = (i + 1) * radial + j, d = (i + 1) * radial + (j + 1) % radial;
    idx.push(a, b, c, b, d, c);   // normal para fora: (b − a) × (c − a) = B × T = N
  }
  const s0 = n * radial, s1 = s0 + 1;   // centros das tampas
  for (let j = 0; j < radial; j++) { idx.push(s0, (j + 1) % radial, j); idx.push(s1, (n - 1) * radial + j, (n - 1) * radial + (j + 1) % radial); }   // tampas: −T no início, +T no fim
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  writeTube(g, P, r, radial);
  return g;
}
function writeTube(g, P, r, radial) {
  const n = P.length, pos = g.attributes.position.array, { N, B } = tubeFrames(P);
  for (let i = 0; i < n; i++) for (let j = 0; j < radial; j++) {
    const a = (j / radial) * Math.PI * 2, cs = Math.cos(a) * r, sn = Math.sin(a) * r, k = (i * radial + j) * 3;
    pos[k] = P[i].x + N[i].x * cs + B[i].x * sn; pos[k + 1] = P[i].y + N[i].y * cs + B[i].y * sn; pos[k + 2] = P[i].z + N[i].z * cs + B[i].z * sn;
  }
  const s0 = n * radial * 3; pos.set([P[0].x, P[0].y, P[0].z, P[n - 1].x, P[n - 1].y, P[n - 1].z], s0);
  g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
}

// curva de catenária normalizada no vão: g(0) = g(1) = 0, g(0,5) = 1 (forma de cosh, achatada como cabo real)
const CAT_K = 2.2;   // quanto maior, mais "pesado" no meio; 2,2 ≈ cabo de amarração com flecha de ~5% do vão
const catShape = (u) => { const c = Math.cosh(CAT_K * 0.5); return (c - Math.cosh(CAT_K * (u - 0.5))) / (c - 1); };
export function catenary(a, b, sag, r, mat, segs = 48) {
  const A = new THREE.Vector3(...(a.isVector3 ? a.toArray() : a)), Bv = new THREE.Vector3(...(b.isVector3 ? b.toArray() : b));
  const pts = (s) => Array.from({ length: segs + 1 }, (_, i) => { const u = i / segs; return A.clone().lerp(Bv, u).setY(A.y + (Bv.y - A.y) * u - s * catShape(u)); });
  const mesh = shade(new THREE.Mesh(tubeGeometry(pts(sag), r, 8), mat));
  mesh.userData.sag = sag;
  mesh.setSag = (s) => { if (s !== mesh.userData.sag) { writeTube(mesh.geometry, pts(s), r, 8); mesh.userData.sag = s; } return mesh; };
  mesh.setEnds = (a2, b2, s = mesh.userData.sag) => {
    A.set(...(a2.isVector3 ? a2.toArray() : a2)); Bv.set(...(b2.isVector3 ? b2.toArray() : b2));
    writeTube(mesh.geometry, pts(s), r, 8); mesh.userData.sag = s; return mesh;
  };
  mesh.pointAt = (u) => pts(mesh.userData.sag)[Math.round(u * segs)];
  return mesh;
}

export function hoseAlong(points, r, mat) {
  const V = points.map(p => p.isVector3 ? p.clone() : new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(V, false, 'centripetal');
  const len = curve.getLength(), n = Math.max(8, Math.ceil(len / Math.max(r * 2, 0.02)));
  return shade(new THREE.Mesh(tubeGeometry(curve.getSpacedPoints(Math.min(n, 400)), r, 10), mat));
}

// perfil redondo para sweep: k pontos no raio r
export const circle = (r, k = 8) => Array.from({ length: k }, (_, j) => [Math.cos(j / k * Math.PI * 2) * r, Math.sin(j / k * Math.PI * 2) * r]);
// perfil fechado varrido por um caminho de n pontos (referencial de transporte paralelo: num caminho quase horizontal N fica
// para cima e B na horizontal). Tampas em leque pelo centro do perfil (perfis convexos). setPath(points) reescreve tudo.
export function sweep(n, profile, mat) {
  const k = profile.length, area = profile.reduce((a, p, j) => { const q = profile[(j + 1) % k]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const prof = area >= 0 ? profile : [...profile].reverse();   // anti-horário no plano (N, B): normal para fora
  const cn = prof.reduce((a, p) => a + p[0], 0) / k, cb = prof.reduce((a, p) => a + p[1], 0) / k;
  const g = new THREE.BufferGeometry(), pos = new Float32Array((n * k + 2) * 3), idx = [];
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < k; j++) {
    const a = i * k + j, b = i * k + (j + 1) % k, c = (i + 1) * k + j, d = (i + 1) * k + (j + 1) % k;
    idx.push(a, b, c, b, d, c);
  }
  const s0 = n * k, s1 = s0 + 1;
  for (let j = 0; j < k; j++) { idx.push(s0, (j + 1) % k, j); idx.push(s1, (n - 1) * k + j, (n - 1) * k + (j + 1) % k); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const mesh = shade(new THREE.Mesh(g, mat));
  mesh.setPath = (points) => {
    const P = points.map(p => p.isVector3 ? p : new THREE.Vector3(...p)), { N, B } = tubeFrames(P);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const [u, v] = prof[j], o = (i * k + j) * 3;
      pos[o] = P[i].x + N[i].x * u + B[i].x * v; pos[o + 1] = P[i].y + N[i].y * u + B[i].y * v; pos[o + 2] = P[i].z + N[i].z * u + B[i].z * v;
    }
    const e0 = P[0], e1 = P[n - 1];
    pos.set([e0.x + N[0].x * cn + B[0].x * cb, e0.y + N[0].y * cn + B[0].y * cb, e0.z + N[0].z * cn + B[0].z * cb,
      e1.x + N[n - 1].x * cn + B[n - 1].x * cb, e1.y + N[n - 1].y * cn + B[n - 1].y * cb, e1.z + N[n - 1].z * cn + B[n - 1].z * cb], s0 * 3);
    g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
    return mesh;
  };
  return mesh;
}
