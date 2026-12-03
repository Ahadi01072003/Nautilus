#!/usr/bin/env bash
# tools/compose.sh <frames_dir> <fps> <saida.mp4> [qualidade_hf]
# 1) codifica a camada 3D (quadros JPEG) em hf/assets/world.mp4
# 2) monta vídeo + títulos + cartela final + trilha com o HyperFrames (index.html)
# 3) gera a versão leve para envio
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FR="$1"; FPS="$2"; OUT="$3"; Q="${4:-looks}"
[ -n "${SKIP_WORLD:-}" ] || ffmpeg -y -loglevel error -framerate "$FPS" -i "$FR/f%05d.jpg" -c:v libx264 -preset slow -crf 14 -pix_fmt yuv420p -r "$FPS" "$ROOT/hf/assets/world.mp4"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$ROOT/hf/assets/world.mp4"
# o index-3d.html (harness do 3D) não pode ser descoberto como segunda raiz durante a montagem: monta-se numa cópia
# de hf/ feita com hardlinks (sem duplicar world.mp4 e os assets) e sem o harness — a árvore versionada fica intacta
STAGE="$ROOT/out/.hf-stage"
rm -rf "$STAGE"; mkdir -p "$STAGE"
cp -al "$ROOT/hf/." "$STAGE/"
rm -f "$STAGE/index-3d.html"
trap 'rm -rf "$STAGE"' EXIT
cd "$STAGE"
rm -f "$OUT"
# CLI do HyperFrames pela skill local do projeto (.claude/skills/hyperframes); log completo ao lado da saída
node "$ROOT/.claude/skills/hyperframes/scripts/plugin-cli.mjs" render --fps "$FPS" --quality "$Q" --workers "${HF_WORKERS:-3}" -o "$OUT" > "$OUT.log" 2>&1 || true
grep -E "Render complete|rendered in|◇|rror" "$OUT.log" || true
[ -s "$OUT" ] || { echo "render do HyperFrames falhou (veja $OUT.log)"; exit 1; }
LEVE="${OUT%.mp4}-leve.mp4"
ffmpeg -y -loglevel error -i "$OUT" -c:v libx264 -preset slow -crf 26 -c:a aac -b:a 160k -movflags +faststart "$LEVE"
for f in "$OUT" "$LEVE"; do echo "$f: $(du -h "$f" | cut -f1) · $(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate -of csv=p=0 "$f") · $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f") s · áudio: $(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 "$f" || echo nenhum)"; done
