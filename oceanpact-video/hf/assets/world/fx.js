// fx.js — efeitos reutilizáveis. Cada função devolve { group, update(u, t), set({u, t}) }:
//   u = intensidade 0..1 (vem do diretor: svc, safety, flows…), t = tempo do filme em segundos.
// Nada guarda estado entre quadros: partículas são função pura de (t, semente), então o mesmo t
// gera o mesmo quadro em qualquer worker do render paralelo.
import * as THREE from 'three';
import * as K from './kit.js';

const TAU = Math.PI * 2;
const fract = (x) => x - Math.floor(x);
const hash = (n) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);   // ruído determinístico por índice
const hot = (hex, k) => new THREE.Color(hex).multiplyScalar(k);         // cor HDR (> 1) para o bloom
const wrap = (fx) => ({ ...fx, set: ({ u = 1, t = 0 } = {}) => { fx.update(u, t); fx.group.traverse(o => { if (o.geometry) { o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); } }); } });

// ---------- partículas suaves (pontos com tamanho e alfa por vértice; disco suave ou anel de bolha) ----------
// O tamanho é em metros: o mundo chama setPointScale(alturaDoViewport / (2·tan(fov/2))) a cada quadro.
const POINT_MATS = [];
// efeito de luz/partícula: fora do portão "nada do nada" (tools/gradual_scan.cjs), que acompanha só malhas sólidas
const fxGroup = () => { const g = new THREE.Group(); g.userData.fx = true; return g; };
// luz aditiva que não escreve profundidade também não pode entrar no passe de normais do GTAO (main.js), que só
// esconde pontos e linhas: lá ela vira superfície opaca e a oclusão desenha uma parede preta. isLine2 só é lido pelos
// passes de pós (mesmo truque do noAO do response.js). lightInAO(root) conta as que ainda faltam (0 = tudo certo).
const isLight = (o) => o.isMesh && !o.isLine2 && [].concat(o.material).some(m => m && m.blending === THREE.AdditiveBlending && m.depthWrite === false);
export function outOfAO(root) { root.traverse(o => { if (isLight(o)) o.isLine2 = true; }); return root; }
export function lightInAO(root) { let n = 0; root.traverse(o => { if (isLight(o)) n++; }); return n; }
export function setPointScale(px) { for (const m of POINT_MATS) m.uniforms.uScale.value = px; }
// materiais de pontos de outros módulos (ex.: partículas do subaquático) recebem a mesma escala em metros
export function trackPoints(m) { POINT_MATS.push(m); return m; }
function softPoints(n, color, { additive = true, ring = 0 } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color }, uRing: { value: ring }, uScale: { value: 1484 } },
    vertexShader: `#include <common>
      #include <clipping_planes_pars_vertex>
      attribute float aSize; attribute float aAlpha; varying float vA; uniform float uScale;
      void main(){ vA = aAlpha; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * uScale / max(0.1, -mvPosition.z);
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <clipping_planes_pars_fragment>
      uniform vec3 uColor; uniform float uRing; varying float vA;
      void main(){
        #include <clipping_planes_fragment>
        vec2 c = gl_PointCoord * 2.0 - 1.0; float r = dot(c, c); if (r > 1.0) discard;
        float disc = 1.0 - smoothstep(0.2, 1.0, r);
        float rim = smoothstep(0.55, 0.9, r) * (1.0 - smoothstep(0.9, 1.0, r)) + 0.5 * smoothstep(0.0, 0.08, 0.08 - length(c - vec2(-0.35, 0.35)));
        float a = mix(disc, rim + 0.08, uRing) * vA; gl_FragColor = vec4(uColor, a); }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false, clipping: true,
  });
  POINT_MATS.push(m);
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5;
  return p;
}

// pontos suaves para outros módulos (ex.: partículas magnéticas do 5.1): posição, aSize (m) e aAlpha por vértice
export const glowPoints = (n, color, opts) => softPoints(n, color, opts);

// ---------- faíscas de solda/esmeril: cabeças brilhantes com rastro, gravidade e um quique no piso ----------
export function sparks({ seed = 1, rate = 1, color = 0xff6a1a, origin = [0, 1, 0], floorY = 0, count = 140, speed = 5, cone = 0.9, dir = [0, 1, 0], light = true } = {}) {
  const R = K.rng(seed), P = [];
  const d = new THREE.Vector3(...dir).normalize(), a1 = new THREE.Vector3(1, 0, 0); if (Math.abs(d.x) > 0.9) a1.set(0, 0, 1);
  const b1 = new THREE.Vector3().crossVectors(d, a1).normalize(), b2 = new THREE.Vector3().crossVectors(d, b1);
  for (let i = 0; i < count; i++) {
    const th = R() * TAU, ph = Math.acos(1 - R() * (1 - Math.cos(cone))), s = speed * (0.45 + 0.9 * R());
    const v = d.clone().multiplyScalar(Math.cos(ph)).addScaledVector(b1, Math.sin(ph) * Math.cos(th)).addScaledVector(b2, Math.sin(ph) * Math.sin(th)).multiplyScalar(s);
    P.push({ v, life: 0.35 + 0.75 * R(), period: 0.6 + 0.9 * R(), phase: R() * 10, hue: R() });
  }
  const group = fxGroup(), o = new THREE.Vector3(...origin), G = 9.81;
  const heads = softPoints(count, hot(0xffb468, 3.2)); group.add(heads);
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
  tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
  const trails = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  trails.frustumCulled = false; trails.renderOrder = 5; group.add(trails);
  const glow = glowSprite(color, 0.9); glow.group.position.copy(o); group.add(glow.group);
  const arc = light ? new THREE.PointLight(0xffb070, 0, 14, 2) : null; if (arc) { arc.position.copy(o); group.add(arc); }
  const c0 = hot(color, 2.6), c1 = hot(0xffd28a, 4.5);
  // posição no instante a depois do nascimento (com um quique amortecido)
  const posAt = (p, a, out) => {
    const y0 = o.y - floorY, vy = p.v.y, disc = vy * vy + 2 * G * y0, tI = (vy + Math.sqrt(Math.max(0, disc))) / G;
    if (a < tI) return out.set(o.x + p.v.x * a, o.y + vy * a - 0.5 * G * a * a, o.z + p.v.z * a);
    const vb = 0.32 * G * tI - 0.32 * vy, ab = a - tI, hx = p.v.x * (tI + 0.45 * ab), hz = p.v.z * (tI + 0.45 * ab);
    return out.set(o.x + hx, floorY + Math.max(0, vb * ab - 0.5 * G * ab * ab), o.z + hz);
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  const update = (u, t) => {
    const hp = heads.geometry.attributes.position.array, hs = heads.geometry.attributes.aSize.array, ha = heads.geometry.attributes.aAlpha.array;
    const tp = tg.attributes.position.array, tc = tg.attributes.color.array;
    P.forEach((p, i) => {
      const age = fract((t * rate + p.phase) / p.period) * p.period, alive = u > hash(i + seed) * 0.999 && age < p.life;
      const k = alive ? 1 - age / p.life : 0;
      posAt(p, age, A); posAt(p, Math.max(0, age - 0.045), B);
      hp.set([A.x, A.y, A.z], i * 3); hs[i] = 0.035 * (0.5 + k); ha[i] = k;
      tp.set([A.x, A.y, A.z, B.x, B.y, B.z], i * 6);
      const c = c0.clone().lerp(c1, k * (0.6 + 0.4 * p.hue)).multiplyScalar(k);
      tc.set([c.r, c.g, c.b, c.r * 0.25, c.g * 0.2, c.b * 0.15], i * 6);
    });
    heads.geometry.attributes.position.needsUpdate = heads.geometry.attributes.aSize.needsUpdate = heads.geometry.attributes.aAlpha.needsUpdate = true;
    tg.attributes.position.needsUpdate = tg.attributes.color.needsUpdate = true;
    const flick = 0.55 + 0.45 * hash(Math.floor(t * 24) + seed);      // o arco pisca a 24 Hz, igual em todo worker
    glow.update(u * flick, t); if (arc) arc.intensity = 60 * u * flick;
    group.visible = u > 0.001;
  };
  update(0, 0);
  return wrap({ group, update });
}

// ---------- névoa de tinta: cone de gotículas que se abre e some (pistola airless) ----------
// fan = [lateral, vertical]: escala do espalhamento nos dois eixos da seção (leque plano da pistola airless: [0.2, 1])
export function paintMist({ seed = 2, origin = [0, 0, 0], dir = [1, 0, 0], color = 0xdfe7ea, count = 260, length = 1.6, spread = 0.5, fan = [1, 1], alpha = 0.42 } = {}) {
  const R = K.rng(seed), P = [];
  for (let i = 0; i < count; i++) P.push({ phase: R(), life: 0.5 + 0.5 * R(), j: [R() * 2 - 1, R() * 2 - 1], drift: R() });
  const group = fxGroup(), pts = softPoints(count, new THREE.Color(color).multiplyScalar(0.9), { additive: false }); group.add(pts);
  const o = new THREE.Vector3(...origin), d = new THREE.Vector3(...dir).normalize();
  const s1 = new THREE.Vector3(0, 1, 0).cross(d); if (s1.lengthSq() < 1e-4) s1.set(1, 0, 0); s1.normalize(); const s2 = new THREE.Vector3().crossVectors(d, s1);
  const update = (u, t) => {
    const pp = pts.geometry.attributes.position.array, ps = pts.geometry.attributes.aSize.array, pa = pts.geometry.attributes.aAlpha.array;
    P.forEach((p, i) => {
      const a = fract(t * 2.2 / p.life + p.phase), r = a * spread * length;
      const q = o.clone().addScaledVector(d, a * length).addScaledVector(s1, p.j[0] * r * fan[0]).addScaledVector(s2, p.j[1] * r * fan[1]).add(new THREE.Vector3(0, -0.15 * a * a * p.drift, 0));
      pp.set([q.x, q.y, q.z], i * 3); ps[i] = (0.02 + 0.09 * a) * Math.min(1, 0.4 + 0.6 * Math.max(fan[0], fan[1])); pa[i] = u * alpha * Math.sin(Math.PI * Math.min(1, a * 1.2));
    });
    pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.aSize.needsUpdate = pts.geometry.attributes.aAlpha.needsUpdate = true;
    group.visible = u > 0.001;
  };
  update(0, 0);
  return wrap({ group, update });
}

// ---------- poeira do jateamento: nuvens que nascem no ponto de impacto do bico no instante da emissão ----------
// Sem estado, como a fumaça: a nuvem id nasce em te = id/rate, na posição originAt(te), só se emit(te); depois rola para
// fora do costado (dir), cai devagar e cresce. Parar o jato para a emissão; as nuvens soltas seguem até sumir.
export function dust({ seed = 9, originAt = () => [0, 0, 0], emit = () => true, dir = [-1, 0, 0], speed = 1.6, fall = 0.35, rate = 18, life = 2.6,
  size0 = 0.08, size1 = 0.9, color = 0x8a7f72, alpha = 0.5 } = {}) {
  const N = Math.ceil(life * rate), group = fxGroup(), pts = softPoints(N * 2, new THREE.Color(color), { additive: false }); group.add(pts);
  const d = new THREE.Vector3(...dir).normalize();
  const update = (u, t) => {
    const pp = pts.geometry.attributes.position.array, ps = pts.geometry.attributes.aSize.array, pa = pts.geometry.attributes.aAlpha.array;
    const n0 = Math.floor(t * rate);
    for (let k = 0; k < N; k++) for (let j = 0; j < 2; j++) {
      const i = k * 2 + j, id = n0 - k, te = id / rate, age = t - te, h = hash(id * 17.3 + j * 5.1 + seed), h2 = hash(id * 3.7 + j * 11.9 + seed * 2);
      const on = age >= 0 && age < life && emit(te), o = on ? originAt(te) : [0, -100, 0];
      const slow = 1 - Math.exp(-age * 2.2), k1 = age / life;
      const x = o[0] + d.x * speed * slow / 2.2 + (h - 0.5) * 0.5 * slow, z = o[2] + d.z * speed * slow / 2.2 + (h2 - 0.5) * 1.1 * slow;
      const y = o[1] + (h2 - 0.5) * 0.35 * slow - fall * age * age * 0.5;
      pp.set([x, y, z], i * 3);
      ps[i] = (size0 + (size1 - size0) * Math.sqrt(Math.max(0, k1))) * (0.7 + 0.6 * h);
      pa[i] = on ? alpha * u * Math.pow(1 - k1, 1.4) * K.smooth(age / 0.12) * (0.6 + 0.4 * h2) : 0;
    }
    pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.aSize.needsUpdate = pts.geometry.attributes.aAlpha.needsUpdate = true;
    group.visible = u > 0.001;
  };
  update(0, 0);
  return wrap({ group, update });
}

// ---------- bolhas: sobem oscilando, crescem com a queda de pressão e somem na superfície (y = 0) ----------
export function bubbles({ seed = 3, origin = [0, -5, 0], count = 90, rise = 1.1, wobble = 0.12, surfaceY = 0, rate = 1 } = {}) {
  const R = K.rng(seed), P = [];
  for (let i = 0; i < count; i++) P.push({ phase: R() * 20, sp: rise * (0.7 + 0.6 * R()), f: 2 + 3 * R(), r0: 0.012 + 0.03 * R(), off: [R() - 0.5, R() - 0.5] });
  const group = fxGroup(), pts = softPoints(count, hot(0xcfefff, 1.6), { additive: true, ring: 1 }); group.add(pts);
  const o = new THREE.Vector3(...origin), H = Math.max(0.5, surfaceY - o.y);
  const update = (u, t) => {
    const pp = pts.geometry.attributes.position.array, ps = pts.geometry.attributes.aSize.array, pa = pts.geometry.attributes.aAlpha.array;
    P.forEach((p, i) => {
      const life = H / p.sp, a = fract((t * rate + p.phase) / life) * life, y = o.y + p.sp * a;
      const x = o.x + p.off[0] * 0.25 + wobble * Math.sin(p.f * a + i), z = o.z + p.off[1] * 0.25 + wobble * Math.cos(p.f * 1.3 * a + i);
      const on = u > hash(i * 7 + seed) * 0.999 && y < surfaceY - 0.04;
      pp.set([x, y, z], i * 3); ps[i] = p.r0 * (1 + 0.7 * (a / life)); pa[i] = on ? 0.9 : 0;
    });
    pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.aSize.needsUpdate = pts.geometry.attributes.aAlpha.needsUpdate = true;
    group.visible = u > 0.001;
  };
  update(0, 0);
  return wrap({ group, update });
}

// ---------- fumaça de escapamento: baforadas cinza que sobem, crescem e derivam com o vento ----------
// Cada baforada nasce num instante te = (n − k)/rate; emit(te) diz se o motor estava ligado então (sem estado:
// desligar o motor para a emissão, e as baforadas já soltas seguem subindo até sumir).
export function smoke({ seed = 5, origins = [[0, 0, 0]], dir = [-1, 0.4, 0], speed = 2.2, rise = 1.4, drift = [0, 0, 1.2], rate = 4, life = 7,
  size0 = 0.7, size1 = 6, color = 0x5d5a56, alpha = 0.55, emit = () => true } = {}) {
  const N = Math.ceil(life * rate), n = origins.length * N;
  const group = fxGroup(), pts = softPoints(n, new THREE.Color(color), { additive: false }); group.add(pts);
  const d = new THREE.Vector3(...dir).normalize();
  const update = (u, t) => {
    const pp = pts.geometry.attributes.position.array, ps = pts.geometry.attributes.aSize.array, pa = pts.geometry.attributes.aAlpha.array;
    const n0 = Math.floor(t * rate);
    origins.forEach((o, oi) => {
      for (let k = 0; k < N; k++) {
        const i = oi * N + k, id = n0 - k, te = id / rate, age = t - te, h = hash(id * 13.1 + oi * 7.7 + seed);
        const slow = 1 - Math.exp(-age * 1.3);                                     // a saída perde velocidade no ar
        const sw = 0.6 * Math.sin(age * 1.7 + h * 6.28) * age / life;              // turbulência
        const x = o[0] + d.x * speed * slow / 1.3 + drift[0] * age + sw;
        const y = o[1] + d.y * speed * slow / 1.3 + rise * age;
        const z = o[2] + d.z * speed * slow / 1.3 + drift[2] * age + 0.6 * Math.cos(age * 1.3 + h * 9) * age / life;
        const k1 = age / life, on = age >= 0 && k1 < 1 && emit(te);
        pp.set([x, y, z], i * 3);
        ps[i] = (size0 + (size1 - size0) * Math.sqrt(Math.max(0, k1))) * (0.8 + 0.4 * h);
        pa[i] = on ? alpha * u * Math.pow(1 - k1, 1.6) * K.smooth(age / 0.35) * (0.7 + 0.3 * h) : 0;
      }
    });
    pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.aSize.needsUpdate = pts.geometry.attributes.aAlpha.needsUpdate = true;
    group.visible = u > 0.001;
  };
  update(0, 0);
  return wrap({ group, update });
}

// ---------- corrente de partículas ao longo de uma curva (ar em dutos, fluido em corte): sem estado ----------
// Cada partícula tem fase fixa (semente) e anda com velocidade constante; espalhamento radial fixo em torno da curva.
export function stream(points, { seed = 7, color = 0xe8f6ff, count = 120, speed = 2.4, spread = 0.12, size = 0.07, alpha = 0.8 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const L = curve.getLength(), group = fxGroup(), pts = softPoints(count, hot(color, 1.6)); group.add(pts);
  const P = Array.from({ length: count }, (_, i) => ({ ph: hash(i * 3.7 + seed), a: hash(i * 5.3 + seed * 2) * TAU, r: Math.sqrt(hash(i * 7.1 + seed * 3)) * spread, k: 0.75 + 0.5 * hash(i * 1.9 + seed) }));
  const v = new THREE.Vector3(), tg = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const update = (u, t) => {
    const pp = pts.geometry.attributes.position.array, ps = pts.geometry.attributes.aSize.array, pa = pts.geometry.attributes.aAlpha.array;
    P.forEach((q, i) => {
      const f = (q.ph + t * speed * q.k / L) % 1;
      curve.getPointAt(f, v); curve.getTangentAt(f, tg);
      n1.crossVectors(tg, Math.abs(tg.y) > 0.9 ? n2.set(1, 0, 0) : up).normalize(); n2.crossVectors(tg, n1);
      v.addScaledVector(n1, Math.cos(q.a) * q.r).addScaledVector(n2, Math.sin(q.a) * q.r);
      pp.set([v.x, v.y, v.z], i * 3); ps[i] = size * (0.7 + 0.6 * q.k);
      pa[i] = alpha * u * K.smooth(f / 0.06) * K.smooth((1 - f) / 0.06);   // nascem e somem nas pontas
    });
    pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.aSize.needsUpdate = pts.geometry.attributes.aAlpha.needsUpdate = true;
    group.visible = u > 0.001;
  };
  update(0, 0);
  return wrap({ group, update, curve, length: L });
}

// ---------- linha de fluxo: tubo fino luminoso que se preenche e leva pulsos de luz até o destino ----------
const FLOW_VS = `#include <common>
  #include <clipping_planes_pars_vertex>
  varying vec2 vUv; void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
  }`;
const CLIP_FS = `#include <clipping_planes_pars_fragment>
`;   // os fragment shaders abaixo começam com '#include <clipping_planes_fragment>' no main (recorte do raio-X)
const FLOW_FS = CLIP_FS + `uniform vec3 uColor; uniform float uFill, uT, uPulses, uAlpha; varying vec2 vUv;
  void main(){
  #include <clipping_planes_fragment>
  float x = vUv.x; if (x > uFill) discard;
    float head = smoothstep(uFill - 0.04, uFill, x) * step(uFill, 0.999);           // frente luminosa enquanto preenche
    float p = pow(0.5 + 0.5 * cos(6.2831 * (x * uPulses - uT)), 18.0);            // pulsos viajando da origem ao destino
    gl_FragColor = vec4(uColor * (0.55 + 1.6 * p + 2.0 * head), uAlpha * (0.75 + 0.25 * p)); }`;
export function flowLine(points, color, { width = 0.07, speed = 0.9, pulses = 4, glow = 3.2 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const L = curve.getLength(), seg = Math.max(16, Math.ceil(L * 3));
  const group = fxGroup();
  const mk = (r, a, k) => {
    const m = new THREE.ShaderMaterial({ uniforms: { uColor: { value: hot(color, k) }, uFill: { value: 0 }, uT: { value: 0 }, uPulses: { value: pulses * L / 20 }, uAlpha: { value: a } },
      vertexShader: FLOW_VS, fragmentShader: FLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, clipping: true });
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, 8, false), m); mesh.renderOrder = 4; mesh.frustumCulled = false; mesh.userData.open = true; group.add(mesh); return m;   // tubo de luz aditiva (pontas abertas): efeito, não sólido
  };
  const core = mk(width, 1, glow), halo = mk(width * 3.2, 0.22, glow * 0.6);
  const update = (u, t) => {
    const fill = K.smooth(u);
    for (const m of [core, halo]) { m.uniforms.uFill.value = fill; m.uniforms.uT.value = t * speed * L / 20; }
    group.visible = fill > 0.001;
  };
  update(0, 0);
  return wrap({ group, update, curve, length: L });
}

// ---------- perímetro de luz no piso (área isolada): anel ou polígono tracejado que marcha ----------
const PER_FS = CLIP_FS + `uniform vec3 uColor; uniform float uReveal, uT, uAlpha, uDash; varying vec2 vUv;
  void main(){
  #include <clipping_planes_fragment>
  if (vUv.x > uReveal) discard;
    float dash = step(0.42, fract(vUv.x * uDash - uT));                            // traços que marcham ao redor
    float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
    gl_FragColor = vec4(uColor * (0.6 + 1.4 * dash), uAlpha * (0.35 + 0.65 * dash) * smoothstep(0.0, 0.35, edge)); }`;
export function perimeter(shape, color = 0xff6a1a, { width = 0.16, y = 0.03, fill = 0.07 } = {}) {
  const ring = Array.isArray(shape) ? shape : Array.from({ length: 72 }, (_, i) => [Math.cos(i / 72 * TAU) * shape, Math.sin(i / 72 * TAU) * shape]);
  const n = ring.length, pos = [], uv = [], idx = []; let acc = 0; const lens = [0];
  for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; acc += Math.hypot(b[0] - a[0], b[1] - a[1]); lens.push(acc); }
  for (let i = 0; i <= n; i++) {   // faixa ao longo do contorno (normal no plano XZ pela bissetriz)
    const p = ring[i % n], pv = ring[(i - 1 + n) % n], nx = ring[(i + 1) % n];
    let tx = nx[0] - pv[0], tz = nx[1] - pv[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    pos.push(p[0] - tz * width / 2, y, p[1] + tx * width / 2, p[0] + tz * width / 2, y, p[1] - tx * width / 2);
    uv.push(lens[i] / acc, 0, lens[i] / acc, 1);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ uniforms: { uColor: { value: hot(color, 2.6) }, uReveal: { value: 0 }, uT: { value: 0 }, uAlpha: { value: 1 }, uDash: { value: Math.round(acc / 0.9) } },
    vertexShader: FLOW_VS, fragmentShader: PER_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide, clipping: true });
  const line = new THREE.Mesh(g, m); line.renderOrder = 3; line.userData.open = true;   // faixa de luz no piso: decalque
  // preenchimento muito leve (a área inteira acende de leve)
  const sh = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const fm = new THREE.MeshBasicMaterial({ color: hot(color, 1.2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  const area = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), fm); area.position.y = y - 0.005; area.renderOrder = 2; area.userData.open = true;   // preenchimento plano da zona: decalque, não sólido
  const group = fxGroup(); group.add(area, line);
  const update = (u, t) => {
    m.uniforms.uReveal.value = K.smooth(K.range(u, 0, 0.7)) * 1.001; m.uniforms.uT.value = t * 0.8; m.uniforms.uAlpha.value = K.smooth(K.range(u, 0, 0.3));
    fm.opacity = fill * K.smooth(K.range(u, 0.5, 1)) * (0.8 + 0.2 * Math.sin(t * 3));
    group.visible = u > 0.001;
  };
  update(0, 0);
  return wrap({ group, update });
}

// ---------- raio-X: material translúcido de bordas (fresnel), respeita os planos de corte ----------
// Faixa: brilho extra onde |uBandN·p − uBandC| < ~uBandW (p em coordenadas do mundo), com intensidade uBandK (0 = sem faixa).
export function xrayMaterial(baseColor = 0x9fe6ff, { edge = 2.2, body = 0.05 } = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: hot(baseColor, 1.0) }, uMix: { value: 1 }, uEdge: { value: edge }, uBody: { value: body },
      uBandN: { value: new THREE.Vector3(1, 0, 0) }, uBandC: { value: 0 }, uBandW: { value: 0.5 }, uBandK: { value: 0 } },
    vertexShader: `#include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){
        vec4 p = vec4(position, 1.0); vec3 nrm = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; nrm = mat3(instanceMatrix) * nrm;
        #endif
        vec4 w = modelMatrix * p; vW = w.xyz;
        vec4 mvPosition = viewMatrix * w; vN = normalize(normalMatrix * nrm); vV = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <clipping_planes_pars_fragment>
      uniform vec3 uColor; uniform float uMix, uEdge, uBody; uniform vec3 uBandN; uniform float uBandC, uBandW, uBandK;
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){
        #include <clipping_planes_fragment>
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uEdge);
        float d = (dot(uBandN, vW) - uBandC) / uBandW; float band = uBandK * exp(-d * d);
        gl_FragColor = vec4(uColor * (0.4 + 2.2 * f + 3.5 * band), min(1.0, (uBody + 0.85 * f + 0.9 * band) * uMix)); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, clipping: true,
  });
  return m;
}

// ---------- brilho pontual (sprite radial aditivo) ----------
let GLOW_TEX = null;
function glowTex() {
  if (GLOW_TEX) return GLOW_TEX;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); GLOW_TEX = new THREE.CanvasTexture(c); GLOW_TEX.colorSpace = THREE.SRGBColorSpace; return GLOW_TEX;
}
export function glowSprite(color = 0xff6a1a, size = 1) {
  const m = new THREE.SpriteMaterial({ map: glowTex(), color: hot(color, 4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); s.renderOrder = 6;
  const group = fxGroup(); group.add(s);
  const update = (u) => { m.opacity = u; s.scale.setScalar(size * (0.6 + 0.4 * u)); group.visible = u > 0.001; };
  update(0, 0);
  return wrap({ group, update });
}
