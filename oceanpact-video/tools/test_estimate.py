# python3 tools/test_estimate.py — ferramentas da prévia v2 (Task 21):
#   • estimate_render.py <s_por_quadro_por_processo> <quadros> <processos>: horas de render; código 3 acima de 2,5 h
#     (1,0 s × 4350 quadros em 4 processos ≈ 0,3 h → código 0; 10 s → > 2,5 h → código 3);
#   • contact_sheet.py <mp4>: um quadro por segundo numa folha e a lista de quadros vazios (variância de bordas abaixo do
#     limiar) — um segundo preto no meio de um vídeo sintético tem de ser marcado, e só ele.
import json, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / 'tools'
fails = 0
def ok(c, m):
    global fails
    if not c: fails += 1
    print('PASS' if c else 'FAIL', m)

sys.path.insert(0, str(TOOLS))
try:
    from estimate_render import estimate
    h0, c0 = estimate(1.0, 4350, 4)
    h1, c1 = estimate(10, 4350, 4)
except Exception as ex:
    h0 = c0 = h1 = c1 = None
    print('erro ao importar estimate_render:', ex)
ok(h0 is not None and abs(h0 - 0.302) < 0.01 and c0 == 0, f'estimate(1,0, 4350, 4) ≈ 0,3 h e código 0 ({h0}, {c0})')
ok(h1 is not None and h1 > 2.5 and c1 == 3, f'estimate(10, 4350, 4) > 2,5 h e código 3 ({h1}, {c1})')
r0 = subprocess.run([sys.executable, str(TOOLS / 'estimate_render.py'), '1.0', '4350', '4'], capture_output=True, text=True)
r1 = subprocess.run([sys.executable, str(TOOLS / 'estimate_render.py'), '10', '4350', '4'], capture_output=True, text=True)
ok(r0.returncode == 0 and '0,3' in r0.stdout and r1.returncode == 3 and '3,0' in r1.stdout,
   f'linha de comando imprime as horas e sai com 0 / 3 ({r0.returncode}: {r0.stdout.strip()[:80]} · {r1.returncode}: {r1.stdout.strip()[:80]})')

# vídeo sintético de 4 s: padrão de teste, um segundo preto (2º segundo), padrão de novo
with tempfile.TemporaryDirectory() as td:
    td = Path(td); mp4 = td / 'sintetico.mp4'
    f = ('testsrc2=s=640x360:r=30:d=1[a];color=c=black:s=640x360:r=30:d=1[b];testsrc2=s=640x360:r=30:d=2[c];'
         '[a][b][c]concat=n=3:v=1:a=0[v]')
    g = subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-filter_complex', f, '-map', '[v]', '-pix_fmt', 'yuv420p', str(mp4)], capture_output=True, text=True)
    ok(g.returncode == 0, f'vídeo sintético gerado ({g.stderr.strip()[:120] or "ok"})')
    cs = subprocess.run([sys.executable, str(TOOLS / 'contact_sheet.py'), str(mp4), '--out', str(td / 'folha')], capture_output=True, text=True, timeout=300)
    rep = None
    for line in reversed(cs.stdout.splitlines()):
        if line.startswith('{'):
            try: rep = json.loads(line); break
            except ValueError: pass
    ok(rep is not None and rep.get('frames') == 4, f'contact_sheet: 1 quadro por segundo ({rep and rep.get("frames")} quadros; {cs.stderr.strip()[-160:] or "ok"})')
    ok(rep is not None and rep.get('empty') == [1], f'contact_sheet marca o segundo preto como vazio, e só ele ({rep and rep.get("empty")})')
    ok(rep is not None and Path(rep.get('sheet', '')).is_file() and len(list((td / 'folha').glob('s*.jpg'))) == 4, 'folha de contato e quadros por segundo gravados')
    ok(cs.returncode == 4, f'contact_sheet sai com código 4 quando há quadro vazio ({cs.returncode})')

print(f'\n{fails} FALHA(S)' if fails else '\nTUDO OK')
sys.exit(1 if fails else 0)
