# python3 tools/estimate_render.py <s_por_quadro_por_processo> <quadros> <processos> — estimativa do render da camada 3D
# (Task 21). Imprime as horas previstas e sai com código 3 se passar de 2,5 h: a prévia para e o executor pergunta ao
# cliente antes de seguir (tools/preview.sh; FORCE=1 segue mesmo assim).
import sys

LIMIT_H = 2.5

def estimate(s_per_frame, frames, procs):
    """Horas de render com `procs` processos em paralelo, cada quadro levando `s_per_frame` s num processo; e o código de
    saída (0 dentro do limite, 3 acima de 2,5 h)."""
    h = float(s_per_frame) * int(frames) / max(1, int(procs)) / 3600.0
    return h, (3 if h > LIMIT_H else 0)

def fmt(x, nd=1):
    return f'{x:.{nd}f}'.replace('.', ',')

if __name__ == '__main__':
    if len(sys.argv) != 4:
        print('uso: python3 tools/estimate_render.py <s_por_quadro_por_processo> <quadros> <processos>'); sys.exit(2)
    s, n, p = float(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    h, code = estimate(s, n, p)
    print(f'estimativa: {fmt(h)} h ({fmt(h * 60, 0)} min) para {n} quadros a {fmt(s, 2)} s por quadro em {p} processos'
          + (f' — acima de {fmt(LIMIT_H)} h: confirmar com o cliente antes de renderizar' if code else ''))
    sys.exit(code)
