// node tools/integrity_views.cjs <saida> [--selftest] [--per-act N] [--limit PX]
// Portão visual de integridade (spec v2 §5.3): procura objeto que some num ângulo ou face aberta.
// Para cada vista desenha a cena três vezes num alvo fora da tela, com cor de identificação por malha (sem luz,
// sem pós, sem antisserrilhado, então a comparação é exata):
//   A  normal (recorte por visão ligado, lados dos materiais como estão)
//   B  recorte por visão desligado        → pixels que mudam de A para B: malha some por esfera envolvente errada
//   C  B + todos os materiais em dupla face (menos userData.open) → pixels que mudam de B para C: face aberta ou
//      polígono virado, vê-se através da malha
// Mundo: 40 vistas por ato (câmera do diretor em instantes espaçados no ato). --selftest: cena de controle com uma
// esfera de contorno errado (some) e uma caixa sem uma face; as duas têm de ser descobertas.
// Escreve <saida>/integrity_views.json e sai com código 1 se alguma malha passar de --limit pixels de diferença.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'hf');
const argv = process.argv.slice(2);
const out = argv.find(a => !a.startsWith('--') && !/^\d+$/.test(a)) || 'out/integrity';
const self = argv.includes('--selftest');
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? +argv[i + 1] : d; };
const PER_ACT = opt('--per-act', 40), LIMIT = opt('--limit', 24), W = 640, H = 360;
fs.mkdirSync(out, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.woff2': 'font/woff2', '.css': 'text/css' };
const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/__iv.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
  const p = path.join(ROOT, decodeURIComponent(u));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});

// --- roda no navegador: as três passadas de identificação para uma lista de vistas ---
async function idPasses({ views, W, H }) {
  const THREE = await import('three');
  const { scene, renderer, camera, prepare } = window.__ivTarget;
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 0 });
  const buf = (n) => new Uint8Array(W * H * 4);
  const A = buf(), B = buf(), C = buf();
  // malhas e materiais de identificação (um por malha), guardando os originais
  const meshes = []; scene.traverse(o => { if (o.isMesh && o.geometry) meshes.push(o); });
  const saved = new Map(), idMat = new Map(), names = [''];
  meshes.forEach(m => saved.set(m, { material: m.material, culled: m.frustumCulled }));
  const label = (o) => { const p = []; for (let x = o; x; x = x.parent) if (x.name) p.unshift(x.name); return (p.join('/') || '(sem nome)') + '|' + o.geometry.type; };
  meshes.forEach((m, i) => {
    const id = i + 1, src = [].concat(m.material)[0] || {};
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false, side: src.side ?? THREE.FrontSide, clippingPlanes: src.clippingPlanes || null, alphaTest: src.alphaTest || 0, map: src.alphaTest ? src.map : null });
    mat.color.setRGB((id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255, THREE.LinearSRGBColorSpace);
    idMat.set(m, mat); names.push(label(m));
  });
  // pontos, linhas e sprites não entram; malhas de material invisível ou transparente apagado também não
  const others = []; scene.traverse(o => { if (o.isPoints || o.isLine || o.isSprite) others.push(o); });
  const faded = (m) => [].concat(saved.get(m).material).every(x => !x || x.visible === false || (x.transparent && x.opacity < 0.05));
  const bg = scene.background, fog = scene.fog, env = scene.environment, ov = scene.overrideMaterial;
  const tally = new Map();   // nome → { cull, open, views }
  const add = (id, kind, view) => { if (!id) return; const n = names[id] || `#${id}`; const e = tally.get(n) || { cull: 0, open: 0, views: new Set() }; e[kind]++; e.views.add(view); tally.set(n, e); };
  const idAt = (a, i) => a[i] | (a[i + 1] << 8) | (a[i + 2] << 16);
  const draw = (into) => { renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, W, H, into); };
  for (let v = 0; v < views.length; v++) {
    prepare(views[v]);                                 // mundo no instante da vista e câmera posicionada
    scene.background = null; scene.fog = null; scene.environment = null; scene.overrideMaterial = null;
    others.forEach(o => { o.userData.__iv = o.visible; o.visible = false; });
    meshes.forEach(m => { m.userData.__ivv = m.visible; if (faded(m)) m.visible = false; m.material = idMat.get(m); m.frustumCulled = saved.get(m).culled; idMat.get(m).side = ([].concat(saved.get(m).material)[0] || {}).side ?? THREE.FrontSide; });
    draw(A);
    meshes.forEach(m => { m.frustumCulled = false; });
    draw(B);
    meshes.forEach(m => { if (!m.userData.open) idMat.get(m).side = THREE.DoubleSide; });
    draw(C);
    for (let i = 0; i < A.length; i += 4) {
      const a = idAt(A, i), b = idAt(B, i), c = idAt(C, i);
      if (a !== b) add(b, 'cull', v);                  // apareceu sem o recorte por visão
      if (b !== c) add(c, 'open', v);                  // apareceu com dupla face
    }
    // restaura
    meshes.forEach(m => { const s = saved.get(m); m.material = s.material; m.frustumCulled = s.culled; m.visible = m.userData.__ivv; });
    others.forEach(o => { o.visible = o.userData.__iv; });
    scene.background = bg; scene.fog = fog; scene.environment = env; scene.overrideMaterial = ov;
  }
  renderer.setRenderTarget(null); rt.dispose(); idMat.forEach(m => m.dispose());
  return [...tally].map(([name, e]) => ({ name, cull: e.cull, open: e.open, views: e.views.size })).sort((x, y) => (y.cull + y.open) - (x.cull + x.open));
}

