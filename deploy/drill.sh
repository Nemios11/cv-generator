#!/usr/bin/env bash
# Rollback drill: proves, on a real environment, that a bad release is detected
# and rolled back (ADR 0007 part 4). Run regularly in staging by the workflow
# "Rollback drill"; never in production.
#
#   bash deploy/drill.sh <env> <version>      env: dev or staging
#
# <version> is a good version whose images exist (deploy/build.sh). Steps:
#  1. drill version <version>-drill: the same images, with the API's fault
#     injection switch on (CV_FAULT_INJECTION_PATHS=/api/me answers 500);
#  2. <version> released, if it is not already the live version (baseline);
#  3. <version>-drill released, as a bad release would be;
#  4. watchdog --once: waits for the observation window, sees /api/me outside
#     the control band and runs rollback;
#  5. checks: <version> is live again, the history records the rollback, and
#     status, after a new window, is inside the band.
# Prints the time to restore (from the bad release to the end of the rollback).
#
# The observation window defaults to 60 s here (CV_STATUS_WINDOW_SECONDS):
# synthetic traffic calls every endpoint every 2 s, so a minute is ~30 requests.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

env="${1:?usage: deploy/drill.sh <dev|staging> <version>}"
version="${2:?usage: deploy/drill.sh <dev|staging> <version>}"
require_env "$env"
[[ "$env" != prod ]] || die "the rollback drill never runs in prod"
[[ "$version" =~ ^[0-9a-f]{12}$ ]] || die "invalid version '$version' (12 hex characters)"
export CV_STATUS_WINDOW_SECONDS="${CV_STATUS_WINDOW_SECONDS:-60}"
export CV_DEPLOY_ACTOR="${CV_DEPLOY_ACTOR:-drill}"
stack=(bash "$deploy_dir/stack.sh" "$env")
drill="$version-drill"
fault_path=/api/me

step() { log "drill [$env] $*"; }

# 1. Drill images. Only the API changes; the others are the same images under
#    the drill tag, so that a release is always four images of one version.
for name in "${release_components[@]}"; do
  image_exists "$(image_name "$name" "$version")" \
    || die "image $(image_name "$name" "$version") not found: run bash deploy/build.sh $version"
done
if ! image_exists "$(image_name api "$drill")"; then
  step "1. building $drill (fault injection on $fault_path)"
  ctx="$(mktemp -d)"
  trap 'rm -rf "$ctx"' EXIT
  printf 'FROM %s\nENV CV_FAULT_INJECTION_PATHS=%s\n' "$(image_name api "$version")" "$fault_path" > "$ctx/Containerfile"
  "$engine" build --label "org.opencontainers.image.revision=$drill" --label "cv-generator.drill=true" \
    -t "$(image_name api "$drill")" -f "$(native_path "$ctx/Containerfile")" "$(native_path "$ctx")" >&2
fi
for name in web db idp; do
  "$engine" tag "$(image_name "$name" "$version")" "$(image_name "$name" "$drill")"
done

# 2. Baseline.
if [[ "$("${stack[@]}" version)" != "$version" ]]; then
  step "2. releasing the baseline $version"
  "${stack[@]}" release "$version" >/dev/null
else
  step "2. baseline $version is already live"
fi

# 3. The bad release.
step "3. releasing the bad version $drill"
started="$(date -u +%s)"
"${stack[@]}" release "$drill" >/dev/null

# 4. The watchdog has to notice and roll back.
step "4. watchdog: waiting ${CV_STATUS_WINDOW_SECONDS} s of traffic, then checking the control band"
set +e
bash "$deploy_dir/watchdog.sh" "$env" --once
outcome=$?
set -e
restored="$(date -u +%s)"
[[ "$outcome" == 3 ]] || die "FAILED: the watchdog did not roll back the bad release (exit $outcome)"

# 5. Checks, from the environment itself.
live="$("${stack[@]}" version)"
[[ "$live" == "$version" ]] || die "FAILED: after the rollback $live is live, expected $version"
# History columns: id kind version previous started finished finished_epoch outcome ticket actor
"${stack[@]}" history | tail -n 1 \
  | awk -F'\t' -v v="$version" -v d="$drill" '$2 == "rollback" && $3 == v && $4 == d && $8 == "ok" { ok = 1 } END { exit !ok }' \
  || die "FAILED: the history does not record the rollback $drill -> $version"
step "5. $version is live again; checking it is inside the band after a new window"
"${stack[@]}" status --wait --json | grep -q '"breached":false' \
  || die "FAILED: $version is outside the control band after the rollback"

step "PASSED: bad release detected and rolled back, time to restore $((restored - started)) s"
