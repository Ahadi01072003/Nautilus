# python3 tools/test_audio.py — trilha temporária e SFX (tools/make_audio.py; spec §5 Som):
#   • exporta a timeline (eventos de áudio = motion + etiquetas 3D + mundo 3D) e gera hf/assets/audio/trilha.wav;
#   • 48 kHz, estéreo, duração de timeline.json (v2: 145 s), sem clipping (pico ≤ −1 dBFS) e com corpo (RMS > −32 dBFS);
#   • cada SFX cai no seu quadro (±1/60 s) e há um SFX para CADA animação de motion e para cada etiqueta 3D que entra;
#   • catálogo mínimo usado; impactos e carimbos são ataques audíveis na mixagem; debaixo d'água a mixagem é abafada;
#   • a raiz do HyperFrames (hf/index.html) toca a trilha.
#   v2 (Task 20, spec v2 §6.6 e §10.8): SFX novos (propulsores, amarração, carretel, sonar, cartão, Maré, Eclipse, partida do
#   motor), cada animação de motion com o seu, propulsores e carretel seguindo o 3D, música em 8 atos com clímax mais forte e
#   o som da cartela (impacto e acorde de Ré com nona, mar subindo, brilho, cliques do LOG e da palavra-chave); sem rebocador.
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
NEW = {'thruster', 'mooring', 'boom_reel', 'sonar', 'card', 'tide', 'eclipse', 'engine_start'}   # v2 (spec v2 §6.6)
KINDS |= NEW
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
ok(all(any(abs(r - t) < 0.05 for r in ris) for t in (rel('section', 0.15), rel('climax', 0.38), rel('dossier'), rel('sign', -0.2))), f'riser antes das revelações: corte de seção, clímax, dossiê e impacto da cartela ({ris})')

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

# ---------------------------------------------------------------- v2 (Task 20)
JS = subprocess.run(['node', '--input-type=module', '-e', """
const [tl, dr, tj] = process.argv.slice(1);
const T = await import(tl), D = await import(dr), fs = await import('node:fs');
const J = JSON.parse(fs.readFileSync(tj, 'utf8'));
const S = new Map(); const st = (t) => { const k = Math.round(t * 1000); if (!S.has(k)) S.set(k, D.stateAt(k / 1000)); return S.get(k); };
const thrust = (t) => Math.max(st(t).ship.thrust.bow, st(t).ship.thrust.stern);
const reelRate = (t) => Math.abs(st(t + 0.01).boat.reel - st(t - 0.01).boat.reel) / 0.02;
const win = (f, lim, dt = 0.02) => { const o = []; let a = null; for (let i = 0; i <= Math.round(T.DURATION / dt); i++) { const t = i * dt, on = f(t) > lim; if (on && a === null) a = t; if (!on && a !== null) { o.push([a, t]); a = null; } } if (a !== null) o.push([a, T.DURATION]);
  return o.reduce((m, w) => { const l = m[m.length - 1]; if (l && w[0] - l[1] < 0.2) l[1] = w[1]; else m.push(w); return m; }, []); };   // pausas < 0,2 s não interrompem o som
const envErr = (kind, f, rel) => J.events.filter(e => e.kind === kind).map(e => Math.max(0, ...(e.env || [[0, Infinity]]).map(([dt, v]) => { const a = f(e.t + dt); return Math.abs(v - a) / (1 + rel * a); })));
console.log(JSON.stringify({ kinds: T.SFX_KINDS, ms: T.MOTION_SFX, lines: D.LINE_IDS,
  moor: (D.MOOR_T || []).map(m => [m.throw, m.seat[1], m.t0]), release: (D.RELEASE_T || []).map(r => [r.slack[0], r.lift[0]]),
  thrustW: win(thrust, 0.05), reelW: win(reelRate, 0.3), thrustErr: envErr('thruster', thrust, 0), reelErr: envErr('boom_reel', reelRate, 0.05) }));
""", (HF / 'assets' / 'world' / 'timeline.js').as_uri(), (HF / 'assets' / 'world' / 'director.js').as_uri(), str(HF / 'assets' / 'timeline.json')],
    capture_output=True, text=True, timeout=600)
J = json.loads(JS.stdout) if JS.returncode == 0 else {}
ok(JS.returncode == 0, f'amostragem do diretor para o áudio ({(JS.stderr or "ok")[-200:].strip()})')
ok(set(J.get('kinds', [])) == KINDS, f'SFX_KINDS da interface = catálogo v2 (faltam: {sorted(KINDS - set(J.get("kinds", []))) or "nada"})')

