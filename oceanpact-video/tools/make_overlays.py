#!/usr/bin/env python3
# python3 tools/make_overlays.py — motion graphics HyperFrames do vídeo (spec §5 Tipografia/Movimento, §6 Roteiro).
# Lê hf/assets/timeline.json (beats e textos, de timeline.js) e hf/assets/tracks.json (pontos 3D projetados) e escreve:
#   • hf/index.html — raiz com a duração de timeline.json (v2: 145 s): a camada 3D (assets/world.mp4), uma composição por
#     momento e a trilha (assets/audio/trilha.wav, tools/make_audio.py);
#   • hf/compositions/*.html — abertura (faísca → símbolo → linha d'água), frases-tese palavra por palavra, pilares e
#     cortina com a assinatura (o corte por forma de 1:48 e o mundo dos selos ficam desligados até as Tasks 18 e 19);
#   • hf/assets/brand/stripes/s*.png — as faixas do símbolo OceanPact separadas (para esticarem uma a uma);
#   • em hf/assets/timeline.json: titles (palavras e tempos), reserved (áreas dos títulos, que o HUD evita),
#     motionEvents (cada entrada de palavra, selo, cortina etc., para o áudio).
# Tudo é função do tempo da timeline (render paralelo e determinístico): nada de relógio, aleatório ou rede.
import json, math
from collections import deque
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
HF = ROOT / 'hf'
FONTS = HF / 'assets' / 'fonts'
W, H = 1920, 1080

# ---- marca (spec §5 Cor) ----
PETROLEO, DEEP, ICE, GRAPHITE, ORANGE = '#01425C', '#00222F', '#EEF3F5', '#15191C', '#FF6A1A'
SCRIM = '0,18,26'

# ---- tipografia ----
FONT_CSS = (
    "@font-face { font-family: 'InterVar'; src: url('assets/fonts/Inter-Variable.ttf') format('truetype'); font-weight: 100 900; font-style: normal; }\n"
    "    @font-face { font-family: 'Instrument Serif'; src: url('assets/fonts/InstrumentSerif-Italic.ttf') format('truetype'); font-weight: 400; font-style: italic; }")
_inter, _serif = {}, {}
def _font(size, weight=300):
    k = (size, weight)
    if k not in _inter:
        f = ImageFont.truetype(str(FONTS / 'Inter-Variable.ttf'), size)
        f.set_variation_by_axes([min(32, max(14, size)), weight])     # opsz automático do navegador (14–32) e peso
        _inter[k] = f
    return _inter[k]
def _sfont(size):
    if size not in _serif: _serif[size] = ImageFont.truetype(str(FONTS / 'InstrumentSerif-Italic.ttf'), size)
    return _serif[size]

def measure(words, size, weight=300, em_scale=1.18, track=0.0, upper=False):
    """Largura (px) de uma linha de palavras [{w, em}] como o CSS a desenha (espaço do Inter entre palavras)."""
    f = _font(size, weight)
    total = 0.0
    for i, w in enumerate(words):
        txt = w['w'].upper() if upper else w['w']
        total += (_sfont(round(size * em_scale)).getlength(txt) if w.get('em') else f.getlength(txt)) + track * size * len(txt)
        if i: total += f.getlength(' ')
    return total

def parse(text):
    """'Cada dia parado / é um dia *fora* de operação.' → partes (sequenciais) de palavras [{w, em}]."""
    parts = []
    for part in text.split(' / '):
        ws = []
        for tok in part.replace(' · ', ' ').split():
            em = tok.startswith('*')
            ws.append({'w': tok.replace('*', ''), 'em': em})
        parts.append(ws)
    return parts

# ---- agenda palavra por palavra (spec: desfoque → nítido; motion: palavras 60–120 ms, leitura 0,5 s + 0,3 s/palavra) ----
WD, ST = 0.36, 0.09          # duração da entrada de cada palavra e intervalo entre palavras
XD, XS = 0.22, 0.04          # saída (mais curta que a entrada) e intervalo
GAP = 0.12                   # entre duas partes da mesma frase

def schedule(parts, a, b, final=False):
    n = [len(p) for p in parts]
    entry = [(k - 1) * ST + WD for k in n]
    exitd = [0.0 if (final and i == len(parts) - 1) else (k - 1) * XS + XD for i, k in enumerate(n)]
    need = [0.5 + 0.3 * k for k in n]
    scale = (b - a - sum(entry) - sum(exitd) - GAP * (len(parts) - 1)) / sum(need)
    t, out = a, []
    for p, e, x, h in zip(parts, entry, exitd, need):
        words = [{'w': w['w'], 'em': w['em'], 't': round(t + i * ST, 3)} for i, w in enumerate(p)]
        t_exit = t + e + h * scale
        out.append({'words': words, 't_in': round(t, 3), 't_exit': round(t_exit, 3), 't_out': round(t_exit + x, 3)})
        t = t_exit + x + GAP
    return out

def lines_for(words, size, maxw, upper=False, track=0.0, weight=300):
    """Uma linha, ou duas equilibradas (quebra preferida após ponto) se passar de maxw."""
    if measure(words, size, weight, track=track, upper=upper) <= maxw: return [words]
    best = None
    for i in range(1, len(words)):
        a, b = words[:i], words[i:]
        wa, wb = measure(a, size, weight, track=track, upper=upper), measure(b, size, weight, track=track, upper=upper)
        cost = abs(wa - wb) - (400 if a[-1]['w'].endswith('.') else 0)
        if max(wa, wb) <= maxw and (best is None or cost < best[0]): best = (cost, [a, b])
    return best[1] if best else [words]

# ---- utilidades HTML/JS ----
def js(v): return json.dumps(v, ensure_ascii=False)
def r3(v): return round(v, 3)

# tempos do roteiro (timeline.json, carregado em main): rel(id, dt) = início do beat + dt, como em timeline.js
BEATS = {}
def rel(bid, dt=0.0):
    if bid not in BEATS: raise KeyError(f'beat desconhecido: {bid}')
    return round(BEATS[bid]['t0'] + dt, 3)
def DUR(): return BEATS['__duration']

class TL:
    """Monta o script GSAP de uma composição: fromTo sempre; só a primeira animação de cada alvo aplica o estado inicial."""
    def __init__(self, t0, k=1.0):
        self.t0, self.k, self.lines, self.seen = t0, k, [], set()   # k: escala de tempo (at e dur multiplicados por k)
    def ft(self, sel, a, b, at, dur, ease='power2.out', **kw):
        first = sel not in self.seen; self.seen.add(sel)
        at, dur = at * self.k, dur * self.k
        to = dict(b, duration=r3(dur), ease=ease, **kw)
        if not first: to['immediateRender'] = False
        self.lines.append(f'tl.fromTo({js(sel)}, {js(a)}, {js(to)}, {r3(at - self.t0)});')
    def script(self, cid):
        return ('<script>\n    window.__timelines = window.__timelines || {};\n    const tl = gsap.timeline({ paused: true });\n    '
                + '\n    '.join(self.lines) + f'\n    window.__timelines[{js(cid)}] = tl;\n  </script>')

