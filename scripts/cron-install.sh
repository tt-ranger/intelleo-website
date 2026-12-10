#!/usr/bin/env bash
# Schedules the daily editorial runs on this machine.
#
#   scripts/cron-install.sh [--draft-time=HH:MM] [--publish-time=HH:MM] [--desk-host=LAN-IP] [--no-desk] [--uninstall]
#
# Two runs a day, Asia/Kolkata time:
#   draft   (default 09:00) drafts the day's article into the review window
#   publish (default 14:30) publishes it unless it was nixed or paused in the desk
# With systemd, the editor's desk also runs as a service (intelleo-editorial-desk): started at boot, restarted if it
# stops, and independent of any terminal. --desk-host also serves it on that LAN address; --no-desk leaves it out.
# After pulling new desk code: systemctl --user restart intelleo-editorial-desk
# Uses systemd user timers when available (Persistent=true, so a run missed
# while the machine was asleep happens at next boot), otherwise crontab entries.
# A day the machine is off is a missed day.
set -euo pipefail

DRAFT_TIME="09:00"
PUBLISH_TIME="14:30"
UNINSTALL=0
DESK=1
DESK_HOST=""
for arg in "$@"; do
  case "$arg" in
    --desk-host=*) DESK_HOST="${arg#--desk-host=}" ;;
    --no-desk) DESK=0 ;;
    --draft-time=*) DRAFT_TIME="${arg#--draft-time=}" ;;
    --publish-time=*) PUBLISH_TIME="${arg#--publish-time=}" ;;
    --uninstall) UNINSTALL=1 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done
for value in "$DRAFT_TIME" "$PUBLISH_TIME"; do
  if ! [[ "$value" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]]; then
    echo "Times must be HH:MM (24-hour, Asia/Kolkata)" >&2
    exit 2
  fi
done
if [[ ! "$DRAFT_TIME" < "$PUBLISH_TIME" ]]; then
  echo "The draft time must come before the publish time." >&2
  exit 2
fi

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNNER="$REPO/scripts/daily-run.sh"
PREFIX="intelleo-editorial"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
CRON_MARK="# $PREFIX"

have_systemd() { command -v systemctl >/dev/null && systemctl --user show-environment >/dev/null 2>&1; }

remove_units() {
  # Includes the single timer used before the review window existed.
  for unit in "$PREFIX" "$PREFIX-draft" "$PREFIX-publish"; do
    systemctl --user disable --now "$unit.timer" 2>/dev/null || true
    rm -f "$UNIT_DIR/$unit.service" "$UNIT_DIR/$unit.timer"
  done
  systemctl --user disable --now "$PREFIX-desk.service" 2>/dev/null || true
  rm -f "$UNIT_DIR/$PREFIX-desk.service"
  systemctl --user daemon-reload
}

if [ "$UNINSTALL" = 1 ]; then
  have_systemd && remove_units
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
RUN_PATH="$(dirname "$NODE"):$(dirname "$(command -v gh)"):/usr/local/bin:/usr/bin:/bin"

write_unit() { # name command time description
  cat >"$UNIT_DIR/$PREFIX-$1.service" <<UNIT
[Unit]
Description=$4
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
Environment=PATH=$RUN_PATH
Environment=PUBLISH_TIME=$PUBLISH_TIME
ExecStart=$RUNNER $2
TimeoutStartSec=90min
UNIT
  cat >"$UNIT_DIR/$PREFIX-$1.timer" <<UNIT
[Unit]
Description=$4 at $3 IST

[Timer]
OnCalendar=*-*-* $3:00 Asia/Kolkata
Persistent=true
RandomizedDelaySec=3min

[Install]
WantedBy=timers.target
UNIT
}

# The desk as a long-running service: restarted whenever it stops (a crash, or the LAN address not up yet at boot).
write_desk_unit() {
  cat >"$UNIT_DIR/$PREFIX-desk.service" <<UNIT
[Unit]
Description=Intelleo editor's desk
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=0

[Service]
Type=simple
WorkingDirectory=$REPO
Environment=PATH=$RUN_PATH
Environment=PUBLISH_TIME=$PUBLISH_TIME
ExecStart=$NODE --disable-warning=ExperimentalWarning --env-file-if-exists=$REPO/.env $REPO/scripts/desk.mjs${DESK_HOST:+ --host=$DESK_HOST}
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
UNIT
}

if have_systemd; then
  mkdir -p "$UNIT_DIR"
  remove_units
  write_unit draft draft "$DRAFT_TIME" "Intelleo editorial: draft into the review window"
  write_unit publish publish "$PUBLISH_TIME" "Intelleo editorial: publish due drafts"
  [ "$DESK" = 1 ] && write_desk_unit
  systemctl --user daemon-reload
  systemctl --user enable --now "$PREFIX-draft.timer" "$PREFIX-publish.timer"
  echo "Installed systemd timers:"
  systemctl --user list-timers "$PREFIX-*" --no-pager --no-legend || true
  if [ "$DESK" = 1 ]; then
    systemctl --user enable --now "$PREFIX-desk.service"
    echo
    echo "The editor's desk runs as $PREFIX-desk.service: http://${DESK_HOST:-127.0.0.1}:4400"
    echo "  logs:    journalctl --user -u $PREFIX-desk -f"
    echo "  restart: systemctl --user restart $PREFIX-desk   (after pulling new desk code)"
  fi
  if [ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != "yes" ]; then
    echo
    echo "Note: the timers only run while you are logged in. To run them when logged out too:"
    echo "  sudo loginctl enable-linger $USER"
  fi
else
  if [ "$(date +%z)" != "+0530" ]; then
    echo "This machine is not on IST; cron uses local time, so adjust the times accordingly." >&2
  fi
  cron_line() { local hour="${2%:*}" minute="${2#*:}"; echo "$((10#$minute)) $((10#$hour)) * * * PATH=$RUN_PATH PUBLISH_TIME=$PUBLISH_TIME $RUNNER $1 $CRON_MARK"; }
  { crontab -l 2>/dev/null | grep -v "$CRON_MARK" || true; cron_line draft "$DRAFT_TIME"; cron_line publish "$PUBLISH_TIME"; } | crontab -
  echo "Installed crontab entries for draft ($DRAFT_TIME) and publish ($PUBLISH_TIME)."
fi
[ "$DESK" = 1 ] && have_systemd || echo "Review drafts: npm run desk, then open http://127.0.0.1:4400"
echo "Logs: $REPO/.editorial/logs/"
