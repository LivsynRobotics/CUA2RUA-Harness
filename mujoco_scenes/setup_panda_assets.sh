#!/usr/bin/env bash
# Fetch Google DeepMind's MuJoCo Menagerie Franka Emika Panda assets into mujoco_scenes/_panda_assets
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
TARGET="$DIR/_panda_assets"

if [ -f "$TARGET/mjx_panda.xml" ]; then
  echo "[OK] Panda assets already present at $TARGET"
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

git clone --depth 1 --filter=blob:none --sparse https://github.com/google-deepmind/mujoco_menagerie.git "$TMP_DIR/menagerie"
git -C "$TMP_DIR/menagerie" sparse-checkout set franka_emika_panda
mv "$TMP_DIR/menagerie/franka_emika_panda" "$TARGET"
echo "[OK] Installed Franka Emika Panda assets to $TARGET"
