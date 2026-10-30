#!/bin/bash
# Release build (design 10.1): dist/ with the minified release engine and only the assets the game loads,
# zipped with index.html at the root for itch.io (and Wavedash / Newgrounds)
# usage: tools/build-release.sh            -> dist/ and jink-itch.zip
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist jink-itch.zip
mkdir -p dist/vendor/littlejs dist/assets/art dist/assets/music dist/assets/jingles dist/assets/sfx dist/assets/font

# the engine: release and minified, no debug overlay, asserts or watermark
cp vendor/littlejs/littlejs.min.js dist/vendor/littlejs/
# the game scripts, as index.html loads them
cp -R src dist/src
sed 's#vendor/littlejs/littlejs.js#vendor/littlejs/littlejs.min.js#' index.html > dist/index.html

# the assets the game loads (sprites.js, music.js, sfx.js, font.js), nothing else
cp assets/art/tiny-creatures.png assets/art/tiny-town.png assets/art/tiny-farm.png assets/art/tiny-battle.png \
   assets/art/tiny-ski.png dist/assets/art/
cp assets/music/*.ogg dist/assets/music/
cp assets/jingles/jingles_NES12.ogg assets/jingles/jingles_NES13.ogg dist/assets/jingles/
cp assets/sfx/*.wav dist/assets/sfx/
cp assets/font/m5x7.ttf dist/assets/font/
cp CREDITS.md dist/
cp -R assets/licenses dist/assets/licenses   # CREDITS.md points here

# every asset path named in the code must exist in dist
missing=0
for f in $(grep -rhoE "assets/[a-z]+/[A-Za-z0-9_.-]+\.(png|ogg|wav|ttf)" src | sort -u); do
    [ -f "dist/$f" ] || { echo "MISSING in dist: $f"; missing=1; }
done
[ $missing -eq 0 ] || exit 1

(cd dist && zip -qr ../jink-itch.zip . -x '.*')
echo "dist/ $(du -sh dist | cut -f1), jink-itch.zip $(du -h jink-itch.zip | cut -f1)"
unzip -l jink-itch.zip | tail -1
