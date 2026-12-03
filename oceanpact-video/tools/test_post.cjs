// node tools/test_post.cjs — pós-processamento v2 (Task 4): a prévia desenha o 3D em escala 0,75 (1440×810) com
// oclusão de ambiente; o mesmo quadro em dois processos sai idêntico (hash), e a oclusão muda a imagem de verdade.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawnSync } = require('child_process');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const T = 46, FPS = 30, F = Math.round(T * FPS);   // cais no 3.3: muita geometria encostada (a oclusão aparece)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'post-'));
const render = (dir, env = {}) => {
  const r = spawnSync('node', [path.join(__dirname, 'render_world.cjs'), dir, String(F), String(F + 1), String(FPS)], { encoding: 'utf8', timeout: 900000, env: { ...process.env, ...env } });
  const file = path.join(dir, `f${String(F).padStart(5, '0')}.jpg`);
  return { log: (r.stdout || '') + (r.stderr || ''), file, okRun: r.status === 0 && fs.existsSync(file) };
};
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

const A = render(path.join(tmp, 'a')), B = render(path.join(tmp, 'b')), N = render(path.join(tmp, 'n'), { AO: '0' });
ok(A.okRun && B.okRun && N.okRun, 'render_world desenhou o quadro nos três processos' + (A.okRun ? '' : ': ' + A.log.split('\n').slice(-4).join(' | ')));
ok(/escala 0\.75 \(1440×810\)/.test(A.log), `prévia em escala 0,75 (${(A.log.match(/escala [^,\n]*/) || ['?'])[0]})`);
ok(/oclusão ligada/.test(A.log) && /oclusão desligada/.test(N.log), 'oclusão ligada na prévia e desligável (AO=0) para a comparação');
if (A.okRun && B.okRun) ok(hash(A.file) === hash(B.file), `mesmo quadro (t=${T} s) em dois processos tem hash idêntico (${hash(A.file).slice(0, 10)} / ${hash(B.file).slice(0, 10)})`);
if (A.okRun && N.okRun) {
  const py = spawnSync('python3', ['-c', `
import sys
from PIL import Image, ImageChops
a = Image.open(sys.argv[1]).convert('RGB'); b = Image.open(sys.argv[2]).convert('RGB')
d = ImageChops.difference(a, b).convert('L').point(lambda v: 255 if v > 10 else 0)
print(sum(1 for v in d.getdata() if v) / (a.size[0] * a.size[1]))`, A.file, N.file], { encoding: 'utf8' });
  const frac = parseFloat(py.stdout);
  ok(frac > 0.005, `com a oclusão a imagem difere da sem oclusão em mais de 0,5% dos pixels (${(frac * 100).toFixed(2)}%)`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); process.exit(fails ? 1 : 0);
