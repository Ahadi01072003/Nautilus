# python3 tools/test_overlays.py — motion graphics HyperFrames (tools/make_overlays.py; spec §5 Tipografia/Movimento, §6):
#   • o gerador roda e escreve hf/index.html + uma composição por momento, todas no contrato do HyperFrames
#     (<template>, raiz com o mesmo id do host e da timeline registrada), sem URL externa e só com assets que existem;
#   • cada frase do roteiro aparece palavra por palavra, com exatamente uma palavra de ênfase em Instrument Serif itálico
#     quando o texto marca *palavra*, dentro do próprio beat, com tempo de leitura e no máximo 7 palavras na tela;
#   • timeline.json recebe reserved (áreas dos títulos, dentro da área segura de título) e motionEvents (para o áudio).
# v2: tempos pelos beats de timeline.json (145 s); o corte de 1:48 e os selos ficam desligados até as Tasks 18 e 19.
import json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HF = ROOT / 'hf'
fails = 0
def ok(c, m):
    global fails
    if not c: fails += 1
    print('PASS' if c else 'FAIL', m)

r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'make_overlays.py')], capture_output=True, text=True, timeout=300)
ok(r.returncode == 0, f'make_overlays.py roda ({(r.stderr or r.stdout)[-300:].strip() or "ok"})')
if r.returncode != 0:
    print(f'\n{fails} FALHA(S)'); sys.exit(1)

TL = json.loads((HF / 'assets' / 'timeline.json').read_text())
DUR = TL['duration']
B = {b['id']: b for b in TL['beats']}
W, H, M = 1920, 1080, 48
SAFE = (W * 0.1, H * 0.1, W * 0.9, H * 0.9)          # área segura de título (80%)
GENERATED = {'assets/world.mp4', 'assets/audio/trilha.wav'}   # camada 3D (Task 16) e trilha (tools/make_audio.py), git-ignored

# ---- index.html e composições no contrato ----
idx = (HF / 'index.html').read_text() if (HF / 'index.html').exists() else ''
ok(bool(idx) and 'data-composition-id="main"' in idx and f'data-duration="{int(DUR)}"' in idx, f'hf/index.html é a raiz de {int(DUR)} s')
hosts = re.findall(r'<div[^>]*\bid="([^"]+)"[^>]*data-composition-src="([^"]+)"', idx)
ok(len(hosts) >= 5, f'raiz monta as composições ({len(hosts)}: {", ".join(h for h, _ in hosts)})')
bad = []
files = {'index.html': idx}
for hid, src in hosts:
    p = HF / src
    if not p.exists(): bad.append(f'{src} ausente'); continue
    s = p.read_text(); files[src] = s
    if not s.lstrip().startswith('<template>'): bad.append(f'{src} sem <template>')
    if f'data-composition-id="{hid}"' not in s: bad.append(f'{src}: raiz ≠ host {hid}')
    if f'window.__timelines["{hid}"]' not in s: bad.append(f'{src}: timeline "{hid}" não registrada')
    if re.search(r'gsap\.(timeline|to|from)\([^)]*repeat:\s*-1', s): bad.append(f'{src}: repeat -1')
    if re.search(r'Date\.now|Math\.random|setTimeout|setInterval|requestAnimationFrame', s): bad.append(f'{src}: relógio ou aleatório')
ok(not bad, f'composições no contrato do HyperFrames ({"; ".join(bad) or "ok"})')
ext = [f for f, s in files.items() if re.search(r'https?://(?!www\.w3\.org/)', s)]
ok(not ext, f'nenhuma URL externa ({", ".join(ext) or "ok"})')
refs = sorted({m for s in files.values() for m in re.findall(r'(?:src="|url\([\'"]?)(assets/[^"\')]+)', s)})
miss = [a for a in refs if a not in GENERATED and not (HF / a).exists()]
ok(refs and not miss, f'assets referenciados existem ({len(refs)}; faltam: {", ".join(miss) or "nenhum"})')
fonts = [f for f, s in files.items() if f != 'index.html' and re.search(r"font-family:\s*'?(Inter|Instrument Serif)", s) and '@font-face' not in s]
ok(not fonts, f'composições que usam Inter/Instrument Serif declaram @font-face ({", ".join(fonts) or "ok"})')

# ---- frases: palavra por palavra, ênfase, dentro do beat, leitura, ≤ 7 palavras ----
titles = TL.get('titles') or []
by_beat = {}
for t in titles: by_beat.setdefault(t['beat'], []).append(t)
text_beats = [b for b in TL['beats'] if b.get('text')]
missing, wrong, em_bad, out_beat, short = [], [], [], [], []
for b in text_beats:
    ts = by_beat.get(b['id'], [])
    if not ts: missing.append(b['id']); continue
    want = re.sub(r'\s*/\s*', ' ', b['text']).replace('*', '').replace('·', ' ').split()
    got = [w['w'] for t in ts for w in t['words']]
    if got != want: wrong.append(f"{b['id']}: {' '.join(got)}")
    ems = [w['w'] for t in ts for w in t['words'] if w.get('em')]
    want_em = re.findall(r'\*([^*]+)\*', b['text'])
    if [e.rstrip('.,') for e in ems] != [e.rstrip('.,') for e in want_em]: em_bad.append(f"{b['id']}: {ems} ≠ {want_em}")
    for t in ts:
        src = files.get(t['file'], '')
        for w in t['words']:
            if f'>{w["w"]}<' not in src: wrong.append(f"{t['id']}: '{w['w']}' fora do HTML")
        if any(w.get('em') for w in t['words']) and not re.search(r"\.em\s*\{[^}]*Instrument Serif[^}]*italic", src, re.S): em_bad.append(f"{t['id']}: .em sem Instrument Serif itálico")
        end_ok = t['t_out'] <= b['t1'] + 0.2 if b['id'] != 'sign' else t['t_out'] <= DUR
        if t['t_in'] < b['t0'] - 0.2 or not end_ok: out_beat.append(f"{t['id']} {t['t_in']:.2f}–{t['t_out']:.2f} × beat {b['t0']}–{b['t1']}")
        n = len(t['words']); need = 2.0 if b['id'] == 'sign' else 0.5 + 0.3 * n
        landed = max(w['t'] for w in t['words']) + t['word_dur']
        hold = (t['t_out'] if b['id'] != 'sign' else DUR) - landed
        if hold < need - 0.35: short.append(f"{t['id']} {hold:.2f} s < {need:.2f} s")
