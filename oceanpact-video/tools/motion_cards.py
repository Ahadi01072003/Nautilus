#!/usr/bin/env python3
# Motion I (spec v2 §6.4, Task 17): cartões de serviço, anéis de sonar e marcadores de capítulo, como composições
# HyperFrames. Chamado por tools/make_overlays.py, que monta as composições na raiz e grava timeline.json.
#   • cards — um cartão por serviço (24): chip com o código (contorno ciano), título em Montserrat 600 de 34 px, condição
#     técnica em 400 de 22 px verde e ícone de linha ciano, sobre vidro rgba(0,34,47,0.62) com borda ciano a 35% (540×150).
#     Entra de rotateY(−28°), x +80 px e desfoque 8 px até rotateY(−8°) em 0,6 s power3.out; quando o próximo chega, recua
#     em profundidade e some (pilha). Uma linha-guia verde liga a borda do cartão ao ponto 3D do serviço, projetado quadro a
#     quadro (hf/assets/tracks.json, tools/export_screen_tracks.mjs); o ponto some perto da borda da tela;
#   • sonar — anéis com traço rgba(143,195,71,0.6) de 2 px (o desenho da cartela): raio 0→R em 2,1 s power2.out, opacidade
#     0→0,75 em 0,6 s sine.inOut e →0 em 1,5 s power1.in; o centro acompanha o ponto 3D (um por serviço, um por anel do
#     clímax, um por evento de destaque); termina no corte quando uma Maré/Eclipse fecha a tela antes do fim;
#   • chapters — marcador de capítulo no canto superior esquerdo (Montserrat 600 de 18 px, espaçado), palavra por palavra no
#     início de cada ato, com uma linha fina de progresso que cresce durante o ato; não aparece no Ato 1 nem na cartela.
# Cada elemento registra motionEvents (card, card-out, sonar, chapter) para o áudio; os capítulos gravam áreas reservadas.
import math
from motion_common import (TL, composition, lanes, r3, ev, RESERVED, GREEN, CYAN, WHITE, SCRIM_V2, WORD_IN, mwidth)

# ---------------------------------------------------------------------------------------------------------------------
# Cartões de serviço
# ---------------------------------------------------------------------------------------------------------------------
CARD_W, CARD_H = 540, 150                     # o mesmo tamanho do hud.js › CARD (as caixas do tracks.json)
PERSP, ROT_IN, ROT = 1200, -28, -8            # perspectiva própria de cada cartão; rotateY de entrada e de repouso
ENTER, RECEDE = 0.6, 0.6
LINE_IN = (0.3, 0.9)                          # a linha-guia se desenha do cartão até o ponto (s depois da entrada)

