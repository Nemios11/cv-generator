#!/usr/bin/env bash
# Watchdog of the control band: rolls an environment back when a release
# breaks it (ADR 0007 part 4; the trigger of stage 6, Maintain).
#
#   bash deploy/watchdog.sh <env> --once           one check, then exit
#   bash deploy/watchdog.sh <env> [--interval <s>]  check forever (default 60 s)
#
# A check is "status" of deploy/stack.sh: it waits for the observation window
# after the last release, then compares the 5xx rate of every endpoint with the
# threshold (1%). Outside the band ("breached": true) the watchdog runs
# "rollback", the same command people and the deploy MCP server use. It never
# releases anything and never decides where to go back to: stack.sh does.
#
# Exit codes of --once: 0 healthy, 3 breached and rolled back, 1 anything else
# (status unavailable, rollback failed).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

env="${1:?usage: deploy/watchdog.sh <env> [--once | --interval <seconds>]}"; shift
require_env "$env"
once=0; interval=60
while (($#)); do
  case "$1" in
    --once) once=1 ;;
    --interval) interval="${2:?--interval needs seconds}"; shift ;;
    *) die "unknown option $1" ;;
  esac
  shift
done
stack=(bash "$deploy_dir/stack.sh" "$env")
export CV_DEPLOY_ACTOR="${CV_DEPLOY_ACTOR:-watchdog}"

check() {
  local report
  report="$("${stack[@]}" status --wait --json)" || { log "$env: status unavailable"; return 1; }
  if ! grep -q '"breached":true' <<<"$report"; then
    log "$env: inside the control band: $report"
    return 0
  fi
  log "$env: OUTSIDE the control band, rolling back: $report"
  if "${stack[@]}" rollback >/dev/null; then
    log "$env: rolled back, $("${stack[@]}" version) is live"
    return 3
  fi
  log "$env: ROLLBACK FAILED"
  return 1
}

if ((once)); then
  check && exit 0 || exit $?
fi
while true; do
  check || true
  sleep "$interval"
done