# cada tipo novo gera som de verdade (síntese isolada, sem a mixagem): RMS > −34 dBFS
sys.path.insert(0, str(ROOT / 'tools'))
import make_audio as MA
def mono_(y): return y.mean(axis=1) if y.ndim == 2 else y
def rmsv(y): return float(np.sqrt((mono_(y) ** 2).mean() + 1e-12))
FLAT = [[0.0, 1.0], [3.0, 1.0]]
SAMPLES = {'thruster': [dict(dur=3.0, env=FLAT)], 'boom_reel': [dict(dur=3.0, env=[[0.0, 20.0], [3.0, 20.0]])],
           'mooring': [dict(variant=v) for v in ('heave', 'creak', 'thud')], 'sonar': [{}], 'card': [{}], 'tide': [dict(dur=1.3)],
           'eclipse': [dict(dur=0.5)], 'engine_start': [{}]}
quiet = []
for k in sorted(NEW):
    for o in SAMPLES[k]:
        try:
            snd, _ = MA.make_sfx({'t': 10.0, 'kind': k, 'gain': 0.5, **o})
            if not np.all(np.isfinite(snd)) or 20 * np.log10(rmsv(snd)) < -34: quiet.append(f"{k}{'/' + o['variant'] if 'variant' in o else ''}")
        except Exception as ex: quiet.append(f'{k}: {ex}')
ok(not quiet, f'cada SFX novo soa (RMS > −34 dBFS; mudos ou com erro: {", ".join(quiet) or "nenhum"})')
# os contínuos seguem o envelope: propulsor em 0 e depois em 1; carretel parado e depois girando
def follows(k, hi):
    snd, _ = MA.make_sfx({'t': 10.0, 'kind': k, 'gain': 0.5, 'dur': 3.0, 'env': [[0.0, 0.0], [1.5, 0.0], [1.6, hi], [3.0, hi]]})
    m = mono_(snd); a, b = m[int(0.3 * MA.SR):int(1.3 * MA.SR)], m[int(1.9 * MA.SR):int(2.7 * MA.SR)]
    return rmsv(b) / (rmsv(a) + 1e-9)
def follows_(k, h):
    try: return follows(k, h)
    except Exception: return 0.0
fr = {k: follows_(k, h) for k, h in (('thruster', 1.0), ('boom_reel', 20.0))}
ok(all(v >= 4 for v in fr.values()), f'propulsor e carretel seguem o envelope (RMS ligado/desligado: {", ".join(f"{k} {v:.1f}×" for k, v in fr.items())}; ≥ 4×)')

ms = J.get('ms', {})
ok(all(ms.get(k, {}).get('kind') == k for k in ('card', 'sonar', 'tide', 'eclipse')), f'cartão, sonar, Maré e Eclipse com som próprio ({ {k: ms.get(k, {}).get("kind") for k in ("card", "sonar", "tide", "eclipse")} })')
unm = sorted({m['kind'] for m in ME} - set(ms))
ok(not unm, f'cada tipo de animação de motion tem SFX em MOTION_SFX (sem: {", ".join(unm) or "nenhum"})')
used = {e['kind'] for e in rendered}
ok(NEW <= used, f'os SFX novos entram na mixagem (ausentes: {sorted(NEW - used) or "nenhum"})')

# propulsores seguem ship.thrust e o carretel segue boat.reel: janelas cobertas (±0,1 s) e envelope = curva do diretor
def covered(kind, W):
    E = [(e['t'], e['t'] + e.get('dur', 0)) for e in rendered if e['kind'] == kind]
    return [w for w in W if not any(abs(a - w[0]) <= 0.1 and abs(b - w[1]) <= 0.1 for a, b in E)]
mt, mr = covered('thruster', J.get('thrustW', [])), covered('boom_reel', J.get('reelW', []))
te, re_ = max(J.get('thrustErr') or [9]), max(J.get('reelErr') or [9])
ok(J.get('thrustW') and not mt and te <= 0.05, f'propulsores acompanham ship.thrust ({len(J.get("thrustW", []))} janelas; descobertas: {mt}; erro do envelope {te:.3f} ≤ 0,05)')
ok(J.get('reelW') and not mr and re_ <= 0.5, f'catraca do carretel acompanha boat.reel ({len(J.get("reelW", []))} janelas; descobertas: {mr}; erro do envelope {re_:.3f} ≤ 0,5 rad/s + 5%)')

