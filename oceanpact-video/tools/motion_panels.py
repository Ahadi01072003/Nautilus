#!/usr/bin/env python3
# Motion II (spec v2 §6.3, §6.4 item 6 e §7; Task 18): frases-tese, abertura, painéis vivos, dossiê e pilares, como
# composições HyperFrames. Chamado por tools/make_overlays.py, que monta as composições na raiz e grava timeline.json.
#   • phrases — as 6 frases do roteiro (Montserrat 600 de 56 px, branco): cada palavra entra com a curva da cartela
#     (opacidade 0→1, y 22→0, desfoque 6→0, 0,45 s power3.out, 0,06 s entre palavras) e a palavra-chave (lima #c6f25a, 800,
#     brilho lima) assenta com escala 0,9→1 em back.out(3) 0,3 s depois das outras; saída com desfoque e subida rápida;
#   • open — 0–3 s: preto; um ponto de luz no centro, o ping de sonar e um anel ciano que se abre do centro e revela o mar
#     profundo do 3D por dentro dele (máscara circular que cresce junto com o anel);
#   • panels — 7 painéis vivos que se desenham em sincronia com a ação 3D (instantes de timeline.json › sync, exportados de
#     director.js e choreo.js por tools/export_timeline.mjs): detector de gás com 4 checks (6.2), manifesto de resíduos (3.3),
#     seletor VT · LP · PM · UT com o A-scan e o portão (5.1), curva da célula de carga até a linha de prova (5.2), gráfico
#     instrumento × padrão com 5 pontos (5.3), passo a passo da salvatagem (5.4) e a barra da janela de atracação com os 12
#     ícones encaixando nos tempos dos anéis do clímax. Nenhum mostra número: só palavras, checks, curvas e símbolos;
#   • dossier — 2:08,5–2:12: seis cartões de evidência (relatório, certificado, laudo de END, calibração, registro
#     fotográfico, aceite do cliente) entram inclinados em perspectiva, recebem um carimbo de check e se empilham numa pasta
#     que fecha com o nome do navio e o símbolo OceanPact. Os cartões são ícones e linhas de documento, sem rótulos (no
#     máximo 7 palavras na tela com a frase e a pasta);
#   • pillars — os quatro pilares palavra a palavra sobre o céu do entardecer, com pontos verdes entre eles.
# Painéis e dossiê ficam em posições fixas, registradas em timeline.json › panels e nas áreas reservadas (os cartões de
# serviço desviam delas). Cada animação registra motionEvents para o áudio.
import math
from motion_common import (TL, composition, lanes, r3, ev, rel, js, TITLES, RESERVED, WORD_IN, mwidth, W, H,
                           PETROLEO, DEEP, GREEN, CYAN, LIME, WHITE, ICE, SCRIM_V2)
from motion_cards import ICONS

PANELS = []   # timeline.json › panels: { id, kind, code, t0, t1, rect } (gravado por make_overlays.main)

def keep_out(pid, kind, code, t0, t1, rect):
    PANELS.append({'id': pid, 'kind': kind, 'code': code, 't0': r3(t0), 't1': r3(t1), 'rect': [r3(v) for v in rect]})
    RESERVED.append({'id': f'panel-{kind}', 't0': r3(t0), 't1': r3(t1), 'rect': [r3(v) for v in rect]})

# =====================================================================================================================
# Frases-tese
# =====================================================================================================================
PH_SIZE, PH_LH, PH_W = 56, 66, 600
WD, ST = WORD_IN['dur'], WORD_IN['stagger']            # 0,45 s por palavra, 0,06 s entre palavras (spec v2 §6.3)
XD, XS = 0.28, 0.03                                    # saída: desfoque e subida rápida
GAP = 0.12                                             # entre duas partes da mesma frase
KW_DELAY, KW_DUR = 0.3, 0.45                           # a palavra-chave assenta 0,3 s depois das outras
PHRASES = {   # beat → janela ((beat, dt), (beat, dt)), centro vertical e escurecimento; o texto entra quando o plano assenta
    'under-open': {'win': (('under-open', 0.3), ('surface', -0.4)), 'cy': 520, 'scrim': 'center'},
    'dock': {'win': (('dock', 1.0), ('dock', 7.4)), 'cy': 870, 'scrim': 'bottom'},
    'boom': {'win': (('boom', 1.5), ('boom', 8.5)), 'cy': 870, 'scrim': 'bottom'},
    'section': {'win': (('section', 0.15), ('s1.1', 0.2)), 'cy': 905, 'scrim': 'bottom'},
    'climax': {'win': (('climax', 3.0), ('climax', 7.84)), 'cy': 905, 'scrim': 'bottom'},
    'dossier': {'win': (('dossier', 0.2), ('undock', 0.15)), 'cy': 905, 'scrim': 'bottom'},
}

def parse(text):
    """'Cada dia parado / é um dia *fora* de operação.' → partes (sequenciais) de palavras [{w, em}]."""
    return [[{'w': tok.replace('*', ''), 'em': tok.startswith('*')} for tok in part.replace(' · ', ' ').split()] for part in text.split(' / ')]

def line_width(words, size=PH_SIZE):
    sp = mwidth(' ', size, PH_W)
    return sum(mwidth(w['w'], size, 800 if w['em'] else PH_W) for w in words) + sp * (len(words) - 1)

def schedule(parts, a, b):
    """Entrada, leitura (0,5 s + 0,3 s por palavra, escalada para caber na janela) e saída de cada parte."""
    n = [len(p) for p in parts]
    entry = [max((k - 1) * ST + WD, KW_DELAY + KW_DUR if any(w['em'] for w in p) else 0) for k, p in zip(n, parts)]
    exitd = [(k - 1) * XS + XD for k in n]
    need = [0.5 + 0.3 * k for k in n]
    scale = (b - a - sum(entry) - sum(exitd) - GAP * (len(parts) - 1)) / sum(need)
    t, out = a, []
    for p, e, x, h in zip(parts, entry, exitd, need):
        words = [{'w': w['w'], 'em': w['em'], 't': r3(t + i * ST)} for i, w in enumerate(p)]
        t_exit = t + e + h * scale
        out.append({'words': words, 't_in': r3(t), 't_exit': r3(t_exit), 't_out': r3(t_exit + x)})
        t = t_exit + x + GAP
    return out

