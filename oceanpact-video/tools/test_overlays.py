# python3 tools/test_overlays.py — motion graphics HyperFrames (tools/make_overlays.py; spec §5 Tipografia/Movimento, §6):
#   • o gerador roda e escreve hf/index.html + uma composição por momento, todas no contrato do HyperFrames
#     (<template>, raiz com o mesmo id do host e da timeline registrada), sem URL externa e só com assets que existem;
#   • cada frase do roteiro aparece palavra por palavra, com exatamente uma palavra de ênfase em Instrument Serif itálico
#     quando o texto marca *palavra*, dentro do próprio beat, com tempo de leitura e no máximo 7 palavras na tela;
#   • timeline.json recebe reserved (áreas dos títulos, dentro da área segura de título) e motionEvents (para o áudio).
# v2: tempos pelos beats de timeline.json (145 s); o corte de 1:48 e os selos ficam desligados até as Tasks 18 e 19.
# v2 Task 17 (spec v2 §6.4): cartões de serviço (24, chip + título 34 px/600 + condição 22 px/400, vidro de ~520×150 px,
#   entrada rotateY −28°→−8°, x +80 px, desfoque 8 px, 0,6 s power3.out; o anterior recua em profundidade quando o próximo
#   chega; a linha-guia segue o ponto 3D do tracks.json), anéis de sonar (traço rgba(143,195,71,0.6) de 2 px, raio 0→R
#   power2.out, opacidade 0→0,75 em 0,6 s sine.inOut e 0 em 1,5 s power1.in) e 7 marcadores de capítulo (Montserrat 600 de
#   18 px, palavra a palavra, linha de progresso que cresce no ato); motionEvents de cada elemento; validate sem contraste.
import json, os, re, subprocess, sys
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
KINDS = {'spark', 'ignite', 'symbol', 'stretch', 'line', 'reveal', 'word', 'word-out', 'sphere', 'iris', 'land', 'world-in', 'node', 'seal', 'world-out', 'pillar', 'curtain', 'logo',
         'card', 'card-out', 'sonar', 'chapter'}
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

# =====================================================================================================================
# Task 17: cartões, anéis de sonar e capítulos (spec v2 §6.4)
# =====================================================================================================================
TR = json.loads((HF / 'assets' / 'tracks.json').read_text())
SVC = [b for b in TL['beats'] if b.get('code')]
HOST = {m.group(1): float(m.group(2)) for m in re.finditer(r'<div id="([^"]+)" data-composition-id="[^"]+" data-composition-src="[^"]+" data-start="([\d.]+)"', idx)}
_dec = json.JSONDecoder()
def tweens(src, start):
    """[(seletor, de, para, instante absoluto)] das linhas tl.fromTo da composição (start = data-start do host)."""
    out = []
    for line in src.splitlines():
        line = line.strip()
        if not line.startswith('tl.fromTo('): continue
        s, i = line[len('tl.fromTo('):], 0
        args = []
        for _ in range(4):
            while s[i] in ', ': i += 1
            v, i = _dec.raw_decode(s, i); args.append(v)
        out.append((args[0], args[1], args[2], round(start + float(args[3]), 3)))
    return out
def css_rule(src, sel):
    m = re.search(re.escape(sel) + r'\s*\{([^}]*)\}', src)
    return m.group(1) if m else ''
near = lambda a, b, e=0.011: abs(a - b) <= e
key = lambda code: code.replace('.', '-')
mounted = {h for h, _ in hosts}
ok({'cards', 'sonar', 'chapters'} <= mounted, f'raiz monta as composições cards, sonar e chapters ({", ".join(sorted({"cards", "sonar", "chapters"} - mounted)) or "ok"})')
for cid in ('cards', 'sonar', 'chapters'):
    s = files.get(f'compositions/{cid}.html', '')
    ok(bool(re.search(r"@font-face\s*\{[^}]*font-family:\s*'Montserrat'[^}]*assets/fonts/Montserrat-\d+\.woff2", s)) and 'Inter' not in s and 'Instrument Serif' not in s,
       f'{cid}: Montserrat local declarada e nenhuma fonte da v1')

