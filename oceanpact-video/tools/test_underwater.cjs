// node tools/test_underwater.cjs — subaquático (underwater.js; spec 0:08–0:14 e 1:17–1:26):
//   abertura olhando para cima (superfície vista de baixo com janela de Snell e normal animada, raios de luz, partículas
//   em suspensão, bolhas, cáusticas no casco, no fundo e no muro) com o casco passando e as hélices girando;
//   2.2 inspeção: mergulhador com umbilical até o bote de apoio com a bandeira Alfa (réplica rígida), ROV com luzes,
//   hélice, leme, thrusters e caixas de mar detalhados no casco, linhas de varredura passando pelas peças;
//   hélices e túneis parados durante o mergulho; nada aparece ou some na frente da câmera; câmera fora dos objetos.
// Sonda: underwaterDemo(tex) monta o Parcel + pessoas (mergulhador) + subaquático.
const { execFileSync } = require('child_process');
const path = require('path');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = [9, 12, 40, 77.2, 79.6, 80.2, 81.4, 81.9, 83.2, 84.0, 84.8, 85.2, 86.6, 87.8, 100, 131];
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
  const { stateAt, DURATION, DIVE, rovAt, shipToWorld, UNDERWATER, sunDirAt } = D;
  ok(DIVE && typeof rovAt === 'function' && UNDERWATER && typeof sunDirAt === 'function', 'diretor expõe DIVE, rovAt, UNDERWATER e sunDirAt');
  ok(stateAt(9).wet === 1 && stateAt(80).wet === 1 && stateAt(40).wet === 0 && stateAt(100).wet === 0 && stateAt(14.9).wet < 1 && stateAt(15.5).wet === 0,
    `s.wet: câmera abaixo da superfície, troca nítida na linha d'água (${[9, 14.9, 15.5, 40, 80].map(t => stateAt(t).wet)})`);
  const sd = sunDirAt(stateAt(80)); ok(Array.isArray(sd) && sd[1] > 0.3 && Math.abs(Math.hypot(...sd) - 1) < 1e-6, `direção do sol do diretor (${sd})`);

  // ---- camadas submersas: só com a câmera debaixo d'água ----
  const WET = [9, 12, 80.2, 84.8], DRY = [40, 100, 131];
  ok(WET.every(t => g(t).surface?.visible && g(t).rays?.level > 0 && g(t).snow?.level > 0 && g(t).caustics?.hull > 0 && g(t).caustics?.bed > 0 && g(t).caustics?.wall > 0),
    `debaixo d'água: superfície vista de baixo, raios, partículas e cáusticas no casco, no fundo e no muro (${WET.map(t => JSON.stringify(g(t).caustics))})`);
  ok(DRY.every(t => !g(t).surface?.visible && g(t).rays?.level === 0 && g(t).snow?.level === 0 && g(t).caustics?.hull === 0 && g(t).caustics?.bed === 0),
    'acima d\'água: nada do subaquático é desenhado');
  const o9 = g(9).surface?.offset || [0, 0], o12 = g(12).surface?.offset || [0, 0];
  ok(Math.hypot(o9[0] - o12[0], o9[1] - o12[1]) > 0.01, `superfície com normal animada em função de t (${o9} → ${o12})`);
  ok(Math.abs((g(9).surface?.snell || 0) - 48.6) < 0.3, `janela de Snell no ângulo crítico água→ar (${g(9).surface?.snell}°)`);
  ok(g(80.2).snow?.count >= 2000 && dist(g(80.2).snow?.center || [1e3, 0, 0], stateAt(80.2).cam.pos) < 0.01 && g(80.2).rays?.count >= 8,
    `partículas em volta da câmera (${g(80.2).snow?.count}) e raios de luz (${g(80.2).rays?.count})`);
  ok(g(9).caustics?.sharesHull === true, 'cáusticas do casco usam a própria forma do casco');
  // feixes de luz em tela (pós-processo): irradiam do sol refratado e o casco os recorta; fortes olhando para a superfície
  ok(g(12).shafts?.level > 0.4 && g(84.8).shafts?.level < 0.15 && DRY.every(t => g(t).shafts?.level === 0) && Math.abs(Math.hypot(...(g(12).shafts?.dir || [0, 0, 0])) - 1) < 1e-3 && g(12).shafts?.dir[1] > Math.cos(48.7 * Math.PI / 180),
    `feixes de luz: fortes olhando para cima (12 s: ${g(12).shafts?.level}), fracos na horizontal (84,8 s: ${g(84.8).shafts?.level}), nulos fora d'água; vêm de dentro da janela de Snell (${g(12).shafts?.dir})`);
  ok(g(9).bubbles?.bow > 0 && g(84.8).bubbles?.diver > 0 && g(40).bubbles?.diver === 0, `bolhas: onda de proa na abertura e exaustão do mergulhador (${g(9).bubbles?.bow}, ${g(84.8).bubbles?.diver})`);

  // ---- hélices e túneis: giram na chegada e na saída, parados durante o mergulho (bloqueio) ----
  ok(g(9).props?.spin > 0.5 && g(12).props?.spin > 0.5 && g(131).props?.spin > 0.5, `hélices giram com o navio andando (${[9, 12, 131].map(t => g(t).props?.spin)} rad/s)`);
  ok([79.6, 81.4, 84.0, 84.8, 85.2].every(t => g(t).props?.spin === 0 && g(t).tunnels?.spin === 0), 'hélices e propulsores de túnel parados durante o mergulho');
  const P = g(84.8).props || {}, R = g(84.8).rudders || {}, U = g(84.8).tunnels || {}, C = g(84.8).seaChests || {};
  ok(P.count === 2 && P.blades === 4 && P.tipClear >= 0.1, `duas hélices de 4 pás com folga para o casco (${P.count}×${P.blades}, folga ${P.tipClear} m)`);
  ok(R.count === 2 && R.embedded === true, `dois lemes presos ao casco (topo dentro do casco: ${R.embedded})`);
  ok(U.openings === 4 && U.onHull <= 0.06, `dois túneis de proa, abertos nos dois bordos e assentados no casco (${U.openings} aberturas, desvio ${U.onHull} m)`);
  ok(C.count === 4 && C.onHull <= 0.03, `quatro caixas de mar com grade, no costado (${C.count}, desvio ${C.onHull} m)`);

  // ---- ROV ----
  const rov = (t) => g(t).rov || {};
  ok([40, 87.8, 100].every(t => !rov(t).visible), 'ROV só durante a inspeção');
  ok(rov(80.2).visible && rov(80.2).near === 'proa' && rov(80.2).nearDist < 3 && rov(80.2).lights > 0 && rov(80.2).facing > 0.7,
    `ROV nos túneis de proa, de frente para o casco e com as luzes acesas (${JSON.stringify(rov(80.2))})`);
  ok(rov(84.8).visible && rov(84.8).near === 'popa' && rov(84.8).nearDist < 6 && rov(84.8).lights > 0, `ROV na popa, junto da hélice e do leme (${rov(84.8).near} ${rov(84.8).nearDist})`);

  // ---- mergulhador, umbilical e bote de apoio com a bandeira Alfa ----
  const dv = (t) => g(t).diver || {}, bt = (t) => g(t).boat || {};
  ok([81.4, 83.2, 84.8, 85.2].every(t => dv(t).visible) && [40, 87.8, 100].every(t => !dv(t).visible), 'mergulhador só durante o 2.2');
  ok(dv(84.8).handToBlade < 0.25 && dv(84.8).pos?.[1] < -2, `mergulhador com a mão na pá da hélice de boreste (${dv(84.8).handToBlade} m)`);
  ok(dv(84.8).umbilicalTop?.[1] > -0.2 && dv(84.8).umbilicalToBoat < 0.3, `umbilical do capacete até o bote na superfície (${dv(84.8).umbilicalTop}, ${dv(84.8).umbilicalToBoat} m)`);
  ok([77.2, 79.6, 84.8, 86.6].every(t => bt(t).visible && bt(t).flag?.visible) && [40, 100].every(t => !bt(t).visible), 'bote de apoio com a bandeira Alfa durante todo o mergulho');
  const fl = bt(84.8).flag || {};
  ok(fl.rigid === true && fl.height >= 1.0 && fl.swallowtail === true && (fl.colors || []).includes('white') && (fl.colors || []).includes('blue') && fl.y > 1.0,
    `bandeira Alfa: réplica rígida ≥ 1 m, branca e azul, rabo de andorinha, acima d'água (${JSON.stringify(fl)})`);
  ok(bt(84.8).tender === true, 'auxiliar no bote segurando o umbilical');

  // ---- linhas de varredura ----
  const sc = (t) => g(t).scan || {};
  ok(sc(80.2).part === 'proa' && sc(81.9).part === 'caixa' && ['leme', 'helice'].includes(sc(84.0).part) && sc(84.8).part === 'helice' && [80.2, 81.9, 84.0, 84.8].every(t => sc(t).level > 0.5),
    `varredura passa pelos túneis, caixas de mar, leme e hélice (${[80.2, 81.9, 84.0, 84.8].map(t => sc(t).part + ' ' + sc(t).level)})`);
  ok([40, 77.2, 86.6, 100].every(t => !sc(t).part && !(sc(t).level > 0)), 'sem varredura fora da inspeção');
  ok(sc(80.2).laser === true && sc(84.8).laser === true, 'o laser do ROV liga a varredura dele às peças');

  // ---- nada aparece ou some na frente da câmera (ROV troca de ponto, bote chega e sai, mergulhador entra e sai) ----
  const view = (s, p, far = 1e9) => {   // ponto dentro do quadro (16:9) e mais perto que far
    const c = s.cam.pos, tg = s.cam.target, f = norm(sub(tg, c)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), d = sub(p, c);
    const z = dot(d, f); if (z <= 0.1 || z > far) return false;
    const th = Math.tan(s.cam.fov * Math.PI / 360);
    return Math.abs(dot(d, r) / (z * th * 16 / 9)) < 1.08 && Math.abs(dot(d, u) / (z * th)) < 1.08;
  };
  const box = (c, h) => { const o = []; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const e of [-1, 1]) o.push([c[0] + a * h[0], c[1] + b * h[1], c[2] + e * h[2]]); o.push(c); return o; };
  const seen = (s, pts) => { const far = s.wet ? UNDERWATER.fogFar : 1e9, under = pts[pts.length - 1][1] < 0; if (under && !s.wet) return false; if (!under && s.wet) return false; return pts.some(p => view(s, p, far)); };
  const pops = [];
  for (let f = 74 * 60; f < 90 * 60; f++) {
    const t0 = f / 60, t1 = (f + 1) / 60, s0 = stateAt(t0), s1 = stateAt(t1);
    const a = rovAt(t0), b = rovAt(t1), wa = shipToWorld(...a.pos), wb = shipToWorld(...b.pos);
    if ((a.visible !== b.visible || dist(wa, wb) > 0.3) && (seen(s0, box(wa, [0.8, 0.6, 0.8])) || seen(s1, box(wb, [0.8, 0.6, 0.8])))) pops.push(`ROV ${t0.toFixed(2)}`);
    const [b0, b1] = DIVE.boat.window, bp = DIVE.boat.pos;
    if ((t0 < b0) !== (t1 < b0) || (t0 < b1) !== (t1 < b1)) if (seen(s1, box([bp[0], 1, bp[2]], [4.5, 2.5, 4.5])) || seen(s0, box([bp[0], 1, bp[2]], [4.5, 2.5, 4.5]))) pops.push(`bote ${t0.toFixed(2)}`);
    const d0 = s0.svc['2.2'] > 0, d1 = s1.svc['2.2'] > 0;
    if (d0 !== d1 && (s0.wet > 0 || s1.wet > 0)) pops.push(`mergulhador ${t0.toFixed(2)} com a câmera submersa`);
  }
  ok(pops.length === 0, `nada aparece ou some no quadro (${pops.slice(0, 5).join(', ') || 'ok'})`);

  // ---- câmera fora do ROV, mergulhador, bote, hélices e lemes (caixas do instante sondado mais próximo) ----
  const M = 0.35, hits = [];
  for (let f = 0; f <= DURATION * 30; f++) {
    const t = f / 30, p = stateAt(t).cam.pos, tk = T.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
    for (const [id, [a, b]] of Object.entries(g(tk).obstacles || {}))
      if (p.every((v, i) => v > a[i] - M && v < b[i] + M)) { hits.push(`${t.toFixed(2)}s em ${id}`); break; }
  }
  ok(Object.keys(g(84.8).obstacles || {}).length >= 6 && hits.length === 0, `câmera fora dos objetos submersos e do bote (${hits.length} quadros${hits.length ? ': ' + hits.slice(0, 4).join(', ') : ''})`);
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})();
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }
