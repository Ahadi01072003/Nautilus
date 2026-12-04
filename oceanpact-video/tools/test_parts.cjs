// node tools/test_parts.cjs — kit de realismo v2 (Task 4): peças fechadas e na medida, decalques visíveis,
// os oito materiais da biblioteca compilando no navegador.
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const HF = path.join(__dirname, '..', 'hf');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.css': 'text/css' };
const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/__parts.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
  const p = path.join(HF, decodeURIComponent(u));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});

srv.listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(`http://localhost:${srv.address().port}/__parts.html`);
  const r = await page.evaluate(async () => {
    try {
      const THREE = await import('three');
      const P = await import('./assets/world/parts.js');
      const { openEdges } = await import('./assets/world/integrity.js');
      const { decal, pictogram, PICTOGRAMS } = await import('./assets/world/decals.js');
      const { lib } = await import('./assets/world/materials.js');
      const { loadFonts } = await import('./assets/world/brand.js');
      await loadFonts();
      const M = new THREE.MeshStandardMaterial(), out = {};
      // roundedBox: fechada e na medida
      const rb = P.roundedBox(1.2, 0.8, 0.5, 0.06, M); const sz = new THREE.Box3().setFromObject(rb).getSize(new THREE.Vector3());
      out.rb = { open: openEdges(rb), size: sz.toArray().map(v => +v.toFixed(4)), box: rb.geometry.type };
      // bolts: InstancedMesh com n cópias, fechadas
      const bl = P.bolts(8, 0.02, 0.15, M); out.bolts = { count: bl.count, inst: !!bl.isInstancedMesh, open: openEdges(bl) };
      // flange: anel e parafusos fechados
      const fl = P.flange(0.3, 0.04, 12, M); out.flange = { open: fl.children.map(c => openEdges(c)), bolts: fl.children.find(c => c.isInstancedMesh)?.count };
      // catenária: extremos exatos (centros das tampas) e flecha no meio
      const a = new THREE.Vector3(0, 5, 0), bb = new THREE.Vector3(8, 4, 2);
      const cat = P.catenary(a, bb, 0.3, 0.03, M), pos = cat.geometry.attributes.position, nv = pos.count;
      const v = (i) => new THREE.Vector3().fromBufferAttribute(pos, i);
      const ring = (k) => { const c = new THREE.Vector3(); for (let j = 0; j < 8; j++) c.add(v(k * 8 + j)); return c.multiplyScalar(1 / 8); };
      const mid = ring(24), chordMid = a.clone().lerp(bb, 0.5);
      out.cat = { open: openEdges(cat), e0: v(nv - 2).distanceTo(a), e1: v(nv - 1).distanceTo(bb), sag: chordMid.y - mid.y, midXZ: Math.hypot(mid.x - chordMid.x, mid.z - chordMid.z) };
      cat.setSag(0.6); out.cat.sag2 = chordMid.y - ring(24).y; out.cat.e0b = v(nv - 2).distanceTo(a);
      // setEnds: cabo preso a um navio que se move — extremos novos exatos, flecha nova, malha fechada e esfera envolvente atual
      const a2 = new THREE.Vector3(1, 6, 0), b2 = new THREE.Vector3(9, 3, -2), m2 = a2.clone().lerp(b2, 0.5);
      cat.setEnds(a2, b2, 0.5);
      const bs = cat.geometry.boundingSphere;
      out.cat.ends = { e0: v(nv - 2).distanceTo(a2), e1: v(nv - 1).distanceTo(b2), sag: m2.y - ring(24).y, midXZ: Math.hypot(ring(24).x - m2.x, ring(24).z - m2.z),
        open: openEdges(cat), sphere: bs.center.distanceTo(b2) <= bs.radius + 1e-6 && bs.center.distanceTo(a2) <= bs.radius + 1e-6, keep: (cat.setEnds([0, 5, 0], [8, 4, 2]), cat.userData.sag) };
      // mangueira: fechada, passa perto dos pontos
      const hs = P.hoseAlong([[0, 0, 0], [1, 0.5, 0], [2, 0, 0.5], [3, 0.2, 1]], 0.04, M); out.hose = { open: openEdges(hs) };
      // sweep: perfil fechado (N = cima, B = lateral) varrido por um caminho de n pontos que muda a cada quadro (barreira)
      if (typeof P.sweep === 'function') {
        const V = (x, y, z) => new THREE.Vector3(x, y, z), path = (k) => Array.from({ length: 20 }, (_, i) => V(i * k, 0.1 * Math.sin(i), 0.2 * i * k));
        const rect = [[-0.05, 0.01], [-0.05, -0.01], [-0.5, -0.01], [-0.5, 0.01]], sw = P.sweep(20, rect, M);
        sw.setPath(path(1)); const bb1 = new THREE.Box3().setFromBufferAttribute(sw.geometry.attributes.position);
        sw.setPath(path(0.5)); const bb2 = sw.geometry.boundingBox.clone();
        out.sweep = { open: openEdges(sw), top: bb1.max.y, bottom: bb1.min.y, x1: bb1.max.x, x2: bb2.max.x, circ: openEdges(P.sweep(12, P.circle(0.1, 8), M).setPath(path(1))) };
      }
      // decalque: texto e pictograma pintam pixels
      const coverage = (tex) => { const c = tex.image, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 16) n++; return n / (c.width * c.height); };
      const t1 = decal({ text: 'PAPEL', w: 512, h: 256 }), t2 = decal({ text: 'RESÍDUOS\nPERIGOSOS', icon: 'hazard', w: 512, h: 256 }), t3 = decal({ icon: 'recycle', w: 256, h: 256 });
      out.decal = { isTex: !!t1.isCanvasTexture, c1: coverage(t1), c2: coverage(t2), c3: coverage(t3), srgb: t1.colorSpace === THREE.SRGBColorSpace };
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; let bad = [];
      for (const n of PICTOGRAMS) { const x = cv.getContext('2d'); x.clearRect(0, 0, 64, 64); pictogram(n, x, 64); const d = x.getImageData(0, 0, 64, 64).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 16) k++; if (k < 64 * 64 * 0.03) bad.push(n); }
      out.picto = { n: PICTOGRAMS.length, bad };
      // biblioteca: 8 fábricas, materiais PBR, cache, e compilam (shader de desgaste sem erro de GLSL)
      const L = lib({}), names = ['paint', 'galv', 'inox', 'rubber', 'hdpe', 'glass', 'concrete', 'canvas'];
      const mats = names.map(n => L[n] && L[n]());
      out.lib = { names: names.filter((n, i) => mats[i] && mats[i].isMeshStandardMaterial), cached: L.paint(0x123456) === L.paint(0x123456) && L.paint(0x123456) !== L.paint(0x654321) };
      // tinta com peso de textura (Task 14): paint(c, w) escala o triplanar (máquinas amarelas sem listras); w = 1 é a tinta padrão
      { const sA = L.paint(0xd9a300, 0.35), sB = L.paint(0xd9a300); out.lib.soft = { distinct: sA !== sB, cached: sA === L.paint(0xd9a300, 0.35), aS: sA.userData.triStrength?.aS, aS1: sB.userData.triStrength?.aS }; }
      const renderer = new THREE.WebGLRenderer({ antialias: false }); renderer.setSize(256, 256, false); renderer.localClippingEnabled = true;
      const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 1, 0.1, 100); cam.position.set(0, 0, 6);
      scene.add(new THREE.AmbientLight(0xffffff, 1)); mats.forEach((m, i) => { const s = P.roundedBox(0.5, 0.5, 0.5, 0.08, m); s.position.x = -2 + i * 0.6; scene.add(s); });
      renderer.debug.checkShaderErrors = true; let shaderErr = null; renderer.debug.onShaderError = (gl, prog, vs, fs) => { shaderErr = gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || 'erro'; };
      renderer.render(scene, cam);
      out.lib.compiled = !shaderErr; out.lib.err = shaderErr; out.lib.programs = renderer.info.programs.length;
      return out;
    } catch (e) { return { err: e.message + ' ' + e.stack }; }
  });
  await b.close(); srv.close();
  ok(!r.err, 'módulos do kit importam e rodam' + (r.err ? ': ' + r.err : ''));
  if (!r.err) {
    ok(r.rb.open === 0, `roundedBox fechada (${r.rb.open} arestas abertas)`);
    ok(Math.abs(r.rb.size[0] - 1.2) < 1e-3 && Math.abs(r.rb.size[1] - 0.8) < 1e-3 && Math.abs(r.rb.size[2] - 0.5) < 1e-3, `roundedBox com contorno w × h × d (${r.rb.size})`);
    ok(r.rb.box !== 'BoxGeometry', `roundedBox não é uma BoxGeometry de quina viva (${r.rb.box})`);
    ok(r.bolts.inst && r.bolts.count === 8 && r.bolts.open === 0, `bolts(8): InstancedMesh com 8 cópias fechadas (${r.bolts.count}, ${r.bolts.open})`);
    ok(r.flange.open.every(n => n === 0) && r.flange.bolts === 12, `flange fechada com 12 parafusos (${r.flange.open}, ${r.flange.bolts})`);
    ok(r.cat.e0 < 1e-5 && r.cat.e1 < 1e-5, `catenária com extremos exatos em a e b (${r.cat.e0.toExponential(1)}, ${r.cat.e1.toExponential(1)})`);
    ok(Math.abs(r.cat.sag - 0.3) <= 0.003, `flecha no ponto médio 0,3 m ±1% (${r.cat.sag.toFixed(4)})`);
    ok(r.cat.midXZ < 1e-4, 'o meio do cabo fica sob o meio da corda (só cai na vertical)');
    ok(Math.abs(r.cat.sag2 - 0.6) <= 0.006 && r.cat.e0b < 1e-5, `setSag(0,6) muda a flecha e mantém os extremos (${r.cat.sag2.toFixed(4)})`);
    const E = r.cat.ends;
    ok(E.e0 < 1e-5 && E.e1 < 1e-5 && Math.abs(E.sag - 0.5) <= 0.005 && E.midXZ < 1e-4, `setEnds(a, b, 0,5) move os extremos e refaz a flecha (${E.e0.toExponential(1)}, ${E.e1.toExponential(1)}, ${E.sag.toFixed(4)})`);
    ok(E.open === 0 && E.sphere && E.keep === 0.5, `setEnds mantém o cabo fechado, atualiza a esfera envolvente e, sem flecha, conserva a atual (${E.open}, ${E.sphere}, ${E.keep})`);
    ok(r.cat.open === 0 && r.hose.open === 0, `catenária e mangueira fechadas (${r.cat.open}, ${r.hose.open})`);
    const W = r.sweep || {};
    ok(W.open === 0 && W.circ === 0, `sweep(n, perfil): malha fechada com perfil retangular e circular (${W.open}, ${W.circ})`);
    ok(Math.abs(W.top - (0.1 * Math.sin(1) * 0 + 0.1 * Math.max(...Array.from({ length: 20 }, (_, i) => Math.sin(i))) - 0.05)) < 0.02 && W.bottom < -0.45, `perfil preso ao caminho: N = cima (topo ${W.top?.toFixed(3)}, fundo ${W.bottom?.toFixed(3)})`);
    ok(Math.abs(W.x1 - 19) < 0.1 && Math.abs(W.x2 - 9.5) < 0.1, `setPath refaz a malha e a caixa envolvente (${W.x1?.toFixed(2)} → ${W.x2?.toFixed(2)})`);
    ok(r.decal.isTex && r.decal.srgb, 'decal devolve CanvasTexture em sRGB');
    ok(r.decal.c1 >= 0.05 && r.decal.c2 >= 0.05 && r.decal.c3 >= 0.05, `decalques com ≥ 5% de pixels visíveis (${[r.decal.c1, r.decal.c2, r.decal.c3].map(v => (v * 100).toFixed(1) + '%').join(', ')})`);
    ok(r.picto.n >= 12 && !r.picto.bad.length, `${r.picto.n} pictogramas, todos desenham (${r.picto.bad.join(', ') || 'ok'})`);
    ok(r.lib.names.length === 8, `lib(tex) cria os 8 materiais PBR (${r.lib.names.join(', ')})`);
    const so = r.lib.soft || {};
    ok(so.distinct && so.cached && Math.abs(so.aS - 0.077) < 1e-6 && Math.abs(so.aS1 - 0.22) < 1e-6, `paint(c, w): peso da textura em cache próprio (aS ${so.aS} com w 0,35; ${so.aS1} padrão)`);
    ok(r.lib.cached, 'mesma chamada devolve o mesmo material; cor diferente, outro');
    ok(r.lib.compiled, 'os 8 materiais compilam no navegador' + (r.lib.err ? ': ' + r.lib.err : ''));
  }
  ok(errs.length === 0, 'sem erro no console' + (errs.length ? ': ' + errs[0] : ''));
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
});