ok(not missing, f'toda frase do roteiro tem título ({", ".join(missing) or "ok"})')
ok(not wrong, f'palavras na ordem do roteiro, uma a uma no HTML ({"; ".join(wrong[:4]) or "ok"})')
ok(not em_bad, f'uma palavra de ênfase em Instrument Serif itálico quando marcada ({"; ".join(em_bad) or "ok"})')
ok(not out_beat, f'títulos dentro do próprio beat ({"; ".join(out_beat) or "ok"})')
ok(not short, f'tempo de leitura ≥ 0,5 s + 0,3 s por palavra; assinatura ≥ 2 s ({"; ".join(short) or "ok"})')
over = []
for i in range(0, int(DUR * 20) + 1):
    tt = i / 20
    n = sum(1 for t in titles for w in t['words'] if w['t'] <= tt < (t['t_out'] if t['beat'] != 'sign' else DUR + 0.01))
    if n > 7 and len(over) < 3: over.append(f'{tt:.2f} s: {n}')
ok(not over, f'no máximo 7 palavras na tela ({"; ".join(over) or "ok"})')

# ---- áreas reservadas (consumidas pelo HUD) ----
res = TL.get('reserved') or []
shape = all(isinstance(z.get('id'), str) and len(z.get('rect', [])) == 4 and z['t0'] < z['t1'] for z in res)
ok(res and shape, f'timeline.json › reserved com {{id, t0, t1, rect}} ({len(res)} áreas)')
uncovered, unsafe = [], []
for t in titles:
    z = next((z for z in res if z['id'] == t['id']), None)
    if not z or z['t0'] > t['t_in'] or z['t1'] < t['t_out'] or z['rect'] != t['rect']: uncovered.append(t['id'])
    x0, y0, x1, y1 = t['rect']
    if t['beat'] not in ('seals', 'sign') and (x0 < SAFE[0] - 24 or y0 < SAFE[1] - 24 or x1 > SAFE[2] + 24 or y1 > SAFE[3] + 24): unsafe.append(f"{t['id']} {[round(v) for v in t['rect']]}")
ok(not uncovered, f'cada título tem a sua área reservada na janela em que aparece ({", ".join(uncovered) or "ok"})')
ok(not unsafe, f'títulos dentro da área segura de título ({"; ".join(unsafe) or "ok"})')

# ---- eventos de motion (consumidos pelo áudio, Task 15) ----
ev = TL.get('motionEvents') or []
KINDS = {'spark', 'ignite', 'symbol', 'stretch', 'line', 'reveal', 'word', 'word-out', 'sphere', 'iris', 'land', 'world-in', 'node', 'seal', 'world-out', 'pillar', 'curtain', 'logo'}
ok(ev and all(ev[i]['t'] <= ev[i + 1]['t'] for i in range(len(ev) - 1)) and all(0 <= e['t'] <= DUR for e in ev), f'motionEvents ordenados dentro de 0–{int(DUR)} s ({len(ev)})')
unk = sorted({e['kind'] for e in ev} - KINDS)
ok(not unk, f'tipos de evento conhecidos ({", ".join(unk) or "ok"})')
word_t = sorted(round(w['t'], 3) for t in titles if t['beat'] != 'depart' for w in t['words'])
ev_word = sorted(round(e['t'], 3) for e in ev if e['kind'] == 'word')
ok(word_t == ev_word, f'um evento "word" por palavra, no instante em que ela entra ({len(ev_word)}/{len(word_t)})')
k = lambda kind: [e['t'] for e in ev if e['kind'] == kind]
U, DP, SG = B['under-open']['t0'], B['depart'], B['sign']['t0']
checks = [('ignite', lambda ts: len(ts) == 1 and 0.3 * U <= ts[0] <= 0.5 * U), ('reveal', lambda ts: len(ts) == 1 and U - 0.4 <= ts[0] <= U + 0.2),
          ('pillar', lambda ts: len(ts) == 4 and all(DP['t0'] < x < DP['t1'] for x in ts)),
          ('curtain', lambda ts: len(ts) >= 1 and all(SG - 0.1 <= x <= SG + 1 for x in ts)), ('logo', lambda ts: len(ts) == 1 and SG <= ts[0] <= SG + 2)]
badk = [f'{n} {k(n)}' for n, f in checks if not f(k(n))]
ok(not badk, f'abertura, pilares, cortina e logo têm seus eventos ({"; ".join(badk) or "ok"})')
gone = sorted({e['kind'] for e in ev} & {'sphere', 'iris', 'land', 'world-in', 'seal', 'world-out'})
ok(not gone and 'cut108' not in TL, f'corte de 1:48 e selos desligados até as Tasks 18 e 19 ({", ".join(gone) or "ok"})')

print(f'\n{fails} FALHA(S)' if fails else '\nTUDO OK')
sys.exit(1 if fails else 0)
