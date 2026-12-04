#!/usr/bin/env bash
# npm run preview — prévia completa (spec: "tudo pronto, só com qualidade menor"): 3D em quality=preview a 30 fps.
#   1) trilha: timeline (eventos de áudio) → hf/assets/audio/trilha.wav
#   2) medição: 12 quadros no meio de cada um dos 8 atos (P de cada vez) e estimativa (tools/estimate_render.py); acima de
#      2,5 h a prévia PARA com código 3 e o executor pergunta ao cliente (FORCE=1 segue; SKIP_ESTIMATE=1 pula a medição).
#      Os quadros medidos são quadros do filme: a passada principal os pula
#   3) camada 3D + HUD em P processos paralelos (render_world.cjs; retomável: quadros já feitos são pulados)
#   4) montagem no HyperFrames (títulos, cartões, cartela, trilha) → out/oceanpact-estaleiro-previa-30fps.mp4 (+ -leve)
#   5) conferência: tools/check_render.py, tools/contact_sheet.py (1 quadro por segundo, quadros vazios) e
#      tools/integrity_views.cjs (objeto que some, face aberta)
# Variáveis: FPS (30), P (processos, 4), Q3D (preview|final), OUT, FR (pasta dos quadros).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
FPS="${FPS:-30}"; P="${P:-4}"; Q3D="${Q3D:-preview}"
OUT="${OUT:-$ROOT/out/oceanpact-estaleiro-previa-${FPS}fps.mp4}"
FR="${FR:-$ROOT/frames/${Q3D}-${FPS}fps}"
mkdir -p "$FR" "$(dirname "$OUT")"
T0=$(date +%s)
node tools/export_timeline.mjs
python3 tools/make_audio.py
DUR=$(node -e "console.log(JSON.parse(require('fs').readFileSync('hf/assets/timeline.json')).duration)")
TOTAL=$(node -e "console.log(Math.round($DUR * $FPS))")
render_range() {   # render_range <início> <fim> <índice do log>
  NODE_PATH=/opt/node-tools/node_modules node tools/render_world.cjs "$FR" "$1" "$2" "$FPS" "$Q3D" > "$FR/log-$3.txt" 2>&1
}
if [ -z "${SKIP_ESTIMATE:-}" ]; then
  # 12 quadros no meio de cada ato; só entram na medição os atos cujos quadros ainda não existem (retomada)
  MIDS=$(node -e "const t=JSON.parse(require('fs').readFileSync('hf/assets/timeline.json','utf8')),a=t.acts;console.log(a.map((x,i)=>Math.round((x.t0+(a[i+1]?a[i+1].t0:t.duration))/2*$FPS)-6).join(' '))")
  TODO=()
  for m in $MIDS; do [ -e "$FR/$(printf 'f%05d.jpg' "$m")" ] || TODO+=("$m"); done
  if [ "${#TODO[@]}" -gt 0 ]; then
    echo "medição: 12 quadros em ${#TODO[@]} atos ($P de cada vez)"
    k=0
    while [ "$k" -lt "${#TODO[@]}" ]; do
      pids=()
      for m in "${TODO[@]:$k:$P}"; do render_range "$m" $((m + 12)) "med-$m" & pids+=($!); done
      for p in "${pids[@]}"; do wait "$p" || true; done
      k=$((k + P))
    done
    # tempo por quadro por processo: intervalo entre o 1º e o 12º arquivo de cada ato (sem o setup do navegador), média
    SPF=$(python3 - "$FR" "${TODO[@]}" <<'PY'
import os, sys
fr, mids = sys.argv[1], [int(x) for x in sys.argv[2:]]
v = []
for m in mids:
    ts = sorted(os.path.getmtime(os.path.join(fr, f'f{f:05d}.jpg')) for f in range(m, m + 12) if os.path.exists(os.path.join(fr, f'f{f:05d}.jpg')))
    if len(ts) >= 2: v.append((ts[-1] - ts[0]) / (len(ts) - 1))
print(f'{sum(v) / len(v):.3f}' if v else '0')
PY
)
    echo "medição: $SPF s por quadro por processo (média de ${#TODO[@]} atos)"
    code=0; python3 tools/estimate_render.py "$SPF" "$TOTAL" "$P" || code=$?
    if [ "$code" -eq 3 ] && [ -z "${FORCE:-}" ]; then
      echo "PARADO: o render passa de 2,5 h. Confirme com o cliente e rode de novo com FORCE=1 (os quadros medidos ficam)."
      exit 3
    fi
  fi
fi
echo "camada 3D: $TOTAL quadros a $FPS fps ($Q3D) em $P processos → $FR"
for pass in 1 2; do                                     # 2ª passada só refaz quadros que faltarem (processo que caiu)
  pids=()
  for i in $(seq 0 $((P - 1))); do
    a=$(( TOTAL * i / P )); b=$(( TOTAL * (i + 1) / P ))
    render_range "$a" "$b" "$i" &
    pids+=($!)
  done
  for p in "${pids[@]}"; do wait "$p" || true; done
  N=$(ls "$FR" | grep -c '^f[0-9]*\.jpg$' || true)
  echo "passada $pass: $N/$TOTAL quadros"
  [ "$N" -ge "$TOTAL" ] && break
done
[ "$N" -ge "$TOTAL" ] || { echo "faltam quadros (veja $FR/log-*.txt)"; exit 1; }
T1=$(date +%s)
echo "3D pronto em $(( (T1 - T0) / 60 )) min · $(node -e "console.log(($T1 - $T0) * $P / $TOTAL)" | cut -c1-5) s por quadro por processo"
bash tools/compose.sh "$FR" "$FPS" "$OUT" "${HFQ:-looks}"
T2=$(date +%s)
echo "montagem em $(( (T2 - T1) / 60 )) min · total $(( (T2 - T0) / 60 )) min"
fails=0
python3 tools/check_render.py "$OUT" "$FPS" || fails=$((fails + 1))
OPEN=$(node -e "const t=JSON.parse(require('fs').readFileSync('hf/assets/timeline.json','utf8'));console.log(t.beats.find(b=>b.id==='under-open').t0)")
python3 tools/contact_sheet.py "$OUT" --ignore-before "$OPEN" || fails=$((fails + 1))   # a abertura (faísca e símbolo) é sobre o preto
node tools/integrity_views.cjs "$ROOT/out/integridade" || fails=$((fails + 1))
[ "$fails" -eq 0 ] && echo "PRÉVIA OK: $OUT" || { echo "PRÉVIA COM $fails CONFERÊNCIA(S) EM FALHA: $OUT"; exit 1; }
