// node tools/test_integrity_views.cjs — o portão visual acha o que tem de achar (Task 3):
// integrity_views.cjs --selftest monta uma esfera de contorno errado (some com o recorte por visão) e uma caixa sem
// uma face (vê-se através dela); tem de sair com código 1 e acusar as duas, sem acusar a parede fechada de controle.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'iv-'));
const r = spawnSync('node', [path.join(__dirname, 'integrity_views.cjs'), out, '--selftest'], { encoding: 'utf8', timeout: 600000 });
const log = (r.stdout || '') + (r.stderr || '');
ok(r.status === 1, `sai com código 1 na cena de controle (${r.status})`);
let rep = null; try { rep = JSON.parse(fs.readFileSync(path.join(out, 'integrity_views.json'), 'utf8')); } catch (e) { /* sem relatório */ }
ok(!!rep && rep.mode === 'selftest' && rep.views >= 6, `relatório gravado com as vistas (${rep ? rep.views : 'nenhum'})`);
const f = (n) => (rep ? rep.found : []).find(x => x.name.startsWith(n)) || { cull: 0, open: 0 };
const sph = f('esfera-contorno-errado'), box = f('caixa-aberta'), wall = f('parede-fechada');
ok(sph.cull > rep?.limit, `esfera de contorno errado descoberta pelo recorte por visão (${sph.cull} px)`);
ok(box.open > rep?.limit, `caixa sem face descoberta pela dupla face (${box.open} px)`);
ok(sph.open === 0 && box.cull === 0, `cada defeito acusado só pela sua passada (esfera dupla face ${sph.open}, caixa recorte ${box.cull})`);
ok(wall.cull + wall.open <= (rep?.limit ?? 0), `parede fechada de controle não acusada (${wall.cull + wall.open} px)`);
ok(/ACIMA\s+esfera-contorno-errado/.test(log) && /ACIMA\s+caixa-aberta/.test(log), 'as duas descobertas impressas na saída');
fs.rmSync(out, { recursive: true, force: true });
if (fails) console.log(log.split('\n').slice(-12).join('\n'));
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
