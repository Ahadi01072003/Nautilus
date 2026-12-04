# python3 tools/test_overlays.py — motion graphics HyperFrames (tools/make_overlays.py; spec §5 Tipografia/Movimento, §6):
#   • o gerador roda e escreve hf/index.html + uma composição por momento, todas no contrato do HyperFrames
#     (<template>, raiz com o mesmo id do host e da timeline registrada), sem URL externa e só com assets que existem;
#   • cada frase do roteiro aparece palavra por palavra, com exatamente uma palavra de ênfase quando o texto marca
#     *palavra* (v2: lima #c6f25a, Montserrat 800 com brilho, também no lema da cartela), dentro do próprio beat, com tempo
#     de leitura (o lema da cartela: parado nos últimos 0,4 s, como o spec v2 §10 manda) e no máximo 7 palavras na tela;
#   • timeline.json recebe reserved (áreas dos títulos, dentro da área segura de título) e motionEvents (para o áudio).
# v2: tempos pelos beats de timeline.json (145 s); o corte de 1:48 e os selos da v1 saem de vez (Task 18: viram a Maré da
#   Prova e o dossiê).
# v2 Task 17 (spec v2 §6.4): cartões de serviço (24, chip + título 34 px/600 + condição 22 px/400, vidro de ~520×150 px,
#   entrada rotateY −28°→−8°, x +80 px, desfoque 8 px, 0,6 s power3.out; o anterior recua em profundidade quando o próximo
#   chega; a linha-guia segue o ponto 3D do tracks.json), anéis de sonar (traço rgba(143,195,71,0.6) de 2 px, raio 0→R
#   power2.out, opacidade 0→0,75 em 0,6 s sine.inOut e 0 em 1,5 s power1.in) e 7 marcadores de capítulo (Montserrat 600 de
#   18 px, palavra a palavra, linha de progresso que cresce no ato); motionEvents de cada elemento; validate sem contraste.
# v2 Task 18 (spec v2 §6.3, §6.4 itens 3, 4 e 6, §7): composições tide, eclipse, panels, phrases, open, dossier e pillars na
#   raiz (as da v1 saem); 6 frases com a entrada da cartela (0,45 s power3.out, 0,06 s entre palavras) e a palavra-chave
#   lima que assenta com escala 0,9→1 em back.out(3) 0,3 s depois; abertura com o ping e o anel ciano em 0–3 s; 7 painéis
#   vivos sem nenhum dígito, sincronizados aos instantes de director.js/choreo.js (lidos aqui à parte, pelo node); dossiê com
#   6 cartões de evidência em perspectiva, carimbos e a pasta com o nome do navio e o símbolo; pilares palavra a palavra;
#   painéis e dossiê fora dos cartões e dos títulos; nada laranja; motionEvents dos novos elementos.
# v2 Task 19: a cartela final é conferida item por item em tools/test_endcard.py (spec v2 §10); aqui, o lema dela segue as
#   regras gerais dos títulos e os eventos de cortina (o mar que sobe) e de logo (as peças do símbolo) ficam nela.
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
        if any(w.get('em') for w in t['words']):
            m_em = re.search(r"\.em\s*\{([^}]*)\}", src); em_css = m_em.group(1).replace(' ', '') if m_em else ''
            if not em_css or not ('color:#c6f25a' in em_css and 'font-weight:800' in em_css and 'text-shadow:0022pxrgba(198,242,90,0.45)' in em_css):
                em_bad.append(f"{t['id']}: .em sem lima #c6f25a, 800 e text-shadow 0 0 22px rgba(198,242,90,0.45)")
        end_ok = t['t_out'] <= b['t1'] + 0.2 if b['id'] != 'sign' else t['t_out'] <= DUR
        if t['t_in'] < b['t0'] - 0.2 or not end_ok: out_beat.append(f"{t['id']} {t['t_in']:.2f}–{t['t_out']:.2f} × beat {b['t0']}–{b['t1']}")
        # leitura: 0,5 s + 0,3 s por palavra; o lema da cartela termina de entrar aos 4,0 s e fica parado até 4,4 s (spec v2 §10)
        n = len(t['words']); need, tol = (0.4, 0.011) if b['id'] == 'sign' else (0.5 + 0.3 * n, 0.35)
        landed = max(w['t'] for w in t['words']) + t['word_dur']
        hold = (t['t_out'] if b['id'] != 'sign' else DUR) - landed
        if hold < need - tol: short.append(f"{t['id']} {hold:.2f} s < {need:.2f} s")