# amarração: retinida lançada, alça no cabeço e cabo esticando; na partida o cabo folga e a alça sai do cabeço
def at(kind, variant, t): return any(e['kind'] == kind and e.get('variant') == variant and abs(e['t'] - t) < 1e-3 for e in rendered)
moor_miss = [f'{J["lines"][i]}' for i, (th, seat, t0) in enumerate(J.get('moor', [])) if not (at('mooring', 'heave', th) and at('mooring', 'thud', seat) and at('mooring', 'creak', t0))]
rel_miss = [f'{J["lines"][i]}' for i, (sl, lf) in enumerate(J.get('release', [])) if not (at('mooring', 'creak', sl) and at('mooring', 'thud', lf))]
ok(len(J.get('moor', [])) == 6 and not moor_miss and not rel_miss, f'amarração e desatracação com retinida, baque no cabeço e rangido (faltam: {moor_miss + rel_miss or "nada"})')
ok(not any(e['kind'] == 'clank' and e.get('variant') == 'rope' for e in rendered), 'os cabos não usam mais o clank genérico')
es = [e for e in rendered if e['kind'] == 'engine_start']
ok(len(es) == 1 and abs(es[0]['t'] - rel('depart')) <= 0.5 and es[0]['bus'] == 'world', f'partida do motor junto do sopro de fumaça ({[(e["t"], e["bus"]) for e in es]}; alvo {rel("depart")})')
ok(not any(w in json.dumps(e, ensure_ascii=False).lower() for e in rendered for w in ('reboc', 'tug')), 'nenhum som de rebocador')

# cartela (spec v2 §10.8): tempos relativos a 140,6 s, cada um no seu quadro
SG = rel('sign')
# os cliques do selo LOG e da palavra-chave ("perto de 2,85 s e 3,45 s") batem com as animações deles (§10.6–7: 3,05 s e 3,55 s)
CART = [('cartela:impacto', 'impact', 'deep', -0.2), ('cartela:mar', 'water', 'sea', 0.0), ('cartela:brilho', 'tick', 'chime', 2.25),
        ('slot:log', 'tick', 'click', 3.05), ('keyword:sign', 'tick', 'click', 3.55)]
bad = [ref for ref, k, v, dt in CART if not any(e.get('ref') == ref and e['kind'] == k and e.get('variant') == v and abs(e['t'] - (SG + dt)) < 1e-3 and abs(e['placed'] - (SG + dt)) <= 1 / 60 for e in rendered)]
mar = [e for e in rendered if e.get('ref') == 'cartela:mar']
ok(SG == 140.6 and not bad and mar and mar[0].get('dur', 0) >= DUR - SG - 0.05, f'som da cartela em 140,6 + (−0,2 impacto, 0 mar, 2,25 brilho, 3,05 LOG, 3,55 palavra) (fora: {bad or "nenhum"})')
clk = sorted(round(e['t'] - SG, 3) for e in rendered if e.get('variant') == 'click' and e['t'] >= SG - 0.5)
loud = [(round(e['t'] - SG, 2), e['ref'], e['gain']) for e in rendered if e.get('src') == 'motion' and e['t'] >= SG - 0.01 and e['kind'] == 'tick' and e.get('variant') != 'click' and e['gain'] > 0.12]
ok(clk == [3.05, 3.55] and not loud, f'na cartela, só dois cliques (LOG e palavra-chave) e os outros tiques baixinhos (cliques {clk}; altos: {loud[:3] or "nenhum"})')
xs, _ = MA.make_sfx({'t': SG, 'kind': 'water', 'variant': 'sea', 'dur': DUR - SG, 'gain': 0.5})
ms_ = mono_(xs)
def r_(a, b): return rmsv(ms_[int(a * MA.SR):int(b * MA.SR)])
full = r_(1.5, 2.5)
ok(r_(0.05, 0.35) <= 0.45 * full and 0.2 * full <= r_(0.4, 0.7) <= 0.8 * full, f'o mar sobe com a cartela, em ~1 s (início {r_(0.05, 0.35) / full:.2f}, 0,4–0,7 s {r_(0.4, 0.7) / full:.2f} do pleno)')
# acorde de Ré com nona (D3 A3 D4 F#4 A4) logo depois do impacto: picos no espectro e terça maior (F#4) acima da menor (F4)
seg = mono[int((SG + 0.3) * sr):int((SG + 2.0) * sr)]
spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))); fq = np.fft.rfftfreq(len(seg), 1 / sr)
def pk(f): m = (fq > f * 0.988) & (fq < f * 1.012); return float(spec[m].max())
floor = float(np.median(spec[(fq > 100) & (fq < 600)]))
tones = {n: pk(f) / floor for n, f in (('D3', 146.83), ('A3', 220.0), ('D4', 293.66), ('F#4', 369.99), ('A4', 440.0))}
ok(all(v >= 4 for v in tones.values()) and pk(369.99) >= 2 * pk(349.23), f'acorde D3 A3 D4 F#4 A4 na cartela ({", ".join(f"{n} {v:.0f}×" for n, v in tones.items())}; F#4/F4 {pk(369.99) / pk(349.23):.1f}×)')

