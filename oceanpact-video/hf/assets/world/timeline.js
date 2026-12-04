// timeline.js — tabela de beats do roteiro v2 (spec v2, seção 7). FONTE ÚNICA dos tempos e textos:
// o diretor 3D (director.js), os cartões e anéis (hud.js / motion), os títulos HyperFrames (make_overlays.py)
// e o áudio (make_audio.py, via timeline.json) leem daqui. Tempos em segundos.
// Regra da v2: todo tempo de cena é relativo ao seu beat — rel(id, dt) —, nunca um segundo literal de roteiro.
//
// Convenções de texto:
//   *palavra*  → a única palavra-chave da frase (lima, peso 800)
//   " / "      → quebra de exibição: as partes aparecem uma após a outra (máx. 7 palavras na tela)
//   title/cond → cartão do serviço: nome e condição técnica

export const DURATION = 145;

// 8 atos (spec v2 §7); o marcador de capítulo numera do Ato 2 ao Ato 8 (CHAPTERS)
export const ACTS = [
  { id: 1, key: 'chamado', name: 'Chamado', t0: 0, t1: 14 },
  { id: 2, key: 'chegada', name: 'Chegada', t0: 14, t1: 32 },
  { id: 3, key: 'cais', name: 'Cais', t0: 32, t1: 50 },
  { id: 4, key: 'por-dentro', name: 'Por dentro', t0: 50, t1: 78 },
  { id: 5, key: 'casco', name: 'Casco e convés', t0: 78, t1: 92 },
  { id: 6, key: 'simultaneidade', name: 'Simultaneidade', t0: 92, t1: 112 },
  { id: 7, key: 'prova', name: 'Prova', t0: 112, t1: 132 },
  { id: 8, key: 'partida', name: 'Partida', t0: 132, t1: 145 },
];