ok(not missing, f'toda frase do roteiro tem título ({", ".join(missing) or "ok"})')
ok(not wrong, f'palavras na ordem do roteiro, uma a uma no HTML ({"; ".join(wrong[:4]) or "ok"})')
ok(not em_bad, f'uma palavra de ênfase quando marcada: lima #c6f25a, 800 e brilho ({"; ".join(em_bad) or "ok"})')
ok(not out_beat, f'títulos dentro do próprio beat ({"; ".join(out_beat) or "ok"})')
ok(not short, f'tempo de leitura ≥ 0,5 s + 0,3 s por palavra; lema da cartela parado nos últimos 0,4 s ({"; ".join(short) or "ok"})')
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
KINDS = {'word', 'word-out', 'keyword', 'ping', 'reveal', 'tide', 'eclipse', 'panel', 'panel-out', 'check', 'trace', 'slot', 'evidence', 'stamp', 'folder',
         'pillar', 'curtain', 'logo', 'card', 'card-out', 'sonar', 'chapter'}       # v2 (Tasks 18 e 19); curtain e logo: o mar e o símbolo da cartela
ok(ev and all(ev[i]['t'] <= ev[i + 1]['t'] for i in range(len(ev) - 1)) and all(0 <= e['t'] <= DUR for e in ev), f'motionEvents ordenados dentro de 0–{int(DUR)} s ({len(ev)})')
unk = sorted({e['kind'] for e in ev} - KINDS)
ok(not unk, f'tipos de evento conhecidos ({", ".join(unk) or "ok"})')
word_t = sorted(round(w['t'], 3) for t in titles if t['beat'] != 'depart' for w in t['words'])
ev_word = sorted(round(e['t'], 3) for e in ev if e['kind'] == 'word')
ok(word_t == ev_word, f'um evento "word" por palavra, no instante em que ela entra ({len(ev_word)}/{len(word_t)})')
k = lambda kind: [e['t'] for e in ev if e['kind'] == kind]
U, DP, SG = B['under-open']['t0'], B['depart'], B['sign']['t0']
PING = k('ping')
checks = [('ping', lambda ts: len(ts) == 1 and 0.5 <= ts[0] <= 2.0), ('reveal', lambda ts: len(ts) == 1 and len(PING) == 1 and PING[0] < ts[0] <= U),   # v2 §7: ping e anel em 0–3 s
          ('pillar', lambda ts: len(ts) == 4 and all(DP['t0'] < x < DP['t1'] for x in ts)),
          ('curtain', lambda ts: len(ts) >= 1 and all(SG - 0.1 <= x <= SG + 1 for x in ts)), ('logo', lambda ts: len(ts) == 1 and SG <= ts[0] <= SG + 2)]
badk = [f'{n} {k(n)}' for n, f in checks if not f(k(n))]
ok(not badk, f'abertura, pilares, cortina e logo têm seus eventos ({"; ".join(badk) or "ok"})')
gone = sorted({e['kind'] for e in ev} & {'spark', 'ignite', 'symbol', 'stretch', 'line', 'sphere', 'iris', 'land', 'world-in', 'node', 'seal', 'world-out'})
ok(not gone and 'cut108' not in TL, f'abertura, corte de 1:48 e selos da v1 fora (viram o ping, a Maré e o dossiê) ({", ".join(gone) or "ok"})')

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

# =====================================================================================================================
# Task 18: Maré, Eclipse, painéis vivos, frases, abertura, dossiê e pilares (spec v2 §6.3, §6.4 itens 3, 4 e 6, §7)
# =====================================================================================================================
NEW = ['tide', 'eclipse', 'panels', 'phrases', 'open', 'dossier', 'pillars']
ok(set(NEW) <= mounted, f'raiz monta {", ".join(NEW)} (faltam: {", ".join(sorted(set(NEW) - mounted)) or "nenhuma"})')
old = sorted(h for h in mounted if h.startswith('t-') or h in ('cut108', 'seals'))
ok(not old, f'frases t-*, corte cut108 e selos da v1 fora da raiz ({", ".join(old) or "ok"})')
for cid in ('phrases', 'panels', 'dossier', 'pillars'):
    s = files.get(f'compositions/{cid}.html', '')
    ok(bool(re.search(r"@font-face\s*\{[^}]*font-family:\s*'Montserrat'[^}]*assets/fonts/Montserrat-\d+\.woff2", s)) and 'Inter' not in s and 'Instrument Serif' not in s,
       f'{cid}: Montserrat local declarada e nenhuma fonte da v1')
