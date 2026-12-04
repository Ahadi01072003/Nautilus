# python3 tools/test_audio.py — trilha temporária e SFX (tools/make_audio.py; spec §5 Som):
#   • exporta a timeline (eventos de áudio = motion + etiquetas 3D + mundo 3D) e gera hf/assets/audio/trilha.wav;
#   • 48 kHz, estéreo, duração de timeline.json (v2: 145 s), sem clipping (pico ≤ −1 dBFS) e com corpo (RMS > −32 dBFS);
#   • cada SFX cai no seu quadro (±1/60 s) e há um SFX para CADA animação de motion e para cada etiqueta 3D que entra;
#   • catálogo mínimo usado; impactos e carimbos são ataques audíveis na mixagem; debaixo d'água a mixagem é abafada;
#   • a raiz do HyperFrames (hf/index.html) toca a trilha.
import json, struct, subprocess, sys, wave
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
HF = ROOT / 'hf'
fails = 0
def ok(c, m):
    global fails
    if not c: fails += 1
    print('PASS' if c else 'FAIL', m)

r1 = subprocess.run(['node', str(ROOT / 'tools' / 'export_timeline.mjs')], capture_output=True, text=True, timeout=300)
r2 = subprocess.run([sys.executable, str(ROOT / 'tools' / 'make_audio.py')], capture_output=True, text=True, timeout=900) if r1.returncode == 0 else r1
ok(r1.returncode == 0 and r2.returncode == 0, f'export_timeline + make_audio rodam ({((r2.stderr or r2.stdout) or "")[-300:].strip() or "ok"})')
if r1.returncode or r2.returncode:
    print(f'\n{fails} FALHA(S)'); sys.exit(1)

TL = json.loads((HF / 'assets' / 'timeline.json').read_text())
DUR = TL['duration']
BT = {b['id']: b for b in TL['beats']}
rel = lambda bid, dt=0.0: BT[bid]['t0'] + dt   # tempos pelos beats do roteiro, como timeline.js › rel
KINDS = {'whoosh', 'tick', 'riser', 'impact', 'stamp', 'hum', 'bubbles', 'weld', 'crane', 'water', 'clank', 'splash', 'underwater_in', 'underwater_out'}
evs = TL.get('events') or []
ok(evs and all(e['kind'] in KINDS and 0 <= e['t'] <= DUR for e in evs), f'timeline.json › events no catálogo da interface ({len(evs)} eventos; fora: {sorted({e["kind"] for e in evs} - KINDS) or "nenhum"})')

with wave.open(str(HF / 'assets' / 'audio' / 'trilha.wav')) as w:
    sr, ch, sw, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
    raw = w.readframes(n)
x = np.frombuffer(raw, dtype='<i2').astype(np.float32).reshape(-1, ch) / 32768.0 if sw == 2 else None
dur = n / sr
ok(sr == 48000 and ch == 2, f'48 kHz estéreo ({sr} Hz, {ch} canais)')
ok(abs(dur - DUR) < 0.05, f'duração {DUR} s ({dur:.3f} s)')
peak = 20 * np.log10(max(1e-9, float(np.abs(x).max())))
rms = 20 * np.log10(max(1e-9, float(np.sqrt((x ** 2).mean()))))
ok(peak <= -1.0, f'sem clipping: pico {peak:.2f} dBFS ≤ −1')
ok(rms > -32, f'mixagem com corpo: RMS {rms:.1f} dBFS')

R = json.loads((HF / 'assets' / 'audio' / 'events_rendered.json').read_text())
rendered = R['events']
late = [e for e in rendered if abs(e['placed'] - e['t']) > 1 / 60]
ok(rendered and not late, f'cada SFX no seu quadro, ±1/60 s ({len(rendered)} colocados; fora: {[(e["kind"], e["t"], e["placed"]) for e in late[:3]]})')
kinds = {e['kind'] for e in rendered}
need = {'whoosh', 'tick', 'riser', 'impact', 'stamp', 'weld', 'bubbles'}   # v2: o carimbo (stamp) volta com o dossiê e os selos dos painéis (Task 18)
ok(need <= kinds, f'catálogo mínimo usado ({sorted(need - kinds) or "ok"}; usados: {", ".join(sorted(kinds))})')
ok(len(rendered) == len(evs), f'todos os eventos da timeline foram colocados ({len(rendered)}/{len(evs)})')

