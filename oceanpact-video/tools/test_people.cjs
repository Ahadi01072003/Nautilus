// node tools/test_people.cjs — pessoas e manutenção externa (people.js + camada do costado em vessels.js):
//   1.1 soldador ajoelhado com máscara e faíscas, vigia de fogo ao lado com extintor, manta, etiqueta de PT e zona de trabalho a quente;
//   2.3/2.1 pintor numa plataforma elevatória (cesto a ≥ 2,5 m do cais), talabarte preso ao cesto, névoa cinza (primer) e azul (tinta)
//       sempre na frente do costado; ferrugem → primer → pintura só acima da linha d'água, nos dois bordos;
//   2.4 convés: piso, base, escada e defensa recuperados em sequência; técnico e vigia do tanque nas vagas do interior (6.2);
//   mergulhador (Task 9) pronto e oculto; EPI completo e proporções humanas; câmera nunca dentro das pessoas e equipamentos.
// Sonda: peopleDemo(tex) monta o Parcel no berço + interior + pessoas + raio-X.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [0, rel('s3.4', 3), rel('section', 1.5), rel('s1.1', 1.5), rel('s1.2', 1), rel('s6.2', 1.5), rel('s2.3', 0.7), rel('s2.3', 1.5), rel('s2.3', 2.8), rel('s2.1', 1.5), rel('s2.4', 0.05), rel('s2.4', 0.3), rel('s2.4', 1.1), rel('s2.4', 1.9), rel('s2.4', 2.8), rel('s2.2', 1.667), rel('dossier', 0.7)];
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

// 1.1 trabalho a quente
const W = (t) => g(t).weld || {};
ok(W(rel('s1.1', 1.5)).sparks > 0.5 && W(rel('s1.1', 1.5)).arc > 0, `1.1: faíscas e luz do arco no beat (${W(rel('s1.1', 1.5)).sparks}, ${W(rel('s1.1', 1.5)).arc})`);
ok([rel('s3.4', 3), rel('section', 1.5), rel('s1.2', 1)].every(t => W(t).sparks === 0 && W(t).arc === 0), 'sem faíscas fora do beat');
ok(at(rel('s1.1', 1.5), 'welder').visible && at(rel('s1.1', 1.5), 'fireWatch').visible && !at(rel('s3.4', 3), 'welder').visible && !at(rel('s6.2', 1.5), 'fireWatch').visible, 'equipe de solda só durante o trabalho a quente');
const fw = at(rel('s1.1', 1.5), 'fireWatch'), wd = at(rel('s1.1', 1.5), 'welder'), dx = wd.pos?.[0] - fw.pos?.[0], dz = wd.pos?.[2] - fw.pos?.[2], dl = Math.hypot(dx, dz);
ok(dl >= 0.8 && dl <= 2.5 && (fw.facing?.[0] * dx + fw.facing?.[1] * dz) / dl > 0.6, `vigia de fogo ao lado do soldador e olhando para ele (${dl?.toFixed?.(2)} m)`);
ok(W(rel('s1.1', 1.5)).blanket && W(rel('s1.1', 1.5)).tag > 0.5 && W(rel('s1.1', 1.5)).zone > 0.5 && W(rel('s3.4', 3)).tag === 0 && W(rel('s3.4', 3)).zone === 0, `manta, etiqueta de PT e zona de trabalho a quente com safety['1.1'] (${W(rel('s1.1', 1.5)).tag}, ${W(rel('s1.1', 1.5)).zone})`);