def composition(cid, css, body, tl):
    return f'''<template>
  <style>
    {FONT_CSS}
    #root {{ position: absolute; inset: 0; overflow: hidden; }}
    {css}
  </style>
  <div id="root" data-composition-id="{cid}" data-width="{W}" data-height="{H}">
{body}
  </div>
  {tl.script(cid)}
</template>
'''

def word_spans(pid, words, cls='w'):
    return ' '.join(f'<span id="{pid}-w{i}" class="{cls}{" em" if w["em"] else ""}">{w["w"]}</span>' for i, w in enumerate(words))

def words_in(tl, pid, words, blur=10):
    for i, w in enumerate(words):
        tl.ft(f'#{pid}-w{i}', {'opacity': 0, 'filter': f'blur({blur}px)'}, {'opacity': 1, 'filter': 'blur(0px)'}, w['t'], WD, 'power3.out')

def words_out(tl, pid, words, t, blur=8):
    for i in range(len(words)):
        tl.ft(f'#{pid}-w{i}', {'opacity': 1, 'filter': 'blur(0px)'}, {'opacity': 0, 'filter': f'blur({blur}px)'}, t + i * XS, XD, 'power2.in')

EVENTS, TITLES, RESERVED = [], [], []
def ev(t, kind, eid): EVENTS.append({'t': r3(t), 'kind': kind, 'id': eid})

# ---- faixas do símbolo (componentes conectados do PNG, sem o fragmento de letra que veio no recorte) ----
def stripes():
    im = Image.open(HF / 'assets' / 'brand' / 'symbol-white.png').convert('RGBA')
    w, h = im.size; a = im.getchannel('A').load()
    lab = [[0] * w for _ in range(h)]; comps = []
    for y in range(h):
        for x in range(w):
            if a[x, y] > 40 and not lab[y][x]:
                n = len(comps) + 1; q = deque([(x, y)]); lab[y][x] = n; pix = []
                while q:
                    cx, cy = q.popleft(); pix.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < w and 0 <= ny < h and a[nx, ny] > 40 and not lab[ny][nx]: lab[ny][nx] = n; q.append((nx, ny))
                comps.append(pix)
    big = [p for p in comps if len(p) > 1500]
    # as letras ("Oc") ficam no canto inferior direito do recorte: fora
    keep = [p for p in big if not (min(x for x, _ in p) > 340 and min(y for _, y in p) > 300)]
    out = HF / 'assets' / 'brand' / 'stripes'; out.mkdir(exist_ok=True)
    boxes = []
    for i, p in enumerate(sorted(keep, key=lambda p: (min(y for _, y in p), min(x for x, _ in p)))):
        x0, x1 = min(x for x, _ in p) - 3, max(x for x, _ in p) + 4
        y0, y1 = min(y for _, y in p) - 3, max(y for _, y in p) + 4
        m = Image.new('L', im.size, 0); mp = m.load()
        for x, y in p: mp[x, y] = 255
        # borda antialiasada: dilata 2 px a máscara e usa o alfa original
        m = m.filter(ImageFilter.MaxFilter(5))
        piece = im.copy(); piece.putalpha(ImageChops.multiply(im.getchannel('A'), m))
        piece = piece.crop((x0, y0, x1, y1))
        f = out / f's{i + 1}.png'
        piece.save(f, optimize=True)
        boxes.append((f's{i + 1}.png', x0, y0, x1 - x0, y1 - y0))
    xs0 = min(b[1] for b in boxes); ys0 = min(b[2] for b in boxes)
    xs1 = max(b[1] + b[3] for b in boxes); ys1 = max(b[2] + b[4] for b in boxes)
    return boxes, (xs0, ys0, xs1 - xs0, ys1 - ys0)