# ícones de linha (viewBox 40×40, traço ciano de 2 px), um por serviço
ICONS = {
    '3.1': 'M8 34V9a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v25 M5 34h22 M12 11h8v6h-8z M24 14h4l4 4v11a2.5 2.5 0 0 1-5 0v-6h-3',   # bomba de combustível
    '3.2': 'M20 5c-5 7-10 12.5-10 18a10 10 0 0 0 20 0c0-5.5-5-11-10-18z M14 24a6 6 0 0 0 6 6',                               # gota d'água
    '3.4': 'M15 5v8 M25 5v8 M11 13h18v6a9 9 0 0 1-18 0z M20 28v7',                                                          # plugue
    '3.3': 'M9 11h22 M16 11V7h8v4 M11 11l2 23h14l2-23 M17 16v13 M23 16v13',                                                 # lixeira
    '1.1': 'M6 34l13-13 M17 17l6-6 4 4-6 6 M27 13l5-5 M30 19l5 1 M21 9l1-5 M33 9l-2 2',                                     # tocha e faíscas
    '1.2': 'M20 13a7 7 0 1 0 0.01 0z M20 4v5 M20 31v5 M4 20h5 M31 20h5 M8.7 8.7l3.5 3.5 M27.8 27.8l3.5 3.5 M8.7 31.3l3.5-3.5 M27.8 12.2l3.5-3.5',   # engrenagem
    '1.3': 'M12 18v-5a8 8 0 0 1 16 0v5 M9 18h22v16H9z M21 22l-3 5h4l-3 5',                                                    # cadeado com raio (bloqueio)
    '1.4': 'M4 15h9v10H4 M36 15h-9v10h9 M13 10h3v20h-3z M24 10h3v20h-3z M16 20h8',                                          # flanges
    '6.1': 'M20 35c-6 0-10-4-10-10 0-6 5-9 6-15 3 3 4 6 4 8 2-2 3-4 3-6 4 3 7 8 7 13 0 6-4 10-10 10z M20 35c-2.5 0-4-2-4-4.5 0-3 2.5-4.5 4-7 1.5 2.5 4 4 4 7 0 2.5-1.5 4.5-4 4.5z',   # chama
    '6.2': 'M8 12a12 5 0 0 1 24 0v16a12 5 0 0 1-24 0z M8 12a12 5 0 0 0 24 0 M16 22a4 4 0 1 0 8 0a4 4 0 1 0-8 0',           # tanque com boca de visita
    '6.3': 'M20 4a16 16 0 1 0 0.01 0z M20 18a2 2 0 1 0 0.01 0z M20 18c-1-5 0-9 4-10 2 4-1 8-4 10z M22 21c5-1 9 1 9 5-4 2-8-1-9-5z M18 21c-3 4-7 6-10 3 1-4 6-5 10-3z',   # ventilador
    '6.4': 'M12 12h16v16H12z M16 16h8v8h-8z M16 6v6 M24 6v6 M16 28v6 M24 28v6 M6 16h6 M6 24h6 M28 16h6 M28 24h6',          # chip de controle
    '2.3': 'M20 4l13 5v10c0 8-6 14-13 17-7-3-13-9-13-17V9z M14 20l4 4 8-8',                                                  # escudo
    '2.1': 'M7 7h22v8H7z M29 11h4v8H20v6 M18 25h4v10h-4z',                                                                   # rolo de pintura
    '2.4': 'M6 6h28v28H6z M12 12l4 4 M24 12l4 4 M12 24l4 4 M24 24l4 4 M18 18l4 4',                                         # chapa antiderrapante
    '2.2': 'M4 12c4-3 8-3 12 0s8 3 12 0 8-3 8-3 M8 28a12 7 0 0 1 24 0a12 7 0 0 1-24 0z M20 25a3 3 0 1 0 0.01 0z',          # olho sob as ondas
    '4.1': 'M20 4v10 M14 4h12 M20 14a8 8 0 1 1-8 8 M12 22l-2-3',                                                            # gancho
    '4.2': 'M12 6h16v14H12z M20 20v6 M16 23l4 4 4-4 M10 30h20v4H10z',                                                         # máquina descendo à base
    '4.3': 'M5 12h30v18H5z M11 12v18 M17 12v18 M23 12v18 M29 12v18 M5 9h30',                                                 # contêiner
    '4.4': 'M11 7h18v28H11z M16 5h8v4h-8z M15 18l3 3 6-6 M15 28h10',                                                         # lista conferida
    '5.1': 'M17 4a12 12 0 1 0 0.01 0z M26 25l10 10 M12 16h10',                                                               # lupa
    '5.2': 'M14 13a6 6 0 1 1 12 0 M10 15h20l4 20H6z',                                                                        # peso de prova
    '5.3': 'M6 26a14 14 0 1 1 28 0 M20 26l7-8 M20 26a2 2 0 1 0 0.01 0z M9 18l2 1 M31 18l-2 1 M20 12v2 M6 32h28',          # manômetro
    '5.4': 'M20 5a15 15 0 1 0 0.01 0z M20 13a7 7 0 1 0 0.01 0z M9.4 9.4l5.6 5.6 M25 25l5.6 5.6 M30.6 9.4L25 15 M15 25l-5.6 5.6',   # boia salva-vidas
}

