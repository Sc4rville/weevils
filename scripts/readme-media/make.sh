#!/bin/bash
# Remakes the README pictures (docs/media): the real next app, built from this checkout, served with made-up data
# (demo.mjs), captured on a phone and a laptop in the light and dark themes, then framed as calm mockups.
# Needs: ffmpeg (with libwebp), playwright-core and its Chromium (`weevils capture` installs both once).
#   scripts/readme-media/make.sh            # build next if missing, capture, compose, write docs/media
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd)
WORK=${WORK:-$ROOT/.readme-media}; PORT=${PORT:-4466}; export WORK PORT
mkdir -p "$WORK/cap" "$WORK/media" "$WORK/out"
[ -f "$ROOT/next/dist/index.html" ] || (cd "$ROOT" && npx vite build -c next/vite.config.ts)
node "$HERE/snaphtml.mjs" "$HERE/shop.html" "$WORK/media/banner.png" 390x844 2 >/dev/null
node "$HERE/server.mjs" > "$WORK/server.log" 2>&1 & SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1
S=$HERE/shot.mjs; C=$WORK/cap
shots() { local p=(); for j in $(jobs -p); do [ "$j" = "$SRV" ] || p+=("$j"); done; wait "${p[@]}"; }  # not the server
FY="[...document.querySelectorAll('button,a,span')].find(e=>e.textContent.trim()==='for you')?.click()"
SIDE="document.querySelector('.nx-menu').click()"
SCROLL="setTimeout(()=>{const e=[...document.querySelectorAll('*')].find(n=>n.scrollHeight>n.clientHeight+200&&getComputedStyle(n).overflowY!='visible'); if(e) e.scrollTop=560},800)"
for th in light dark; do
  node "$S" "$C/home-$th.png" 390x844 "" $th &
  EVAL="$SIDE" node "$S" "$C/side-$th.png" 390x844 "" $th &
  EVAL="$FY" node "$S" "$C/foryou-$th.png" 390x844 "" $th &
  node "$S" "$C/session-$th.png" 390x844 "#s=a1000000-0000-4000-8000-000000000001" $th &
  shots
  node "$S" "$C/ask-$th.png" 390x844 "#s=a1000000-0000-4000-8000-000000000003" $th &
  EVAL="$FY; $SCROLL" node "$S" "$C/foryou2-$th.png" 390x844 "" $th &
  EVAL="$FY" node "$S" "$C/desk-$th.png" 1280x800 "" $th 2 &
  shots
done >/dev/null
node "$HERE/compose.mjs" "$WORK/out" >/dev/null
for n in hero say team foryou; do for th in light dark; do
  ffmpeg -loglevel error -y -i "$WORK/out/$n-$th.png" -c:v libwebp -quality 90 -compression_level 6 "$ROOT/docs/media/$n-$th.webp"
done; done
cp "$WORK/out/social-preview.png" "$ROOT/docs/media/social-preview.png"
echo "docs/media updated (the social preview is uploaded by hand: repository Settings > Social preview)"
