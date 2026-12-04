#!/usr/bin/env python3
# Cartela final v2 (spec v2 §10, especificação do cliente; Task 19): composição HyperFrames 'endcard', de rel('sign')
# (140,6 s) até o fim do filme (4,4 s), com a cena da partida visível por baixo. Tempos relativos ao início da cartela:
#   1. fundo em gradiente radial (elipse em 50% 40%), opacidade 0→1 em 0,8 s;
#   2. mar de 4 camadas SVG de 3840 px (um deslize de 1920 px emenda sem corte), contorno
#      y(x) = yb + A·sin(2πkx/1920 + φ) + 0,35·A·sin(2π·2k·x/1920 + 1,7φ) com crista; sobe, desliza em paralaxe e assenta;
#   3. três anéis de sonar em (960, 420);
#   4. o logo se forma a partir do mar: as 9 peças do símbolo (hf/assets/brand/pieces.json, de tools/make_pieces.py) sobem
#      do mar, uma a uma, até a montagem a 0,43 do original, centralizada, com topo a 286 px;
#   5. clarão quando o símbolo se completa; 6. nome revelado por máscara e selo "LOG"; 7. linha e lema palavra a palavra,
#      com a palavra-chave em lima; tudo parado até 4,4 s.
# Chamado por tools/make_overlays.py, que monta as composições na raiz e grava timeline.json.
import json
from math import sin, pi
from motion_common import (HF, W, H, TL, composition, r3, rel, DUR, ev, TITLES, RESERVED, WORD_IN, GREEN, CYAN, LIME, WHITE)

BRAND = HF / 'assets' / 'brand'
S, LOGO_W, TOP = 0.43, 2000, 286                       # montagem do logo: escala do original, largura do PNG e topo
LEFT = round((W - LOGO_W * S) / 2, 2)                  # centralizado na horizontal (530 px)
SEA = [  # (yb, A, k, φ, opacidade, gradiente vertical, deslize em x): camada 1 (trás) → 4 (frente)
    (820, 26, 2, 0.0, 0.92, ('#0d6f86', '#02202c'), -760),
    (860, 22, 3, 1.2, 0.85, ('#0b5a73', '#021a24'), -1080),
    (905, 18, 2, 2.4, 0.90, ('#094a60', '#01141c'), -1450),
    (950, 14, 4, 0.7, 0.95, ('#073a4c', '#010f15'), -1900)]
SEA_W, SEA_H, STEP = 3840, 1200, 24
RISE, SETTLE = (0.05, 1.1, 420), (2.4, 2.0, 60)        # subida (início, duração, de +y) e assentamento (início, duração, +y)
RINGS, RING_C, RING_R = (0.45, 0.80, 1.15), (960, 420), 760
PIECES_AT, PIECES_STEP, PIECES_DUR = 0.9, 0.08, 1.0
GLOW = 'drop-shadow(0px 0px 14px rgba(160,240,250,0.35))'
FLASH_D, FLASH_CY, FLASH_IN, FLASH_OUT = 900, 380, (2.05, 0.75), (2.8, 0.9)   # centro a 380 px (Ruling: "topo em 380" lido como o top do CSS centrado)
NAME_AT, LOG_AT = (2.45, 0.7), (3.05, 0.45)
LINE_AT, LINE_Y = (3.15, 0.6), 640
LEMA_AT, LEMA_CY, LEMA_SIZE, LEMA_LH, KW_AT = 3.25, 672, 40, 48, 3.55

def wave(yb, A, k, ph, x):
    return yb + A * sin(2 * pi * k * x / 1920 + ph) + 0.35 * A * sin(2 * pi * 2 * k * x / 1920 + 1.7 * ph)

def sea_layer(n, yb, A, k, ph, op, grad):
    xs = range(0, SEA_W + 1, STEP)
    line = ' '.join(f'{"M" if x == 0 else "L"}{x} {wave(yb, A, k, ph, x):.2f}' for x in xs)
    return (f'      <svg id="ec-s{n}" class="ec-layer" data-layout-ignore width="{SEA_W}" height="{SEA_H}" viewBox="0 0 {SEA_W} {SEA_H}" '
            f'style="opacity:{op}" xmlns="http://www.w3.org/2000/svg">'
            f'<defs><linearGradient id="ec-g{n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{grad[0]}"/><stop offset="1" stop-color="{grad[1]}"/></linearGradient></defs>'
            f'<path class="ec-wave" d="{line} L{SEA_W} {SEA_H} L0 {SEA_H} Z" fill="url(#ec-g{n})"/>'
            f'<path class="ec-crest" d="{line}" fill="none" stroke="rgba(160,240,250,0.55)" stroke-width="2"/></svg>')

def box(p):
    return f'left:{r3(S * p["x"])}px;top:{r3(S * p["y"])}px;width:{r3(S * p["w"])}px;height:{r3(S * p["h"])}px'

