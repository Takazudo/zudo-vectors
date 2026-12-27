import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  activeVersion,
  activationDigest,
  assertContext,
  assertOutput,
  assertPrior,
  assertRevision,
  assertRun,
  assertTarget,
  assertZone,
  inspect,
  promote,
  result,
  uploadedId,
} from "./deploy.js";

const head = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
assertRevision(head, head, head);
assert.throws(() => assertRevision(head, head, "b".repeat(40)), /stale main/);
assert.throws(() => assertRevision("main", "main", "main"), /stale main/);
const account = "1".repeat(32);
const pins = {
  VECTORS_SITE_AUTODEPLOY: "true",
  VECTORS_SITE_DOMAIN_ID: "d".repeat(32),
  VECTORS_SITE_WORKER_ID: "e".repeat(32),
  VECTORS_SITE_INITIAL_DEPLOYMENT_ID: "f".repeat(32),
  VECTORS_RECEIPT_SHA256: "1".repeat(64),
  GITHUB_ACTIONS: "true",
  GITHUB_RUN_ID: "12345",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_REPOSITORY: "Takazudo/zudo-vectors",
  GITHUB_REPOSITORY_ID: "1512335506",
  GITHUB_EVENT_NAME: "push",
  GITHUB_REF: "refs/heads/main",
  GITHUB_SHA: head,
  GITHUB_WORKFLOW_REF:
    "Takazudo/zudo-vectors/.github/workflows/main-deploy.yml@refs/heads/main",
  GITHUB_WORKFLOW_SHA: head,
  GH_TOKEN: "test",
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: "test",
};
const event = {
  repository: { id: 1512335506, full_name: pins.GITHUB_REPOSITORY },
  ref: pins.GITHUB_REF,
  after: head,
  deleted: false,
  forced: false,
};
assertContext(pins, event, head);
for (const key of Object.keys(pins))
  assert.throws(() => assertContext({ ...pins, [key]: "" }, event, head), key);
for (const change of [
  { GITHUB_RUN_ATTEMPT: "2" },
  { GITHUB_REF: "refs/heads/topic" },
  { GITHUB_EVENT_NAME: "pull_request" },
  { VECTORS_SITE_AUTODEPLOY: "false" },
  { CLOUDFLARE_ACCOUNT_ID: "0".repeat(32) },
])
  assert.throws(() => assertContext({ ...pins, ...change }, event, head));
for (const change of [
  { forced: true },
  { deleted: true },
  { repository: { id: 1 } },
  { after: "c".repeat(40) },
])
  assert.throws(() => assertContext(pins, { ...event, ...change }, head));

const run = {
  workflow_id: 469970700,
  path: ".github/workflows/main-deploy.yml",
  repository: event.repository,
  head_repository: event.repository,
  head_branch: "main",
  head_sha: head,
  event: "push",
  run_attempt: 1,
  status: "in_progress",
  conclusion: null,
};
assertRun(run, head, true);
for (const change of [
  { workflow_id: 2 },
  { path: "other" },
  { head_repository: { id: 3 } },
  { head_branch: "topic" },
  { event: "workflow_dispatch" },
  { run_attempt: 2 },
  { status: "completed" },
  { conclusion: "cancelled" },
])
  assert.throws(() => assertRun({ ...run, ...change }, head, true));

const config = {
  producer: { name: "cf", version: "1.1.0" },
  settings: { accountId: account },
  buildContext: { isPreview: false, mode: "production" },
};
const worker = {
  name: "zudo-vectors",
  compatibilityDate: "2026-12-17",
  workersDev: false,
  previewUrls: false,
  assets: {
    htmlHandling: "force-trailing-slash",
    notFoundHandling: "404-page",
  },
};
assertOutput(config, worker, account);
assert.throws(
  () => assertOutput(config, worker, "2".repeat(32)),
  /wrong Cloudflare account/,
);
assert.throws(() =>
  assertOutput(
    { ...config, buildContext: { isPreview: true } },
    worker,
    account,
  ),
);
assert.throws(() => assertOutput({ ...config, other: {} }, worker, account));
for (const bad of [
  { routes: ["unexpected"] },
  { previewUrls: true },
  { workersDev: true },
  { name: "other-worker" },
  { bindings: {} },
  { main: "script.js" },
  { assets: {} },
])
  assert.throws(
    () => assertOutput(config, { ...worker, ...bad }, account),
    /unexpected Worker config/,
  );

const domain = {
  id: pins.VECTORS_SITE_DOMAIN_ID,
  zone_id: "3".repeat(32),
  zone_name: "zudolab.dev",
  environment: "production",
  hostname: "zudo-vectors.zudolab.dev",
  service: "zudo-vectors",
  enabled: true,
  previews_enabled: false,
};
const flags = { enabled: false, previews_enabled: false };
assertTarget([domain], flags, pins);
for (const domains of [[], [domain, domain]])
  assert.throws(() => assertTarget(domains, flags, pins));
for (const change of [
  { id: "other" },
  { zone_name: "elsewhere" },
  { environment: "preview" },
  { service: "other" },
  { hostname: "other.example" },
  { enabled: false },
  { previews_enabled: true },
  { previews_enabled: undefined },
])
  assert.throws(() => assertTarget([{ ...domain, ...change }], flags, pins));
