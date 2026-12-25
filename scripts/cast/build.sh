#!/usr/bin/env bash
# Rebuilds the match's own bodies and head (narrower shoulders, simpler face than Padel Rush's)
# into public/padel/cast, meshopt-compressed, and writes rigs.json for them. The hair, headwear,
# shoes and racket still come from the game: scripts/padel-cast.sh.
#   scripts/cast/build.sh [head|lean|regular|broad ...]
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=public/padel/cast TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
WHAT=("$@"); [ $# -gt 0 ] || WHAT=(head lean regular broad)
make() {
  if [ "$1" = head ]; then blender -b --factory-startup -P scripts/cast/build_head.py -- "$TMP"; f=head
  else f=body_$1; blender -b --factory-startup -P scripts/cast/build_body.py -- "scripts/cast/rig_$1.json" "$TMP/$f.glb"; fi > "$TMP/$1.log" 2>&1 || { tail -20 "$TMP/$1.log"; return 1; }
  # Attributes are kept: no material uses the head's UVs, but the face shader draws with them.
  npx -y @gltf-transform/cli@4.1.1 optimize "$TMP/$f.glb" "$OUT/$f.glb" --compress meshopt --texture-compress false \
    --simplify false --join false --instance false --palette false --flatten false --prune-attributes false > /dev/null
}
pids=(); for w in "${WHAT[@]}"; do make "$w" & pids+=($!); done
for p in "${pids[@]}"; do wait "$p"; done
node -e '
const fs = require("fs"), [out, ...builds] = process.argv.slice(1), rigs = {};
for (const b of builds) rigs[b] = JSON.parse(fs.readFileSync(`scripts/cast/rig_${b}.json`, "utf8")).bones;
fs.writeFileSync(`${out}/rigs.json`, JSON.stringify(rigs, (k, v) => typeof v === "number" ? +v.toFixed(5) : v));
' "$OUT" lean regular broad
ls -la "$OUT" | grep -E "body|head\."
