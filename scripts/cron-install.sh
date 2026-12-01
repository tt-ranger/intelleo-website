#!/usr/bin/env bash
# Schedules the daily editorial run on this machine.
#
#   scripts/cron-install.sh [--time=HH:MM] [--uninstall]
#
# Uses a systemd user timer when available (Persistent=true, so a run missed
# while the machine was asleep happens at next boot), otherwise a crontab entry.
# The time is Asia/Kolkata. A day the machine is off is a missed day.
set -euo pipefail

TIME="14:30"
UNINSTALL=0
for arg in "$@"; do
  case "$arg" in
    --time=*) TIME="${arg#--time=}" ;;
    --uninstall) UNINSTALL=1 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done
if ! [[ "$TIME" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]]; then
  echo "--time must be HH:MM (24-hour, Asia/Kolkata)" >&2
  exit 2
fi

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNNER="$REPO/scripts/daily-run.sh"
NAME="intelleo-editorial"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
CRON_MARK="# $NAME"

have_systemd() { command -v systemctl >/dev/null && systemctl --user show-environment >/dev/null 2>&1; }

if [ "$UNINSTALL" = 1 ]; then
  if have_systemd; then
    systemctl --user disable --now "$NAME.timer" 2>/dev/null || true
    rm -f "$UNIT_DIR/$NAME.service" "$UNIT_DIR/$NAME.timer"
    systemctl --user daemon-reload
  fi
  if crontab -l 2>/dev/null | grep -q "$CRON_MARK"; then
    crontab -l | grep -v "$CRON_MARK" | crontab -
  fi
  echo "Removed the daily editorial schedule."
  exit 0
fi

NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  echo "node is not on PATH. Load your Node 22 environment (e.g. nvm use 22) and re-run." >&2
  exit 1
fi
for tool in git gh flock npm; do
  command -v "$tool" >/dev/null || { echo "$tool is required." >&2; exit 1; }
done
chmod +x "$RUNNER"
# Background jobs get a minimal PATH; give them node's directory and the usual system paths.
# uvx (DuckDuckGo search) usually lives in ~/.local/bin, which background jobs do not get by default.
RUN_PATH="$(dirname "$NODE"):$(dirname "$(command -v gh)")"
if command -v uvx >/dev/null; then RUN_PATH="$RUN_PATH:$(dirname "$(command -v uvx)")"; else echo "Note: uvx not found; DuckDuckGo search will be skipped." >&2; fi
RUN_PATH="$RUN_PATH:/usr/local/bin:/usr/bin:/bin"

if have_systemd; then
  mkdir -p "$UNIT_DIR"
  cat >"$UNIT_DIR/$NAME.service" <<UNIT
[Unit]
Description=Intelleo daily editorial run
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
Environment=PATH=$RUN_PATH
ExecStart=$RUNNER
TimeoutStartSec=90min
UNIT
  cat >"$UNIT_DIR/$NAME.timer" <<UNIT
[Unit]
Description=Intelleo daily editorial run at $TIME IST

[Timer]
OnCalendar=*-*-* $TIME:00 Asia/Kolkata
Persistent=true
RandomizedDelaySec=5min

[Install]
WantedBy=timers.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable --now "$NAME.timer"
  echo "Installed systemd timer $NAME.timer:"
  systemctl --user list-timers "$NAME.timer" --no-pager --no-legend || true
  if [ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != "yes" ]; then
    echo
    echo "Note: the timer only runs while you are logged in. To run it when logged out too:"
    echo "  sudo loginctl enable-linger $USER"
  fi
else
  if [ "$(date +%z)" != "+0530" ]; then
    echo "This machine is not on IST; cron uses local time, so adjust --time accordingly." >&2
  fi
  hour="${TIME%:*}"; minute="${TIME#*:}"
  line="$((10#$minute)) $((10#$hour)) * * * PATH=$RUN_PATH $RUNNER $CRON_MARK"
  { crontab -l 2>/dev/null | grep -v "$CRON_MARK" || true; echo "$line"; } | crontab -
  echo "Installed crontab entry: $line"
fi
echo "Logs: $REPO/.editorial/logs/"