for cid in ('tide', 'eclipse', 'open'):
    s = files.get(f'compositions/{cid}.html', '')
    ok(bool(s) and 'Inter' not in s and 'Instrument Serif' not in s, f'{cid}: sem fontes da v1')
def vis_text(html):
    """Texto visível de uma composição: os nós de texto do corpo (sem <style> e <script>)."""
    h = re.sub(r'<script.*?</script>|<style.*?</style>', ' ', html, flags=re.S)
    return ' '.join(t.strip() for t in re.findall(r'>([^<>]+)<', h) if t.strip())
evid = lambda kind, pre: sorted(e['t'] for e in ev if e['kind'] == kind and str(e['id']).startswith(pre))
same = lambda a, b: len(a) == len(b) and all(near(x, y) for x, y in zip(a, b))
def inter(a, b): return min(a[2], b[2]) - max(a[0], b[0]) > 0 and min(a[3], b[3]) - max(a[1], b[1]) > 0
def is_word_in(f, to):
    return (f.get('opacity') == 0 and f.get('y') == 22 and f.get('filter') == 'blur(6px)' and to.get('opacity') == 1 and to.get('y') == 0
            and to.get('filter') == 'blur(0px)' and to.get('duration') == 0.45 and to.get('ease') == 'power3.out')
def is_word_out(f, to):
    return f.get('opacity') == 1 and to.get('opacity') == 0 and to.get('y', 0) < 0 and bool(re.match(r'blur\((?!0px)', str(to.get('filter', ''))))

# ---- frases (spec v2 §6.3 e §7) ----
PS = files.get('compositions/phrases.html', '')
TWP = tweens(PS, HOST.get('phrases', 0.0))
PT = [t for t in titles if t['file'] == 'compositions/phrases.html']
PB = ['under-open', 'dock', 'boom', 'section', 'climax', 'dossier']
ok(sorted({t['beat'] for t in PT}) == sorted(PB), f'as 6 frases do roteiro na composição phrases ({", ".join(sorted({t["beat"] for t in PT})) or "nenhuma"})')
ok(bool(re.search(r"font:\s*600\s+56px\s*(/[\d.]+px)?\s*'Montserrat'", css_rule(PS, '.ph-txt'))), 'frases em Montserrat 600 de 56 px')
wi_bad, kw_bad, wo_bad = [], [], []
for t in PT:
    pid, ts = f"ph-{t['id']}", []
    for j, w in enumerate(t['words']):
        e = [at for s, f, to, at in TWP if s == f'#{pid}-w{j}' and is_word_in(f, to)]
        if not e or not near(e[0], w['t']): wi_bad.append(f"{t['id']}:{w['w']}"); continue
        ts.append(e[0])
        x = [(at, to) for s, f, to, at in TWP if s == f'#{pid}-w{j}' and is_word_out(f, to)]
        if not x or not (w['t'] + 0.45 <= x[0][0] + 1e-6 and x[0][0] + x[0][1]['duration'] <= t['t_out'] + 0.011): wo_bad.append(f"{t['id']}:{w['w']}")
    if len(ts) == len(t['words']) and any(not near(ts[i] - ts[0], 0.06 * i) for i in range(len(ts))): wi_bad.append(f"{t['id']}: intervalo {ts}")
    kj = [j for j, w in enumerate(t['words']) if w.get('em')]
    if kj:
        wrap = re.search(rf'<span id="{pid}-k"[^>]*>\s*<span id="{pid}-w{kj[0]}"', PS)
        e = [at for s, f, to, at in TWP if s == f'#{pid}-k' and f.get('scale') == 0.9 and to.get('scale') == 1 and to.get('ease') == 'back.out(3)']
        if not wrap or not e or not near(e[0], t['t_in'] + 0.3): kw_bad.append(f"{t['id']}: {e}")