# ---- cartões ----
cs = files.get('compositions/cards.html', '')
CT = TR.get('cardTimes') or {}
TWC = tweens(cs, HOST.get('cards', 0.0))
cbad = []
for b in SVC:
    k = key(b['code'])
    m = re.search(rf'<div id="cd-{k}" class="cd"[^>]*>.*?<span class="cd-chip">([^<]*)</span>.*?<div class="cd-t">([^<]*)</div>\s*<div class="cd-c">([^<]*)</div>', cs, re.S)
    if not m: cbad.append(f"{b['code']} ausente"); continue
    if m.group(1) != b['code']: cbad.append(f"{b['code']}: chip '{m.group(1)}'")
    if m.group(2) != b['title']: cbad.append(f"{b['code']}: título '{m.group(2)}'")
    if m.group(3) != b['cond']: cbad.append(f"{b['code']}: condição '{m.group(3)}'")
ok(len(SVC) == 24 and not cbad, f'um cartão para cada um dos 24 códigos, com chip, título e condição do beat ({"; ".join(cbad[:4]) or "ok"})')
ok(bool(re.search(r'font:\s*600\s+34px', css_rule(cs, '.cd-t'))) and bool(re.search(r'font:\s*400\s+22px', css_rule(cs, '.cd-c'))) and '#8fc347' in css_rule(cs, '.cd-c'),
   'título em Montserrat 600 de 34 px e condição 400 de 22 px em #8fc347')
cd = css_rule(cs, '.cd')
wm, hm = re.search(r'width:\s*([\d.]+)px', cd), re.search(r'height:\s*([\d.]+)px', cd)
ok(wm and hm and abs(float(wm.group(1)) - 520) <= 52 and abs(float(hm.group(1)) - 150) <= 15 and 'rgba(0,34,47,0.62)' in cd.replace(' ', '') and 'border:1pxsolidrgba(63,208,224,0.35)' in cd.replace(' ', ''),
   f'vidro rgba(0,34,47,0.62) com borda de 1 px em ciano a 35%, caixa de ~520×150 ±10% ({wm and wm.group(1)}×{hm and hm.group(1)})')
ok('#3fd0e0' in css_rule(cs, '.cd-chip') and 'border' in css_rule(cs, '.cd-chip') and '#3fd0e0' in css_rule(cs, '.cd-ico'), 'chip com contorno ciano e ícone de linha em ciano')
ent_bad = []
for b in SVC:
    k, tin = key(b['code']), (CT.get(b['code']) or {}).get('tin')
    e = [w for w in TWC if w[0] == f'#cd-{k}' and w[1].get('rotationY') == -28]
    good = tin is not None and any(f.get('opacity') == 0 and f.get('x') == 80 and f.get('filter') == 'blur(8px)' and t.get('rotationY') == -8 and t.get('x') == 0 and t.get('opacity') == 1
                                   and t.get('filter') == 'blur(0px)' and t.get('duration') == 0.6 and t.get('ease') == 'power3.out' and near(at, tin) for _, f, t, at in e)
    if not good: ent_bad.append(b['code'])
ok(CT and not ent_bad, f'entrada de cada cartão: rotateY −28°→−8°, x +80 px, desfoque 8 px, 0,6 s power3.out na entrada do tracks.json ({", ".join(ent_bad) or "ok"})')
TRS = TL.get('transitions') or []
pairs = [(a, n) for a, n in zip(SVC, SVC[1:]) if a['act'] == n['act'] and near(a['t1'], n['t0']) and not any(a['t0'] < x['t0'] < n['t0'] + 0.6 for x in TRS)]
rec_bad = []
for a, n in pairs:
    tn = (CT.get(n['code']) or {}).get('tin')
    if tn is None or not any(w[0] == f"#cd-{key(a['code'])}" and w[2].get('z', 0) < 0 and w[2].get('opacity') == 0 and near(w[3], tn) for w in TWC): rec_bad.append(f"{a['code']}→{n['code']}")
ok(len(pairs) >= 15 and not rec_bad, f'o anterior recua em profundidade (z < 0) e some quando o próximo chega ({len(pairs)} pares; {", ".join(rec_bad) or "ok"})')
for a, n in [(a, n) for a, n in zip(SVC, SVC[1:]) if a['act'] == n['act'] and any(a['t0'] < x['t0'] < n['t0'] + 0.6 for x in TRS)]:
    x = next(x for x in TRS if a['t0'] < x['t0'] < n['t0'] + 0.6)
    ok(any(w[0] == f"#cd-{key(a['code'])}" and w[2].get('z', 0) < 0 and w[2].get('opacity') == 0 and x['t0'] - 0.3 <= w[3] <= x['t0'] for w in TWC) and (CT.get(n['code']) or {}).get('tin', 0) > x['cut'],
       f"{a['code']}→{n['code']}: o anterior recua antes de {x['id']} fechar e o próximo entra depois do corte")
