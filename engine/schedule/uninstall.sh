#!/bin/sh
# Stops the engine's twice-a-day runs and removes the job from this Mac.
# The log in engine/data/logs is kept.
LABEL=com.espial.engine
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
echo "The engine no longer runs on a schedule."
