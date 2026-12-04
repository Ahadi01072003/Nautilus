# python3 tools/test_endcard.py — cartela final (spec v2 §10, especificação do cliente; Task 19). Tempos relativos ao início
# da cartela (T = 0 em 140,6 s, 4,4 s, a cena da partida visível por baixo):
#   • peças do logo (tools/make_pieces.py): 9 peças, uma por componente conexo do alfa do símbolo, com as caixas dentro do
#     símbolo e a união cobrindo ≥ 99,5% dos pixels opacos; o nome e o selo "LOG" em arquivos separados; pieces.json com a
#     caixa de cada recorte nas coordenadas do logo original;
#   • composição endcard (tools/motion_endcard.py, gerada por tools/make_overlays.py) com início em 140,6 s e 4,4 s:
#     1. fundo em gradiente radial (elipse em 50% 40%) com opacidade 0→1 em 0,8 s power2.inOut;
#     2. mar: 4 camadas SVG de 3840 px com yb/A/k/φ/opacidade/gradiente da tabela, pontos a cada 24 px fechados em y = 1200
#        e contorno pela fórmula (calculada aqui à parte em 5 pontos), crista rgba(160,240,250,0.55) de 2 px; subida +420→0
#        em 1,1 s power3.out aos 0,05 s; deslizes lineares em 4,4 s; assentamento de +60 px em 2,0 s sine.inOut aos 2,4 s;
#     3. 3 anéis em (960, 420) aos 0,45/0,80/1,15 s: raio 0→760 em 2,1 s power2.out, opacidade 0→0,75 em 0,6 s sine.inOut e
#        0 em 1,5 s power1.in;
#     4. logo a 0,43 do original, centralizado, topo a 286 px; peças a partir de 0,9 s com 0,08 s entre elas, 1,0 s
#        back.out(1.6), de opacidade 0, y +420 + (i % 3)·60, x ±(120 + 18i) alternando pela paridade, rotação ±24°, escala
#        0,7 e desfoque 8 px até o brilho drop-shadow(0 0 14px rgba(160,240,250,0.35));
#     5. clarão de 900 px no símbolo (centro a 380 px) aos 2,05 s (escala 0,25→1,1 e opacidade em 0,75 s sine.inOut) e saída
#        aos 2,8 s (0,9 s power2.in);
#     6. nome revelado por máscara inset(0 100% 0 0)→inset(0 0% 0 0) aos 2,45 s (0,7 s power3.inOut); selo LOG aos 3,05 s
#        (y 18→0, escala 0,6→1, 0,45 s back.out(3));
#     7. linha 300×3 px em y = 640, #8fc347→#3fd0e0 com brilho, scaleX do centro aos 3,15 s (0,6 s power2.inOut); lema
#        "Seu parceiro estratégico para operações offshore" centrado em y = 672, Montserrat 600 de 40 px branca, palavra a
#        palavra aos 3,25 s; "estratégico" lima/800/brilho com escala 0,9→1 em back.out(3) aos 3,55 s; tudo parado até 4,4 s;
#   • motionEvents da cartela (para o áudio) e nada da cartela v1 (Inter, Instrument Serif, laranja, cortina de faixas).
import json, re, subprocess, sys
from collections import deque
from math import sin, pi
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
HF = ROOT / 'hf'
BR = HF / 'assets' / 'brand'
fails = 0
def ok(c, m):
    global fails
    if not c: fails += 1
    print('PASS' if c else 'FAIL', m)
near = lambda a, b, e=0.011: a is not None and b is not None and abs(a - b) <= e

# ---- 1. peças do logo ----
logo = np.array(Image.open(BR / 'logo-oceanpact-log-white.png').convert('RGBA'))
LA = logo[:, :, 3].astype(np.int32)
LH, LW = LA.shape
ys, xs = np.mgrid[0:LH, 0:LW]
# regiões do logo de 2000×667, à parte do gerador: o símbolo fica à esquerda do nome (x < 700) ou acima dele (y < 340); o
# nome "OceanPact" vem depois, até y ≈ 540; o selo "LOG" fica abaixo
SYM = (LA >= 128) & ((xs < 700) | (ys < 340))
NAME = (LA >= 128) & ~((xs < 700) | (ys < 340)) & (ys < 548)
LOGR = (LA >= 128) & ~((xs < 700) | (ys < 340)) & (ys >= 548)
def bbox(m): yy, xx = np.nonzero(m); return int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1
SB = bbox(SYM)