# =====================================================================================================================
# Abertura: faísca desce e acende → abre no símbolo → as faixas esticam e viram a linha d'água → a linha se abre e revela
# o 3D (já debaixo d'água). Desenhada em 8 s e comprimida para caber antes de `under-open` (v2: 3 s; refeita na Task 17).
# =====================================================================================================================
LINE_Y = 540
def make_open():
    K = rel('under-open') / 8.0                      # escala de tempo da abertura (os tempos abaixo são da versão de 8 s)
    cid, t0, t1 = 'open', 0.0, r3(8.7 * K)
    boxes, (bx, by, bw, bh) = stripes()
    S = 0.86                                         # escala do símbolo na tela
    cx, cy = 960, 520                                # centro do símbolo
    ox, oy = cx - bw * S / 2, cy - bh * S / 2
    SPX, SPY = 960, 515                              # onde a faísca pousa e acende (centro do símbolo)
    tl = TL(t0, K)
    stripes_html = []
    order = sorted(range(len(boxes)), key=lambda i: (boxes[i][1] + boxes[i][3] / 2 - (bx + bw / 2)) ** 2 + (boxes[i][2] + boxes[i][4] / 2 - (by + bh / 2)) ** 2)
    for i, (f, x0, y0, ww, hh) in enumerate(boxes):
        L, T = ox + (x0 - bx) * S, oy + (y0 - by) * S
        stripes_html.append(f'      <img id="op-s{i}" class="op-s" src="assets/brand/stripes/{f}" alt="" style="left:{L:.1f}px;top:{T:.1f}px;width:{ww * S:.1f}px;height:{hh * S:.1f}px">')
        k = order.index(i)
        # entrada: do centro para fora; esticar: de cima para baixo, cada faixa achata e alarga até a linha d'água
        tl.ft(f'#op-s{i}', {'opacity': 0, 'scale': 0.9, 'filter': 'blur(10px)'}, {'opacity': 1, 'scale': 1, 'filter': 'blur(0px)'}, 4.05 + 0.05 * k, 0.8, 'expo.out')
        dy = LINE_Y - (T + hh * S / 2)
        top_rank = sorted(range(len(boxes)), key=lambda j: boxes[j][2]).index(i)
        tl.ft(f'#op-s{i}', {'y': 0, 'scaleX': 1, 'scaleY': 1, 'opacity': 1, 'filter': 'blur(0px)'},
              {'y': r3(dy), 'scaleX': 3.4, 'scaleY': 0.025, 'opacity': 0, 'filter': 'blur(2px)'}, 6.15 + 0.045 * top_rank, 1.05, 'power3.inOut')
    # faísca: desce acelerando, deixa rastro, pousa e acende (brilho, núcleo, brasas)
    tl.ft('#op-sp', {'x': 46, 'y': -SPY - 70}, {'x': 0, 'y': 0}, 0.45, 2.5, 'power2.in')
    tl.ft('#op-trail', {'opacity': 0, 'scaleY': 0.4}, {'opacity': 1, 'scaleY': 1.0}, 0.45, 1.2, 'power1.out')
    tl.ft('#op-trail', {'opacity': 1, 'scaleY': 1.0}, {'opacity': 0, 'scaleY': 0.2}, 2.92, 0.12, 'power2.out')
    tl.ft('#op-core', {'scale': 0.6}, {'scale': 2.6}, 2.95, 0.12, 'expo.out')
    tl.ft('#op-core', {'scale': 2.6}, {'scale': 1.25}, 3.07, 0.7, 'power2.out')
    tl.ft('#op-core', {'scale': 1.25, 'opacity': 1}, {'scale': 0, 'opacity': 0}, 4.05, 0.5, 'power2.in')
    tl.ft('#op-bloom', {'opacity': 0, 'scale': 0.15}, {'opacity': 1, 'scale': 1}, 2.95, 0.16, 'expo.out')
    tl.ft('#op-bloom', {'opacity': 1, 'scale': 1}, {'opacity': 0.32, 'scale': 0.8}, 3.11, 0.9, 'power2.out')
    tl.ft('#op-bloom', {'opacity': 0.32, 'scale': 0.8}, {'opacity': 0, 'scale': 1.4}, 4.05, 0.9, 'power2.out')
    embers = []
    for i, (ang, dist, dur) in enumerate([(-150, 150, 0.9), (-110, 190, 1.0), (-70, 170, 0.95), (-30, 120, 0.8), (10, 140, 0.85),
                                          (50, 110, 0.75), (95, 90, 0.7), (140, 130, 0.85), (175, 160, 0.9), (-90, 210, 1.05)]):
        dx, dy = dist * math.cos(math.radians(ang)), dist * math.sin(math.radians(ang)) + 40   # um pouco de gravidade
        embers.append(f'        <div id="op-e{i}" class="op-e"></div>')
        tl.ft(f'#op-e{i}', {'x': 0, 'y': 0, 'opacity': 1, 'scale': 1}, {'x': r3(dx), 'y': r3(dy), 'opacity': 0, 'scale': 0.3}, 2.97, dur, 'power2.out')
    # linha d'água: nasce do centro enquanto as faixas achatam; depois a tela se abre a partir dela
    tl.ft('#op-line', {'scaleX': 0, 'opacity': 0}, {'scaleX': 1, 'opacity': 1}, 6.55, 0.95, 'power3.inOut')
    tl.ft('#op-top', {'y': 0}, {'y': -LINE_Y - 20}, 7.6, 0.8, 'power3.inOut')
    tl.ft('#op-bot', {'y': 0}, {'y': H - LINE_Y + 20}, 7.6, 0.8, 'power3.inOut')
    tl.ft('#op-line', {'scaleY': 1, 'opacity': 1}, {'scaleY': 6, 'opacity': 0}, 7.72, 0.5, 'power2.out')
    tl.ft('#op-grain', {'x': 0, 'y': 0}, {'x': -36, 'y': 22}, 0, 8.6, 'steps(103)')
    for t, k in ((0.45, 'spark'), (2.95, 'ignite'), (4.05, 'symbol'), (6.15, 'stretch'), (6.55, 'line'), (7.6, 'reveal')): ev(r3(t * K), k, cid)
    css = f'''#op-black {{ position: absolute; inset: 0; }}
    .op-pan {{ position: absolute; left: 0; width: {W}px; background: #020a0d; overflow: hidden; }}
    #op-top {{ top: 0; height: {LINE_Y}px; }}
    #op-bot {{ top: {LINE_Y}px; height: {H - LINE_Y}px; }}
    .op-grain {{ position: absolute; left: -60px; top: -60px; width: {W + 120}px; height: {H + 120}px; opacity: 0.09; }}
    #op-line {{ position: absolute; left: 0; top: {LINE_Y - 1}px; width: {W}px; height: 2px;
      background: linear-gradient(90deg, rgba(238,243,245,0) 0%, rgba(238,243,245,0.95) 18%, #EEF3F5 50%, rgba(238,243,245,0.95) 82%, rgba(238,243,245,0) 100%);
      box-shadow: 0 0 14px rgba(140,220,235,0.85), 0 0 36px rgba(63,208,224,0.45); }}
    #op-spark {{ position: absolute; inset: 0; }}
    #op-sp {{ position: absolute; left: {SPX}px; top: {SPY}px; width: 0; height: 0; }}
    #op-trail {{ position: absolute; left: -1.5px; top: -150px; width: 3px; height: 150px; transform-origin: 50% 100%;
      background: linear-gradient(to bottom, rgba(255,140,60,0), rgba(255,170,100,0.85)); border-radius: 2px; }}
    #op-core {{ position: absolute; left: -7px; top: -7px; width: 14px; height: 14px; border-radius: 50%;
      background: radial-gradient(circle, #ffffff 0%, #ffe2c4 35%, {ORANGE} 75%);
      box-shadow: 0 0 10px 3px rgba(255,170,100,0.95), 0 0 34px 10px rgba(255,106,26,0.6); }}
    #op-bloom {{ position: absolute; left: {SPX - 450}px; top: {SPY - 450}px; width: 900px; height: 900px; border-radius: 50%;
      background: radial-gradient(circle, rgba(255,190,140,0.55) 0%, rgba(255,106,26,0.28) 22%, rgba(255,106,26,0.08) 45%, rgba(255,106,26,0) 70%); }}
    .op-e {{ position: absolute; left: -2px; top: -2px; width: 4px; height: 4px; border-radius: 50%; background: #ffd0a0;
      box-shadow: 0 0 6px 2px rgba(255,130,50,0.9); }}
    #op-sym {{ position: absolute; inset: 0; }}
    .op-s {{ position: absolute; transform-origin: 50% 50%; }}'''
    grain = ('<svg id="op-grain" class="op-grain" data-layout-ignore viewBox="0 0 2040 1200" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">'
             '<filter id="op-noise"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch"/>'
             '<feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -0.3"/></filter>'
             '<rect width="2040" height="1200" filter="url(#op-noise)"/></svg>')
    body = f'''    <div id="op-black" class="clip" data-start="0" data-duration="{t1}" data-track-index="0" data-layout-allow-overflow>
      <div id="op-top" class="op-pan">{grain}</div>
      <div id="op-bot" class="op-pan">{grain.replace('id="op-grain"', 'id="op-grain2"').replace('op-noise', 'op-noise2')}</div>
      <div id="op-line"></div>
    </div>
    <div id="op-spark" class="clip" data-start="0.4" data-duration="4.7" data-track-index="1" data-layout-allow-overflow>
      <div id="op-bloom"></div>
      <div id="op-sp">
        <div id="op-trail"></div>
{chr(10).join(embers)}
        <div id="op-core"></div>
      </div>
    </div>
    <div id="op-sym" class="clip" data-start="4.0" data-duration="3.4" data-track-index="2" data-layout-allow-overflow>
{chr(10).join(stripes_html)}
    </div>'''
    tl.ft('#op-grain2', {'x': 0, 'y': 0}, {'x': 30, 'y': -26}, 0, 8.6, 'steps(97)')
    return cid, t0, t1, composition(cid, css, body, tl)

