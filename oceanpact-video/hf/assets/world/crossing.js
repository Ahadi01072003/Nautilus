// Travessia da superfície (spec v2 §9.4; Atos 1 e 5). Módulo puro (roda no Node e no navegador; o three.js entra por
// parâmetro): a câmera tem uma "lente" — o plano próximo a LENS.d m à frente do centro óptico, do tamanho do quadro.
// Cada pixel do quadro corresponde a um ponto dessa lente; o ponto está molhado se fica abaixo da altura da onda.
//   • wetFraction(pos, target, fov, wt) → fração da lente abaixo da água (s.wet contínuo do diretor);
//   • crossingWindows / crossingAt → janelas da travessia, progresso k, sentido dir (+1 sobe, −1 desce) e gotas na lente;
//   • crossingPass(THREE, ShaderPass, opts) → passe de pós-processamento: compõe por pixel o quadro seco (acima) e o
//     molhado (abaixo, com a névoa e as cáusticas), com o menisco — faixa com refração e brilho que acompanha a onda — e,
//     depois de subir, gotas com semente escorrendo pela lente (~1 s).
// O mesmo código de onda roda aqui (JS) e no shader (GLSL gerado da mesma tabela): o s.wet do diretor e a máscara do
// passe concordam.

export const LENS = { d: 0.7, aspect: 16 / 9, cols: 24 };
export const DROP_FADE = 1.1;    // s: as gotas escorrem e somem depois que a lente sai d'água
// ondas da linha d'água junto da lente: [amplitude m, kx, kz, ω rad/s, fase] (marulho do porto, ≤ 0,1 m)
export const WAVES = [[0.045, 0.55, 0.12, 0.9, 0.0], [0.03, -0.18, 0.8, -1.3, 1.7], [0.02, 0.37, 0.61, 2.1, 4.1], [0.006, 3.1, -1.7, 3.4, 2.3]];

