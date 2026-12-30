#!/bin/bash
# Double-click to set up vs-seeker, or to update it. This does not touch the game: the app
# has a button for that.
set -eu
cd "$(dirname "$0")"

PY=""
for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /usr/bin/python3; do
  # Without Apple's command line tools, /usr/bin/python3 only opens an install prompt.
  if [ "$p" = /usr/bin/python3 ] && ! xcode-select -p >/dev/null 2>&1; then continue; fi
  if [ -x "$p" ] && "$p" -c 'import sys; sys.exit(sys.version_info < (3, 9))' 2>/dev/null; then PY="$p"; break; fi
done
if [ -z "$PY" ]; then
  echo "vs-seeker needs Python 3.9 or newer. Run this, then open Setup again:"
  echo "  xcode-select --install"
  exit 1
fi

# Stop a running copy so the new one takes over.
curl -s -m 3 -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:7429/api/quit >/dev/null 2>&1 || true

HOMEDIR="$HOME/.vs-seeker/app"
APP="$HOME/Applications/vs-seeker.app"
mkdir -p "$HOMEDIR" "$APP/Contents/MacOS"
cp -R app/. "$HOMEDIR/"

cat >"$APP/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>local.vs-seeker</string>
  <key>CFBundleName</key><string>vs-seeker</string>
  <key>CFBundleExecutable</key><string>vs-seeker</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>LSUIElement</key><true/>
</dict></plist>
P
cat >"$APP/Contents/MacOS/vs-seeker" <<P
#!/bin/bash
exec "$PY" -B "\$HOME/.vs-seeker/app/vs_seeker.py" >"\$HOME/.vs-seeker/app.log" 2>&1
P
chmod +x "$APP/Contents/MacOS/vs-seeker"

echo "vs-seeker is in the Applications folder inside your home folder. Opening it now."
open "$APP"