ok(PT and not wi_bad, f'cada palavra entra com opacidade 0→1, y 22→0, desfoque 6→0 em 0,45 s power3.out, 0,06 s entre palavras ({"; ".join(wi_bad[:4]) or "ok"})')
ok(PT and sum(1 for t in PT if any(w.get('em') for w in t['words'])) == 6 and not kw_bad,
   f'palavra-chave (uma por frase): escala 0,9→1 em back.out(3), 0,3 s depois do início da parte ({"; ".join(kw_bad[:4]) or "ok"})')
ok(PT and not wo_bad, f'saída de cada palavra com desfoque e subida rápida, dentro da janela do título ({"; ".join(wo_bad[:4]) or "ok"})')
kwe = sorted(e['t'] for e in ev if e['kind'] == 'keyword' and e['id'] != 'sign')   # o da cartela: tools/test_endcard.py
ok(len(kwe) == 6 and all(any(near(x, t['t_in'] + 0.3) for x in kwe) for t in PT if any(w.get('em') for w in t['words'])),
   f'um evento "keyword" por palavra-chave das frases ({len(kwe)})')

# ---- abertura: preto, ping e anel ciano que se abre do centro e revela o 3D (spec v2 §7, 0:00–0:03) ----
OS = files.get('compositions/open.html', '')
TWO = tweens(OS, HOST.get('open', -1.0))
U0 = B['under-open']['t0']
grow = [(s, at, to) for s, f, to, at in TWO if f.get('attr', {}).get('r') == 0 and to.get('attr', {}).get('r', 0) >= 1100]
hole = re.search(r'<mask[^>]*>.*?<circle id="([^"]+)"', OS, re.S)
ring = [s for s, _, _ in grow if '#3fd0e0' in css_rule(OS, s) and 'stroke' in css_rule(OS, s) and 'fill: none' in css_rule(OS, s)]
ok(HOST.get('open') == 0 and len(grow) >= 2 and all(0.5 <= at <= 2.0 and at + to['duration'] <= U0 + 0.05 for _, at, to in grow) and bool(hole) and f'#{hole.group(1)}' in [s for s, _, _ in grow] and ring,
   f'abertura: anel ciano e furo na máscara crescem do centro de 0 a ≥ 1100 px (passam dos cantos) entre 0,5 s e under-open ({[(s, at) for s, at, _ in grow]})')
ok(bool(re.search(r'<rect[^>]*width="1920"[^>]*height="1080"[^>]*fill="#000"[^>]*mask="url\(#', OS)), 'abertura começa no preto (retângulo preto de tela cheia vazado pela máscara do anel)')

# ---- painéis vivos (spec v2 §6.4 item 6): instantes lidos à parte de director.js e choreo.js ----
NODE_SYNC = ("import * as D from './hf/assets/world/director.js'; import { TANK, DEPOSIT } from './hf/assets/world/choreo.js'; import { rel } from './hf/assets/world/timeline.js';"
             "const I = D.INSPECT; console.log('\\n' + JSON.stringify({ gas: TANK.checks, land: rel('s3.3', DEPOSIT.release + DEPOSIT.fall), methods: I.methods, ut: I.ut, load: I.load,"
             " marks: I.gauge.marks, pts: I.calib.pts, davit: I.davit, rings: D.RINGS.map(r => r.t), win: D.BERTH_WINDOW }));")
sr = subprocess.run(['node', '--input-type=module', '-e', NODE_SYNC], cwd=str(ROOT), capture_output=True, text=True, timeout=120)
try: SY = json.loads(sr.stdout.strip().splitlines()[-1])
except Exception: SY = {}
ok(bool(SY), f'instantes da ação 3D lidos de director.js e choreo.js ({(sr.stderr or "ok")[-200:]})')
PNL = TL.get('panels') or []
PNK = {p['kind']: p for p in PNL}
PN = files.get('compositions/panels.html', '')
TWN = tweens(PN, HOST.get('panels', 0.0))
KIND7 = ['manifest', 'gas', 'berth', 'ascan', 'load', 'calib', 'salvage']
pdiv = {m.group(2): m.group(1) for m in re.finditer(r'<div id="([^"]+)" class="clip pn" data-kind="([^"]+)"', PN)}
ok(sorted(pdiv) == sorted(KIND7), f'7 painéis vivos: detector de gás, A-scan, célula de carga, instrumento × padrão, manifesto, salvatagem e janela de atracação ({", ".join(sorted(pdiv)) or "nenhum"})')
def chunk(src, pid):
    m = re.search(rf'<div id="{pid}" class="clip[^"]*"[^>]*>.*?(?=\n    <div id="[^"]+" class="clip|\n  </div>\n  <script>)', src, re.S)
    return m.group(0) if m else ''