pj = BR / 'pieces.json'
P = json.loads(pj.read_text()) if pj.exists() else []
PC = [p for p in P if p.get('kind') == 'piece']
NM = {p['kind']: p for p in P if p.get('kind') in ('name', 'log')}
def load(p):
    f = HF / p['file']
    return np.array(Image.open(f).convert('RGBA'))[:, :, 3].astype(np.int32) if f.exists() else None
shape_bad = [p.get('id') for p in P if not (isinstance(p.get('file'), str) and all(isinstance(p.get(k), int) for k in 'xywh'))
             or load(p) is None or load(p).shape != (p['h'], p['w'])]
ok(len(PC) == 9 and not shape_bad and [p['id'] for p in PC] == [f'p{i}' for i in range(9)] and all(p['file'] == f'assets/brand/pieces/p{i}.png' for i, p in enumerate(PC)),
   f'pieces.json com 9 peças p0…p8 {{id, kind, file, x, y, w, h}} e PNGs do tamanho da caixa ({len(PC)} peças; problemas: {shape_bad or "nenhum"})')
ok(set(NM) == {'name', 'log'} and NM['name']['file'] == 'assets/brand/pieces/name.png' and NM['log']['file'] == 'assets/brand/pieces/log.png',
   f'o nome e o selo "LOG" em arquivos separados (pieces/name.png e pieces/log.png) ({sorted(NM)})')

def components(a, thr=40, min_px=60):
    on = a > thr; lab = np.zeros(a.shape, np.int32); n = 0; sizes = []
    for y, x in zip(*np.nonzero(on)):
        if lab[y, x]: continue
        n += 1; q = deque([(y, x)]); lab[y, x] = n; c = 0
        while q:
            cy, cx = q.popleft(); c += 1
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < a.shape[0] and 0 <= nx < a.shape[1] and on[ny, nx] and not lab[ny, nx]: lab[ny, nx] = n; q.append((ny, nx))
        sizes.append(c)
    return [s for s in sizes if s >= min_px]
inside, single, faithful = [], [], []
U = np.zeros_like(LA)
for p in PC:
    a = load(p)
    if a is None or a.shape != (p['h'], p['w']): continue
    x0, y0, x1, y1 = p['x'], p['y'], p['x'] + p['w'], p['y'] + p['h']
    if x0 < SB[0] - 4 or y0 < SB[1] - 4 or x1 > SB[2] + 4 or y1 > SB[3] + 4: inside.append(p['id'])
    if len(components(a)) != 1: single.append(p['id'])
    if x0 >= 0 and y0 >= 0 and x1 <= LW and y1 <= LH:
        if (a > LA[y0:y1, x0:x1] + 1).any(): faithful.append(p['id'])
        U[y0:y1, x0:x1] = np.maximum(U[y0:y1, x0:x1], a)
cov = float((U[SYM] >= 128).mean()) if PC else 0.0
ok(len(PC) == 9 and not inside, f'as caixas das 9 peças ficam dentro do símbolo {SB} ({inside or "ok"})')
ok(len(PC) == 9 and not single, f'cada peça é um único componente conexo do alfa ({single or "ok"})')
ok(len(PC) == 9 and not faithful, f'as peças guardam os pixels do logo original, sem acrescentar nada ({faithful or "ok"})')
ok(cov >= 0.995, f'a união das peças cobre ≥ 99,5% dos pixels opacos do símbolo ({cov:.4f} de {int(SYM.sum())} px)')
def covers(p, region):
    a = load(p) if p else None
    if a is None or a.shape != (p['h'], p['w']): return 0.0
    V = np.zeros_like(LA); V[p['y']:p['y'] + p['h'], p['x']:p['x'] + p['w']] = a
    return float((V[region] >= 128).mean())