# =====================================================================================================================
# Frases-tese sobre o 3D: palavra por palavra (desfoque → nítido), uma palavra em Instrument Serif itálico, escurecimento
# suave atrás do texto (legibilidade sobre o 3D claro do amanhecer). Saída palavra por palavra, mais curta que a entrada.
# =====================================================================================================================
PHRASE = {   # beat → composição, janela ((beat, dt), (beat, dt)) e posição; o texto entra quando o plano assenta
    'under-open': {'cid': 't-under', 'win': (('under-open', 0.3), ('surface', -0.4)), 'cy': 520, 'scrim': 'center'},
    'dock': {'cid': 't-dock', 'win': (('dock', 1.0), ('dock', 7.4)), 'cy': 870, 'scrim': 'bottom'},
    'boom': {'cid': 't-boom', 'win': (('boom', 1.5), ('boom', 8.5)), 'cy': 870, 'scrim': 'bottom'},
    'section': {'cid': 't-section', 'win': (('section', 0.3), ('s1.1', 0.15)), 'cy': 905, 'scrim': 'bottom'},
    'climax': {'cid': 't-climax', 'win': (('climax', 3.0), ('climax', 7.84)), 'cy': 905, 'scrim': 'bottom'},
    'dossier': {'cid': 't-dossier', 'win': (('dossier', 0.2), ('undock', 0.15)), 'cy': 905, 'scrim': 'bottom'},
}
SIZE, EMS = 64, 1.18
def phrase_css(color=ICE, size=SIZE, weight=300):
    return f'''.ph {{ position: absolute; inset: 0; }}
    .ph-txt {{ position: absolute; left: 0; width: {W}px; text-align: center; color: {color}; font: {weight} {size}px/{round(size * 1.18)}px 'InterVar', sans-serif;
      letter-spacing: -0.012em; text-shadow: 0 2px 22px rgba({SCRIM},0.35); }}
    .ph-line {{ display: block; white-space: nowrap; }}
    .w {{ display: inline-block; }}
    .em {{ font-family: 'Instrument Serif', serif; font-style: italic; font-weight: 400; font-size: {round(size * EMS)}px; letter-spacing: 0; }}
    .scrim {{ position: absolute; inset: 0; opacity: 0; }}
    .scrim-bottom {{ background: linear-gradient(to top, rgba({SCRIM},0.74) 0%, rgba({SCRIM},0.5) 20%, rgba({SCRIM},0) 50%); }}
    .scrim-top {{ background: linear-gradient(to bottom, rgba({SCRIM},0.62) 0%, rgba({SCRIM},0.36) 20%, rgba({SCRIM},0) 46%); }}'''

def text_block(pid, words, cy, size=SIZE, maxw=1340):
    lines = lines_for(words, size, maxw)
    lh = round(size * 1.18)
    htot = lh * len(lines)
    top = cy - htot / 2
    k, html = 0, []
    for ln in lines:
        spans = ' '.join(f'<span id="{pid}-w{k + i}" class="w{" em" if w["em"] else ""}">{w["w"]}</span>' for i, w in enumerate(ln))
        html.append(f'<span class="ph-line">{spans}</span>'); k += len(ln)
    wmax = max(measure(ln, size) for ln in lines)
    rect = [r3(960 - wmax / 2 - 28), r3(top - 16), r3(960 + wmax / 2 + 28), r3(top + htot + 16)]
    return f'<div class="ph-txt" style="top:{top:.1f}px">{"".join(html)}</div>', rect

def make_phrase(beat):
    P = PHRASE[beat['id']]; cid = P['cid']; a, b = (rel(*w) for w in P['win'])
    parts = parse(beat['text']); sch = schedule(parts, a, b)
    t0 = r3(sch[0]['t_in'] - 0.1); t1 = r3(sch[-1]['t_out'] + 0.05)
    tl = TL(t0); body = []
    for k, (part, s) in enumerate(zip(parts, sch)):
        pid = f'{cid}-p{k + 1}'; tid = beat['id'] if len(parts) == 1 else f"{beat['id']}-{k + 1}"
        txt, rect = text_block(pid, s['words'], P['cy'])
        if P['scrim'] == 'center':
            ww, hh = rect[2] - rect[0] + 520, rect[3] - rect[1] + 340
            scrim = (f'<div id="{pid}-sc" class="scrim" style="background: radial-gradient(ellipse {ww / 2:.0f}px {hh / 2:.0f}px at 960px {P["cy"]}px, '
                     f'rgba({SCRIM},0.5) 0%, rgba({SCRIM},0.28) 45%, rgba({SCRIM},0) 100%)"></div>')
        else:
            scrim = f'<div id="{pid}-sc" class="scrim scrim-{P["scrim"]}"></div>'
        body.append(f'''    <div id="{pid}" class="clip ph" data-start="{r3(s['t_in'] - t0)}" data-duration="{r3(s['t_out'] - s['t_in'] + 0.04)}" data-track-index="0">
      {scrim}
      {txt}
    </div>''')
        tl.ft(f'#{pid}-sc', {'opacity': 0}, {'opacity': 1}, s['t_in'], 0.5, 'power2.out')
        tl.ft(f'#{pid}-sc', {'opacity': 1}, {'opacity': 0}, s['t_exit'], s['t_out'] - s['t_exit'], 'power2.in')
        words_in(tl, pid, s['words']); words_out(tl, pid, s['words'], s['t_exit'])
        for w in s['words']: ev(w['t'], 'word', tid)
        ev(s['t_exit'], 'word-out', tid)
        TITLES.append({'id': tid, 'beat': beat['id'], 'file': f'compositions/{cid}.html', 'words': s['words'], 'word_dur': WD,
                       't_in': s['t_in'], 't_out': s['t_out'], 'rect': rect})
        RESERVED.append({'id': tid, 't0': s['t_in'], 't1': s['t_out'], 'rect': rect})
    return cid, t0, t1, composition(cid, phrase_css(), '\n'.join(body), tl)

