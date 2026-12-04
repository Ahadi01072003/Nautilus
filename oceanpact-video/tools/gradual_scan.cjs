// node tools/gradual_scan.cjs <t0> <t1> [fps=30] [--frames] [--movers] — varredura "nada do nada" (spec §9.6).
// Percorre o filme quadro a quadro com a câmera do diretor (world.update(stateAt(t))) e acompanha:
//  • pessoas (userData.actor) e equipamentos móveis (userData.prop, userData.vmax em m/s): visibilidade efetiva, se estão no
//    quadro, posição e escala — saltos (> vmax·dt) e mudança de escala dentro do quadro são violações. A posição é medida no
//    referencial do portador (o ancestral marcado mais próximo: o tripulante no navio, o operador na empilhadeira); sem
//    portador, no mundo. O portador é lido a cada quadro: carga que troca de mãos (cais → gancho → convés) é medida no quadro
//    da troca com a posição anterior levada ao referencial do portador novo;
//  • toda malha/linha/ponto do mundo: troca de visibilidade efetiva entre dois quadros sem corte de câmera é candidata a pop;
//    a candidata vira violação se desenhar o quadro com e sem a troca muda pixels (o que está escondido atrás de algo não conta).
// Ficam de fora: subárvores com userData.fx (efeito de luz/partícula: faísca, névoa, anel de sonar), userData.reveal (entrada por
// varredura, ex. o interior revelado pelo corte) e as camadas do raio-X (xrayTwin/xrayFar), testadas em test_xray_world.
// Módulo: scan({ t0, t1, fps, frames, movers }) → { pops, jumps, scales, tracked, movers?, frames? }. CLI imprime o JSON.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '..', 'hf');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.css': 'text/css' };