cn, cl = covers(NM.get('name'), NAME), covers(NM.get('log'), LOGR)
ok(cn >= 0.995 and cl >= 0.995, f'name.png cobre o nome e log.png cobre o selo ({cn:.4f}, {cl:.4f})')

# ---- 2. composição endcard ----
r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'make_overlays.py')], capture_output=True, text=True, timeout=300)
ok(r.returncode == 0, f'make_overlays.py roda ({(r.stderr or r.stdout)[-300:].strip() or "ok"})')
if r.returncode != 0:
    print(f'\n{fails} FALHA(S)'); sys.exit(1)
TLJ = json.loads((HF / 'assets' / 'timeline.json').read_text())
DUR = TLJ['duration']
B = {b['id']: b for b in TLJ['beats']}
SG = B['sign']['t0']
idx = (HF / 'index.html').read_text()
hm = re.search(r'<div id="endcard" data-composition-id="endcard" data-composition-src="compositions/endcard.html" data-start="([\d.]+)" data-duration="([\d.]+)"', idx)
ok(hm and near(float(hm.group(1)), 140.6, 1e-6) and near(float(hm.group(2)), 4.4, 1e-6) and near(SG, 140.6, 1e-6) and near(DUR, 145, 1e-6),
   f'composição endcard com início em 140,6 s e 4,4 s, até o fim do filme ({hm and hm.groups()}; sign {SG}; duração {DUR})')
EC = (HF / 'compositions' / 'endcard.html').read_text() if (HF / 'compositions' / 'endcard.html').exists() else ''
CSS = re.sub(r'\s+', ' ', EC.split('</style>')[0]) if EC else ''
_dec = json.JSONDecoder()
TW = []                                 # (seletor, de, para, instante relativo à cartela)
for line in EC.splitlines():
    line = line.strip()
    if not line.startswith('tl.fromTo('): continue
    s, i, args = line[len('tl.fromTo('):], 0, []
    for _ in range(4):
        while s[i] in ', ': i += 1
        v, i = _dec.raw_decode(s, i); args.append(v)
    TW.append((args[0], args[1], args[2], float(args[3])))
def tw(sel, pred=lambda f, t: True): return [(f, t, at) for s, f, t, at in TW if s == sel and pred(f, t)]
def one(sel, a, b, at, dur, ease):
    """Existe um tween de sel com exatamente estes de/para (subconjunto), instante, duração e curva?"""
    for f, t, x in tw(sel):
        if all(f.get(k) == v for k, v in a.items()) and all(t.get(k) == v for k, v in b.items()) and near(x, at) and near(t.get('duration'), dur) and t.get('ease') == ease: return True
    return False
def rule(sel):
    m = re.search(r'(?:^|[\s}])' + re.escape(sel) + r'\s*\{([^}]*)\}', CSS)
    return m.group(1).replace(' ', '') if m else ''
def px(rule_s, prop):
    m = re.search(rf'(?:^|;){prop}:(-?[\d.]+)px', rule_s)
    return float(m.group(1)) if m else None
def attrs(tag_id):
    m = re.search(rf'<[a-z]+ id="{re.escape(tag_id)}"([^>]*)>', EC)
    return dict(re.findall(r'([\w:-]+)="([^"]*)"', m.group(1))) if m else {}
def style(tag_id):
    return {k.strip(): v.strip() for k, v in (d.split(':', 1) for d in attrs(tag_id).get('style', '').split(';') if ':' in d)}
ok(bool(EC) and EC.lstrip().startswith('<template>') and 'window.__timelines["endcard"]' in EC, 'endcard.html no contrato do HyperFrames')

# 1. fundo
bg = rule('#ec-bg')
ok('background:radial-gradient(ellipseat50%40%,rgba(4,52,70,0.55)0%,rgba(2,30,42,0.88)60%,rgba(1,16,22,0.97)100%)' in bg and 'opacity:0' in bg
   and one('#ec-bg', {'opacity': 0}, {'opacity': 1}, 0, 0.8, 'power2.inOut'),
   'fundo: gradiente radial em elipse (50% 40%) 0,55 → 0,88 (60%) → 0,97, opacidade 0→1 em 0,8 s power2.inOut')

