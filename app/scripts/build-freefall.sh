#!/bin/bash
# Builds the whole Freefall app: our frontend (the folder web), this desktop shell and server, and the .app.
# Usage: scripts/build-freefall.sh web        what you see, 20 seconds; an open Freefall shows it at once
#        scripts/build-freefall.sh [app]      all of it, about a minute; also puts it in /Applications when Freefall is closed
#        scripts/build-freefall.sh install    only the last step, for an app that was built while Freefall was open
#        scripts/build-freefall.sh open       opens the installed app; never use plain "open" from a chat
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
WEB=${FREEFALL_WEB:-$HERE/../web}
# "noindex" keeps Spotlight out, and the app is moved, not copied: the owner sees one Freefall, the installed one.
OUT=$HERE/release.noindex
# Outside Documents: macOS asks before an app may read there, and the window would stay empty until the click.
LIVE=$HOME/.freefall/frontend
# Our own number, not the one of the T3 Code underneath. A release on GitHub gets the number that is filled in there.
VERSION=$(cat "$HERE/FREEFALL_VERSION")
export PATH="$WEB/.cache/node/bin:$HERE/node_modules/.bin:$PATH"

live() { # index.html last, because a new one makes the app load the page again
	mkdir -p "$LIVE"
	rsync -a --exclude index.html "$WEB/apps/web/dist-freefall/" "$LIVE/"
	rsync -a --delete "$WEB/apps/web/dist-freefall/" "$LIVE/"
	# The app only uses this frontend as long as it is the app it was made for: an update brings its own.
	/usr/bin/plutil -extract CFBundleShortVersionString raw -o "$LIVE/made-for" /Applications/Freefall.app/Contents/Info.plist
}

is_open() { pgrep -f "^/Applications/Freefall.app/Contents/MacOS/Freefall" >/dev/null; }
install() { # App and frontend belong together, so neither lands while the old app is open
	[ -d "$OUT/mac-arm64/Freefall.app" ] || { echo "Nothing is built. Run: scripts/build-freefall.sh"; exit 1; }
	# Written into the app that is there, not put in its place: macOS lists a replaced app twice for a while.
	mkdir -p /Applications/Freefall.app
	rsync -a --delete "$OUT/mac-arm64/Freefall.app/" /Applications/Freefall.app/
	codesign --verify --deep /Applications/Freefall.app
	live
	rm -rf "$OUT/mac-arm64/Freefall.app"
	echo "Installed in /Applications"
}
# An app gets the environment of who opens it. From a chat that is the login of that chat (CLAUDE_CONFIG_DIR),
# and then every "Claude" in Freefall runs on the wrong account.
if [ "${1:-app}" = open ]; then
	exec env -i HOME="$HOME" USER="$USER" PATH=/usr/bin:/bin:/usr/sbin:/sbin open /Applications/Freefall.app
fi
if [ "${1:-app}" = install ]; then
	if is_open; then echo "Freefall is still open"; exit 1; fi
	install
	exit
fi

(cd "$WEB/apps/web" && VITE_FREEFALL=1 vp build --outDir dist-freefall --emptyOutDir >"$HERE/.freefall-web.log" 2>&1) &
web=$!
if [ "${1:-app}" = web ]; then
	wait $web || { tail -20 "$HERE/.freefall-web.log"; exit 1; }
	live
	echo "The new frontend is in $LIVE"
	exit
fi
(cd "$HERE" && vp run --filter @t3tools/desktop --filter t3 build >"$HERE/.freefall-shell.log" 2>&1) &
shell=$!
wait $web || { tail -20 "$HERE/.freefall-web.log"; exit 1; }
wait $shell || { tail -20 "$HERE/.freefall-shell.log"; exit 1; }
rsync -a --delete "$WEB/apps/web/dist-freefall/" "$HERE/apps/server/dist/client/"

# This small helper only changes with the original; without the Rust target the one of T3 Code does.
monitor=$HERE/native/resource-monitor/target/aarch64-apple-darwin/release/t3-resource-monitor
if ! rustup target list --installed 2>/dev/null | grep -q aarch64-apple-darwin; then
	if [ ! -x "$monitor" ]; then
		mkdir -p "$(dirname "$monitor")"
		cp "/Applications/T3 Code (Beta).app/Contents/Resources/resource-monitor/t3-resource-monitor" "$monitor"
	fi
	export T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR=true
fi
cd "$HERE"
# Never signed as, or updated from, the original.
env -u GITHUB_REPOSITORY T3CODE_DESKTOP_UPDATE_REPOSITORY=getfreefall/freefall \
	node scripts/build-desktop-artifact.ts --platform mac --target dir --arch arm64 --skip-build \
	--build-version "$VERSION" --output-dir "$OUT"
if is_open; then
	echo "Freefall is open. Quit it and run: scripts/build-freefall.sh install"
else
	install
fi