// [id, t0, t1, act, code, title, cond, text]
const ROWS = [
  // Ato 1 · Chamado
  ['sonar', 0, 3, 1, null, null, null, null],
  ['under-open', 3, 10, 1, null, null, null, 'Cada dia parado / é um dia *fora* de operação.'],
  ['surface', 10, 14, 1, null, null, null, null],
  // Ato 2 · Chegada
  ['dock', 14, 22, 2, null, null, null, 'Manutenção completa. / Com a embarcação *atracada*.'],
  ['boom', 22, 32, 2, null, null, null, 'Meio ambiente protegido / desde a *atracação*.'],
  // Ato 3 · O cais conecta
  ['s3.1', 32, 36.5, 3, '3.1', 'Abastecimento de combustível', 'por linha ou caminhão-tanque', null],
  ['s3.2', 36.5, 40, 3, '3.2', 'Água potável', 'com medição', null],
  ['s3.4', 40, 44, 3, '3.4', 'Energia de terra', 'shore power', null],
  ['s3.3', 44, 50, 3, '3.3', 'Resíduos', 'coleta segregada e documentada', null],
  // Ato 4 · Por dentro
  ['section', 50, 53, 4, null, null, null, 'Por dentro, / cada *sistema*.'],
  ['s1.1', 53, 56, 4, '1.1', 'Soldagem e reparos estruturais', 'trabalho a quente com permissão', null],
  ['s1.2', 56, 60, 4, '1.2', 'Motores auxiliares, bombas e geradores', 'revisão preventiva e corretiva', null],
  ['s1.3', 60, 63, 4, '1.3', 'Manutenção elétrica', 'com bloqueio e etiquetagem', null],
  ['s1.4', 63, 66, 4, '1.4', 'Hidráulica e tubulações', 'flanges com torque controlado', null],
  ['s6.1', 66, 69, 4, '6.1', 'Combate a incêndio', 'rede pressurizada e testada', null],
  ['s6.2', 69, 72, 4, '6.2', 'Limpeza de tanques', 'espaço confinado monitorado', null],
  ['s6.3', 72, 75, 4, '6.3', 'Ventilação e climatização', 'dutos, ventiladores e filtros', null],
  ['s6.4', 75, 78, 4, '6.4', 'Automação e instrumentação', 'sensores e supervisão', null],
  // Ato 5 · Casco e convés
  ['s2.3', 78, 81, 5, '2.3', 'Tratamento anticorrosivo', 'preparação de superfície e primer', null],
  ['s2.1', 81, 84, 5, '2.1', 'Pintura do costado', 'acima da linha d’água', null],
  ['s2.4', 84, 87, 5, '2.4', 'Reparos no convés', 'chapas e piso antiderrapante', null],
  ['s2.2', 87, 92, 5, '2.2', 'Inspeção subaquática', 'mergulhadores ou ROV, em áreas autorizadas', null],
  // Ato 6 · Simultaneidade
  ['s4.1', 92, 95, 6, '4.1', 'Içamento', 'com plano de içamento', null],
  ['s4.2', 95, 98, 6, '4.2', 'Instalação de máquinas e acessórios', 'alinhamento às bases', null],
  ['s4.3', 98, 101, 6, '4.3', 'Movimentação de módulos e contêineres', 'com área de operação isolada', null],
  ['s4.4', 101, 104, 6, '4.4', 'Cargas e sobressalentes', 'recebimento conferido', null],
  ['climax', 104, 112, 6, null, null, null, 'Tudo em *uma* / janela de atracação.'],
  // Ato 7 · Prova
  ['tide', 112, 113, 7, null, null, null, null],
  ['s5.1', 113, 118, 7, '5.1', 'Ensaios não destrutivos', 'visual, LP, PM, ultrassom', null],
  ['s5.2', 118, 121, 7, '5.2', 'Teste de carga', 'com certificação', null],
  ['s5.3', 121, 124.5, 7, '5.3', 'Calibração de instrumentos', 'com padrão rastreável', null],
  ['s5.4', 124.5, 128.5, 7, '5.4', 'Salvatagem', 'por prestador habilitado', null],
  ['dossier', 128.5, 132, 7, null, null, null, 'Cada serviço / termina em *prova*.'],
  // Ato 8 · Partida
  ['undock', 132, 135, 8, null, null, null, null],
  ['depart', 135, 140.6, 8, null, null, null, 'Segurança · Agilidade · Equipe · Infraestrutura'],
  ['sign', 140.6, 145, 8, null, null, null, 'Seu parceiro *estratégico* para operações offshore'],
];

export const BEATS = ROWS.map(([id, t0, t1, act, code, title, cond, text]) =>
  Object.freeze({ id, t0, t1, act, code, title, cond, text }));

const BY_ID = new Map(BEATS.map(b => [b.id, b]));
export const beat = (id) => {
  const b = BY_ID.get(id);
  if (!b) throw new Error(`beat desconhecido: ${id}`);
  return b;
};
export const beatsAt = (t) => BEATS.filter(b => t >= b.t0 && t < b.t1);
export const SERVICES = BEATS.filter(b => b.code);
// tempo relativo ao início de um beat: a única forma de escrever um tempo de cena
export const rel = (id, dt = 0) => beat(id).t0 + dt;

// marcadores de capítulo (canto superior esquerdo): do Ato 2 ao Ato 8; nem no Ato 1 nem na cartela
const actById = (n) => ACTS.find(a => a.id === n);
export const CHAPTERS = [
  { n: 1, label: '01 — Chegada', act: 2 }, { n: 2, label: '02 — Cais', act: 3 }, { n: 3, label: '03 — Por dentro', act: 4 },
  { n: 4, label: '04 — Casco e convés', act: 5 }, { n: 5, label: '05 — Simultaneidade', act: 6 }, { n: 6, label: '06 — Prova', act: 7 },
  { n: 7, label: '07 — Partida', act: 8 },
].map(c => Object.freeze({ ...c, t0: actById(c.act).t0, t1: c.act === 8 ? beat('sign').t0 : actById(c.act).t1 }));