# 2. mar
SEA = [(820, 26, 2, 0.0, 0.92, '#0d6f86', '#02202c', -760), (860, 22, 3, 1.2, 0.85, '#0b5a73', '#021a24', -1080),
       (905, 18, 2, 2.4, 0.90, '#094a60', '#01141c', -1450), (950, 14, 4, 0.7, 0.95, '#073a4c', '#010f15', -1900)]
yfx = lambda yb, A, k, ph, x: yb + A * sin(2 * pi * k * x / 1920 + ph) + 0.35 * A * sin(2 * pi * 2 * k * x / 1920 + 1.7 * ph)
def pts(d):
    return [(float(a), float(b)) for a, b in re.findall(r'[ML]\s*(-?[\d.]+)[ ,](-?[\d.]+)', d)]
sea_bad = []
order = [m.group(1) for m in re.finditer(r'<svg id="(ec-s\d)"', EC)]
if order != ['ec-s1', 'ec-s2', 'ec-s3', 'ec-s4']: sea_bad.append(f'ordem {order}')
for n, (yb, A, k, ph, op, c0, c1, dx) in enumerate(SEA, 1):
    sv = re.search(rf'<svg id="ec-s{n}"([^>]*)>(.*?)</svg>', EC, re.S)
    if not sv: sea_bad.append(f's{n} ausente'); continue
    at = dict(re.findall(r'([\w:-]+)="([^"]*)"', sv.group(1))); inner = sv.group(2)
    if at.get('width') != '3840' or at.get('viewBox') != '0 0 3840 1200': sea_bad.append(f's{n}: largura {at.get("width")}')
    if not re.search(rf'opacity:\s*{op}\b', at.get('style', '')): sea_bad.append(f's{n}: opacidade')
    g = re.search(r'<linearGradient id="([^"]+)" x1="0" y1="0" x2="0" y2="1">\s*<stop offset="0" stop-color="([^"]+)"/>\s*<stop offset="1" stop-color="([^"]+)"/>', inner)
    if not g or (g.group(2).lower(), g.group(3).lower()) != (c0, c1): sea_bad.append(f's{n}: gradiente {g and g.groups()}')
    fl = re.search(r'<path class="ec-wave" d="([^"]+)" fill="url\(#([^)]+)\)"', inner)
    cr = re.search(r'<path class="ec-crest" d="([^"]+)" fill="none" stroke="rgba\(160,240,250,0\.55\)" stroke-width="2"', inner)
    if not fl or not cr or (g and fl.group(2) != g.group(1)): sea_bad.append(f's{n}: contorno/crista'); continue
    P1, P2 = pts(fl.group(1)), pts(cr.group(1))
    xs_ = [p[0] for p in P1[:-2]]
    if xs_ != [24.0 * i for i in range(161)] or P1[-2:] != [(3840.0, 1200.0), (0.0, 1200.0)] or not fl.group(1).rstrip().endswith('Z'): sea_bad.append(f's{n}: pontos a cada 24 px fechados em 1200')
    elif P2 != P1[:-2]: sea_bad.append(f's{n}: crista ≠ contorno')
    else:
        for x in (0, 480, 1368, 2400, 3840):
            y = dict(P1[:-2])[float(x)]
            if abs(y - yfx(yb, A, k, ph, x)) > 0.02: sea_bad.append(f's{n}: y({x}) = {y} ≠ {yfx(yb, A, k, ph, x):.2f}')
    if not one(f'#ec-s{n}', {'x': 0}, {'x': dx}, 0, 4.4, 'none'): sea_bad.append(f's{n}: deslize {dx} linear em 4,4 s')
ok(not sea_bad, f'mar: 4 camadas de 3840 px da tabela, pontos a cada 24 px, contorno da fórmula, crista de 2 px e deslizes lineares ({"; ".join(sea_bad[:4]) or "ok"})')
ok(one('#ec-sea', {'y': 420}, {'y': 0}, 0.05, 1.1, 'power3.out') and one('#ec-sea', {'y': 0}, {'y': 60}, 2.4, 2.0, 'sine.inOut'),
   'mar: sobe de +420 a 0 em 1,1 s power3.out aos 0,05 s e assenta mais 60 px em 2,0 s sine.inOut aos 2,4 s')

