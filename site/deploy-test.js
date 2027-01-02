import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { origin } from "./admission.js";
import { assets } from "./bootstrap.js";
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

// The expanded site must fail the historical bootstrap before any file read.
const expanded = Object.fromEntries(
  Array.from({ length: 359 }, (_, i) => [i + ".json", null]),
);
assert.throws(
  () => assets({ origin, files: expanded }, () => assert.fail("read asset")),
  { code: "ERR_ASSERTION", actual: 359, expected: 259 },
);

const mainWorkflow = readFileSync(".github/workflows/main-deploy.yml", "utf8");
const promotion = mainWorkflow
  .split("      - id: activate")[1]
  .split("  receipt:")[0];
assert(mainWorkflow.includes("environment: site-production"));
for (const key of [
  "CLOUDFLARE_ACCOUNT_ID",
  "VECTORS_SITE_WORKER_ID",
  "VECTORS_SITE_DOMAIN_ID",
  "VECTORS_SITE_INITIAL_DEPLOYMENT_ID",
  "CLOUDFLARE_API_TOKEN",
]) {
  assert.equal(mainWorkflow.split(key).length, 3);
  assert(promotion.includes(key + ": ${{ secrets." + key + " }}"));
}
assert(promotion.includes("vars.VECTORS_SITE_AUTODEPLOY == 'true'"));
assert.equal(
  promotion.split("run: ").at(-1).trim(),
  `'"$CF_NODE" site/deploy.js --deploy'`,
);