def make_phrases(T):
    cid = 'phrases'
    beats = {b['id']: b for b in T['beats']}
    items = []
    for bid, P in PHRASES.items():
        a, b = (rel(*w) for w in P['win'])
        parts = parse(beats[bid]['text'])
        for k, (part, s) in enumerate(zip(parts, schedule(parts, a, b))):
            items.append((bid, k, len(parts), P, s))
    t0 = r3(min(s['t_in'] for *_, s in items) - 0.1)
    t1 = r3(max(s['t_out'] for *_, s in items) + 0.05)
    tl = TL(t0)
    lane = lanes([(s['t_in'], s['t_out'] + 0.04) for *_, s in items])
    body = []
    for i, (bid, k, nparts, P, s) in enumerate(items):
        tid = bid if nparts == 1 else f'{bid}-{k + 1}'
        pid = f'ph-{tid}'
        words = s['words']
        wl = line_width(words)
        top = P['cy'] - PH_LH / 2
        rect = [r3(960 - wl / 2 - 28), r3(top - 16), r3(960 + wl / 2 + 28), r3(top + PH_LH + 16)]
        spans = []
        for j, w in enumerate(words):
            sp = f'<span id="{pid}-w{j}" class="w{" em" if w["em"] else ""}">{w["w"]}</span>'
            spans.append(f'<span id="{pid}-k" class="kw">{sp}</span>' if w['em'] else sp)
        if P['scrim'] == 'center':
            ww, hh = rect[2] - rect[0] + 520, rect[3] - rect[1] + 340
            scrim = (f'<div id="{pid}-sc" class="scrim" style="background: radial-gradient(ellipse {ww / 2:.0f}px {hh / 2:.0f}px at 960px {P["cy"]}px, '
                     f'rgba({SCRIM_V2},0.5) 0%, rgba({SCRIM_V2},0.28) 45%, rgba({SCRIM_V2},0) 100%)"></div>')
        else:
            scrim = f'<div id="{pid}-sc" class="scrim scrim-{P["scrim"]}"></div>'
        body.append(f'''    <div id="{pid}" class="clip ph" data-start="{r3(s['t_in'] - t0)}" data-duration="{r3(s['t_out'] - s['t_in'] + 0.04)}" data-track-index="{lane[i]}">
      {scrim}
      <div class="ph-txt" style="top:{top:.1f}px"><span class="ph-line">{' '.join(spans)}</span></div>
    </div>''')
        tl.ft(f'#{pid}-sc', {'opacity': 0}, {'opacity': 1}, s['t_in'], 0.5, 'power2.out')
        tl.ft(f'#{pid}-sc', {'opacity': 1}, {'opacity': 0}, s['t_exit'], s['t_out'] - s['t_exit'], 'power2.in')
        for j, w in enumerate(words):
            tl.ft(f'#{pid}-w{j}', WORD_IN['from'], WORD_IN['to'], w['t'], WD, WORD_IN['ease'])
            ev(w['t'], 'word', tid)
        if any(w['em'] for w in words):
            tk = r3(s['t_in'] + KW_DELAY)
            tl.ft(f'#{pid}-k', {'scale': 0.9}, {'scale': 1}, tk, KW_DUR, 'back.out(3)')
            ev(tk, 'keyword', tid)
        for j in range(len(words)):     # saída: desfoque e subida rápida (spec v2 §6.3)
            tl.ft(f'#{pid}-w{j}', {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, {'opacity': 0, 'y': -18, 'filter': 'blur(6px)'}, s['t_exit'] + j * XS, XD, 'power2.in')
        ev(s['t_exit'], 'word-out', tid)
        TITLES.append({'id': tid, 'beat': bid, 'file': f'compositions/{cid}.html', 'words': words, 'word_dur': WD,
                       't_in': s['t_in'], 't_out': s['t_out'], 'rect': rect})
        RESERVED.append({'id': tid, 't0': s['t_in'], 't1': s['t_out'], 'rect': rect})
    css = f'''.ph {{ position: absolute; inset: 0; }}
    .ph-txt {{ position: absolute; left: 0; width: {W}px; text-align: center; color: {WHITE}; font: {PH_W} {PH_SIZE}px/{PH_LH}px 'Montserrat', sans-serif;
      letter-spacing: -0.01em; text-shadow: 0 2px 22px rgba({SCRIM_V2},0.4); }}
    .ph-line {{ display: block; white-space: nowrap; }}
    .w, .kw {{ display: inline-block; }}
    .kw {{ transform-origin: 50% 70%; }}
    .em {{ color: {LIME}; font-weight: 800; text-shadow: 0 0 22px rgba(198,242,90,0.45); }}
    .scrim {{ position: absolute; inset: 0; opacity: 0; }}
    .scrim-bottom {{ background: linear-gradient(to top, rgba({SCRIM_V2},0.74) 0%, rgba({SCRIM_V2},0.5) 20%, rgba({SCRIM_V2},0) 50%); }}'''
    return cid, t0, t1, composition(cid, css, '\n'.join(body), tl)

# =====================================================================================================================
# Abertura (0–3 s): preto → ponto de luz → ping → anel ciano que se abre do centro e revela o 3D por dentro dele
# =====================================================================================================================
OPEN = {'dot': 0.45, 'ping': 1.1, 'R': 1260, 'echo': 0.22}

def make_open(T):
    cid = 'open'
    U = rel('under-open')
    t0, t1 = 0.0, r3(U + 0.1)
    ping = rel('sonar', OPEN['ping'])
    grow = r3(U - ping - 0.05)                     # o anel passa das bordas da tela antes de under-open
    R = OPEN['R']
    tl = TL(t0)
    # ponto de luz no centro (a fonte do ping): acende devagar e explode no ping
    tl.ft('#op-dot', {'opacity': 0, 'scale': 0.4}, {'opacity': 1, 'scale': 1}, rel('sonar', OPEN['dot']), ping - rel('sonar', OPEN['dot']), 'sine.inOut')
    tl.ft('#op-dot', {'opacity': 1, 'scale': 1}, {'opacity': 0, 'scale': 2.4}, ping, 0.6, 'power2.out')
    # máscara: o preto tem um furo circular de borda macia que cresce junto com o anel
    tl.ft('#op-hole', {'attr': {'r': 0}}, {'attr': {'r': R}}, ping, grow, 'power2.out')
    # anel ciano e o eco 0,22 s depois
    for sel, at, peak in (('#op-ring', ping, 1.0), ('#op-echo', ping + OPEN['echo'], 0.45)):
        d = r3(ping + grow - at)                   # o eco sai depois e chega às bordas junto com o anel
        tl.ft(sel, {'attr': {'r': 0}}, {'attr': {'r': R}}, at, d, 'power2.out')
        tl.ft(sel, {'opacity': 0}, {'opacity': peak}, at, 0.15, 'power1.out')
        tl.ft(sel, {'opacity': peak}, {'opacity': 0}, at + 0.15, d - 0.15, 'power1.in')
    tl.ft('#op-glow', {'attr': {'r': 0}}, {'attr': {'r': R}}, ping, grow, 'power2.out')
    tl.ft('#op-glow', {'opacity': 0}, {'opacity': 0.8}, ping, 0.15, 'power1.out')
    tl.ft('#op-glow', {'opacity': 0.8}, {'opacity': 0}, ping + 0.15, grow - 0.15, 'power1.in')
    ev(ping, 'ping', cid)
    ev(r3(ping + 0.45), 'reveal', cid)            # o pico do whoosh: o furo já mostra a maior parte da tela
    css = f'''#op-v {{ position: absolute; inset: 0; }}
    #op-svg {{ position: absolute; left: 0; top: 0; width: {W}px; height: {H}px; overflow: visible; }}
    #op-ring {{ fill: none; stroke: {CYAN}; stroke-width: 2; }}
    #op-echo {{ fill: none; stroke: {CYAN}; stroke-width: 1.5; }}
    #op-glow {{ fill: none; stroke: rgba(63,208,224,0.22); stroke-width: 14; }}
    #op-dot {{ position: absolute; left: {960 - 40}px; top: {540 - 40}px; width: 80px; height: 80px; border-radius: 50%;
      background: radial-gradient(circle, rgba(220,250,255,0.95) 0%, rgba(63,208,224,0.55) 18%, rgba(63,208,224,0.12) 45%, rgba(63,208,224,0) 70%); }}'''
    body = f'''    <div id="op-v" class="clip" data-start="0" data-duration="{t1}" data-track-index="0" data-layout-allow-overflow>
      <svg id="op-svg" data-layout-ignore viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="op-hg"><stop offset="0" stop-color="#000"/><stop offset="0.86" stop-color="#000"/><stop offset="1" stop-color="#fff"/></radialGradient>
          <mask id="op-m" maskUnits="userSpaceOnUse" x="0" y="0" width="{W}" height="{H}"><rect width="{W}" height="{H}" fill="#fff"/><circle id="op-hole" cx="960" cy="540" r="0" fill="url(#op-hg)"/></mask>
        </defs>
        <rect id="op-black" width="{W}" height="{H}" fill="#000" mask="url(#op-m)"/>
        <circle id="op-glow" cx="960" cy="540" r="0" style="opacity:0"/>
        <circle id="op-echo" cx="960" cy="540" r="0" style="opacity:0"/>
        <circle id="op-ring" cx="960" cy="540" r="0" style="opacity:0"/>
      </svg>
      <div id="op-dot" style="opacity:0"></div>
    </div>'''
    return cid, t0, t1, composition(cid, css, body, tl, fonts='')

# =====================================================================================================================
# Painéis vivos
# =====================================================================================================================
PANEL_IN, PANEL_OUT = 0.5, 0.4
RECT = {   # [x0, y0, x1, y1] na tela; longe do cartão do serviço (esquerda) e do assunto 3D
    'manifest': [1420, 744, 1830, 1030],          # abaixo das lixeiras da direita (o saco cai na de plástico, à esquerda)
    'gas': [1430, 380, 1830, 642],
    'ascan': [1330, 330, 1830, 648],
    'load': [1390, 360, 1830, 636],
    'calib': [1410, 340, 1830, 640],
    'salvage': [1470, 330, 1830, 630],
    'berth': [460, 690, 1460, 794],
}

def check_svg(cid, x, y, r=13):
    return (f'<g transform="translate({x} {y})"><circle id="{cid}-h" class="ck-h" r="{r}" style="opacity:0"/><circle class="ck-r" r="{r}"/>'
            f'<circle id="{cid}-f" class="ck-f" r="{r}" style="opacity:0"/>'
            f'<path id="{cid}-p" class="ck-p" d="M{-0.46 * r:.1f} {0.04 * r:.1f}l{0.31 * r:.1f} {0.31 * r:.1f} {0.62 * r:.1f} {-0.69 * r:.1f}" stroke-dasharray="{1.38 * r:.1f}" stroke-dashoffset="{1.38 * r:.1f}"/></g>')

def check_anim(tl, cid, t, r=13):
    tl.ft(f'#{cid}-f', {'opacity': 0}, {'opacity': 1}, t, 0.22, 'power2.out')
    tl.ft(f'#{cid}-p', {'strokeDashoffset': r3(1.38 * r)}, {'strokeDashoffset': 0}, t + 0.04, 0.3, 'power2.out')
    tl.ft(f'#{cid}-h', {'attr': {'r': r}, 'opacity': 0.7}, {'attr': {'r': r * 2.1}, 'opacity': 0}, t, 0.5, 'power2.out')

def panel_box(pid, kind, code, rect, a, b, out, t0, inner, extra=''):
    """O painel na tela: .clip na janela [a, b + saída] (a faixa do Studio entra depois, em make_panels) e o vidro dentro."""
    x0, y0, x1, y1 = rect
    return f'''    <div id="{pid}" class="clip pn" data-kind="{kind}" data-code="{code}" data-start="{r3(a - t0)}" data-duration="{r3(b - a + out + 0.05)}" data-track-index="{{LANE}}" style="left:{x0}px;top:{y0}px;width:{x1 - x0}px;height:{y1 - y0}px">
      <div id="{pid}-b" class="pn-b"{extra}>
{inner}
      </div>
    </div>'''

def panel_io(tl, pid, a, b, out=PANEL_OUT):
    """Entrada (desfoque → nítido, subindo) e saída (desfoque e subida rápida) do vidro: sempre as primeiras animações dele."""
    tl.ft(f'#{pid}-b', {'opacity': 0, 'y': 24, 'scale': 0.96, 'filter': 'blur(8px)'}, {'opacity': 1, 'y': 0, 'scale': 1, 'filter': 'blur(0px)'}, a, PANEL_IN, 'power3.out')
    tl.ft(f'#{pid}-b', {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, {'opacity': 0, 'y': -16, 'filter': 'blur(6px)'}, b, out, 'power2.in')
    ev(a, 'panel', pid); ev(b, 'panel-out', pid)

RECEDE, PAD = 0.6, 8     # recuo do cartão e folga das áreas reservadas (hud.js › CARD.recede e chooseSlots)
def card_window(TR, code, rect):
    """Janela do painel: do cartão do serviço (entra 0,15 s depois dele) até o recuo dele. Se o cartão anterior ainda recua numa
    caixa que cruza a do painel, o painel espera ele sair (assim os cartões não precisam mudar de lugar por causa do painel);
    o mesmo com o painel anterior no mesmo lugar."""
    c = TR['cardTimes'][code]
    a = r3(c['tin'] + 0.15)
    x0, y0, x1, y1 = rect
    for k, o in TR['cardTimes'].items():
        L = (TR.get('cards') or {}).get(k) or []
        if k == code or not L: continue
        b0, b1, b2, b3 = L[0]['box']
        if o['tin'] <= a <= o['tout'] + RECEDE + 1e-6 and min(x1, b2 + PAD) > max(x0, b0 - PAD) and min(y1, b3 + PAD) > max(y0, b1 - PAD):
            a = r3(o['tout'] + RECEDE + 0.05)
    for p in PANELS:     # e um painel no mesmo lugar (montados em ordem de tempo) sai antes de o seguinte entrar
        q = p['rect']
        if p['t0'] <= a < p['t1'] and min(x1, q[2]) > max(x0, q[0]) and min(y1, q[3]) > max(y0, q[1]):
            a = p['t1']
    return a, r3(c['tout'])

# ---- 6.2 detector de gás: quatro gases, cada barra assenta na faixa segura e o check acende com a lâmpada do 3D ----
GASES = ['Oxigênio', 'Inflamáveis', 'Sulfídrico', 'Monóxido']
def panel_gas(tl, S, TR, t0):
    pid, rect = 'pn-gas', RECT['gas']
    a, b = card_window(TR, '6.2', rect)
    panel_io(tl, pid, a, b)
    rows_t, rows_s = [], []
    for i, (g, c) in enumerate(zip(GASES, S['gas'])):
        y = 46 + i * 56
        rows_t.append(f'        <div class="pn-t" style="left:24px;top:{y - 13}px">{g}</div>')
        rows_s.append(f'<rect class="gs-tr" x="196" y="{y - 3}" width="96" height="6" rx="3"/><rect class="gs-band" x="250" y="{y - 6}" width="34" height="12" rx="3"/>'
                      f'<rect id="{pid}-f{i}" class="gs-fill" x="196" y="{y - 3}" width="70" height="6" rx="3" style="transform-origin:196px {y}px"/>'
                      + check_svg(f'{pid}-k{i}', 346, y))
        tl.ft(f'#{pid}-f{i}', {'scaleX': 0}, {'scaleX': 1}, c - 0.45, 0.45, 'power2.out')
        check_anim(tl, f'{pid}-k{i}', c)
        ev(c, 'check', f'{pid}-{i}')
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    inner = (f'        <svg class="pn-svg" data-layout-ignore viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">{"".join(rows_s)}</svg>\n'
             + '\n'.join(rows_t))
    keep_out(pid, 'gas', '6.2', a, b + PANEL_OUT, rect)
    return a, b, PANEL_OUT, panel_box(pid, 'gas', '6.2', rect, a, b, PANEL_OUT, t0, inner)

# ---- 3.3 manifesto de resíduos: as linhas se conferem a partir do saco que cai na lixeira, e o manifesto fecha com check ----
WASTE = ['Plástico', 'Papel', 'Metal', 'Orgânico']
def panel_manifest(tl, S, TR, t0):
    pid, rect = 'pn-mf', RECT['manifest']
    a, b = card_window(TR, '3.3', rect)
    panel_io(tl, pid, a, b)
    land = S['waste']['land']
    ticks = [r3(land + 0.3 * i) for i in range(len(WASTE))]
    done = r3(ticks[-1] + 0.4)
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    txt, svg = [f'        <div class="pn-t pn-hd" style="left:76px;top:24px">Manifesto</div>'], []
    svg.append(f'<path class="pn-ico" transform="translate(24 16) scale(0.9)" d="{ICONS["4.4"]}"/>')
    for i, (lab, tk) in enumerate(zip(WASTE, ticks)):
        y = 98 + i * 44
        txt.append(f'        <div class="pn-t" style="left:24px;top:{y - 13}px">{lab}</div>')
        svg.append(f'<line class="mf-dots" x1="{36 + mwidth(lab, 22, 600):.0f}" y1="{y + 6}" x2="{w - 76}" y2="{y + 6}"/>'
                   f'<rect class="mf-box" x="{w - 60}" y="{y - 13}" width="26" height="26" rx="5"/>'
                   f'<rect id="{pid}-b{i}" class="mf-on" x="{w - 60}" y="{y - 13}" width="26" height="26" rx="5" style="opacity:0"/>'
                   f'<path id="{pid}-c{i}" class="ck-p" d="M{w - 53} {y}l4.5 4.5 9-10" stroke-dasharray="20" stroke-dashoffset="20"/>')
        tl.ft(f'#{pid}-b{i}', {'opacity': 0}, {'opacity': 1}, tk, 0.2, 'power2.out')
        tl.ft(f'#{pid}-c{i}', {'strokeDashoffset': 20}, {'strokeDashoffset': 0}, tk + 0.03, 0.28, 'power2.out')
        ev(tk, 'slot', f'{pid}-{i}')
    svg.append(f'<rect class="mf-tr" x="24" y="{h - 26}" width="{w - 48}" height="4" rx="2"/>'
               f'<rect id="{pid}-pr" class="mf-pr" x="24" y="{h - 26}" width="{w - 48}" height="4" rx="2" style="transform-origin:24px {h - 24}px"/>'
               + check_svg(f'{pid}-ok', w - 44, 42, 15))
    tl.ft(f'#{pid}-pr', {'scaleX': 0}, {'scaleX': 1}, ticks[0], done - ticks[0], 'power1.inOut')
    check_anim(tl, f'{pid}-ok', done, 15)
    ev(done, 'check', pid)
    inner = (f'        <svg class="pn-svg" data-layout-ignore viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">{"".join(svg)}</svg>\n'
             + '\n'.join(txt))
    keep_out(pid, 'manifest', '3.3', a, b + PANEL_OUT, rect)
    return a, b, PANEL_OUT, panel_box(pid, 'manifest', '3.3', rect, a, b, PANEL_OUT, t0, inner)

# ---- 5.1 seletor VT · LP · PM · UT e o A-scan com portão ----
def ascan_path(x0, x1, base, step=3):
    pts = []
    for x in range(x0, x1 + 1, step):
        u = x - x0
        amp = 150 * math.exp(-((u - 22) / 6) ** 2) + 40 * math.exp(-((u - 34) / 5) ** 2)       # pulso inicial e o toque
        amp += 105 * math.exp(-((u - 410) / 5) ** 2)                                         # eco de fundo
        amp += 3 + 3.5 * abs(math.sin(u * 0.37) * math.sin(u * 0.11 + 1.0))                  # grama (ruído)
        pts.append(f'{x} {base - amp:.1f}')
    return 'M' + ' L'.join(pts)

def panel_ascan(tl, S, TR, t0):
    pid, rect = 'pn-as', RECT['ascan']
    a, b = card_window(TR, '5.1', rect)
    panel_io(tl, pid, a, b)
    M, UT = S['ndt']['methods'], S['ndt']['ut']
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    CW, SW = 70, 26
    cx0 = (w - (4 * CW + 3 * SW)) / 2
    chip_x = [cx0 + k * (CW + SW) for k in range(4)]
    txt, svg = [], []
    for k, m in enumerate(M):
        txt.append(f'        <div id="{pid}-m{k}" class="pn-t as-chip" style="left:{chip_x[k]:.0f}px;top:22px;width:{CW}px">{m["key"]}</div>')
        if k < 3: txt.append(f'        <div class="pn-t as-sep" style="left:{chip_x[k] + CW:.0f}px;top:22px;width:{SW}px">·</div>')
        svg.append(check_svg(f'{pid}-k{k}', round(chip_x[k] + CW - 4), 20, 9))
    # pílula do método ativo: anda para o método seguinte no instante em que ele começa no 3D
    pill_x = lambda k: r3(chip_x[k] - 2)
    act0 = max(k for k, m in enumerate(M) if m['t0'] <= a)
    svg.insert(0, f'<rect id="{pid}-pill" class="as-pill" x="{pill_x(act0)}" y="16" width="{CW + 4}" height="38" rx="10"/>')
    for k in range(act0 + 1, 4):
        tl.ft(f'#{pid}-pill', {'attr': {'x': pill_x(k - 1)}}, {'attr': {'x': pill_x(k)}}, M[k]['t0'], 0.3, 'power3.inOut')
        ev(M[k]['t0'], 'slot', f'{pid}-{M[k]["key"]}')
    for k, m in enumerate(M):
        tk = r3(max(m['result'], a + 0.25))
        check_anim(tl, f'{pid}-k{k}', tk, 9)
        ev(tk, 'check', f'{pid}-{m["key"]}')
    # tela do A-scan: abre quando o UT começa; o traço se desenha na varredura e o eco do defeito sobe dentro do portão
    sx0, sy0, sx1, sy1 = 24, 78, w - 24, h - 22
    base = sy1 - 20
    grid = ''.join(f'<line class="as-grid" x1="{sx0 + (sx1 - sx0) * i / 5:.0f}" y1="{sy0}" x2="{sx0 + (sx1 - sx0) * i / 5:.0f}" y2="{sy1}"/>' for i in range(1, 5))
    grid += ''.join(f'<line class="as-grid" x1="{sx0}" y1="{sy0 + (sy1 - sy0) * i / 4:.0f}" x2="{sx1}" y2="{sy0 + (sy1 - sy0) * i / 4:.0f}"/>' for i in range(1, 4))
    gx0, gx1, thr = sx0 + 212, sx0 + 306, base - 70
    ex = sx0 + 258
    echo = 'M' + ' L'.join(f'{x} {base - 125 * math.exp(-((x - ex) / 5) ** 2):.1f}' for x in range(ex - 18, ex + 19, 2))
    scan0, scan1 = UT['scan']
    flaw = r3(scan0 + (scan1 - scan0) * UT['flaw'][0])
    peak = r3(scan0 + (scan1 - scan0) * (UT['flaw'][0] + UT['flaw'][1]) / 2)
    svg.append(f'<rect class="as-scr" x="{sx0}" y="{sy0}" width="{sx1 - sx0}" height="{sy1 - sy0}" rx="8"/>{grid}'
               f'<line class="as-base" x1="{sx0 + 6}" y1="{base}" x2="{sx1 - 6}" y2="{base}"/>'
               f'<clipPath id="{pid}-cl"><rect id="{pid}-cr" x="{sx0}" y="{sy0}" width="0" height="{sy1 - sy0}"/></clipPath>'
               f'<g clip-path="url(#{pid}-cl)"><path class="as-trace" d="{ascan_path(sx0 + 6, sx1 - 6, base)}"/></g>'
               f'<g id="{pid}-echo"><path class="as-trace" d="{echo}"/></g>'
               f'<path class="as-gate" d="M{gx0} {thr + 8}V{thr}H{gx1}V{thr + 8}"/>'
               f'<path id="{pid}-gate" class="as-gate-on" d="M{gx0} {thr + 8}V{thr}H{gx1}V{thr + 8}" style="opacity:0"/>')
    tl.ft(f'#{pid}-cr', {'attr': {'width': 0}}, {'attr': {'width': sx1 - sx0}}, scan0, 0.45, 'power1.inOut')
    ev(scan0, 'trace', pid)
    tl.ft(f'#{pid}-echo', {'scaleY': 0, 'transformOrigin': '50% 100%'}, {'scaleY': 1, 'transformOrigin': '50% 100%'}, flaw, r3(peak - flaw), 'power2.out')
    tl.ft(f'#{pid}-gate', {'opacity': 0}, {'opacity': 1}, r3(flaw + 0.06), 0.2, 'power2.out')
    # a tela fica recolhida até o UT começar (o painel mostra só o seletor) e se abre para baixo
    tl.ft(f'#{pid}-b', {'clipPath': f'inset(0px 0px {h - 72}px 0px round 14px)'}, {'clipPath': 'inset(0px 0px 0px 0px round 14px)'}, M[3]['t0'], 0.45, 'power3.inOut')
    ev(M[3]['t0'], 'panel', f'{pid}-ut')
    inner = (f'        <svg class="pn-svg" data-layout-ignore viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">{"".join(svg)}</svg>\n'
             + '\n'.join(txt))
    keep_out(pid, 'ascan', '5.1', a, b + PANEL_OUT, rect)
    return a, b, PANEL_OUT, panel_box(pid, 'ascan', '5.1', rect, a, b, PANEL_OUT, t0, inner, f' style="clip-path:inset(0px 0px {h - 72}px 0px round 14px)"')

# ---- 5.2 célula de carga: a curva sobe até a linha de prova enquanto a bolsa enche, segura e recebe o selo ----
def seal_svg(sid, x, y, r=24):
    n = 12
    pts = ' '.join(f'{x + (r if i % 2 == 0 else r * 0.84) * math.cos(math.pi * i / n):.1f},{y + (r if i % 2 == 0 else r * 0.84) * math.sin(math.pi * i / n):.1f}' for i in range(2 * n))
    return (f'<g id="{sid}" style="opacity:0"><polygon class="sl-o" points="{pts}"/><circle class="sl-i" cx="{x}" cy="{y}" r="{r * 0.62:.1f}"/>'
            f'<path class="sl-c" d="M{x - 0.3 * r:.1f} {y + 0.02 * r:.1f}l{0.2 * r:.1f} {0.2 * r:.1f} {0.42 * r:.1f} {-0.44 * r:.1f}"/></g>')

def seal_anim(tl, sid, t):
    tl.ft(f'#{sid}', {'opacity': 0, 'scale': 1.7, 'rotation': -30, 'transformOrigin': '50% 50%'}, {'opacity': 1, 'scale': 1, 'rotation': -10, 'transformOrigin': '50% 50%'}, t, 0.32, 'back.out(2)')

def panel_load(tl, S, TR, t0):
    pid, rect = 'pn-ld', RECT['load']
    a, b = card_window(TR, '5.2', rect)
    panel_io(tl, pid, a, b, 0.3)
    f0, f1 = S['load']['fill']; h0, h1 = S['load']['hold']
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    ox, oy, top = 40, h - 34, 70
    pxs = (w - 140 - ox) / (f1 - f0)
    X = lambda t: ox + (t - f0) * pxs
    Y = lambda u: oy - (oy - top) * u
    load = lambda u: 1 - (1 - u) ** 2.2 if u < 1 else 1.0          # a carga sobe e encosta na prova
    ts = [f0 + (f1 - f0) * i / 32 for i in range(33)] + [h0 + (h1 - h0) * i / 4 for i in range(1, 5)]
    pts = [(X(t), Y(load(min(1.0, (t - f0) / (f1 - f0))))) for t in ts]
    path = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts)
    svg = [f'<path class="ld-ax" d="M{ox} {top - 30}V{oy}H{w - 24}"/>',
           f'<line class="ld-proof" x1="{ox}" y1="{top}" x2="{w - 24}" y2="{top}"/>',
           f'<line id="{pid}-pg" class="ld-proof-on" x1="{ox}" y1="{top}" x2="{w - 24}" y2="{top}" style="opacity:0"/>',
           f'<clipPath id="{pid}-cl"><rect id="{pid}-cr" x="{ox - 4}" y="0" width="0" height="{h}"/></clipPath>',
           f'<g clip-path="url(#{pid}-cl)"><path class="ld-curve-g" d="{path}"/><path class="ld-curve" d="{path}"/></g>',
           f'<circle id="{pid}-dot" class="ld-dot" cx="{pts[0][0]:.1f}" cy="{pts[0][1]:.1f}" r="5" style="opacity:0"/>',
           check_svg(f'{pid}-ok', round(X(h1)) + 26, top, 13), seal_svg(f'{pid}-seal', w - 62, oy - 52, 26)]
    txt = [f'        <div class="pn-t ld-lab" style="left:{ox + 6}px;top:{top - 38}px">Prova</div>']
    tl.ft(f'#{pid}-cr', {'attr': {'width': 0}}, {'attr': {'width': r3(X(f1) - ox + 4)}}, f0, r3(f1 - f0), 'none')
    tl.ft(f'#{pid}-cr', {'attr': {'width': r3(X(f1) - ox + 4)}}, {'attr': {'width': r3(X(h1) - ox + 6)}}, h0, r3(h1 - h0), 'none')
    tl.ft(f'#{pid}-dot', {'opacity': 0}, {'opacity': 1}, f0, 0.2, 'power2.out')
    for (ta, (xa, ya)), (tb, (xb, yb)) in zip(zip(ts, pts), zip(ts[1:], pts[1:])):
        tl.ft(f'#{pid}-dot', {'attr': {'cx': r3(xa), 'cy': r3(ya)}}, {'attr': {'cx': r3(xb), 'cy': r3(yb)}}, ta, r3(tb - ta), 'none')
    ev(f0, 'trace', pid)
    tl.ft(f'#{pid}-pg', {'opacity': 0}, {'opacity': 1}, h0, 0.25, 'power2.out')
    check_anim(tl, f'{pid}-ok', h0)                 # o tique do roteiro (5.2:ok) já soa neste instante
    seal_anim(tl, f'{pid}-seal', h1)
    ev(h1, 'stamp', f'{pid}-certificado')
    inner = (f'        <svg class="pn-svg" data-layout-ignore viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">{"".join(svg)}</svg>\n'
             + '\n'.join(txt))
    keep_out(pid, 'load', '5.2', a, b + 0.3, rect)
    return a, b, 0.3, panel_box(pid, 'load', '5.2', rect, a, b, 0.3, t0, inner)

# ---- 5.3 instrumento × padrão: cada patamar vira um ponto que encosta na reta; o selo de rastreabilidade fecha ----
def panel_calib(tl, S, TR, t0, eclipse):
    pid, rect = 'pn-cb', RECT['calib']
    a = card_window(TR, '5.3', rect)[0]
    b = r3(eclipse['t0'] + 0.05)                    # sai por baixo do Eclipse que fecha a tela (o último ponto é 0,04 s antes dele)
    panel_io(tl, pid, a, b, 0.15)
    marks, pts = S['calib']['marks'], S['calib']['pts']
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    ox, oy, L = 70, h - 46, 226
    P = lambda x, y: (r3(ox + L * x), r3(oy - L * y))
    svg = [f'<path class="ld-ax" d="M{ox} {oy - L - 10}V{oy}H{ox + L + 10}"/>',
           f'<line class="cb-ref" x1="{ox}" y1="{oy}" x2="{ox + L}" y2="{oy - L}"/>']
    for i, ((x, y), m) in enumerate(zip(pts, marks)):
        px, py = P(x, y)
        svg.append(f'<g id="{pid}-p{i}" style="opacity:0"><circle class="cb-h" cx="{px}" cy="{py}" r="11"/><circle class="cb-p" cx="{px}" cy="{py}" r="5.5"/></g>')
        tl.ft(f'#{pid}-p{i}', {'opacity': 0, 'y': -34}, {'opacity': 1, 'y': 0}, r3(m - 0.3), 0.3, 'back.out(1.7)')
        ev(m, 'slot', f'{pid}-{i}')
    svg.append(seal_svg(f'{pid}-seal', w - 58, 92, 28))
    seal_anim(tl, f'{pid}-seal', marks[-1])
    ev(marks[-1], 'stamp', f'{pid}-rastreabilidade')
    txt = [f'        <div class="pn-t cb-x" style="left:{ox}px;top:{oy + 8}px;width:{L}px">Padrão</div>',
           f'        <div class="pn-t cb-y" style="left:{ox - 44}px;top:{oy - L / 2:.0f}px">Instrumento</div>']
    inner = (f'        <svg class="pn-svg" data-layout-ignore viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">{"".join(svg)}</svg>\n'
             + '\n'.join(txt))
    keep_out(pid, 'calib', '5.3', a, b + 0.15, rect)
    return a, b, 0.15, panel_box(pid, 'calib', '5.3', rect, a, b, 0.15, t0, inner)

# ---- 5.4 salvatagem: Inspeção, Arriamento, Liberação e Recolhimento, com o passo ativo e os conferidos ----
STEPS = ['Inspeção', 'Arriamento', 'Liberação', 'Recolhimento']
def panel_salvage(tl, S, TR, t0):
    pid, rect = 'pn-sv', RECT['salvage']
    a = card_window(TR, '5.4', rect)[0]
    D = S['davit']
    P = D['phases']
    done = [P[1], P[2], P[3], D['hoist'][1]]        # cada passo se confere quando o seguinte começa; o último, no fim do içamento
    b = r3(P[4])
    panel_io(tl, pid, a, b, 0.35)
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    ys = [46 + k * 70 for k in range(4)]
    svg, txt = [], []
    for k in range(3):     # conectores com ponta de seta desenhada (sem glifo de seta na fonte)
        y0, y1 = ys[k] + 20, ys[k + 1] - 20
        svg.append(f'<line class="sv-ln" x1="40" y1="{y0}" x2="40" y2="{y1}"/>'
                   f'<path id="{pid}-a{k}" class="sv-ar" d="M40 {y0}V{y1} M34 {y1 - 7}L40 {y1 - 1}L46 {y1 - 7}" stroke-dasharray="{y1 - y0 + 18}" stroke-dashoffset="{y1 - y0 + 18}"/>')
        tl.ft(f'#{pid}-a{k}', {'strokeDashoffset': y1 - y0 + 18}, {'strokeDashoffset': 0}, r3(max(P[k + 1], a + 0.2) - 0.05), 0.3, 'power2.out')
    for k, (lab, y) in enumerate(zip(STEPS, ys)):
        on = r3(max(P[k], a))
        svg.append(f'<rect id="{pid}-hl{k}" class="sv-hl" x="16" y="{y - 22}" width="{w - 32}" height="44" rx="10" style="opacity:0"/>'
                   f'<circle class="sv-n" cx="40" cy="{y}" r="14"/><circle id="{pid}-on{k}" class="sv-on" cx="40" cy="{y}" r="14" style="opacity:{0 if k else 1}"/>'
                   + check_svg(f'{pid}-k{k}', 40, y, 14))
        txt.append(f'        <div id="{pid}-t{k}" class="pn-t sv-t" style="left:72px;top:{y - 13}px">{lab}</div>')
        if k: tl.ft(f'#{pid}-on{k}', {'opacity': 0}, {'opacity': 1}, on, 0.25, 'power2.out')
        tl.ft(f'#{pid}-hl{k}', {'opacity': 0}, {'opacity': 1}, on if k else r3(a + 0.1), 0.3, 'power2.out')
        tl.ft(f'#{pid}-hl{k}', {'opacity': 1}, {'opacity': 0}, r3(done[k]), 0.3, 'power2.inOut')
        check_anim(tl, f'{pid}-k{k}', done[k], 14)
        ev(done[k], 'check', f'{pid}-{k}')
    svg.insert(0, f'<circle id="{pid}-rel" class="sv-rel" cx="40" cy="{ys[2]}" r="14" style="opacity:0"/>')
    tl.ft(f'#{pid}-rel', {'attr': {'r': 14}, 'opacity': 0.9}, {'attr': {'r': 40}, 'opacity': 0}, D['release'], 0.7, 'power2.out')   # o gancho libera, com destaque
    inner = (f'        <svg class="pn-svg" data-layout-ignore viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">{"".join(svg)}</svg>\n'
             + '\n'.join(txt))
    keep_out(pid, 'salvage', '5.4', a, b + 0.35, rect)
    return a, b, 0.35, panel_box(pid, 'salvage', '5.4', rect, a, b, 0.35, t0, inner)

# ---- clímax: barra da janela de atracação, do ícone de chegada ao de partida, com os 12 serviços encaixando ----
SHIP_ICON = 'M2 22h40l-6 9H8z M10 22v-7h14v7 M14 15v-5h6v5 M28 22v-4h6v4'
def panel_berth(tl, T, t0):
    pid, rect = 'pn-bw', RECT['berth']
    C = T['climax']; win, rings = C['window'], C['rings']
    a, z = win['t0'], win['t1']
    b = r3(z + 0.3)
    panel_io(tl, pid, a, b)
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    bx0, bx1, by = 84, w - 84, 74
    X = lambda t: r3(bx0 + (bx1 - bx0) * (t - a) / (z - a))
    svg = [f'<path class="bw-ship" transform="translate(20 {by - 26})" d="{SHIP_ICON}"/>',
           f'<path class="bw-ship-off" transform="translate({w - 64} {by - 26})" d="{SHIP_ICON}"/>',
           f'<path id="{pid}-dep" class="bw-ship" transform="translate({w - 64} {by - 26})" d="{SHIP_ICON}" style="opacity:0"/>',
           f'<rect class="bw-tr" x="{bx0}" y="{by - 2}" width="{bx1 - bx0}" height="4" rx="2"/>',
           f'<defs><linearGradient id="{pid}-g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{GREEN}"/><stop offset="1" stop-color="{CYAN}"/></linearGradient></defs>',
           f'<rect id="{pid}-fill" x="{bx0}" y="{by - 2}" width="{bx1 - bx0}" height="4" rx="2" fill="url(#{pid}-g)" style="transform-origin:{bx0}px {by}px"/>']
    tl.ft(f'#{pid}-fill', {'scaleX': 0}, {'scaleX': 1}, a, r3(z - a), 'none')
    for k, r in enumerate(rings):
        x = X(r['t'])
        svg.append(f'<line id="{pid}-m{k}" class="bw-mk" x1="{x}" y1="{by - 7}" x2="{x}" y2="{by + 7}" style="opacity:0"/>'
                   f'<g id="{pid}-s{k}" style="opacity:0"><circle class="bw-chip" cx="{x}" cy="{by - 38}" r="19"/>'
                   f'<path class="bw-ico" transform="translate({r3(x - 12)} {by - 50}) scale(0.6)" d="{ICONS[r["code"]]}"/></g>')
        tl.ft(f'#{pid}-s{k}', {'opacity': 0, 'y': -26, 'scale': 0.6, 'transformOrigin': '50% 50%'}, {'opacity': 1, 'y': 0, 'scale': 1, 'transformOrigin': '50% 50%'}, r['t'], 0.4, 'back.out(2.2)')
        tl.ft(f'#{pid}-m{k}', {'opacity': 0}, {'opacity': 1}, r['t'], 0.2, 'power2.out')
        ev(r['t'], 'slot', f'{pid}-{r["code"]}')
    tl.ft(f'#{pid}-dep', {'opacity': 0}, {'opacity': 1}, z, 0.3, 'power2.out')
    ev(z, 'check', f'{pid}-partida')
    inner = f'        <svg class="pn-svg" data-layout-ignore viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">{"".join(svg)}</svg>'
    keep_out(pid, 'berth', None, a, b + PANEL_OUT, rect)
    return a, b, PANEL_OUT, panel_box(pid, 'berth', 'clímax', rect, a, b, PANEL_OUT, t0, inner, ' style="border-radius:52px"')

def make_panels(T, TR):
    cid = 'panels'
    S = T['sync']
    ecl = {x['id']: x for x in T['transitions']}
    t0 = r3(TR['cardTimes']['3.3']['tin'] + 0.1)
    tl = TL(t0)
    built = [panel_manifest(tl, S, TR, t0), panel_gas(tl, S, TR, t0), panel_berth(tl, T, t0), panel_ascan(tl, S, TR, t0),
             panel_load(tl, S, TR, t0), panel_calib(tl, S, TR, t0, ecl['eclipse-salvatagem']), panel_salvage(tl, S, TR, t0)]
    lane = lanes([(a, b + out + 0.05) for a, b, out, _ in built])      # faixa do Studio: sem dois painéis sobrepostos numa faixa
    body = [html.replace('{LANE}', str(k), 1) for (_, _, _, html), k in zip(built, lane)]
    t1 = r3(max(b + out for _, b, out, _ in built) + 0.1)
    css = f'''* {{ box-sizing: border-box; }}
    .pn {{ position: absolute; }}
    .pn-b {{ position: absolute; inset: 0; border-radius: 14px; background: rgba(0,34,47,0.62); border: 1px solid rgba(63,208,224,0.35);
      backdrop-filter: blur(14px) brightness(0.5); -webkit-backdrop-filter: blur(14px) brightness(0.5);
      box-shadow: 0 18px 44px rgba(0,12,18,0.38), inset 0 1px 0 rgba(255,255,255,0.06); overflow: hidden; }}
    .pn-svg {{ position: absolute; left: 0; top: 0; overflow: visible; }}
    .pn-t {{ position: absolute; font: 600 22px/26px 'Montserrat', sans-serif; color: {WHITE}; white-space: nowrap; }}
    .pn-hd {{ color: {ICE}; letter-spacing: 0.12em; text-transform: uppercase; }}
    .pn-ico {{ fill: none; stroke: {CYAN}; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }}
    .ck-r {{ fill: rgba(0,34,47,0.6); stroke: rgba(238,243,245,0.4); stroke-width: 1.5; }}
    .ck-f {{ fill: {GREEN}; }}
    .ck-h {{ fill: none; stroke: {GREEN}; stroke-width: 2; }}
    .ck-p {{ fill: none; stroke: {DEEP}; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }}
    .gs-tr {{ fill: rgba(238,243,245,0.16); }}
    .gs-band {{ fill: rgba(143,195,71,0.22); stroke: rgba(143,195,71,0.6); stroke-width: 1; }}
    .gs-fill {{ fill: {CYAN}; }}
    .mf-dots {{ stroke: rgba(238,243,245,0.3); stroke-width: 1.5; stroke-dasharray: 2 6; stroke-linecap: round; }}
    .mf-box {{ fill: none; stroke: rgba(238,243,245,0.45); stroke-width: 1.5; }}
    .mf-on {{ fill: {GREEN}; }}
    .mf-tr {{ fill: rgba(238,243,245,0.14); }}
    .mf-pr {{ fill: {GREEN}; }}
    .as-chip {{ height: 26px; text-align: center; letter-spacing: 0.06em; }}
    .as-sep {{ text-align: center; color: {ICE}; }}
    .as-pill {{ fill: rgba(63,208,224,0.16); stroke: {CYAN}; stroke-width: 1.5; }}
    .as-scr {{ fill: rgba(0,12,18,0.55); stroke: rgba(63,208,224,0.22); stroke-width: 1; }}
    .as-grid {{ stroke: rgba(238,243,245,0.07); stroke-width: 1; }}
    .as-base {{ stroke: rgba(63,208,224,0.35); stroke-width: 1; }}
    .as-trace {{ fill: none; stroke: {CYAN}; stroke-width: 1.8; stroke-linejoin: round; filter: drop-shadow(0 0 4px rgba(63,208,224,0.7)); }}
    .as-gate {{ fill: none; stroke: rgba(238,243,245,0.55); stroke-width: 2; }}
    .as-gate-on {{ fill: none; stroke: {LIME}; stroke-width: 2.5; filter: drop-shadow(0 0 6px rgba(198,242,90,0.8)); }}
    .ld-ax {{ fill: none; stroke: rgba(238,243,245,0.4); stroke-width: 1.5; }}
    .ld-proof {{ stroke: rgba(143,195,71,0.75); stroke-width: 2; stroke-dasharray: 8 6; }}
    .ld-proof-on {{ stroke: {GREEN}; stroke-width: 3; filter: drop-shadow(0 0 6px rgba(143,195,71,0.9)); }}
    .ld-lab {{ color: {GREEN}; }}
    .ld-curve {{ fill: none; stroke: {CYAN}; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }}
    .ld-curve-g {{ fill: none; stroke: rgba(63,208,224,0.25); stroke-width: 9; stroke-linecap: round; stroke-linejoin: round; }}
    .ld-dot {{ fill: {WHITE}; filter: drop-shadow(0 0 6px rgba(63,208,224,0.9)); }}
    .sl-o {{ fill: rgba(143,195,71,0.18); stroke: {GREEN}; stroke-width: 2; stroke-linejoin: round; }}
    .sl-i {{ fill: {GREEN}; }}
    .sl-c {{ fill: none; stroke: {DEEP}; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }}
    .cb-ref {{ stroke: {GREEN}; stroke-width: 2; }}
    .cb-p {{ fill: {CYAN}; }}
    .cb-h {{ fill: rgba(63,208,224,0.18); stroke: rgba(63,208,224,0.7); stroke-width: 1.2; }}
    .cb-x {{ text-align: center; color: {ICE}; font-weight: 400; }}
    .cb-y {{ color: {ICE}; font-weight: 400; transform: translate(-50%, -50%) rotate(-90deg); transform-origin: 50% 50%; }}
    .sv-ln {{ stroke: rgba(238,243,245,0.18); stroke-width: 2; }}
    .sv-ar {{ fill: none; stroke: {CYAN}; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }}
    .sv-n {{ fill: rgba(0,34,47,0.6); stroke: rgba(238,243,245,0.4); stroke-width: 1.5; }}
    .sv-on {{ fill: rgba(63,208,224,0.35); stroke: {CYAN}; stroke-width: 2; }}
    .sv-hl {{ fill: rgba(63,208,224,0.12); stroke: rgba(63,208,224,0.4); stroke-width: 1; }}
    .sv-rel {{ fill: none; stroke: {LIME}; stroke-width: 2.5; }}
    .bw-tr {{ fill: rgba(238,243,245,0.18); }}
    .bw-ship {{ fill: none; stroke: {CYAN}; stroke-width: 2; stroke-linejoin: round; filter: drop-shadow(0 0 5px rgba(63,208,224,0.6)); }}
    .bw-ship-off {{ fill: none; stroke: rgba(238,243,245,0.35); stroke-width: 2; stroke-linejoin: round; }}
    .bw-mk {{ stroke: {WHITE}; stroke-width: 2; }}
    .bw-chip {{ fill: rgba(0,34,47,0.85); stroke: {GREEN}; stroke-width: 1.5; }}
    .bw-ico {{ fill: none; stroke: {CYAN}; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }}'''
    return cid, t0, t1, composition(cid, css, '\n'.join(body), tl)

# =====================================================================================================================
# Dossiê (2:08,5–2:12)
# =====================================================================================================================
EVIDENCE = [   # (tipo, rótulo acessível, ícone 64×64)
    ('relatorio', 'Relatório', 'M16 6h24l10 10v42H16z M40 6v10h10 M22 48v-8 M30 48v-14 M38 48v-10 M22 24h14'),
    ('certificado', 'Certificado', 'M32 8a14 14 0 1 0 0.01 0z M32 15a7 7 0 1 0 0.01 0z M24 33l-6 23 8-4 5 8 3-14 M40 33l6 23-8-4-5 8-3-14'),
    ('laudo-end', 'Laudo de END', 'M14 8h36v48H14z M18 42h6l3-18 3 18h6l2-8 2 8h10 M20 16h20'),
    ('calibracao', 'Calibração', 'M12 44a20 20 0 1 1 40 0 M32 44l11-12 M32 41a3 3 0 1 0 0.01 0z M16 44h4 M44 44h4 M32 24v4 M14 52h36'),
    ('registro-fotografico', 'Registro fotográfico', 'M10 20h11l4-7h14l4 7h11v30H10z M32 26a9 9 0 1 0 0.01 0z M47 26h2'),
    ('aceite', 'Aceite do cliente', 'M12 46c6-8 10-14 14-10s-4 10 2 8 8-10 12-6 4 6 10 4 M10 54h44 M38 14l6 6 12-12'),
]
DV = {'cx': 960, 'cy': 505, 'cw': 240, 'ch': 310, 'fw': 560, 'fh': 360, 'step': 0.36, 'rot': -8, 'persp': 1400}
SHIP_NAME = 'Parcel dos Reis'

def make_dossier(T):
    cid = 'dossier'
    a = rel('dossier', 0.1)                       # a pasta entra
    c0 = rel('dossier', 0.45)                     # primeiro cartão
    close = rel('dossier', 2.75)                  # a pasta fecha
    out = rel('undock', -0.15)                    # tudo sai (desfoque e subida) antes do capítulo da partida
    t0, t1 = r3(a - 0.05), r3(out + 0.35)
    tl = TL(t0)
    cx, cy, cw, ch, fw, fh = DV['cx'], DV['cy'], DV['cw'], DV['ch'], DV['fw'], DV['fh']
    fx, fy = cx - fw // 2, cy - fh // 2 + 15
    cards = []
    for i, (kind, label, ico) in enumerate(EVIDENCE):
        ti = r3(c0 + DV['step'] * i)
        ts = r3(ti + 0.3)
        jx, jy, jr = (-1) ** i * (4 + 3 * (i % 3)), -4 * i, (-1) ** (i + 1) * (2 + i % 3)   # pilha: deslocamentos fixos por cartão
        bars = ''.join(f'<rect class="dv-bar" x="24" y="{176 + 22 * k}" width="{[150, 182, 120, 164][k]}" height="8" rx="4"/>' for k in range(4))
        cards.append(f'''        <div id="dv-c{i}" class="dv-card" data-kind="{kind}" aria-label="{label}" style="left:{cx - cw // 2 + jx}px;top:{cy - ch // 2 + jy}px">
          <svg class="dv-svg" data-layout-ignore viewBox="0 0 {cw} {ch}" width="{cw}" height="{ch}" xmlns="http://www.w3.org/2000/svg">
            <rect class="dv-band" x="0" y="0" width="{cw}" height="10"/><path class="dv-ico" transform="translate({cw // 2 - 44} 40) scale(1.375)" d="{ico}"/>{bars}
            <g id="dv-s{i}" class="dv-stamp" style="opacity:0"><circle class="dv-st-o" cx="{cw - 62}" cy="{ch - 66}" r="40"/><circle class="dv-st-i" cx="{cw - 62}" cy="{ch - 66}" r="32"/>
              <path id="dv-k{i}" class="dv-st-c" d="M{cw - 78} {ch - 66}l11 11 22-24" stroke-dasharray="49" stroke-dashoffset="49"/></g>
          </svg>
        </div>''')
        tl.ft(f'#dv-c{i}', {'opacity': 0, 'x': 900, 'y': -60, 'rotationY': 55, 'rotationZ': 12, 'scale': 1.15, 'filter': 'blur(8px)', 'transformPerspective': DV['persp']},
              {'opacity': 1, 'x': 0, 'y': 0, 'rotationY': DV['rot'], 'rotationZ': jr, 'scale': 1, 'filter': 'blur(0px)', 'transformPerspective': DV['persp']}, ti, 0.5, 'power3.out')
        tl.ft(f'#dv-s{i}', {'opacity': 0, 'scale': 1.8, 'rotation': -26, 'transformOrigin': '50% 50%'}, {'opacity': 0.95, 'scale': 1, 'rotation': -12, 'transformOrigin': '50% 50%'}, ts, 0.22, 'back.out(2)')
        tl.ft(f'#dv-k{i}', {'strokeDashoffset': 49}, {'strokeDashoffset': 0}, ts + 0.05, 0.25, 'power2.out')
        ev(ti, 'evidence', kind); ev(ts, 'stamp', kind)
    # pasta: o fundo entra antes dos cartões; a capa fecha sobre a pilha com o nome do navio e o símbolo
    tl.ft('#dv-back', {'opacity': 0, 'y': 60, 'filter': 'blur(8px)'}, {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, a, 0.5, 'power3.out')
    tl.ft('#dv-sc', {'opacity': 0}, {'opacity': 1}, a, 0.5, 'power2.out')
    ev(a, 'panel', 'dv-pasta')
    tl.ft('#dv-cover', {'opacity': 0, 'rotationX': -100, 'transformPerspective': DV['persp']}, {'opacity': 1, 'rotationX': 0, 'transformPerspective': DV['persp']}, close, 0.45, 'power3.inOut')
    tl.ft('#dv-name', {'opacity': 0, 'y': 22, 'filter': 'blur(6px)'}, {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, close + 0.3, 0.45, 'power3.out')
    ev(close, 'folder', 'dv-pasta')
    tl.ft('#dv-all', {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, {'opacity': 0, 'y': -30, 'filter': 'blur(8px)'}, out, 0.3, 'power2.in')
    tl.ft('#dv-sc', {'opacity': 1}, {'opacity': 0}, out, 0.3, 'power2.in')
    rect = [fx - 20, fy - 50, fx + fw + 20, fy + fh + 20]
    keep_out('dv', 'dossier', None, a, out + 0.3, rect)
    css = f'''* {{ box-sizing: border-box; }}
    #dv-w {{ position: absolute; inset: 0; }}
    #dv-sc {{ position: absolute; inset: 0; opacity: 0;
      background: radial-gradient(ellipse 760px 520px at {cx}px {cy}px, rgba({SCRIM_V2},0.55) 0%, rgba({SCRIM_V2},0.32) 55%, rgba({SCRIM_V2},0) 100%); }}
    #dv-all {{ position: absolute; inset: 0; }}
    .dv-folder {{ position: absolute; left: {fx}px; top: {fy}px; width: {fw}px; height: {fh}px; border-radius: 10px 14px 14px 14px;
      background: linear-gradient(170deg, #0b5a73 0%, {PETROLEO} 45%, {DEEP} 100%); border: 1px solid rgba(63,208,224,0.35);
      box-shadow: 0 30px 60px rgba(0,12,18,0.45); }}
    .dv-tab {{ position: absolute; left: -1px; top: -32px; width: 180px; height: 34px; border-radius: 10px 10px 0 0;
      background: #0b5a73; border: 1px solid rgba(63,208,224,0.35); border-bottom: none; }}
    #dv-cover {{ transform-origin: 50% 100%; background: linear-gradient(170deg, #0d6f86 0%, #0b5a73 30%, {PETROLEO} 70%, {DEEP} 100%); }}
    .dv-card {{ position: absolute; width: {cw}px; height: {ch}px; border-radius: 12px; background: rgba(0,34,47,0.9);
      border: 1px solid rgba(63,208,224,0.45); box-shadow: 0 16px 34px rgba(0,12,18,0.45); overflow: hidden; transform-origin: 50% 50%; }}
    .dv-svg {{ position: absolute; left: 0; top: 0; overflow: visible; }}
    .dv-band {{ fill: {CYAN}; opacity: 0.85; }}
    .dv-ico {{ fill: none; stroke: {CYAN}; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }}
    .dv-bar {{ fill: rgba(238,243,245,0.22); }}
    .dv-st-o {{ fill: none; stroke: {GREEN}; stroke-width: 3; }}
    .dv-st-i {{ fill: rgba(143,195,71,0.88); }}
    .dv-st-c {{ fill: none; stroke: {DEEP}; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }}
    #dv-sym {{ position: absolute; left: {fw // 2 - 60}px; top: 74px; width: 120px; height: auto;
      clip-path: polygon(0 0, 100% 0, 100% 65.2%, 65.4% 65.2%, 65.4% 100%, 0 100%); }}   /* só as ondas: o recorte do PNG trouxe o "Oc" do logotipo no canto */
    #dv-name {{ position: absolute; left: 0; top: 226px; width: {fw}px; text-align: center; color: {WHITE};
      font: 600 34px/40px 'Montserrat', sans-serif; letter-spacing: 0.02em; }}'''
    body = f'''    <div id="dv-w" class="clip" data-start="0" data-duration="{r3(t1 - t0)}" data-track-index="0" data-layout-allow-overflow>
      <div id="dv-sc"></div>
      <div id="dv-all">
        <div id="dv-back" class="dv-folder"><div class="dv-tab"></div></div>
{chr(10).join(cards)}
        <div id="dv-cover" class="dv-folder">
          <img id="dv-sym" src="assets/brand/symbol-white.png" alt="Símbolo OceanPact">
          <div id="dv-name">{SHIP_NAME}</div>
        </div>
      </div>
    </div>'''
    return cid, t0, t1, composition(cid, css, body, tl)

# =====================================================================================================================
# Pilares (2:15–2:20,6): palavra a palavra, Montserrat 600 de 56 px, pontos verdes entre eles
# =====================================================================================================================
PL = {'t': ('depart', 0.15), 'step': 0.45, 'exit': ('depart', 4.87), 'cy': 200, 'gap': 34}

def make_pillars(T):
    cid = 'pillars'
    beat = next(b for b in T['beats'] if b['id'] == 'depart')
    words = parse(beat['text'])[0]
    ts = [r3(rel(*PL['t']) + PL['step'] * i) for i in range(len(words))]
    tex = rel(*PL['exit'])
    tout = r3(tex + 0.26 + 0.03 * (len(words) - 1))
    t0, t1 = r3(ts[0] - 0.15), r3(tout + 0.1)
    tl = TL(t0)
    tl.ft('#pl-sc', {'opacity': 0}, {'opacity': 1}, t0 + 0.05, 0.8, 'power2.out')
    tl.ft('#pl-sc', {'opacity': 1}, {'opacity': 0}, tex, tout - tex, 'power2.in')
    spans = []
    for i, (w, t) in enumerate(zip(words, ts)):
        if i:
            spans.append(f'<span id="pl-d{i}" class="pl-dot"></span>')
            tl.ft(f'#pl-d{i}', {'scale': 0, 'opacity': 0}, {'scale': 1, 'opacity': 1}, t - 0.08, 0.3, 'back.out(2)')
            tl.ft(f'#pl-d{i}', {'opacity': 1}, {'opacity': 0}, tex, 0.2, 'power2.in')
        spans.append(f'<span id="pl-w{i}" class="w">{w["w"]}</span>')
        tl.ft(f'#pl-w{i}', WORD_IN['from'], WORD_IN['to'], t, WORD_IN['dur'], WORD_IN['ease'])
        tl.ft(f'#pl-w{i}', {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, {'opacity': 0, 'y': -18, 'filter': 'blur(6px)'}, tex + 0.03 * i, 0.26, 'power2.in')
        ev(t, 'pillar', w['w'])
    cy = PL['cy']
    wtot = sum(mwidth(w['w'], PH_SIZE, PH_W) for w in words) + (len(words) - 1) * (2 * PL['gap'] + 10)
    rect = [r3(960 - wtot / 2 - 28), cy - 49, r3(960 + wtot / 2 + 28), cy + 49]
    TITLES.append({'id': beat['id'], 'beat': beat['id'], 'file': f'compositions/{cid}.html',
                   'words': [{'w': w['w'], 'em': False, 't': t} for w, t in zip(words, ts)], 'word_dur': WORD_IN['dur'], 't_in': ts[0], 't_out': tout, 'rect': rect})
    RESERVED.append({'id': beat['id'], 't0': ts[0], 't1': tout, 'rect': rect})
    css = f'''#pl-b {{ position: absolute; inset: 0; }}
    #pl-sc {{ position: absolute; inset: 0; opacity: 0; background: linear-gradient(to bottom, rgba({SCRIM_V2},0.66) 0%, rgba({SCRIM_V2},0.4) 22%, rgba({SCRIM_V2},0) 48%); }}
    #pl-row {{ position: absolute; left: 0; top: {cy - PH_LH // 2}px; width: {W}px; text-align: center; white-space: nowrap; color: {WHITE};
      font: {PH_W} {PH_SIZE}px/{PH_LH}px 'Montserrat', sans-serif; letter-spacing: -0.01em; text-shadow: 0 2px 18px rgba({SCRIM_V2},0.45); }}
    .w {{ display: inline-block; }}
    .pl-dot {{ display: inline-block; width: 10px; height: 10px; margin: 0 {PL['gap']}px; border-radius: 50%; background: {GREEN}; vertical-align: 12px;
      box-shadow: 0 0 12px rgba(143,195,71,0.8); }}'''
    body = f'''    <div id="pl-b" class="clip" data-start="0" data-duration="{r3(t1 - t0)}" data-track-index="0">
      <div id="pl-sc"></div>
      <div id="pl-row">{''.join(spans)}</div>
    </div>'''
    return cid, t0, t1, composition(cid, css, body, tl)
