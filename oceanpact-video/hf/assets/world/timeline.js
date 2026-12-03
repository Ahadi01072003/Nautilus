// timeline.js — tabela de beats do roteiro (spec, seção 6). FONTE ÚNICA dos tempos e textos:
// o diretor 3D (director.js), as etiquetas (hud.js), os títulos HyperFrames (make_overlays.py)
// e o áudio (make_audio.py, via timeline.json) leem daqui. Tempos em segundos.
//
// Convenções de texto:
//   *palavra*  → a única palavra de ênfase da frase, em Instrument Serif itálico
//   " / "      → quebra de exibição: as partes aparecem uma após a outra (máx. 7 palavras na tela)
//   title/cond → etiqueta 3D do serviço: nome e condição técnica (linha em itálico)

export const DURATION = 135;

export const ACTS = [
  { id: 1, name: 'Faísca', t0: 0, t1: 14 },
  { id: 2, name: 'O cais conecta', t0: 14, t1: 36 },
  { id: 3, name: 'Raio-X', t0: 36, t1: 86 },
  { id: 4, name: 'Simultaneidade', t0: 86, t1: 108 },
  { id: 5, name: 'Prova e partida', t0: 108, t1: 135 },
];

// [id, t0, t1, act, code, title, cond, text]
const ROWS = [
  // Ato 1 · Faísca
  ['spark', 0, 4, 1, null, null, null, null],
  ['symbol', 4, 8, 1, null, null, null, null],
  ['under-open', 8, 14, 1, null, null, null, 'Cada dia parado / é um dia *fora* de operação.'],
  // Ato 2 · O cais conecta
  ['yard', 14, 20, 2, null, null, null, 'Manutenção completa. Com a embarcação *atracada*.'],
  ['s3.1', 20, 24, 2, '3.1', 'Abastecimento de combustível', 'por linha ou caminhão-tanque', null],
  ['s3.2', 24, 27, 2, '3.2', 'Água potável', 'com medição', null],
  ['s3.4', 27, 31, 2, '3.4', 'Energia de terra', 'shore power', null],
  ['s3.3', 31, 36, 2, '3.3', 'Resíduos', 'coleta segregada e documentada', null],
  // Ato 3 · Raio-X
  ['xray-in', 36, 40, 3, null, null, null, 'Por dentro, cada *sistema*.'],
  ['s1.1', 40, 44, 3, '1.1', 'Soldagem e reparos estruturais', 'trabalho a quente com permissão', null],
  ['s1.2', 44, 48, 3, '1.2', 'Motores auxiliares, bombas e geradores', null, null],
  ['s1.3', 48, 51, 3, '1.3', 'Manutenção elétrica', 'com bloqueio e etiquetagem', null],
  ['s1.4', 51, 54, 3, '1.4', 'Hidráulica e tubulações', null, null],
  ['s6.1', 54, 58, 3, '6.1', 'Combate a incêndio', null, null],
  ['s6.2', 58, 62, 3, '6.2', 'Limpeza de tanques', 'espaço confinado monitorado', null],
  ['s6.3', 62, 65, 3, '6.3', 'Ventilação e climatização', null, null],
  ['s6.4', 65, 68, 3, '6.4', 'Automação e instrumentação', null, null],
  ['s2.3', 68, 71, 3, '2.3', 'Tratamento anticorrosivo', null, null],
  ['s2.1', 71, 74, 3, '2.1', 'Pintura do costado', 'acima da linha d’água', null],
  ['s2.4', 74, 77, 3, '2.4', 'Reparos no convés', null, null],
  ['s2.2', 77, 86, 3, '2.2', 'Inspeção subaquática', 'mergulhadores ou ROV, em áreas autorizadas', null],
  // Ato 4 · Simultaneidade
  ['s4.1', 86, 90, 4, '4.1', 'Içamento', 'com plano de içamento', null],
  ['s4.2', 90, 93, 4, '4.2', 'Instalação de máquinas e acessórios', null, null],
  ['s4.3', 93, 96, 4, '4.3', 'Movimentação de módulos e contêineres', null, null],
  ['s4.4', 96, 99, 4, '4.4', 'Cargas e sobressalentes', null, null],
  ['climax', 99, 108, 4, null, null, null, 'Tudo em *uma* janela de atracação.'],
  // Ato 5 · Prova e partida
  ['s5.1', 108, 111, 5, '5.1', 'Ensaios não destrutivos', 'visual, LP, PM, ultrassom', null],
  ['s5.2', 111, 114, 5, '5.2', 'Teste de carga', 'com certificação', null],
  ['s5.3', 114, 116, 5, '5.3', 'Calibração de instrumentos', null, null],
  ['s5.4', 116, 119, 5, '5.4', 'Salvatagem', 'por prestador habilitado', null],
  ['seals', 119, 124, 5, null, null, null, 'Cada serviço termina em *prova*.'],
  ['depart', 124, 130, 5, null, null, null, 'Segurança · Agilidade · Equipe · Infraestrutura'],
  ['sign', 130, 135, 5, null, null, null, 'Seu parceiro estratégico para operações offshore'],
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

// Instantes de match cut, em que a câmera pode saltar de um quadro para o outro:
// 0:08 — o símbolo vira linha d'água e o plano passa para baixo d'água (a câmera já está lá: sem salto);
// 1:48 — corte por forma do clímax para o macro do ensaio (esfera de zona → ponto do ensaio, nos títulos);
// 1:49,7 — corte por forma no 5.1: a linha da trinca nas partículas magnéticas vira a linha de base do ultrassom.
export const CUTS = [8, 108, 109.7];

// Áreas da tela reservadas aos títulos HyperFrames ({ id, t0, t1, rect: [x0, y0, x1, y1] } em px de 1920×1080): quem as
// mede e grava em timeline.json › reserved é tools/make_overlays.py; as etiquetas 3D (hud.js) desviam delas.

// ---- Áudio (tools/make_audio.py, via timeline.json › events e › audioEnv) ----
// Um evento por som: { t, kind, gain, dur?, variant?, pan?, src, ref }. t é o ponto de sincronia (a batida, o pico do
// whoosh — ou o início, na varredura 'scan' —, o fim do riser, o início de um som contínuo). Fontes: 'motion' (uma por animação dos títulos, motionEvents de
// tools/make_overlays.py), 'hud' (um tique por etiqueta 3D que entra), 'beat' (roteiro: risers antes das revelações,
// impacto do clímax, varreduras, ensaios do ato 5) e '3d' (mundo: água, solda, guindaste, mergulho, cabos, câmera).
// O diretor entra como parâmetro D (timeline.js não importa o diretor: ele é que importa a timeline).
export const SFX_KINDS = ['whoosh', 'tick', 'riser', 'impact', 'stamp', 'hum', 'bubbles', 'weld', 'crane', 'water', 'clank', 'splash', 'underwater_in', 'underwater_out'];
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
  curtain: { kind: 'whoosh', gain: 0.36, dur: 0.9, variant: 'long' },
  logo: { kind: 'impact', gain: 0.55, variant: 'soft' },
};
const RISERS = [[36.2, 1.4], [99.4, 1.9], [108.0, 0.6], [118.85, 1.2], [129.8, 1.0]];   // [fim (revelação), duração]