for (const change of [
  { enabled: true },
  { previews_enabled: true },
  { enabled: undefined },
])
  assert.throws(() => assertTarget([domain], { ...flags, ...change }, pins));
assertZone([{ pattern: "zudo-icons.zudolab.dev/*", script: "other" }]);
for (const pattern of [
  "*/*",
  "*.zudolab.dev/*",
  "https://zudo-vectors.zudolab.dev/path",
  "*vectors.zudolab.dev/foo",
])
  assert.throws(() => assertZone([{ pattern }]));
assert.throws(() =>
  assertZone([{ pattern: "other.example/*", script: worker.name }]),
);
assert.throws(() => result({ success: false, result: [] }));
assert.throws(() =>
  result({ success: true, result: [], result_info: { total_pages: 2 } }),
);

const oldId = "11111111-aaaa-4000-8000-000000000000";
const newId = "22222222-aaaa-4000-8000-000000000000";
const prior = {
  id: pins.VECTORS_SITE_INITIAL_DEPLOYMENT_ID,
  strategy: "percentage",
  versions: [{ version_id: oldId, percentage: 100 }],
};
const next = {
  id: "4".repeat(32),
  strategy: "percentage",
  versions: [{ version_id: newId, percentage: 100 }],
};
for (const versions of [
  [],
  [...prior.versions, ...next.versions],
  [{ version_id: oldId, percentage: 50 }],
])
  assert.throws(() => activeVersion({ ...prior, versions }));
await assert.rejects(assertPrior(next, pins), /unknown active/);
const previous = "a".repeat(40);
const managed = {
  ...next,
  annotations: {
    "workers/message": "zudo-vectors " + previous + " 42 " + newId,
  },
};
const success = {
  ...run,
  head_sha: previous,
  status: "completed",
  conclusion: "success",
};
const proof = {
  name: "Verified activation " + activationDigest(managed, pins, previous),
  head_sha: previous,
  run_attempt: 1,
  status: "completed",
  conclusion: "success",
};
const history = async (path) =>
  path.endsWith("/jobs") ? { jobs: [proof] } : success;
await assert.rejects(
  assertPrior({ ...managed, id: "5".repeat(32) }, pins, history),
  /unverified prior/,
);
await assert.rejects(
  assertPrior(
    managed,
    { ...pins, VECTORS_SITE_WORKER_ID: "2".repeat(32) },
    history,
  ),
  /unverified prior/,
);
await assertPrior(managed, pins, history, (sha) => assert.equal(sha, previous));
await assert.rejects(assertPrior(managed, pins, async () => run));
assert.equal(uploadedId("│  Worker Version ID: " + newId + "\n"), newId);
assert.throws(() => uploadedId("Upload complete"));
assert.throws(() =>
  uploadedId(("Worker Version ID: " + newId + "\n").repeat(2)),
);

const script = "/workers/scripts/zudo-vectors";
const service = "/workers/services/zudo-vectors/environments/production";
const state = {
  "/workers/workers/zudo-vectors": {
    id: pins.VECTORS_SITE_WORKER_ID,
    name: worker.name,
    subdomain: flags,
  },
  "/workers/domains?service=zudo-vectors": [domain],
  "/workers/domains?hostname=zudo-vectors.zudolab.dev": [domain],
  [script + "/subdomain"]: flags,
  ["/zones/" + domain.zone_id + "/workers/routes"]: [],
  [service + "/routes?show_zonename=true"]: [],
  [service + "/bindings"]: [],
  [script + "/schedules"]: { schedules: [] },
  [script + "/deployments"]: { deployments: [prior] },
  [script + "/versions/" + newId]: { id: newId },
};
for (const key of Object.keys(state).filter((k) => !k.includes("/versions/"))) {
  await assert.rejects(
    inspect(pins, async (path) => (path === key ? undefined : state[path])),
  );
}
for (const fault of ["stale", "canceled", "changed", "tamper", "none"]) {
  const writes = [];
  let active = prior;
  let checked = 0;
  const operation = promote({
    pins,
    github: async (path) =>
      path.startsWith("/actions/")
        ? fault === "canceled" && writes.length
          ? { ...run, conclusion: "cancelled" }
          : run
        : { object: { sha: fault === "stale" ? previous : head } },
    get: async (path) =>
      path === script + "/deployments"
        ? { deployments: [active] }
        : state[path],
    verify: () => {
      checked++;
      if (fault === "tamper") throw Error("asset mismatch");
    },
    upload: () => {
      writes.push("upload");
      if (fault === "changed") active = next;
      return newId;
    },
    activate: async (body) => {
      assert.deepEqual(body.versions, next.versions);
      assert.equal(body.strategy, "percentage");
      writes.push("activate");
      active = next;
      return next;
    },
  });
  if (fault === "none") {
    await operation;
    assert.equal(checked, 2);
    assert.deepEqual(writes, ["upload", "activate"]);
  } else {
    await assert.rejects(operation);
    assert.deepEqual(
      writes,
      ["changed", "canceled"].includes(fault) ? ["upload"] : [],
    );
  }
}
console.log("Main deployment guard checks passed");
