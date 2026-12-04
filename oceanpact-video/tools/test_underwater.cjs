// node tools/test_underwater.cjs — subaquático (underwater.js; spec v2 §7: abertura e 2.2):
//   abertura olhando para cima (superfície vista de baixo com janela de Snell e normal animada, raios de luz, partículas
//   em suspensão, bolhas, cáusticas no casco, no fundo e no muro) com o casco passando e as hélices girando;
//   2.2 inspeção (spec §7 e §9.6): o mergulhador desce pelo cabo-guia a partir do bote de apoio (bandeira Alfa, réplica
//   rígida), com umbilical de superfície até o bote, e volta a bordo; o ROV é lançado do bote pelo turco e os seus dois
//   faróis percorrem leme e hélice em sequência; o anel de sonar varre o casco para vante (caixas de mar, túneis de proa);
//   hélice, leme, thrusters e caixas de mar parados; a saia da barreira em silhueta; nada aparece ou some na frente da
//   câmera; câmera fora dos objetos.
// Sonda: underwaterDemo(tex) monta o Parcel + pessoas (mergulhador) + subaquático.
const { execFileSync } = require('child_process');
const path = require('path');
const { rel } = require('../hf/assets/world/timeline.js');   // v2: tempos pelos beats do roteiro
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [rel('under-open', 1.167), rel('under-open', 4.667), rel('s1.1'), rel('s2.4', 1.5), rel('s2.2', 0.05), rel('s2.2', 0.4), rel('s2.2', 0.8), rel('s2.2', 1.2), rel('s2.2', 1.6), rel('s2.2', 2.1), rel('s2.2', 2.4), rel('s2.2', 2.8), rel('s2.2', 3.0), rel('s2.2', 3.2), rel('s2.2', 3.6), rel('s2.2', 3.9), rel('s2.2', 4.05), rel('s2.2', 4.2), rel('s2.2', 4.45), rel('s2.2', 4.55), rel('s2.2', 4.8), rel('s4.1', 0.45), rel('s4.1', 0.8), rel('s4.1', 1.35), rel('climax', 0.95), rel('sign', 0.88)];
let log = '';
try { log = execFileSync('node', [path.join(__dirname, 'module_probe.cjs'), 'underwater.js', 'underwaterDemo', '["$tex"]', JSON.stringify(T)], { encoding: 'utf8', timeout: 500000 }); }
catch (e) { log = (e.stdout || '') + (e.stderr || ''); }
const line = log.split('\n').find(l => l.startsWith('STATUS '));
const S = line ? JSON.parse(line.slice(7)) : {};
ok(!/\[pageerror\]|\[build error\]/.test(log) && line && !S.error, `módulo monta e expõe status() ${S.error || (line ? '' : log.slice(-400))}`);
const g = (t) => S[t] || {};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