def key(code): return code.replace('.', '-')

def edge_point(box, side):
    """Ponto de saída da linha-guia: meio da borda vertical do cartão em repouso (rotateY(−8°), perspectiva própria)."""
    cx, cy, hw = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, CARD_W / 2
    th = math.radians(ROT)
    x = -hw if side == 'esquerda' else hw
    xr, zr = x * math.cos(th), -x * math.sin(th)          # rotateY: z' = −x·sen θ (z positivo vem para a tela)
    return [r3(cx + xr * PERSP / (PERSP - zr)), r3(cy)]

def power2_out(u): u = min(1.0, max(0.0, u)); return 1 - (1 - u) ** 2

def card_html(b, box):
    k = key(b['code'])
    ico = f'<svg class="cd-ico" viewBox="0 0 40 40" aria-hidden="true"><path d="{ICONS[b["code"]]}"/></svg>'
    return (f'<div id="cd-{k}" class="cd" style="left:{box[0]:g}px;top:{box[1]:g}px">'
            f'<div class="cd-l"><span class="cd-chip">{b["code"]}</span>{ico}</div>'
            f'<div class="cd-x"><div class="cd-t">{b["title"]}</div>\n        <div class="cd-c">{b["cond"]}</div></div></div>')

def runs(points):
    """[(t, valor)] → segmentos [(t0, v0, t1, v1)] entre amostras, fundindo trechos parados (o mesmo valor seguido)."""
    seg = []
    for (ta, va), (tb, vb) in zip(points, points[1:]):
        if seg and va == vb and seg[-1][1] == seg[-1][3] == va: seg[-1] = (seg[-1][0], va, tb, vb)
        else: seg.append((ta, va, tb, vb))
    return seg