// transições gráficas (spec v2 §6.4): Maré entre atos, Eclipse quando o lugar muda dentro de um ato. O corte 3D acontece
// em `cut`, com a tela 100% coberta.
export const TRANSITIONS = [
  { id: 'mare-prova', kind: 'mare', t0: rel('tide'), t1: rel('tide', 1.3), cut: rel('tide', 0.55) },
  { id: 'eclipse-calibracao', kind: 'eclipse', t0: rel('s5.3'), t1: rel('s5.3', 0.5), cut: rel('s5.3', 0.25) },
  { id: 'eclipse-salvatagem', kind: 'eclipse', t0: rel('s5.4'), t1: rel('s5.4', 0.5), cut: rel('s5.4', 0.25) },
].map(Object.freeze);
// instantes em que a câmera 3D pode saltar de um quadro para o outro (sempre debaixo de uma transição)
export const CUTS = TRANSITIONS.map(x => x.cut);

// Áreas da tela reservadas aos títulos HyperFrames ({ id, t0, t1, rect: [x0, y0, x1, y1] } em px de 1920×1080): quem as
// mede e grava em timeline.json › reserved é tools/make_overlays.py (frases e capítulos); os cartões (hud.js) desviam delas.

// ---- Áudio (tools/make_audio.py, via timeline.json › events e › audioEnv) ----
// Um evento por som: { t, kind, gain, dur?, variant?, pan?, src, ref }. t é o ponto de sincronia (a batida, o pico do
// whoosh — ou o início, na varredura 'scan' —, o fim do riser, o início de um som contínuo). Fontes: 'motion' (uma por animação dos títulos, motionEvents de
// tools/make_overlays.py), 'hud' (um tique por cartão de serviço que entra), 'beat' (roteiro: risers antes das revelações,
// impacto do clímax, varreduras, ensaios do ato 5) e '3d' (mundo: água, solda, guindaste, mergulho, cabos, câmera).
// O diretor entra como parâmetro D (timeline.js não importa o diretor: ele é que importa a timeline).
export const SFX_KINDS = ['whoosh', 'tick', 'riser', 'impact', 'stamp', 'hum', 'bubbles', 'weld', 'crane', 'water', 'clank', 'splash', 'underwater_in', 'underwater_out',
  // v2 (spec v2 §6.6): propulsores (ronco e espuma), amarração (retinida, rangido, baque no cabeço), carretel do barco (catraca e
  // flutuadores), ping de sonar com cauda, cartão (ar curto e tique de vidro), Maré (onda), Eclipse (swish) e partida do motor
  'thruster', 'mooring', 'boom_reel', 'sonar', 'card', 'tide', 'eclipse', 'engine_start'];
