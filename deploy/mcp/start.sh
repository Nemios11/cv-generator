#!/usr/bin/env bash
# Starts (or stops) the deploy MCP server of one environment.
#
#   bash deploy/mcp/start.sh <env> [--build]   start cv-deploy-<env>
#   bash deploy/mcp/start.sh <env> --stop      stop and remove it
#
# The server runs in a container named cv-deploy-<env>:
#  - on the sandbox network cv-sandbox-internal, with the alias deploy-<env>:
#    the agent container reaches it at http://deploy-<env>:8080/mcp (.mcp.json);
#  - published on the host at 127.0.0.1:<port> (dev 9280, staging 9380,
#    prod 9480) for deploy/mcp/src/client.ts and for people;
#  - with the container engine socket mounted: it is the only holder of the
#    power to deploy;
#  - with ONLY this environment's state directory mounted (secrets, history,
#    token): the dev server never sees production passwords;
#  - prod only: also on the egress network, to read the change tickets on
#    GitHub (the agent is not on that network).
# The bearer token is generated on first start in <state>/<env>/mcp-token.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

env="${1:?usage: deploy/mcp/start.sh <env> [--build|--stop]}"; shift
require_env "$env"
build=0; stop=0
for arg in "$@"; do
  case "$arg" in --build) build=1 ;; --stop) stop=1 ;; *) die "unknown option $arg" ;; esac
done

name="cv-deploy-$env"
image="cv-deploy-mcp:local"
network="cv-sandbox-internal"
egress_network="cv-sandbox-egress"
declare -A ports=([dev]=9280 [staging]=9380 [prod]=9480)
state="$(state_dir_of "$env")"
token_file="$state/mcp-token"

"$engine" rm -f "$name" >/dev/null 2>&1 || true
((stop)) && { log "$name stopped"; exit 0; }

if ((build)) || ! image_exists "$image"; then
  "$engine" build -t "$image" -f "$(native_path "$deploy_dir/mcp/Containerfile")" "$(native_path "$deploy_dir")" >&2
fi

mkdir -p "$state"
if [[ ! -s "$token_file" ]]; then
  ( umask 077; openssl rand -hex 32 > "$token_file" )
  log "generated the token of deploy-$env in $token_file"
fi

# Engine socket as seen by the engine itself (inside the Podman machine).
if [[ "$engine" == podman ]]; then
  socket="$(podman info --format '{{.Host.RemoteSocket.Path}}')"
  socket="${socket#unix://}"
else
  socket=/var/run/docker.sock
fi

"$engine" network inspect "$network" >/dev/null 2>&1 || "$engine" network create --internal "$network" >/dev/null

# User of the server process. Podman (rootless): root in the container is the
# host user, owner of the state directory. Docker (CI): root in the container
# has no capabilities (--cap-drop ALL, so no CAP_DAC_OVERRIDE) and cannot read
# the 0600 token of the runner's user: run as that user, with the group of the
# engine socket to drive the engine.
user_args=()
if [[ "$engine" == docker ]]; then
  user_args=(--user "$(id -u):$(id -g)" --group-add "$(stat -c %g "$socket")")
fi

window="${CV_STATUS_WINDOW_SECONDS:-$(env_value "$deploy_dir/env/$env.env" STATUS_WINDOW_SECONDS)}"
"$engine" run -d --name "$name" \
  --network "$network" --network-alias "deploy-$env" \
  -p "127.0.0.1:${ports[$env]}:8080" \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --restart unless-stopped "${user_args[@]}" \
  -v "$socket:/var/run/docker.sock" \
  -v "$(native_path "$state"):/state/$env" \
  -e "DEPLOY_ENV=$env" -e "DEPLOY_TOKEN_FILE=/state/$env/mcp-token" \
  -e "CV_STATUS_WINDOW_SECONDS=$window" \
  "$image" >/dev/null

# deploy-prod reads the change tickets on api.github.com (src/gate.ts): it is
# also attached to the egress network of the sandbox, which the agent is not
# on. The other servers need no Internet and stay on the internal network only.
if [[ "$env" == prod ]]; then
  "$engine" network inspect "$egress_network" >/dev/null 2>&1 || "$engine" network create "$egress_network" >/dev/null
  "$engine" network connect "$egress_network" "$name"
fi

# Readiness checked from inside the container: Docker does not publish ports
# of a container attached only to an internal network (Podman does), so the
# host port is a convenience, not something to rely on.
for _ in $(seq 1 30); do
  if "$engine" exec "$name" node -e \
      "fetch('http://127.0.0.1:8080/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
      >/dev/null 2>&1; then
    log "deploy-$env is up: http://deploy-$env:8080/mcp (sandbox), http://127.0.0.1:${ports[$env]}/mcp (host, Podman)"
    exit 0
  fi
  sleep 1
done
"$engine" logs "$name" >&2 || true
die "deploy-$env did not start"
