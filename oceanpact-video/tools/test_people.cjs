// node tools/test_people.cjs — pessoas e manutenção externa (people.js + camada do costado em vessels.js):
//   1.1 equipe chega andando, monta manta, extintor, etiqueta de PT e vigia; só então o arco (cordão cresce atrás da tocha e esfria);
//   2.3/2.1 plataforma elevatória chega rodando, sapatas, pintor embarca no chão e prende o talabarte; jato → primer → tinta num painel
//       pelo campo de cobertura no tempo (coat.js), névoa só nas passadas; resto do casco pintado fora de quadro; só acima da linha d'água;
//   2.4 convés: corte pelo contorno, chapa trocada, esmerilhadeira depois e antiderrapante com rolo; técnico e vigia do tanque (6.2);
//   mergulhador (Task 9) pronto e oculto; EPI completo e proporções humanas; câmera nunca dentro das pessoas e equipamentos.
// Sonda: peopleDemo(tex) monta o Parcel no berço + interior + pessoas + raio-X.
// v2 (Task 5) — pessoa articulada: person({ ppe, seed }) com altura 1,70–1,85 m, corpo de formas contínuas (malhas fechadas,
//   normais para fora, nenhuma BoxGeometry), EPI por tipo, poses que mexem as juntas, caminhada periódica e cabeça sem
//   rosto detalhado; os personagens das cenas (peopleLineup) e o operário do kit (equipment.worker) também fechados.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
// ---------------------------------------------------------------- v2: pessoa articulada (no navegador)
const fs = require('fs'), http = require('http');
const HF = path.join(__dirname, '..', 'hf');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.css': 'text/css', '.hdr': 'application/octet-stream', '.ttf': 'font/ttf' };
const BLANK = `<!doctype html><html><head><script type="importmap">{ "imports": { "three": "./assets/vendor/three/build/three.module.js", "three/addons/": "./assets/vendor/three/addons/" } }</script></head><body></body></html>`;
function personChecks() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = req.url.split('?')[0];
      if (u === '/__people.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(BLANK); return; }
      const p = path.join(HF, decodeURIComponent(u));
      fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
    });
    srv.listen(0, async () => {
      const { chromium } = require('playwright');
      const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
      const page = await b.newPage(); const errs = [];
      page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
      await page.goto(`http://localhost:${srv.address().port}/__people.html`);
      const r = await page.evaluate(async () => {
        try {
          const THREE = await import('three');
          const P = await import('./assets/world/people.js'), E = await import('./assets/world/equipment.js');
          const { openEdges } = await import('./assets/world/integrity.js');
          if (typeof P.person !== 'function') return { err: 'people.js não exporta person({ ppe, seed })' };
          // volume com sinal da malha fechada: > 0 quando as normais (ordem dos vértices) apontam para fora
          const vol = (g) => { const p = g.attributes.position, ix = g.index ? g.index.array : [...Array(p.count).keys()]; let v = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); for (let i = 0; i < ix.length; i += 3) { a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2]); v += a.dot(b.clone().cross(c)) / 6; } return v; };
          const meshes = (o) => { const out = []; o.traverse(m => { if (m.isMesh) out.push(m); }); return out; };
          const audit = (list) => ({ open: list.filter(m => openEdges(m) > 0).map(m => `${m.name}:${openEdges(m)}`), inverted: list.filter(m => vol(m.geometry) <= 0).map(m => m.name),
            boxes: list.filter(m => m.geometry.type === 'BoxGeometry' || (m.userData.types || []).includes('BoxGeometry')).map(m => m.name) });
          const out = { ppe: {} };
          for (const ppe of ['weld', 'paint', 'inspect', 'diver', 'lookout', 'crew']) {
            const p = P.person({ ppe, seed: 0 }), list = meshes(p.group);
            const pele = list.filter(m => m.name === 'pele');
            out.ppe[ppe] = { api: ['group', 'rig', 'pose', 'height'].filter(k => p[k] === undefined), heights: [0, 1, 2, 3, 4].map(seed => P.person({ ppe, seed }).height),
              gear: [...new Set(list.map(m => m.name))], ...audit(list),
              face: list.filter(m => /rosto|olho|nariz|boca|orelha|sobrancelha|cabelo|labio/.test(m.name)).map(m => m.name),
              headTypes: [...new Set(pele.flatMap(m => m.userData.types || [m.geometry.type]))] };
          }
          // poses: juntas (joelhos, tornozelos, pulsos, cabeça) mudam; caminhada periódica em u; segmentos rígidos
          const p = P.person({ ppe: 'crew', seed: 3 }), r = p.rig;
          const joints = () => [...['l', 'r'].flatMap(s => [r.pts.knees[s], r.pts.ankles[s], r.arms[s].wrist]), r.pts.head].flatMap(v => v.toArray());
          const d = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
          const bones = () => ['l', 'r'].flatMap(s => [r.pts.hips[s].distanceTo(r.pts.knees[s]), r.pts.knees[s].distanceTo(r.pts.ankles[s])]);
          p.pose('idle'); const idle = joints(), b0 = bones();
          out.poses = {};
          for (const n of ['walk', 'work', 'kneel', 'reach', 'carry', 'point']) { p.pose(n, n === 'walk' || n === 'work' ? 0.25 : 1); out.poses[n] = +d(joints(), idle).toFixed(3); }
          p.pose('walk', 0); const w0 = joints(); p.pose('walk', 1); const w1 = joints(); p.pose('walk', 0.37); const wa = joints(); p.pose('walk', 2.37); const wb = joints(); p.pose('walk', 0.5); const wh = joints();
          out.walk = { period: d(w0, w1) + d(wa, wb), half: +d(w0, wh).toFixed(3), bones: Math.max(...bones().map((v, i) => Math.abs(v - b0[i]))) };
          p.pose('kneel', 0); out.kneel0 = d(joints(), idle); p.pose('kneel', 1); out.kneelPelvis = +r.pts.pelvis.y.toFixed(3);
          // personagens das cenas (vitrine) e operário do kit
          const BODY = ['macacao', 'roupa-seca', 'pele', 'capacete', 'capuz', 'mascara', 'luvas', 'botas', 'faixas', 'oculos', 'respirador', 'cinto', 'lanterna', 'capacete-mergulho', 'nadadeiras', 'cilindro', 'jaqueta-fr', 'colete', 'talabarte', 'mangueira', 'umbilical'];
          const lu = P.peopleLineup(); out.lineup = audit(meshes(lu.group).filter(m => BODY.includes(m.name)));
          const w = E.worker(0); w.updateMatrixWorld(true); const wb3 = new THREE.Box3().setFromObject(w, true);
          out.worker = { ...audit(meshes(w)), height: +(wb3.max.y - wb3.min.y).toFixed(3) };
          return out;
        } catch (e) { return { err: e.message + ' ' + e.stack }; }
      });
      await b.close(); srv.close(); resolve({ r, errs });
    });
  });
}

