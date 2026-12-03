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
# o index-3d.html (harness do 3D) não pode ser descoberto como segunda raiz durante a montagem
mv "$ROOT/hf/index-3d.html" "$ROOT/index-3d.html.hold"
trap 'mv "$ROOT/index-3d.html.hold" "$ROOT/hf/index-3d.html" 2>/dev/null || true' EXIT
cd "$ROOT/hf"
node /root/.claude/skills/hyperframes/scripts/plugin-cli.mjs render --fps "$FPS" --quality "$Q" --workers 3 -o "$OUT" 2>&1 | grep -E "Render complete|rendered in|◇|rror" || true
LEVE="${OUT%.mp4}-leve.mp4"
ffmpeg -y -loglevel error -i "$OUT" -c:v libx264 -preset slow -crf 26 -c:a aac -b:a 160k -movflags +faststart "$LEVE"
for f in "$OUT" "$LEVE"; do echo "$f: $(du -h "$f" | cut -f1) · $(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate -of csv=p=0 "$f") · $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f") s"; done