export function waveH(x, z, wt) {
  let h = 0; for (const [a, kx, kz, w, p] of WAVES) h += a * Math.sin(kx * x + kz * z + w * wt + p);
  return h;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// base da câmera como o lookAt do three.js (up = +y): F para o alvo, R = F × up, U = R × F
export function camBasis(pos, target) {
  const F = nrm(sub(target, pos)); let R = crs(F, [0, 1, 0]); if (Math.hypot(...R) < 1e-6) R = [1, 0, 0]; R = nrm(R);
  return { F, R, U: crs(R, F) };
}
// fração da lente debaixo d'água: por coluna do quadro, a altura do ponto da lente varia linearmente com y da tela
// (R é horizontal), então o trecho molhado da coluna é exato; a média das colunas é contínua na posição da câmera
export function wetFraction(pos, target, fov, wt, aspect = LENS.aspect) {
  const { F, R, U } = camBasis(pos, target), th = Math.tan(fov * Math.PI / 360), d = LENS.d, n = LENS.cols;
  const den = Math.max(U[1] * d * th, 1e-4); let acc = 0;
  for (let i = 0; i < n; i++) {
    const sx = -1 + (2 * i + 1) / n, k = sx * d * th * aspect;
    const px = pos[0] + F[0] * d + R[0] * k, py = pos[1] + F[1] * d, pz = pos[2] + F[2] * d + R[2] * k;
    const s = (waveH(px, pz, wt) - py) / den;
    acc += Math.min(1, Math.max(0, (s + 1) / 2));
  }
  return acc / n;
}
// janelas em que a lente está parte molhada, parte seca: [{ t0, t1, dir }] (dir +1: a câmera sai d'água)
export function crossingWindows(wetAt, t0, t1, fps = 60) {
  const out = []; let open = null, prev = wetAt(t0), prevT = t0;
  const n = Math.round((t1 - t0) * fps);
  for (let i = 1; i <= n; i++) {
    const t = t0 + i / fps, w = wetAt(t), mid = w > 1e-4 && w < 1 - 1e-4;
    if (mid && !open) open = { t0: prevT, w0: prev };
    if (!mid && open) { out.push({ t0: open.t0, t1: t, dir: w < open.w0 ? 1 : -1 }); open = null; }
    prev = w; prevT = t;
  }
  return out;
}
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
// estado da travessia em t: progresso na janela atual, sentido e nível das gotas (sobem com a lente saindo d'água e
// escorrem em DROP_FADE s depois que ela sai; ao mergulhar não há gotas)
export function crossingAt(t, windows) {
  let k = 0, dir = 0, drops = 0, since = 0;
  for (const w of windows) {
    if (t >= w.t0 && t <= w.t1) { k = (t - w.t0) / (w.t1 - w.t0); dir = w.dir; if (w.dir > 0) { drops = k; since = t - w.t0; } }
    else if (w.dir > 0 && t > w.t1 && t < w.t1 + DROP_FADE + 0.2) { const f = 1 - smooth((t - w.t1) / DROP_FADE); if (f > drops) { drops = f; since = t - w.t0; } }
  }
  return { k, dir, drops, since };
}

// ---------------------------------------------------------------- GLSL (mesma onda, mesma lente)
const f6 = (v) => (Math.round(v * 1e6) / 1e6).toFixed(6);
export const CROSS_GLSL = `
uniform vec3 uCamC; uniform vec3 uCamF; uniform vec3 uCamR; uniform vec3 uCamU; uniform float uLensD; uniform float uTh; uniform float uAsp; uniform float uWt;
float crossWave(vec2 xz, float wt) {
  float h = 0.0;
${WAVES.map(([a, kx, kz, w, p]) => `  h += ${f6(a)} * sin(${f6(kx)} * xz.x + ${f6(kz)} * xz.y + ${f6(w)} * wt + ${f6(p)});`).join('\n')}
  return h;
}
vec3 crossLensPoint(vec2 uv) { vec2 s = uv * 2.0 - 1.0; return uCamC + uCamF * uLensD + uCamR * (s.x * uLensD * uTh * uAsp) + uCamU * (s.y * uLensD * uTh); }
// metros acima (+) ou abaixo (−) da linha d'água no ponto da lente
float crossLensDepth(vec2 uv) { vec3 p = crossLensPoint(uv); return p.y - crossWave(p.xz, uWt); }
float crossDry(float e) { return smoothstep(-0.0016, 0.0016, e); }
`;
// uniformes da lente (o mesmo conjunto vai no passe de travessia e na etalonagem)
export function crossingUniforms() {
  return { uCamC: { value: [0, 0, 0] }, uCamF: { value: [0, 0, -1] }, uCamR: { value: [1, 0, 0] }, uCamU: { value: [0, 1, 0] }, uLensD: { value: LENS.d }, uTh: { value: 0.4 }, uAsp: { value: LENS.aspect }, uWt: { value: 0 } };
}
// copia a câmera do three.js (matrixWorld atualizada) e o relógio da água para os uniformes
export function setCrossingUniforms(u, camera, wt, aspect) {
  const e = camera.matrixWorld.elements;
  u.uCamC.value = [e[12], e[13], e[14]]; u.uCamR.value = [e[0], e[1], e[2]]; u.uCamU.value = [e[4], e[5], e[6]]; u.uCamF.value = [-e[8], -e[9], -e[10]];
  u.uTh.value = Math.tan(camera.fov * Math.PI / 360); u.uAsp.value = aspect; u.uWt.value = wt; u.uLensD.value = LENS.d;
}

const CrossingShader = (U) => ({
  uniforms: { tDiffuse: { value: null }, tDry: { value: null }, uSplit: { value: 1 }, uRes: { value: [1920, 1080] }, uTime: { value: 0 }, uDrops: { value: 0 }, uSince: { value: 0 }, uDir: { value: 1 }, ...U },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tDry; uniform float uSplit; uniform vec2 uRes; uniform float uTime; uniform float uDrops; uniform float uSince; uniform float uDir; varying vec2 vUv;
    ${CROSS_GLSL}
    float hash1(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
    vec3 dryAt(vec2 uv) { uv = clamp(uv, 0.001, 0.999); return uSplit > 0.5 ? texture2D(tDry, uv).rgb : texture2D(tDiffuse, uv).rgb; }
    void main() {
      // largura do menisco: ~3,5% da altura do quadro na lente (em metros do ponto da lente)
      float band = 0.035 * uLensD * uTh * 2.0 * max(uCamU.y, 0.25);
      float e = uSplit > 0.5 ? crossLensDepth(vUv) : 1.0, q = e / band, lk = exp(-q * q * 2.0);   // sem divisão: lente toda seca (só gotas)
      // refração: a película forma uma lente cilíndrica ao longo da linha — a imagem perto dela é puxada para a linha
      // e ondula com a água
      vec2 off = vec2(0.004 * sin(vUv.x * 46.0 + uTime * 3.1) * lk, -sign(q) * 0.022 * lk * (1.0 - exp(-abs(q) * 3.0)));
      float a = crossDry(e);
      vec3 wetC = texture2D(tDiffuse, clamp(vUv + off, 0.001, 0.999)).rgb, dryC = dryAt(vUv + off * 0.6);
      vec3 c = mix(wetC, dryC, a);
      // abaixo da linha, junto dela, a face de baixo do menisco escurece e esverdeia; na borda, um fio de brilho (reflexão
      // interna total na película)
      c = mix(c, c * vec3(0.5, 0.72, 0.78), lk * (1.0 - a) * 0.55);
      c += vec3(0.82, 0.96, 1.0) * exp(-abs(q) * 10.0) * 0.6;
      // gotas na lente depois de subir: posições e tamanhos com semente, escorrem devagar e somem com uDrops
      if (uDrops > 0.002) {
        vec2 asp = vec2(uRes.x / uRes.y, 1.0);
        for (int i = 0; i < 24; i++) {
          float fi = float(i), r = 0.012 + 0.03 * hash1(fi * 3.7 + 1.0);
          float sp = 0.03 + 0.12 * hash1(fi * 5.3 + 2.0) * step(0.5, hash1(fi * 1.9 + 7.0));   // metade escorre, metade fica presa
          vec2 ctr = vec2(hash1(fi * 7.1 + 3.0), 0.12 + 0.8 * hash1(fi * 2.3 + 5.0) - sp * uSince);
          vec2 dv = (vUv - ctr) * asp / vec2(r, r * 1.25);
          float dd = dot(dv, dv);
          if (dd < 1.0) {
            float h = sqrt(1.0 - dd);
            vec3 seen = dryAt(ctr - dv * r * 0.9 / asp);   // a gota inverte o que está atrás
            float rim = smoothstep(0.55, 1.0, dd);
            vec3 dc = mix(seen * 1.05, c * 0.8, rim) + vec3(1.0) * pow(max(0.0, dot(normalize(vec3(dv, h)), normalize(vec3(-0.4, 0.5, 0.75)))), 32.0) * 0.55;   // gota d'água: borda só um pouco mais escura
            c = mix(c, dc, uDrops * smoothstep(1.0, 0.85, dd) * a);
          }
        }
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
});
// passe: ligado com a lente parte molhada (split: rtDry recebe o quadro seco antes do RenderPass desenhar o molhado) ou,
// já fora d'água, enquanto as gotas escorrem (só gotas, sobre o próprio quadro)
// ownDry = false: o quadro seco vem de fora (main.js desenha o seco por um compositor próprio, com AO e profundidade de
// campo, e aponta uniforms.tDry para o resultado a cada quadro)
export function crossingPass(THREE, ShaderPass, { width, height, samples = 0, ownDry = true }) {
  const pass = new ShaderPass(CrossingShader(crossingUniforms()));
  pass.rtDry = ownDry ? new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples }) : null;
  pass.uniforms.tDry.value = pass.rtDry ? pass.rtDry.texture : null; pass.uniforms.uRes.value = [width, height];
  pass.setState = (s, camera, aspect) => {
    setCrossingUniforms(pass.uniforms, camera, s.wt ?? s.t, aspect);
    const c = s.crossing || { drops: 0, since: 0, dir: 0 };
    pass.uniforms.uSplit.value = s.wet > 1e-4 && s.wet < 1 - 1e-4 ? 1 : 0;
    pass.uniforms.uTime.value = s.t; pass.uniforms.uDrops.value = c.drops; pass.uniforms.uSince.value = c.since || 0; pass.uniforms.uDir.value = c.dir || 0;
  };
  pass.enabled = false;
  return pass;
}
