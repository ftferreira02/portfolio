#!/usr/bin/env bash
# Copies the padel match's hair, headwear, shoes and racket from Padel Rush (../padel-game/art,
# modelled in Blender there) into public/padel/cast, meshopt-compressed for the web (about a
# sixth of the size; three's MeshoptDecoder unpacks them). Rerun after the game's art changes.
# The bodies, the head and rigs.json are the match's own: scripts/cast/build.sh.
#   scripts/padel-cast.sh [path/to/padel-game]
set -euo pipefail
GAME="${1:-../padel-game}"
OUT=public/padel/cast
PROPS=(hair_crop hair_quiff hair_curly hair_buzz headwear_headband headwear_visor shoe racket_round)
mkdir -p "$OUT"
squeeze() { npx -y @gltf-transform/cli@4.1.1 optimize "$1" "$2" --compress meshopt --texture-compress false \
  --simplify false --join false --instance false --palette false --flatten false --prune-attributes false > /dev/null; }
for p in "${PROPS[@]}"; do squeeze "$GAME/art/props/$p.glb" "$OUT/$p.glb"; done
du -ch "$OUT"/* | tail -1
