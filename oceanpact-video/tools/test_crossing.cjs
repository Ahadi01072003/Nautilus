// node tools/test_crossing.cjs — travessia da superfície (spec v2 §9.4 e §7, Atos 1 e 5; Task 13):
//   s.wet contínuo (fração da lente abaixo da onda, nunca a troca de uma vez da v1): |Δwet| ≤ 0,08 por quadro a 60 fps;
//   a travessia da abertura sobe (y da câmera crescente) com velocidade contínua e sem corte; o 2.2 mergulha (sentido
//   inverso) e volta à tona antes do 4.1; s.crossing = { k, dir, drops } — gotas na lente depois de subir, somem em ~1 s;
//   o passe de travessia muda o quadro (menisco com refração) e o mesmo quadro sai idêntico em dois processos.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawnSync } = require('child_process');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m); };
const r3 = (v) => Math.round(v * 1000) / 1000;

(async () => {
  const { rel, DURATION } = await import('../hf/assets/world/timeline.js');
  const D = await import('../hf/assets/world/director.js');
  const { stateAt, CAM_CUTS, CROSSINGS } = D;
  const FPS = 60, N = Math.round(DURATION * FPS);

  // ---- wet contínuo ----
  let maxD = 0, maxAt = 0, mids = 0, prev = stateAt(0).wet;
  for (let f = 1; f <= N; f++) {
    const w = stateAt(f / FPS).wet, d = Math.abs(w - prev);
    if (d > maxD) { maxD = d; maxAt = f / FPS; }
    if (w > 0.02 && w < 0.98) mids++;
    prev = w;
  }
  ok(maxD <= 0.08, `s.wet contínuo: maior salto por quadro a 60 fps ${r3(maxD)} em ${r3(maxAt)} s (≤ 0,08)`);
  ok(mids >= 40, `a lente passa por frações intermediárias (${mids} quadros entre 2% e 98% molhados)`);
  ok(stateAt(rel('under-open', 2)).wet === 1 && stateAt(rel('s2.2', 2.4)).wet === 1 && stateAt(rel('dock', 2)).wet === 0 && stateAt(rel('s1.1')).wet === 0,
    'debaixo d\'água na abertura e no meio do 2.2; acima no cais');

  // ---- janelas de travessia ----
  const W = Array.isArray(CROSSINGS) ? CROSSINGS : [];
  ok(W.length >= 3 && W.every(w => w.t1 > w.t0 && (w.dir === 1 || w.dir === -1)), `diretor expõe CROSSINGS (${W.map(w => `${r3(w.t0)}–${r3(w.t1)} ${w.dir > 0 ? '↑' : '↓'}`).join(', ')})`);
  const up0 = W.find(w => w.dir === 1 && w.t0 >= rel('under-open') && w.t1 <= rel('dock'));
  const down = W.find(w => w.dir === -1 && w.t0 >= rel('s2.4', 2) && w.t1 <= rel('s2.2', 2.5));
  const up1 = W.find(w => w.dir === 1 && w.t0 >= rel('s2.2', 2.5) && w.t1 <= rel('s4.1', 0.5));
  ok(!!up0, 'a abertura sobe à tona dentro do Ato 1 (antes da atracação)');
  ok(!!down && !!up1, `o 2.2 mergulha (sentido inverso ao da abertura) e volta à tona antes do 4.1 (${down ? r3(down.t0) : '—'} ↓, ${up1 ? r3(up1.t0) : '—'} ↑)`);
  ok(W.every(w => !CAM_CUTS.some(c => c > w.t0 - 0.3 && c < w.t1 + 0.3)), 'nenhum corte de câmera na travessia');

  // ---- abertura: y da câmera crescente e velocidade contínua ----
  if (up0) {
    const a = up0.t0 - 0.3, b = up0.t1 + 0.3, ys = [];
    for (let t = a; t <= b + 1e-9; t += 1 / FPS) ys.push(stateAt(t).cam.pos[1]);
    const v = ys.slice(1).map((y, i) => (y - ys[i]) * FPS), dv = v.slice(1).map((x, i) => Math.abs(x - v[i]));
    ok(v.every(x => x > 0), `câmera sobe o tempo todo na travessia da abertura (vy mín ${r3(Math.min(...v))} m/s)`);
    ok(Math.max(...dv) < 0.05, `velocidade contínua (maior variação por quadro ${r3(Math.max(...dv))} m/s)`);
    const yAt = (t) => stateAt(t).cam.pos[1];
    ok(yAt(up0.t0) < 0.1 && yAt(up0.t1) > -0.1, `a travessia acontece em volta da linha d'água (y ${r3(yAt(up0.t0))} → ${r3(yAt(up0.t1))})`);
  }
  // mergulho do 2.2: câmera desce
  if (down) {
    const vy = (stateAt(down.t1).cam.pos[1] - stateAt(down.t0).cam.pos[1]) / (down.t1 - down.t0);
    ok(vy < 0, `no 2.2 a câmera desce pela superfície (${r3(vy)} m/s)`);
  }

  // ---- s.crossing: progresso, sentido e gotas ----
  const cr = (t) => stateAt(t).crossing || {};
  ok(typeof cr(rel('surface', 1)).k === 'number' && typeof cr(rel('surface', 1)).drops === 'number', 's.crossing = { k, dir, drops }');
  for (const w of [up0, down, up1].filter(Boolean)) {
    const ks = []; for (let t = w.t0; t <= w.t1; t += 1 / FPS) ks.push(cr(t).k);
    const mid = cr((w.t0 + w.t1) / 2);
    ok(mid.dir === w.dir && ks.every((k, i) => i === 0 || k >= ks[i - 1] - 1e-9) && ks[0] < 0.1 && ks[ks.length - 1] > 0.9, `k cresce de 0 a 1 e dir = ${w.dir} na janela ${r3(w.t0)}–${r3(w.t1)}`);
  }
  ok(cr(rel('s1.1')).k === 0 && cr(rel('s1.1')).drops === 0, 'fora da travessia: k = 0 e sem gotas');
  for (const w of [up0, up1].filter(Boolean)) {
    ok(cr(w.t1).drops >= 0.8 && cr(w.t1 + 0.5).drops > 0.05 && cr(w.t1 + 1.2).drops <= 0.05, `gotas escorrem depois de subir e somem em ~1 s (${r3(cr(w.t1).drops)} → ${r3(cr(w.t1 + 0.5).drops)} → ${r3(cr(w.t1 + 1.2).drops)})`);
  }
  if (down) { const dd = []; for (let t = down.t0 - 0.5; t <= down.t1 + 1.5; t += 0.05) dd.push(cr(t).drops); ok(dd.every(x => x === 0), 'ao mergulhar não há gotas na lente'); }

  // ---- passe de travessia: o menisco muda o quadro; mesmo quadro idêntico em dois processos ----
  if (up0) {
    const R = 30, F = Math.round((up0.t0 + up0.t1) / 2 * R), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-'));
    const render = (dir, env = {}) => {
      const r = spawnSync('node', [path.join(__dirname, 'render_world.cjs'), dir, String(F), String(F + 1), String(R)], { encoding: 'utf8', timeout: 900000, env: { ...process.env, ...env } });
      const file = path.join(dir, `f${String(F).padStart(5, '0')}.jpg`);
      return { log: (r.stdout || '') + (r.stderr || ''), file, okRun: r.status === 0 && fs.existsSync(file) };
    };
    const A = render(path.join(tmp, 'a')), B = render(path.join(tmp, 'b')), O = render(path.join(tmp, 'o'), { CROSSING: '0' });
    ok(A.okRun && B.okRun && O.okRun && !/\[pageerror\]/.test(A.log + B.log + O.log), 'render_world desenhou o quadro da travessia nos três processos' + (A.okRun ? '' : ': ' + A.log.split('\n').slice(-4).join(' | ')));
    ok(/travessia ligada/.test(A.log) && /travessia desligada/.test(O.log), 'passe de travessia ligado no render e desligável (CROSSING=0) para a comparação');
    const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    if (A.okRun && B.okRun) ok(hash(A.file) === hash(B.file), `com o passe ligado o mesmo quadro (t = ${r3(F / R)} s) tem hash idêntico em dois processos`);
    if (A.okRun && O.okRun) {
      // diferença por faixa horizontal: a troca seco/molhado e a faixa do menisco
      const py = spawnSync('python3', ['-c', `
import sys
from PIL import Image, ImageChops
a = Image.open(sys.argv[1]).convert('RGB'); b = Image.open(sys.argv[2]).convert('RGB')
d = ImageChops.difference(a, b).convert('L').point(lambda v: 255 if v > 12 else 0)
w, h = a.size; px = d.load(); tot = 0; rows = []
for y in range(h):
    n = sum(1 for x in range(0, w, 2) if px[x, y]); rows.append(n / (w / 2)); tot += n
print(tot / (w * h / 2), max(rows))`, A.file, O.file], { encoding: 'utf8' });
      const [frac, rowMax] = (py.stdout || '0 0').trim().split(/\s+/).map(Number);
      ok(frac > 0.02 && rowMax > 0.3, `o passe muda o quadro (${(frac * 100).toFixed(1)}% dos pixels; faixa mais forte ${(rowMax * 100).toFixed(0)}% de uma linha)`);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})();