def make_cards(T, TR):
    cid = 'cards'
    svc = [b for b in T['beats'] if b.get('code')]
    CT, CARDS = TR['cardTimes'], TR['cards']
    t0 = r3(min(CT[b['code']]['tin'] for b in svc) - 0.1)
    t1 = r3(max(CT[b['code']]['tout'] for b in svc) + RECEDE + 0.15)
    tl = TL(t0)
    spans = [(CT[b['code']]['tin'] - 0.05, CT[b['code']]['tout'] + RECEDE + 0.1) for b in svc]
    lane = lanes(spans)
    body = []
    for i, b in enumerate(svc):
        code, k = b['code'], key(b['code'])
        c, L = CT[code], CARDS[code]
        box = L[0]['box']
        tin, tout = c['tin'], c['tout']
        a = edge_point(box, c['side'])
        # ---- ponto 3D (hold do último conhecido quando ele sai da tela) e fim da linha-guia ----
        known = [r for r in L if r['dot']]
        first = known[0]['dot'] if known else a
        pts, last = [], first
        for r in L:
            if r['dot']: last = r['dot']
            pts.append((r['t'], [r3(last[0]), r3(last[1])], r['do'] if r['dot'] else 0.0))
        def end(t, d):
            u = power2_out((t - tin - LINE_IN[0]) / (LINE_IN[1] - LINE_IN[0]))
            return [r3(a[0] + (d[0] - a[0]) * u), r3(a[1] + (d[1] - a[1]) * u)]
        e0, d0, o0 = end(pts[0][0], pts[0][1]), pts[0][1], pts[0][2]
        body.append(f'''    <div id="cw-{k}" class="clip cw" data-start="{r3(spans[i][0] - t0)}" data-duration="{r3(spans[i][1] - spans[i][0])}" data-track-index="{lane[i]}">
      <svg class="lk" data-layout-ignore viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
        <g id="lg-{k}" style="opacity:0"><g id="le-{k}" style="opacity:{o0:g}">
          <line id="lk-{k}" class="lk-l" x1="{a[0]:g}" y1="{a[1]:g}" x2="{e0[0]:g}" y2="{e0[1]:g}"/>
          <circle class="lk-s" cx="{a[0]:g}" cy="{a[1]:g}" r="4"/>
          <circle id="dh-{k}" class="lk-h" cx="{d0[0]:g}" cy="{d0[1]:g}" r="0"/><circle id="dd-{k}" class="lk-d" cx="{d0[0]:g}" cy="{d0[1]:g}" r="0"/>
        </g></g>
      </svg>
      {card_html(b, box)}
    </div>''')
        # ---- cartão: entrada e recuo em profundidade ----
        tl.ft(f'#cd-{k}', {'opacity': 0, 'x': 80, 'rotationY': ROT_IN, 'filter': 'blur(8px)', 'transformPerspective': PERSP},
              {'opacity': 1, 'x': 0, 'rotationY': ROT, 'filter': 'blur(0px)', 'transformPerspective': PERSP}, tin, ENTER, 'power3.out')
        tl.ft(f'#cd-{k}', {'opacity': 1, 'z': 0, 'rotationY': ROT, 'filter': 'blur(0px)'}, {'opacity': 0, 'z': -180, 'rotationY': -14, 'filter': 'blur(5px)'}, tout, RECEDE, 'power2.inOut')
        ev(tin, 'card', f'cd-{code}'); ev(tout, 'card-out', f'cd-{code}')
        # ---- linha-guia e ponto: acendem com o cartão e somem no recuo ----
        tl.ft(f'#lg-{k}', {'opacity': 0}, {'opacity': 1}, tin + 0.1, 0.35, 'power2.out')
        tl.ft(f'#lg-{k}', {'opacity': 1}, {'opacity': 0}, tout, 0.45, 'power2.in')
        tl.ft(f'#dd-{k}', {'attr': {'r': 0}}, {'attr': {'r': 5}}, tin + 0.1, 0.4, 'back.out(3)')
        tl.ft(f'#dh-{k}', {'attr': {'r': 0}}, {'attr': {'r': 12}}, tin + 0.15, 0.5, 'power3.out')
        for ta, va, tb, vb in runs([(t, end(t, d)) for t, d, _ in pts]):
            tl.ft(f'#lk-{k}', {'attr': {'x2': va[0], 'y2': va[1]}}, {'attr': {'x2': vb[0], 'y2': vb[1]}}, ta, tb - ta, 'none')
        for ta, va, tb, vb in runs([(t, d) for t, d, _ in pts]):
            if va == vb: continue
            for sel in (f'#dd-{k}', f'#dh-{k}'):
                tl.ft(sel, {'attr': {'cx': va[0], 'cy': va[1]}}, {'attr': {'cx': vb[0], 'cy': vb[1]}}, ta, tb - ta, 'none')
        for ta, va, tb, vb in runs([(t, o) for t, _, o in pts]):
            if va != vb: tl.ft(f'#le-{k}', {'opacity': va}, {'opacity': vb}, ta, tb - ta, 'none')
    css = f'''* {{ box-sizing: border-box; }}
    .cw {{ position: absolute; inset: 0; }}
    .lk {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; overflow: visible; }}
    .lk-l {{ stroke: {GREEN}; stroke-width: 1.5; stroke-linecap: round; }}
    .lk-s {{ fill: rgba(0,34,47,0.85); stroke: {GREEN}; stroke-width: 1.5; }}
    .lk-d {{ fill: {GREEN}; filter: drop-shadow(0 0 6px rgba(143,195,71,0.85)); }}
    .lk-h {{ fill: rgba(143,195,71,0.14); stroke: rgba(143,195,71,0.6); stroke-width: 1.2; }}
    .cd {{ position: absolute; width: {CARD_W}px; height: {CARD_H}px; display: flex; gap: 18px; padding: 20px 26px 20px 24px;
      background: rgba(0,34,47,0.62); border: 1px solid rgba(63,208,224,0.35); border-radius: 14px;
      backdrop-filter: blur(14px) brightness(0.5); -webkit-backdrop-filter: blur(14px) brightness(0.5);
      box-shadow: 0 18px 44px rgba(0,12,18,0.38), inset 0 1px 0 rgba(255,255,255,0.06); transform-origin: 50% 50%; }}
    .cd-l {{ flex: none; width: 58px; display: flex; flex-direction: column; align-items: flex-start; gap: 14px; }}
    .cd-chip {{ display: inline-block; padding: 3px 8px 4px; border: 1.5px solid {CYAN}; border-radius: 6px; color: {CYAN};
      font: 600 18px/22px 'Montserrat', sans-serif; letter-spacing: 0.03em; white-space: nowrap; }}
    .cd-ico {{ width: 40px; height: 40px; fill: none; stroke: {CYAN}; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }}
    .cd-x {{ flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 4px; }}
    .cd-t {{ font: 600 34px/38px 'Montserrat', sans-serif; color: {WHITE}; letter-spacing: -0.01em; text-wrap: balance; }}
    .cd-c {{ font: 400 22px/28px 'Montserrat', sans-serif; color: {GREEN}; text-wrap: balance; }}'''
    return cid, t0, t1, composition(cid, css, '\n'.join(body), tl)