dg = [f for f in ('compositions/panels.html', 'compositions/dossier.html') if not files.get(f) or re.search(r'\d', vis_text(files[f]))]
ok(not dg, f'nenhum dígito no texto dos painéis e do dossiê ({", ".join(f"{f}: {vis_text(files.get(f, ""))[:80]}" for f in dg) or "ok"})')
if SY and len(pdiv) == 7:
    # 6.2 detector de gás: 4 checks, um por lâmpada que acende no 3D
    pid = pdiv['gas']; ch_ = chunk(PN, pid)
    fills = sorted(at for s, f, to, at in TWN if re.fullmatch(rf'#{pid}-k\d-f', s) and to.get('opacity') == 1)
    ok(len(fills) == 4 and all(near(a_, b_) for a_, b_ in zip(fills, SY['gas'])) and same(evid('check', pid), sorted(SY['gas'])) and len(re.findall(r'class="pn-t"', ch_)) == 4,
       f'detector de gás: 4 gases e 4 checks nos instantes do 3D ({fills} × {SY["gas"]})')
    # 5.1 seletor VT · LP · PM · UT, checks nos resultados, A-scan com portão
    pid = pdiv['ascan']; ch_ = chunk(PN, pid); a5 = PNK['ascan']['t0']; M5 = SY['methods']
    chips = re.findall(rf'<div id="{pid}-m\d" class="[^"]*"[^>]*>([^<]+)</div>', ch_)
    pill = sorted(at for s, f, to, at in TWN if s == f'#{pid}-pill' and 'x' in to.get('attr', {}))
    want = [m['t0'] for m in M5 if m['t0'] > a5 + 1e-6]
    ck = evid('check', pid)
    ok(chips == ['VT', 'LP', 'PM', 'UT'] and len(pill) == len(want) and all(near(x, y) for x, y in zip(pill, want)) and len(ck) == 4
       and all(m['result'] - 1e-6 <= c <= max(m['result'], a5 + 0.3) + 1e-6 for m, c in zip(M5, ck)),
       f'seletor VT · LP · PM · UT destaca o método ativo quando ele começa e confere cada um no resultado ({chips}; {pill} × {want}; {ck})')
    s0, s1 = SY['ut']['scan']; fl = s0 + (s1 - s0) * SY['ut']['flaw'][0]
    gate = [at for s, f, to, at in TWN if s == f'#{pid}-gate' and to.get('opacity') == 1]
    trace = [at for s, f, to, at in TWN if s == f'#{pid}-cr' and to.get('attr', {}).get('width', 0) > 0]
    ok(len(gate) == 1 and fl - 1e-6 <= gate[0] <= fl + 0.2 and trace and near(trace[0], s0) and '#c6f25a' in css_rule(PN, '.as-gate-on'),
       f'A-scan: o traço se desenha na varredura do UT e o portão acende em lima quando o eco do defeito entra ({trace} × {s0}; {gate} × {fl:.3f})')
    # 5.2 célula de carga: a curva sobe até a linha de prova enquanto a bolsa enche; check na prova, selo no fim
    pid = pdiv['load']; ch_ = chunk(PN, pid); f0, f1 = SY['load']['fill']; h0, h1 = SY['load']['hold']
    cv = re.search(r'<path class="ld-curve" d="M([^"]+)"', ch_); pr = re.search(r'<line class="ld-proof"[^>]*y1="([\d.]+)"', ch_)
    ys = [float(p.split()[1]) for p in cv.group(1).split(' L')] if cv else []
    rv = [(at, to) for s, f, to, at in TWN if s == f'#{pid}-cr']
    okc = [at for s, f, to, at in TWN if s == f'#{pid}-ok-f' and to.get('opacity') == 1]      # o tique é o 5.2:ok do roteiro (sem SFX duplicado)
    ok(bool(ys) and pr and abs(ys[-1] - float(pr.group(1))) < 1 and all(b_ <= a_ + 1e-6 for a_, b_ in zip(ys, ys[1:])) and rv and near(rv[0][0], f0)
       and near(rv[0][1]['duration'], f1 - f0) and rv[0][1]['ease'] == 'none' and len(okc) == 1 and near(okc[0], h0) and same(evid('stamp', pid), [h1]),
       f'célula de carga: curva desenhada no enchimento ({f0}–{f1} s) até a linha de prova, check na prova ({h0}) e selo no fim ({h1})')
    # 5.3 instrumento × padrão: 5 pontos que encostam na reta, cada um no seu patamar; selo de rastreabilidade
    pid = pdiv['calib']; ch_ = chunk(PN, pid); MK = SY['marks']
    ends = sorted(round(at + to['duration'], 3) for s, f, to, at in TWN if re.fullmatch(rf'#{pid}-p\d', s) and to.get('opacity') == 1)
    rl = re.search(r'<line class="cb-ref" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"', ch_)
    pc = [(float(x), float(y)) for x, y in re.findall(rf'<g id="{pid}-p\d"[^>]*>(?:<circle[^>]*>)*?<circle class="cb-p" cx="([\d.]+)" cy="([\d.]+)"', ch_)]
    def dist(p, l):
        x1, y1, x2, y2 = l; return abs((y2 - y1) * p[0] - (x2 - x1) * p[1] + x2 * y1 - y2 * x1) / ((y2 - y1) ** 2 + (x2 - x1) ** 2) ** 0.5
    ok(len(ends) == 5 and all(near(a_, b_) for a_, b_ in zip(ends, MK)) and rl and len(pc) == 5 and all(dist(p, [float(v) for v in rl.groups()]) < 4 for p in pc)
       and all(b_[0] > a_[0] for a_, b_ in zip(pc, pc[1:])) and same(evid('slot', pid), sorted(MK)) and same(evid('stamp', pid), [MK[-1]]) and 'Instrumento' in ch_ and 'Padrão' in ch_,
       f'instrumento × padrão: 5 pontos na reta, cada um no seu patamar ({ends} × {MK}), e o selo de rastreabilidade no último')
    # 3.3 manifesto de resíduos: as linhas se conferem a partir do saco na lixeira e o manifesto fecha com check
    pid = pdiv['manifest']; ch_ = chunk(PN, pid)
    rows = sorted(at for s, f, to, at in TWN if re.fullmatch(rf'#{pid}-b\d', s) and to.get('opacity') == 1)
    fin = [e['t'] for e in ev if e['kind'] == 'check' and e['id'] == pid]
    ok(len(rows) == 4 and near(rows[0], SY['land']) and all(b_ > a_ for a_, b_ in zip(rows, rows[1:])) and len(fin) == 1 and fin[0] > rows[-1] and 'Manifesto' in ch_,
       f'manifesto de resíduos: 4 linhas conferidas a partir do saco na lixeira ({SY["land"]}) e check final ({rows}; {fin})')
    # 5.4 salvatagem: Inspeção, Arriamento, Liberação e Recolhimento, na ordem e nos instantes do turco
    pid = pdiv['salvage']; ch_ = chunk(PN, pid); P4 = SY['davit']['phases']
    steps = re.findall(rf'<div id="{pid}-t\d" class="[^"]*"[^>]*>([^<]+)</div>', ch_)
    done = [P4[1], P4[2], P4[3], SY['davit']['hoist'][1]]
    ok(steps == ['Inspeção', 'Arriamento', 'Liberação', 'Recolhimento'] and '→' not in PN and same(evid('check', pid), done),
       f'salvatagem: 4 passos na ordem, sem seta tipográfica, cada um conferido quando o seguinte começa ({steps}; {evid("check", pid)} × {done})')
    # clímax: barra da janela de atracação com os 12 ícones encaixando nos tempos dos anéis
    pid = pdiv['berth']; ch_ = chunk(PN, pid); RT = SY['rings']; wa, wz = SY['win']['t0'], SY['win']['t1']
    sl = sorted(at for s, f, to, at in TWN if re.fullmatch(rf'#{pid}-s\d+', s) and to.get('opacity') == 1)
    tr_ = re.search(r'<rect class="bw-tr" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"', ch_)
    cx_ = [float(x) for x in re.findall(rf'<g id="{pid}-s\d+"[^>]*><circle class="bw-chip" cx="([\d.]+)"', ch_)]
    fl_ = [(at, to) for s, f, to, at in TWN if s == f'#{pid}-fill' and f.get('scaleX') == 0 and to.get('scaleX') == 1]
    lin = tr_ and len(cx_) == len(RT) and all(abs(x - (float(tr_.group(1)) + float(tr_.group(2)) * (t - wa) / (wz - wa))) < 1.5 for x, t in zip(cx_, RT))
    ok(len(RT) == 12 and len(sl) == 12 and all(near(a_, b_) for a_, b_ in zip(sl, RT)) and lin and fl_ and near(fl_[0][0], wa) and near(fl_[0][1]['duration'], wz - wa) and fl_[0][1]['ease'] == 'none',
       f'janela de atracação: a barra se desenha linear de {wa} a {wz} s e os 12 ícones encaixam nos tempos dos anéis, na posição do tempo na barra')
