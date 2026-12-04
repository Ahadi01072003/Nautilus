# python3 tools/contact_sheet.py <video.mp4> [--out <pasta>] [--ignore-before <s>] [--cols <n>] — folha de contato de um
# render montado (Task 21): grava um quadro por segundo (s0000.jpg, s0001.jpg, …, o quadro do instante k + 0,5 s) e uma
# folha com todos lado a lado (folha.jpg, com o segundo em cada quadro), e lista os quadros vazios: variância das bordas
# (gradiente da imagem em cinza, 320×180) abaixo do limiar — tela preta, chapada ou lavada. --ignore-before deixa de fora
# a abertura (faísca e símbolo sobre o preto). A última linha é um JSON {frames, empty, sheet, edges}; sai com código 4
# se houver quadro vazio.
import argparse, json, subprocess, sys
from pathlib import Path
import numpy as np

EDGE_VAR_MIN = 6.0      # variância do gradiente (níveis de cinza 0–255) abaixo da qual o quadro é tratado como vazio
W, H = 320, 180

def frames_gray(mp4):
    """Um quadro por segundo (no meio de cada segundo), em cinza 320×180."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(mp4), '-vf', f'fps=1:start_time=0:round=down,scale={W}:{H},format=gray',
                          '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W).astype(np.float32)

def edge_var(g):
    gx = np.abs(np.diff(g, axis=1))[:-1, :]
    gy = np.abs(np.diff(g, axis=0))[:, :-1]
    return float(np.var(gx + gy))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('mp4'); ap.add_argument('--out'); ap.add_argument('--ignore-before', type=float, default=0.0); ap.add_argument('--cols', type=int, default=10)
    a = ap.parse_args()
    mp4 = Path(a.mp4)
    out = Path(a.out) if a.out else mp4.with_name(mp4.stem + '-folha')
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob('s*.jpg'): f.unlink()
    # quadros por segundo em tamanho de revisão (960 px), com o segundo escrito no canto
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(mp4), '-vf', 'fps=1:start_time=0:round=down,scale=960:-2', '-start_number', '0', '-q:v', '3', str(out / 's%04d.jpg')], check=True)
    g = frames_gray(mp4)
    ev = [edge_var(x) for x in g]
    empty = [k for k, v in enumerate(ev) if v < EDGE_VAR_MIN and k + 1 > a.ignore_before]
    n = len(ev); rows = -(-n // a.cols)
    sheet = out / 'folha.jpg'
    draw = "drawtext=text='%{eif\\:n\\:d}s':x=8:y=8:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.55"
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(mp4), '-vf', f'fps=1:start_time=0:round=down,scale=384:216,{draw},tile={a.cols}x{rows}:padding=4:color=black',
                    '-frames:v', '1', '-q:v', '3', str(sheet)], check=True)
    for k in empty: print(f'vazio: {k} s (variância das bordas {ev[k]:.2f} < {EDGE_VAR_MIN})')
    print(f'{n} quadros (1 por segundo) → {out}; folha: {sheet}; vazios: {empty or "nenhum"}')
    print(json.dumps({'frames': n, 'empty': empty, 'sheet': str(sheet), 'edges': [round(v, 2) for v in ev]}))
    sys.exit(4 if empty else 0)

if __name__ == '__main__':
    main()