# 3. anéis
rg_bad = []
for i, t0 in enumerate((0.45, 0.80, 1.15)):
    a = attrs(f'ec-r{i}')
    if (a.get('cx'), a.get('cy'), a.get('r'), a.get('fill'), a.get('stroke'), a.get('stroke-width')) != ('960', '420', '0', 'none', 'rgba(143,195,71,0.6)', '2'): rg_bad.append(f'r{i}: {a}')
    if not (one(f'#ec-r{i}', {'attr': {'r': 0}}, {'attr': {'r': 760}}, t0, 2.1, 'power2.out') and one(f'#ec-r{i}', {'opacity': 0}, {'opacity': 0.75}, t0, 0.6, 'sine.inOut')
            and one(f'#ec-r{i}', {'opacity': 0.75}, {'opacity': 0}, t0 + 0.6, 1.5, 'power1.in')): rg_bad.append(f'r{i}: tempos')
ok(not rg_bad, f'3 anéis em (960, 420) aos 0,45/0,80/1,15 s: raio 0→760 em 2,1 s power2.out, 0→0,75 em 0,6 s e 0 em 1,5 s power1.in ({"; ".join(rg_bad[:3]) or "ok"})')

# 4. logo e peças
lg = rule('#ec-logo'); S = 0.43
ok(near(px(lg, 'left'), 530, 0.6) and near(px(lg, 'top'), 286, 0.01) and near(px(lg, 'width'), LW * S, 0.6),
   f'logo a 0,43 do original, centralizado (left 530) e com topo a 286 px ({px(lg, "left")}, {px(lg, "top")}, {px(lg, "width")})')
pc_bad = []
for i, p in enumerate(PC):
    st = style(f'ec-p{i}')
    box = [float(st.get(k, 'nan').replace('px', '') or 'nan') for k in ('left', 'top', 'width', 'height')]
    if any(not near(v, S * w0, 0.6) for v, w0 in zip(box, (p['x'], p['y'], p['w'], p['h']))): pc_bad.append(f'p{i}: caixa {box}')
    if f'<img id="ec-pi{i}" src="{p["file"]}"' not in EC: pc_bad.append(f'p{i}: imagem')
    sgn = 1 if i % 2 == 0 else -1
    if not one(f'#ec-p{i}', {'opacity': 0, 'x': sgn * (120 + 18 * i), 'y': 420 + (i % 3) * 60, 'rotation': sgn * 24, 'scale': 0.7},
               {'opacity': 1, 'x': 0, 'y': 0, 'rotation': 0, 'scale': 1}, 0.9 + 0.08 * i, 1.0, 'back.out(1.6)'): pc_bad.append(f'p{i}: entrada')
    # o desfoque não pode passar de 0 (back.out ultrapassa o alvo e blur negativo invalida o filtro): mesma janela, sem ultrapassar
    fl = tw(f'#ec-pi{i}', lambda f, t: f.get('filter', '').replace(' ', '').startswith('blur(8px)') and t.get('filter', '').replace(' ', '') == 'blur(0px)drop-shadow(0px0px14pxrgba(160,240,250,0.35))')
    if not fl or not near(fl[0][2], 0.9 + 0.08 * i) or not near(fl[0][1].get('duration'), 1.0) or fl[0][1].get('ease') != 'power3.out': pc_bad.append(f'p{i}: desfoque/brilho')
ok(len(PC) == 9 and not pc_bad, f'peças: 0,08 s entre elas a partir de 0,9 s, 1,0 s back.out(1.6), x ±(120 + 18i) alternado, y +420 + (i % 3)·60, ±24°, escala 0,7, desfoque 8 px → brilho ({"; ".join(pc_bad[:4]) or "ok"})')