// 2.3 / 2.1 plataforma e pintor
const P = (t) => g(t).mewp || {}, C = (t) => g(t).coat || {};
ok(Math.abs(P(rel('s2.3', 1.5)).basketLx - C(rel('s2.3', 1.5)).treat) < 0.6 && P(rel('s2.3', 1.5)).mist > 0.5 && P(rel('s2.3', 1.5)).mistColor === 'primer', `2.3: cesto na frente do tratamento, névoa de primer (${P(rel('s2.3', 1.5)).basketLx} × ${C(rel('s2.3', 1.5)).treat})`);
ok(Math.abs(P(rel('s2.1', 1.5)).basketLx - C(rel('s2.1', 1.5)).paint) < 0.6 && P(rel('s2.1', 1.5)).mist > 0.5 && P(rel('s2.1', 1.5)).mistColor === 'tinta', `2.1: cesto na frente da pintura, névoa azul (${P(rel('s2.1', 1.5)).basketLx} × ${C(rel('s2.1', 1.5)).paint})`);
ok([0, rel('s3.4', 3), rel('s2.3', 2.8), rel('s2.4', 1.1), rel('s2.2', 1.667)].every(t => P(t).mist === 0), 'sem névoa fora dos trechos de pintura');
ok(P(rel('s2.3', 1.5)).floorY >= 5.0 && P(rel('s2.1', 1.5)).floorY >= 5.0 && P(rel('s3.4', 3)).raise === 0 && P(rel('s2.2', 1.667)).raise === 0, `acesso em altura: cesto a ≥ 2,5 m do cais trabalhando, lança recolhida fora (${P(rel('s2.3', 1.5)).floorY}, ${P(rel('s2.1', 1.5)).floorY})`);
ok(typeof P(rel('s2.1', 1.5)).lanyard === 'number' && P(rel('s2.1', 1.5)).lanyard < 0.05, `linha de vida: talabarte do cinto preso ao ponto de ancoragem do cesto (${P(rel('s2.1', 1.5)).lanyard})`);
const nozzle = P(rel('s2.1', 1.5)).nozzleHit;
ok(Array.isArray(nozzle) && Math.abs(nozzle[0] - C(rel('s2.1', 1.5)).paint) < 0.8 && nozzle[1] > 1.25, `jato atinge o costado na frente da pintura, acima da linha d'água (${nozzle})`);

// costado: ferrugem → primer → pintura, só acima da linha d'água, nos dois bordos
ok(C(rel('s3.4', 3)).rust && !C(rel('s3.4', 3)).primer && C(rel('s2.3', 1.5)).rust && C(rel('s2.3', 1.5)).primer && C(rel('s2.3', 1.5)).treatLine, 'ferrugem antes; no 2.3 ferrugem à frente e primer atrás da linha do tratamento');
ok(!C(rel('s2.1', 1.5)).rust && C(rel('s2.1', 1.5)).primer && C(rel('s2.1', 1.5)).paintLine && !C(rel('s2.4', 1.1)).rust && !C(rel('s2.4', 1.1)).primer && !C(rel('s2.4', 1.1)).treatLine && !C(rel('s2.4', 1.1)).paintLine, 'no 2.1 primer à frente da linha da pintura; depois do 2.1 só a pintura nova');
ok(C(rel('s3.4', 3)).sides === 2 && C(rel('s3.4', 3)).minY >= 1.25 - 1e-3, `camadas nos dois bordos e só acima da linha d'água (bota em 1,25 m; mínimo ${C(rel('s3.4', 3)).minY})`);
ok(C(rel('s3.4', 3)).streaksClipped === true, 'escorridos de ferrugem do casco somem com a ferrugem');

// 2.4 convés em três planos
const D = (t) => g(t).deck || {};
const near = (v, x) => typeof v === 'number' && Math.abs(v - x) < 0.02;
ok(['piso', 'base', 'escada', 'defensa'].every(k => near(D(rel('s3.4', 3))[k], 0) && near(D(rel('s2.2', 1.667))[k], 1)), 'peças do convés gastas antes e recuperadas depois do 2.4');
ok(near(D(rel('s2.4', 0.3)).piso, 0) && near(D(rel('s2.4', 1.1)).piso, 1) && near(D(rel('s2.4', 1.1)).base, 0) && near(D(rel('s2.4', 1.9)).base, 1) && near(D(rel('s2.4', 1.9)).escada, 0) && near(D(rel('s2.4', 2.8)).escada, 1) && near(D(rel('s2.4', 1.9)).defensa, 0) && near(D(rel('s2.4', 2.8)).defensa, 1),
  `piso, base, escada e defensa recuperados em sequência (${[rel('s2.4', 0.3), rel('s2.4', 1.1), rel('s2.4', 1.9), rel('s2.4', 2.8)].map(t => JSON.stringify(D(t))).join(' ')})`);

// 6.2 tanque e mergulhador
const tk = g(rel('s6.2', 1.5)).tank || {};
ok(tk.tankTech < 0.05 && tk.hatchWatch < 0.05 && tk.placeholders === 0, `técnico e vigia nas vagas do tanque, sem os bonecos provisórios (${tk.tankTech}, ${tk.hatchWatch}, ${tk.placeholders})`);
ok(tk.clipped === true, 'personagens do tanque cortados pelo raio-X como o resto do interior');
ok(at(rel('s1.1', 1.5), 'diver').visible === false, 'mergulhador pronto e oculto até a Task 9');
const X = g(rel('s1.1', 1.5)).xray || {};
ok(X.weldReal === true && X.deckXray === true, 'solda sempre real durante o raio-X; peças do convés seguem o raio-X do navio');

// câmera: nunca dentro de pessoas, plataforma ou peças (caixas do mundo na pose do instante mais próximo sondado)
(async () => {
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