// janelas em que f(t) > lim, amostrando a cada dt: [[t0, t1], ...]
function windows(f, t0, t1, lim = 0.5, dt = 0.02) {
  const out = []; let a = null;
  for (let t = t0; t <= t1 + 1e-9; t += dt) { const on = f(t) > lim; if (on && a === null) a = t; if (!on && a !== null) { out.push([a, t]); a = null; } }
  if (a !== null) out.push([a, t1]);
  return out.map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)]);
}

export function audioEvents(motionEvents = [], D = null) {
  const ev = [];
  const add = (t, kind, o = {}) => { const e = { t: +(+t).toFixed(3), kind, gain: 0.5, ...o }; if (e.dur !== undefined) e.dur = +(+e.dur).toFixed(3); ev.push(e); };
  // 1) uma por animação de motion
  for (const m of motionEvents) { const s = MOTION_SFX[m.kind]; if (s) add(m.t, s.kind, { ...s, src: 'motion', ref: `${m.kind}:${m.id}` }); }
  // 2) um tique por etiqueta 3D, quando o ponto acende (hud.js: entrada em t0 + 0,2 s)
  for (const b of SERVICES) add(b.t0 + 0.2, 'tick', { gain: 0.36, variant: 'hud', src: 'hud', ref: b.code });
  // 3) roteiro
  for (const [t, dur] of RISERS) add(t, 'riser', { gain: 0.42, dur, src: 'beat', ref: `riser@${t}` });
  add(99.4, 'impact', { gain: 0.95, variant: 'deep', src: 'beat', ref: 'climax' });
  add(36.2, 'whoosh', { gain: 0.4, dur: 3.6, variant: 'scan', src: 'beat', ref: 'xray-in' });     // varredura do raio-X (diretor: 36,2–39,8)
  add(67.4, 'whoosh', { gain: 0.3, dur: 1.6, variant: 'scan', src: 'beat', ref: 'xray-out' });     // casco real volta (67,4–69)
  add(CUTS[2], 'whoosh', { gain: 0.26, dur: 0.4, variant: 'soft', src: 'beat', ref: 'cut-ut' });
  add(7.6, 'underwater_in', { gain: 0.5, src: 'beat', ref: 'abertura' });
  if (!D) return ev.sort((a, b) => a.t - b.t);
  const { stateAt, ZONES, INSPECT: I, LIFTS, STACKER, FORKLIFT } = D;
  for (const [k, z] of Object.entries(ZONES)) add(z.t, 'tick', { gain: 0.3, variant: 'zone', src: 'beat', ref: `zone.${k}` });
  add(I.pm.conv[0], 'hum', { gain: 0.22, dur: I.pm.conv[1] - I.pm.conv[0], variant: 'magnet', src: 'beat', ref: '5.1:pm' });
  add(I.ut.scan[0] + (I.ut.scan[1] - I.ut.scan[0]) * I.ut.flaw[0], 'tick', { gain: 0.34, variant: 'ping', src: 'beat', ref: '5.1:eco' });
  add(I.load.fill[0], 'water', { gain: 0.3, dur: I.load.fill[1] - I.load.fill[0], src: 'beat', ref: '5.2:bolsa' });
  add(I.load.hold[0], 'tick', { gain: 0.3, variant: 'ok', src: 'beat', ref: '5.2:ok' });
  add(I.gauge.pump[0], 'tick', { gain: 0.26, variant: 'pump', src: 'beat', ref: '5.3:bomba' });
  add(I.gauge.ok[0], 'tick', { gain: 0.3, variant: 'ok', src: 'beat', ref: '5.3:ok' });
  add(I.davit.scan[0], 'hum', { gain: 0.14, dur: I.davit.scan[1] - I.davit.scan[0], variant: 'scan', src: 'beat', ref: '5.4:scan' });
  add(I.davit.ok[0], 'tick', { gain: 0.3, variant: 'ok', src: 'beat', ref: '5.4:ok' });
  // 4) mundo 3D
  const S = new Map(); const st = (t) => { const k = Math.round(t * 50); if (!S.has(k)) S.set(k, stateAt(k / 50)); return S.get(k); };
  for (const [a, b] of windows(t => st(t).wet, 8.0, DURATION)) {                    // mergulhos (a abertura já começa debaixo d'água)
    if (a > 8.1) { add(a, 'splash', { gain: 0.5, src: '3d', ref: 'mergulho' }); add(a, 'underwater_in', { gain: 0.5, src: '3d', ref: 'mergulho' }); }
    add(b, 'splash', { gain: 0.55, src: '3d', ref: 'superficie' }); add(b, 'underwater_out', { gain: 0.5, src: '3d', ref: 'superficie' });
  }
  for (const [a, b] of [[7.6, 14.95], ...windows(t => st(t).wet, 70, 90)]) add(a, 'bubbles', { gain: 0.32, dur: +(b - a).toFixed(3), src: '3d', ref: 'agua' });
  for (const [a, b] of windows(t => st(t).svc['1.1'], 39, 45, 0.6)) add(a, 'weld', { gain: 0.5, dur: +(b - a).toFixed(3), src: '3d', ref: '1.1' });
  const flowW = (k, a0, a1) => windows(t => st(t).flows[k], a0, a1, 0.5);
  for (const [a, b] of flowW('diesel', 19, 37)) add(a, 'water', { gain: 0.24, dur: +(Math.min(b, 24) - a).toFixed(3), variant: 'fuel', src: '3d', ref: '3.1' });
  for (const [a, b] of flowW('water', 23, 37)) add(a, 'water', { gain: 0.3, dur: +(Math.min(b, 27) - a).toFixed(3), src: '3d', ref: '3.2' });
  for (const [a, b] of flowW('power', 26, 37)) add(a, 'hum', { gain: 0.3, dur: +(Math.min(b, 31) - a).toFixed(3), variant: 'electric', src: '3d', ref: '3.4' });
  for (const [a, b] of windows(t => st(t).thrusters, 14, DURATION, 0.5)) add(a, 'hum', { gain: 0.2, dur: +(b - a).toFixed(3), variant: 'engine', src: '3d', ref: 'maquinas' });
  // guindaste: janelas em que lança, giro ou gancho se movem
  const L = LIFTS.equip;
  const cm = (t) => { const a = st(t - 0.02).crane, b = st(t + 0.02).crane; return (30 * (Math.abs(b.slew - a.slew) + Math.abs(b.luff - a.luff)) + Math.abs(b.drop - a.drop)) / 0.04; };
  for (const [a, b] of windows(cm, 60, DURATION - 0.1, 0.6)) if (b - a >= 0.6) add(a, 'crane', { gain: a > 93 ? 0.18 : 0.32, dur: +(b - a).toFixed(3), src: '3d', ref: a >= L.take[0] - 0.5 && a <= L.rise[1] ? '4.1' : 'guindaste' });
  add(L.take[1], 'clank', { gain: 0.34, variant: 'light', src: '3d', ref: '4.1:gancho' });
  add(L.down[1], 'clank', { gain: 0.55, src: '3d', ref: '4.2:assenta' });
  add(STACKER.lower[1], 'clank', { gain: 0.6, variant: 'heavy', src: '3d', ref: '4.3:conteiner' });
  add(FORKLIFT.lower[1], 'clank', { gain: 0.4, variant: 'light', src: '3d', ref: '4.4:palete' });
  for (const [a] of windows(t => st(t).ship.moored, 14, 30, 0.5)) add(a, 'clank', { gain: 0.42, variant: 'rope', src: '3d', ref: 'amarracao' });
  for (const [, b] of windows(t => st(t).ship.moored, 100, DURATION, 0.5)) add(b, 'clank', { gain: 0.36, variant: 'rope', src: '3d', ref: 'desatraca' });
  // whoosh nos movimentos rápidos de câmera: velocidade (posição e alvo) suavizada em 0,2 s; picos > 25 m/s que dominam ±0,6 s,
  // longe dos cortes e dos whooshes/impactos do roteiro
  const busy = ev.filter(e => e.kind === 'whoosh' || e.kind === 'impact').map(e => e.t).concat(CUTS);
  const dt = 0.04, raw = [];
  for (let i = 1; i <= Math.round(DURATION / dt); i++) {
    const t = i * dt, s = st(t), p = st(t - dt);
    if (CUTS.some(c => c > t - dt - 1e-9 && c <= t + 1e-9)) { raw.push([t, 0]); continue; }   // o salto do corte não é movimento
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
  for (let i = 0; i < n; i++) { const t = i * step; under.push(t < 7.6 ? 0 : +D.stateAt(t).under.toFixed(3)); }
  return { step, under };
}
