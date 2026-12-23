#!/bin/bash
# Neustart eines macOS-Systemdienstes (/Library/LaunchDaemons) ohne sudo:
# eigenen Prozess beenden, KeepAlive startet ihn neu.
#
# Copyright (c) 2026 Alexander Hubert — MIT License

daemon_pid() {
  launchctl print "system/$1" 2>/dev/null | awk '$1 == "pid" && $2 == "=" { print $3; exit }'
}

# restart_daemon <LABEL> <HEALTH_URL> [SEKUNDEN]
restart_daemon() {
  local label="$1" url="$2" wait_s="${3:-60}" old new i
  old="$(daemon_pid "$label")"
  if [[ -n "$old" ]] && ! kill "$old"; then
    echo "✗ ${label}: Prozess ${old} lässt sich nicht beenden" >&2
    return 1
  fi
  for ((i = 0; i < wait_s; i++)); do
    sleep 1
    new="$(daemon_pid "$label")"
    if [[ -n "$new" && "$new" != "$old" ]] && curl -fsS -m 2 -o /dev/null "$url" 2>/dev/null; then
      echo "✓ ${label} neu gestartet (PID ${old:-–} → ${new})"
      return 0
    fi
  done
  echo "✗ ${label} antwortet nach ${wait_s}s nicht: ${url}" >&2
  return 1
}