// Credentials belong only to the final step. The default download must stay
// in this run and its digest must come from the credential-free verification.
const [verifyJob, production, proofJob] = mainWorkflow.split(
  /\n  (?:deploy|receipt):\n/,
);
assert.equal(
  verifyJob.split("permissions:")[0].trim(),
  "name: Canonical site\non:\n  push:\n    branches: [main]",
);
assert.doesNotMatch(
  verifyJob + production.split("- id: activate")[0] + proofJob,
  /secrets\s*[.\[]/i,
);
assert.doesNotMatch(verifyJob + proofJob, /environment:/);
assert.match(
  production,
  /needs: site\n[\s\S]*?success\(\) && !cancelled\(\) && needs.site.result == 'success'/,
);
for (const job of [verifyJob, production]) {
  for (const gate of [
    "github.repository == 'Takazudo/zudo-vectors'",
    "github.event.repository.id == 1512335506",
    "github.ref == 'refs/heads/main'",
    "github.event.after == github.sha",
    "github.run_attempt == '1'",
    "vars.VECTORS_SITE_AUTODEPLOY == 'true'",
    "ref: ${{ github.sha }}",
    "persist-credentials: false",
    "name: verified-site-${{ github.sha }}\n          path: evidence/vectors/",
  ])
    assert(job.includes(gate), gate);
}
assert(verifyJob.includes("!github.event.deleted && !github.event.forced"));
assert(verifyJob.includes("receipt: ${{ steps.admit.outputs.digest }}"));
assert(verifyJob.includes("sha256sum evidence/vectors/receipt.json"));
assert(verifyJob.includes("actions/upload-artifact@"));
assert(verifyJob.includes("if-no-files-found: error"));
assert(production.includes("github.event_name == 'push'"));
assert(production.includes("actions/download-artifact@"));
assert.doesNotMatch(
  production,
  /\b(?:repository|run-id|github-token|artifact-ids|pattern):/,
);
assert(
  promotion.includes(
    "VECTORS_RECEIPT_SHA256: ${{ needs.site.outputs.receipt }}",
  ),
);
assert(
  proofJob.includes("Verified activation ${{ needs.deploy.outputs.proof }}"),
);
assert.equal(mainWorkflow.split("site/deploy.js --deploy").length, 2);
assert.doesNotMatch(mainWorkflow, /--force|--override|\bcf deploy\b/);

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
  { GITHUB_EVENT_NAME: "workflow_dispatch" },
  { GITHUB_WORKFLOW_SHA: "b".repeat(40) },
  {
    GITHUB_WORKFLOW_REF: pins.GITHUB_WORKFLOW_REF.replace(
      "main-deploy",
      "bootstrap-site",
    ),
  },
  { VECTORS_RECEIPT_SHA256: head },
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
const latest = script + "/deployments?page=1&per_page=1";
const servicePath = "/workers/services/zudo-vectors";
const workerPath = "/workers/workers/zudo-vectors";
const state = {
  [servicePath]: {
    default_environment: { environment: "production", script: { tags: [] } },
  },
  [workerPath]: {
    tags: [],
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
  [latest]: { deployments: [prior] },
  [script + "/versions/" + newId]: { id: newId },
};
for (const key of Object.keys(state).filter((k) => !k.includes("/versions/"))) {
  await assert.rejects(
    inspect(pins, async (path) => (path === key ? undefined : state[path])),
  );
}
// Missing infrastructure is never a signal to provision or adopt a target.
for (const [path, value] of [
  [workerPath, null],
  [workerPath, { ...state[workerPath], id: "1".repeat(32) }],
  ["/workers/domains?service=zudo-vectors", []],
  [
    "/workers/domains?hostname=zudo-vectors.zudolab.dev",
    [{ ...domain, id: "2".repeat(40) }],
  ],
  [latest, { deployments: [] }],
  [latest, { deployments: [next] }],
]) {
  const writes = [];
  await assert.rejects(
    promote({
      pins,
      github: async (key) =>
        key.startsWith("/actions/") ? run : { object: { sha: head } },
      get: async (key) => (key === path ? value : state[key]),
      verify: () => {},
      upload: () => writes.push("upload"),
      activate: () => writes.push("activate"),
    }),
  );
  assert.deepEqual(writes, [], path);
}

for (const fault of [
  "stale",
  "canceled",
  "changed",
  "tamper",
  "late tamper",
  "late stale",
  "none",
]) {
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
        : {
            object: {
              sha:
                fault === "stale" || (fault === "late stale" && writes.length)
                  ? previous
                  : head,
            },
          },
    get: async (path) =>
      path === latest ? { deployments: [active] } : state[path],
    verify: () => {
      checked++;
      if (fault === "tamper" || (fault === "late tamper" && checked === 2))
        throw Error("asset mismatch");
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
      ["changed", "canceled", "late stale", "late tamper"].includes(fault)
        ? ["upload"]
        : [],
    );
  }
}
function historyPage(total, active) {
  return {
    success: true,
    result: { deployments: [active] },
    result_info: {
      page: 1,
      per_page: 1,
      count: 1,
      total_count: total,
      total_pages: total,
    },
  };
}
for (const total of [10, 11]) {
  const writes = [];
  let active = prior;
  const reads = [];
  const confirmed = await promote({
    pins,
    github: async (path) =>
      path.startsWith("/actions/") ? run : { object: { sha: head } },
    get: async (path) => {
      if (path !== latest) return state[path];
      const count = total + Number(active === next);
      reads.push(count);
      return result(historyPage(count, active), path);
    },
    verify: () => {},
    upload: () => {
      writes.push("upload");
      return newId;
    },
    activate: async (body) => {
      assert.deepEqual(body.versions, next.versions);
      writes.push("activate");
      active = next;
      return next;
    },
  });
  assert.deepEqual(reads, [total, total, total + 1]);
  assert.deepEqual(writes, ["upload", "activate"]);
  assert.equal(
    activationDigest(confirmed, pins, head),
    activationDigest(next, pins, head),
  );
}
const first = historyPage(11, prior);
for (const change of [
  { page: 2 },
  { per_page: 10 },
  { count: 0 },
  { total_count: 0 },
  { total_pages: -1 },
])
  assert.throws(() =>
    result(
      { ...first, result_info: { ...first.result_info, ...change } },
      latest,
    ),
  );
for (const deployments of [
  [],
  [next, prior],
  null,
  [{ ...next, versions: [] }],
]) {
  assert.throws(() => result({ ...first, result: { deployments } }, latest));
}
for (const path of [
  script + "/deployments",
  service + "/routes?show_zonename=true",
  service + "/bindings",
  "/workers/domains?service=zudo-vectors",
  "/zones/" + domain.zone_id + "/workers/routes",
]) {
  assert.throws(
    () => result({ ...first, result: [] }, path),
    /incomplete Cloudflare list/,
  );
}

function tagState(workerTags, serviceTags) {
  return {
    ...state,
    [workerPath]: { ...state[workerPath], tags: workerTags },
    [servicePath]: {
      default_environment: {
        environment: "production",
        script: { tags: serviceTags },
      },
    },
  };
}
const ordinary = tagState(["docs", "static"], ["static", "docs"]);
assert.equal(await inspect(pins, async (path) => ordinary[path]), prior);
for (const incompatible of [
  undefined,
  null,
  "docs",
  [null],
  ["cf:service=zudo-vectors"],
  ["docs", "cf:environment=production"],
]) {
  for (const target of [
    tagState(incompatible, incompatible),
    tagState([], incompatible),
    tagState(incompatible, []),
  ]) {
    const writes = [];
    await assert.rejects(
      promote({
        pins,
        github: async (path) =>
          path.startsWith("/actions/") ? run : { object: { sha: head } },
        get: async (path) => target[path],
        verify: () => {},
        upload: () => writes.push("upload"),
        activate: () => writes.push("activate"),
      }),
      /Worker tags/,
    );
    assert.deepEqual(writes, []);
  }
}
await assert.rejects(
  inspect(pins, async (path) => tagState([], ["unconfirmed"])[path]),
  /inconsistent Worker tags/,
);
// A grouping conflict appearing after upload must block activation. A stale
// post-activation read must never be reported as a successful activation.
for (const fault of ["late tags", "stale readback"]) {
  const writes = [];
  await assert.rejects(
    promote({
      pins,
      github: async (path) =>
        path.startsWith("/actions/") ? run : { object: { sha: head } },
      get: async (path) => {
        if (path === servicePath && writes.length && fault === "late tags")
          return tagState([], ["cf:environment=production"])[path];
        if (path === latest) return result(historyPage(11, prior), path);
        return state[path];
      },
      verify: () => {},
      upload: () => {
        writes.push("upload");
        return newId;
      },
      activate: async () => {
        writes.push("activate");
        return next;
      },
    }),
    fault === "late tags" ? /Worker tags/ : /activation mismatch/,
  );
  assert.deepEqual(
    writes,
    fault === "late tags" ? ["upload"] : ["upload", "activate"],
  );
}
console.log("Main deployment guard checks passed");
await import("./bootstrap-test.js");