# ---------------------------------------------------------------------------------------------------------------------
# Anéis de sonar
# ---------------------------------------------------------------------------------------------------------------------
RING_LIFE, RING_RISE, RING_FALL = 2.1, 0.6, 1.5

def make_sonar(TR):
    cid = 'sonar'
    RG = TR['rings']
    t0 = r3(min(r['t'] for r in RG) - 0.05)
    t1 = r3(max(r['end'] for r in RG) + 0.05)
    tl = TL(t0)
    lane = lanes([(r['t'], r['end']) for r in RG])
    body = []
    for i, r in enumerate(RG):
        x, y = r['path'][0][1], r['path'][0][2]
        body.append(f'''    <div id="rgw{i}" class="clip rgw" data-start="{r3(r['t'] - t0)}" data-duration="{r3(r['end'] - r['t'])}" data-track-index="{lane[i]}" data-layout-allow-overflow data-layout-allow-occlusion>
      <svg class="rg" data-layout-ignore viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg"><circle id="rg{i}-c" cx="{x:g}" cy="{y:g}" r="0" style="opacity:0"/></svg>
    </div>''')
        sel = f'#rg{i}-c'
        tl.ft(sel, {'attr': {'r': 0}}, {'attr': {'r': r['r']}}, r['t'], RING_LIFE, 'power2.out')
        tl.ft(sel, {'opacity': 0}, {'opacity': 0.75}, r['t'], RING_RISE, 'sine.inOut')
        tl.ft(sel, {'opacity': 0.75}, {'opacity': 0}, r['t'] + RING_RISE, RING_FALL, 'power1.in')
        for ta, va, tb, vb in runs([(p[0], [p[1], p[2]]) for p in r['path']]):
            if va != vb: tl.ft(sel, {'attr': {'cx': va[0], 'cy': va[1]}}, {'attr': {'cx': vb[0], 'cy': vb[1]}}, ta, tb - ta, 'none')
        ev(r['t'], 'sonar', f'rg-{r["kind"]}-{r["code"]}')
    css = '''.rgw { position: absolute; inset: 0; }
    .rg { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; overflow: visible; }
    .rg circle { fill: none; stroke: rgba(143,195,71,0.6); stroke-width: 2; }'''
    return cid, t0, t1, composition(cid, css, '\n'.join(body), tl)

# ---------------------------------------------------------------------------------------------------------------------
# Marcadores de capítulo
# ---------------------------------------------------------------------------------------------------------------------
CH_X, CH_Y, CH_SIZE, CH_TRACK = 72, 52, 18, 0.22
CH_IN, CH_OUT = 0.25, 0.45                     # entrada depois do início do ato; saída antes do fim