# música em 8 atos: cada ato começa numa virada de seção da música, e o clímax é o trecho mais forte
ACTS = [a['t0'] for a in TL['acts']]
B = [a for a, _, _ in MA.SECTIONS]
off = [t for t in ACTS[1:] if not any(abs(t - b) <= 0.6 for b in B)]
ok(len(ACTS) == 8 and not off, f'música em 8 atos: cada ato abre seção ({len(MA.SECTIONS)} seções; atos sem virada: {off or "nenhum"})')
ends = ACTS[1:] + [SG - 0.2]
act_rms = [rms_at(a + 1, b - 1) for a, b in zip(ACTS, ends)]
clx = rms_at(rel('climax', 0.4), rel('climax', 7.9))
ok(clx >= 1.3 * float(np.median(act_rms)), f'clímax mais forte: RMS {20 * np.log10(clx):.1f} dBFS × mediana dos atos {20 * np.log10(np.median(act_rms)):.1f} dBFS (≥ +2,3 dB)')

# sonar em sequência e entrada dos cartões (integração Tasks 17–20): no trem de anéis do clímax (um a cada 0,6 s, o tempo da
# música) o ping é curto e sem o eco de 0,66 s, que cairia 60 ms depois do ping seguinte; na entrada de um cartão, o tique do
# HUD fica por baixo do vidro do cartão (os dois no mesmo instante soavam como dois tiques)
son = sorted((e['t'], e) for e in rendered if e['kind'] == 'sonar')
dense = [e for i, (t, e) in enumerate(son) if (i + 1 < len(son) and son[i + 1][0] - t < 0.8) or (i > 0 and t - son[i - 1][0] < 0.8)]
xt, _ = MA.make_sfx({'t': 0, 'kind': 'sonar', 'variant': 'train', 'gain': 0.5}); xt = np.pad(mono_(xt), (0, MA.SR))   # silêncio depois do fim
e_ = lambda a, b: float(np.sqrt((xt[int(a * MA.SR):int(b * MA.SR)] ** 2).mean() + 1e-12))
ok(len(dense) >= 10 and all(e.get('variant') == 'train' and e['gain'] <= 0.35 for e in dense) and e_(0.62, 0.75) < 0.1 * e_(0.0, 0.1),
   f'trem de anéis do clímax com ping curto, sem eco no tempo seguinte ({len(dense)} em sequência; eco/ataque {e_(0.62, 0.75) / e_(0.0, 0.1):.2f})')
cards = [e for e in rendered if e['kind'] == 'card']
hudk = [e for e in rendered if e.get('src') == 'hud' and e['kind'] == 'tick']
clash = [h['ref'] for h in hudk for c in cards if abs(c['t'] - h['t']) < 0.15 and h['gain'] * MA.LEVEL['tick'] > 0.5 * c['gain'] * MA.LEVEL['card']]
ok(cards and not clash, f'na entrada do cartão, o tique do HUD fica por baixo do vidro ({len(clash)} competindo: {clash[:4] or "nenhum"})')

idx = (HF / 'index.html').read_text()
ok('<audio id="trilha"' in idx and 'src="assets/audio/trilha.wav"' in idx, 'hf/index.html toca a trilha (<audio id="trilha">)')

print(f'\n{fails} FALHA(S)' if fails else '\nTUDO OK')
sys.exit(1 if fails else 0)
