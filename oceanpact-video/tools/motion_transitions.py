#!/usr/bin/env python3
# Transições gráficas v2 (spec v2 §6.4 itens 3 e 4; Task 18): uma composição por tipo, com uma janela (.clip) por transição
# de timeline.json › transitions. O corte 3D acontece em `cut`, com a tela 100% coberta (tools/test_transitions.cjs).
#   • tide (Maré, entre atos): as 9 ondas do símbolo OceanPact, ampliadas para cobrir a tela, sobem de baixo em camadas com
#     paralaxe. A crista de cada camada é o contorno de cima de uma faixa do símbolo e a cauda, o de baixo; o preenchimento é o
#     gradiente petróleo das camadas de mar da cartela (spec §10), com crista ciano. As de trás saem primeiro e fecham a tela
#     ~0,5 s depois de t0; as da frente vêm atrás, mais rápidas (as cristas delas ainda correm pela tela no corte), e a cena
#     seguinte aparece de baixo para cima, camada por camada, até t1 (0,75 s depois do corte);
#   • eclipse (dentro de um ato, quando o lugar muda): dois semicírculos em gradiente petróleo fecham de cima e de baixo
#     (0,2 s, power2.in), ficam fechados em volta do corte e se abrem (0,2 s, power2.out): ~0,5 s no total.
# Eventos de motion: 'tide' e 'eclipse' no corte (o pico do whoosh/swish).
import math
from collections import deque
import numpy as np
from PIL import Image
from motion_common import HF, W, H, r3, TL, composition, lanes, ev

# ---------------------------------------------------------------------------------------------------------------------
# As 9 ondas do símbolo: componentes conexos do alfa de symbol-white.png (sem as letras "Oc" que vieram no recorte), com o
# contorno de cima e o de baixo de cada uma, coluna a coluna.
# ---------------------------------------------------------------------------------------------------------------------
def symbol_waves():
    a = np.array(Image.open(HF / 'assets' / 'brand' / 'symbol-white.png').convert('RGBA'))[:, :, 3]
    h, w = a.shape
    lab = np.zeros((h, w), np.int32); comps = []
    for y in range(h):
        for x in range(w):
            if a[y, x] > 40 and not lab[y, x]:
                n = len(comps) + 1; q = deque([(x, y)]); lab[y, x] = n; pix = []
                while q:
                    cx, cy = q.popleft(); pix.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < w and 0 <= ny < h and a[ny, nx] > 40 and not lab[ny, nx]: lab[ny, nx] = n; q.append((nx, ny))
                comps.append(np.array(pix))
    big = [p for p in comps if len(p) > 1500]
    waves = [p for p in big if not (p[:, 0].min() > 340 and p[:, 1].min() > 300)]   # as letras ficam no canto de baixo à direita
    waves.sort(key=lambda p: (p[:, 1].min(), p[:, 0].min()))
    out = []
    for p in waves:
        x0, x1 = p[:, 0].min(), p[:, 0].max()
        top = np.full(x1 - x0 + 1, np.inf); bot = np.full(x1 - x0 + 1, -np.inf)
        for x, y in p:
            top[x - x0] = min(top[x - x0], y); bot[x - x0] = max(bot[x - x0], y)
        out.append({'x0': int(x0), 'x1': int(x1), 'top': top, 'bot': bot})
    return out