# 5. clarão
fr = rule('#ec-flash')
sx0, sy0 = min(p['x'] for p in PC) if PC else 0, min(p['y'] for p in PC) if PC else 0
sx1, sy1 = max(p['x'] + p['w'] for p in PC) if PC else 0, max(p['y'] + p['h'] for p in PC) if PC else 0
cx = 530 + S * (sx0 + sx1) / 2
fl, ft, fw = px(fr, 'left'), px(fr, 'top'), px(fr, 'width')
ok(fw == 900 and px(fr, 'height') == 900 and 'border-radius:50%' in fr and 'radial-gradient(circle,rgba(220,255,160,0.55)0%,rgba(63,208,224,0.18)35%,transparent65%)' in fr
   and fl is not None and near(fl + 450, cx, 2) and ft is not None and near(ft + 450, 380, 0.01),
   f'clarão: círculo de 900 px no centro do símbolo (x {cx:.0f}), centro a 380 px, gradiente 0,55 → 0,18 (35%) → transparente (65%) ({fl}, {ft})')
ok(one('#ec-flash', {'scale': 0.25, 'opacity': 0}, {'scale': 1.1, 'opacity': 1}, 2.05, 0.75, 'sine.inOut') and one('#ec-flash', {'opacity': 1}, {'opacity': 0}, 2.8, 0.9, 'power2.in'),
   'clarão: escala 0,25→1,1 e opacidade 0→1 em 0,75 s sine.inOut aos 2,05 s; some em 0,9 s power2.in aos 2,8 s')

# 6. nome e selo
def placed(tag, p):
    st = style(tag)
    box = [float(st.get(k, 'nan').replace('px', '') or 'nan') for k in ('left', 'top', 'width', 'height')]
    return p is not None and all(near(v, S * w0, 0.6) for v, w0 in zip(box, (p['x'], p['y'], p['w'], p['h'])))
ok(placed('ec-name', NM.get('name')) and 'src="assets/brand/pieces/name.png"' in EC
   and one('#ec-name', {'clipPath': 'inset(0 100% 0 0)', 'opacity': 0}, {'clipPath': 'inset(0 0% 0 0)', 'opacity': 1}, 2.45, 0.7, 'power3.inOut'),
   'nome: na caixa do logo, revelado da esquerda para a direita (inset 100% → 0%) com opacidade em 0,7 s power3.inOut aos 2,45 s')
ok(placed('ec-log', NM.get('log')) and 'src="assets/brand/pieces/log.png"' in EC
   and one('#ec-log', {'y': 18, 'scale': 0.6, 'opacity': 0}, {'y': 0, 'scale': 1, 'opacity': 1}, 3.05, 0.45, 'back.out(3)'),
   'selo LOG: y 18→0, escala 0,6→1 e opacidade 0→1 em 0,45 s back.out(3) aos 3,05 s')

# 7. linha e lema
ln = rule('#ec-line')
ok(px(ln, 'width') == 300 and px(ln, 'height') == 3 and near(px(ln, 'left'), 810, 0.01) and near(px(ln, 'top'), 638.5, 0.01)
   and 'linear-gradient(90deg,#8fc347,#3fd0e0)' in ln and 'box-shadow:0014px#8fc347' in ln and 'transform-origin:50%50%' in ln
   and one('#ec-line', {'scaleX': 0}, {'scaleX': 1}, 3.15, 0.6, 'power2.inOut'),
   'linha 300×3 px centrada em y = 640, #8fc347→#3fd0e0 com brilho, scaleX 0→1 do centro em 0,6 s power2.inOut aos 3,15 s')
lm = rule('#ec-lema')
fm, lt = re.search(r"font:60040px/([\d.]+)px'Montserrat'", lm), px(lm, 'top')
ok(fm is not None and lt is not None and near(lt + float(fm.group(1)) / 2, 672, 0.01) and re.search(r'(?:^|;)color:(#fff|#ffffff|white)(;|$)', lm, re.I) is not None
   and 'text-align:center' in lm and px(lm, 'left') == 0 and px(lm, 'width') == 1920,
   f'lema centrado em y = 672, Montserrat 600 de 40 px, branco ({lm[:160]})')
want = 'Seu parceiro estratégico para operações offshore'.split()
words = re.findall(r'<span id="ec-w(\d)" class="w( em)?">([^<]*)</span>', EC)
wbad = [] if [w for _, _, w in words] == want and [int(j) for j, _, _ in words] == list(range(6)) else [f'palavras {[w for _, _, w in words]}']
for j in range(6):
    if not one(f'#ec-w{j}', {'opacity': 0, 'y': 22, 'filter': 'blur(6px)'}, {'opacity': 1, 'y': 0, 'filter': 'blur(0px)'}, 3.25 + 0.06 * j, 0.45, 'power3.out'): wbad.append(f'w{j}')