const T = [0, rel('s3.4', 3), rel('section', 1.5), rel('s1.1', -1.5), rel('s1.1', 0.6), rel('s1.1', 1.0), rel('s1.1', 1.5), rel('s1.1', 2.5), rel('s1.1', 2.9), rel('s1.2', 1),
  rel('s6.2', 1.5), rel('s6.2', 3.1), rel('s6.4', -0.5), rel('s6.4', 1.7), rel('s2.3', 0.7), rel('s2.3', 1.5), rel('s2.3', 2.1), rel('s2.3', 2.8), rel('s2.1', 0.5), rel('s2.1', 1.5), rel('s2.1', 2.5),
  rel('s2.4', 0.6), rel('s2.4', 1.2), rel('s2.4', 1.7), rel('s2.4', 2.3), rel('s2.4', 2.9), rel('s2.2', 1.667), rel('dossier', 0.7)];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'people.js', 'peopleDemo', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 400000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-300))}`);
const g = (t) => S[t] || {};
const at = (t, k) => (g(t).at || {})[k] || {};
const NAMES = ['welder', 'fireWatch', 'painter', 'tankTech', 'hatchWatch', 'diver'];
const h2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

ok(NAMES.every(k => Array.isArray(at(rel('s1.1', 1.5), k).pos)), `people.at expõe ${NAMES.join(', ')}`);
// EPI: cada peça é uma malha nomeada dentro do personagem
const NEED = {
  welder: ['mascara', 'jaqueta-fr', 'luvas', 'botas'], fireWatch: ['capacete', 'oculos', 'luvas', 'botas', 'extintor'],
  painter: ['capacete', 'respirador', 'oculos', 'luvas', 'botas', 'cinto', 'talabarte'], tankTech: ['capacete', 'respirador', 'lanterna', 'detector', 'luvas', 'botas', 'cinto'],
  hatchWatch: ['capacete', 'detector', 'radio', 'luvas', 'botas'], diver: ['capacete-mergulho', 'umbilical', 'roupa-seca', 'nadadeiras'],
};
const miss = Object.entries(NEED).flatMap(([k, list]) => list.filter(p => !(at(rel('s1.1', 1.5), k).gear || []).includes(p)).map(p => `${k}:${p}`));
ok(miss.length === 0, `EPI completo em cada personagem (${miss.join(', ') || 'ok'})`);
// proporções: em pé 1,70–1,95 m (com capacete); ajoelhado 1,0–1,4 m; mãos nas ferramentas (pegada ≤ 4 cm)
const tall = ['fireWatch', 'painter', 'tankTech', 'hatchWatch'].map(k => [k, at(rel('s1.1', 1.5), k).height]);
ok(tall.every(([, h]) => h >= 1.7 && h <= 1.95) && at(rel('s1.1', 1.5), 'welder').height >= 1.0 && at(rel('s1.1', 1.5), 'welder').height <= 1.4,
  `proporções humanas (${[...tall, ['welder', at(rel('s1.1', 1.5), 'welder').height]].map(([k, h]) => `${k} ${h}`).join(', ')})`);
const grips = NAMES.filter(k => k !== 'diver').map(k => [k, at(rel('s1.1', 1.5), k).grip]);
ok(grips.every(([, v]) => typeof v === 'number' && v <= 0.04), `mãos nas ferramentas (${grips.map(([k, v]) => `${k} ${v}`).join(', ')})`);

// 1.1 trabalho a quente (spec §9.6): a equipe chega andando, monta manta, extintor, etiqueta de PT e vigia; o arco só com os quatro
const W = (t) => g(t).weld || {};
const W11 = [rel('s1.1', -1.5), rel('s1.1', 0.6), rel('s1.1', 1.0), rel('s1.1', 1.5), rel('s1.1', 2.5), rel('s1.1', 2.9)];
ok(W(rel('s1.1', 1.5)).sparks > 0.5 && W(rel('s1.1', 1.5)).arc > 0 && W(rel('s1.1', 2.5)).arc > 0, `1.1: faíscas e luz do arco no beat (${W(rel('s1.1', 1.5)).sparks}, ${W(rel('s1.1', 1.5)).arc})`);
ok([rel('s3.4', 3), rel('section', 1.5), rel('s1.1', -1.5), rel('s1.1', 0.6), rel('s1.2', 1)].every(t => W(t).sparks === 0 && W(t).arc === 0), 'sem faíscas fora da solda (nem na chegada, nem na montagem)');
const four = (w) => w.lookout === true && w.blanket === true && w.extinguisher === true && w.ptTag === true;
ok(W11.every(t => !(W(t).arc > 0) || four(W(t))) && four(W(rel('s1.1', 1.5))), `arco só com vigia, manta, extintor e etiqueta de PT (${W11.map(t => `${t}: arco ${W(t).arc} vigia ${W(t).lookout} manta ${W(t).blanket} extintor ${W(t).extinguisher} PT ${W(t).ptTag}`).join(' | ')})`);
ok(!W(rel('s1.1', -1.5)).blanket && !W(rel('s1.1', -1.5)).ptTag && !W(rel('s1.1', 0.6)).lookout, `manta e PT montadas na hora, vigia em posição só depois (${JSON.stringify(W(rel('s1.1', 0.6)))})`);
ok(at(rel('s1.1', -1.5), 'welder').visible && at(rel('s1.1', -1.5), 'fireWatch').visible && at(rel('s3.4', 3), 'welder').visible, 'equipe de solda sempre presente (chega andando, nada aparece do nada)');
// o soldador traz a manta no ombro e a estende antes de pegar a tocha: a chegada é medida desde o portaló (rel('s3.4', 3))
const wPath = W11.map(t => at(t, 'welder').pos), wFar = at(rel('s3.4', 3), 'welder').pos, wd0 = Math.hypot(wFar[0] - wPath[3][0], wFar[2] - wPath[3][2]);
ok(wd0 > 3, `soldador chega andando ao posto (${wd0.toFixed(2)} m entre o portaló e o arco)`);
const fw = at(rel('s1.1', 1.5), 'fireWatch'), wd = at(rel('s1.1', 1.5), 'welder'), dx = wd.pos?.[0] - fw.pos?.[0], dz = wd.pos?.[2] - fw.pos?.[2], dl = Math.hypot(dx, dz);
ok(dl >= 0.8 && dl <= 2.5 && (fw.facing?.[0] * dx + fw.facing?.[1] * dz) / dl > 0.6, `vigia de fogo ao lado do soldador e olhando para ele (${dl?.toFixed?.(2)} m)`);
ok(W(rel('s1.1', 1.5)).tag > 0.5 && W(rel('s1.1', 1.5)).zone > 0.5 && W(rel('s3.4', 3)).zone === 0, `etiqueta de PT e zona de trabalho a quente com safety['1.1'] (${W(rel('s1.1', 1.5)).tag}, ${W(rel('s1.1', 1.5)).zone})`);
const bead = W11.map(t => W(t).bead);
ok(bead.every((v, i) => i === 0 || v >= bead[i - 1] - 1e-9) && bead[2] === 0 && bead[4] > bead[3] && bead[5] > 0.95, `cordão cresce só durante o arco (${bead})`);

// 2.3 / 2.1 plataforma, pintor e costado (cobertura no tempo, coat.js)
const P = (t) => g(t).platform || {}, C = (t) => g(t).coat || {};
const S23 = [rel('s6.4', -0.5), rel('s6.4', 1.7), rel('s2.3', 0.7), rel('s2.3', 1.5), rel('s2.3', 2.1), rel('s2.3', 2.8), rel('s2.1', 0.5), rel('s2.1', 1.5), rel('s2.1', 2.5), rel('s2.4', 0.6)];
const tr = S23.map(t => C(t).treat), pa = S23.map(t => C(t).paint);
ok(tr.every((v, i) => typeof v === 'number' && (i === 0 || v >= tr[i - 1] - 1e-9)) && pa.every((v, i) => typeof v === 'number' && (i === 0 || v >= pa[i - 1] - 1e-9)) && tr[0] === 0 && tr[5] > 0.6 && pa[5] === 0 && pa[8] > 0.6,
  `frentes do tratamento e da pintura monotônicas (treat ${tr}; paint ${pa})`);
ok(g(rel('s2.3', 0.7)).dust > 0 && P(rel('s2.3', 0.7)).tool === 'jato', `2.3: jateamento com poeira (${g(rel('s2.3', 0.7)).dust}, ${P(rel('s2.3', 0.7)).tool})`);
ok(P(rel('s2.3', 2.1)).mist > 0.3 && P(rel('s2.3', 2.1)).mistColor === 'primer' && g(rel('s2.3', 2.1)).dust >= 0, `2.3: primer com névoa cinza (${P(rel('s2.3', 2.1)).mist}, ${P(rel('s2.3', 2.1)).mistColor})`);
ok([rel('s2.1', 0.5), rel('s2.1', 1.5)].every(t => g(t).mist > 0.3 && P(t).mistColor === 'tinta' && P(t).lifeline === true), `2.1: plataforma com linha de vida presa e névoa de tinta (${[rel('s2.1', 0.5), rel('s2.1', 1.5)].map(t => `${g(t).mist} ${P(t).mistColor} ${P(t).lifeline}`)})`);
ok([0, rel('s3.4', 3), rel('s2.3', 1.5), rel('s2.1', 2.5), rel('s2.4', 1.2), rel('s2.2', 1.667)].every(t => !(g(t).mist > 0)), 'sem névoa fora das passadas (viradas, troca de ferramenta, descida)');
const hitErr = [rel('s2.3', 0.7), rel('s2.3', 2.1), rel('s2.1', 0.5), rel('s2.1', 1.5)].map(t => P(t).nozzleErr);
ok(hitErr.every(e => typeof e === 'number' && e < 0.1), `o jato da ferramenta na mão atinge o costado no ponto do campo de cobertura (erro ${hitErr} m)`);
ok(P(rel('s2.3', 0.7)).floorY >= 4.4 && P(rel('s2.1', 1.5)).floorY >= 4.4 && P(rel('s6.4', -0.5)).raise === 0 && P(rel('s2.2', 1.667)).raise === 0, `acesso em altura: cesto ≥ 1,9 m acima do cais trabalhando, no chão fora (${P(rel('s2.3', 0.7)).floorY}, ${P(rel('s2.1', 1.5)).floorY})`);
ok(P(rel('s6.4', 1.7)).aboard === true && P(rel('s6.4', 1.7)).raise === 0 && P(rel('s2.3', 0.7)).clipped === true && typeof P(rel('s2.1', 1.5)).lanyard === 'number' && P(rel('s2.1', 1.5)).lanyard < 0.05,
  `pintor embarca no chão e sobe com o talabarte preso ao ponto de ancoragem (${P(rel('s6.4', 1.7)).aboard}, ${P(rel('s2.1', 1.5)).lanyard})`);
ok(at(rel('s6.4', -0.5), 'painter').visible && !P(rel('s6.4', -0.5)).aboard && P(rel('s2.4', 1.2)).aboard === false, 'pintor anda até o cesto e sai dele depois (sempre presente)');
ok(C(rel('s3.4', 3)).sides === 2 && C(rel('s3.4', 3)).minY >= 1.25 - 1e-3 && C(rel('s2.2', 1.667)).paint === 1, `camadas nos dois bordos, só acima da linha d'água (bota em 1,25 m; mínimo ${C(rel('s3.4', 3)).minY}); casco todo pintado depois`);
ok(C(rel('s3.4', 3)).streaksCoat === true, 'escorridos de ferrugem do casco somem onde o costado é jateado (mesmo campo de cobertura)');