# posições fixas: timeline.json › panels e as áreas reservadas; nada em cima de um cartão ativo, de um título ou de um capítulo
pos_bad, ov = [], []
for p in PNL:
    if p['kind'] != 'dossier':
        m = re.search(rf'<div id="{p["id"]}" class="clip pn"[^>]*data-start="([\d.]+)"[^>]*style="left:([\d.]+)px;top:([\d.]+)px;width:([\d.]+)px;height:([\d.]+)px"', PN)
        x0, y0, x1, y1 = p['rect']
        if not m or not near(HOST.get('panels', 0.0) + float(m.group(1)), p['t0']) or [float(v) for v in m.groups()[1:]] != [x0, y0, x1 - x0, y1 - y0]: pos_bad.append(p['id'])
    z = next((z for z in res if z['id'] == f"panel-{p['kind']}"), None)
    if not z or z['rect'] != p['rect'] or z['t0'] > p['t0'] or z['t1'] < p['t1']: pos_bad.append(f"{p['id']}: área reservada")
    if not (M <= p['rect'][0] and M <= p['rect'][1] and p['rect'][2] <= W - M and p['rect'][3] <= H - M): pos_bad.append(f"{p['id']}: fora da margem")
    for code, c in CT.items():
        if p['t0'] < c['tout'] + 0.6 and c['tin'] < p['t1'] and any(c['tin'] <= r['t'] <= c['tout'] + 0.6 and p['t0'] <= r['t'] <= p['t1'] and inter(p['rect'], r['box']) for r in (TR.get('cards') or {}).get(code) or []):
            ov.append(f"{p['id']}×{code}")
    for z in res:
        if not z['id'].startswith('panel-') and p['t0'] < z['t1'] and z['t0'] < p['t1'] and inter(p['rect'], z['rect']): ov.append(f"{p['id']}×{z['id']}")
