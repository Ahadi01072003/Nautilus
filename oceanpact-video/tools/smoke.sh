#!/usr/bin/env bash
# tools/smoke.sh — verifica a cadeia inteira de ferramentas. exit 0 = tudo ok.
#  (a) camada 3D: o Parcel dos Reis do kit renderiza em 4 vistas sem erro de página;
#  (b) camada de motion: o HyperFrames monta uma composição de 1 s com GSAP local,
#      fontes locais e um clipe de vídeo H.264 (como o world.mp4 da camada 3D), em 1920×1080.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
fail() { echo "SMOKE FAIL: $*"; exit 1; }

echo "== (a) 3D: model_shot vessels.js parcelDosReis"
LOG="$TMP/shot.log"
node "$ROOT/tools/model_shot.cjs" vessels.js parcelDosReis "$TMP/parcel.png" '["$tex"]' > "$LOG" 2>&1 || { cat "$LOG"; fail "model_shot saiu com erro"; }
if grep -q "\[pageerror\]\|\[build error\]" "$LOG"; then cat "$LOG"; fail "erro na página do visor"; fi
[ -s "$TMP/parcel.png" ] || fail "PNG do modelo não gerado"
python3 - "$TMP/parcel.png" <<'EOF' || fail "PNG do modelo parece vazio"
import sys
from PIL import Image, ImageStat
im = Image.open(sys.argv[1]).convert('L'); st = ImageStat.Stat(im)
assert im.size == (1920, 1080), im.size
assert st.stddev[0] > 12, f'imagem sem conteúdo (desvio {st.stddev[0]:.1f})'
EOF
echo "   ok ($(du -h "$TMP/parcel.png" | cut -f1))"

echo "== (b) HyperFrames: composição de 1 s com GSAP, fontes e vídeo locais"
C="$TMP/comp"; mkdir -p "$C/assets"
cp "$ROOT/hf/assets/vendor/gsap.min.js" "$C/assets/"
cp -r "$ROOT/hf/assets/fonts" "$C/assets/fonts"
ffmpeg -y -loglevel error -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=1" -c:v libx264 -pix_fmt yuv420p "$C/assets/clip.mp4"
cat > "$C/index.html" <<'EOF'
<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<link rel="stylesheet" href="assets/fonts/fonts.css"><script src="assets/gsap.min.js"></script>
<style>html,body{margin:0;width:1920px;height:1080px;background:#00222f;overflow:hidden}
#v{position:absolute;inset:0;width:1920px;height:1080px;object-fit:cover}
#t{position:absolute;top:470px;width:100%;text-align:center;font:300 96px Inter,sans-serif;color:#eef3f5;opacity:0}
#t em{font-family:'Instrument Serif',serif;font-style:italic;color:#ff6a1a}</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="1" data-width="1920" data-height="1080">
<video id="v" class="clip" src="assets/clip.mp4" data-start="0" data-duration="1" data-track-index="1" muted playsinline></video>
<div id="t" class="clip" data-start="0" data-duration="1" data-track-index="2">Teste da <em>cadeia</em></div></div>
<script>const tl=gsap.timeline({paused:true});tl.to('#t',{opacity:1,y:-20,duration:0.8});window.__timelines={main:tl};</script>
</body></html>
EOF
( cd "$C" && HYPERFRAMES_NO_TELEMETRY=1 npx --prefix "$ROOT" hyperframes render --fps 30 --quality draft -o "$TMP/smoke.mp4" . ) > "$TMP/hf.log" 2>&1 || { tail -30 "$TMP/hf.log"; fail "hyperframes render falhou"; }
[ -s "$TMP/smoke.mp4" ] || { tail -30 "$TMP/hf.log"; fail "MP4 não gerado"; }
DIM="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$TMP/smoke.mp4")"
[ "$DIM" = "1920,1080" ] || fail "dimensão inesperada: $DIM"
# o clipe de vídeo precisa aparecer (testsrc2 é colorido; fundo puro seria #00222f)
ffmpeg -y -loglevel error -ss 0.5 -i "$TMP/smoke.mp4" -frames:v 1 "$TMP/mid.png"
python3 - "$TMP/mid.png" <<'EOF' || fail "o clipe de vídeo não aparece no MP4"
import sys
from PIL import Image, ImageStat
st = ImageStat.Stat(Image.open(sys.argv[1]).convert('RGB'))
assert max(st.stddev) > 30, f'quadro sem o vídeo (desvio {max(st.stddev):.1f})'
EOF
echo "   ok ($DIM, $(du -h "$TMP/smoke.mp4" | cut -f1))"
echo "SMOKE OK"
