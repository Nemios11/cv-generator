// Tests of the production gate and of the autonomy tiers: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkProductionTicket, parseEnvFile, policySettings, type TicketPolicy } from "./gate.ts";
import { decide, type HookContext } from "./hook.ts";

const V = "9b1590d51826";
const OTHER = "5a97f0e0d10f";

interface Fake {
  issue?: Record<string, unknown>;
  events?: unknown[];
  fail?: boolean;
}

function policy(fake: Fake = {}): TicketPolicy {
  const issue = {
    number: 7,
    state: "open",
    title: `Release ${V} to production`,
    labels: [{ name: "change" }, { name: "release-approved" }],
    ...fake.issue,
  };
  const events = fake.events ?? [
    { event: "labeled", actor: { login: "cv-agent[bot]" }, label: { name: "change" } },
    { event: "labeled", actor: { login: "Nemios11" }, label: { name: "release-approved" } },
  ];
  return {
    repository: "Nemios11/cv-generator",
    releaseManagers: ["nemios11"],
    approvalLabel: "release-approved",
    getJson: async (path) => {
      if (fake.fail) throw new Error("network unreachable");
      if (path === "/repos/Nemios11/cv-generator/issues/7") return issue;
      if (path === "/repos/Nemios11/cv-generator/issues/7/events?per_page=100") return events;
      throw new Error(`unexpected path ${path}`);
    },
  };
}

const approvedBy = (login: string) => ({ event: "labeled", actor: { login }, label: { name: "release-approved" } });

test("an open ticket approved by a release manager for this version authorizes it", async () => {
  const d = await checkProductionTicket(7, V, policy());
  assert.equal(d.authorized, true, d.reason);
  assert.match(d.reason, /approved by Nemios11/);
});

const refusals: Array<[string, number | undefined, string, Fake, RegExp]> = [
  ["no ticket", undefined, V, {}, /needs a change ticket/],
  ["invalid version", 7, "; rm -rf /", {}, /invalid version/],
  ["GitHub unreachable", 7, V, { fail: true }, /cannot be verified: network unreachable/],
  ["a pull request", 7, V, { issue: { pull_request: {} } }, /is a pull request/],
  ["a closed ticket", 7, V, { issue: { state: "closed" } }, /is closed/],
  ["another version in the title", 7, OTHER, {}, /must name exactly 5a97f0e0d10f/],
  ["two versions in the title", 7, V, { issue: { title: `Release ${V} or ${OTHER}` } }, /names 9b1590d51826, 5a97f0e0d10f/],
  ["no version in the title", 7, V, { issue: { title: "Release the latest" } }, /names no version/],
  ["no approval label", 7, V, { issue: { labels: [{ name: "change" }] } }, /does not carry the label/],
  ["label without a record", 7, V, { events: [] }, /no record of who added/],
  ["approved by someone else", 7, V, { events: [approvedBy("cv-agent[bot]")] }, /not a release manager/],
  [
    "re-added by someone else after the approval",
    7,
    V,
    { events: [approvedBy("Nemios11"), { event: "unlabeled", label: { name: "release-approved" } }, approvedBy("intruder")] },
    /added by 'intruder'/,
  ],
  [
    "title changed after the approval",
    7,
    V,
    { events: [approvedBy("Nemios11"), { event: "renamed", actor: { login: "cv-agent[bot]" } }] },
    /title changed after the approval/,
  ],
  ["too many events", 7, V, { events: Array.from({ length: 100 }, () => approvedBy("Nemios11")) }, /too many events/],
  ["an unexpected answer", 7, V, { issue: { number: 8 } }, /unexpected answer/],
];

for (const [name, ticket, version, fake, reason] of refusals) {
  test(`refused: ${name}`, async () => {
    const d = await checkProductionTicket(ticket, version, policy(fake));
    assert.equal(d.authorized, false);
    assert.match(d.reason, reason);
  });
}

test("refused when the gate is not configured", async () => {
  const d = await checkProductionTicket(7, V, { ...policy(), releaseManagers: [""] });
  assert.equal(d.authorized, false);
  assert.match(d.reason, /not configured/);
});

test("the prod environment file configures the gate", () => {
  const settings = policySettings(
    parseEnvFile("# comment\nCHANGE_TICKET_REPOSITORY=Nemios11/cv-generator\r\nCHANGE_TICKET_LABEL=release-approved\nRELEASE_MANAGERS=Nemios11, other\n"),
  );
  assert.deepEqual(settings, {
    repository: "Nemios11/cv-generator",
    releaseManagers: ["Nemios11", " other"],
    approvalLabel: "release-approved",
  });
});

// --- Autonomy tiers (hook) ---------------------------------------------------

const pipeline = { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/main", GITHUB_RUN_ID: "42" };

function context(env: HookContext["env"] = {}, fake: Fake = {}): HookContext {
  const p = policy(fake);
  return {
    env,
    prodSettings: () => ({
      CHANGE_TICKET_REPOSITORY: p.repository,
      CHANGE_TICKET_LABEL: p.approvalLabel,
      RELEASE_MANAGERS: "Nemios11",
    }),
    getJson: p.getJson,
  };
}

const release = (server: string, input: Record<string, unknown> = { version: V }) => ({
  tool_name: `mcp__${server}__release`,
  tool_input: input,
});

test("dev: allowed", async () => {
  assert.equal((await decide(release("deploy-dev"), context())).decision, "allow");
});

test("staging: allowed from the pipeline on main", async () => {
  const d = await decide(release("deploy-staging"), context(pipeline));
  assert.equal(d.decision, "allow");
  assert.match(d.reason, /run 42/);
});

for (const [name, env] of [
  ["outside CI", {}],
  ["from a pull request", { ...pipeline, GITHUB_EVENT_NAME: "pull_request" }],
  ["from another branch", { ...pipeline, GITHUB_REF: "refs/heads/m1/agent-pipeline" }],
] as const) {
  test(`staging: asks ${name}`, async () => {
    assert.equal((await decide(release("deploy-staging"), context(env))).decision, "ask");
  });
}

test("prod: allowed with an approved ticket", async () => {
  const d = await decide(release("deploy-prod", { version: V, ticket: 7 }), context());
  assert.equal(d.decision, "allow", d.reason);
});

test("prod: denied without a ticket, even from the pipeline on main", async () => {
  const d = await decide(release("deploy-prod"), context(pipeline));
  assert.equal(d.decision, "deny");
  assert.match(d.reason, /needs a change ticket/);
});

test("prod: denied when the ticket cannot be verified", async () => {
  const d = await decide(release("deploy-prod", { version: V, ticket: 7 }), context({}, { fail: true }));
  assert.equal(d.decision, "deny");
});

test("prod: a ticket given as a string is not a ticket", async () => {
  const d = await decide(release("deploy-prod", { version: V, ticket: "7" }), context());
  assert.equal(d.decision, "deny");
});

test("an unknown server with a release tool is denied", async () => {
  assert.equal((await decide(release("prod-alias"), context(pipeline))).decision, "deny");
  assert.equal((await decide({}, context())).decision, "deny");
});