# =====================================================================================================================
# Corte por forma de 1:48: as zonas do clímax se recolhem numa esfera laranja no topo da zona mais central, que cresce e
# vira um clarão por cima do corte; do outro lado ela se contrai e pousa no ponto do ensaio 5.1 (onde o HUD acende).
# =====================================================================================================================
def make_cut(tracks):
    cid = 'cut108'
    pts = {k: v for k, v in (tracks.get('points') or {}).items() if v.get('visible')}
    if not pts: raise SystemExit('tracks.json sem points (rode tools/export_screen_tracks.mjs)')
    zk, z = min(pts.items(), key=lambda kv: (kv[1]['x'] - 960) ** 2 + (kv[1]['y'] - 540) ** 2)
    L51 = [r for r in tracks['labels']['5.1'] if r['o'] > 0]
    p0, p1 = [z['x'], z['y']], L51[0]['dot']
    t0, t1 = 107.3, 108.55
    tl = TL(t0)
    R = 20
    tl.ft('#ct-w', {'x': 0, 'y': 0, 'scale': 0}, {'x': 0, 'y': 0, 'scale': 1}, z['t'], 0.12, 'expo.out')
    tl.ft('#ct-w', {'scale': 1}, {'scale': 72}, 107.62, 0.38, 'power3.in')
    tl.ft('#ct-w', {'x': 0, 'y': 0}, {'x': r3(p1[0] - p0[0]), 'y': r3(p1[1] - p0[1])}, 107.98, 0.06, 'none')
    tl.ft('#ct-w', {'scale': 72}, {'scale': 0.32}, 108.04, 0.28, 'expo.out')
    tl.ft('#ct-glow', {'opacity': 0}, {'opacity': 0.9}, 107.66, 0.34, 'power2.in')
    tl.ft('#ct-glow', {'opacity': 0.9}, {'opacity': 0}, 108.04, 0.22, 'power2.out')
    tl.ft('#ct-core', {'opacity': 1}, {'opacity': 0}, 108.3, 0.15, 'power1.in')
    ev(z['t'], 'sphere', cid); ev(108.0, 'iris', cid); ev(108.3, 'land', cid)
    css = f'''#ct-s {{ position: absolute; inset: 0; }}
    #ct-w {{ position: absolute; left: {p0[0] - R}px; top: {p0[1] - R}px; width: {2 * R}px; height: {2 * R}px; }}
    #ct-glow {{ position: absolute; inset: -2px; border-radius: 50%;
      background: radial-gradient(circle, rgba(238,243,245,1) 0%, rgba(238,243,245,0.92) 40%, rgba(200,236,242,0.55) 62%, rgba(63,208,224,0) 72%); }}
    #ct-core {{ position: absolute; left: {R - 7}px; top: {R - 7}px; width: 14px; height: 14px; border-radius: 50%;
      background: radial-gradient(circle, #fff 0%, #ffd9b8 30%, {ORANGE} 70%); box-shadow: 0 0 10px 3px rgba(255,140,60,0.9), 0 0 28px 8px rgba(255,106,26,0.55); }}'''
    body = f'''    <div id="ct-s" class="clip" data-start="0" data-duration="{r3(t1 - t0)}" data-track-index="0" data-layout-allow-overflow data-layout-allow-occlusion>
      <div id="ct-w"><div id="ct-glow"></div><div id="ct-core"></div></div>
    </div>'''
    return cid, t0, t1, composition(cid, css, body, tl), {'zone': zk, 'from': p0, 'to': p1, 't': [z['t'], 108.0, 108.3]}

