#!/bin/bash
# Show launchd state + HTTP health for Glyph UI (LaunchAgent or system daemon).
# Prod port model: always 5174 (unless overridden in the installed plist).

set -euo pipefail

LABEL="com.lxndrhbrt.glyph-ui"
PLIST_DST="$HOME/Library/LaunchAgents/${LABEL}.plist"
LOG_DIR="$HOME/Library/Logs/glyph-ui"
UID_NUM="$(id -u)"
DOMAIN="gui/${UID_NUM}"
AGENT_LABEL="com.lxndrhbrt.glyph-agent"
if launchctl print "system/${LABEL}" >/dev/null 2>&1; then
  DOMAIN="system"
  PLIST_DST="/Library/LaunchDaemons/${LABEL}.plist"
fi
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Production default — matches server/index.js and start-service.sh
PORT="${PORT:-5174}"

# .env gewinnt (start-service.sh liest sie ebenfalls), dann das Plist.
if [[ "$PORT" == "5174" && -f "$ROOT/.env" ]]; then
  PORT="$(grep -E '^[[:space:]]*(export[[:space:]]+)?PORT=' "$ROOT/.env" 2>/dev/null | tail -n 1 | cut -d= -f2- || true)"
  PORT="${PORT%$'\r'}"
  if [[ "$PORT" == \"*\" || "$PORT" == \'*\' ]]; then
    PORT="${PORT:1:${#PORT}-2}"
  fi
  PORT="${PORT:-5174}"
fi
if [[ "$PORT" == "5174" && -f "$PLIST_DST" ]]; then
  PORT="$(/usr/libexec/PlistBuddy -c 'Print :EnvironmentVariables:PORT' "$PLIST_DST" 2>/dev/null || echo 5174)"
fi

if [[ "$DOMAIN" == "system" ]]; then
  echo "=== Systemdienst ==="
else
  echo "=== LaunchAgent ==="
fi
if [[ -f "$PLIST_DST" ]]; then
  echo "plist: $PLIST_DST (present)"
else
  echo "plist: missing — run: npm run service:install"
fi

print_launchd() {
  local info
  if info="$(launchctl print "$1" 2>/dev/null)"; then
    echo "${1##*/}: loaded"
    # Nur die oberste Ebene: verschachtelte Blöcke haben eigene state-Zeilen.
    awk '/^\t(state|pid|runs|last exit code) =/ { print "  " $0 }' <<<"$info"
  else
    echo "${1##*/}: NOT loaded"
  fi
}
print_launchd "${DOMAIN}/${LABEL}"
if [[ "$DOMAIN" == "system" ]]; then
  print_launchd "system/${AGENT_LABEL}"
fi

echo
echo "=== Port ${PORT} (prod) ==="
if command -v lsof >/dev/null 2>&1; then
  lsof -nP -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || echo "nothing listening on $PORT"
else
  echo "(lsof not available)"
fi

echo
echo "=== Health ==="
if curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/api/health" 2>/dev/null; then
  echo
else
  echo "HTTP health check failed (service down or starting)"
  echo "  try: npm run service:install"
  echo "  logs: $LOG_DIR/stderr.log"
fi

echo
echo "=== Recent logs ==="
if [[ -f "$LOG_DIR/stderr.log" ]]; then
  echo "--- stderr (last 20) ---"
  tail -n 20 "$LOG_DIR/stderr.log" 2>/dev/null || true
else
  echo "no stderr log yet"
fi
if [[ -f "$LOG_DIR/stdout.log" ]]; then
  echo "--- stdout (last 10) ---"
  tail -n 10 "$LOG_DIR/stdout.log" 2>/dev/null || true
fi