def smooth_samples(v, n=40, win=5):
    """n amostras igualmente espaçadas de um contorno (média móvel de `win` colunas, sem os degraus de 1 px)."""
    k = np.ones(win) / win
    vp = np.convolve(np.pad(v, win // 2, mode='edge'), k, mode='valid')
    xs = np.linspace(0, len(vp) - 1, n)
    return np.interp(xs, np.arange(len(vp)), vp)

def catmull(pts):
    """Pontos → comandos C de uma curva suave que passa por todos (Catmull-Rom uniforme convertida em Bézier)."""
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2 = pts[max(0, i - 1)], pts[i], pts[i + 1]
        p3 = pts[min(len(pts) - 1, i + 2)]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        out.append(f'C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}')
    return ' '.join(out)

def mix(c0, c1, u):
    a = [int(c0[i:i + 2], 16) for i in (1, 3, 5)]; b = [int(c1[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(x + (y - x) * u):02x}' for x, y in zip(a, b))

# gradientes verticais das 4 camadas de mar da cartela (spec §10, da de trás para a da frente), interpolados para 9 camadas
SEA = [('#0d6f86', '#02202c'), ('#0b5a73', '#021a24'), ('#094a60', '#01141c'), ('#073a4c', '#010f15')]
def sea_colors(k):
    p = k * (len(SEA) - 1); i = min(len(SEA) - 2, int(p)); u = p - i
    return mix(SEA[i][0], SEA[i + 1][0], u), mix(SEA[i][1], SEA[i + 1][1], u)

CREST = 'rgba(160,240,250,0.55)'          # crista: o traço da cartela (spec §10)
# Cada camada sobe numa só passada (sine.inOut), de logo abaixo da tela (crista em H + 12) até a cauda passar do alto. As de
# trás saem primeiro, vão mais altas e terminam 0,1 s antes (fecham a tela antes do corte); as da frente saem até 0,3 s
# depois, mais baixas e mais rápidas: no corte, seis cristas ainda correm pela tela fechada e, depois dele, as caudas passam
# de baixo para cima até t1. Dentro de cada faixa, três ecos da crista (traços finos) descem com ela, para a tela fechada
# nunca ficar lisa. Parâmetros conferidos por simulação da cobertura (cheia de t0 + 0,47 s a t0 + 0,80 s; cristas na tela no
# corte: 6) e por tools/test_transitions.cjs.
TIDE = {'x0': -240, 'w': 2640,            # largura da onda ampliada (cobre a tela e o deslize lateral)
        'crest': 650,                     # altura da maior crista na tela (px); as outras na mesma escala
        'band': (2400, 1100),             # altura da faixa (crista → cauda) da camada de trás e da da frente
        'lag': 0.3,                       # a camada da frente sai 0,3 s depois da de trás
        'early': 0.1,                     # e a de trás termina 0,1 s antes de t1
        'echo': ((240, 0.22), (560, 0.13), (940, 0.07)),   # ecos da crista dentro da faixa: (distância abaixo, opacidade)
        'drift': (60, 180)}               # deslize lateral (px) da camada de trás e da da frente durante a Maré

def make_tide(T):
    cid = 'tide'
    TRS = [x for x in T['transitions'] if x['kind'] == 'mare']
    waves = symbol_waves()
    n = len(waves)
    rng_c = max(float(np.ptp(smooth_samples(wv['top']))) for wv in waves)
    sy = TIDE['crest'] / rng_c
    t0 = r3(min(x['t0'] for x in TRS)); t1 = r3(max(x['t1'] for x in TRS))
    tl = TL(t0)
    body, defs = [], []
    lane = lanes([(x['t0'], x['t1']) for x in TRS])
    for m, x in enumerate(TRS):
        a, cut, b = x['t0'], x['cut'], x['t1']
        layers = []
        for j, wv in enumerate(waves):
            k = j / (n - 1)
            top, bot = smooth_samples(wv['top']), smooth_samples(wv['bot'])
            c = (top - top.min()) * sy                       # crista: 0 no ponto mais alto
            bt = (bot - bot.min()) * sy                      # cauda: o contorno de baixo da mesma faixa
            Hb = TIDE['band'][0] + (TIDE['band'][1] - TIDE['band'][0]) * k
            Rt = float(bt.max())
            X = np.linspace(0, TIDE['w'], len(c))
            crest = [(float(X[i]), float(c[i])) for i in range(len(c))]
            tail = [(float(X[i]), float(Hb + bt[i])) for i in range(len(c))][::-1]
            d_band = f'M{crest[0][0]:.1f} {crest[0][1]:.1f} {catmull(crest)} L{tail[0][0]:.1f} {tail[0][1]:.1f} {catmull(tail)} Z'
            d_crest = f'M{crest[0][0]:.1f} {crest[0][1]:.1f} {catmull(crest)}'
            d_tail = f'M{tail[0][0]:.1f} {tail[0][1]:.1f} {catmull(tail)}'
            echoes = ''.join(f'<path class="td-echo" style="opacity:{o}" transform="translate(0 {dy})" d="{d_crest}"/>' for dy, o in TIDE['echo'] if dy + float(c.max()) < Hb - 120)
            ctop, cbot = sea_colors(k)
            gid = f'td{m}-g{j}'
            hh = math.ceil(Hb + Rt + 8)
            # corpo em petróleo: claro na crista, petróleo profundo embaixo (nunca preto: a tela fechada continua mar)
            layers.append(f'''        <svg id="td{m}-l{j}" class="td-l" data-layout-ignore viewBox="0 -4 {TIDE['w']} {hh}" style="left:{TIDE['x0']}px;top:-4px;width:{TIDE['w']}px;height:{hh}px" xmlns="http://www.w3.org/2000/svg">
          <defs><linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="{round(Hb)}"><stop offset="0" stop-color="{ctop}"/><stop offset="{r3(min(0.9, 700 / Hb))}" stop-color="{mix(ctop, cbot, 0.38)}"/><stop offset="1" stop-color="{mix(ctop, cbot, 0.62)}"/></linearGradient></defs>
          <path d="{d_band}" fill="url(#{gid})"/>{echoes}
          <path class="td-glow" d="{d_crest}"/><path class="td-crest" d="{d_crest}"/><path class="td-tail" d="{d_tail}"/>
        </svg>''')
            sj, ej = a + TIDE['lag'] * k, b - TIDE['early'] * (1 - k)
            A, B = H + 12, -(Hb + Rt + 20)
            sel = f'#td{m}-l{j}'
            tl.ft(sel, {'y': A}, {'y': r3(B)}, sj, ej - sj, 'sine.inOut')
            dx = TIDE['drift'][0] + (TIDE['drift'][1] - TIDE['drift'][0]) * k
            tl.ft(sel + ' path', {'x': 0}, {'x': r3(-dx)}, a, b - a, 'none')
        body.append(f'''    <div id="td-{m}" class="clip td" data-start="{r3(a - t0)}" data-duration="{r3(b - a)}" data-track-index="{lane[m]}" data-layout-allow-overflow>
{chr(10).join(layers)}
    </div>''')
        ev(cut, 'tide', x['id'])
    css = f'''.td {{ position: absolute; inset: 0; overflow: hidden; }}
    .td-l {{ position: absolute; overflow: visible; will-change: transform; }}
    .td-crest {{ fill: none; stroke: {CREST}; stroke-width: 2; stroke-linecap: round; }}
    .td-glow {{ fill: none; stroke: rgba(63,208,224,0.16); stroke-width: 10; stroke-linecap: round; }}
    .td-tail {{ fill: none; stroke: rgba(160,240,250,0.3); stroke-width: 1.5; stroke-linecap: round; }}
    .td-echo {{ fill: none; stroke: rgb(160,240,250); stroke-width: 1.5; stroke-linecap: round; }}'''
    return cid, t0, t1, composition(cid, css, '\n'.join(body), tl, fonts='')

# ---------------------------------------------------------------------------------------------------------------------
# Eclipse: dois semicírculos (raio 1400 px, maior que a meia-diagonal da tela) com o arco virado para o centro. Fechados,
# o de cima tem o centro em y = −400 e o de baixo em y = 1480: os arcos se cruzam e cobrem a tela inteira (na borda
# esquerda/direita, o de cima desce até 619 px e o de baixo sobe até 461 px).
# ---------------------------------------------------------------------------------------------------------------------
ECL = {'R': 1400, 'closed': -400, 'open': -1420, 'close': 0.2, 'hold': 0.05}

def make_eclipse(T):
    cid = 'eclipse'
    TRS = [x for x in T['transitions'] if x['kind'] == 'eclipse']
    R = ECL['R']
    t0 = r3(min(x['t0'] for x in TRS)); t1 = r3(max(x['t1'] for x in TRS))
    tl = TL(t0)
    lane = lanes([(x['t0'], x['t1']) for x in TRS])
    body = []
    for m, x in enumerate(TRS):
        a, cut, b = x['t0'], x['cut'], x['t1']
        # o de cima: semicírculo com o diâmetro em cima (fora da tela) e o arco para baixo; o de baixo, espelhado
        top = (f'<svg id="ec{m}-t" class="ec-h" data-layout-ignore viewBox="0 0 {2 * R} {R}" style="left:{960 - R}px;top:0;width:{2 * R}px;height:{R}px" xmlns="http://www.w3.org/2000/svg">'
               f'<defs><linearGradient id="ec{m}-gt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00222F"/><stop offset="0.72" stop-color="#01425C"/><stop offset="1" stop-color="#0b5a73"/></linearGradient></defs>'
               f'<path d="M0 0 A{R} {R} 0 0 0 {2 * R} 0 Z" fill="url(#ec{m}-gt)"/><path class="ec-rim" d="M0 0 A{R} {R} 0 0 0 {2 * R} 0"/></svg>')
        bot = (f'<svg id="ec{m}-b" class="ec-h" data-layout-ignore viewBox="0 0 {2 * R} {R}" style="left:{960 - R}px;top:0;width:{2 * R}px;height:{R}px" xmlns="http://www.w3.org/2000/svg">'
               f'<defs><linearGradient id="ec{m}-gb" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#010f15"/><stop offset="0.7" stop-color="#073a4c"/><stop offset="1" stop-color="#01425C"/></linearGradient></defs>'
               f'<path d="M0 {R} A{R} {R} 0 0 1 {2 * R} {R} Z" fill="url(#ec{m}-gb)"/><path class="ec-rim" d="M0 {R} A{R} {R} 0 0 1 {2 * R} {R}"/></svg>')
        body.append(f'''    <div id="ec-{m}" class="clip ec" data-start="{r3(a - t0)}" data-duration="{r3(b - a)}" data-track-index="{lane[m]}" data-layout-allow-overflow>
      {top}
      {bot}
    </div>''')
        # y do topo de cada svg: o de cima tem o diâmetro (o centro do círculo) na borda de cima do svg; o de baixo, na de baixo
        yt = lambda yc: r3(yc)                       # centro do de cima → topo do svg
        yb = lambda yc: r3(H - yc - R)               # centro do de baixo espelhado (H − yc) → topo do svg
        c0, c1 = cut - ECL['hold'], cut + ECL['hold']
        tl.ft(f'#ec{m}-t', {'y': yt(ECL['open'])}, {'y': yt(ECL['closed'])}, c0 - ECL['close'], ECL['close'], 'power2.in')
        tl.ft(f'#ec{m}-b', {'y': yb(ECL['open'])}, {'y': yb(ECL['closed'])}, c0 - ECL['close'], ECL['close'], 'power2.in')
        tl.ft(f'#ec{m}-t', {'y': yt(ECL['closed'])}, {'y': yt(ECL['open'])}, c1, ECL['close'], 'power2.out')
        tl.ft(f'#ec{m}-b', {'y': yb(ECL['closed'])}, {'y': yb(ECL['open'])}, c1, ECL['close'], 'power2.out')
        ev(cut, 'eclipse', x['id'])
    css = '''.ec { position: absolute; inset: 0; overflow: hidden; }
    .ec-h { position: absolute; overflow: visible; will-change: transform; }
    .ec-rim { fill: none; stroke: rgba(63,208,224,0.55); stroke-width: 2; }'''
    return cid, t0, t1, composition(cid, css, '\n'.join(body), tl, fonts='')