# =====================================================================================================================
# Mundo claro dos selos (1:59–2:04): uma íris branco-gelo abre do ponto do 5.4; esferas e linhas à maneira Labuan; a
# frase-tese; seis selos de evidência carimbados um a um (ícones de linha, sem rótulos: no máximo 7 palavras na tela).
# =====================================================================================================================
SEALS = [   # relatório, certificado, registro fotográfico, teste, medição, aceite do cliente (ícones 64×64)
    ('relatorio', 'M20 8h18l10 10v38H20z M38 8v10h10 M26 30h16 M26 38h16 M26 46h10'),
    ('certificado', 'M32 12a12 12 0 1 0 0.01 0z M32 18a6 6 0 1 0 0.01 0z M25 34l-5 22 7-4 5 7 3-13 M39 34l5 22-7-4-5 7-3-13'),
    ('foto', 'M10 22h11l4-7h14l4 7h11v28H10z M32 27a9 9 0 1 0 0.01 0z M47 27h2'),
    ('teste', 'M32 8v9 M27 17h10 M21 28h22l7 25H14z M27 41h10'),
    ('medicao', 'M12 46a20 20 0 1 1 40 0 M32 46l10-13 M32 43a3 3 0 1 0 0.01 0z M16 46h4 M44 46h4 M32 26v4 M20 33l3 2 M44 33l-3 2'),
    ('aceite', 'M14 33l11 11 25-25 M10 54h44'),
]
def make_seals(beat, tracks):
    cid = 'seals'
    L54 = [r for r in tracks['labels']['5.4'] if r['o'] > 0]
    pin = L54[-1]['dot'] if L54 else [960, 540]
    pout = [1180, 600]
    t0, t1 = 118.82, 124.25
    tin, tout = 118.85, 123.68
    tl = TL(t0)
    tl.ft('#se-world', {'clipPath': f'circle(0px at {pin[0]}px {pin[1]}px)'}, {'clipPath': f'circle(2300px at {pin[0]}px {pin[1]}px)'}, tin, 0.55, 'power3.inOut')
    tl.ft('#se-world', {'clipPath': f'circle(2300px at {pout[0]}px {pout[1]}px)'}, {'clipPath': f'circle(0px at {pout[0]}px {pout[1]}px)'}, tout, 0.52, 'power3.inOut')
    ev(tin, 'world-in', cid); ev(tout, 'world-out', cid)
    # esferas e linhas (rede de nós)
    spheres = [(250, 230, 120, 'p'), (1700, 250, 165, 'p'), (1580, 900, 88, 'i'), (300, 880, 58, 'i'), (1020, 116, 22, 'a'), (150, 560, 30, 'i'), (1830, 620, 36, 'p')]
    sph_html, links = [], []
    for i, (x, y, r, kind) in enumerate(spheres):
        sph_html.append(f'      <div id="se-o{i}" class="se-n se-{kind}" style="left:{x - r}px;top:{y - r}px;width:{2 * r}px;height:{2 * r}px"></div>')
        ts = 119.3 + 0.12 * i
        tl.ft(f'#se-o{i}', {'scale': 0, 'opacity': 0}, {'scale': 1, 'opacity': 1}, ts, 0.6, 'back.out(1.4)')
        tl.ft(f'#se-o{i}', {'x': 0, 'y': 0}, {'x': r3((i % 2 * 2 - 1) * 14), 'y': r3(((i // 2) % 2 * 2 - 1) * 10)}, ts, 124.2 - ts, 'sine.inOut')
        ev(ts, 'node', cid)
    pairs = [(0, 5), (5, 3), (0, 4), (4, 1), (1, 6), (6, 2)]
    for j, (a, b) in enumerate(pairs):
        (x0, y0, r0, _), (x1, y1, r1, _) = spheres[a], spheres[b]
        L = ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5
        links.append(f'<line id="se-l{j}" x1="{x0}" y1="{y0}" x2="{x1}" y2="{y1}" stroke-dasharray="{L:.1f}" stroke-dashoffset="{L:.1f}"/>')
        tl.ft(f'#se-l{j}', {'strokeDashoffset': r3(L)}, {'strokeDashoffset': 0}, 119.55 + 0.1 * j, 0.7, 'power2.inOut')
    # frase
    parts = parse(beat['text']); s = schedule(parts, 119.5, tout - 0.02)[0]
    pid = 'se-p'; cy = 330
    txt, rect_txt = text_block(pid, s['words'], cy, size=60)
    words_in(tl, pid, s['words']); words_out(tl, pid, s['words'], s['t_exit'])
    for w in s['words']: ev(w['t'], 'word', beat['id'])
    TITLES.append({'id': beat['id'], 'beat': beat['id'], 'file': f'compositions/{cid}.html', 'words': s['words'], 'word_dur': WD,
                   't_in': s['t_in'], 't_out': s['t_out'], 'rect': [0, 0, W, H]})
    RESERVED.append({'id': beat['id'], 't0': tin, 't1': r3(tout + 0.52), 'rect': [0, 0, W, H]})
    # selos
    seals_html = []
    for i, (name, path) in enumerate(SEALS):
        x = 960 + (i - 2.5) * 214
        ts = 120.05 + 0.42 * i
        seals_html.append(f'''      <div id="se-s{i}" class="se-s" style="left:{x - 78:.0f}px;top:{650 - 78}px">
        <div id="se-r{i}" class="se-ring"></div>
        <svg class="se-ico" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="{path}"/></svg>
        <div id="se-d{i}" class="se-dot"></div>
      </div>''')
        tl.ft(f'#se-s{i}', {'opacity': 0}, {'opacity': 1}, ts, 0.1, 'none')
        tl.ft(f'#se-s{i}', {'scale': 1.45, 'rotation': -14}, {'scale': 1, 'rotation': 0}, ts, 0.34, 'back.out(1.9)')
        tl.ft(f'#se-r{i}', {'scale': 1, 'opacity': 0.55}, {'scale': 1.55, 'opacity': 0}, ts + 0.08, 0.55, 'power2.out')
        tl.ft(f'#se-d{i}', {'scale': 0}, {'scale': 1}, ts + 0.14, 0.3, 'back.out(2.2)')
        ev(ts, 'seal', name)
    css = f'''#se-c {{ position: absolute; inset: 0; }}
    #se-world {{ position: absolute; inset: 0; clip-path: circle(0px at {pin[0]}px {pin[1]}px); background: radial-gradient(ellipse 1400px 900px at 50% 45%, #F7FAFB 0%, {ICE} 60%, #E2EAEE 100%); }}
    .se-n {{ position: absolute; border-radius: 50%; }}
    .se-p {{ background: radial-gradient(circle at 34% 30%, #6fa3b8 0%, #2a6d88 38%, {PETROLEO} 70%, {DEEP} 100%); box-shadow: 0 24px 50px rgba(0,34,47,0.22); }}
    .se-i {{ background: radial-gradient(circle at 34% 30%, #ffffff 0%, #dbe8ee 45%, #a9c3cf 80%, #87a9b8 100%); box-shadow: 0 18px 40px rgba(0,34,47,0.16); }}
    .se-a {{ background: radial-gradient(circle at 34% 30%, #ffb27f 0%, {ORANGE} 55%, #c94a0a 100%); box-shadow: 0 8px 20px rgba(255,106,26,0.3); }}
    #se-net {{ position: absolute; inset: 0; }}
    #se-net line {{ stroke: {PETROLEO}; stroke-opacity: 0.32; stroke-width: 1.5; fill: none; }}
    {phrase_css(DEEP, 60).replace('text-shadow: 0 2px 22px rgba(' + SCRIM + ',0.35)', 'text-shadow: none')}
    #se-world .em {{ color: {PETROLEO}; }}
    .se-s {{ position: absolute; width: 156px; height: 156px; border-radius: 50%; background: #ffffff;
      box-shadow: 0 0 0 1.5px {PETROLEO}, inset 0 0 0 9px #ffffff, inset 0 0 0 10px rgba(1,66,92,0.28), 0 16px 34px rgba(0,34,47,0.14); }}
    .se-ring {{ position: absolute; inset: 0; border-radius: 50%; border: 2px solid {PETROLEO}; }}
    .se-ico {{ position: absolute; left: 38px; top: 38px; width: 80px; height: 80px; fill: none; stroke: {PETROLEO}; stroke-width: 2.2;
      stroke-linecap: round; stroke-linejoin: round; }}
    .se-dot {{ position: absolute; left: 72px; top: -6px; width: 12px; height: 12px; border-radius: 50%; background: {ORANGE};
      box-shadow: 0 0 0 3px rgba(255,106,26,0.25); }}'''
    body = f'''    <div id="se-c" class="clip" data-start="0" data-duration="{r3(t1 - t0)}" data-track-index="0" data-layout-allow-overflow>
     <div id="se-world">
      <svg id="se-net" viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">{''.join(links)}</svg>
{chr(10).join(sph_html)}
      <div id="se-ph" class="clip ph" data-start="{r3(s['t_in'] - t0)}" data-duration="{r3(s['t_out'] - s['t_in'] + 0.04)}" data-track-index="1">
        {txt}
      </div>
{chr(10).join(seals_html)}
     </div>
    </div>'''
    return cid, t0, t1, composition(cid, css, body, tl)

# =====================================================================================================================
# Pilares (2:04–2:10): sobre o céu do entardecer, palavra a palavra, com pontos laranja entre eles.
# =====================================================================================================================
def make_pillars(beat):
    cid = 'pillars'
    words = parse(beat['text'])[0]
    D = rel('depart') - 124.75                       # desenhados para 124,75 s; deslocados para o beat depart
    ts = [r3(124.9 + D + 0.45 * i) for i in range(len(words))]
    tex, tout = r3(129.62 + D), r3(129.88 + D)
    t0, t1 = r3(124.75 + D), r3(129.95 + D)
    tl = TL(t0)
    size, track = 34, 0.2
    tl.ft('#pl-sc', {'opacity': 0}, {'opacity': 1}, 124.8 + D, 0.8, 'power2.out')
    tl.ft('#pl-sc', {'opacity': 1}, {'opacity': 0}, tex, tout - tex, 'power2.in')
    spans = []
    for i, (w, t) in enumerate(zip(words, ts)):
        if i:
            spans.append(f'<span id="pl-d{i}" class="pl-dot"></span>')
            tl.ft(f'#pl-d{i}', {'scale': 0, 'opacity': 0}, {'scale': 1, 'opacity': 1}, t - 0.08, 0.3, 'back.out(2)')
            tl.ft(f'#pl-d{i}', {'opacity': 1}, {'opacity': 0}, tex, 0.2, 'power2.in')
        spans.append(f'<span id="pl-w{i}" class="w pl-w">{w["w"]}</span>')
        tl.ft(f'#pl-w{i}', {'opacity': 0, 'filter': 'blur(10px)'}, {'opacity': 1, 'filter': 'blur(0px)'}, t, 0.45, 'power3.out')
        tl.ft(f'#pl-w{i}', {'opacity': 1, 'filter': 'blur(0px)'}, {'opacity': 0, 'filter': 'blur(8px)'}, tex + 0.03 * i, 0.22, 'power2.in')
        ev(t, 'pillar', w['w'])
    cy = 200
    wtot = sum(measure([w], size, 400, track=track, upper=True) for w in words) + (len(words) - 1) * (2 * 30 + 8)
    rect = [r3(960 - wtot / 2 - 28), cy - 40, r3(960 + wtot / 2 + 28), cy + 40]
    TITLES.append({'id': beat['id'], 'beat': beat['id'], 'file': f'compositions/{cid}.html',
                   'words': [{'w': w['w'], 'em': False, 't': t} for w, t in zip(words, ts)], 'word_dur': 0.45, 't_in': ts[0], 't_out': tout, 'rect': rect})
    RESERVED.append({'id': beat['id'], 't0': ts[0], 't1': tout, 'rect': rect})
    css = f'''#pl-b {{ position: absolute; inset: 0; }}
    #pl-sc {{ position: absolute; inset: 0; opacity: 0; background: linear-gradient(to bottom, rgba({SCRIM},0.66) 0%, rgba({SCRIM},0.4) 22%, rgba({SCRIM},0) 48%); }}
    #pl-row {{ position: absolute; left: 0; top: {cy - 24}px; width: {W}px; text-align: center; white-space: nowrap; color: {ICE};
      font: 400 {size}px/48px 'InterVar', sans-serif; letter-spacing: {track}em; text-transform: uppercase; text-shadow: 0 2px 18px rgba({SCRIM},0.4); }}
    .w {{ display: inline-block; }}
    .pl-dot {{ display: inline-block; width: 8px; height: 8px; margin: 0 30px; border-radius: 50%; background: {ORANGE}; vertical-align: 9px;
      box-shadow: 0 0 10px rgba(255,106,26,0.7); }}'''
    body = f'''    <div id="pl-b" class="clip" data-start="0" data-duration="{r3(t1 - t0)}" data-track-index="0">
      <div id="pl-sc"></div>
      <div id="pl-row">{''.join(spans)}</div>
    </div>'''
    return cid, t0, t1, composition(cid, css, body, tl)

# =====================================================================================================================
# Assinatura (2:10–2:15): as faixas do símbolo varrem a tela como cortina (três faixas onduladas em tons de petróleo),
# o fundo assenta em petróleo profundo, a logo OceanPact LOG se revela e a frase entra palavra por palavra.
# =====================================================================================================================
def bezier_len(p0, c1, c2, p1, n=200):
    pts = []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        pts.append([u ** 3 * p0[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t ** 3 * p1[k] for k in (0, 1)])
    return sum(((pts[i + 1][0] - pts[i][0]) ** 2 + (pts[i + 1][1] - pts[i][1]) ** 2) ** 0.5 for i in range(n))

def make_endcard(beat):
    cid = 'endcard'
    D, END = rel('sign') - 129.8, DUR()              # desenhada para 129,8 s; deslocada para o beat sign (cartela até o fim)
    t0, t1 = r3(129.78 + D), END
    tl = TL(t0)
    ribbons = []
    for i, (d, col, sw, ts) in enumerate([(-470, '#0b5b79', 600, 129.8 + D), (0, PETROLEO, 640, 129.95 + D), (470, DEEP, 700, 130.1 + D)]):
        a, c1, c2, m = [-420, 1320 + d], [260, 1240 + d], [520, 600 + d], [960, 560 + d]
        c3 = [2 * m[0] - c2[0], 2 * m[1] - c2[1]]; c4, b = [1660, -100 + d], [2360, -240 + d]
        L = bezier_len(a, c1, c2, m) + bezier_len(m, c3, c4, b)
        path = f'M{a[0]} {a[1]} C{c1[0]} {c1[1]} {c2[0]} {c2[1]} {m[0]} {m[1]} C{c3[0]} {c3[1]} {c4[0]} {c4[1]} {b[0]} {b[1]}'
        ribbons.append(f'<path id="ec-r{i}" d="{path}" stroke="{col}" stroke-width="{sw}" stroke-dasharray="{L:.0f}" stroke-dashoffset="{L:.0f}"/>')
        tl.ft(f'#ec-r{i}', {'strokeDashoffset': round(L)}, {'strokeDashoffset': 0}, ts, 0.85, 'power2.inOut')
        ev(ts, 'curtain', f'faixa{i + 1}')
    tl.ft('#ec-fill', {'opacity': 0}, {'opacity': 1}, 130.72 + D, 0.25, 'power1.inOut')
    tl.ft('#ec-logo', {'opacity': 0, 'clipPath': 'inset(0% 100% 0% 0%)', 'filter': 'blur(8px)', 'scale': 0.965},
          {'opacity': 1, 'clipPath': 'inset(0% 0% 0% 0%)', 'filter': 'blur(0px)', 'scale': 1}, 130.65 + D, 1.0, 'power3.out')
    ev(r3(130.65 + D), 'logo', cid)
    tl.ft('#ec-rule', {'scaleX': 0}, {'scaleX': 1}, 131.25 + D, 0.5, 'expo.out')
    words = parse(beat['text'])[0]
    s = schedule([words], 131.45 + D, END, final=True)[0]
    pid = 'ec-p'
    txt, _ = text_block(pid, s['words'], 700, size=36)
    words_in(tl, pid, s['words'], blur=8)
    for w in s['words']: ev(w['t'], 'word', beat['id'])
    TITLES.append({'id': beat['id'], 'beat': beat['id'], 'file': f'compositions/{cid}.html', 'words': s['words'], 'word_dur': WD,
                   't_in': s['t_in'], 't_out': END, 'rect': [0, 0, W, H]})
    RESERVED.append({'id': beat['id'], 't0': r3(129.8 + D), 't1': END, 'rect': [0, 0, W, H]})
    LW = 780; LH = round(LW * 667 / 2000)
    css = f'''#ec-c {{ position: absolute; inset: 0; }}
    #ec-svg {{ position: absolute; inset: 0; }}
    #ec-svg path {{ fill: none; stroke-linecap: butt; }}
    #ec-fill {{ position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse 1300px 800px at 50% 46%, #02324a 0%, {DEEP} 70%, #001820 100%); }}
    #ec-logo {{ position: absolute; left: {960 - LW // 2}px; top: {470 - LH // 2}px; width: {LW}px; height: {LH}px; }}
    #ec-rule {{ position: absolute; left: 932px; top: 628px; width: 56px; height: 2px; background: {ORANGE}; box-shadow: 0 0 10px rgba(255,106,26,0.6); }}
    {phrase_css(ICE, 36).replace('letter-spacing: -0.012em', 'letter-spacing: 0.01em')}
    #ec-c .ph-txt {{ color: rgba(238,243,245,0.88); }}'''
    body = f'''    <div id="ec-c" class="clip" data-start="0" data-duration="{r3(t1 - t0)}" data-track-index="0" data-layout-allow-overflow>
      <svg id="ec-svg" data-layout-ignore viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">{''.join(ribbons)}</svg>
      <div id="ec-fill"></div>
      <img id="ec-logo" src="assets/brand/logo-oceanpact-log-white.png" alt="OceanPact LOG">
      <div id="ec-rule"></div>
      {txt}
    </div>'''
    return cid, t0, t1, composition(cid, css, body, tl)

# =====================================================================================================================
def main():
    tlj = HF / 'assets' / 'timeline.json'
    T = json.loads(tlj.read_text())
    TR = json.loads((HF / 'assets' / 'tracks.json').read_text())
    beats = {b['id']: b for b in T['beats']}
    BEATS.clear(); BEATS.update(beats); BEATS['__duration'] = T['duration']
    comps = [make_open()]
    for bid in PHRASE: comps.append(make_phrase(beats[bid]))
    # v2: o corte por forma de 1:48 (make_cut) e o mundo dos selos (make_seals) ficam desligados até as Tasks 18 e 19,
    # que os refazem como Maré/Eclipse e dossiê; as funções continuam aqui como referência
    comps.append(make_pillars(beats['depart']))
    comps.append(make_endcard(beats['sign']))
    (HF / 'compositions').mkdir(exist_ok=True)
    for cid, _, _, html in comps: (HF / 'compositions' / f'{cid}.html').write_text(html)
    for old in (HF / 'compositions').glob('*.html'):   # composições de versões anteriores (geradas) saem
        if old.stem not in {c[0] for c in comps}: old.unlink()
    # raiz: camada 3D + composições (pintura por z-index; faixas do Studio sem sobreposição dentro de cada uma)
    Z = {'cut108': 5, 't-under': 6, 't-dock': 6, 't-boom': 6, 't-section': 6, 't-climax': 6, 't-dossier': 6, 'seals': 7, 'pillars': 8, 'endcard': 9, 'open': 10}
    lanes, hosts = [], []
    for cid, t0, t1, _ in sorted(comps, key=lambda c: c[1]):
        lane = next((i for i, end in enumerate(lanes) if end <= t0), None)
        if lane is None: lanes.append(t1); lane = len(lanes) - 1
        else: lanes[lane] = t1
        hosts.append(f'      <div id="{cid}" data-composition-id="{cid}" data-composition-src="compositions/{cid}.html" data-start="{t0}" '
                     f'data-duration="{r3(t1 - t0)}" data-track-index="{lane + 1}" data-track-kind="graphics" data-width="{W}" data-height="{H}" style="z-index:{Z[cid]}"></div>')
    index = f'''<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={W}, height={H}" />
    <title>OceanPact LOG · Serviços de estaleiro</title>
    <script src="assets/vendor/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: {W}px; height: {H}px; overflow: hidden; background: #000; }}
      #root {{ position: relative; width: 100%; height: 100%; }}
      #world {{ position: absolute; left: 0; top: 0; width: {W}px; height: {H}px; object-fit: contain; z-index: 1; }}
    </style>
  </head>
  <body>
    <!-- gerado por tools/make_overlays.py: edite o gerador, não este arquivo -->
    <div id="root" data-composition-id="main" data-start="0" data-duration="{int(T['duration'])}" data-width="{W}" data-height="{H}">
      <video id="world" class="clip" src="assets/world.mp4" muted playsinline data-start="0" data-duration="{int(T['duration'])}" data-track-index="0"></video>
{chr(10).join(hosts)}
      <audio id="trilha" src="assets/audio/trilha.wav" data-start="0" data-duration="{int(T['duration'])}" data-track-index="{len(lanes) + 1}" data-volume="1"></audio>
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
'''
    (HF / 'index.html').write_text(index)
    T['titles'] = sorted(TITLES, key=lambda t: t['t_in'])
    T['reserved'] = sorted(RESERVED, key=lambda z: z['t0'])
    T['motionEvents'] = sorted(EVENTS, key=lambda e: (e['t'], e['kind']))
    T.pop('cut108', None)
    # inteiros como inteiros (466, não 466.0): o mesmo formato do export_timeline.mjs, para o arquivo não oscilar entre os dois
    ints = lambda v: {k: ints(x) for k, x in v.items()} if isinstance(v, dict) else [ints(x) for x in v] if isinstance(v, list) else int(v) if isinstance(v, float) and v.is_integer() else v
    tlj.write_text(json.dumps(ints(T), ensure_ascii=False, indent=2) + '\n')
    print(f'{len(comps)} composições, {len(TITLES)} títulos, {len(RESERVED)} áreas reservadas, {len(EVENTS)} eventos de motion')

if __name__ == '__main__':
    main()
