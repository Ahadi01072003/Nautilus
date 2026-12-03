// node tools/test_timeline.mjs — a tabela de beats v2 segue o roteiro da seção 7 do spec v2 (145 s, 8 atos)
import { DURATION, ACTS, BEATS, SERVICES, CUTS, CHAPTERS, TRANSITIONS, beat, beatsAt, rel } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ok(DURATION === 145, `duração 145 s (${DURATION})`);
ok(same(ACTS.map(a => [a.t0, a.t1]), [[0, 14], [14, 32], [32, 50], [50, 78], [78, 92], [92, 112], [112, 132], [132, 145]]), 'oito atos nos tempos do spec v2 §7');
ok(same(ACTS.map(a => a.key), ['chamado', 'chegada', 'cais', 'por-dentro', 'casco', 'simultaneidade', 'prova', 'partida']), 'atos com as chaves do plano');

// beats nos tempos do plano (id: t0–t1)
const WANT = [['sonar', 0, 3], ['under-open', 3, 10], ['surface', 10, 14], ['dock', 14, 22], ['boom', 22, 32], ['s3.1', 32, 36.5], ['s3.2', 36.5, 40],
  ['s3.4', 40, 44], ['s3.3', 44, 50], ['section', 50, 53], ['s1.1', 53, 56], ['s1.2', 56, 60], ['s1.3', 60, 63], ['s1.4', 63, 66], ['s6.1', 66, 69],
  ['s6.2', 69, 72], ['s6.3', 72, 75], ['s6.4', 75, 78], ['s2.3', 78, 81], ['s2.1', 81, 84], ['s2.4', 84, 87], ['s2.2', 87, 92], ['s4.1', 92, 95],
  ['s4.2', 95, 98], ['s4.3', 98, 101], ['s4.4', 101, 104], ['climax', 104, 112], ['tide', 112, 113], ['s5.1', 113, 118], ['s5.2', 118, 121],
  ['s5.3', 121, 124.5], ['s5.4', 124.5, 128.5], ['dossier', 128.5, 132], ['undock', 132, 135], ['depart', 135, 140.6], ['sign', 140.6, 145]];
ok(same(BEATS.map(b => [b.id, b.t0, b.t1]), WANT), `beats nos tempos do plano (${BEATS.length} beats)`);
ok(BEATS.every((b, i) => i === 0 || b.t0 === BEATS[i - 1].t1) && BEATS[0].t0 === 0 && BEATS.at(-1).t1 === DURATION, 'beats contíguos de 0 a 145 s');
ok(BEATS.every(b => { const a = ACTS.find(x => x.id === b.act); return a && b.t0 >= a.t0 && b.t1 <= a.t1; }), 'cada beat dentro do seu ato');

// 24 serviços, uma vez cada, no início da tabela de cobertura do spec v2 §7, com título e condição técnica
const COVER = { '1.1': 53, '1.2': 56, '1.3': 60, '1.4': 63, '2.1': 81, '2.2': 87, '2.3': 78, '2.4': 84, '3.1': 32, '3.2': 36.5, '3.3': 44, '3.4': 40,
  '4.1': 92, '4.2': 95, '4.3': 98, '4.4': 101, '5.1': 113, '5.2': 118, '5.3': 121, '5.4': 124.5, '6.1': 66, '6.2': 69, '6.3': 72, '6.4': 75 };
ok(SERVICES.length === 24 && Object.keys(COVER).every(c => SERVICES.filter(b => b.code === c).length === 1), '24 serviços, cada um uma vez');
const offCover = SERVICES.filter(b => COVER[b.code] !== b.t0).map(b => `${b.code}@${b.t0}`);
ok(!offCover.length, `cada serviço começa no tempo da cobertura do spec (${offCover.join(', ') || 'ok'})`);
ok(SERVICES.every(b => b.title && b.cond), 'todo serviço com título e condição técnica');
ok(beat('s5.4').cond === 'por prestador habilitado', 'salvatagem com a condição do spec: por prestador habilitado');

// textos: ≤ 7 palavras por vez; uma palavra-chave *…* por frase (pilares sem); frases exatas do spec v2 §7
const words = s => s.split(/\s+/).filter(w => w && w !== '·').length;
const chunks = BEATS.flatMap(b => [b.title, b.cond, ...(b.text ? b.text.split(' / ') : [])]).filter(Boolean);
ok(chunks.every(s => words(s) <= 7), `textos ≤ 7 palavras por vez (${chunks.filter(s => words(s) > 7).join(' | ') || 'ok'})`);
const keyOf = b => (b.text.match(/\*[^*]+\*/g) || []).length;
ok(BEATS.filter(b => b.text && b.id !== 'depart').every(b => keyOf(b) === 1) && keyOf(beat('depart')) === 0, 'uma palavra-chave por frase (os pilares não têm)');
const PHRASES = {
  'under-open': 'Cada dia parado / é um dia *fora* de operação.',
  dock: 'Manutenção completa. / Com a embarcação *atracada*.',
  boom: 'Meio ambiente protegido / desde a *atracação*.',
  section: 'Por dentro, / cada *sistema*.',
  climax: 'Tudo em *uma* / janela de atracação.',
  dossier: 'Cada serviço / termina em *prova*.',
  depart: 'Segurança · Agilidade · Equipe · Infraestrutura',
  sign: 'Seu parceiro *estratégico* para operações offshore',
};
const wrong = Object.entries(PHRASES).filter(([id, txt]) => beat(id).text !== txt).map(([id]) => id);
ok(!wrong.length, `frases do spec v2 §7 exatas (${wrong.join(', ') || 'ok'})`);
ok(BEATS.filter(b => b.text).length === Object.keys(PHRASES).length, 'nenhuma frase fora do roteiro');

// rel, capítulos e transições
ok(rel('s5.1', 1) === 114 && rel('dock') === 14 && rel('sign', 4.4) === 145, 'rel(id, dt) = início do beat + dt');
let threw = false; try { rel('spark'); } catch { threw = true; }
ok(threw, 'rel com beat desconhecido falha alto');
ok(CHAPTERS.length === 7 && same(CHAPTERS.map(c => c.label), ['01 — Chegada', '02 — Cais', '03 — Por dentro', '04 — Casco e convés', '05 — Simultaneidade', '06 — Prova', '07 — Partida']), 'sete capítulos com os rótulos do spec');
ok(CHAPTERS.every((c, i) => c.t0 === ACTS[i + 1].t0 && c.t1 > c.t0) && CHAPTERS.at(-1).t1 === beat('sign').t0, 'capítulo n no início do ato n + 1; nenhum no Ato 1 nem na cartela');
ok(same(TRANSITIONS.map(x => [x.kind, x.t0, x.t1, x.cut]), [['mare', 112, 113.3, 112.55], ['eclipse', 121, 121.5, 121.25], ['eclipse', 124.5, 125, 124.75]]), 'Maré 112–113,3 (corte 112,55); Eclipses 121–121,5 e 124,5–125');
ok(TRANSITIONS.every(x => x.cut >= x.t0 && x.cut <= x.t1), 'cada corte dentro da sua transição');
ok(same(CUTS, TRANSITIONS.map(x => x.cut)), 'CUTS = cortes das transições');
ok(beatsAt(54).length === 1 && beatsAt(54)[0].id === 's1.1', 'beatsAt encontra o beat ativo');
ok(beatsAt(-1).length === 0 && beatsAt(200).length === 0, 'beatsAt vazio fora do filme');

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