def make_chapters(T):
    cid = 'chapters'
    CH = T['chapters']
    t0 = r3(min(c['t0'] for c in CH))
    t1 = r3(max(c['t1'] for c in CH))
    tl = TL(t0)
    body = []
    for c in CH:
        n, words = c['n'], c['label'].split()
        a, z = r3(c['t0'] + CH_IN), r3(c['t1'] - CH_OUT)        # primeira palavra; início da saída
        wl = r3(mwidth(c['label'], CH_SIZE, 600, CH_TRACK, upper=True) - CH_TRACK * CH_SIZE)
        start, stop = r3(a - 0.05), r3(z + 0.4)
        spans = ' '.join(f'<span id="ch{n}-w{i}" class="ch-w">{w}</span>' for i, w in enumerate(words))
        body.append(f'''    <div id="ch{n}" class="clip ch" data-start="{r3(start - t0)}" data-duration="{r3(stop - start)}" data-track-index="0">
      <div id="ch{n}-sc" class="ch-sc"></div>
      <div class="ch-txt">{spans}</div>
      <div id="ch{n}-bar" class="ch-bar" style="width:{wl:g}px"><div id="ch{n}-fill" class="ch-fill"></div></div>
    </div>''')
        tl.ft(f'#ch{n}-sc', {'opacity': 0}, {'opacity': 1}, a - 0.2, 0.6, 'power2.out')
        for i in range(len(words)):
            tw = r3(a + WORD_IN['stagger'] * i)
            tl.ft(f'#ch{n}-w{i}', WORD_IN['from'], WORD_IN['to'], tw, WORD_IN['dur'], WORD_IN['ease'])
            ev(tw, 'chapter', f'ch{n}')
        tl.ft(f'#ch{n}-bar', {'scaleX': 0, 'opacity': 0}, {'scaleX': 1, 'opacity': 1}, a + 0.1, 0.6, 'power3.out')
        tl.ft(f'#ch{n}-fill', {'scaleX': 0}, {'scaleX': 1}, a, r3(z - a), 'none')            # progresso do ato
        # saída: desfoque e subida rápida (spec v2 §6.3)
        for i in range(len(words)):
            tl.ft(f'#ch{n}-w{i}', {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, {'opacity': 0, 'y': -12, 'filter': 'blur(6px)'}, z + 0.03 * i, 0.3, 'power2.in')
        tl.ft(f'#ch{n}-bar', {'opacity': 1}, {'opacity': 0}, z, 0.35, 'power2.in')
        tl.ft(f'#ch{n}-sc', {'opacity': 1}, {'opacity': 0}, z, 0.4, 'power2.in')
        RESERVED.append({'id': f'chapter-{n}', 't0': start, 't1': stop, 'rect': [CH_X - 16, CH_Y - 12, r3(CH_X + wl + 16), CH_Y + 46]})
    css = f'''.ch {{ position: absolute; inset: 0; }}
    .ch-sc {{ position: absolute; left: 0; top: 0; width: 980px; height: 320px; opacity: 0;   /* não alcança a linha dos pilares (y ≥ 160) */
      background: radial-gradient(ellipse 600px 150px at 40px 30px, rgba({SCRIM_V2},0.66) 0%, rgba({SCRIM_V2},0.52) 55%, rgba({SCRIM_V2},0) 100%); }}
    .ch-txt {{ position: absolute; left: {CH_X}px; top: {CH_Y}px; white-space: nowrap; color: {WHITE}; text-transform: uppercase;
      font: 600 {CH_SIZE}px/22px 'Montserrat', sans-serif; letter-spacing: {CH_TRACK}em; }}
    .ch-w {{ display: inline-block; }}
    .ch-bar {{ position: absolute; left: {CH_X}px; top: {CH_Y + 32}px; height: 2px; background: rgba(255,255,255,0.22); transform-origin: 0 50%; }}
    .ch-fill {{ position: absolute; inset: 0; background: linear-gradient(90deg, {GREEN}, {CYAN}); transform-origin: 0 50%;
      box-shadow: 0 0 8px rgba(143,195,71,0.55); }}'''
    return cid, t0, t1, composition(cid, css, '\n'.join(body), tl)