ME = TL.get('motionEvents') or []
mot = {(round(e['t'], 3), e.get('ref')) for e in rendered if e.get('src') == 'motion'}
miss = [f"{m['kind']} {m['t']}" for m in ME if (round(m['t'], 3), f"{m['kind']}:{m['id']}") not in mot]
ok(ME and not miss, f'um SFX para cada animação de motion ({len(ME) - len(miss)}/{len(ME)}; faltam: {", ".join(miss[:4]) or "nenhum"})')
hud = {e.get('ref') for e in rendered if e.get('src') == 'hud' and e['kind'] == 'tick'}
svc = [b for b in TL['beats'] if b.get('code')]
ok(all(b['code'] in hud for b in svc) and all(any(e.get('ref') == b['code'] and abs(e['t'] - (b['t0'] + 0.2)) < 1e-3 for e in rendered) for b in svc),
   f'um "tick" para cada etiqueta 3D, quando ela entra ({len(hud)}/{len(svc)})')
uw = sorted((e['t'], e['kind']) for e in rendered if e['kind'] in ('underwater_in', 'underwater_out'))
ok([k for _, k in uw] == ['underwater_in', 'underwater_out', 'underwater_in', 'underwater_out'] and abs(uw[0][0] - rel('under-open', -0.15)) < 0.3,
   f'entradas e saídas da água: abertura e mergulho ({uw})')
imp = [e for e in rendered if e['kind'] == 'impact' and e.get('src') == 'beat']
ok(any(rel('climax') <= e['t'] <= rel('climax', 1.1) for e in imp), f'impacto grave no clímax ({[e["t"] for e in imp]})')
ris = [e['t'] for e in rendered if e['kind'] == 'riser']
ok(all(any(abs(r - t) < 0.05 for r in ris) for t in (rel('section', 0.15), rel('climax', 0.38), rel('dossier'), rel('sign'))), f'riser antes das revelações: corte de seção, clímax, dossiê e cartela ({ris})')

# ataques audíveis: a energia logo depois de impactos e carimbos supera a de logo antes
mono = x.mean(axis=1)
def rms_at(a, b): i, j = int(a * sr), int(b * sr); return float(np.sqrt((mono[i:j] ** 2).mean() + 1e-12))
weak = [f"{e['kind']} {e['t']}" for e in rendered if e['kind'] in ('impact', 'stamp') and rms_at(e['placed'], e['placed'] + 0.04) < 1.6 * rms_at(e['placed'] - 0.07, e['placed'] - 0.01)]
ok(not weak, f'impactos e carimbos são ataques audíveis ({", ".join(weak) or "ok"})')

# debaixo d'água: menos agudos (passa-baixa) do que no cais
def hf_ratio(a, b):
    seg = mono[int(a * sr):int(b * sr)]
    spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))) ** 2
    f = np.fft.rfftfreq(len(seg), 1 / sr)
    return float(spec[f > 3000].sum() / (spec.sum() + 1e-12))
u, q = hf_ratio(rel('under-open', 2.5), rel('under-open', 5.5)), hf_ratio(rel('s3.1', 1.5), rel('s3.1', 4))
ok(u < 0.5 * q, f'debaixo d\'água a mixagem fica abafada (agudos {u:.4f} × cais {q:.4f})')

idx = (HF / 'index.html').read_text()
ok('<audio id="trilha"' in idx and 'src="assets/audio/trilha.wav"' in idx, 'hf/index.html toca a trilha (<audio id="trilha">)')

print(f'\n{fails} FALHA(S)' if fails else '\nTUDO OK')
sys.exit(1 if fails else 0)
