// No network. Exercise real request methods, response validation and handoff.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  admit,
  assets,
  authorize,
  bootstrap,
  checkRuns,
  diagnostics,
  transport,
} from "./bootstrap.js";
import {
  activationDigest,
  assertPrior,
  assertTarget,
  result,
} from "./deploy.js";
import { hash, origin } from "./admission.js";

const sha = "a".repeat(40),
  tree = "c".repeat(40),
  receipt = "b".repeat(64),
  account = "1".repeat(32),
  zone = "2".repeat(32);
const host = "zudo-vectors.zudolab.dev",
  name = "zudo-vectors",
  repo = "Takazudo/zudo-vectors";
const workflow = ".github/workflows/bootstrap-site.yml",
  owner = { id: 128233, login: "Takazudo" },
  repository = { full_name: repo, id: 1512335506, owner };
// Step env values are printed by Actions before the process can mask them.
const yaml = readFileSync(".github/workflows/bootstrap-site.yml", "utf8");
const finalStep = yaml.slice(yaml.indexOf("- name: Create only"));
const verification = yaml.split("\n  provision:")[0];
assert(!/secrets\.|environment:/.test(verification));
assert(verification.includes("node site/bootstrap.js --admit"));
assert(verification.includes("run_id: ${{ steps.admit.outputs.run_id }}"));
assert(
  verification.includes(
    "approval_sha256: ${{ steps.admit.outputs.approval_sha256 }}",
  ),
);
assert(
  finalStep.includes(
    "VECTORS_BOOTSTRAP_APPROVAL_SHA256: ${{ needs.verify.outputs.approval_sha256 }}",
  ),
);
assert(!yaml.includes("vars.VECTORS_BOOTSTRAP_RUN_ID"));
assert(yaml.includes("environment: site-bootstrap"));
assert.equal(
  yaml.split("needs.verify.outputs.run_id == github.run_id").length,
  3,
);
assert.equal(
  yaml.split("github.run_number == '3' && github.run_attempt == '1'").length,
  4,
);
assert.equal(yaml.split("github.run_number").length, 4);
assert.equal(
  yaml.split("needs.verify.outputs.approval_sha256 != ''").length,
  3,
);
assert.equal(yaml.split("github.run_attempt").length, 4);
assert.equal(yaml.split("github.actor_id == '128233'").length, 3);
assert(
  !yaml.slice(0, yaml.indexOf("- name: Create only")).includes("secrets."),
);
assert(
  finalStep.includes(
    "VECTORS_BOOTSTRAP_RUN_ID: ${{ needs.verify.outputs.run_id }}",
  ),
);
assert(
  finalStep.includes(
    "CLOUDFLARE_API_TOKEN: ${{ secrets.VECTORS_BOOTSTRAP_TOKEN }}",
  ),
);
for (const key of ["VECTORS_ZONE_ID", "CLOUDFLARE_ACCOUNT_ID"]) {
  assert.equal(yaml.split(key).length, 3);
  assert(finalStep.includes(key + ": ${{ secrets." + key + " }}"));
}
assert.equal(
  finalStep.split("run: ").at(-1).trim(),
  "node site/bootstrap.js --create-once",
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

const started = Math.floor(Date.now() / 1000) - 30;
const expires = started + 3600;
const approval = `CREATE ${host} 470303294/3/1 AFTER-52255195071-52957088535 ${sha} ${tree} 1 2 ${receipt} EXPIRES-${expires}`;
const env = {
  GITHUB_ACTIONS: "true",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_RUN_ID: "42",
  GITHUB_ACTOR_ID: "128233",
  GITHUB_ACTOR: "Takazudo",
  GITHUB_RUN_NUMBER: "3",
  GITHUB_SHA: sha,
  GITHUB_REF: "refs/heads/main",
  GITHUB_WORKFLOW_SHA: sha,
  GITHUB_WORKFLOW_REF: repo + "/" + workflow + "@refs/heads/main",
  GITHUB_REPOSITORY: repo,
  GITHUB_REPOSITORY_ID: String(repository.id),
  GITHUB_EVENT_NAME: "workflow_dispatch",
  VECTORS_SITE_AUTODEPLOY: "",
  VECTORS_BOOTSTRAP_APPROVAL: approval,
  VECTORS_BOOTSTRAP_APPROVAL_SHA256: hash(approval),
  VECTORS_BOOTSTRAP_RUN_ID: "42",
  VECTORS_RECEIPT_SHA256: receipt,
  VECTORS_ZONE_ID: zone,
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: "worker-mock",
  GH_TOKEN: "github-mock",
};
const event = {
  repository,
  ref: "main",
  sender: owner,
  inputs: { sha, receipt, confirm: "CREATE " + host },
};
authorize(env, event, sha);
for (const key of Object.keys(env))
  assert.throws(() => authorize({ ...env, [key]: undefined }, event, sha), key);
for (const change of [
  { GITHUB_RUN_ATTEMPT: "2" },
  { GITHUB_RUN_NUMBER: "1" },
  { GITHUB_RUN_NUMBER: "2" },
  { GITHUB_RUN_NUMBER: "4" },
  { GITHUB_RUN_ID: "52957088535" },
  { GITHUB_RUN_ID: "52255195071", VECTORS_BOOTSTRAP_RUN_ID: "52255195071" },
  { GITHUB_ACTOR: "other" },
  { VECTORS_BOOTSTRAP_RUN_ID: "41" },
  { GITHUB_RUN_ID: "52957088535", VECTORS_BOOTSTRAP_RUN_ID: "52957088535" },
  { VECTORS_BOOTSTRAP_APPROVAL_SHA256: receipt },
  {
    VECTORS_BOOTSTRAP_APPROVAL: approval.replace(
      String(expires),
      String(expires - 1),
    ),
  },
  { GITHUB_RUN_ID: "43" },
  { GITHUB_REF: "refs/heads/other" },
  { GITHUB_EVENT_NAME: "push" },
  { VECTORS_SITE_AUTODEPLOY: "true" },
  { GITHUB_ACTOR_ID: "8" },
  { VECTORS_ZONE_ID: account },
  { VECTORS_ZONE_ID: "2".repeat(40) },
  { CLOUDFLARE_ACCOUNT_ID: "1".repeat(40) },
])
  assert.throws(() => authorize({ ...env, ...change }, event, sha));
for (const input of [
  { sha: "f".repeat(40) },
  { confirm: "CREATE other" },
  { receipt: "c".repeat(64) },
])
  assert.throws(() =>
    authorize(env, { ...event, inputs: { ...event.inputs, ...input } }, sha),
  );

const shared = {
  head_sha: sha,
  head_branch: "main",
  repository,
  head_repository: repository,
  run_attempt: 1,
};
const own = {
  ...shared,
  id: 42,
  run_number: 3,
  created_at: new Date(started * 1000).toISOString().replace(".000Z", "Z"),
  workflow_id: 470303294,
  path: workflow,
  event: "workflow_dispatch",
  actor: event.sender,
  triggering_actor: event.sender,
  status: "in_progress",
  conclusion: null,
};
const good = {
  ...shared,
  event: "push",
  status: "completed",
  conclusion: "success",
};
const contract = {
  ...good,
  id: 1,
  workflow_id: 469846376,
  path: ".github/workflows/contract.yml",
};
const site = {
  ...good,
  id: 2,
  workflow_id: 469970700,
  path: ".github/workflows/main-deploy.yml",
};
const history = "/actions/workflows/470303294/runs?per_page=4";
const failed = {
  ...own,
  id: 52255195071,
  head_sha: "a5d49e03822ca8a96f479ccad2b61412f04cfa7e",
  run_number: 1,
  status: "completed",
  conclusion: "failure",
};
const secondFailure = {
  ...failed,
  id: 52957088535,
  run_number: 2,
  head_sha: "96e60b452d4e4ebea792d64668763c78bcd6da8d",
};
const previous = "/actions/runs/52255195071";
const previousJobs = previous + "/attempts/1/jobs?per_page=3";
const recent = "/actions/runs/52957088535";
const recentJobs = recent + "/attempts/1/jobs?per_page=3";
function failedJobs(run, verify, provision) {
  const attempt = {
    run_id: run.id,
    run_attempt: 1,
    head_sha: run.head_sha,
    head_branch: "main",
    status: "completed",
  };
  return {
    total_count: 2,
    jobs: [
      { ...attempt, id: verify, name: "verify", conclusion: "success" },
      {
        ...attempt,
        id: provision,
        name: "provision",
        conclusion: "failure",
        steps: [{ number: 6, status: "completed", conclusion: "failure" }],
      },
    ],
  };
}
const runs = {
  [history]: {
    total_count: 3,
    workflow_runs: structuredClone([own, failed, secondFailure]),
  },
  [previous]: failed,
  [previousJobs]: failedJobs(failed, 161595526525, 161598220088),
  [recent]: secondFailure,
  [recentJobs]: failedJobs(secondFailure, 163960632902, 163963367603),
  "/actions/runs/42": own,
  "/git/ref/heads/main": { object: { sha } },
};
for (const run of [contract, site]) {
  runs[
    "/actions/workflows/" +
      run.workflow_id +
      "/runs?event=push&branch=main&head_sha=" +
      sha
  ] = { total_count: 1, workflow_runs: [run] };
  const job = { ...good, run_id: run.id };
  runs["/actions/runs/" + run.id + "/jobs"] =
    run === contract
      ? { total_count: 1, jobs: [{ ...job, name: "vector-contract" }] }
      : {
          total_count: 3,
          jobs: [
            {
              ...job,
              name: "Verify canonical gallery",
              steps: [
                { name: "Keep production on HOLD", conclusion: "success" },
              ],
            },
            { ...job, name: "deploy", conclusion: "skipped" },
            { ...job, name: "proof", conclusion: "skipped" },
          ],
        };
}
const read = (path) => runs[path];
const unprivileged = { ...env };
delete unprivileged.VECTORS_BOOTSTRAP_RUN_ID;
delete unprivileged.VECTORS_BOOTSTRAP_APPROVAL_SHA256;
const credentials = [
  "CLOUDFLARE_ACCOUNT_ID",
  "VECTORS_ZONE_ID",
  "CLOUDFLARE_API_TOKEN",
];
for (const key of credentials) delete unprivileged[key];
const admitted = await admit(unprivileged, event, sha, tree, read);
assert.equal(admitted, "42");
authorize({ ...env, VECTORS_BOOTSTRAP_RUN_ID: admitted }, event, sha);
await checkRuns(env, read, tree);
await assert.rejects(
  admit(
    { ...unprivileged, VECTORS_BOOTSTRAP_RUN_ID: admitted },
    event,
    sha,
    tree,
    read,
  ),
);
assert.throws(() =>
  authorize(
    { ...env, VECTORS_BOOTSTRAP_RUN_ID: String(failed.id) },
    event,
    sha,
  ),
);
for (const order of [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
]) {
  const reordered = structuredClone(runs);
  reordered[history].workflow_runs = order.map(
    (i) => reordered[history].workflow_runs[i],
  );
  reordered[previousJobs].jobs.reverse();
  reordered[recentJobs].jobs.reverse();
  assert.equal(
    await admit(unprivileged, event, sha, tree, (path) => reordered[path]),
    admitted,
  );
}

await assert.rejects(
  admit(
    { ...unprivileged, VECTORS_BOOTSTRAP_APPROVAL_SHA256: hash(approval) },
    event,
    sha,
    tree,
    read,
  ),
);
for (const key of credentials)
  await assert.rejects(
    admit({ ...unprivileged, [key]: env[key] }, event, sha, tree, read),
  );
for (const change of [
  { GITHUB_RUN_NUMBER: "1" },
  { GITHUB_RUN_NUMBER: "2" },
  { GITHUB_RUN_NUMBER: "4" },
  { GITHUB_RUN_ID: "52957088535" },
  { GITHUB_RUN_ID: "52255195071", VECTORS_BOOTSTRAP_RUN_ID: "52255195071" },
  { GITHUB_RUN_ATTEMPT: "2" },
  { GITHUB_RUN_ID: "43" },
  { GITHUB_ACTOR_ID: "8", GITHUB_ACTOR: "other" },
  { VECTORS_SITE_AUTODEPLOY: "true" },
  { GITHUB_REF: "refs/heads/branch" },
  { GITHUB_REPOSITORY: "other/fork" },
  { GITHUB_WORKFLOW_SHA: tree },
])
  await assert.rejects(
    admit({ ...unprivileged, ...change }, event, sha, tree, read),
  );
for (const change of [
  { sender: { ...owner, id: 8 } },
  { sender: { ...owner, login: "other" } },
  { repository: { ...repository, owner: { id: 8 } } },
  { ref: "other" },
])
  await assert.rejects(
    admit(unprivileged, { ...event, ...change }, sha, tree, read),
  );
await assert.rejects(admit(unprivileged, event, sha, sha, read));
const pin = env.VECTORS_BOOTSTRAP_APPROVAL;
for (const value of [
  undefined,
  "",
  pin + " ",
  pin.replace(host, "other"),
  pin.replace("470303294", "470303295"),
  `CREATE ${host} 470303294/1/1 ${sha} ${tree} 1 2 ${receipt}`,
  `CREATE ${host} 470303294/2/1 AFTER-52255195071 ${sha} ${tree} 1 2 ${receipt}`,
  pin.replace("/3/1", "/2/1"),
  pin.replace("/3/1", "/3/2"),
  pin.replace("/3/1", "/4/1"),
  pin.replace(" AFTER-52255195071-52957088535", ""),
  pin.replace("52255195071", "52255195072"),
  pin.replace("-52957088535", ""),
  pin.replace("52957088535", "52255195071"),
  pin.replace("52255195071-52957088535", "52957088535-52255195071"),
  pin.split(" EXPIRES-")[0],
  ...[started, expires + 1, "0" + expires, expires + ".5", "NaN"].map((value) =>
    pin.replace(String(expires), String(value)),
  ),
  pin.replace(sha, tree),
  pin.replace(tree, sha),
  pin.replace(" 1 2 ", " 3 2 "),
  pin.replace(" 1 2 ", " 1 3 "),
  pin.replace(receipt, "d".repeat(64)),
]) {
  const change = { VECTORS_BOOTSTRAP_APPROVAL: value };
  await assert.rejects(
    admit({ ...unprivileged, ...change }, event, sha, tree, read),
  );
  await assert.rejects(
    checkRuns(
      {
        ...env,
        ...change,
        VECTORS_BOOTSTRAP_APPROVAL_SHA256: hash(value ?? ""),
      },
      read,
      tree,
    ),
  );
}

async function rejectEvidence(change) {
  const copy = structuredClone(runs);
  change(copy);
  const changed = (path) => copy[path];
  await assert.rejects(admit(unprivileged, event, sha, tree, changed));
  await assert.rejects(checkRuns(env, changed, tree));
}

// Mutate each list and direct record independently. Neither source can
// substitute for the other, even when both run IDs are still present.
for (const select of [
  (x) => x[history].workflow_runs[0],
  (x) => x[history].workflow_runs[1],
  (x) => x[history].workflow_runs[2],
  (x) => x[previous],
  (x) => x[recent],
  (x) => x["/actions/runs/42"],
]) {
  for (const change of [
    { id: 43 },
    { workflow_id: 1 },
    { run_number: 4 },
    { run_attempt: 2 },
    { head_sha: tree },
    { head_branch: "other" },
    { path: site.path },
    { event: "push" },
    { actor: { ...owner, login: "other" } },
    { triggering_actor: { ...owner, id: 8 } },
    { repository: { ...repository, owner: { ...owner, id: 8 } } },
    { head_repository: { ...repository, full_name: "other/fork" } },
    { status: "cancelled" },
    { conclusion: "cancelled" },
    { conclusion: "success" },
  ])
    await rejectEvidence((x) => Object.assign(select(x), change));
}
for (const key of [previousJobs, recentJobs]) {
  for (const index of [0, 1])
    for (const change of [
      { id: 8 },
      { run_id: 42 },
      { name: "other" },
      { head_sha: sha },
      { head_branch: "other" },
      { run_attempt: 2 },
      { status: "in_progress" },
      { conclusion: "cancelled" },
      { conclusion: index ? "success" : "failure" },
    ])
      await rejectEvidence((x) => Object.assign(x[key].jobs[index], change));

  for (const change of [
    (x) => delete x[key],
    (x) => (x[key].total_count = 3),
    (x) => x[key].jobs.pop(),
    (x) => x[key].jobs.push(x[key].jobs[0]),
    (x) => (x[key].jobs[1] = x[key].jobs[0]),
    (x) => delete x[key].jobs[1].steps,
    (x) => x[key].jobs[1].steps.push({ number: 6, conclusion: "success" }),
    (x) => x[key].jobs[1].steps.push({ number: 7, conclusion: "failure" }),
    (x) => (x[key].jobs[1].steps[0].number = 5),
    (x) => (x[key].jobs[1].steps[0].conclusion = "success"),
  ])
    await rejectEvidence(change);
}
for (const change of [
  (x) => delete x[previous],
  (x) => delete x[recent],
  (x) => delete x["/actions/runs/42"],
  (x) => delete x["/actions/runs/42"].created_at,
  (x) => (x[history].workflow_runs[0].created_at = "invalid"),
  (x) => (x[recentJobs] = x[previousJobs]),
  (x) => (x[history].workflow_runs = [own, failed, failed]),
  (x) => (x[history].workflow_runs = [own, own, secondFailure]),
  (x) => (x[history].workflow_runs = [secondFailure, failed, failed]),
  (x) => {
    x[history].total_count = 4;
    x[history].workflow_runs.push({
      ...own,
      id: 43,
      run_number: 4,
      head_branch: "other",
    });
  },
  (x) => (x["/git/ref/heads/main"].object.sha = "b".repeat(40)),
  (x) => (x[history].total_count = 0),
  (x) => (x[history].total_count = 1),
  (x) => (x[history].total_count = 2),
  (x) => (x[history].total_count = 4),
  (x) => x[history].workflow_runs.pop(),
  (x) => x[history].workflow_runs.shift(),
  (x) => (x[history].workflow_runs = [own, own]),
  (x) => (x[history].workflow_runs = [failed, failed]),
  (x) => x[history].workflow_runs.push({ ...own, id: 43, run_number: 2 }),
  (x) => (x[history].workflow_runs[0].id = 43),
  (x) => (x[history].workflow_runs[0].actor = { ...owner, id: 8 }),
  (x) => (x["/actions/runs/42"].status = "cancelled"),
  (x) => x["/actions/runs/42"].workflow_id++,
  (x) => x["/actions/runs/42"].run_number++,
  (x) => (x["/actions/runs/42"].actor = { ...owner, id: 8 }),
  (x) => (x["/actions/runs/42"].triggering_actor = { ...owner, id: 8 }),
  (x) => (x["/actions/runs/42"].head_repository = { ...repository, id: 8 }),
  (x) => (x["/actions/runs/42"].head_branch = "branch"),
  (x) => (x["/actions/runs/42"].event = "push"),
  (x) => (x["/actions/runs/42"].head_sha = tree),
  (x) => (x["/actions/runs/2/jobs"].jobs[0].run_id = 4),
  (x) => (x["/actions/runs/42"].run_attempt = 2),
  (x) => (x["/actions/runs/1/jobs"].jobs[0].conclusion = "failure"),
  (x) => (x["/actions/runs/2/jobs"].jobs[0].steps = []),
  (x) => (x["/actions/runs/2/jobs"].jobs[1].conclusion = "success"),
  (x) =>
    (Object.values(x).find(
      (v) => v.workflow_runs?.[0].event === "push",
    ).workflow_runs[0].run_attempt = 2),
])
  await rejectEvidence(change);

// Detect a competitor or cancellation after the first history read, and
// reject approval expiry during the last main-ref lookup.
for (const change of [
  (x) => x[history].total_count++,
  (x) => x[history].workflow_runs[1].run_attempt++,
  (x) => (x[history].workflow_runs[2].conclusion = "success"),
  (x) => (x[history].workflow_runs[0].status = "completed"),
  (x) => (x[history].workflow_runs[0].created_at = "invalid"),
]) {
  let lists = 0;
  const changed = structuredClone(runs);
  change(changed);
  await assert.rejects(
    checkRuns(
      env,
      (path) =>
        path === history && ++lists === 2 ? changed[path] : read(path),
      tree,
    ),
  );
  assert.equal(lists, 2);
}
const realNow = Date.now;
try {
  Date.now = () => (started - 1) * 1000;
  await assert.rejects(checkRuns(env, read, tree), /approval window/);
  Date.now = () => expires * 1000 - 1;
  await checkRuns(env, read, tree);
  await assert.rejects(
    checkRuns(
      env,
      (path) => {
        if (path === "/git/ref/heads/main") Date.now = () => expires * 1000;
        return read(path);
      },
      tree,
    ),
    /approval window/,
  );
  assert.throws(() => authorize(env, event, sha));
  await assert.rejects(admit(unprivileged, event, sha, tree, read));
} finally {
  Date.now = realNow;
}

// The same final evidence check must suppress the summary after a late race.
const mainSource = readFileSync("site/bootstrap.js", "utf8");
assert.match(
  mainSource,
  /progress\.at\("github-final"\);\s+await fresh\(\);\s+progress\.at\("summary"\);/,
);
const paths = [
  "_headers",
  "index.html",
  "ja/index.html",
  ...Array.from({ length: 256 }, (_, i) => i + ".json"),
];
const file = (path) => Buffer.from("example " + path);
const files = Object.fromEntries(
  paths.map((p) => [p, { bytes: file(p).length, sha256: hash(file(p)) }]),
);
const pkg = assets({ origin, files }, file);
assert(!pkg.manifest["/_headers"] && Object.keys(pkg.manifest).length === 258);
assert.throws(() => assets({ origin, files: {} }, file));
assert.throws(() =>
  assets({ origin, files }, (p) =>
    file(p === "ja/index.html" ? "index.html" : p),
  ),
);
const ids = [...pkg.files.keys()];
const flags = { enabled: false, previews_enabled: false };
const worker = {
  id: "3".repeat(32),
  name,
  tags: [],
  subdomain: flags,
  tail_consumers: [],
};
const domain = {
  id: "4".repeat(32),
  hostname: host,
  zone_id: zone,
  zone_name: "zudolab.dev",
  enabled: true,
  previews_enabled: false,
  environment: "production",
  service: name,
};
const measured = {
  ...domain,
  id: "aB".repeat(20),
  cert_id: "abcde123-1234-4567-8abc-123456789012",
};
const version = {
  number: 1,
  id: "01234567-89ab-cdef-abcd-123456789012",
  urls: [],
  bindings: [],
  assets: {
    config: {
      html_handling: "force-trailing-slash",
      not_found_handling: "404-page",
    },
  },
};
const active = {
  id: "5".repeat(32),
  strategy: "percentage",
  versions: [{ version_id: version.id, percentage: 100 }],
};
const workers = "/workers/workers",
  script = "/workers/scripts/" + name,
  resource = workers + "/" + worker.id;
const service = "/workers/services/" + name;
const create = workers,
  session = script + "/assets-upload-session",
  bucket = "/workers/assets/upload?base64=true";
const activate = resource + "/versions?deploy=true",
  plan = script + "/domains/changeset?replace_state=true",
  attach = script + "/domains/records";
const expected = [create, session, bucket, bucket, activate, plan, attach];
const route = {
  hostname: host,
  zone_id: zone,
  enabled: true,
  previews_enabled: false,
};

const page = (per_page, count) => ({
  page: 1,
  per_page,
  count,
  total_count: count,
  total_pages: count ? 1 : 0,
});
const domainInfo = (count) => ({
  page: 1,
  per_page: count,
  count,
  total_count: count,
});
const byName = "/workers/domains?service=" + name,
  byHost = "/workers/domains?hostname=" + host;

// Observed on both exact filters before attachment. Exercise the transport
// so HTTP status, envelope and pagination are checked together.
const emptyDomains = {
  success: true,
  result: [],
  errors: null,
  messages: null,
  result_info: domainInfo(0),
};
function domainReply(path, changes = {}, status = 200, method = "GET") {
  const client = transport(
    env,
    () => {},
    async () => Response.json({ ...emptyDomains, ...changes }, { status }),
  );
  return method === "GET" ? client.get(path) : client.write(method, path);
}
const ambiguous = /unsuccessful or ambiguous provider response/;
for (const query of [byName, byHost]) {
  assert.deepEqual(await domainReply(query), []);
  for (const change of [
    { success: false },
    { success: 1 },
    { success: undefined },
    { result: undefined },
    { result: null },
    { result: { length: 0 } },
    { result: [domain], result_info: domainInfo(1) },
    { pending: [] },
    { cursor: null },
  ])
    await assert.rejects(domainReply(query, change), ambiguous);
  for (const key of ["errors", "messages"])
    for (const value of [undefined, [], [{ code: 1000 }], {}, "", false, 0])
      await assert.rejects(domainReply(query, { [key]: value }), ambiguous);
  for (const result_info of [
    undefined,
    null,
    domainInfo(1),
    { ...domainInfo(0), count: undefined },
    { ...domainInfo(0), page: 2 },
    { ...domainInfo(0), per_page: 100 },
    { ...domainInfo(0), total_count: 1 },
    { ...domainInfo(0), total_pages: 1 },
    { ...domainInfo(0), cursor: "" },
  ])
    await assert.rejects(
      domainReply(query, { result_info }),
      /domain metadata/,
    );
  await assert.rejects(domainReply(query, {}, 201), ambiguous);
  for (const status of [202, 206, 301, 403, 409, 500])
    await assert.rejects(domainReply(query, {}, status));
  for (const method of ["POST", "PUT"])
    await assert.rejects(
      domainReply(query, { result_info: undefined }, 200, method),
      ambiguous,
    );
  for (const suffix of ["-other", "&page=1", "&service=" + name])
    await assert.rejects(domainReply(query + suffix), ambiguous);
}
for (const path of [
  "/workers/domains",
  "/workers/domains?zone_name=zudolab.dev",
  "/zones/" + zone + "/workers/routes",
  "/zones/" + zone + "/dns_records?name=" + host + "&page=1&per_page=100",
  workers,
  resource + "/versions?page=1&per_page=2",
  service + "/environments/production/bindings",
  script + "/schedules",
  session,
])
  await assert.rejects(domainReply(path), ambiguous);

async function listRead(path, result, result_info) {
  const { get } = transport(
    env,
    () => assert.fail(),
    async (_, options) => {
      assert.equal(options.method, "GET");
      return Response.json({
        success: true,
        errors: [],
        messages: [],
        result,
        result_info,
      });
    },
  );
  return get(path);
}

for (const query of [byName, byHost]) {
  for (const rows of [[], [domain]]) {
    const n = rows.length;
    const info = domainInfo(n);
    assert.deepEqual(await listRead(query, rows, info), rows);
    for (const key of Object.keys(info)) {
      for (const value of [
        undefined,
        null,
        false,
        String(info[key]),
        -1,
        0.5,
        2,
        1 - info[key],
      ])
        await assert.rejects(
          listRead(query, rows, { ...info, [key]: value }),
          /domain metadata/,
        );
    }
    for (const bad of [
      undefined,
      null,
      [],
      {},
      domainInfo(1 - n),
      { ...info, total_pages: 1 },
      { ...info, total_pages: 0 },
      { ...info, cursor: "" },
      { ...info, cursors: { after: "next" } },
      { ...info, next: null },
      { ...info, unknown: true },
    ])
      await assert.rejects(listRead(query, rows, bad), /domain metadata/);
    for (const wrong of [
      query + "&page=1",
      query + "&per_page=1",
      query + "&service=" + name,
      query + "-other",
      "/workers/domains",
      "/workers/domains?zone_name=zudolab.dev",
    ])
      for (const meta of [info, undefined, page(1, n)])
        await assert.rejects(listRead(wrong, rows, meta), /domain filter/);
  }
  for (const bad of [null, {}, { length: 0 }, [domain, domain]])
    await assert.rejects(
      listRead(query, bad, domainInfo(bad?.length ?? 0)),
      /ambiguous domain list/,
    );
}

// The domain convention must not propagate to other first-site lists.
for (const [path, result] of [
  ["/zones/" + zone + "/workers/routes", []],
  ["/zones/" + zone + "/dns_records?name=" + host + "&page=1&per_page=100", []],
  [service + "/environments/production/bindings", []],
  [service + "/environments/production/routes?show_zonename=true", []],
  [script + "/schedules", { schedules: [] }],
  [resource + "/versions?page=1&per_page=2", [version]],
  [script + "/deployments?page=1&per_page=1", { deployments: [active] }],
]) {
  const count = (result.schedules ?? result.deployments ?? result).length;
  await assert.rejects(
    listRead(path, result, domainInfo(count)),
    /list metadata/,
  );
}

const versionList = resource + "/versions?page=1&per_page=2";
const second = {
  ...version,
  number: 2,
  id: "11234567-89ab-cdef-abcd-123456789012",
};
for (const rows of [[], [version]]) {
  const n = rows.length;
  const info = { page: 1, per_page: 2, count: n, total_count: n };
  for (const valid of [info, page(2, n), { ...info, total_pages: 1 }])
    assert.deepEqual(await listRead(versionList, rows, valid), rows);
  for (const key of Object.keys(info)) {
    for (const value of [
      undefined,
      null,
      false,
      String(info[key]),
      -1,
      0.5,
      info[key] + 1,
    ])
      await assert.rejects(
        listRead(versionList, rows, { ...info, [key]: value }),
        /version list metadata/,
      );
  }
  for (const bad of [
    undefined,
    null,
    [],
    {},
    { ...info, total_count: 64 },
    { ...info, cursor: "" },
    { ...info, cursors: { after: "next" } },
    { ...info, unknown: true },
    { ...info, total_pages: 2 },
    { ...info, total_pages: null },
    { ...info, total_pages: "1" },
    { ...info, total_pages: false },
    { ...info, total_pages: 0.5 },
  ])
    await assert.rejects(
      listRead(versionList, rows, bad),
      /version list metadata/,
    );
  for (const wrong of [
    versionList.replace(worker.id, name),
    versionList.replace(worker.id, "0".repeat(32)),
    versionList.replace("page=1", "page=2"),
    versionList.replace("per_page=2", "per_page=1"),
    versionList + "&cursor=next",
    versionList + "&page=1",
    script + "/versions?page=1&per_page=2",
  ])
    await assert.rejects(listRead(wrong, rows, info), /version query/);
}
await assert.rejects(
  listRead(versionList, [version], { ...page(2, 1), total_pages: 0 }),
);
for (const result of [null, {}, [version, second], [version, version]])
  await assert.rejects(
    listRead(versionList, result, page(2, 2)),
    /ambiguous version list/,
  );
for (const bad of [null, {}, second, { number: 1, id: "" }, { id: version.id }])
  await assert.rejects(
    listRead(versionList, [bad], page(2, 1)),
    /unexpected first version/,
  );
// A normal existing Worker can return a full first page of a larger list.
// Neither that inventory nor its first deployment can qualify for bootstrap.
await assert.rejects(
  listRead(versionList, [version, second], {
    page: 1,
    per_page: 2,
    count: 2,
    total_count: 64,
  }),
  /ambiguous version list/,
);
await assert.rejects(
  listRead(
    script + "/deployments?page=1&per_page=1",
    { deployments: [active] },
    { page: 1, per_page: 1, count: 1, total_count: 64, total_pages: 64 },
  ),
  /inconsistent or incomplete list/,
);

function sampleWorker(n) {
  return {
    id: n.toString(16).padStart(32, "0"),
    name: "sample-" + String(n).padStart(3, "0"),
  };
}

async function simulate(
  fault,
  size = 165,
  omitPages = () => false,
  omitVersionTotal = false,
  nullDomains = false,
  fixture,
  nullInventory = () => false,
) {
  const pages = Math.ceil(size / 100);
  const reads = [];
  const writes = [];
  const attachedReads = [];
  let requests = 0,
    preflightReads = 0;
  let workerReads = 0,
    fresh = 0,
    readback = false;
  async function send(url, options) {
    requests++;
    const prefix = "https://api.cloudflare.com/client/v4";
    assert(url.startsWith(prefix));
    const path = url.slice(prefix.length).replace("/accounts/" + account, "");
    if (path.startsWith("/zones/")) assert.equal(path.split("/")[2], zone);
    assert.equal(options.redirect, "error");
    assert.equal(
      options.headers.Authorization,
      "Bearer " + (path === bucket ? "upload-mock" : "worker-mock"),
    );
    let status = 200,
      info;
    const data = () => {
      if (options.method !== "GET") {
        writes.push(path);
        assert.equal(fresh, writes.length);
        assert.equal(expected[writes.length - 1], path);
        assert.equal(options.method, path === attach ? "PUT" : "POST");
        if (path === bucket) {
          assert(options.body instanceof FormData);
          if (fault === "bucket") throw Error("lost response");
          status = writes.length === 3 ? 202 : 201;
          return status === 201
            ? { jwt: "done" }
            : fault === "early token"
              ? { jwt: "bad" }
              : {};
        }
        const body = JSON.parse(options.body);
        if (path === create) {
          assert.deepEqual(body, {
            name,
            subdomain: flags,
            tags: [],
            tail_consumers: [],
          });
          if (fault === "409") status = 409;
          if (fault === "lost create") throw Error("lost response");
          if (fault === "pending create") status = 202;
          if (fault === "foreign Worker")
            return { ...worker, account_id: zone };
          return fault === "preview"
            ? { ...worker, subdomain: { ...flags, previews_enabled: true } }
            : worker;
        }
        if (path === session) {
          assert.deepEqual(body, { manifest: pkg.manifest });
          return {
            jwt: "upload-mock",
            buckets:
              fault === "empty"
                ? []
                : fault === "missing"
                  ? [ids.slice(1)]
                  : fault === "unrequested"
                    ? [["wrong"]]
                    : [ids.slice(0, 100), ids.slice(100)],
          };
        }
        if (path === activate) {
          if (fault === "pending version") status = 202;
          if (fault === "lost version") throw Error("lost response");
          assert.deepEqual(body.assets, {
            jwt: "done",
            config: version.assets.config,
          });
          assert.deepEqual(body.modules, [
            {
              content_base64: pkg.headers,
              name: "_headers",
              content_type: "text/plain",
            },
          ]);
          assert.deepEqual(body.bindings, []);
          assert(!body.main_module);
          return fault === "url"
            ? { ...version, urls: ["unexpected"] }
            : version;
        }
        if (path === plan) {
          assert.deepEqual(body, [route]);
          const changes = {
            added: [domain],
            removed: [],
            updated: [],
            conflicting: [],
          };
          if (["conflicting", "removed", "updated"].includes(fault))
            changes[fault].push(domain);
          if (fault === "other domain") changes.added.push(domain);
          if (fault === "pending") changes.pending = [domain];
          if (fault === "unknown empty") changes.unknown = [];
          if (fault === "missing category") delete changes.removed;
          return changes;
        }
        assert.deepEqual(body, {
          override_scope: false,
          override_existing_origin: false,
          override_existing_dns_record: false,
          origins: [route],
        });
        if (fault === "pending attach") status = 202;
        if (fault === "attach conflict") status = 409;
        if (fault === "lost PUT") throw Error("lost response");
        return null;
      }
      if (path === "/zones/" + zone)
        return {
          id: fault === "zone changed" && readback ? "9".repeat(32) : zone,
          name: "zudolab.dev",
          status: "active",
          account: { id: fault === "account" ? "other" : account },
        };
      if (path.endsWith("/workers/routes"))
        return fault === "route" ||
          (fault === "route after create" && writes.includes(create))
          ? [{ pattern: "*.zudolab.dev/*" }]
          : [];
      if (path.includes("/dns_records?"))
        return fault === "DNS" ||
          (fault === "wildcard after inventory" &&
            reads.length > 0 &&
            path.includes("name=*.")) ||
          (fault === "late DNS" && writes.includes(plan))
          ? [{}]
          : [];
      if (path.startsWith("/workers/domains?")) {
        assert(path === byName || path === byHost);
        if (
          !writes.includes(attach) &&
          fault !== "domain" &&
          !(path === byHost && fault === "host collision")
        )
          return [];
        if (fault === "duplicate domains") return [domain, domain];
        if (fault === "domain missing after attach") return [];
        if (fault === "wrong domain service")
          return [{ ...domain, service: "other" }];
        if (fault === "wrong domain host")
          return [{ ...domain, hostname: "other.zudolab.dev" }];
        if (
          (fault === "host zone" && path === byHost) ||
          (fault === "late host zone" && readback && path === byHost) ||
          (fault === "late service zone" && readback && path === byName)
        )
          return [{ ...domain, zone_id: "9".repeat(32) }];
        return [domain];
      }
      if (path.startsWith(workers + "?")) {
        const index = 1 + (reads.length % Math.max(1, pages));
        assert.equal(
          path,
          workers + `?page=${index}&per_page=100&order_by=name&order=asc`,
        );
        assert.equal(writes.length, 0);
        reads.push(index);
        assert(reads.length <= 6);
        const offset = (index - 1) * 100;
        const rows = Array.from(
          { length: Math.min(100, size - offset) },
          (_, i) => sampleWorker(offset + i + 1),
        );
        info = {
          ...page(100, rows.length),
          page: index,
          total_count: size,
          total_pages: pages,
        };
        if (omitPages(reads.length)) delete info.total_pages;
        if (fault === "exists") rows[0] = worker;
        if (fault === "malformed worker") delete rows[0].id;
        if (fault === "partial") info.total_count = 1;
        if (fault === "worker count") info.count = 1;
        if (fault === "worker cursor") info.cursor = "more";
        if (fault === "worker missing") delete info.page;
        if (fault === "worker size") info.per_page = 10;
        if (reads.length === fault?.readNumber) fault.change?.(info, rows);
        return rows;
      }
      if (path === workers + "/" + name) {
        workerReads++;
        if (workerReads === fault?.workerRead)
          return { ...worker, ...fault.change };
        return fault === "wrong ID" ||
          (fault === "replaced before attach" && writes.includes(plan))
          ? { ...worker, id: "6".repeat(32) }
          : worker;
      }
      if (path === versionList) {
        const versions =
          writes.includes(activate) || fault === "version" ? [version] : [];
        info = page(2, versions.length);
        if (fault === "version count") info.count = 1;
        if (omitVersionTotal) delete info.total_pages;
        if (fault === "version page total") info.total_pages = 2;
        if (fault === "partial versions") info.total_count = 64;
        if (fault === "late versions" && writes.includes(plan))
          info.total_count = 2;
        if (fault === "missing active version" && writes.includes(activate)) {
          info = page(2, 0);
          return [];
        }
        if (fault === "changed version" && writes.includes(activate))
          return [{ ...version, id: second.id }];
        if (fault === "wrong version number" && writes.includes(activate))
          return [{ ...version, number: 2 }];
        if (fault === "version readback drift" && readback)
          info.total_count = 64;
        if (fault === "version missing") delete info.per_page;
        return versions;
      }
      if (path.endsWith("/deployments?page=1&per_page=1")) {
        info = page(1, 1);
        if (fault === "history pages") info.total_pages = 2;
        if (fault === "history page total") delete info.total_pages;
        if (fault === "history missing") delete info.count;
        return {
          deployments: [
            fault === "switched" && readback
              ? { ...active, id: "6".repeat(32) }
              : active,
          ],
        };
      }
      if (path === script + "/subdomain")
        return fault === "workers.dev" ? { ...flags, enabled: true } : flags;
      if (path === service)
        return {
          default_environment: {
            environment: "production",
            script: { tags: [] },
          },
        };
      if (path.endsWith("/bindings")) return fault === "binding" ? [{}] : [];
      if (path.endsWith("/routes?show_zonename=true")) return [];
      if (path.endsWith("/schedules"))
        return { schedules: fault === "schedule" ? [{}] : [] };
      assert.fail(path);
    };
    const value = data();
    if (path.includes("/dns_records?")) {
      info = page(100, value.length);
      if (fault === "DNS count") info.count = 1;
      if (fault === "DNS cursor") info.cursors = { after: "more" };
      if (fault === "DNS page total") delete info.total_pages;
      if (fault === "DNS missing") info = undefined;
      if (fault === "DNS late metadata" && writes.includes(plan)) info.page = 0;
    }
    if (path.endsWith("/workers/routes") && fault === "routes page")
      info = { page: 1 };
    if (path === byName || path === byHost) {
      info = domainInfo(value.length);
      if (fault === "domains count") info.count++;
      if (fault === "domain metadata missing" && path === byHost)
        info = undefined;
      if (fault === "late domain metadata" && writes.includes(plan))
        info.cursor = "next";
      if (fault === "readback metadata" && readback && path === byHost)
        delete info.per_page;
    }
    if (path.endsWith("/bindings") && fault === "bindings count")
      info = page(10, 1);
    if (path.endsWith("/schedules") && fault === "schedule cursor")
      info = { ...page(10, 0), cursor: "more" };
    const envelope = {
      success: status < 300,
      result: value,
      result_info: info,
      errors: [],
      messages: [],
    };
    if (
      path === session ||
      (path.startsWith(workers + "?") && nullInventory(reads.length)) ||
      ((path === byName || path === byHost) &&
        ((nullDomains && value.length === 0) ||
          fault === "null attached domain"))
    ) {
      envelope.errors = null;
      envelope.messages = null;
    }
    if (path.startsWith(workers + "?") && reads.length === fault?.readNumber) {
      fault.mutate?.(envelope);
      status = fault.status ?? status;
    }
    if (fault === "mixed domain" && path === byHost) envelope.errors = null;
    if (fault === "preflight error" && path === "/zones/" + zone)
      envelope.errors = { code: 1000 };
    if (path === plan) {
      if (fault === "errors object") envelope.errors = { code: 1000 };
      if (fault === "fake array") envelope.errors = { length: 0, code: 1000 };
      if (fault === "errors string") envelope.errors = "";
      if (fault === "errors absent") delete envelope.errors;
      if (fault === "errors null") {
        envelope.errors = null;
        envelope.messages = null;
      }
      if (fault === "error list") envelope.errors = [{ code: 1000 }];
      if (fault === "failed") envelope.success = false;
      if (fault === "unknown envelope") envelope.pending = [domain];
      if (fault === "warning") envelope.messages = [{ code: 1000 }];
    }
    if (fault === "attachment error" && path === attach)
      envelope.errors = { code: 1000 };
    if (fixture && (path === byName || path === byHost)) {
      if (writes.includes(attach)) {
        const index = attachedReads.length;
        attachedReads.push(path);
        envelope.result = [fixture.row];
        if (fixture.mask & (1 << index))
          envelope.errors = envelope.messages = null;
        if (index === fault?.at) {
          fault.mutate(envelope);
          status = fault.status ?? status;
        }
      } else if (++preflightReads === fault?.collision) {
        envelope.result = [fixture.row];
        envelope.result_info = domainInfo(1);
      }
    }
    return Response.json(envelope, { status });
  }
  const progress = diagnostics();
  const run = bootstrap({
    env,
    ...transport(
      env,
      async () => {
        fresh++;
        if (fault?.beforeWrite) {
          const records = structuredClone(runs);
          if (fresh === fault.beforeWrite) fault.change(records);
          await checkRuns(env, (path) => records[path], tree);
        }
        if (
          fault === "competition" ||
          (fault === "late competition" && fresh === 7)
        ) {
          const competing = (path) =>
            path === history
              ? { ...runs[history], total_count: 4 }
              : read(path);
          await checkRuns(env, competing, tree);
        }
        if (fault === "withdrawn")
          await checkRuns(
            { ...env, VECTORS_BOOTSTRAP_APPROVAL: "" },
            read,
            tree,
          );
        if (fault === "stale" && fresh === 7) throw Error("head moved");
      },
      send,
      progress,
    ),
    verify: () => pkg,
    proofReadback: async () => {
      readback = true;
      if (fault === "TLS") throw Error("TLS");
    },
  });
  if (fault?.beforeWrite) {
    await assert.rejects(run, assert.AssertionError);
    assert.equal(fresh, fault.beforeWrite);
    assert.equal(readback, false);
  } else if (fixture && fault) {
    await assert.rejects(run, assert.AssertionError);
    assert.equal(preflightReads, fault.collision ?? 10);
    assert.equal(attachedReads.length, fault.stop ?? 0);
    assert.equal(readback, attachedReads.length > 3);
    assert.equal(fresh, writes.length);
  } else if (fault?.workerRead) {
    await assert.rejects(run, assert.AssertionError);
    assert.equal(workerReads, fault.workerRead);
    assert.equal(readback, fault.workerRead === 8);
    assert.equal(fresh, expected.length);
  } else if (fault?.readNumber) {
    await assert.rejects(run, fault.reason);
    assert.equal(reads.length, fault.readNumber);
    assert(
      progress
        .failure()
        .includes(
          "Stage=worker-inventory check=" + (fault.check ?? "validation") + " ",
        ),
    );
  } else if (fault) await assert.rejects(run);
  else {
    const pins = {
      ...env,
      VECTORS_SITE_WORKER_ID: worker.id,
      VECTORS_SITE_DOMAIN_ID: (fixture?.row ?? domain).id,
      VECTORS_SITE_INITIAL_DEPLOYMENT_ID: active.id,
    };
    assert.equal(await run, activationDigest(active, pins, sha));
    if (fixture) {
      assert.equal(requests, 101);
      assert.equal(preflightReads, 10);
      assert.deepEqual(attachedReads, [byName, byName, byHost, byName, byHost]);
    }
    assert(readback);
    const pass = Array.from({ length: Math.max(1, pages) }, (_, i) => i + 1);
    assert.deepEqual(reads, [...pass, ...pass]);
    await assertPrior(
      active,
      pins,
      () => assert.fail(),
      () => assert.fail(),
    );
  }
  if (fault) {
    const message = progress.failure();
    if (message.includes("Stage=worker-inventory ")) {
      assert.equal(fresh, 0);
      assert.deepEqual(writes, []);
      assert.equal(readback, false);
    }
    assert(
      message.endsWith(
        "provider-write-attempted=" +
          (writes.length ? "yes" : "no") +
          ". Inspect privately. Do not retry.",
      ),
    );
    const expectedStage = stopLabels.get(fault);
    if (expectedStage) assert(message.includes("Stage=" + expectedStage + " "));
  }
  return writes;
}

const stopLabels = new Map([
  ["account", "zone-ownership check=validation"],
  ["preflight error", "zone-ownership check=envelope"],
  ["route", "zone-routes check=validation"],
  ["DNS count", "hostname-dns check=metadata"],
  ["wildcard after inventory", "wildcard-dns check=validation"],
  ["domains count", "service-domains check=metadata"],
  ["mixed domain", "hostname-domains check=envelope"],
  ["null attached domain", "service-domains check=envelope"],
  ["host collision", "hostname-domains check=validation"],
  ["exists", "worker-inventory check=validation"],
  ["withdrawn", "github-before-write check=validation"],
  ["409", "create-worker check=conflict"],
  ["lost create", "create-worker check=transport"],
  ["late competition", "github-before-write check=validation"],
  ["lost PUT", "attach-domain check=transport"],
]);

// Reconciliation must stop the exact next write, including each bucket,
// the domain plan and the final no-override attachment.
for (let beforeWrite = 1; beforeWrite <= expected.length; beforeWrite++)
  for (const change of [
    (x) => x[previous].run_attempt++,
    (x) => x[recent].run_attempt++,
    (x) => (x[recentJobs].jobs[1].conclusion = "success"),
    (x) => (x[previousJobs].jobs[1].conclusion = "success"),
    (x) => x[history].total_count++,
    (x) => (x["/actions/runs/42"].status = "completed"),
    (x) => (x["/git/ref/heads/main"].object.sha = tree),
    (x) => x[history].workflow_runs.push({ ...own, id: 43, run_number: 4 }),
    (x) => (x[recent].actor = { ...owner, id: 8 }),
  ])
    assert.deepEqual(
      await simulate({ beforeWrite, change }),
      expected.slice(0, beforeWrite - 1),
    );

for (let beforeWrite = 1; beforeWrite <= expected.length; beforeWrite++) {
  try {
    assert.deepEqual(
      await simulate({
        beforeWrite,
        change: () => {
          Date.now = () => expires * 1000;
        },
      }),
      expected.slice(0, beforeWrite - 1),
    );
  } finally {
    Date.now = realNow;
  }
}

// Errors, response messages, URLs and unrecognized labels must stay private.
for (const [check, reply] of [
  [
    "transport",
    () => {
      throw Error("private provider failure");
    },
  ],
  ["access", () => new Response("private", { status: 403 })],
  ["rate-limit", () => new Response("private", { status: 429 })],
  ["http", () => new Response("private", { status: 500 })],
  ["json", () => new Response("private")],
  ["envelope", () => Response.json({ success: false, errors: ["private"] })],
]) {
  const progress = diagnostics();
  let requests = 0;
  const client = transport(
    env,
    () => assert.fail(),
    () => {
      requests++;
      return reply();
    },
    progress,
  );
  await assert.rejects(client.get("/zones/" + zone));
  assert.equal(requests, 1);
  assert.equal(
    progress.failure(),
    "Bootstrap stopped. Stage=zone-ownership check=" +
      check +
      " provider-write-attempted=no. Inspect privately. Do not retry.",
  );
  progress.at("private");
  progress.checking("private");
  assert(progress.failure().includes("Stage=unknown check=unknown "));
}

// Each inspect() detail read follows a clean privateWorker() response.
// Only that one response changes, immediately before or after HTTPS.
for (const workerRead of [6, 8])
  for (const change of [
    { account_id: zone },
    { tail_consumers: [{ service: "other" }] },
  ])
    assert.deepEqual(await simulate({ workerRead, change }), expected);

const pageTotals = [() => false, () => true];
const replay = (fault, mask = 31, row = measured) =>
  simulate(fault, 165, () => true, true, true, { mask, row });
// Five attached lookups can independently use the array or paired-null envelope.
for (let mask = 0; mask < 32; mask++)
  assert.deepEqual(await replay(undefined, mask), expected);

// A complete, otherwise valid row cannot grant the readback phase.
const oneDomain = {
  ...emptyDomains,
  result: [measured],
  result_info: domainInfo(1),
};
for (const path of [byName, byHost]) {
  const client = transport(
    env,
    () => assert.fail(),
    async () => Response.json(oneDomain),
  );
  for (const phase of [
    undefined,
    true,
    "attached",
    Symbol("attached domain readback"),
  ])
    await assert.rejects(client.get(path, phase), ambiguous);
}
// Both filters in each of the five pre-attachment sweeps must still stop.
for (const [i, count] of [0, 0, 0, 0, 1, 1, 4, 4, 6, 6].entries())
  assert.deepEqual(
    await replay({ collision: i + 1 }),
    expected.slice(0, count),
  );

const malformedRows = [
  ...Object.keys(measured).flatMap((key) => [
    { [key]: undefined },
    { [key]: null },
  ]),
  ...[
    "0".repeat(32),
    "0".repeat(40),
    "a".repeat(31),
    "a".repeat(33),
    "a".repeat(39),
    "a".repeat(41),
    "g".repeat(40),
    measured.id + " ",
    [measured.id],
    42,
  ].map((id) => ({ id })),
  ...[
    "00000000-0000-0000-0000-000000000000",
    measured.cert_id.toUpperCase(),
    measured.cert_id.replaceAll("-", ""),
    measured.cert_id + " ",
    [measured.cert_id],
    "x" + measured.cert_id.slice(1),
  ].map((cert_id) => ({ cert_id })),
  { extra: true },
  { service: name + "-other" },
  { hostname: host + "." },
  { environment: "staging" },
  { zone_id: "9".repeat(32) },
  { zone_name: "other.dev" },
  { enabled: 1 },
  { previews_enabled: 0 },
];
const short = { ...measured, id: measured.id.slice(0, 32) };
assert.deepEqual(await replay(undefined, 0, short), expected);
for (let at = 0; at < 5; at++) {
  const stop = at + 1;
  for (const change of malformedRows) {
    const mutate = (e) => {
      e.result = [{ ...measured, ...change }];
    };
    for (const mask of [0, 31])
      assert.deepEqual(await replay({ at, stop, mutate }, mask), expected);
  }
  // On a provisional first-row substitution the next read must detect drift.
  for (const row of [short, measured]) {
    const mutate = (e) => {
      e.result = [{ ...row, id: row.id.toLowerCase() }];
    };
    assert.deepEqual(
      await replay({ at, stop: Math.max(2, stop), mutate }, 0, row),
      expected,
    );
  }
  for (const replacement of [short, { ...measured, cert_id: version.id }]) {
    const mutate = (e) => {
      e.result = [replacement];
    };
    assert.deepEqual(
      await replay({ at, stop: Math.max(2, stop), mutate }, 0),
      expected,
    );
  }
  for (const change of [
    { errors: [] },
    { messages: [] },
    { messages: undefined },
    { errors: undefined },
    { success: false },
    { pending: [] },
    { result: [short] },
    { result: [measured, measured] },
    { result_info: undefined },
    { result_info: domainInfo(0) },
    { result_info: { ...domainInfo(1), cursor: "" } },
    ...Object.keys(domainInfo(1)).flatMap((key) =>
      [undefined, 0, "1"].map((value) => ({
        result_info: { ...domainInfo(1), [key]: value },
      })),
    ),
  ]) {
    const mutate = (e) => Object.assign(e, change);
    assert.deepEqual(await replay({ at, stop, mutate }), expected);
  }
  for (const status of [201, 202, 409])
    assert.deepEqual(
      await replay({ at, stop, status, mutate: () => {} }),
      expected,
    );
}

// The next main deployment must verify the original ID bytes in its proof.
const bound = {
  ...env,
  GITHUB_SHA: "d".repeat(40),
  VECTORS_SITE_WORKER_ID: worker.id,
  VECTORS_SITE_DOMAIN_ID: measured.id,
};
const prior = {
  ...active,
  annotations: { "workers/message": `zudo-vectors ${sha} 2 ${version.id}` },
};
const proof = activationDigest(prior, bound, sha);
const github = (path) => {
  if (path === "/actions/runs/2") return site;
  assert.equal(path, "/actions/runs/2/jobs");
  return { jobs: [{ ...good, name: "Verified activation " + proof }] };
};
assertTarget(result(oneDomain, byName), flags, bound);
await assertPrior(prior, bound, github, (head) => assert.equal(head, sha));
for (const id of [short.id, measured.id.toLowerCase()]) {
  const swapped = { ...bound, VECTORS_SITE_DOMAIN_ID: id };
  assert.throws(() => assertTarget([measured], flags, swapped));
  await assert.rejects(
    assertPrior(prior, swapped, github, () => assert.fail()),
    /unverified prior/,
  );
}
assert.deepEqual(
  await simulate(undefined, 165, () => true, true, true),
  expected,
);
assert.deepEqual(
  await simulate("domains count", 165, () => true, true, true),
  [],
);
for (const size of [0, 1, 100, 101, 165, 200, 201, 300])
  for (const omit of pageTotals)
    for (const omitVersions of [true, false])
      assert.deepEqual(
        await simulate(undefined, size, omit, omitVersions),
        expected,
      );

// All combinations across two passes of 100 + 65 rows. A reported total
// must agree even if a preceding page or pass omitted it.
for (let mask = 1; mask < 15; mask++)
  assert.deepEqual(
    await simulate(undefined, 165, (read) => Boolean(mask & (1 << (read - 1)))),
    expected,
  );

// The measured first page had 100 of 172 Workers, paired nulls and no
// total_pages. Mix both envelope forms and both total forms independently
// across [1, 2, 1, 2], through all seven writes and five attached reads.
const selected = (mask) => (read) => Boolean(mask & (1 << (read - 1)));
for (let nulls = 0; nulls < 16; nulls++)
  for (let omitted = 0; omitted < 16; omitted++)
    assert.deepEqual(
      await simulate(
        undefined,
        172,
        selected(omitted),
        true,
        true,
        { mask: 31, row: measured },
        selected(nulls),
      ),
      expected,
    );

const pairedInventory = (fault, size = 172, omit = () => true) =>
  simulate(fault, size, omit, true, true, undefined, () => true);
for (const size of [1, 100, 101, 165, 200, 201, 300])
  for (const omit of pageTotals)
    assert.deepEqual(await pairedInventory(undefined, size, omit), expected);
assert.deepEqual(
  await pairedInventory(
    { readNumber: 1, reason: ambiguous, check: "envelope" },
    0,
  ),
  [],
);

for (const changes of [
  { success: false },
  { success: 1 },
  { success: undefined },
  { pending: [] },
  { cursor: null },
  ...[undefined, null, {}, { length: 100 }, "rows", []].map((result) => ({
    result,
  })),
  ...[undefined, null, [], "page"].map((result_info) => ({ result_info })),
  ...["errors", "messages"].flatMap((key) =>
    [undefined, [], [{ code: 1000 }], { length: 0 }, false, ""].map(
      (value) => ({ [key]: value }),
    ),
  ),
])
  assert.deepEqual(
    await pairedInventory({
      readNumber: 4,
      reason: ambiguous,
      check: "envelope",
      mutate: (envelope) => Object.assign(envelope, changes),
    }),
    [],
  );
for (const status of [201, 202, 206, 403, 500])
  assert.deepEqual(
    await pairedInventory({
      readNumber: 1,
      status,
      reason: status === 201 ? ambiguous : assert.AssertionError,
      check: status === 201 ? "envelope" : status === 403 ? "access" : "http",
    }),
    [],
  );

// Even a complete page cannot grant the private inventory read marker.
const canonical = workers + "?page=1&per_page=100&order_by=name&order=asc";
const single = {
  success: true,
  result: [sampleWorker(1)],
  errors: null,
  messages: null,
  result_info: page(100, 1),
};
const ordinary = transport(
  env,
  () => assert.fail(),
  async () => Response.json(single),
);
for (const path of [
  canonical,
  canonical + "&extra=1",
  workers + "?per_page=100&page=1&order_by=name&order=asc",
  canonical.replace("page=1", "page=01"),
  workers,
  versionList,
  service,
])
  for (const marker of [
    undefined,
    true,
    "worker inventory read",
    Symbol("worker inventory read"),
  ])
    await assert.rejects(ordinary.get(path, marker), ambiguous);
for (const path of [canonical, create, activate, plan, attach])
  for (const method of ["POST", "PUT"])
    await assert.rejects(
      domainReply(path, { ...single, result_info: undefined }, 200, method),
      ambiguous,
    );

// Mutate later pages and the confirmation pass. No failed inventory may
// reach the first write, even if its totals look plausible.
const inconsistent = /inconsistent Worker page/;
const metadata = /incomplete or unknown list metadata/;
const duplicate = /duplicate Worker identity/;
const identity = /invalid Worker identity/;
const changed = /Worker inventory changed/;
const collision = /Worker already exists/;
for (const [readNumber, reason, change, size, pairedReason] of [
  [1, /excessive Worker inventory/, () => {}, 301],
  [1, /invalid or excessive/, (p) => (p.total_pages = 3)],
  [
    1,
    inconsistent,
    (p, rows) => {
      rows.pop();
      p.count--;
    },
  ],
  [2, inconsistent, (p) => (p.page = 1), 165, ambiguous],
  [2, inconsistent, (p) => (p.page = 3), 165, ambiguous],
  [2, inconsistent, (p) => (p.count = "65")],
  [2, inconsistent, (p) => (p.count = 65.5)],
  [
    2,
    inconsistent,
    (p, rows) => {
      rows.pop();
      p.count--;
    },
  ],
  [2, inconsistent, (p) => (p.per_page = 50)],
  [2, inconsistent, (p) => (p.total_pages = 1)],
  [
    2,
    inconsistent,
    (p, rows) => {
      p.total_count--;
      rows.pop();
      p.count--;
    },
  ],
  [
    2,
    inconsistent,
    (p, rows) => {
      rows.length = 0;
      p.count = 0;
    },
    165,
    ambiguous,
  ],
  [2, metadata, (p) => delete p.total_count],
  [2, metadata, (p) => delete p.count],
  [2, metadata, (p) => delete p.per_page],
  [2, metadata, (p) => delete p.page, 165, /invalid Worker page index/],
  [3, /invalid or excessive/, (p) => (p.total_count = 165.5)],
  [3, /invalid or excessive/, (p) => (p.total_count = "165")],
  [3, /invalid or excessive/, (p) => (p.total_count = -1)],
  [3, /invalid or excessive/, (p) => (p.total_count = null)],
  [4, inconsistent, (p) => (p.total_pages = null)],
  [4, inconsistent, (p) => (p.total_pages = "2")],
  [4, inconsistent, (p) => (p.total_pages = 2.5)],
  [4, inconsistent, (p) => (p.total_pages = 3)],
  [2, metadata, (p) => (p.cursors = { after: "next" })],
  [2, duplicate, (_, rows) => (rows[0].id = sampleWorker(1).id)],
  [
    2,
    duplicate,
    (_, rows) => (rows[0].name = sampleWorker(1).name.toUpperCase()),
  ],
  [2, duplicate, (_, rows) => (rows[1] = rows[0])],
  [2, identity, (_, rows) => (rows[0].id = "0".repeat(32))],
  [2, identity, (_, rows) => (rows[0].id = "3".repeat(40))],
  [2, identity, (_, rows) => (rows[0].account_id = "9".repeat(32))],
  [2, identity, (_, rows) => (rows[0].name = " ")],
  [2, identity, (_, rows) => delete rows[0].id],
  [2, identity, (_, rows) => delete rows[0].name],
  [1, collision, (_, rows) => (rows[0].name = name)],
  [2, collision, (_, rows) => (rows.at(-1).name = name)],
  [3, collision, (_, rows) => (rows.at(-1).name = name.toUpperCase()), 201],
  [4, collision, (_, rows) => (rows.at(-1).name = name)],
  [4, changed, (_, rows) => (rows[0].id = "9".repeat(32))],
  [4, changed, (_, rows) => (rows[0].name = "renamed")],
  [4, changed, (_, rows) => rows.reverse()],
])
  for (const omit of pageTotals) {
    assert.deepEqual(
      await simulate({ readNumber, reason, change }, size, omit),
      [],
    );
    // A null pair must additionally bind the returned page to its path
    // and cannot describe an empty page, even in a nonempty inventory.
    assert.deepEqual(
      await pairedInventory(
        {
          readNumber,
          reason: pairedReason ?? reason,
          change,
          check: pairedReason ? "envelope" : "validation",
        },
        size,
        omit,
      ),
      [],
    );
  }

for (const [count, faults] of [
  [
    0,
    [
      "account",
      "route",
      "DNS",
      "domain",
      "partial",
      "exists",
      "malformed worker",
      "preflight error",
      "competition",
      "withdrawn",
      "worker count",
      "worker cursor",
      "worker missing",
      "worker size",
      "DNS count",
      "DNS cursor",
      "DNS missing",
      "DNS page total",
      "routes page",
      "domains count",
      "mixed domain",
      "domain metadata missing",
      "host collision",
      "wildcard after inventory",
    ],
  ],
  [
    1,
    [
      "409",
      "lost create",
      "pending create",
      "foreign Worker",
      "route after create",
      "preview",
      "wrong ID",
      "version",
      "version count",
      "version missing",
      "version page total",
      "partial versions",
    ],
  ],
  [2, ["unrequested", "empty", "missing"]],
  [3, ["bucket", "early token"]],
  [
    5,
    [
      "url",
      "pending version",
      "lost version",
      "binding",
      "workers.dev",
      "schedule",
      "bindings count",
      "schedule cursor",
      "missing active version",
      "changed version",
      "wrong version number",
      "history pages",
      "history missing",
      "history page total",
    ],
  ],
  [
    6,
    [
      "removed",
      "updated",
      "conflicting",
      "other domain",
      "errors object",
      "fake array",
      "errors string",
      "errors absent",
      "errors null",
      "error list",
      "failed",
      "unknown envelope",
      "warning",
      "pending",
      "unknown empty",
      "missing category",
      "late DNS",
      "replaced before attach",
      "late domain metadata",
      "late versions",
      "DNS late metadata",
      "stale",
      "late competition",
    ],
  ],
  [
    7,
    [
      "lost PUT",
      "pending attach",
      "attach conflict",
      "attachment error",
      "switched",
      "TLS",
      "host zone",
      "readback metadata",
      "version readback drift",
      "duplicate domains",
      "null attached domain",
      "domain missing after attach",
      "wrong domain service",
      "wrong domain host",
      "late host zone",
      "late service zone",
      "zone changed",
    ],
  ],
])
  for (const fault of faults)
    for (const omitVersions of [true, false])
      assert.deepEqual(
        await simulate(fault, 165, () => omitVersions, omitVersions),
        expected.slice(0, count),
        fault,
      );
let sent = false;
const locked = transport(
  env,
  () => assert.fail(),
  () => {
    sent = true;
    assert.fail();
  },
);
await assert.rejects(
  locked.get("/zones/" + "9".repeat(32) + "/workers/routes"),
  /unapproved zone/,
);
for (const index of [
  undefined,
  null,
  0,
  -1,
  1.5,
  "1",
  4,
  NaN,
  Infinity,
  2 ** 53,
])
  assert.throws(() => locked.workerPage(index), /invalid Worker page index/);
assert.equal(sent, false);
console.log("First site bootstrap guard checks passed");
