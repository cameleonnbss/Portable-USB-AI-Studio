#!/usr/bin/env bash
# Prepare the headless Chromium used for screenshots on a bare Linux machine.
#
# Two failures made browser screenshots unstable:
#   - missing libnspr4/libnss3: Chromium did not start at all;
#   - missing fontconfig: expanding Settings → Appearance killed Chromium with
#     "FATAL SkFontMgr_FontConfigInterface ... Not implemented".
# This script downloads the four small packages into /tmp and writes a local
# fontconfig file. It needs no root and changes nothing outside /tmp.
set -euo pipefail

PREFIX="${BROWSER_DEPS_DIR:-/tmp/pwlibs}"
DEBS=/tmp/pwdebs
APT_STATE=/tmp/aptstate
APT_CACHE=/tmp/aptcache
FONTS_CONF=/tmp/pwtest-fonts.conf

mkdir -p "$PREFIX" "$DEBS" "$APT_STATE/lists/partial" "$APT_CACHE/archives/partial" /tmp/pwfontcache

APT=(apt-get
  -o "Dir::State=$APT_STATE"
  -o "Dir::Cache=$APT_CACHE"
  -o "Dir::State::lists=$APT_STATE/lists"
  -o "Dir::Cache::archives=$APT_CACHE/archives")

"${APT[@]}" update
(cd "$DEBS" && "${APT[@]}" download libnspr4 libnss3 fontconfig-config fonts-dejavu-core)

for package in "$DEBS"/libnspr4_*.deb "$DEBS"/libnss3_*.deb "$DEBS"/fontconfig-config_*.deb "$DEBS"/fonts-dejavu-core_*.deb; do
  dpkg-deb -x "$package" "$PREFIX"
done

cat > "$FONTS_CONF" <<EOF
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>$PREFIX/usr/share/fonts</dir>
  <cachedir>/tmp/pwfontcache</cachedir>
</fontconfig>
EOF

cat <<EOF

Test browser environment is ready. Use it for every Playwright command:

  export LD_LIBRARY_PATH="$PREFIX/usr/lib/x86_64-linux-gnu"
  export FONTCONFIG_FILE="$FONTS_CONF"
  export FONTCONFIG_PATH="$PREFIX/etc/fonts"

Then run a capture script, for example:
  NODE_PATH=/tmp/pwtest/node_modules node shots/themes-164.cjs
EOF