async function scan({ t0 = 0, t1, fps = 30, frames = false, movers = false } = {}) {
  const srv = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await b.newPage({ viewport: { width: 480, height: 270 } });
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.addInitScript(() => { window.__hyperframes = { getVariables: () => ({ quality: 'preview' }) }; });
    await page.goto(`http://localhost:${srv.address().port}/index-3d.html`, { waitUntil: 'load', timeout: 600000 });
    await page.waitForFunction(() => window.__hf?.buildReady?.['estaleiro-world'], null, { timeout: 900000 });
    await page.evaluate(() => window.__hf.buildReady['estaleiro-world']);
    const out = await page.evaluate(async ({ t0, t1, fps, frames, movers }) => {
      const THREE = await import('three');
      const { stateAt, CAM_CUTS, DURATION } = await import('./assets/world/director.js');
      const w = window.__world, scene = w.scene, cam = w.camera, R = window.__renderer;
      if (t1 == null) t1 = DURATION;
      const r3 = v => Math.round(v * 1000) / 1000;
      // ---------- inventário ----------
      const tagOf = (o) => o.userData.actor ? 'actor' : o.userData.prop ? 'prop' : null;
      const exempt = (o) => { for (let p = o; p; p = p.parent) { const u = p.userData; if (u.fx || u.reveal || u.xrayTwin || u.xrayFar) return true; } return false; };
      const ownerOf = (o) => {
        for (let p = o; p; p = p.parent) if (tagOf(p)) return p.userData.actor || p.userData.prop;
        const names = []; for (let p = o; p && p !== scene; p = p.parent) if (p.name) names.push(p.name);
        return names.slice(-2).reverse().join('/') || o.type;
      };
      const carrierOf = (o) => { for (let p = o.parent; p; p = p.parent) if (tagOf(p)) return p; return null; };   // ancestral marcado mais próximo
      const drawables = [], tracked = [];
      scene.traverse(o => {
        if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && !exempt(o)) drawables.push(o);
        if (tagOf(o)) tracked.push(o);
      });
      const di = new Map(drawables.map((o, i) => [o, i])), ti = new Map(tracked.map((o, i) => [o, i]));
      const vis = new Uint8Array(drawables.length), prev = new Uint8Array(drawables.length), tvis = new Uint8Array(tracked.length);
      const walk = (o, v) => { v = v && o.visible; const i = di.get(o); if (i !== undefined) vis[i] = v ? 1 : 0; const k = ti.get(o); if (k !== undefined) tvis[k] = v ? 1 : 0; for (const c of o.children) walk(c, v); };
      // ---------- geometria de quadro ----------
      const box = new THREE.Box3(), v3 = new THREE.Vector3(), frustum = new THREE.Frustum(), pm = new THREE.Matrix4();
      const areaOf = (b3) => {   // fração da tela coberta pela caixa projetada (1 se a caixa cruza o plano próximo e está no frustum)
        if (b3.isEmpty() || !frustum.intersectsBox(b3)) return 0;
        let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
        for (let k = 0; k < 8; k++) {
          v3.set(k & 1 ? b3.max.x : b3.min.x, k & 2 ? b3.max.y : b3.min.y, k & 4 ? b3.max.z : b3.min.z).applyMatrix4(cam.matrixWorldInverse);
          if (v3.z > -cam.near) return 1;
          v3.applyMatrix4(cam.projectionMatrix);
          x0 = Math.min(x0, v3.x); x1 = Math.max(x1, v3.x); y0 = Math.min(y0, v3.y); y1 = Math.max(y1, v3.y);
        }
        const w_ = Math.max(0, Math.min(1, x1) - Math.max(-1, x0)), h_ = Math.max(0, Math.min(1, y1) - Math.max(-1, y0));
        return (w_ * h_) / 4;
      };
      const boxOf = (o) => { box.makeEmpty(); box.expandByObject(o, false); return box; };
      // ---------- render de verificação (pixels com e sem a troca) ----------
      const rt = new THREE.WebGLRenderTarget(320, 180, { type: THREE.UnsignedByteType });
      const bufA = new Uint8Array(320 * 180 * 4), bufB = new Uint8Array(320 * 180 * 4);
      const snap = (buf) => { const old = R.getRenderTarget(); R.setRenderTarget(rt); R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, 320, 180, buf); R.setRenderTarget(old); };
      const diffFrac = () => { let n = 0; for (let i = 0; i < bufA.length; i += 4) if (Math.abs(bufA[i] - bufB[i]) > 10 || Math.abs(bufA[i + 1] - bufB[i + 1]) > 10 || Math.abs(bufA[i + 2] - bufB[i + 2]) > 10) n++; return n / (320 * 180); };
      // ---------- laço ----------
      const N = Math.round((t1 - t0) * fps), dt = 1 / fps;
      const pops = [], jumps = [], scales = [], frameLog = [], seen = {}, perf = { update: 0, rest: 0, flips: 0 };
      const lastPos = tracked.map(() => new THREE.Vector3()), lastW = tracked.map(() => new THREE.Vector3()), lastC = tracked.map(() => null), lastScale = new Float64Array(tracked.length), lastIn = new Uint8Array(tracked.length), lastV = new Uint8Array(tracked.length);
      const local0 = movers ? new Map() : null, moved = movers ? new Map() : null;
      const ws = new THREE.Vector3(), tp = new THREE.Vector3(), tw = new THREE.Vector3(), pp = new THREE.Vector3();   // tp: posição medida (v3 é rascunho de areaOf)
      for (let i = 0; i <= N; i++) {
        const t = t0 + i * dt, q0 = performance.now(), s = stateAt(t);
        w.update(s); scene.updateMatrixWorld(true); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
        perf.update += performance.now() - q0; const q1 = performance.now();
        frustum.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        walk(scene, true);
        const cut = i > 0 && CAM_CUTS.some(c => c > t - dt + 1e-9 && c <= t + 1e-9);
        const fr = frames ? { t: r3(t), cut, objs: {} } : null;
        // pessoas e equipamentos
        tracked.forEach((o, k) => {
          const id = o.userData.actor || o.userData.prop, v = tvis[k] === 1;
          o.getWorldPosition(tw); o.getWorldScale(ws); tp.copy(tw);
          const inF = v ? areaOf(boxOf(o)) > 0.0005 : false, sc = ws.x, car = carrierOf(o);
          if (car) car.worldToLocal(tp);   // velocidade relativa ao portador
          // troca de portador: a posição do quadro anterior (mundo) vai para o referencial do portador novo
          const prevP = car === lastC[k] ? lastPos[k] : (car ? car.worldToLocal(pp.copy(lastW[k])) : pp.copy(lastW[k]));
          if (i > 0 && !cut && v && lastV[k] && (inF || lastIn[k])) {
            const vmax = o.userData.vmax ?? (o.userData.actor ? 3 : 12), d = tp.distanceTo(prevP);
            if (d > vmax * dt + 0.02) jumps.push({ id, kind: 'salto', t: r3(t), d: r3(d), vmax });
            if (Math.abs(sc / (lastScale[k] || sc) - 1) > 0.005) scales.push({ id, kind: 'escala', t: r3(t), from: r3(lastScale[k]), to: r3(sc) });
          }
          if (fr) fr.objs[id] = { vis: v, inFrame: inF, pos: tp.toArray().map(r3), scale: r3(sc) };
          (seen[id] ||= { kind: tagOf(o), frames: 0 }).frames += v && inF ? 1 : 0;
          lastPos[k].copy(tp); lastW[k].copy(tw); lastC[k] = car; lastScale[k] = sc; lastIn[k] = inF ? 1 : 0; lastV[k] = v ? 1 : 0;
        });
        // trocas de visibilidade de qualquer malha
        if (i > 0 && !cut) {
          const flips = [];
          for (let j = 0; j < vis.length; j++) if (vis[j] !== prev[j]) flips.push(j);
          perf.flips += flips.length;
          if (flips.length) {
            const groups = new Map();
            for (const j of flips) { const o = drawables[j]; if (areaOf(boxOf(o)) <= 0) continue; const id = ownerOf(o); (groups.get(id) || groups.set(id, []).get(id)).push(j); }
            let shot = false;
            for (const [id, js] of groups) {
              if (!shot) { snap(bufA); shot = true; }
              for (const j of js) drawables[j].visible = !drawables[j].visible;   // volta ao estado do quadro anterior (o pai segue visível)
              snap(bufB);
              for (const j of js) drawables[j].visible = !drawables[j].visible;
              const f = diffFrac();
              if (f > 0.0005) {
                const o = drawables[js[0]], chain = []; for (let p = o; p && p !== scene; p = p.parent) chain.push(p.name || p.type);
                const c = boxOf(o).getCenter(v3).toArray().map(v => Math.round(v * 10) / 10);
                pops.push({ id, kind: 'pop', t: r3(t), px: r3(f * 100), dir: vis[js[0]] ? 'aparece' : 'some', n: js.length, path: chain.reverse().join(' > '), at: c, mat: o.material?.type });
              }
            }
          }
        }
        prev.set(vis); perf.rest += performance.now() - q1;
        // objetos que andam (> 1 m) sem marca: posição no referencial do pai — quem muda a própria posição anda; peça articulada que só
        // gira numa junta (lanço do portaló, porta do caminhão) não anda, e um grupo que anda é apontado ele mesmo (os filhos saem da
        // lista). Os filhos de uma pessoa ou de um equipamento marcado (braços, pernas, peças na mão; lança telescópica, haste de
        // cilindro, garfos, cabos do guindaste) são articulação do portador, acompanhado ele mesmo; carga ou gancho que leva carga
        // de um lugar a outro recebe marca própria
        if (movers && i % fps === 0) scene.traverse(o => {
          if (!o.parent || o.isCamera || o.isLight || exempt(o) || tagOf(o)) return;   // a própria cena não tem referencial
          if (carrierOf(o)) return;
          const p = o.getWorldPosition(new THREE.Vector3()); o.parent.worldToLocal(p);
          const p0 = local0.get(o); if (!p0) { local0.set(o, p); return; }
          const d = p.distanceTo(p0); if (d > 1 && (moved.get(o) || 0) < d) moved.set(o, d);
        });
        if (fr) frameLog.push(fr);
      }
      const actorOf = (o) => { for (let p = o; p; p = p.parent) if (p.userData.actor) return p.userData.actor; return null; };
      const figures = []; scene.traverse(o => { if (o.userData.figure) figures.push({ name: o.name, actor: actorOf(o) }); });
      const res = { figures, t0, t1, fps, perf: { update: Math.round(perf.update), rest: Math.round(perf.rest), flips: perf.flips }, drawables: drawables.length, tracked: seen, pops, jumps, scales };
      if (movers) res.movers = [...moved].filter(([o]) => ![...moved.keys()].some(p => p !== o && (() => { for (let q = o.parent; q; q = q.parent) if (q === p) return true; return false; })()))
        .map(([o, d]) => { const chain = []; for (let p = o; p && p !== scene; p = p.parent) chain.push(p.name || p.type); return { id: ownerOf(o), path: chain.reverse().join(' > '), type: o.type, d: r3(d) }; });
      if (frames) res.frames = frameLog;
      return res;
    }, { t0, t1, fps, frames, movers });
    out.errs = errs;
    return out;
  } finally { await b.close(); srv.close(); }
}

module.exports = { scan };

if (require.main === module) {
  const a = process.argv.slice(2), flags = a.filter(x => x.startsWith('--')), nums = a.filter(x => !x.startsWith('--')).map(Number);
  scan({ t0: nums[0] ?? 0, t1: nums[1], fps: nums[2] || 30, frames: flags.includes('--frames'), movers: flags.includes('--movers') })
    .then(r => { console.log(JSON.stringify(r)); })
    .catch(e => { console.error(e); process.exit(1); });
}