// 2.4 convés: corte pelo contorno, chapa trocada, esmerilhamento e antiderrapante com rolo
const PL = (t) => g(t).plate || {};
const S24 = [rel('s2.4', 0.6), rel('s2.4', 1.2), rel('s2.4', 1.7), rel('s2.4', 2.3), rel('s2.4', 2.9)];
const cut = S24.map(t => PL(t).cut), rep = S24.map(t => PL(t).replaced), gr = S24.map(t => g(t).grinder ?? -1), ns = S24.map(t => g(t).nonslip ?? -1);
ok(cut[0] > 0.5 && cut[0] < 1 && cut[1] === 1 && PL(rel('s3.4', 3)).cut === 0, `corte avança pelo contorno (${cut}; antes ${PL(rel('s3.4', 3)).cut})`);
ok(rep[0] === 0 && rep[1] === 0 && rep[3] === 1 && rep[4] === 1 && PL(rel('s3.4', 3)).replaced === 0, `chapa trocada 0 → 1 no beat (${rep})`);
ok(gr[0] === 0 && gr[1] === 0 && gr[3] > 0 && S24.every((t, i) => !(gr[i] > 0) || rep[i] === 1), `esmerilhadeira com faíscas só depois da chapa nova (${gr})`);
ok(ns[0] === 0 && ns[3] >= 0 && ns[4] > 0.3 && ns[4] >= ns[3], `antiderrapante entra com rolo no fim (${ns})`);

