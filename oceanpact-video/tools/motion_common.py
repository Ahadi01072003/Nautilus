#!/usr/bin/env python3
# Base comum dos motion graphics HyperFrames v2 (tools/make_overlays.py orquestra; tools/motion_*.py desenham):
#   • marca v2 (spec v2 §6.2): petróleo, verde dos anéis e linhas-guia, ciano dos contornos, lima da palavra-chave;
#   • Montserrat local (assets/fonts/Montserrat-{400,600,800}.woff2) para o CSS e para medir textos (PIL lê woff2);
#   • TL: script GSAP de uma composição (fromTo sempre; só a primeira animação de cada alvo aplica o estado inicial);
#   • composition(): o contrato do HyperFrames (<template>, raiz com o id do host, timeline registrada);
#   • tempos do roteiro: BEATS (timeline.json, carregado por make_overlays.main) e rel(id, dt), como em timeline.js;
#   • EVENTS / TITLES / RESERVED e ev(t, kind, id): motionEvents (um por animação, para o áudio), títulos e áreas reservadas
#     que make_overlays.py grava em timeline.json.
# Tudo é função do tempo da timeline (render paralelo e determinístico): nada de relógio, aleatório ou rede.
import json
from pathlib import Path
from PIL import ImageFont

ROOT = Path(__file__).resolve().parent.parent
HF = ROOT / 'hf'
FONTS = HF / 'assets' / 'fonts'
W, H = 1920, 1080

# ---- marca v2 (spec v2 §6.2) ----
PETROLEO, DEEP = '#01425C', '#00222F'
GREEN, CYAN, LIME = '#8fc347', '#3fd0e0', '#c6f25a'
WHITE, ICE = '#FFFFFF', '#EEF3F5'
SCRIM_V2 = '0,18,26'                       # petróleo quase preto dos escurecimentos atrás do texto

# ---- tipografia v2 (spec v2 §6.3): Montserrat 600 títulos, 800 palavra-chave, 400 linhas secundárias ----
MONTSERRAT_CSS = '\n    '.join(
    f"@font-face {{ font-family: 'Montserrat'; src: url('assets/fonts/Montserrat-{w}.woff2') format('woff2'); font-weight: {w}; font-style: normal; }}"
    for w in (400, 600, 800))
_mont = {}
def mfont(size, weight=600):
    k = (size, weight)
    if k not in _mont: _mont[k] = ImageFont.truetype(str(FONTS / f'Montserrat-{weight}.woff2'), size)
    return _mont[k]
def mwidth(text, size, weight=600, track=0.0, upper=False):
    """Largura (px) de um texto em Montserrat como o CSS o desenha (track = letter-spacing em em, por caractere)."""
    txt = text.upper() if upper else text
    return mfont(size, weight).getlength(txt) + track * size * len(txt)

# entrada por palavra da cartela, usada no filme inteiro (spec v2 §6.3)
WORD_IN = {'from': {'opacity': 0, 'y': 22, 'filter': 'blur(6px)'}, 'to': {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, 'dur': 0.45, 'ease': 'power3.out', 'stagger': 0.06}

# ---- utilidades HTML/JS ----
def js(v): return json.dumps(v, ensure_ascii=False)
def r3(v): return round(v, 3)

# tempos do roteiro (timeline.json, carregado em make_overlays.main): rel(id, dt) = início do beat + dt, como em timeline.js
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

def composition(cid, css, body, tl, fonts=MONTSERRAT_CSS):
    return f'''<template>
  <style>
    {fonts}
    #root {{ position: absolute; inset: 0; overflow: hidden; }}
    {css}
  </style>
  <div id="root" data-composition-id="{cid}" data-width="{W}" data-height="{H}">
{body}
  </div>
  {tl.script(cid)}
</template>
'''

def lanes(spans):
    """Faixa do Studio de cada janela [(t0, t1)], sem duas janelas sobrepostas na mesma faixa (na ordem dada)."""
    ends, out = [], []
    for a, b in spans:
        k = next((i for i, e in enumerate(ends) if e <= a + 1e-6), None)
        if k is None: ends.append(b); k = len(ends) - 1
        else: ends[k] = b
        out.append(k)
    return out

# ---- saídas para timeline.json (gravadas por make_overlays.main) ----
EVENTS, TITLES, RESERVED = [], [], []
def ev(t, kind, eid): EVENTS.append({'t': r3(t), 'kind': kind, 'id': eid})
