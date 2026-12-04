# python3 tools/check_render.py <video.mp4> <fps> — conferência de um render montado (v1 Tasks 16 e 17; v2 Task 21):
#   • 1920×1080, fps pedido, duração de timeline.json (v2: 145 s) ±0,1 e com faixa de áudio;
#   • áudio em sincronia com a trilha gerada (correlação cruzada com hf/assets/audio/trilha.wav: desvio ≤ 1 quadro), em
#     trechos de ataques fortes da v2: clímax, carimbos do dossiê e impacto da cartela;
#   • batidas-chave audíveis no arquivo final (ignição, clímax, carimbos dos painéis e do dossiê, impacto da cartela):
#     energia logo depois ≥ 1,6× a de antes;
#   • nenhum quadro preto fora da abertura (v2: 0–3 s, faísca e símbolo sobre o preto) — ffmpeg blackdetect.
import json, subprocess, sys, wave
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
fails = 0
def ok(c, m):
    global fails
    if not c: fails += 1
    print('PASS' if c else 'FAIL', m)

if len(sys.argv) < 3:
    print('uso: python3 tools/check_render.py <video.mp4> <fps>'); sys.exit(2)
mp4, fps = Path(sys.argv[1]), float(sys.argv[2])
ok(mp4.exists() and mp4.stat().st_size > 0, f'arquivo existe ({mp4})')
if fails:
    print(f'\n{fails} FALHA(S)'); sys.exit(1)

pr = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(mp4)], capture_output=True, text=True).stdout)
vs = [s for s in pr['streams'] if s['codec_type'] == 'video']
au = [s for s in pr['streams'] if s['codec_type'] == 'audio']
v = vs[0] if vs else {}
num, den = (v.get('r_frame_rate') or '0/1').split('/')
rate = float(num) / float(den or 1)
dur = float(pr['format'].get('duration', 0))
ok(v.get('width') == 1920 and v.get('height') == 1080, f"1920×1080 ({v.get('width')}×{v.get('height')})")
ok(abs(rate - fps) < 0.01, f'{fps:g} fps ({rate:.3f})')
TLJ = json.loads((ROOT / 'hf' / 'assets' / 'timeline.json').read_text())
DUR = TLJ['duration']
OPEN = next(b['t0'] for b in TLJ['beats'] if b['id'] == 'under-open')   # v2: a abertura sobre o preto termina em under-open (3 s)
ok(DUR == 145 and abs(dur - DUR) <= 0.1, f'{DUR:g} s ±0,1 ({dur:.3f} s; a v2 tem 145 s)')
ok(bool(au), f"faixa de áudio ({au[0]['codec_name'] + ' ' + au[0].get('sample_rate', '?') + ' Hz' if au else 'nenhuma'})")

if au:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(mp4), '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], capture_output=True).stdout
    a = np.frombuffer(raw, '<i2').astype(np.float32) / 32768
    with wave.open(str(ROOT / 'hf' / 'assets' / 'audio' / 'trilha.wav')) as w:
        ref = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32).reshape(-1, w.getnchannels()).mean(axis=1) / 32768
    sr = 48000
    def seg(x, t0, t1): return x[int(t0 * sr):int(t1 * sr)]
    lags = []
    for t0 in (102.0, 126.5, 138.0):                     # trechos com ataques fortes (clímax, carimbos do dossiê, impacto da cartela)
        x, y = seg(a, t0, t0 + 6), seg(ref, t0, t0 + 6)
        n = 1 << int(np.ceil(np.log2(len(x) + len(y))))
        c = np.fft.irfft(np.fft.rfft(x, n) * np.conj(np.fft.rfft(y, n)), n)
        W = int(0.25 * sr); c = np.concatenate([c[-W:], c[:W + 1]])
        lags.append((int(np.argmax(c)) - W) / sr)
    worst = max(abs(l) for l in lags)
    ok(worst <= 1 / fps, f'áudio em sincronia com a trilha (desvios {", ".join(f"{l * 1000:+.1f} ms" for l in lags)}; limite {1000 / fps:.1f} ms)')
    R = json.loads((ROOT / 'hf' / 'assets' / 'audio' / 'events_rendered.json').read_text())['events']
    def rms(t0, t1): s = seg(a, t0, t1); return float(np.sqrt((s ** 2).mean() + 1e-12))
    keys = [e for e in R if e['kind'] in ('impact', 'stamp')]
    weak = [f"{e['kind']} {e['t']}" for e in keys if rms(e['placed'], e['placed'] + 0.04) < 1.6 * rms(e['placed'] - 0.07, e['placed'] - 0.01)]
    ok(len(keys) >= 5 and not weak, f'batidas-chave audíveis no arquivo ({len(keys)}: {", ".join(str(e["t"]) for e in keys)}; fracas: {", ".join(weak) or "nenhuma"})')

bd = subprocess.run(['ffmpeg', '-v', 'info', '-i', str(mp4), '-vf', 'blackdetect=d=0.1:pix_th=0.06:pic_th=0.995', '-an', '-f', 'null', '-'], capture_output=True, text=True).stderr
spans = [(float(l.split('black_start:')[1].split()[0]), float(l.split('black_end:')[1].split()[0])) for l in bd.splitlines() if 'black_start:' in l]
bad = [f'{s:.2f}–{e:.2f}' for s, e in spans if e > OPEN + 0.05]
ok(not bad, f'sem quadros pretos fora da abertura ({", ".join(bad) or "ok"}; na abertura: {", ".join(f"{s:.2f}–{e:.2f}" for s, e in spans if e <= OPEN + 0.05) or "nenhum"})')

print(f'\n{fails} FALHA(S)' if fails else '\nTUDO OK')
sys.exit(1 if fails else 0)