ok(not wbad, f'lema palavra a palavra aos 3,25 s: opacidade 0→1, y 22→0, desfoque 6→0 em 0,45 s power3.out, 0,06 s entre palavras ({"; ".join(wbad) or "ok"})')
em = rule('.em')
ok([w for _, e, w in words if e] == ['estratégico'] and re.search(r'<span id="ec-k"[^>]*>\s*<span id="ec-w2" class="w em">estratégico</span>\s*</span>', EC) is not None
   and 'color:#c6f25a' in em and 'font-weight:800' in em and 'text-shadow:0022pxrgba(198,242,90,0.45)' in em
   and any(f.get('scale') == 0.9 and t.get('scale') == 1 and t.get('ease') == 'back.out(3)' and near(at, 3.55) for f, t, at in tw('#ec-k')),
   '"estratégico" em #c6f25a, 800 e text-shadow 0 0 22px rgba(198,242,90,0.45), com escala 0,9→1 em back.out(3) aos 3,55 s')
SEA_SEL = {'#ec-sea'} | {f'#ec-s{n}' for n in range(1, 5)}
late = [f'{s} {at}+{t.get("duration")}' for s, f, t, at in TW if s not in SEA_SEL and at + t.get('duration', 0) > 4.0 + 0.011]
end = [f'{s} {at}+{t.get("duration")}' for s, f, t, at in TW if at + t.get('duration', 0) > 4.4 + 0.011]
ok(TW and not late and not end, f'tudo parado depois de 4,0 s (só o mar desliza e assenta até 4,4 s) ({"; ".join((late + end)[:3]) or "ok"})')
root = rule('#root')
ok('background' not in root and all(float(a) < 1 for a in re.findall(r'rgba\([\d,]+,(0?\.\d+|1)\)', bg)) and 'data-start="0" data-duration="4.4"' in EC,
   'a cena da partida continua visível por baixo (fundo translúcido, raiz sem fundo) durante os 4,4 s')

# ---- título, eventos e marca ----
tt = [t for t in TLJ.get('titles', []) if t['beat'] == 'sign']
ok(len(tt) == 1 and tt[0]['file'] == 'compositions/endcard.html' and [w['w'] for w in tt[0]['words']] == want
   and all(near(w['t'], SG + 3.25 + 0.06 * j) for j, w in enumerate(tt[0]['words'])) and near(tt[0]['t_out'], DUR),
   f'timeline.json › titles: o lema da cartela com os tempos de cada palavra ({len(tt)})')
EV = TLJ.get('motionEvents') or []
evs = lambda kind: sorted(e['t'] for e in EV if e['kind'] == kind and SG - 1e-6 <= e['t'] <= DUR)
need = {'curtain': [SG + 0.05], 'logo': [SG + 0.9], 'trace': [SG + 2.45, SG + 3.15], 'slot': [SG + 3.05], 'keyword': [SG + 3.55],
        'word': [SG + 3.25 + 0.06 * j for j in range(6)]}
ebad = [f'{k}: {evs(k)}' for k, ts in need.items() if len(evs(k)) != len(ts) or any(not near(a, b) for a, b in zip(evs(k), ts))]
ok(not ebad, f'motionEvents da cartela: mar, logo, nome, selo, linha, palavras e palavra-chave ({"; ".join(ebad) or "ok"})')
ok(bool(re.search(r"@font-face\s*\{[^}]*font-family:\s*'Montserrat'[^}]*assets/fonts/Montserrat-\d+\.woff2", EC)) and 'Inter' not in EC and 'Instrument Serif' not in EC
   and not re.search(r'#ff6a1a|255,\s*106,\s*26', EC, re.I) and 'logo-oceanpact-log-white.png' not in EC and 'ec-r0" d=' not in EC,
   'Montserrat local, sem fontes, laranja, logo inteiro nem cortina de faixas da cartela v1')

print(f'\n{fails} FALHA(S)' if fails else '\nTUDO OK')
sys.exit(1 if fails else 0)
