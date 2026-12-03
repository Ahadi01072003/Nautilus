// node tools/test_determinism.cjs — o mesmo instante renderizado em dois processos separados dá o mesmo quadro
// Renderiza t = 18,0 s (quadro 180 a 10 fps) duas vezes com render_world.cjs e compara o SHA-256 dos JPEGs.
// Garante que os workers paralelos do render final montam quadros idênticos nas emendas.
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const TOOL = path.join(__dirname, 'render_world.cjs');
const FRAME = 180, FPS = 10;
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('PASS', msg); };

function renderOnce(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `det-${tag}-`));
  let log = '';
  try {
    log = execFileSync('node', [TOOL, dir, String(FRAME), String(FRAME + 1), String(FPS)], { encoding: 'utf8', timeout: 600000, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, READY_TIMEOUT: '240000' } });
  } catch (e) { log = (e.stdout || '') + (e.stderr || '') + String(e.message); }
  const file = path.join(dir, `f${String(FRAME).padStart(5, '0')}.jpg`);
  const exists = fs.existsSync(file);
  const hash = exists ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') : null;
  return { log, exists, hash, errors: log.split('\n').filter(l => l.includes('[pageerror]')) };
}

const a = renderOnce('a'), b = renderOnce('b');
ok(a.exists && b.exists, `quadro de t = 18 s gerado nos dois processos${a.exists ? '' : ' — log: ' + a.log.slice(-400)}`);
ok(a.errors.length === 0 && b.errors.length === 0, `sem [pageerror] (${[...a.errors, ...b.errors].slice(0, 3).join(' | ') || 'ok'})`);
ok(a.hash && a.hash === b.hash, `SHA-256 igual nos dois processos (${a.hash?.slice(0, 12)} × ${b.hash?.slice(0, 12)})`);

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