def make_endcard(T):
    cid = 'endcard'
    beat = next(b for b in T['beats'] if b['id'] == 'sign')
    t0, t1 = rel('sign'), DUR()
    tl = TL(t0)
    at = lambda dt: t0 + dt
    P = json.loads((BRAND / 'pieces.json').read_text())
    pieces = [p for p in P if p['kind'] == 'piece']
    name = next(p for p in P if p['kind'] == 'name'); log = next(p for p in P if p['kind'] == 'log')

    # 1. fundo
    tl.ft('#ec-bg', {'opacity': 0}, {'opacity': 1}, at(0), 0.8, 'power2.inOut')
    # 2. mar: subida, paralaxe linear em 4,4 s e assentamento
    tl.ft('#ec-sea', {'y': RISE[2]}, {'y': 0}, at(RISE[0]), RISE[1], 'power3.out')
    tl.ft('#ec-sea', {'y': 0}, {'y': SETTLE[2]}, at(SETTLE[0]), SETTLE[1], 'sine.inOut')
    ev(at(RISE[0]), 'curtain', 'mar')
    for n, (yb, A, k, ph, op, grad, dx) in enumerate(SEA, 1):
        tl.ft(f'#ec-s{n}', {'x': 0}, {'x': dx}, at(0), r3(t1 - t0), 'none')
    # 3. anéis de sonar
    for i, ta in enumerate(RINGS):
        tl.ft(f'#ec-r{i}', {'attr': {'r': 0}}, {'attr': {'r': RING_R}}, at(ta), 2.1, 'power2.out')
        tl.ft(f'#ec-r{i}', {'opacity': 0}, {'opacity': 0.75}, at(ta), 0.6, 'sine.inOut')
        tl.ft(f'#ec-r{i}', {'opacity': 0.75}, {'opacity': 0}, at(ta + 0.6), 1.5, 'power1.in')
    # 4. peças do símbolo: sobem do mar, uma a uma, alternando o lado
    for i, p in enumerate(pieces):
        sgn, ta = (1 if i % 2 == 0 else -1), PIECES_AT + PIECES_STEP * i
        tl.ft(f'#ec-p{i}', {'opacity': 0, 'x': sgn * (120 + 18 * i), 'y': 420 + (i % 3) * 60, 'rotation': sgn * 24, 'scale': 0.7},
              {'opacity': 1, 'x': 0, 'y': 0, 'rotation': 0, 'scale': 1}, at(ta), PIECES_DUR, 'back.out(1.6)')
        # desfoque e brilho na mesma janela, sem ultrapassar o alvo (blur negativo invalidaria o filtro inteiro)
        tl.ft(f'#ec-pi{i}', {'filter': 'blur(8px) drop-shadow(0px 0px 14px rgba(160,240,250,0))'}, {'filter': f'blur(0px) {GLOW}'}, at(ta), PIECES_DUR, 'power3.out')
    ev(at(PIECES_AT), 'logo', 'simbolo')
    # 5. clarão quando o símbolo se completa
    tl.ft('#ec-flash', {'scale': 0.25, 'opacity': 0}, {'scale': 1.1, 'opacity': 1}, at(FLASH_IN[0]), FLASH_IN[1], 'sine.inOut')
    tl.ft('#ec-flash', {'opacity': 1}, {'opacity': 0}, at(FLASH_OUT[0]), FLASH_OUT[1], 'power2.in')
    # 6. nome (máscara da esquerda para a direita) e selo LOG
    tl.ft('#ec-name', {'clipPath': 'inset(0 100% 0 0)', 'opacity': 0}, {'clipPath': 'inset(0 0% 0 0)', 'opacity': 1}, at(NAME_AT[0]), NAME_AT[1], 'power3.inOut')
    ev(at(NAME_AT[0]), 'trace', 'nome')
    tl.ft('#ec-log', {'y': 18, 'scale': 0.6, 'opacity': 0}, {'y': 0, 'scale': 1, 'opacity': 1}, at(LOG_AT[0]), LOG_AT[1], 'back.out(3)')
    ev(at(LOG_AT[0]), 'slot', 'log')
    # 7. linha e lema
    tl.ft('#ec-line', {'scaleX': 0}, {'scaleX': 1}, at(LINE_AT[0]), LINE_AT[1], 'power2.inOut')
    ev(at(LINE_AT[0]), 'trace', 'linha')
    words = [{'w': tok.replace('*', ''), 'em': tok.startswith('*')} for tok in beat['text'].split()]
    spans, wt = [], []
    for j, w in enumerate(words):
        t = r3(at(LEMA_AT + WORD_IN['stagger'] * j)); wt.append(t)
        sp = f'<span id="ec-w{j}" class="w{" em" if w["em"] else ""}">{w["w"]}</span>'
        spans.append(f'<span id="ec-k" class="kw">{sp}</span>' if w['em'] else sp)
        tl.ft(f'#ec-w{j}', WORD_IN['from'], WORD_IN['to'], t, WORD_IN['dur'], WORD_IN['ease'])
        ev(t, 'word', beat['id'])
    if any(w['em'] for w in words):
        tl.ft('#ec-k', {'scale': 0.9}, {'scale': 1}, at(KW_AT), 0.45, 'back.out(3)')
        ev(at(KW_AT), 'keyword', beat['id'])
    TITLES.append({'id': beat['id'], 'beat': beat['id'], 'file': f'compositions/{cid}.html', 'words': [dict(w, t=t) for w, t in zip(words, wt)],
                   'word_dur': WORD_IN['dur'], 't_in': wt[0], 't_out': t1, 'rect': [0, 0, W, H]})
    RESERVED.append({'id': beat['id'], 't0': t0, 't1': t1, 'rect': [0, 0, W, H]})

    sx0, sx1 = min(p['x'] for p in pieces), max(p['x'] + p['w'] for p in pieces)
    fcx = r3(LEFT + S * (sx0 + sx1) / 2)
    css = f'''#ec-c {{ position: absolute; inset: 0; }}
    #ec-bg {{ position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse at 50% 40%, rgba(4,52,70,0.55) 0%, rgba(2,30,42,0.88) 60%, rgba(1,16,22,0.97) 100%); }}
    #ec-rg {{ position: absolute; inset: 0; }}
    #ec-flash {{ position: absolute; left: {r3(fcx - FLASH_D / 2)}px; top: {FLASH_CY - FLASH_D // 2}px; width: {FLASH_D}px; height: {FLASH_D}px; border-radius: 50%; opacity: 0;
      background: radial-gradient(circle, rgba(220,255,160,0.55) 0%, rgba(63,208,224,0.18) 35%, transparent 65%); }}
    #ec-logo {{ position: absolute; left: {LEFT}px; top: {TOP}px; width: {r3(LOGO_W * S)}px; height: {r3(667 * S)}px; }}
    .ec-pc, #ec-name, #ec-log {{ position: absolute; }}
    .ec-pc img {{ display: block; width: 100%; height: 100%; }}
    #ec-line {{ position: absolute; left: {W // 2 - 150}px; top: {LINE_Y - 1.5}px; width: 300px; height: 3px; background: linear-gradient(90deg, {GREEN}, {CYAN});
      box-shadow: 0 0 14px {GREEN}; transform-origin: 50% 50%; }}
    #ec-lema {{ position: absolute; left: 0px; top: {LEMA_CY - LEMA_LH // 2}px; width: {W}px; text-align: center; white-space: nowrap;
      font: 600 {LEMA_SIZE}px/{LEMA_LH}px 'Montserrat', sans-serif; color: {WHITE}; }}
    .w, .kw {{ display: inline-block; }}
    .kw {{ transform-origin: 50% 70%; }}
    .em {{ color: {LIME}; font-weight: 800; text-shadow: 0 0 22px rgba(198,242,90,0.45); }}
    #ec-sea {{ position: absolute; left: 0; top: 0; width: {W}px; height: {SEA_H}px; }}
    .ec-layer {{ position: absolute; left: 0; top: 0; }}'''
    rings = ''.join(f'<circle id="ec-r{i}" cx="{RING_C[0]}" cy="{RING_C[1]}" r="0" fill="none" stroke="rgba(143,195,71,0.6)" stroke-width="2" style="opacity:0"/>'
                    for i in range(len(RINGS)))
    pcs = '\n'.join(f'        <div id="ec-p{i}" class="ec-pc" style="{box(p)}"><img id="ec-pi{i}" src="{p["file"]}" alt=""></div>' for i, p in enumerate(pieces))
    body = f'''    <div id="ec-c" class="clip" data-start="0" data-duration="{r3(t1 - t0)}" data-track-index="0" data-layout-allow-overflow>
      <div id="ec-bg"></div>
      <svg id="ec-rg" data-layout-ignore viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">{rings}</svg>
      <div id="ec-flash"></div>
      <div id="ec-logo" role="img" aria-label="OceanPact LOG">
{pcs}
        <img id="ec-name" src="{name["file"]}" alt="" style="{box(name)}">
        <img id="ec-log" src="{log["file"]}" alt="" style="{box(log)}">
      </div>
      <div id="ec-line"></div>
      <div id="ec-lema">{' '.join(spans)}</div>
      <div id="ec-sea" data-layout-ignore>
{chr(10).join(sea_layer(n, *L[:6]) for n, L in enumerate(SEA, 1))}
      </div>
    </div>'''
    return cid, t0, t1, composition(cid, css, body, tl)
