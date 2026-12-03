#!/usr/bin/env bash
# Recursos de terceiros da v2, baixados uma vez para o projeto (tudo fica local; nenhuma URL externa no HTML/JS).
#   • Montserrat 400/600/800 (SIL OFL 1.1) do pacote npm @fontsource/montserrat
#   • HDRIs CC0 da Poly Haven, espelhados no repositório do three.js e no pmndrs/drei-assets
# Uso: bash tools/fetch_assets.sh   (idempotente: não baixa de novo o que já existe)
set -euo pipefail
cd "$(dirname "$0")/.."
FONTS=hf/assets/fonts; HDRI=hf/assets/tex/hdri
mkdir -p "$FONTS" "$HDRI"

# 1. fonte
[ -d node_modules/@fontsource/montserrat ] || npm install --no-audit --no-fund -D @fontsource/montserrat
for w in 400 600 800; do
  cp -f "node_modules/@fontsource/montserrat/files/montserrat-latin-$w-normal.woff2" "$FONTS/Montserrat-$w.woff2"
done
cp -f node_modules/@fontsource/montserrat/LICENSE "$FONTS/OFL-Montserrat.txt"

# 2. HDRIs (humor → arquivo). Confirmados com curl -I antes de entrar na lista.
RAW=https://raw.githubusercontent.com
declare -A SRC=(
  [blouberg_sunrise_2_1k.hdr]="$RAW/mrdoob/three.js/dev/examples/textures/equirectangular/blouberg_sunrise_2_1k.hdr"
  [quarry_01_1k.hdr]="$RAW/mrdoob/three.js/dev/examples/textures/equirectangular/quarry_01_1k.hdr"
  [venice_sunset_1k.hdr]="$RAW/mrdoob/three.js/dev/examples/textures/equirectangular/venice_sunset_1k.hdr"
  [kiara_1_dawn_1k.hdr]="$RAW/pmndrs/drei-assets/master/hdri/kiara_1_dawn_1k.hdr"
)
for f in "${!SRC[@]}"; do
  if [ ! -s "$HDRI/$f" ]; then
    curl -fsSL --retry 4 --retry-delay 2 -o "$HDRI/$f.part" "${SRC[$f]}"
    head -c 10 "$HDRI/$f.part" | grep -q '^#?R' || { echo "não é Radiance: $f" >&2; rm -f "$HDRI/$f.part"; exit 1; }
    mv "$HDRI/$f.part" "$HDRI/$f"
  fi
done
ls -l "$FONTS"/Montserrat-*.woff2 "$HDRI"