// 6.2 tanque e mergulhador
// v2 (Task 11): técnico e vigia são animados; as vagas são os postos da coreografia, ocupados ao fim da descida (rel(s6.2, 3,1))
const tk = g(rel('s6.2', 3.1)).tank || {};
ok(tk.tankTech < 0.05 && tk.hatchWatch < 0.05 && tk.placeholders === 0, `técnico e vigia nas vagas do tanque, sem os bonecos provisórios (${tk.tankTech}, ${tk.hatchWatch}, ${tk.placeholders})`);
ok(tk.clipped === true, 'personagens do tanque cortados pelo raio-X como o resto do interior');
ok(at(rel('s1.1', 1.5), 'diver').visible === false, 'mergulhador pronto e oculto até a Task 9');
const X = g(rel('s1.1', 1.5)).xray || {};
ok(X.weldReal === true && X.deckXray === true, 'solda sempre real durante o raio-X; peças do convés seguem o raio-X do navio');
ok(X.painterReal === true, 'pintor do cais fora do corte do raio-X do interior (materiais compartilhados com o tanque não são alterados no lugar)');

// câmera: nunca dentro de pessoas, plataforma ou peças (caixas do mundo na pose do instante mais próximo sondado)
(async () => {
  const { r: V2, errs } = await personChecks();
  ok(!V2.err, 'person() do people.js monta os seis tipos de EPI' + (V2.err ? ': ' + V2.err : ''));
  if (!V2.err) {
    const E = Object.entries(V2.ppe);
    ok(E.every(([, v]) => !v.api.length), `person() devolve { group, rig, pose, height } (${E.map(([k, v]) => v.api.length ? k + ' sem ' + v.api : '').filter(Boolean).join(', ') || 'ok'})`);
    ok(E.every(([, v]) => v.heights.every(h => h >= 1.7 && h <= 1.85)), `altura entre 1,70 e 1,85 m em todas as sementes (${E.map(([k, v]) => `${k} ${Math.min(...v.heights)}–${Math.max(...v.heights)}`).join(', ')})`);
    ok(E.every(([, v]) => !v.open.length), `corpo e EPI em malhas fechadas, sem buraco (${E.flatMap(([k, v]) => v.open.map(x => k + ':' + x)).slice(0, 6).join(', ') || 'ok'})`);
    ok(E.every(([, v]) => !v.inverted.length), `normais para fora em todas as malhas (${E.flatMap(([k, v]) => v.inverted.map(x => k + ':' + x)).slice(0, 6).join(', ') || 'ok'})`);
    ok(E.every(([, v]) => !v.boxes.length), `nenhuma peça é caixa de quina viva (BoxGeometry) (${E.flatMap(([k, v]) => v.boxes.map(x => k + ':' + x)).join(', ') || 'ok'})`);
    const NEED2 = { weld: ['macacao', 'faixas', 'luvas', 'botas', 'mascara'], paint: ['macacao', 'faixas', 'luvas', 'botas', 'capacete', 'respirador', 'cinto'], inspect: ['macacao', 'faixas', 'luvas', 'botas', 'capacete', 'oculos'],
      diver: ['roupa-seca', 'cilindro', 'capacete-mergulho'], lookout: ['macacao', 'faixas', 'luvas', 'botas', 'capacete'], crew: ['macacao', 'faixas', 'luvas', 'botas', 'capacete'] };
    const miss2 = Object.entries(NEED2).flatMap(([k, list]) => list.filter(p => !V2.ppe[k].gear.includes(p)).map(p => `${k}:${p}`));
    ok(miss2.length === 0, `EPI por tipo: macacão com faixas, capacete, luvas e botas; mergulhador com roupa e cilindro; soldador com máscara (${miss2.join(', ') || 'ok'})`);
    ok(E.every(([, v]) => !v.face.length && v.headTypes.every(t => ['SphereGeometry', 'CylinderGeometry'].includes(t))), `cabeça lisa, sem malha de rosto detalhada (${E.map(([k, v]) => v.face.concat(v.headTypes.filter(t => !['SphereGeometry', 'CylinderGeometry'].includes(t)))).flat().join(', ') || 'ovoide + pescoço'})`);
    const PS = Object.entries(V2.poses);
    ok(PS.every(([, v]) => v > 0.05), `as poses mexem as juntas (${PS.map(([k, v]) => `${k} ${v} m`).join(', ')})`);
    ok(V2.walk.period < 1e-6 && V2.walk.half > 0.1, `caminhada periódica em u (u e u + 1 iguais: ${V2.walk.period.toExponential(1)}; meio ciclo muda ${V2.walk.half} m)`);
    ok(V2.walk.bones < 1e-6, `coxa e canela de comprimento fixo em qualquer pose (${V2.walk.bones.toExponential(1)})`);
    ok(V2.kneel0 < 1e-9 && V2.kneelPelvis < 0.6, `ajoelhar: u = 0 é a pose parada, u = 1 baixa a pélvis (${V2.kneelPelvis} m)`);
    ok(!V2.lineup.open.length && !V2.lineup.inverted.length && !V2.lineup.boxes.length, `personagens das cenas fechados, normais para fora, sem caixa (${[...V2.lineup.open, ...V2.lineup.inverted.map(x => 'invertida ' + x), ...V2.lineup.boxes.map(x => 'caixa ' + x)].slice(0, 6).join(', ') || 'ok'})`);
    ok(!V2.worker.open.length && !V2.worker.inverted.length && !V2.worker.boxes.length && V2.worker.height >= 1.7 && V2.worker.height <= 1.85, `operário do kit (equipment.worker) é a pessoa v2 (${[...V2.worker.open, ...V2.worker.inverted, ...V2.worker.boxes].join(', ') || 'fechado'}, ${V2.worker.height} m)`);
  }
  ok(errs.length === 0, 'sem erro no console da pessoa v2' + (errs.length ? ': ' + errs[0] : ''));
  const { stateAt, DURATION } = await import('../hf/assets/world/director.js');
  const M = 0.35, hits = [];
  for (let f = 0; f <= DURATION * 30; f++) {
    const t = f / 30, s = stateAt(t), p = s.cam.pos;
    const tk = T.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
    for (const [id, [a, b]] of Object.entries(g(tk).obstacles || {}))
      if (p.every((v, i) => v > a[i] - M && v < b[i] + M)) { hits.push(`${t.toFixed(2)}s em ${id}`); break; }
  }
  ok(Object.keys(g(rel('s2.1', 1.5)).obstacles || {}).length >= 6 && hits.length === 0, `câmera fora das pessoas e equipamentos (${hits.length} quadros${hits.length ? ': ' + hits.slice(0, 4).join(', ') : ''})`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})();
