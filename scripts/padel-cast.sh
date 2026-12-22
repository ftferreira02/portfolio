#!/usr/bin/env bash
# Copies the padel match's players from Padel Rush (../padel-game/art, modelled in Blender
# there) into public/padel/cast, meshopt-compressed for the web (about a sixth of the size;
# three's MeshoptDecoder unpacks them). Also writes rigs.json: each body's bind pose, the
# frames of the rig joints its bones follow. Rerun after the game's art changes.
#   scripts/padel-cast.sh [path/to/padel-game]
set -euo pipefail
GAME="${1:-../padel-game}"
OUT=public/padel/cast
BUILDS=(lean regular broad)
PROPS=(head hair_crop hair_quiff hair_curly hair_buzz headwear_headband headwear_visor shoe racket_round)
mkdir -p "$OUT"
# Attributes are kept: no material uses the head's UVs, but the face shader draws with them.
squeeze() { npx -y @gltf-transform/cli@4.1.1 optimize "$1" "$2" --compress meshopt --texture-compress false \
  --simplify false --join false --instance false --palette false --flatten false --prune-attributes false > /dev/null; }
for b in "${BUILDS[@]}"; do squeeze "$GAME/art/cast_body_$b.glb" "$OUT/body_$b.glb"; done
for p in "${PROPS[@]}"; do squeeze "$GAME/art/props/$p.glb" "$OUT/$p.glb"; done
node -e '
const fs = require("fs"), [game, out, ...builds] = process.argv.slice(1), rigs = {};
for (const b of builds) rigs[b] = JSON.parse(fs.readFileSync(`${game}/art/rig_${b}.json`, "utf8")).bones;
fs.writeFileSync(`${out}/rigs.json`, JSON.stringify(rigs, (k, v) => typeof v === "number" ? +v.toFixed(5) : v));
' "$GAME" "$OUT" "${BUILDS[@]}"
du -ch "$OUT"/* | tail -1