pos_bad = []
for b in SVC:
    k, L = key(b['code']), (TR.get('cards') or {}).get(b['code']) or []
    m = re.search(rf'<div id="cd-{k}" class="cd" style="left:([\d.]+)px;top:([\d.]+)px', cs)
    if not m or not L or not (near(float(m.group(1)), L[0]['box'][0], 1) and near(float(m.group(2)), L[0]['box'][1], 1)): pos_bad.append(b['code'])
ok(not pos_bad, f'cartão na caixa do tracks.json (que desvia das áreas reservadas) ({", ".join(pos_bad) or "ok"})')
# a linha-guia termina no ponto 3D projetado, quadro a quadro (entre amostras, interpolação linear)
def end_at(sel, t):
    seg = [w for w in TWC if w[0] == sel and 'attr' in w[2] and 'x2' in w[2]['attr'] and w[3] - 1e-6 <= t <= w[3] + w[2]['duration'] + 1e-6]
    if not seg: return None
    _, f, to, at = seg[-1]; u = (t - at) / to['duration'] if to['duration'] else 1
    return [f['attr']['x2'] + (to['attr']['x2'] - f['attr']['x2']) * u, f['attr']['y2'] + (to['attr']['y2'] - f['attr']['y2']) * u]
lk_bad, lk_n = [], 0
for b in SVC:
    k, c = key(b['code']), CT.get(b['code']) or {}
    for r in (TR.get('cards') or {}).get(b['code']) or []:
        if not r['dot'] or not (c.get('tin', 1e9) + 1.0 <= r['t'] <= c.get('tout', -1) - 0.2): continue
        p = end_at(f'#lk-{k}', r['t']); lk_n += 1
        if p is None or abs(p[0] - r['dot'][0]) > 1.5 or abs(p[1] - r['dot'][1]) > 1.5:
            if len(lk_bad) < 4: lk_bad.append(f"{b['code']} em {r['t']}: {p and [round(v) for v in p]} × {r['dot']}")
ok(lk_n > 200 and not lk_bad, f'a linha-guia liga o cartão ao ponto 3D em cada amostra ({lk_n} amostras; {"; ".join(lk_bad) or "ok"})')

# ---- anéis de sonar ----
ss = files.get('compositions/sonar.html', '')
RG = TR.get('rings') or []
TWS = tweens(ss, HOST.get('sonar', 0.0))
rc = css_rule(ss, '.rg circle').replace(' ', '')
ok('stroke:rgba(143,195,71,0.6)' in rc and 'stroke-width:2' in rc and 'fill:none' in rc, 'anel com traço rgba(143,195,71,0.6) de 2 px, sem preenchimento')
rg_bad = []
for i, r in enumerate(RG):
    w = [x for x in TWS if x[0] == f'#rg{i}-c']
    rad = any(f.get('attr', {}).get('r') == 0 and t.get('attr', {}).get('r', 0) > 40 and t.get('ease') == 'power2.out' and near(at, r['t']) for _, f, t, at in w)
    up = any(f.get('opacity') == 0 and t.get('opacity') == 0.75 and t.get('duration') == 0.6 and t.get('ease') == 'sine.inOut' and near(at, r['t']) for _, f, t, at in w)
    down = any(f.get('opacity') == 0.75 and t.get('opacity') == 0 and t.get('duration') == 1.5 and t.get('ease') == 'power1.in' and near(at, r['t'] + 0.6) for _, f, t, at in w)
    if not (rad and up and down): rg_bad.append(f"{r['code']}@{r['t']}")
ok(RG and not rg_bad, f'cada anel: raio 0→R power2.out, opacidade 0→0,75 em 0,6 s sine.inOut e 0 em 1,5 s power1.in ({len(RG)} anéis; {", ".join(rg_bad[:4]) or "ok"})')

# ---- capítulos ----
hs = files.get('compositions/chapters.html', '')
CH = TL.get('chapters') or []
TWH = tweens(hs, HOST.get('chapters', 0.0))
ok(bool(re.search(r"font:\s*600\s+18px\s*(/[\d.]+px)?\s*'Montserrat'", css_rule(hs, '.ch-txt'))) and bool(re.search(r'letter-spacing:\s*0\.[1-9]', css_rule(hs, '.ch-txt'))),
   'capítulo em Montserrat 600 de 18 px, espaçado')
