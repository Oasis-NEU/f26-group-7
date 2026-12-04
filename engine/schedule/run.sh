#!/bin/sh
# What launchd runs at 7:00 and 19:00 (set up by install.sh). It runs the
# engine with --retry (wait for the network after the Mac wakes, and try a
# failed source again 10 minutes later), adds the report to
# engine/data/logs/engine.log, and shows a Mac notification if the run
# still failed. Past 1 MB, the log is moved to engine.log.1 (replacing the
# older one) and a new one is started.
#
#   engine/schedule/run.sh                   a run, as the schedule does it
#   engine/schedule/run.sh --source bu       any run.py options work too
REPO=$(cd "$(dirname "$0")/../.." && pwd)
LOGS="$REPO/engine/data/logs"
LOG="$LOGS/engine.log"
mkdir -p "$LOGS"

if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 1000000 ]; then
  mv "$LOG" "$LOG.1"
fi

REPORT=$("$REPO/engine/.venv/bin/python" "$REPO/engine/run.py" --retry "$@" 2>&1)
STATUS=$?
printf '%s\n' "$REPORT" >> "$LOG"

if [ "$STATUS" -ne 0 ]; then
  FAILED=$(printf '%s\n' "$REPORT" | grep -c '^  Failed:')
  if [ "$FAILED" -eq 1 ]; then
    WHAT="1 source failed."
  elif [ "$FAILED" -gt 1 ]; then
    WHAT="$FAILED sources failed."
  else
    WHAT="The run stopped before fetching anything."
  fi
  osascript -e "display notification \"$WHAT Details in engine/data/logs/engine.log.\" with title \"Espial engine\"" >/dev/null 2>&1
fi
exit "$STATUS"
