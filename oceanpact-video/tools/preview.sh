#!/usr/bin/env bash
# npm run preview — prévia completa (spec: "tudo pronto, só com qualidade menor"): 3D em quality=preview a 30 fps.
#   1) trilha: timeline (eventos de áudio) → hf/assets/audio/trilha.wav
#   2) camada 3D + HUD em P processos paralelos (render_world.cjs; retomável: quadros já feitos são pulados)
#   3) montagem no HyperFrames (títulos, selos, cartela, trilha) → out/oceanpact-estaleiro-previa-30fps.mp4 (+ -leve)
#   4) conferência (tools/check_render.py)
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
echo "camada 3D: $TOTAL quadros a $FPS fps ($Q3D) em $P processos → $FR"
for pass in 1 2; do                                     # 2ª passada só refaz quadros que faltarem (processo que caiu)
  pids=()
  for i in $(seq 0 $((P - 1))); do
    a=$(( TOTAL * i / P )); b=$(( TOTAL * (i + 1) / P ))
    NODE_PATH=/opt/node-tools/node_modules node tools/render_world.cjs "$FR" "$a" "$b" "$FPS" "$Q3D" > "$FR/log-$i.txt" 2>&1 &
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
python3 tools/check_render.py "$OUT" "$FPS"
