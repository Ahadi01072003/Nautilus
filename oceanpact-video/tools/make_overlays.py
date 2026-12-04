#!/usr/bin/env python3
# python3 tools/make_overlays.py — motion graphics HyperFrames do vídeo (spec §5 Tipografia/Movimento, §6 Roteiro).
# Lê hf/assets/timeline.json (beats e textos, de timeline.js) e hf/assets/tracks.json (pontos 3D projetados) e escreve:
#   • hf/index.html — raiz com a duração de timeline.json (v2: 145 s): a camada 3D (assets/world.mp4), uma composição por
#     momento e a trilha (assets/audio/trilha.wav, tools/make_audio.py);
#   • hf/compositions/*.html — os motion graphics v2 de tools/motion_*.py: cartões de serviço, anéis de sonar e capítulos
#     (motion_cards.py, Task 17); Maré e Eclipse (motion_transitions.py), abertura com o ping, frases-tese, painéis vivos,
#     dossiê e pilares (motion_panels.py, Task 18); e a cartela final do cliente (motion_endcard.py, Task 19), com o logo
#     montado das peças de hf/assets/brand/pieces.json (tools/make_pieces.py);
#   • em hf/assets/timeline.json: titles (palavras e tempos), reserved (áreas dos títulos, capítulos e painéis, que os
#     cartões evitam), panels (posição e janela de cada painel e do dossiê) e motionEvents (cada entrada de palavra, cartão,
#     anel, capítulo, painel, check, carimbo, transição, mar e logo da cartela etc., para o áudio).
# Tudo é função do tempo da timeline (render paralelo e determinístico): nada de relógio, aleatório ou rede.
# A base comum (TL, composition, rel, ev, marca e fontes v2) fica em tools/motion_common.py; aqui só se orquestra.
import json
from motion_common import HF, W, H, r3, BEATS, EVENTS, TITLES, RESERVED
from motion_cards import make_cards, make_sonar, make_chapters
from motion_transitions import make_tide, make_eclipse
from motion_panels import make_phrases, make_open, make_panels, make_dossier, make_pillars, PANELS
from motion_endcard import make_endcard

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
    comps.append(make_endcard(T))                     # v2 Task 19: cartela final do cliente (spec v2 §10)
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