// --- cena de controle ---
async function buildSelftest() {
  const THREE = await import('three');
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setSize(640, 360, false); document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
  // esfera de contorno errado: a esfera envolvente diz que ela está 50 m ao lado → o recorte a apaga
  const sg = new THREE.SphereGeometry(0.8, 24, 16); sg.boundingSphere = new THREE.Sphere(new THREE.Vector3(50, 0, 0), 0.1);
  const sphere = new THREE.Mesh(sg, new THREE.MeshStandardMaterial()); sphere.name = 'esfera-contorno-errado'; sphere.position.set(-1.4, 0, 0);
  // caixa sem a face +z (a que olha para a câmera): de frente vê-se através das paredes internas
  const bg = new THREE.BoxGeometry(1.4, 1.4, 1.4); bg.setIndex([...bg.index.array].slice(0, 24).concat([...bg.index.array].slice(30, 36)));
  const box = new THREE.Mesh(bg, new THREE.MeshStandardMaterial()); box.name = 'caixa-aberta'; box.position.set(1.4, 0, 0); box.rotation.y = -0.35;
  // controle: caixa fechada atrás, que não pode ser acusada
  const ok = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 0.2), new THREE.MeshStandardMaterial()); ok.name = 'parede-fechada'; ok.position.set(0, 0, -3);
  scene.add(sphere, box, ok);
  const views = [];
  for (let k = 0; k < 6; k++) { const a = -0.5 + k * 0.2; views.push({ pos: [Math.sin(a) * 6, 1.2, Math.cos(a) * 6], target: [0, 0, 0], fov: 40 }); }
  const prepare = (v) => { camera.position.set(...v.pos); camera.lookAt(...v.target); camera.fov = v.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); scene.updateMatrixWorld(true); };
  window.__ivTarget = { scene, renderer, camera, prepare };
  return views;
}

// --- mundo: câmera do diretor em PER_ACT instantes por ato ---
async function buildWorld(perAct) {
  const { stateAt } = await import('./assets/world/director.js');
  const { ACTS } = await import('./assets/world/timeline.js');
  const world = window.__world, renderer = window.__renderer;
  const views = [];
  for (const a of ACTS) for (let k = 0; k < perAct; k++) views.push({ t: +(a.t0 + (k + 0.5) * (a.t1 - a.t0) / perAct).toFixed(3), act: a.key });
  const prepare = (v) => { const s = stateAt(v.t); world.update(s); const c = world.camera; c.position.set(...s.cam.pos); c.lookAt(...s.cam.target); c.fov = s.cam.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); world.scene.updateMatrixWorld(true); };
  window.__ivTarget = { scene: world.scene, renderer, camera: world.camera, prepare };
  return views;
}

srv.listen(0, async () => {
  const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  let views;
  if (self) {
    await page.goto(`http://localhost:${port}/__iv.html`);
    views = await page.evaluate(buildSelftest);
  } else {
    await page.goto(`http://localhost:${port}/index-3d.html`, { waitUntil: 'load', timeout: 600000 });
    await page.waitForFunction(() => window.__hf?.buildReady?.['estaleiro-world'], null, { timeout: 900000 });
    await page.evaluate(() => window.__hf.buildReady['estaleiro-world']);
    views = await page.evaluate(buildWorld, PER_ACT);
  }
  const t0 = Date.now();
  const found = await page.evaluate(idPasses, { views, W, H });
  await b.close(); srv.close();
  const bad = found.filter(f => f.cull + f.open > LIMIT);
  fs.writeFileSync(path.join(out, 'integrity_views.json'), JSON.stringify({ mode: self ? 'selftest' : 'world', views: views.length, size: [W, H], limit: LIMIT, found }, null, 1));
  console.log(`${views.length} vistas em ${((Date.now() - t0) / 1000).toFixed(1)} s; limite ${LIMIT} px por malha`);
  for (const f of found) console.log(`${f.cull + f.open > LIMIT ? 'ACIMA' : 'abaixo'}  ${f.name}: recorte ${f.cull} px, dupla face ${f.open} px, em ${f.views} vista(s)`);
  if (errs.length) console.log('[pageerror]', errs[0]);
  console.log(bad.length || errs.length ? `\n${bad.length} malha(s) acima do limite` : '\nnenhuma malha acima do limite');
  process.exit(bad.length || errs.length ? 1 : 0);
});