ch_bad = []
for c in CH:
    n = c['n']
    words = re.findall(rf'<span id="ch{n}-w\d+" class="ch-w[^"]*">([^<]*)</span>', hs)
    if ' '.join(words) != c['label']: ch_bad.append(f"{n}: '{' '.join(words)}'"); continue
    ts = []
    for i in range(len(words)):
        e = [at for s, f, t, at in TWH if s == f'#ch{n}-w{i}' and f.get('opacity') == 0 and f.get('y') == 22 and f.get('filter') == 'blur(6px)' and t.get('opacity') == 1 and t.get('y') == 0
             and t.get('filter') == 'blur(0px)' and t.get('duration') == 0.45 and t.get('ease') == 'power3.out']
        ts.append(e[0] if e else None)
    if None in ts or not (c['t0'] <= ts[0] <= c['t0'] + 0.6) or any(not near(ts[i] - ts[0], 0.06 * i) for i in range(len(ts))): ch_bad.append(f'{n}: entrada {ts}')
    pr = [(at, t['duration']) for s, f, t, at in TWH if s == f'#ch{n}-fill' and f.get('scaleX') == 0 and t.get('scaleX') == 1 and t.get('ease') == 'none']
    if not pr or not (abs(pr[0][0] - c['t0']) <= 0.4 and abs(pr[0][0] + pr[0][1] - c['t1']) <= 0.6): ch_bad.append(f'{n}: progresso {pr}')
    clip = re.search(rf'<div id="ch{n}" class="clip ch" data-start="([\d.]+)" data-duration="([\d.]+)"', hs)
    a0 = HOST.get('chapters', 0.0) + float(clip.group(1)) if clip else -1
    if not clip or a0 < B['dock']['t0'] - 1e-6 or a0 + float(clip.group(2)) > B['sign']['t0'] + 1e-6: ch_bad.append(f'{n}: janela fora do Ato 2…8')
ok(len(CH) == 7 and not ch_bad, f'7 marcadores com rótulos de CHAPTERS, palavra a palavra, linha de progresso no ato, nem no Ato 1 nem na cartela ({"; ".join(ch_bad[:4]) or "ok"})')

# ---- eventos de motion de cada elemento ----
evk = lambda kind: sorted(e['t'] for e in ev if e['kind'] == kind)
ok(len(evk('card')) == 24 and all(any(near(t, c['tin']) for t in evk('card')) for c in CT.values()), f'um evento "card" na entrada de cada cartão ({len(evk("card"))})')
ok(len(evk('card-out')) == 24, f'um evento "card-out" no recuo de cada cartão ({len(evk("card-out"))})')
ok(len(RG) > 30 and len(evk('sonar')) == len(RG) and all(any(near(t, r['t']) for t in evk('sonar')) for r in RG), f'um evento "sonar" por anel ({len(evk("sonar"))}/{len(RG)})')
nw = sum(len(c['label'].split()) for c in CH)
ok(len(evk('chapter')) == nw, f'um evento "chapter" por palavra dos capítulos ({len(evk("chapter"))}/{nw})')

# ---- hyperframes validate sem avisos de contraste ----
vr = subprocess.run(['npx', '--prefix', str(ROOT), 'hyperframes', 'validate', '--json', str(HF)], capture_output=True, text=True, timeout=900,
                    cwd=str(ROOT), env={**os.environ, 'HYPERFRAMES_NO_TELEMETRY': '1'})
try: VJ = json.loads(vr.stdout[vr.stdout.index('{'):])
except Exception: VJ = {}
cw = [w for w in (VJ.get('warnings') or []) + (VJ.get('errors') or []) if 'contrast' in json.dumps(w).lower()]
cf = [c for c in VJ.get('contrast') or [] if not c.get('wcagAA', True)]
ok(bool(VJ) and VJ.get('contrastFailures', 1) == 0 and not cw and not cf, f'hyperframes validate sem avisos de contraste ({len(VJ.get("contrast") or [])} textos medidos; falhas: {[(c["selector"], c["ratio"]) for c in cf][:3] or cw[:2] or ("sem JSON: " + (vr.stderr or "")[-200:] if not VJ else "nenhuma")})')

print(f'\n{fails} FALHA(S)' if fails else '\nTUDO OK')
sys.exit(1 if fails else 0)
