#!/bin/bash
# Install & load Glyph UI as a macOS LaunchAgent (survives Terminal close / reboot login).
# Generates a machine-local plist from the current install paths (no hardcoded usernames).
#
# Copyright (c) 2026 Alexander Hubert — MIT License

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOME_DIR="${HOME:-$(eval echo ~)}"
LABEL="com.lxndrhbrt.glyph-ui"
OLD_LABEL="com.lxndrhbrt.grok-chat-ui"
PLIST_DST="$HOME_DIR/Library/LaunchAgents/${LABEL}.plist"
OLD_PLIST="$HOME_DIR/Library/LaunchAgents/${OLD_LABEL}.plist"
LOG_DIR="$HOME_DIR/Library/Logs/glyph-ui"
UID_NUM="$(id -u)"
DOMAIN="gui/${UID_NUM}"
PORT="${PORT:-5174}"
HOST="${HOST:-127.0.0.1}"
GLYPH_UI_CWD="${GLYPH_UI_CWD:-$ROOT}"
GLYPH_UI_STATE_DIR="${GLYPH_UI_STATE_DIR:-$HOME_DIR/.glyph-ui}"

# PORT/HOST/... dürfen aus .env kommen — sonst würde der Dienst einen anderen
# Port belegen als die dokumentierte Konfiguration.
env_from_file() {
  local key="$1" line val
  [[ -f "$ROOT/.env" ]] || return 0
  line="$(
    grep -E "^[[:space:]]*(export[[:space:]]+)?${key}=" "$ROOT/.env" 2>/dev/null |
      tail -n 1 || true
  )"
  [[ -n "$line" ]] || return 0
  val="${line#*=}"
  val="${val%$'\r'}"
  if [[ "$val" == \"*\" || "$val" == \'*\' ]]; then
    val="${val:1:${#val}-2}"
  fi
  printf '%s' "$val"
}
if [[ "$PORT" == "5174" ]]; then
  PORT="$(env_from_file PORT)"
  PORT="${PORT:-5174}"
fi
if [[ "$HOST" == "127.0.0.1" ]]; then
  HOST="$(env_from_file HOST)"
  HOST="${HOST:-127.0.0.1}"
fi
[[ -n "${GLYPH_UI_CWD:-}" ]] || GLYPH_UI_CWD="$ROOT"
[[ -n "${GLYPH_UI_STATE_DIR:-}" ]] || GLYPH_UI_STATE_DIR="$HOME_DIR/.glyph-ui"

PATH_VALUE="${HOME_DIR}/.local/bin:${HOME_DIR}/.grok/bin:/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin"

# Always rebuild so UI changes are not served from a stale client/dist.
echo "Building production client…"
(cd "$ROOT" && npm run build)

# Läuft Glyph schon als Systemdienst, ersetzt der Neustart die Installation:
# Ein zweiter Dienst unter dem Benutzer würde um denselben Port streiten.
if launchctl print "system/${LABEL}" >/dev/null 2>&1; then
  # shellcheck source=scripts/_restart-daemon.sh
  source "$ROOT/scripts/_restart-daemon.sh"
  AGENT_LABEL="com.lxndrhbrt.glyph-agent"
  AGENT_URL="${GLYPH_AGENT_URL:-$(env_from_file GLYPH_AGENT_URL)}"
  AGENT_URL="${AGENT_URL:-http://127.0.0.1:18899}"
  failed=0
  if launchctl print "system/${AGENT_LABEL}" >/dev/null 2>&1; then
    restart_daemon "$AGENT_LABEL" "${AGENT_URL%/}/health" || failed=1
  else
    echo "– ${AGENT_LABEL} ist kein Systemdienst, nicht neu gestartet"
  fi
  restart_daemon "$LABEL" "http://127.0.0.1:${PORT}/api/health" || failed=1
  asset="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$ROOT/client/dist/index.html" | head -n 1)"
  if curl -fsS -m 5 "http://127.0.0.1:${PORT}/" | grep -qF "$asset"; then
    echo "✓ Neue Oberfläche wird ausgeliefert: http://127.0.0.1:${PORT}/"
  else
    echo "✗ Oberfläche ist nicht auf dem gebauten Stand (${asset})" >&2
    failed=1
  fi
  exit "$failed"
fi

mkdir -p "$HOME_DIR/Library/LaunchAgents" "$LOG_DIR" "$GLYPH_UI_STATE_DIR"

# Free our port only if a leftover Glyph bridge holds it (never kill strangers).
# shellcheck source=scripts/_release-own-port.sh
source "$ROOT/scripts/_release-own-port.sh"
release_own_port "$PORT" "$ROOT"

# Unload new label if present
if launchctl print "${DOMAIN}/${LABEL}" >/dev/null 2>&1; then
  echo "Unloading existing ${LABEL}…"
  launchctl bootout "${DOMAIN}/${LABEL}" 2>/dev/null || true
  sleep 0.5
fi

# Unload & remove legacy LaunchAgent label
if launchctl print "${DOMAIN}/${OLD_LABEL}" >/dev/null 2>&1; then
  echo "Unloading legacy ${OLD_LABEL}…"
  launchctl bootout "${DOMAIN}/${OLD_LABEL}" 2>/dev/null || true
  sleep 0.5
fi
if [[ -f "$OLD_PLIST" ]]; then
  rm -f "$OLD_PLIST"
  echo "Removed legacy plist $OLD_PLIST"
fi

# Write a portable plist for this machine/user.
cat > "$PLIST_DST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>Label</key>
    <string>${LABEL}</string>

    <key>Comment</key>
    <string>Glyph UI — Node bridge + ACP agent (by Alexander Hubert)</string>

    <key>RunAtLoad</key>
    <true/>

    <key>KeepAlive</key>
    <true/>

    <key>ThrottleInterval</key>
    <integer>5</integer>

    <key>ProcessType</key>
    <string>Background</string>

    <key>ProgramArguments</key>
    <array>
      <string>/bin/bash</string>
      <string>${ROOT}/scripts/start-service.sh</string>
    </array>

    <key>WorkingDirectory</key>
    <string>${ROOT}</string>

    <key>EnvironmentVariables</key>
    <dict>
      <key>PATH</key>
      <string>${PATH_VALUE}</string>
      <key>HOME</key>
      <string>${HOME_DIR}</string>
      <!-- PORT/HOST/… stehen bewusst NICHT hier: start-service.sh liest sie
           aus .env (launchd-Env würde .env sonst dauerhaft überschreiben). -->
      <key>NODE_ENV</key>
      <string>production</string>
    </dict>

    <key>StandardOutPath</key>
    <string>${LOG_DIR}/stdout.log</string>
    <key>StandardErrorPath</key>
    <string>${LOG_DIR}/stderr.log</string>
  </dict>
</plist>
EOF

chmod 644 "$PLIST_DST"

echo "Loading ${LABEL}…"
launchctl bootstrap "$DOMAIN" "$PLIST_DST"
launchctl enable "${DOMAIN}/${LABEL}" 2>/dev/null || true
launchctl kickstart -k "${DOMAIN}/${LABEL}" 2>/dev/null || true

sleep 1

echo
echo "Installed LaunchAgent: $PLIST_DST"
echo "Logs: $LOG_DIR/{stdout,stderr}.log"
echo "URL:  http://127.0.0.1:${PORT}/"
echo
bash "$ROOT/scripts/status-service.sh" || true
