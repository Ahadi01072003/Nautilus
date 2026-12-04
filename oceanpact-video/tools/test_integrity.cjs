// node tools/test_integrity.cjs [--write] — portão de integridade 3D (spec v2 §5.3, Task 3)
// 1. sintético: openEdges, checkTextures e overlaps acertam casos conhecidos;
// 2. mundo: monta o filme (index-3d.html), percorre as malhas visíveis num instante de cada ato e compara as malhas
//    sólidas com arestas abertas e as texturas vazias com tools/integrity-exceptions.json. Falha se surgir ofensora
//    nova ou se uma exceção já estiver resolvida (a lista só encolhe); falha também se o arquivo cresceu em relação
//    à versão anterior no git. --write regrava a lista com o mundo atual (só na criação do portão).
const fs = require('fs'), path = require('path'), http = require('http'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const HF = path.join(__dirname, '..', 'hf'), EXC = path.join(__dirname, 'integrity-exceptions.json');
const WRITE = process.argv.includes('--write');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.woff2': 'font/woff2', '.css': 'text/css' };
const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/__integrity.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
  const p = path.join(HF, decodeURIComponent(u));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});

// versão anterior da lista no git: a do HEAD se a cópia de trabalho mudou, senão a do commit anterior que a mexeu
function previousList() {
  try {
    const rel = path.relative(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: __dirname }).toString().trim(), EXC);
    const show = (ref) => JSON.parse(execFileSync('git', ['show', `${ref}:${rel}`], { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    let head = null; try { head = show('HEAD'); } catch { return null; }
    if (JSON.stringify(head) !== JSON.stringify(JSON.parse(fs.readFileSync(EXC, 'utf8')))) return head;
    const revs = execFileSync('git', ['log', '-n', '2', '--format=%H', '--', rel], { cwd: __dirname }).toString().trim().split('\n');
    return revs[1] ? show(revs[1]) : null;
  } catch { return null; }
}

srv.listen(0, async () => {
  const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));

  // ---------------------------------------------------------------- 1. sintético
  await page.goto(`http://localhost:${port}/__integrity.html`);
  const syn = await page.evaluate(async () => {
    try {
      const THREE = await import('three');
      const I = await import('./assets/world/integrity.js');
      const closed = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
      const g5 = new THREE.BoxGeometry(1, 1, 1); g5.setIndex([...g5.index.array].slice(0, 30));   // sem a face −z
      const five = new THREE.Mesh(g5);
      const nonIndexed = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).toNonIndexed());           // soldagem por posição
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 16, 1, true));            // tubo sem tampas
      const empty = document.createElement('canvas'); empty.width = 0; empty.height = 0;
      const full = document.createElement('canvas'); full.width = 4; full.height = 4;
      const root = new THREE.Group();
      const bad = new THREE.Mesh(closed.geometry, new THREE.MeshStandardMaterial({ name: 'tinta-vazia', map: new THREE.Texture(empty) })); bad.name = 'chapa';
      const good = new THREE.Mesh(closed.geometry, new THREE.MeshStandardMaterial({ name: 'tinta-boa', map: new THREE.CanvasTexture(full) }));
      const noimg = new THREE.Mesh(closed.geometry, new THREE.MeshStandardMaterial({ name: 'rugosidade-sem-imagem', roughnessMap: new THREE.Texture() }));
      root.add(bad, good, noimg);
      const box = (x0, x1) => new THREE.Box3(new THREE.Vector3(x0, 0, 0), new THREE.Vector3(x1, 1, 1));
      return {
        closed: I.openEdges(closed), five: I.openEdges(five), nonIndexed: I.openEdges(nonIndexed), cyl: I.openEdges(cyl),
        tex: I.checkTextures(root),
        over: I.overlaps([{ name: 'barreira', box: box(0, 1) }, { name: 'casco', box: box(0.5, 2) }], [['barreira', 'casco']]),
        apart: I.overlaps([{ name: 'barreira', box: box(0, 1) }, { name: 'casco', box: box(3, 4) }], [['barreira', 'casco']]),
        touch: I.overlaps([{ name: 'barreira', box: box(0, 1) }, { name: 'casco', box: box(1, 2) }], [['barreira', 'casco']]),
        notPaired: I.overlaps([{ name: 'barreira', box: box(0, 1) }, { name: 'cais', box: box(0.5, 2) }], [['barreira', 'casco']]),
      };
    } catch (e) { return { err: e.message }; }
  });
  ok(!syn.err, 'integrity.js importa e roda' + (syn.err ? ': ' + syn.err : ''));
  if (!syn.err) {
    ok(syn.closed === 0, `caixa fechada: 0 arestas abertas (${syn.closed})`);
    ok(syn.five === 4, `caixa de 5 faces: 4 arestas abertas (${syn.five})`);
    ok(syn.nonIndexed === 0, `caixa sem índice também fecha depois de soldar (${syn.nonIndexed})`);
    ok(syn.cyl === 32, `cilindro sem tampas: 2 × 16 arestas abertas (${syn.cyl})`);
    ok(syn.tex.length === 2 && syn.tex.some(s => s.includes('tinta-vazia')) && syn.tex.some(s => s.includes('rugosidade-sem-imagem')), `texturas vazias acusadas pelo nome, a boa não (${syn.tex.join(', ')})`);
    ok(syn.over.length === 1 && syn.over[0].includes('barreira') && syn.over[0].includes('casco'), `caixas sobrepostas do par relatadas (${syn.over.join(', ')})`);
    ok(syn.apart.length === 0 && syn.touch.length === 0, 'separadas ou só encostando: nada');
    ok(syn.notPaired.length === 0, 'sobreposição fora dos pares não conta');
  }

  // ---------------------------------------------------------------- 2. mundo
  await page.goto(`http://localhost:${port}/index-3d.html`, { waitUntil: 'load', timeout: 600000 });
  await page.waitForFunction(() => window.__hf?.buildReady?.['estaleiro-world'], null, { timeout: 900000 });
  await page.evaluate(() => window.__hf.buildReady['estaleiro-world']);
  const cur = await page.evaluate(async () => {
    const I = await import('./assets/world/integrity.js');
    const { stateAt } = await import('./assets/world/director.js');
    const { ACTS } = await import('./assets/world/timeline.js');
    const world = window.__world;
    // rótulo do módulo: o campo do createWorld que guarda a raiz (parcel, yard, quayside…)
    const roots = new Map();
    for (const [k, v] of Object.entries(world)) { const o = v && (v.isObject3D ? v : v.group); if (o && o.isObject3D && o !== world.scene) roots.set(o, k); }
    const keyOf = (m) => {
      const p = []; let mod = 'cena';
      for (let x = m; x; x = x.parent) { if (roots.has(x)) { mod = roots.get(x); break; } if (x.name) p.unshift(x.name); }
      return `${mod}/${p.join('/') || '-'}|${m.geometry.type}|${m.geometry.attributes.position.count}`;
    };
    const edges = new Map(), offenders = new Map();
    for (const a of ACTS) {
      world.update(stateAt((a.t0 + a.t1) / 2)); world.scene.updateMatrixWorld(true);
      world.scene.traverseVisible(o => {
        if (!o.isMesh || !o.geometry || o.userData.open) return;
        const mats = [].concat(o.material); if (mats.every(m => !m.visible)) return;
        if (!edges.has(o.geometry.uuid)) edges.set(o.geometry.uuid, I.openEdges(o));
        if (edges.get(o.geometry.uuid) > 0) { const k = keyOf(o); (offenders.get(k) || offenders.set(k, new Set()).get(k)).add(o.uuid); }
      });
    }
    const openEdges = {}; [...offenders.keys()].sort().forEach(k => { openEdges[k] = offenders.get(k).size; });
    return { openEdges, textures: [...new Set(I.checkTextures(world.scene))].sort(), meshes: edges.size };
  });
  await b.close(); srv.close();
  ok(errs.length === 0, 'sem [pageerror]' + (errs.length ? ': ' + errs[0] : ''));

  if (WRITE) {
    fs.writeFileSync(EXC, JSON.stringify({
      _doc: 'Exceções do portão de integridade (Task 3). Só encolhem: cada task que refaz ou cria um modelo tira as entradas dele e não cria nenhuma. Chave = módulo/ancestrais nomeados|tipo de geometria|nº de vértices; valor = quantas malhas.',
      openEdges: cur.openEdges, textures: cur.textures,
    }, null, 1) + '\n');
    console.log(`lista gravada: ${Object.keys(cur.openEdges).length} chaves, ${Object.values(cur.openEdges).reduce((s, n) => s + n, 0)} malhas, ${cur.textures.length} texturas`);
  }
  const exc = JSON.parse(fs.readFileSync(EXC, 'utf8'));
  const total = (l) => Object.values(l.openEdges || {}).reduce((s, n) => s + n, 0) + (l.textures || []).length;
  const fresh = Object.entries(cur.openEdges).filter(([k, n]) => n > (exc.openEdges[k] || 0)).map(([k, n]) => `${k} ×${n}`);
  const solved = Object.entries(exc.openEdges).filter(([k, n]) => (cur.openEdges[k] || 0) < n).map(([k, n]) => `${k} (${n} → ${cur.openEdges[k] || 0})`);
  ok(!fresh.length, `nenhuma malha sólida nova com aresta aberta (${cur.meshes} geometrias vistas)` + (fresh.length ? ': ' + fresh.slice(0, 12).join('; ') : ''));
  ok(!solved.length, 'nenhuma exceção já resolvida na lista (tire-a do integrity-exceptions.json)' + (solved.length ? ': ' + solved.slice(0, 12).join('; ') : ''));
  const texFresh = cur.textures.filter(s => !exc.textures.includes(s)), texSolved = exc.textures.filter(s => !cur.textures.includes(s));
  ok(!texFresh.length, 'nenhuma textura vazia nova' + (texFresh.length ? ': ' + texFresh.join('; ') : ''));
  ok(!texSolved.length, 'nenhuma textura já resolvida na lista' + (texSolved.length ? ': ' + texSolved.join('; ') : ''));
  const prev = previousList();
  if (prev) {
    const grew = Object.entries(exc.openEdges).filter(([k, n]) => n > (prev.openEdges?.[k] || 0)).map(([k]) => k).concat(exc.textures.filter(s => !(prev.textures || []).includes(s)));
    ok(!grew.length && total(exc) <= total(prev), `a lista não cresceu em relação à versão anterior no git (${total(prev)} → ${total(exc)})` + (grew.length ? ': ' + grew.slice(0, 8).join('; ') : ''));
  } else console.log('INFO sem versão anterior da lista no git (criação do portão)');
  console.log(`INFO exceções: ${Object.keys(exc.openEdges).length} chaves, ${total(exc)} itens`);

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
});
