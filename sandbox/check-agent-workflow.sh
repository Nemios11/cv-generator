#!/usr/bin/env bash
# Policy check of the workflows that run the agent (runs in CI on every pull
# request). Fails if an agent job could obtain production credentials, broad
# rights, or deployment powers beyond its tier.
#   .github/workflows/agent.yml           manual agent job (ADR 0006)
#   .github/workflows/deploy-staging.yml  staging release by the agent (ADR 0007)
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
fail=0
check() { if eval "$2"; then echo "PASS  $1"; else echo "FAIL  $1"; fail=1; fi; }
# Number of permission entries under the job-level "permissions:" of a job.
job_permissions() { sed -n "/^    permissions:/,/^    [a-z#]/p" "$1" | grep -Ec "^      [a-z-]+:" || true; }
secrets_of() { grep -Eo 'secrets\.[A-Za-z0-9_]+' "$1" | sort -u || true; }

echo "== agent.yml (manual agent job)"
wf="$root/.github/workflows/agent.yml"
check "agent workflow exists" '[[ -f "$wf" ]]'
check "default permissions are empty (permissions: {})" 'grep -Eq "^permissions: \{\}" "$wf"'
check "no deployment environment (production secrets unreachable)" '! grep -Eq "^\s*environment:" "$wf"'
check "no pull_request_target / push triggers (manual start only)" '! grep -Eq "^\s*(pull_request_target|push|schedule|issue_comment):" "$wf"'
check "job token is read-only (contents: read, nothing else)" \
  '[[ "$(job_permissions "$wf")" == 1 ]] && grep -Eq "^      contents: read" "$wf"'
check "short-lived token limited to contents and pull_requests" \
  '[[ "$(grep -Ec "permission-[a-z-]+:" "$wf")" == 2 ]] && grep -q "permission-contents: write" "$wf" && grep -q "permission-pull-requests: write" "$wf"'
check "only the agent secrets are referenced ($(secrets_of "$wf" | tr '\n' ' '))" \
  '[[ -z "$(secrets_of "$wf" | grep -Ev "^secrets\.(CV_AGENT_APP_PRIVATE_KEY|CLAUDE_CODE_OAUTH_TOKEN)$")" ]]'
check "no deployment power (no --deploy)" '! grep -q -- "--deploy" "$wf"'

echo "== deploy-staging.yml (staging release by the agent)"
wf="$root/.github/workflows/deploy-staging.yml"
check "staging workflow exists" '[[ -f "$wf" ]]'
check "default permissions are empty (permissions: {})" 'grep -Eq "^permissions: \{\}" "$wf"'
check "no deployment environment (production secrets unreachable)" '! grep -Eq "^\s*environment:" "$wf"'
check "started only by a push to main" \
  '[[ "$(sed -n "/^on:/,/^[a-z]/p" "$wf" | grep -Ec "^  [a-z_]+:")" == 1 ]] && grep -Eq "^  push:" "$wf" && grep -Eq "^    branches: \[main\]" "$wf"'
check "agent job token is read-only (contents: read, nothing else)" \
  '[[ "$(job_permissions "$wf" | tail -n 1)" == 1 ]] && grep -Eq "^      contents: read" "$wf"'
check "only the Claude token is referenced ($(secrets_of "$wf" | tr '\n' ' '))" \
  '[[ "$(secrets_of "$wf" | tr "\n" " ")" == "secrets.CLAUDE_CODE_OAUTH_TOKEN " ]]'
check "the agent gets the staging deploy token only, and no GitHub token" \
  '[[ "$(grep -Eo -- "--deploy [a-z]+" "$wf" | sort -u)" == "--deploy staging" ]] && grep -q -- "--no-github" "$wf" && ! grep -q "GH_TOKEN" "$wf"'
check "allowlist: the three staging tools and nothing else" \
  '[[ "$(grep -Eo -- "--allowedTools \"[^\"]*\"" "$wf")" == "--allowedTools \"mcp__deploy-staging__release,mcp__deploy-staging__status,mcp__deploy-staging__rollback\"" ]]'
check "dontAsk mode (off-list calls are refused, the job never waits)" \
  'grep -q -- "--permission-mode dontAsk" "$wf" && ! grep -q "bypassPermissions" "$wf"'

echo "== all workflows"
# shellcheck disable=SC2034 # read inside check (eval)
others="$(grep -l -E 'CV_AGENT_APP_PRIVATE_KEY|CLAUDE_CODE_OAUTH_TOKEN|DEPLOY_[A-Z]+_TOKEN' "$root"/.github/workflows/*.y*ml \
  | grep -Ev '/(agent|deploy-staging)\.yml$' || true)"
check "agent and deploy credentials are used by no other workflow" '[[ -z "$others" ]]'
# shellcheck disable=SC2034
prod="$(grep -l -E -- '--deploy prod|deploy-prod__|start\.sh prod' "$root"/.github/workflows/*.y*ml || true)"
check "no workflow gives the agent the production deploy server" '[[ -z "$prod" ]]'

exit "$fail"
