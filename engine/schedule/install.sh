#!/bin/sh
# Runs the engine on this Mac at 7:00 and 19:00 every day, using macOS's
# own scheduler (launchd). If the Mac is asleep at those times, it runs
# when the Mac wakes up. Each run's report is added to
# engine/data/logs/engine.log.
#
#   engine/schedule/install.sh      turn it on (again, after moving the repo)
#   engine/schedule/uninstall.sh    turn it off
set -e

LABEL=com.espial.engine
REPO=$(cd "$(dirname "$0")/../.." && pwd)
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOGS="$REPO/engine/data/logs"

if [ ! -x "$REPO/engine/.venv/bin/python" ]; then
  echo "No engine/.venv yet: set up the engine first (engine/README.md)." >&2
  exit 1
fi

mkdir -p "$LOGS" "$HOME/Library/LaunchAgents"

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$REPO/engine/.venv/bin/python</string>
    <string>$REPO/engine/run.py</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$REPO</string>
  <key>StartCalendarInterval</key>
  <array>
    <dict><key>Hour</key><integer>7</integer><key>Minute</key><integer>0</integer></dict>
    <dict><key>Hour</key><integer>19</integer><key>Minute</key><integer>0</integer></dict>
  </array>
  <key>StandardOutPath</key>
  <string>$LOGS/engine.log</string>
  <key>StandardErrorPath</key>
  <string>$LOGS/engine.log</string>
</dict>
</plist>
PLIST

# Replace the job if it's already there.
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "The engine will run at 7:00 and 19:00 every day."
echo "Run it now:  launchctl kickstart gui/$(id -u)/$LABEL"
echo "Reports:     $LOGS/engine.log"