export const MOTION_SFX = {
  spark: { kind: 'weld', gain: 0.2, dur: 2.4, variant: 'sizzle' },   // termina 0,1 s antes da ignição (respiro)
  ignite: { kind: 'impact', gain: 0.5, variant: 'soft' },
  symbol: { kind: 'whoosh', gain: 0.35, dur: 0.9, variant: 'air' },
  stretch: { kind: 'whoosh', gain: 0.42, dur: 1.2, variant: 'long' },
  line: { kind: 'tick', gain: 0.32, variant: 'line' },
  reveal: { kind: 'whoosh', gain: 0.5, dur: 0.9 },
  word: { kind: 'tick', gain: 0.24, variant: 'word' },
  'word-out': { kind: 'whoosh', gain: 0.1, dur: 0.35, variant: 'soft' },
  sphere: { kind: 'tick', gain: 0.4, variant: 'spark' },
  iris: { kind: 'impact', gain: 0.62 },
  land: { kind: 'tick', gain: 0.38, variant: 'land' },
  'world-in': { kind: 'whoosh', gain: 0.45, dur: 0.6, variant: 'air' },
  node: { kind: 'tick', gain: 0.18, variant: 'node' },
  seal: { kind: 'stamp', gain: 0.68 },
  'world-out': { kind: 'whoosh', gain: 0.4, dur: 0.6, variant: 'air' },
  pillar: { kind: 'tick', gain: 0.38, variant: 'pillar' },
  // v2 cartela (Task 19, spec v2 §10): o mar que sobe na entrada e as peças do símbolo que sobem dele (o impacto grave e o
  // acorde ficam antes da cartela, com a Task 20); o nome, a linha e o selo usam 'trace' e 'slot'
  curtain: { kind: 'whoosh', gain: 0.36, dur: 0.9, variant: 'long' },
  logo: { kind: 'whoosh', gain: 0.3, dur: 1.0, variant: 'long' },   // v2: o logo sobe do mar (sem batida: o impacto da cartela vem 0,2 s antes dela)
  // v2 Motion I e II (Tasks 17–18) com o som da Task 20 (spec v2 §6.6): cartão = ar curto com tique de vidro; anel de sonar e
  // ping da abertura = ping com cauda; Maré = onda que cobre a tela e segue subindo (crista no corte); Eclipse = swish que
  // fecha no corte; recuo do cartão; uma palavra do marcador de capítulo; palavra-chave que assenta; painéis vivos (entrada e
  // saída do vidro, checks, traços que se desenham, encaixes); dossiê (cartão de evidência, carimbo, pasta que fecha)
  card: { kind: 'card', gain: 0.3 },
  'card-out': { kind: 'whoosh', gain: 0.1, dur: 0.45, variant: 'soft' },
  sonar: { kind: 'sonar', gain: 0.45 },
  chapter: { kind: 'tick', gain: 0.16, variant: 'word' },
  ping: { kind: 'sonar', gain: 0.55 },
  tide: { kind: 'tide', gain: 0.4, dur: 1.3 },
  eclipse: { kind: 'eclipse', gain: 0.45, dur: 0.5 },
  keyword: { kind: 'tick', gain: 0.22, variant: 'node' },
  panel: { kind: 'whoosh', gain: 0.18, dur: 0.45, variant: 'soft' },
  'panel-out': { kind: 'whoosh', gain: 0.1, dur: 0.4, variant: 'soft' },
  check: { kind: 'tick', gain: 0.24, variant: 'ok' },
  trace: { kind: 'tick', gain: 0.2, variant: 'line' },
  slot: { kind: 'tick', gain: 0.22, variant: 'node' },
  evidence: { kind: 'whoosh', gain: 0.2, dur: 0.4, variant: 'air' },
  stamp: { kind: 'stamp', gain: 0.6 },
  folder: { kind: 'tick', gain: 0.4, variant: 'land' },
};
// na cartela (t ≥ sign), o som segue o spec v2 §10.8: o mar sobe (evento 'cartela:mar'), o logo sobe com um ar longo e só o
// selo LOG e a palavra-chave clicam, no instante em que entram (§10.6–7); nome, linha e palavras do lema ficam quase mudos
const CARTELA_SFX = {
  curtain: { kind: 'whoosh', gain: 0.12, dur: 0.9, variant: 'soft' },
  trace: { kind: 'tick', gain: 0.08, variant: 'line' },
  word: { kind: 'tick', gain: 0.05, variant: 'word' },
  slot: { kind: 'tick', gain: 0.36, variant: 'click' },
  keyword: { kind: 'tick', gain: 0.32, variant: 'click' },
};
// [fim (revelação), duração]: corte de seção, impacto do clímax, Maré, dossiê e impacto da cartela (0,2 s antes dela, spec v2 §10.8)
const RISERS = [[rel('section', 0.15), 1.4], [rel('climax', 0.38), 1.9], [rel('tide', 0.55), 0.6], [rel('dossier'), 1.2], [rel('sign', -0.2), 1.0]];