ok(sorted(PNK) == sorted(KIND7 + ['dossier']) and not pos_bad, f'painéis e dossiê em posições fixas de timeline.json › panels, com área reservada ({", ".join(pos_bad) or "ok"})')
ok(PNL and not ov, f'painéis e dossiê fora dos cartões ativos, dos títulos e dos capítulos ({", ".join(ov[:4]) or "ok"})')
pe = [p['id'] for p in PNL if p['kind'] != 'dossier' and not (any(near(e['t'], p['t0']) for e in ev if e['kind'] == 'panel' and e['id'] == p['id']) and any(e['kind'] == 'panel-out' and e['id'] == p['id'] for e in ev))]
ok(PNL and not pe, f'eventos "panel" e "panel-out" de cada painel ({", ".join(pe) or "ok"})')

# ---- dossiê (spec v2 §7, 2:08,5–2:12) ----
DS = files.get('compositions/dossier.html', '')
TWD = tweens(DS, HOST.get('dossier', 0.0))
EVK = ['relatorio', 'certificado', 'laudo-end', 'calibracao', 'registro-fotografico', 'aceite']
dcards = re.findall(r'<div id="(dv-c\d)" class="[^"]*" data-kind="([^"]+)"', DS)
ok([k_ for _, k_ in dcards] == EVK, f'6 cartões de evidência na ordem: relatório, certificado, laudo de END, calibração, registro fotográfico e aceite ({[k_ for _, k_ in dcards]})')
d_in, d_bad = [], []
for i, (did, kind) in enumerate(dcards):
    e = [(f, to, at) for s, f, to, at in TWD if s == f'#{did}' and f.get('opacity') == 0 and to.get('opacity') == 1]
    if not e or not (abs(e[0][0].get('rotationY', 0)) >= 30 and e[0][1].get('rotationY', 0) != 0 and e[0][0].get('transformPerspective') and e[0][1].get('transformPerspective')):
        d_bad.append(kind); continue
    d_in.append(e[0][2])
    st = [at for s, f, to, at in TWD if s == f'#dv-s{i}' and f.get('opacity') == 0 and to.get('opacity', 0) > 0.5 and f.get('scale', 1) > 1 and to.get('scale') == 1]
    if not st or st[0] <= e[0][2]: d_bad.append(f'{kind}: carimbo')
