#!/usr/bin/env python3
# python3 tools/make_overlays.py — motion graphics HyperFrames do vídeo (spec §5 Tipografia/Movimento, §6 Roteiro).
# Lê hf/assets/timeline.json (beats e textos, de timeline.js) e hf/assets/tracks.json (pontos 3D projetados) e escreve:
#   • hf/index.html — raiz com a duração de timeline.json (v2: 145 s): a camada 3D (assets/world.mp4), uma composição por
#     momento e a trilha (assets/audio/trilha.wav, tools/make_audio.py);
#   • hf/compositions/*.html — os motion graphics v2 de tools/motion_*.py: cartões de serviço, anéis de sonar e capítulos
#     (motion_cards.py, Task 17); Maré e Eclipse (motion_transitions.py), abertura com o ping, frases-tese, painéis vivos,
#     dossiê e pilares (motion_panels.py, Task 18); e a cartela v1 (cortina e assinatura), que a Task 19 refaz;
#   • em hf/assets/timeline.json: titles (palavras e tempos), reserved (áreas dos títulos, capítulos e painéis, que os
#     cartões evitam), panels (posição e janela de cada painel e do dossiê) e motionEvents (cada entrada de palavra, cartão,
#     anel, capítulo, painel, check, carimbo, transição, cortina etc., para o áudio).
# Tudo é função do tempo da timeline (render paralelo e determinístico): nada de relógio, aleatório ou rede.
# A base comum (TL, composition, rel, ev, marca e fontes v2) fica em tools/motion_common.py; a única composição v1 que
# resta aqui (a cartela) migra para tools/motion_endcard.py na Task 19.
import json
from PIL import ImageFont
import motion_common as mc
from motion_common import HF, FONTS, W, H, js, r3, BEATS, rel, DUR, TL, EVENTS, TITLES, RESERVED, ev
from motion_cards import make_cards, make_sonar, make_chapters
from motion_transitions import make_tide, make_eclipse
from motion_panels import make_phrases, make_open, make_panels, make_dossier, make_pillars, PANELS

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

# a cartela v1 (Inter/Instrument Serif) até a Task 19; as v2 usam a Montserrat de motion_common
def composition(cid, css, body, tl): return mc.composition(cid, css, body, tl, fonts=FONT_CSS)

def words_in(tl, pid, words, blur=10):
    for i, w in enumerate(words):
        tl.ft(f'#{pid}-w{i}', {'opacity': 0, 'filter': f'blur({blur}px)'}, {'opacity': 1, 'filter': 'blur(0px)'}, w['t'], WD, 'power3.out')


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

def main():
    tlj = HF / 'assets' / 'timeline.json'
    T = json.loads(tlj.read_text())
    TR = json.loads((HF / 'assets' / 'tracks.json').read_text())
    beats = {b['id']: b for b in T['beats']}
    BEATS.clear(); BEATS.update(beats); BEATS['__duration'] = T['duration']
    if not TR.get('cards') or not TR.get('rings'): raise SystemExit('tracks.json sem cards/rings (rode tools/export_screen_tracks.mjs)')
    if not T.get('sync') or not T.get('climax'): raise SystemExit('timeline.json sem sync/climax (rode tools/export_timeline.mjs)')
    # v2 Motion II (Task 18): abertura com o ping, frases-tese, painéis vivos, dossiê, pilares, Maré e Eclipse
    # (o corte de 1:48 e os selos da v1 viraram a Maré da Prova e o dossiê)
    comps = [make_open(T), make_phrases(T), make_panels(T, TR), make_dossier(T), make_pillars(T), make_tide(T), make_eclipse(T)]
    comps.append(make_endcard(beats['sign']))
    # v2 Motion I (Task 17): cartões, anéis de sonar e capítulos sobre as trilhas de tela do 3D
    comps += [make_cards(T, TR), make_sonar(TR), make_chapters(T)]
    (HF / 'compositions').mkdir(exist_ok=True)
    for cid, _, _, html in comps: (HF / 'compositions' / f'{cid}.html').write_text(html)
    for old in (HF / 'compositions').glob('*.html'):   # composições de versões anteriores (geradas) saem
        if old.stem not in {c[0] for c in comps}: old.unlink()
    # raiz: camada 3D + composições (pintura por z-index; faixas do Studio sem sobreposição dentro de cada uma)
    Z = {'sonar': 4, 'cards': 5, 'panels': 5, 'phrases': 6, 'dossier': 7, 'pillars': 8, 'endcard': 9, 'open': 10, 'tide': 10, 'eclipse': 10, 'chapters': 11}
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
    T['panels'] = sorted(PANELS, key=lambda p: p['t0'])
    T.pop('cut108', None)
    # inteiros como inteiros (466, não 466.0): o mesmo formato do export_timeline.mjs, para o arquivo não oscilar entre os dois
    ints = lambda v: {k: ints(x) for k, x in v.items()} if isinstance(v, dict) else [ints(x) for x in v] if isinstance(v, list) else int(v) if isinstance(v, float) and v.is_integer() else v
    tlj.write_text(json.dumps(ints(T), ensure_ascii=False, indent=2) + '\n')
    print(f'{len(comps)} composições, {len(TITLES)} títulos, {len(RESERVED)} áreas reservadas, {len(EVENTS)} eventos de motion')

if __name__ == '__main__':
    main()