// janelas em que f(t) > lim, amostrando a cada dt: [[t0, t1], ...]
function windows(f, t0, t1, lim = 0.5, dt = 0.02) {
  const out = []; let a = null;
  for (let t = t0; t <= t1 + 1e-9; t += dt) { const on = f(t) > lim; if (on && a === null) a = t; if (!on && a !== null) { out.push([a, t]); a = null; } }
  if (a !== null) out.push([a, t1]);
  return out.map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)]);
}
// janelas em que f(t) > lim na grade absoluta t = i·dt (f exata no instante), unindo pausas < 0,2 s: os sons contínuos que
// seguem uma curva do diretor (propulsores, carretel) — tools/test_audio.py mede as mesmas janelas
function gridWindows(f, t0, t1, lim, dt = 0.02) {
  const out = []; let a = null;
  for (let i = Math.ceil(t0 / dt - 1e-9); i <= Math.floor(t1 / dt + 1e-9); i++) {
    const t = i * dt, on = f(t) > lim;
    if (on && a === null) a = t;
    if (!on && a !== null) { out.push([a, t]); a = null; }
  }
  if (a !== null) out.push([a, t1]);
  return out.reduce((m, w) => { const l = m[m.length - 1]; if (l && w[0] - l[1] < 0.2) l[1] = w[1]; else m.push(w); return m; }, []);
}
// envelope [[dt, valor], ...] de f entre a e b (passo step, último ponto em b), relativo ao início do som
function envOf(f, a, b, step) {
  const out = [];
  for (let k = 0; ; k++) { const dt = Math.min(k * step, b - a); out.push([+dt.toFixed(3), +f(a + dt).toFixed(3)]); if (dt >= b - a - 1e-9) break; }
  return out;
}