ok(len(d_in) == 6 and not d_bad and all(b_ > a_ for a_, b_ in zip(d_in, d_in[1:])), f'cada cartão entra inclinado em perspectiva (rotationY e transformPerspective) e recebe um carimbo de check ({", ".join(d_bad) or "ok"})')
dev = sorted(e['t'] for e in ev if e['kind'] == 'evidence'); dst = sorted(e['t'] for e in ev if e['kind'] == 'stamp' and e['id'] in EVK)
fo = evk('folder')
ok(len(dev) == 6 and all(near(a_, b_) for a_, b_ in zip(dev, d_in)) and len(dst) == 6 and all(b_ > a_ for a_, b_ in zip(dev, dst)) and len(fo) == 1 and fo[0] > dst[-1],
   f'eventos: "evidence" ×6, "stamp" ×6 depois de cada entrada e "folder" depois do último carimbo ({len(dev)}, {len(dst)}, {fo})')
hd = HOST.get('dossier'); dd = re.search(r'data-composition-id="dossier"[^>]*data-duration="([\d.]+)"', idx)
ok('Parcel dos Reis' in vis_text(DS) and 'assets/brand/symbol-white.png' in DS and any(f.get('rotationX') and to.get('rotationX') == 0 for s, f, to, _ in TWD if s == '#dv-cover')
   and hd is not None and dd and B['dossier']['t0'] <= hd and hd + float(dd.group(1)) <= B['undock']['t0'] + 0.5,
   'a pasta fecha sobre a pilha com o nome do navio e o símbolo OceanPact, dentro do beat do dossiê')

# ---- pilares palavra a palavra (spec v2 §7, 2:16,5–2:20,6) ----
PLS = files.get('compositions/pillars.html', '')
TWL = tweens(PLS, HOST.get('pillars', 0.0))
pw = re.findall(r'<span id="(pl-w\d)" class="w">([^<]+)</span>', PLS)
ok([w for _, w in pw] == B['depart']['text'].replace('·', ' ').split() and all(any(s == f'#{i}' and is_word_in(f, to) for s, f, to, _ in TWL) for i, _ in pw)
   and bool(re.search(r"font:\s*600\s+56px", css_rule(PLS, '#pl-row'))), f'pilares palavra a palavra com a entrada da cartela, Montserrat 600 de 56 px ({[w for _, w in pw]})')

# ---- nada laranja (spec v2 §6.2; a cartela v1 saiu na Task 19) ----
orange = [f for f, s in files.items() if f != 'index.html' and re.search(r'#ff6a1a|255,\s*106,\s*26', s, re.I)]
ok(not orange, f'nenhum laranja nas composições ({", ".join(orange) or "ok"})')

# ---- Maré e Eclipse: um evento no corte de cada transição ----
mk = lambda kind: sorted(x['cut'] for x in TRS if x['kind'] == kind)
ok(len(evk('tide')) == len(mk('mare')) >= 1 and all(near(a_, b_) for a_, b_ in zip(evk('tide'), mk('mare'))) and len(evk('eclipse')) == len(mk('eclipse')) >= 2
   and all(near(a_, b_) for a_, b_ in zip(evk('eclipse'), mk('eclipse'))), f'um evento "tide" e "eclipse" no corte de cada transição ({evk("tide")}; {evk("eclipse")})')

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
