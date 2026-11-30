/**
 * Production gate: is this change ticket an authorization, by a release
 * manager, to release exactly this version to production?
 *
 * The same code is checked in two places (ADR 0007, part 3):
 *  - by the deploy-prod server itself (server.ts), so that the gate holds even
 *    with a modified client or no hook at all;
 *  - by the PreToolUse hook inside the agent sandbox (hook.ts), so that the
 *    agent is stopped before the call leaves Claude Code.
 *
 * A change ticket is a GitHub issue. It authorizes a release when:
 *  1. it is an issue (not a pull request) and it is open;
 *  2. its title names exactly one version, the one being released;
 *  3. it carries the approval label (release-approved);
 *  4. the LAST time that label was added, a release manager added it;
 *  5. the title was not changed after that approval.
 * Rule 5 matters because the agent (or anyone) could otherwise retitle an
 * approved ticket to another version. Every doubt refuses: an unreachable
 * GitHub, an unexpected answer or a missing setting is a "no" (fail closed).
 */
export interface GateDecision {
  authorized: boolean;
  reason: string;
}

export interface TicketPolicy {
  /** owner/name of the repository whose issues are the change tickets. */
  repository: string;
  /** GitHub logins allowed to approve (case-insensitive). */
  releaseManagers: string[];
  /** Label that means "approved". */
  approvalLabel: string;
  /** GET on the GitHub REST API (path starts with /repos/...); rejects on any non-2xx answer. */
  getJson: (path: string) => Promise<unknown>;
}

const VERSION = /^[0-9a-f]{12}$/;
const VERSION_IN_TEXT = /(?<![0-9a-f])[0-9a-f]{12}(?![0-9a-f])/g;
const MAX_EVENTS = 100;

interface Issue {
  number?: number;
  state?: string;
  title?: string;
  pull_request?: unknown;
  labels?: Array<{ name?: string } | string>;
}

interface IssueEvent {
  event?: string;
  actor?: { login?: string } | null;
  label?: { name?: string };
}

const refuse = (reason: string): GateDecision => ({ authorized: false, reason });

export async function checkProductionTicket(
  ticket: number | undefined,
  version: string,
  policy: TicketPolicy,
): Promise<GateDecision> {
  if (ticket === undefined) return refuse("a production release needs a change ticket (GitHub issue number)");
  if (!Number.isInteger(ticket) || ticket <= 0) return refuse(`invalid ticket '${ticket}'`);
  if (!VERSION.test(version)) return refuse(`invalid version '${version}'`);
  const managers = policy.releaseManagers.map((m) => m.trim().toLowerCase()).filter(Boolean);
  if (!/^[\w.-]+\/[\w.-]+$/.test(policy.repository) || managers.length === 0 || !policy.approvalLabel) {
    return refuse("the production gate is not configured (repository, release managers, label)");
  }

  const where = `ticket #${ticket}`;
  let issue: Issue;
  let events: IssueEvent[];
  try {
    issue = (await policy.getJson(`/repos/${policy.repository}/issues/${ticket}`)) as Issue;
    const page = await policy.getJson(`/repos/${policy.repository}/issues/${ticket}/events?per_page=${MAX_EVENTS}`);
    if (!Array.isArray(page)) return refuse(`${where}: unexpected answer from GitHub for its events`);
    events = page as IssueEvent[];
  } catch (error) {
    return refuse(`${where} cannot be verified: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (issue.number !== ticket) return refuse(`${where}: unexpected answer from GitHub`);
  if (issue.pull_request !== undefined) return refuse(`${where} is a pull request, not a change ticket`);
  if (issue.state !== "open") return refuse(`${where} is ${issue.state ?? "in an unknown state"}, not open`);

  const named = [...new Set((issue.title ?? "").match(VERSION_IN_TEXT) ?? [])];
  if (named.length !== 1 || named[0] !== version) {
    return refuse(
      `${where} names ${named.length === 0 ? "no version" : named.join(", ")} in its title, ` +
        `it must name exactly ${version}`,
    );
  }

  const labels = (issue.labels ?? []).map((l) => (typeof l === "string" ? l : (l.name ?? "")));
  if (!labels.includes(policy.approvalLabel)) {
    return refuse(`${where} does not carry the label ${policy.approvalLabel}: the release manager has not approved it`);
  }

  // GitHub returns at most MAX_EVENTS per page; a longer history is not
  // something a change ticket should have, and reading half of it could miss
  // a later change, so it is refused.
  if (events.length >= MAX_EVENTS) return refuse(`${where} has too many events to be verified`);
  const approvals = events
    .map((e, index) => ({ e, index }))
    .filter(({ e }) => e.event === "labeled" && e.label?.name === policy.approvalLabel);
  const last = approvals.at(-1);
  if (!last) return refuse(`${where}: no record of who added ${policy.approvalLabel}`);
  const approver = last.e.actor?.login ?? "";
  if (!managers.includes(approver.toLowerCase())) {
    return refuse(`${where}: ${policy.approvalLabel} was added by '${approver || "unknown"}', who is not a release manager`);
  }
  if (events.slice(last.index + 1).some((e) => e.event === "renamed")) {
    return refuse(`${where}: the title changed after the approval; the release manager must approve it again`);
  }

  return { authorized: true, reason: `${where} approved by ${approver} for ${version}` };
}

/** Reads KEY=value lines (the format of deploy/env/<env>.env); comments and blank lines are ignored. */
export function parseEnvFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match) values[match[1]] = match[2].trim();
  }
  return values;
}

/** The ticket policy part of an environment file (CHANGE_TICKET_* and RELEASE_MANAGERS). */
export function policySettings(values: Record<string, string>) {
  return {
    repository: values.CHANGE_TICKET_REPOSITORY ?? "",
    releaseManagers: (values.RELEASE_MANAGERS ?? "").split(","),
    approvalLabel: values.CHANGE_TICKET_LABEL ?? "",
  };
}