export function audioEvents(motionEvents = [], D = null) {
  const ev = [];
  const add = (t, kind, o = {}) => { const e = { t: +(+t).toFixed(3), kind, gain: 0.5, ...o }; if (e.dur !== undefined) e.dur = +(+e.dur).toFixed(3); ev.push(e); };
  // 1) uma por animação de motion
  // anéis de sonar em sequência (< 0,8 s do vizinho: o trem do clímax, um por tempo da música) usam o ping curto 'train'
  const sonT = motionEvents.filter(m => m.kind === 'sonar').map(m => m.t);
  const inTrain = (t) => sonT.some(u => u !== t && Math.abs(u - t) < 0.8);
  for (const m of motionEvents) {
    let s = (m.t >= rel('sign') - 0.01 && CARTELA_SFX[m.kind]) || MOTION_SFX[m.kind];
    if (s && m.kind === 'sonar' && inTrain(m.t)) s = { ...s, gain: 0.32, variant: 'train' };
    if (s) add(m.t, s.kind, { ...s, src: 'motion', ref: `${m.kind}:${m.id}` });
  }
  // 2) o tique de vidro de cada cartão de serviço, em t0 + 0,2 s (hud.js › CARD_TIMES; o 5.3 e o 5.4 entram 0,15 s depois, logo
  //    após o corte do Eclipse — a Task 20 alinha o tique)
  //    (com cartão entrando no mesmo instante, o tique fica por baixo do vidro do cartão: os dois soavam como dois tiques)
  const cardT = motionEvents.filter(m => m.kind === 'card').map(m => m.t);
  for (const b of SERVICES) add(b.t0 + 0.2, 'tick', { gain: cardT.some(c => Math.abs(c - b.t0 - 0.2) < 0.15) ? 0.12 : 0.36, variant: 'hud', src: 'hud', ref: b.code });
  // 3) roteiro
  for (const [t, dur] of RISERS) add(t, 'riser', { gain: 0.42, dur, src: 'beat', ref: `riser@${t}` });
  add(rel('climax', 0.38), 'impact', { gain: 0.95, variant: 'deep', src: 'beat', ref: 'climax' });
  add(rel('section', 0.15), 'whoosh', { gain: 0.4, dur: 2.7, variant: 'scan', src: 'beat', ref: 'section' });   // varredura do corte de seção (diretor)
  add(rel('s6.4', 2.4), 'whoosh', { gain: 0.3, dur: 1.6, variant: 'scan', src: 'beat', ref: 'xray-out' });   // o casco se recompõe
  add(rel('under-open', -0.15), 'underwater_in', { gain: 0.5, src: 'beat', ref: 'abertura' });
  // cartela (spec v2 §10.8; T = 0 em sign): impacto grave 0,2 s antes (o acorde de Ré com nona entra na música, make_audio.py),
  // o mar sobe com as camadas e brilho quando o símbolo se completa (os cliques do LOG e da palavra-chave são os deles: CARTELA_SFX)
  add(rel('sign', -0.2), 'impact', { gain: 0.9, variant: 'deep', src: 'beat', ref: 'cartela:impacto' });
  add(rel('sign'), 'water', { gain: 0.42, variant: 'sea', dur: DURATION - rel('sign'), src: 'beat', ref: 'cartela:mar' });
  add(rel('sign', 2.25), 'tick', { gain: 0.6, variant: 'chime', src: 'beat', ref: 'cartela:brilho' });
  if (!D) return ev.sort((a, b) => a.t - b.t);
  const { stateAt, ZONES, INSPECT: I, LIFTS, STACKER, FORKLIFT, CAM_CUTS = [] } = D;
  for (const c of CAM_CUTS.filter(c => !CUTS.includes(c))) add(c, 'whoosh', { gain: 0.26, dur: 0.4, variant: 'soft', src: 'beat', ref: 'cut-ut' });
  for (const [k, z] of Object.entries(ZONES)) add(z.t, 'tick', { gain: 0.3, variant: 'zone', src: 'beat', ref: `zone.${k}` });
  add(I.pm.conv[0], 'hum', { gain: 0.22, dur: I.pm.conv[1] - I.pm.conv[0], variant: 'magnet', src: 'beat', ref: '5.1:pm' });
  add(I.ut.scan[0] + (I.ut.scan[1] - I.ut.scan[0]) * I.ut.flaw[0], 'tick', { gain: 0.34, variant: 'ping', src: 'beat', ref: '5.1:eco' });
  add(I.load.fill[0], 'water', { gain: 0.3, dur: I.load.fill[1] - I.load.fill[0], src: 'beat', ref: '5.2:bolsa' });
  add(I.load.hold[0], 'tick', { gain: 0.3, variant: 'ok', src: 'beat', ref: '5.2:ok' });
  I.gauge.strokes.forEach(([a], k) => add(a, 'tick', { gain: 0.26, variant: 'pump', src: 'beat', ref: `5.3:bomba${k + 1}` }));   // uma por bombada (Task 15)
  add(I.gauge.marks[I.gauge.marks.length - 1], 'tick', { gain: 0.3, variant: 'ok', src: 'beat', ref: '5.3:ok' });              // último ponto da calibração
  add(I.davit.check[0], 'hum', { gain: 0.14, dur: I.davit.check[1] - I.davit.check[0], variant: 'scan', src: 'beat', ref: '5.4:scan' });   // inspeção do turco
  add(I.davit.release, 'tick', { gain: 0.3, variant: 'ok', src: 'beat', ref: '5.4:ok' });                                     // gatos liberam (com destaque)
  // 4) mundo 3D
  const S = new Map(); const st = (t) => { const k = Math.round(t * 50); if (!S.has(k)) S.set(k, stateAt(k / 50)); return S.get(k); };
  for (const [a, b] of windows(t => st(t).wet, rel('under-open'), DURATION)) {       // mergulhos (a abertura já começa debaixo d'água)
    if (a > rel('under-open', 0.1)) { add(a, 'splash', { gain: 0.5, src: '3d', ref: 'mergulho' }); add(a, 'underwater_in', { gain: 0.5, src: '3d', ref: 'mergulho' }); }
    add(b, 'splash', { gain: 0.55, src: '3d', ref: 'superficie' }); add(b, 'underwater_out', { gain: 0.5, src: '3d', ref: 'superficie' });
  }
  for (const [a, b] of [[rel('under-open', -0.15), rel('surface', 1.58)], ...windows(t => st(t).wet, rel('s2.3', 2), rel('s4.1', 3))]) add(a, 'bubbles', { gain: 0.32, dur: +(b - a).toFixed(3), src: '3d', ref: 'agua' });
  for (const [a, b] of windows(t => st(t).svc['1.1'], rel('s1.1', -1), rel('s1.2', 1), 0.6)) add(a, 'weld', { gain: 0.5, dur: +(b - a).toFixed(3), src: '3d', ref: '1.1' });
  const flowW = (k, a0, a1) => windows(t => st(t).flows[k], a0, a1, 0.5);
  for (const [a, b] of flowW('diesel', rel('s3.1', -1), rel('section', 1))) add(a, 'water', { gain: 0.24, dur: +(Math.min(b, rel('s3.2')) - a).toFixed(3), variant: 'fuel', src: '3d', ref: '3.1' });
  for (const [a, b] of flowW('water', rel('s3.2', -1), rel('section', 1))) add(a, 'water', { gain: 0.3, dur: +(Math.min(b, rel('s3.4')) - a).toFixed(3), src: '3d', ref: '3.2' });
  for (const [a, b] of flowW('power', rel('s3.4', -1), rel('section', 1))) add(a, 'hum', { gain: 0.3, dur: +(Math.min(b, rel('s3.3')) - a).toFixed(3), variant: 'electric', src: '3d', ref: '3.4' });
  // propulsores: ronco e espuma enquanto ship.thrust > 0,05, com o volume seguindo a curva (atracação e saída)
  const thrust = (t) => { const T = D.stateAt(t).ship.thrust; return Math.max(T.bow, T.stern); };
  for (const [a, b] of gridWindows(thrust, 0, DURATION, 0.05)) add(a, 'thruster', { gain: 0.3, dur: b - a, env: envOf(thrust, a, b, 0.1), src: '3d', ref: 'propulsores' });
  // guindaste: janelas em que lança, giro ou gancho se movem
  const L = LIFTS.equip;
  const cm = (t) => { const a = st(t - 0.02).crane, b = st(t + 0.02).crane; return (30 * (Math.abs(b.slew - a.slew) + Math.abs(b.luff - a.luff)) + Math.abs(b.drop - a.drop)) / 0.04; };
  for (const [a, b] of windows(cm, rel('s1.2'), DURATION - 0.1, 0.6)) if (b - a >= 0.6) add(a, 'crane', { gain: a > rel('s4.3') ? 0.18 : 0.32, dur: +(b - a).toFixed(3), src: '3d', ref: a >= L.take[0] - 0.5 && a <= L.rise[1] ? '4.1' : 'guindaste' });
  add(L.take[1], 'clank', { gain: 0.34, variant: 'light', src: '3d', ref: '4.1:gancho' });
  add(L.down[1], 'clank', { gain: 0.55, src: '3d', ref: '4.2:assenta' });
  add(STACKER.lower[1], 'clank', { gain: 0.6, variant: 'heavy', src: '3d', ref: '4.3:conteiner' });
  add(FORKLIFT.lower[1], 'clank', { gain: 0.4, variant: 'light', src: '3d', ref: '4.4:palete' });
  // amarração (choreo.MOOR_T): retinida lançada, alça assentada no cabeço, cabo rangendo quando o guincho tensiona; na partida
  // (choreo.RELEASE_T) o cabo folga rangendo e a alça sai do cabeço
  const LID = D.LINE_IDS || [];
  (D.MOOR_T || []).forEach((m, i) => {
    add(m.throw, 'mooring', { gain: 0.34, variant: 'heave', src: '3d', ref: `retinida:${LID[i]}` });
    add(m.seat[1], 'mooring', { gain: 0.4, variant: 'thud', src: '3d', ref: `cabeco:${LID[i]}` });
    add(m.t0, 'mooring', { gain: 0.18, variant: 'creak', dur: 1.0, src: '3d', ref: `cabo:${LID[i]}` });
  });
  (D.RELEASE_T || []).forEach((r, i) => {
    add(r.slack[0], 'mooring', { gain: 0.16, variant: 'creak', dur: r.slack[1] - r.slack[0], src: '3d', ref: `folga:${LID[i]}` });
    add(r.lift[0], 'mooring', { gain: 0.24, variant: 'thud', src: '3d', ref: `solta:${LID[i]}` });
  });
  // partida do motor principal: o arranque pega no sopro de fumaça (UNDOCK.start, pico de smokePuff)
  if (D.UNDOCK) add(D.UNDOCK.start, 'engine_start', { gain: 0.6, src: '3d', ref: 'motor' });
  // barco de resposta: motor de popa enquanto manobra (volume pela velocidade); catraca do carretel e flutuadores batendo na
  // água seguindo o giro do tambor (boat.reel, rad/s); pontas da barreira amarradas no cais
  if (D.BOOM_T) {
    const boatV = (t) => { const b = D.stateAt(t).boat; return 0.35 + 0.65 * Math.min(1, b.speed / 5); };
    for (const [a, b] of windows(t => (st(t).boat?.active ? 1 : 0), rel('boom', -1), DURATION, 0.5)) add(a, 'hum', { gain: 0.5, dur: +(b - a).toFixed(3), variant: 'outboard', env: envOf(boatV, a, b, 0.1), src: '3d', ref: 'barco-resposta' });
    const reelV = (t) => Math.abs(D.stateAt(t + 0.01).boat.reel - D.stateAt(t - 0.01).boat.reel) / 0.02;
    for (const [a, b] of gridWindows(reelV, rel('boom', -1), DURATION, 0.3)) add(a, 'boom_reel', { gain: 0.42, dur: b - a, env: envOf(reelV, a, b, 0.05), src: '3d', ref: 'carretel' });
    add(rel('boom', 0.6), 'mooring', { gain: 0.3, variant: 'thud', src: '3d', ref: 'barreira:proa' });
    add(D.BOOM_T.deploy[1], 'mooring', { gain: 0.32, variant: 'thud', src: '3d', ref: 'barreira:popa' });
  }
  // whoosh nos movimentos rápidos de câmera: velocidade (posição e alvo) suavizada em 0,2 s; picos > 25 m/s que dominam ±0,6 s,
  // longe dos cortes e dos whooshes/impactos do roteiro
  const ALL_CUTS = [...new Set([...CUTS, ...CAM_CUTS])];
  const busy = ev.filter(e => e.kind === 'whoosh' || e.kind === 'impact').map(e => e.t).concat(ALL_CUTS);
  const dt = 0.04, raw = [];
  for (let i = 1; i <= Math.round(DURATION / dt); i++) {
    const t = i * dt, s = st(t), p = st(t - dt);
    if (ALL_CUTS.some(c => c > t - dt - 1e-9 && c <= t + 1e-9)) { raw.push([t, 0]); continue; }   // o salto do corte não é movimento
    const v = Math.hypot(...s.cam.pos.map((x, k) => x - p.cam.pos[k])) / dt, tv = Math.hypot(...s.cam.target.map((x, k) => x - p.cam.target[k])) / dt;
    raw.push([t, Math.max(v, 0.6 * tv)]);
  }
  const sp = raw.map(([t], i) => { let a = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(raw.length - 1, i + 2); j++) { a += raw[j][1]; n++; } return [t, a / n]; });
  const W = Math.round(0.6 / dt);
  for (let i = W; i < sp.length - W; i++) {
    const [t, m] = sp[i];
    let top = true; for (let j = i - W; j <= i + W && top; j++) if (j !== i && sp[j][1] > m) top = false;
    if (top && m > 25 && !busy.some(b => Math.abs(b - t) < 0.6)) add(t, 'whoosh', { gain: +Math.min(0.4, 0.12 + (m - 25) / 220).toFixed(3), dur: 0.8, variant: 'cam', src: '3d', ref: 'camera' });
  }
  return ev.sort((a, b) => a.t - b.t || a.kind.localeCompare(b.kind));
}

// curvas contínuas para a mixagem: under (câmera debaixo d'água → passa-baixa na música e nos sons do mundo)
export function audioEnv(D, step = 0.02) {
  const n = Math.round(DURATION / step) + 1, under = [];
  for (let i = 0; i < n; i++) { const t = i * step; under.push(t < rel('under-open', -0.15) ? 0 : +D.stateAt(t).under.toFixed(3)); }
  return { step, under };
}