(async () => {
  const D = await import('../hf/assets/world/director.js');
  const { stateAt, DURATION, DIVE, rovAt, diverAt, UNDERWATER, sunDirAt } = D;
  ok(DIVE && typeof rovAt === 'function' && typeof diverAt === 'function' && UNDERWATER && typeof sunDirAt === 'function', 'diretor expõe DIVE, rovAt, diverAt, UNDERWATER e sunDirAt');
  ok(stateAt(rel('under-open', 1.167)).wet === 1 && stateAt(rel('s2.2', 2.4)).wet === 1 && stateAt(rel('s1.1')).wet === 0 && stateAt(rel('climax', 0.95)).wet === 0 && stateAt(rel('surface', 2.5)).wet === 0,
    `s.wet: 1 com a câmera submersa e 0 acima (contínuo na travessia: tools/test_crossing.cjs) (${[rel('under-open', 1.167), rel('surface', 2.5), rel('s1.1'), rel('s2.2', 2.4)].map(t => stateAt(t).wet)})`);
  const sd = sunDirAt(stateAt(rel('s2.2', 2.4))); ok(Array.isArray(sd) && sd[1] > 0.3 && Math.abs(Math.hypot(...sd) - 1) < 1e-6, `direção do sol do diretor (${sd})`);

  // ---- camadas submersas: só com a câmera debaixo d'água ----
  const WET = [rel('under-open', 1.167), rel('under-open', 4.667), rel('s2.2', 2.4), rel('s2.2', 3.2)], DRY = [rel('s1.1'), rel('climax', 0.95), rel('sign', 0.88)];
  ok(WET.every(t => g(t).surface?.visible && g(t).rays?.level > 0 && g(t).snow?.level > 0 && g(t).caustics?.hull > 0 && g(t).caustics?.bed > 0 && g(t).caustics?.wall > 0),
    `debaixo d'água: superfície vista de baixo, raios, partículas e cáusticas no casco, no fundo e no muro (${WET.map(t => JSON.stringify(g(t).caustics))})`);
  ok(DRY.every(t => !g(t).surface?.visible && g(t).rays?.level === 0 && g(t).snow?.level === 0 && g(t).caustics?.hull === 0 && g(t).caustics?.bed === 0),
    'acima d\'água: nada do subaquático é desenhado');
  const o9 = g(rel('under-open', 1.167)).surface?.offset || [0, 0], o12 = g(rel('under-open', 4.667)).surface?.offset || [0, 0];
  ok(Math.hypot(o9[0] - o12[0], o9[1] - o12[1]) > 0.01, `superfície com normal animada em função de t (${o9} → ${o12})`);
  ok(Math.abs((g(rel('under-open', 1.167)).surface?.snell || 0) - 48.6) < 0.3, `janela de Snell no ângulo crítico água→ar (${g(rel('under-open', 1.167)).surface?.snell}°)`);
  ok(g(rel('s2.2', 2.4)).snow?.count >= 2000 && dist(g(rel('s2.2', 2.4)).snow?.center || [1e3, 0, 0], stateAt(rel('s2.2', 2.4)).cam.pos) < 0.01 && g(rel('s2.2', 2.4)).rays?.count >= 8,
    `partículas em volta da câmera (${g(rel('s2.2', 2.4)).snow?.count}) e raios de luz (${g(rel('s2.2', 2.4)).rays?.count})`);
  ok(g(rel('under-open', 1.167)).caustics?.sharesHull === true, 'cáusticas do casco usam a própria forma do casco');
  // feixes de luz em tela (pós-processo): irradiam do sol refratado e o casco os recorta; fortes olhando para a superfície
  ok(g(rel('under-open', 4.667)).shafts?.level > 0.4 && g(rel('s2.2', 3.2)).shafts?.level < 0.15 && DRY.every(t => g(t).shafts?.level === 0) && Math.abs(Math.hypot(...(g(rel('under-open', 4.667)).shafts?.dir || [0, 0, 0])) - 1) < 1e-3 && g(rel('under-open', 4.667)).shafts?.dir[1] > Math.cos(48.7 * Math.PI / 180),
    `feixes de luz: fortes olhando para cima (12 s: ${g(rel('under-open', 4.667)).shafts?.level}), fracos na horizontal (2.2: ${g(rel('s2.2', 3.2)).shafts?.level}), nulos fora d'água; vêm de dentro da janela de Snell (${g(rel('under-open', 4.667)).shafts?.dir})`);
  ok(g(rel('under-open', 1.167)).bubbles?.bow > 0 && g(rel('s2.2', 3.0)).bubbles?.diver > 0 && g(rel('s1.1')).bubbles?.diver === 0, `bolhas: onda de proa na abertura e exaustão do mergulhador (${g(rel('under-open', 1.167)).bubbles?.bow}, ${g(rel('s2.2', 3.0)).bubbles?.diver})`);

  // ---- hélices, lemes e túneis: giram na chegada e na saída; no 2.2 tudo parado (bloqueio) ----
  const D22 = [rel('s2.2', 0.4), rel('s2.2', 1.6), rel('s2.2', 2.4), rel('s2.2', 3.2), rel('s2.2', 3.9), rel('s2.2', 4.45)];
  ok(g(rel('under-open', 1.167)).props?.spin > 0.5 && g(rel('under-open', 4.667)).props?.spin > 0.5 && g(rel('sign', 0.88)).props?.spin > 0.5, `hélices giram com o navio andando (${[rel('under-open', 1.167), rel('under-open', 4.667), rel('sign', 0.88)].map(t => g(t).props?.spin)})`);
  ok(D22.every(t => g(t).props?.spin === 0 && g(t).tunnels?.spin === 0), 'hélices e propulsores de túnel parados durante o mergulho');
  ok(D22.every(t => g(t).rudders?.angle === g(D22[0]).rudders?.angle) && typeof g(D22[0]).rudders?.angle === 'number', `lemes parados no 2.2 (ângulo ${g(D22[0]).rudders?.angle})`);
  const P = g(rel('s2.2', 3.2)).props || {}, R = g(rel('s2.2', 3.2)).rudders || {}, U = g(rel('s2.2', 3.2)).tunnels || {}, C = g(rel('s2.2', 3.2)).seaChests || {};
  ok(P.count === 2 && P.blades === 4 && P.tipClear >= 0.1, `duas hélices de 4 pás com folga para o casco (${P.count}×${P.blades}, folga ${P.tipClear} m)`);
  ok(R.count === 2 && R.embedded === true, `dois lemes presos ao casco (topo dentro do casco: ${R.embedded})`);
  ok(U.openings === 4 && U.onHull <= 0.06, `dois túneis de proa, abertos nos dois bordos e assentados no casco (${U.openings} aberturas, desvio ${U.onHull} m)`);
  ok(C.count === 4 && C.onHull <= 0.03, `quatro caixas de mar com grade, no costado (${C.count}, desvio ${C.onHull} m)`);

  // ---- ROV: lançado do bote pelo turco, dois faróis, leme e depois hélice ----
  const rov = (t) => g(t).rov || {}, [b0, b1] = DIVE.boat.window;
  ok([rel('s1.1'), rel('climax', 0.95)].every(t => !rov(t).visible), 'ROV só com o bote de apoio em cena');
  ok(rov(rel('s2.4', 1.5)).visible && rov(rel('s2.4', 1.5)).onBoat === true && rov(rel('s2.4', 1.5)).lights === 0 && rov(rel('s2.2', 0.05)).lights === 0, `antes do lançamento o ROV está no berço do bote, faróis apagados (içar e girar o turco fora do quadro) (${JSON.stringify(rov(rel('s2.4', 1.5)))})`);
  ok(rov(rel('s2.2', 0.8)).onBoat === false && rov(rel('s2.2', 0.8)).hanging === true, `o turco do bote leva o ROV pela borda pendurado no cabo (${JSON.stringify(rov(rel('s2.2', 0.8)))})`);
  ok([rel('s2.2', 1.6), rel('s2.2', 2.4), rel('s2.2', 3.2)].every(t => rov(t).headlights >= 2 && rov(t).lights > 0), `ROV na água com ≥ 2 faróis acesos (${[rel('s2.2', 1.6), rel('s2.2', 2.4), rel('s2.2', 3.2)].map(t => rov(t).headlights)})`);
  ok(rov(rel('s2.2', 2.4)).near === 'leme' && rov(rel('s2.2', 2.4)).nearDist < 3.5 && rov(rel('s2.2', 2.4)).facing > 0.7, `faróis no leme primeiro (${JSON.stringify(rov(rel('s2.2', 2.4)))})`);
  ok(rov(rel('s2.2', 3.2)).near === 'helice' && rov(rel('s2.2', 3.2)).nearDist < 4 && rov(rel('s2.2', 3.2)).facing > 0.7, `depois na hélice (${JSON.stringify(rov(rel('s2.2', 3.2)))})`);
  // caminho contínuo do berço do bote até a hélice (nada de troca de ponto)
  { let worst = 0, at = 0, first = null;
    for (let f = Math.ceil(b0 * 60); f < Math.floor(b1 * 60); f++) {
      const a = rovAt(f / 60), c = rovAt((f + 1) / 60); if (!a.visible || !c.visible) continue;
      if (!first) first = a; const d = dist(a.world, c.world); if (d > worst) { worst = d; at = f / 60; }
    }
    const bp = DIVE.boat.pos;
    ok(worst <= 4.5 / 60 + 0.02, `ROV anda sem saltos (maior passo ${worst.toFixed(3)} m em ${at.toFixed(2)} s)`);
    ok(first && Math.hypot(first.world[0] - bp[0], first.world[2] - bp[2]) < 4 && first.world[1] > 0.2, `o ROV parte do bote (${first && first.world.map(v => v.toFixed(2))})`);
  }

  // ---- mergulhador: desce pelo cabo-guia a partir do bote, mão no leme, sobe e volta a bordo ----
  const dv = (t) => g(t).diver || {}, bt = (t) => g(t).boat || {};
  ok(D22.every(t => dv(t).visible) && [rel('s1.1'), rel('climax', 0.95)].every(t => !dv(t).visible), 'mergulhador no 2.2 e fora dele só com o bote');
  ok(dv(rel('s2.2', 0.4)).guide?.top && dist(dv(rel('s2.2', 0.4)).guide.top, dv(rel('s2.2', 0.4)).guide.cleat) < 0.15 && dv(rel('s2.2', 0.4)).guide.bottom[1] < -3,
    `cabo-guia preso à proa do bote e lastrado no fundo (${JSON.stringify(dv(rel('s2.2', 0.4)).guide)})`);
  const desc = [rel('s2.2', 0.4), rel('s2.2', 0.8), rel('s2.2', 1.2), rel('s2.2', 1.6), rel('s2.2', 2.1)];
  ok(desc.every((t, i) => i === 0 || dv(t).pos?.[1] < dv(desc[i - 1]).pos?.[1]) && desc.every(t => dv(t).handToGuide < 0.25),
    `desce pelo cabo-guia com a mão no cabo (${desc.map(t => `${dv(t).pos?.[1]}/${dv(t).handToGuide}`).join(' ')})`);
  { let worst = 0, at = 0; for (let f = Math.ceil(b0 * 60); f < Math.floor(b1 * 60); f++) { const a = diverAt(f / 60), c = diverAt((f + 1) / 60); if (!a.visible || !c.visible) continue; const d = dist(a.pos, c.pos); if (d > worst) { worst = d; at = f / 60; } }
    ok(worst <= 3 / 60 + 0.02, `mergulhador sem saltos (maior passo ${worst.toFixed(3)} m em ${at.toFixed(2)} s)`); }
  ok(dv(rel('s2.2', 3.0)).handToRudder < 0.25 && dv(rel('s2.2', 3.0)).torchToProp > 0.8, `mão no bordo de fuga do leme e lanterna na hélice (${dv(rel('s2.2', 3.0)).handToRudder} m, ${dv(rel('s2.2', 3.0)).torchToProp})`);
  ok([rel('s2.2', 0.4), rel('s2.2', 1.6), rel('s2.2', 3.0), rel('s2.2', 4.2)].every(t => dv(t).umbilicalTop?.[1] > -0.2 && dv(t).umbilicalToBoat < 0.3),
    `umbilical de superfície do capacete até o bote o tempo todo (${[rel('s2.2', 0.4), rel('s2.2', 3.0), rel('s2.2', 4.2)].map(t => dv(t).umbilicalToBoat)})`);
  ok(dv(rel('s4.1', 0.8)).inBoat === true && dv(rel('s4.1', 0.8)).pos?.[1] > 0.2 && stateAt(rel('s4.1', 0.8)).svc['2.2'] === 0, `de volta a bordo antes do içamento (${JSON.stringify(dv(rel('s4.1', 0.8)).pos)})`);
  ok(D22.every(t => g(t).alphaFlag === true), 'bandeira Alfa içada no bote durante todo o 2.2');
  ok([rel('s2.2', 0.05), rel('s2.2', 2.4), rel('s4.1', 0.45)].every(t => bt(t).visible && bt(t).flag?.visible) && [rel('s1.1'), rel('climax', 0.95)].every(t => !bt(t).visible), 'bote de apoio com a bandeira Alfa durante todo o mergulho');
  const fl = bt(rel('s2.2', 3.2)).flag || {};
  ok(fl.rigid === true && fl.height >= 1.0 && fl.swallowtail === true && (fl.colors || []).includes('white') && (fl.colors || []).includes('blue') && fl.y > 1.0,
    `bandeira Alfa: réplica rígida ≥ 1 m, branca e azul, rabo de andorinha, acima d'água (${JSON.stringify(fl)})`);
  ok(bt(rel('s2.2', 3.2)).tender === true, 'auxiliar no bote segurando o umbilical');
  ok([rel('s2.2', 1.2), rel('s2.2', 1.6), rel('s2.2', 2.1)].some(t => g(t).skirtVisible === true), `saia da barreira em silhueta no quadro submerso (${[rel('s2.2', 1.2), rel('s2.2', 1.6), rel('s2.2', 2.1)].map(t => g(t).skirtVisible)})`);

  // ---- faróis do ROV e anel de sonar: leme → hélice → caixas de mar → túneis de proa ----
  const sc = (t) => g(t).scan || {}, SEQ = [[rel('s2.2', 2.4), 'leme'], [rel('s2.2', 3.2), 'helice'], [rel('s2.2', 4.05), 'caixa'], [rel('s2.2', 4.55), 'proa']];
  ok(SEQ.every(([t, p]) => sc(t).part === p && sc(t).level > 0.5), `as peças acendem em sequência (${SEQ.map(([t]) => sc(t).part + ' ' + sc(t).level).join(', ')})`);
  ok([rel('s1.1'), rel('s2.2', 0.4), rel('s4.1', 0.45), rel('climax', 0.95)].every(t => !sc(t).part && !(sc(t).level > 0)), 'sem varredura fora da inspeção');
  ok(sc(rel('s2.2', 2.4)).laser === true && sc(rel('s2.2', 3.2)).laser === true, 'o laser do ROV liga a varredura dele às peças');
  const so = (t) => g(t).sonar || {};
  ok(so(rel('s2.2', 4.05)).active && so(rel('s2.2', 4.55)).active && so(rel('s2.2', 4.55)).x > so(rel('s2.2', 4.05)).x + 20 && !so(rel('s2.2', 2.4)).active,
    `anel de sonar varre o casco para vante (x ${so(rel('s2.2', 4.05)).x} → ${so(rel('s2.2', 4.55)).x})`);

  // ---- nada aparece ou some na frente da câmera (ROV, bote, mergulhador) ----
  const view = (s, p, far = 1e9) => {   // ponto dentro do quadro (16:9) e mais perto que far
    const c = s.cam.pos, tg = s.cam.target, f = norm(sub(tg, c)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), d = sub(p, c);
    const z = dot(d, f); if (z <= 0.1 || z > far) return false;
    const th = Math.tan(s.cam.fov * Math.PI / 360);
    return Math.abs(dot(d, r) / (z * th * 16 / 9)) < 1.08 && Math.abs(dot(d, u) / (z * th)) < 1.08;
  };
  const box = (c, h) => { const o = []; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const e of [-1, 1]) o.push([c[0] + a * h[0], c[1] + b * h[1], c[2] + e * h[2]]); o.push(c); return o; };
  const seen = (s, pts) => { const far = s.wet > 0.5 ? UNDERWATER.fogFar : 1e9, under = pts[pts.length - 1][1] < 0; if (under && s.wet === 0) return false; if (!under && s.wet === 1) return false; return pts.some(p => view(s, p, far)); };
  const pops = [];
  for (let f = Math.round(rel('s2.4') * 60); f < Math.round((b1 + 0.5) * 60); f++) {   // até depois de o bote sair de cena
    const t0 = f / 60, t1 = (f + 1) / 60, s0 = stateAt(t0), s1 = stateAt(t1);
    const a = rovAt(t0), b = rovAt(t1);
    if ((a.visible !== b.visible || dist(a.world, b.world) > 0.3) && (seen(s0, box(a.world, [0.8, 0.6, 0.8])) || seen(s1, box(b.world, [0.8, 0.6, 0.8])))) pops.push(`ROV ${t0.toFixed(2)}`);
    const bp = DIVE.boat.pos;
    if ((t0 < b0) !== (t1 < b0) || (t0 < b1) !== (t1 < b1)) if (seen(s1, box([bp[0], 1, bp[2]], [4.5, 2.5, 4.5])) || seen(s0, box([bp[0], 1, bp[2]], [4.5, 2.5, 4.5]))) pops.push(`bote ${t0.toFixed(2)}`);
    const d0 = diverAt(t0), d1 = diverAt(t1);
    if (d0.visible !== d1.visible && (seen(s0, box(d0.pos, [0.6, 1, 0.6])) || seen(s1, box(d1.pos, [0.6, 1, 0.6])))) pops.push(`mergulhador ${t0.toFixed(2)}`);
  }
  ok(pops.length === 0, `nada aparece ou some no quadro (${pops.slice(0, 5).join(', ') || 'ok'})`);

  // ---- câmera fora do ROV, mergulhador, bote, hélices e lemes (caixas do instante sondado mais próximo) ----
  const M = 0.35, hits = [];
  for (let f = 0; f <= DURATION * 30; f++) {
    const t = f / 30, p = stateAt(t).cam.pos, tk = T.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
    for (const [id, [a, b]] of Object.entries(g(tk).obstacles || {}))
      if (p.every((v, i) => v > a[i] - M && v < b[i] + M)) { hits.push(`${t.toFixed(2)}s em ${id}`); break; }
  }
  ok(Object.keys(g(rel('s2.2', 3.2)).obstacles || {}).length >= 6 && hits.length === 0, `câmera fora dos objetos submersos e do bote (${hits.length} quadros${hits.length ? ': ' + hits.slice(0, 4).join(', ') : ''})`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})();
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }
