/**
 * PreToolUse hook of Claude Code on the deploy release tools: the autonomy
 * tier of each environment (ADR 0007, part 3).
 *
 *   dev      allow: the agent releases freely
 *   staging  allow from the pipeline on main (push to main in GitHub Actions),
 *            otherwise ask the engineer
 *   prod     allow only with a change ticket that a release manager approved
 *            for exactly this version (gate.ts), otherwise deny
 *
 * It runs inside the agent sandbox, declared in the managed settings of the
 * image (/etc/claude-code/managed-settings.json, with allowManagedHooksOnly):
 * the agent can neither edit nor disable it. The rules of production come from
 * the copy of deploy/env/prod.env baked into the image, not from the workspace,
 * and the pipeline variables from the environment the container started with.
 *
 * Input: the hook JSON on stdin (tool_name, tool_input). Output: a
 * permissionDecision on stdout. Any error denies (fail closed). Even if the
 * hook did not run at all, production stays closed: release is not on the
 * allowlist of a production job, and the server checks the ticket again.
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkProductionTicket, parseEnvFile, policySettings } from "./gate.ts";

type Decision = "allow" | "ask" | "deny";

export interface HookInput {
  tool_name?: string;
  tool_input?: { version?: unknown; ticket?: unknown };
}

export interface HookContext {
  env: Record<string, string | undefined>;
  prodSettings: () => Record<string, string>;
  getJson: (path: string) => Promise<unknown>;
}

const RELEASE_TOOL = /^mcp__deploy-(dev|staging|prod)__release$/;

/** A run of the staging workflow started by a push to main (.github/workflows/deploy-staging.yml). */
function pipelineOnMain(env: HookContext["env"]): boolean {
  return env.GITHUB_ACTIONS === "true" && env.GITHUB_EVENT_NAME === "push" && env.GITHUB_REF === "refs/heads/main";
}

export async function decide(input: HookInput, context: HookContext): Promise<{ decision: Decision; reason: string }> {
  const tool = input.tool_name ?? "";
  const match = RELEASE_TOOL.exec(tool);
  // The matcher sends every MCP release tool here: one that is not a known
  // deploy server (another name for the same URL, for instance) is refused.
  if (!match) return { decision: "deny", reason: `${tool || "unknown tool"}: not one of the deploy servers` };

  switch (match[1]) {
    case "dev":
      return { decision: "allow", reason: "dev: the agent releases freely" };
    case "staging":
      return pipelineOnMain(context.env)
        ? { decision: "allow", reason: `staging: release from the pipeline on main (run ${context.env.GITHUB_RUN_ID ?? "?"})` }
        : { decision: "ask", reason: "staging: outside the pipeline on main, an engineer confirms the release" };
    default: {
      const { version, ticket } = input.tool_input ?? {};
      const gate = await checkProductionTicket(
        typeof ticket === "number" ? ticket : undefined,
        typeof version === "string" ? version : "",
        { ...policySettings(context.prodSettings()), getJson: context.getJson },
      );
      return gate.authorized
        ? { decision: "allow", reason: `prod: ${gate.reason}` }
        : { decision: "deny", reason: `prod: release refused, ${gate.reason}` };
    }
  }
}

/**
 * The environment the container was started with (by sandbox/agent.sh), read
 * from PID 1. Not process.env: the agent can add variables to Claude Code
 * through the project settings (.claude/settings.json, "env"), but it cannot
 * change the environment of a process that has already started.
 */
function initialEnvironment(): Record<string, string> {
  try {
    const values: Record<string, string> = {};
    for (const entry of readFileSync("/proc/1/environ", "utf8").split(String.fromCharCode(0))) {
      const at = entry.indexOf("=");
      if (at > 0) values[entry.slice(0, at)] = entry.slice(at + 1);
    }
    return values;
  } catch {
    return {}; // unknown: staging asks, production does not depend on it
  }
}

/**
 * GET on the GitHub API with curl through the sandbox egress proxy. Proxy and
 * CA bundle are fixed and curl gets an empty environment, so variables set by
 * the agent (HTTPS_PROXY, CURL_CA_BUNDLE) cannot point it at a forged answer.
 */
function curlJson(path: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/curl",
      [
        "-fsS", "-m", "15", "-q",
        "--proxy", "http://cv-sandbox-proxy:8888",
        "--cacert", "/etc/ssl/certs/ca-certificates.crt",
        "-H", "Accept: application/vnd.github+json",
        "-H", "User-Agent: cv-generator-deploy-gate",
        `https://api.github.com${path}`,
      ],
      { maxBuffer: 4 * 1024 * 1024, env: {} },
      (error, stdout, stderr) => {
        if (error) return reject(new Error(`GitHub request failed (${stderr.trim() || error.message})`));
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(new Error("GitHub answered something that is not JSON"));
        }
      },
    );
  });
}

function emit(decision: Decision, reason: string): void {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: reason },
    }) + "\n",
  );
}

async function main(): Promise<void> {
  try {
    const input = JSON.parse(readFileSync(0, "utf8")) as HookInput;
    const here = dirname(fileURLToPath(import.meta.url));
    const { decision, reason } = await decide(input, {
      env: initialEnvironment(),
      prodSettings: () => parseEnvFile(readFileSync(join(here, "prod.env"), "utf8")),
      getJson: curlJson,
    });
    emit(decision, reason);
  } catch (error) {
    emit("deny", `deploy gate error, release refused (fail closed): ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
