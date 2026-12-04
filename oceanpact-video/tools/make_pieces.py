#!/usr/bin/env python3
# python3 tools/make_pieces.py — recorta o logo OceanPact LOG (hf/assets/brand/logo-oceanpact-log-white.png) para a cartela
# final (spec v2 §10 item 4; Task 19):
#   • as 9 ondas do símbolo, uma peça por componente conexo do alfa → hf/assets/brand/pieces/p0.png … p8.png;
#   • o nome "OceanPact" → pieces/name.png e o selo "LOG" → pieces/log.png;
#   • hf/assets/brand/pieces.json = [{ id, kind, file, x, y, w, h }] com a caixa de cada recorte nas coordenadas do logo
#     original (kind: piece, name ou log; as peças na ordem de cima para baixo, da esquerda para a direita).
# Cada recorte guarda os pixels originais (borda suavizada incluída) só dentro do próprio componente, dilatado 2 px: as peças
# remontadas nas suas caixas refazem o logo.
import json, sys
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / 'hf' / 'assets' / 'brand'
SRC = BRAND / 'logo-oceanpact-log-white.png'
OUT = BRAND / 'pieces'
SYMBOL_MAX_Y = 470     # o símbolo acaba acima da base das letras de "OceanPact" (y ≈ 530) no logo de 2000×667
LOG_MIN_Y = 540        # o selo "LOG" fica abaixo do nome

def components(a, thr=40, min_px=60):
    h, w = a.shape
    lab = np.zeros((h, w), np.int32); out = []
    on = a > thr
    for y, x in zip(*np.nonzero(on)):
        if lab[y, x]: continue
        n = len(out) + 1; q = deque([(x, y)]); lab[y, x] = n; pix = []
        while q:
            cx, cy = q.popleft(); pix.append((cx, cy))
            for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                if 0 <= nx < w and 0 <= ny < h and on[ny, nx] and not lab[ny, nx]: lab[ny, nx] = n; q.append((nx, ny))
        out.append((n, np.array(pix)))
    return [(n, p) for n, p in out if len(p) >= min_px], lab

def crop(im, alpha, lab_ids, lab):
    """Recorte dos componentes lab_ids: alfa original dentro da máscara dilatada 2 px; caixa justa no logo original."""
    mask = Image.fromarray((np.isin(lab, lab_ids) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    a = (np.array(mask).astype(np.float32) / 255) * alpha
    ys, xs = np.nonzero(a > 0)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
    rgba = np.array(im).copy(); rgba[:, :, 3] = a.astype(np.uint8)
    return Image.fromarray(rgba[y0:y1, x0:x1]), (x0, y0, x1 - x0, y1 - y0)

def main():
    im = Image.open(SRC).convert('RGBA')
    alpha = np.array(im)[:, :, 3].astype(np.float32)
    comps, lab = components(np.array(im)[:, :, 3])
    info = [(n, int(p[:, 0].min()), int(p[:, 1].min()), int(p[:, 0].max()), int(p[:, 1].max())) for n, p in comps]   # (rótulo, caixa)
    sym = sorted([c for c in info if c[4] < SYMBOL_MAX_Y], key=lambda c: (c[2], c[1]))
    log = [c for c in info if c[2] >= LOG_MIN_Y]
    name = [c for c in info if c not in sym and c not in log]
    if len(sym) != 9: raise SystemExit(f'esperava 9 ondas no símbolo, achei {len(sym)}')
    OUT.mkdir(exist_ok=True)
    rows = []
    for k, c in enumerate(sym):
        piece, (x, y, w, h) = crop(im, alpha, [c[0]], lab)
        piece.save(OUT / f'p{k}.png', optimize=True)
        rows.append({'id': f'p{k}', 'kind': 'piece', 'file': f'assets/brand/pieces/p{k}.png', 'x': x, 'y': y, 'w': w, 'h': h})
    for kind, group in (('name', name), ('log', log)):
        piece, (x, y, w, h) = crop(im, alpha, [c[0] for c in group], lab)
        piece.save(OUT / f'{kind}.png', optimize=True)
        rows.append({'id': kind, 'kind': kind, 'file': f'assets/brand/pieces/{kind}.png', 'x': x, 'y': y, 'w': w, 'h': h})
    (BRAND / 'pieces.json').write_text(json.dumps(rows, ensure_ascii=False, indent=2) + '\n')
    print(f'{len(sym)} peças, nome ({len(name)} letras) e selo ({len(log)} letras) → {OUT.relative_to(ROOT)}')

if __name__ == '__main__':
    main()
