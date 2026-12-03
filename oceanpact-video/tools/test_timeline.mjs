// node tools/test_timeline.mjs — a tabela de beats segue o roteiro da seção 6 do spec
import { DURATION, ACTS, BEATS, SERVICES, CUTS, beat, beatsAt } from '../hf/assets/world/timeline.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };

const CODES = ['1.1','1.2','1.3','1.4','2.1','2.2','2.3','2.4','3.1','3.2','3.3','3.4','4.1','4.2','4.3','4.4','5.1','5.2','5.3','5.4','6.1','6.2','6.3','6.4'];
ok(DURATION === 135, 'duração 135 s');
ok(JSON.stringify(ACTS.map(a => [a.t0, a.t1])) === JSON.stringify([[0, 14], [14, 36], [36, 86], [86, 108], [108, 135]]), 'atos 1–5 nos tempos do spec');
ok(BEATS.length === 33, `33 beats, um por linha do roteiro (${BEATS.length})`);
ok(CODES.every(c => SERVICES.filter(b => b.code === c).length === 1) && SERVICES.length === 24, '24 serviços, cada um uma vez');
ok(SERVICES.every(b => b.title && b.t1 - b.t0 >= 2.0), 'todo serviço com título e ≥ 2 s');
ok(BEATS.every((b, i) => i === 0 || b.t0 >= BEATS[i - 1].t0), 'beats em ordem');
ok(BEATS.every((b, i) => i === 0 || b.t0 === BEATS[i - 1].t1), 'beats contíguos, sem buraco nem sobreposição');
ok(BEATS[0].t0 === 0 && BEATS.at(-1).t1 === DURATION, 'beats cobrem 0–135 s');
ok(BEATS.every(b => { const a = ACTS.find(x => x.id === b.act); return a && b.t0 >= a.t0 && b.t1 <= a.t1; }), 'cada beat dentro do seu ato');
ok(beat('climax').t0 === 99 && beat('climax').t1 === 108, 'clímax 1:39–1:48');
ok(beat('s2.2').t0 === 77 && beat('s2.2').t1 === 86, 'mergulho 1:17–1:26');
ok(beat('s3.1').t0 === 20 && beat('s5.4').t1 === 119, 'cais 0:20 e salvatagem até 1:59');
// no máximo 7 palavras na tela de uma vez: " / " quebra uma frase em partes exibidas uma após a outra;
// "·" separa título e condição, que aparecem em linhas diferentes da etiqueta
const words = s => s.split(/\s+/).filter(w => w && w !== '·').length;
const chunks = BEATS.flatMap(b => [b.title, b.cond, ...(b.text ? b.text.split(' / ') : [])]).filter(Boolean);
ok(chunks.every(s => words(s) <= 7), `textos ≤ 7 palavras por vez (${chunks.filter(s => words(s) > 7).join(' | ') || 'ok'})`);
ok(beat('under-open').text.replace(' / ', ' ') === 'Cada dia parado é um dia *fora* de operação.', 'frase de abertura do spec, intacta');
ok(BEATS.filter(b => b.text).every(b => (b.text.match(/\*[^*]+\*/g) || []).length <= 1), 'no máximo uma palavra de ênfase (itálico) por frase');
ok(Array.isArray(CUTS) && CUTS.includes(8), 'match cut na linha d’água em 0:08');
ok(beatsAt(42).some(b => b.id === 's1.1') && beatsAt(42).length === 1, 'beatsAt encontra o beat ativo');
ok(beatsAt(-1).length === 0 && beatsAt(200).length === 0, 'beatsAt vazio fora do filme');

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
