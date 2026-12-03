// node tools/test_fx.cjs — cada efeito de fx.js renderiza sem erro e é determinístico (mesmo t → mesmo PNG)
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fx-'));
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const shot = (fn, args, t, out) => execFileSync('node', [path.join(__dirname, 'model_shot.cjs'), 'fx.js', fn, out, JSON.stringify(args), `set={"u":1,"t":${t}}`], { encoding: 'utf8' });
const CASES = [
  ['sparks', [{ seed: 3, rate: 1, origin: [0, 1, 0] }]], ['paintMist', [{ seed: 2 }]], ['bubbles', [{ seed: 3, origin: [0, -3, 0] }]],
  ['flowLine', [[[0, 0, 0], [4, 1.5, 0], [8, 1, 3], [12, 2, 5]], 0xffaa00]], ['perimeter', [4]],
  ['smoke', [{ seed: 5, origins: [[0, 2, 0], [0.8, 2, 0]] }]],
  ['stream', [[[0, 0, 0], [3, 1, 0], [6, 1, 2], [9, 2, 2]], { seed: 7 }]],
];
for (const [fn, args] of CASES) {
  const a = path.join(tmp, fn + '-a.png'), b = path.join(tmp, fn + '-b.png');
  const log = shot(fn, args, 2.3, a) + shot(fn, args, 2.3, b);
  ok(!/\[pageerror\]|\[build error\]/.test(log) && fs.statSync(a).size > 10000, `${fn}: renderiza sem erro`);
  ok(Buffer.compare(fs.readFileSync(a), fs.readFileSync(b)) === 0, `${fn}: mesmo t → mesmo quadro`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
