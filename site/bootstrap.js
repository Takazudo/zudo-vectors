// First creation only. The ordinary main workflow never enters this module.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { folder, hash, origin } from "./admission.js";
import {
  activationDigest,
  assertTarget,
  activeVersion,
  assertRevision,
  assertRun,
  assertZone,
  inspect,
  result,
} from "./deploy.js";
import {
  assertCompressed,
  verifyReceipt,
  waitForReadback,
} from "./readback.js";

const repo = "Takazudo/zudo-vectors",
  repoId = 1512335506;
const workflow = ".github/workflows/bootstrap-site.yml",
  workflowId = 470303294,
  owner = "Takazudo",
  ownerId = 128233;
const name = "zudo-vectors",
  host = "zudo-vectors.zudolab.dev",
  zone = "zudolab.dev";
const scripts = "/workers/scripts/" + name,
  workers = "/workers/workers";
const domains = "/workers/domains",
  byName = domains + "?service=" + name,
  byHost = domains + "?hostname=" + host,
  latest = scripts + "/deployments?page=1&per_page=1";
const versionQuery = "/versions?page=1&per_page=2";
const flags = { enabled: false, previews_enabled: false };
const assetConfig = {
  html_handling: "force-trailing-slash",
  not_found_handling: "404-page",
};

const id32 = /^(?!0{32}$)[0-9a-f]{32}$/;
const afterAttachment = Symbol("attached domain readback");
const workerInventoryRead = Symbol("worker inventory read");
const certificateId =
  /^(?!00000000-0000-0000-0000-000000000000$)[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

// A domain ID is opaque. Never normalize its case or widen id32 for other resources.
function validDomainId(value) {
  return (
    typeof value === "string" &&
    /^(?!0+$)[a-f0-9]{32}(?:[a-f0-9]{8})?$/i.test(value)
  );
}
const sha256 = /^[0-9a-f]{64}$/;
const mainRef = "refs/heads/main";
const predecessors = [
  {
    id: 52255195071,
    run_number: 1,
    head_sha: "a5d49e03822ca8a96f479ccad2b61412f04cfa7e",
    status: "completed",
    conclusion: "failure",
    verify: 161595526525,
    provision: 161598220088,
  },
  {
    id: 52957088535,
    run_number: 2,
    head_sha: "96e60b452d4e4ebea792d64668763c78bcd6da8d",
    status: "completed",
    conclusion: "failure",
    verify: 163960632902,
    provision: 163963367603,
  },
];
const after = "AFTER-" + predecessors.map((run) => run.id).join("-");

function approvalDeadline(approval) {
  const match = / EXPIRES-([1-9]\d{9})$/.exec(approval);
  assert(
    match && approval.startsWith(`CREATE ${host} ${workflowId}/3/1 ${after} `),
    "missing or stale first-site approval",
  );
  return Number(match[1]);
}

function assertDispatch(env, event, head) {
  assert(
    env.GITHUB_ACTIONS === "true" &&
      env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      env.GITHUB_REPOSITORY === repo &&
      env.GITHUB_REPOSITORY_ID === String(repoId) &&
      env.GITHUB_REF === mainRef &&
      env.GITHUB_WORKFLOW_REF === repo + "/" + workflow + "@" + mainRef &&
      env.GITHUB_WORKFLOW_SHA === head &&
      env.GITHUB_RUN_NUMBER === "3" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      /^[1-9]\d*$/.test(env.GITHUB_RUN_ID) &&
      predecessors.every((run) => env.GITHUB_RUN_ID !== String(run.id)) &&
      env.GITHUB_ACTOR === owner &&
      env.GITHUB_ACTOR_ID === String(ownerId) &&
      event.sender.id === ownerId &&
      event.sender.login === owner &&
      event.repository.owner.id === ownerId &&
      event.repository.owner.login === owner &&
      event.repository.id === repoId &&
      event.repository.full_name === repo &&
      ["main", mainRef].includes(event.ref) &&
      event.inputs.confirm === "CREATE " + host &&
      env.VECTORS_SITE_AUTODEPLOY === "" &&
      env.GH_TOKEN?.trim(),
  );
  assertRevision(env.GITHUB_SHA, head, event.inputs.sha);
  assert(
    sha256.test(event.inputs.receipt) &&
      env.VECTORS_RECEIPT_SHA256 === event.inputs.receipt &&
      Date.now() < approvalDeadline(env.VECTORS_BOOTSTRAP_APPROVAL) * 1000,
  );
}

// The operator preselects workflow 470303294, run 3, attempt 1. Only the
// admission job resolves that slot to a GitHub run ID. No provider secrets.
export async function admit(env, event, head, tree, github) {
  assertDispatch(env, event, head);
  for (const key of [
    "VECTORS_BOOTSTRAP_RUN_ID",
    "VECTORS_BOOTSTRAP_APPROVAL_SHA256",
    "CLOUDFLARE_ACCOUNT_ID",
    "VECTORS_ZONE_ID",
    "CLOUDFLARE_API_TOKEN",
  ])
    assert(!Object.hasOwn(env, key));
  await checkRuns(env, github, tree);
  return env.GITHUB_RUN_ID;
}

function checkHandoff(env) {
  assert(
    env.GITHUB_RUN_ID === env.VECTORS_BOOTSTRAP_RUN_ID &&
      env.VECTORS_BOOTSTRAP_APPROVAL_SHA256 ===
        hash(env.VECTORS_BOOTSTRAP_APPROVAL),
  );
}

export function authorize(env, event, head) {
  assertDispatch(env, event, head);
  checkHandoff(env);
  assert(
    id32.test(env.CLOUDFLARE_ACCOUNT_ID) &&
      id32.test(env.VECTORS_ZONE_ID) &&
      env.CLOUDFLARE_ACCOUNT_ID !== env.VECTORS_ZONE_ID &&
      env.CLOUDFLARE_API_TOKEN?.trim(),
  );
}

function assertBootstrapRun(run, expected) {
  assert(
    run?.id === expected.id &&
      run.run_number === expected.run_number &&
      run.head_sha === expected.head_sha &&
      run.status === expected.status &&
      run.conclusion === expected.conclusion &&
      run.workflow_id === workflowId &&
      run.run_attempt === 1 &&
      run.path === workflow &&
      run.event === "workflow_dispatch" &&
      run.head_branch === "main",
    "unexpected bootstrap run",
  );
  for (const project of [run.repository, run.head_repository]) {
    assert(project.id === repoId && project.full_name === repo);
    assert(project.owner.id === ownerId && project.owner.login === owner);
  }
  for (const actor of [run.actor, run.triggering_actor])
    assert(actor.id === ownerId && actor.login === owner);
}

async function checkPredecessorJobs(github, predecessor) {
  const { total_count, jobs } = await github(
    "/actions/runs/" + predecessor.id + "/attempts/1/jobs?per_page=3",
  );
  assert(total_count === 2 && Array.isArray(jobs) && jobs.length === 2);
  for (const [id, name, conclusion] of [
    [predecessor.verify, "verify", "success"],
    [predecessor.provision, "provision", "failure"],
  ]) {
    const job = jobs.find((item) => item.id === id);
    assert(
      job?.name === name &&
        job.run_id === predecessor.id &&
        job.head_sha === predecessor.head_sha &&
        job.head_branch === "main" &&
        job.run_attempt === 1 &&
        job.status === "completed" &&
        job.conclusion === conclusion,
      "unexpected predecessor job",
    );
    if (name === "provision") {
      assert(Array.isArray(job.steps));
      const failures = job.steps.filter(
        (step) => step.number === 6 || step.conclusion === "failure",
      );
      assert(
        failures.length === 1 &&
          failures[0].number === 6 &&
          failures[0].status === "completed" &&
          failures[0].conclusion === "failure",
        "unexpected predecessor failure",
      );
    }
  }
}

export async function checkRuns(env, github, tree) {
  const sha = env.GITHUB_SHA;
  assert(/^[a-f0-9]{40}$/.test(tree));
  if (Object.hasOwn(env, "VECTORS_BOOTSTRAP_RUN_ID")) checkHandoff(env);
  const successor = {
    id: Number(env.GITHUB_RUN_ID),
    run_number: 3,
    head_sha: sha,
    status: "in_progress",
    conclusion: null,
  };
  assert(
    env.GITHUB_RUN_NUMBER === "3" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      Number.isSafeInteger(successor.id) &&
      successor.id > 0 &&
      String(successor.id) === env.GITHUB_RUN_ID &&
      predecessors.every(
        (run) => successor.id !== run.id && sha !== run.head_sha,
      ),
  );
  // Ask for one extra record without filtering by event, status or branch.
  // Recheck after the other reads to catch a competing run during admission.
  async function history() {
    const { total_count, workflow_runs } = await github(
      "/actions/workflows/" + workflowId + "/runs?per_page=4",
    );
    assert(
      total_count === 3 &&
        Array.isArray(workflow_runs) &&
        workflow_runs.length === 3,
      "expected only both consumed runs and this successor",
    );
    for (const expected of [...predecessors, successor])
      assertBootstrapRun(
        workflow_runs.find((run) => run.id === expected.id),
        expected,
      );
    return workflow_runs.find((run) => run.id === successor.id).created_at;
  }
  const created = await history();
  for (const predecessor of predecessors) {
    assertBootstrapRun(
      await github("/actions/runs/" + predecessor.id),
      predecessor,
    );
    await checkPredecessorJobs(github, predecessor);
  }
  const evidence = [];
  for (const [id, title] of [
    [469846376, "vector-contract"],
    [469970700, "Verify canonical gallery"],
  ]) {
    const list = await github(
      "/actions/workflows/" +
        id +
        "/runs?event=push&branch=main&head_sha=" +
        sha,
    );
    assert(list.total_count === 1 && list.workflow_runs.length === 1);
    const [run] = list.workflow_runs;
    assert(
      Number.isSafeInteger(run.id) && run.id > 0 && run.workflow_id === id,
    );
    assert(
      predecessors.every((prior) => run.id !== prior.id) &&
        run.id !== successor.id &&
        !evidence.includes(run.id),
    );
    evidence.push(run.id);
    if (id === 469970700) assertRun(run, sha, false);
    else
      assert(
        run.path === ".github/workflows/contract.yml" &&
          run.head_sha === sha &&
          run.head_branch === "main" &&
          run.event === "push" &&
          run.run_attempt === 1 &&
          run.repository.id === repoId &&
          run.head_repository.id === repoId &&
          run.status === "completed" &&
          run.conclusion === "success",
      );
    const { jobs, total_count } = await github(
      "/actions/runs/" + run.id + "/jobs",
    );
    assert(
      total_count === jobs.length &&
        jobs.every(
          (j) =>
            j.run_id === run.id &&
            j.head_sha === sha &&
            j.run_attempt === 1 &&
            j.status === "completed",
        ),
    );
    const job = jobs.find((j) => j.name === title);
    assert(job?.conclusion === "success");
    if (id === 469970700) {
      assert(
        jobs.length === 3 &&
          jobs
            .filter((j) => j !== job)
            .every((j) => j.conclusion === "skipped"),
      );
      assert(
        job.steps.some(
          (s) =>
            s.name === "Keep production on HOLD" && s.conclusion === "success",
        ),
      );
    } else assert(jobs.length === 1);
  }
  const expiry = approvalDeadline(env.VECTORS_BOOTSTRAP_APPROVAL);
  assert(
    env.VECTORS_BOOTSTRAP_APPROVAL ===
      [
        "CREATE",
        host,
        workflowId + "/3/1",
        after,
        sha,
        tree,
        ...evidence,
        env.VECTORS_RECEIPT_SHA256,
        "EXPIRES-" + expiry,
      ].join(" "),
    "missing or stale first-site approval",
  );
  assert.equal(await history(), created);
  const own = await github("/actions/runs/" + successor.id);
  assertBootstrapRun(own, successor);
  assertRevision(
    sha,
    own.head_sha,
    (await github("/git/ref/heads/main")).object.sha,
  );
  // The public approval has one absolute UTC deadline. Check after the
  // GitHub reads, including before every write and the final proof.
  assert.equal(own.created_at, created);
  const start = Date.parse(created),
    end = expiry * 1000,
    now = Date.now();
  assert(
    Number.isFinite(start) &&
      new Date(start).toISOString().replace(".000Z", "Z") === created &&
      start <= now &&
      now < end &&
      end <= start + 60 * 60 * 1000,
    "expired or invalid first-site approval window",
  );
}

const mime = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  json: "application/json",
  svg: "image/svg+xml",
  jpg: "image/jpeg",
  woff2: "font/woff2",
  txt: "text/plain",
};
// Direct Uploads uses a 32-hex content key. Keep full receipt verification separate.
export function assets(receipt, read) {
  const manifest = {},
    files = new Map();
  let headers;
  assert.equal(receipt.origin, origin);
  assert.equal(Object.keys(receipt.files).length, 259);
  for (const [path, record] of Object.entries(receipt.files)) {
    const bytes = read(path);
    assert(
      bytes.length > 0 &&
        bytes.length === record.bytes &&
        hash(bytes) === record.sha256,
    );
    const content = bytes.toString("base64");
    if (path === "_headers") {
      headers = content;
      continue;
    }
    const ext = extname(path).slice(1);
    assert(Object.hasOwn(mime, ext));
    const key = hash(content + ext).slice(0, 32);
    const item = { content, type: mime[ext] };
    if (files.has(key)) assert.deepEqual(files.get(key), item);
    files.set(key, item);
    manifest["/" + path] = { hash: key, size: bytes.length };
  }
  assert(
    headers &&
      manifest["/index.html"] &&
      manifest["/ja/index.html"] &&
      Object.keys(manifest).length === 258,
  );
  return { manifest, files, headers };
}

async function upload({ manifest, files }, write) {
  const session = await write("POST", scripts + "/assets-upload-session", {
    manifest,
  });
  const { jwt, buckets } = session;
  assert(typeof jwt === "string" && jwt && Array.isArray(buckets));
  const requested = buckets.flat();
  assert(
    requested.length === files.size &&
      requested.length === new Set(requested).size &&
      requested.every((key) => files.has(key)) &&
      buckets.every((bucket) => Array.isArray(bucket) && bucket.length),
  );
  let completion;
  for (const [index, bucket] of buckets.entries()) {
    const form = new FormData();
    for (const key of bucket) {
      const { content, type } = files.get(key);
      form.append(key, new Blob([content], { type }), key);
    }
    const final = index === buckets.length - 1;
    const data = await write(
      "POST",
      "/workers/assets/upload?base64=true",
      form,
      jwt,
      final ? 201 : 202,
    );
    if (!final) assert.deepEqual(data, {});
    else {
      assert(typeof data.jwt === "string" && data.jwt);
      completion = data.jwt;
    }
  }
  return completion;
}

function isolated(worker, id, account) {
  if (Object.hasOwn(worker, "account_id"))
    assert.equal(worker.account_id, account);
  assert(id32.test(id) && worker.id === id && worker.name === name);
  assert.equal(worker.subdomain.enabled, false);
  assert.equal(worker.subdomain.previews_enabled, false);
  assert.deepEqual(worker.tags, []);
  assert.deepEqual(worker.tail_consumers, []);
}

// List Workers is the only bootstrap list allowed to span multiple pages.
// Request numbers locally, never follow a returned URL or cursor.
const pageSize = 100,
  maxPages = 3;
function inventoryPath(index) {
  assert(
    Number.isSafeInteger(index) && index >= 1 && index <= maxPages,
    "invalid Worker page index",
  );
  return (
    workers + `?page=${index}&per_page=${pageSize}&order_by=name&order=asc`
  );
}
async function inventoryPass(workerPage, account) {
  const ids = new Set(),
    names = new Set(),
    entries = [];
  let total, pages;
  for (let index = 1; index <= maxPages; index++) {
    const { result: rows, result_info: info } = await workerPage(index);
    checkMetadata(rows, info, { workerInventory: true });
    assert(info.per_page === pageSize, "inconsistent Worker page");
    if (index === 1) {
      total = info.total_count;
      assert(
        Number.isSafeInteger(total) &&
          total >= 0 &&
          total <= pageSize * maxPages,
        "invalid or excessive Worker inventory",
      );
      // List Workers may omit total_pages. Never let a returned page count
      // extend or shorten the scan. Empty lists can report zero or one.
      pages = Math.ceil(total / info.per_page);
      if (total === 0 && info.total_pages === 1) pages = 1;
    }
    if (Object.hasOwn(info, "total_pages"))
      assert(
        info.total_pages === pages,
        index === 1
          ? "invalid or excessive Worker inventory"
          : "inconsistent Worker page",
      );
    assert(
      info.page === index &&
        info.total_count === total &&
        info.count === rows.length &&
        rows.length === Math.min(pageSize, total - entries.length),
      "inconsistent Worker page",
    );
    for (const row of rows) {
      assert(
        typeof row?.id === "string" &&
          id32.test(row.id) &&
          typeof row.name === "string" &&
          /^[a-zA-Z0-9_-]+$/.test(row.name) &&
          (!Object.hasOwn(row, "account_id") || row.account_id === account),
        "invalid Worker identity",
      );
      const key = row.name.toLowerCase();
      assert(key !== name, "Worker already exists");
      assert(!ids.has(row.id) && !names.has(key), "duplicate Worker identity");
      ids.add(row.id);
      names.add(key);
      entries.push([row.id, row.name]);
    }
    if (index === Math.max(1, pages)) {
      assert(entries.length === total, "incomplete Worker inventory");
      return { pages, entries };
    }
  }
  assert.fail("Worker inventory limit reached");
}

export async function bootstrap({
  env,
  get,
  workerPage,
  write,
  verify,
  proofReadback,
}) {
  const zoneId = env.VECTORS_ZONE_ID,
    zonePath = "/zones/" + zoneId;
  const originSpec = {
    hostname: host,
    zone_id: zoneId,
    enabled: true,
    previews_enabled: false,
  };
  async function verifyZone() {
    const info = await get(zonePath);
    assert(
      info.id === zoneId &&
        info.name === zone &&
        info.status === "active" &&
        info.account.id === env.CLOUDFLARE_ACCOUNT_ID,
    );
  }
  async function clear() {
    await verifyZone();
    assertZone(await get(zonePath + "/workers/routes"));
    for (const dns of [host, "*." + zone])
      assert.deepEqual(
        await get(
          zonePath +
            "/dns_records?name=" +
            encodeURIComponent(dns) +
            "&page=1&per_page=100",
        ),
        [],
      );
    for (const query of [byName, byHost])
      assert.deepEqual(await get(query), []);
  }
  const pkg = verify();
  await clear();
  // Numbered pages are not a snapshot. Require the same ordered identities
  // twice, including the empty case. The create-only POST still guards races.
  const first = await inventoryPass(workerPage, env.CLOUDFLARE_ACCOUNT_ID);
  const second = await inventoryPass(workerPage, env.CLOUDFLARE_ACCOUNT_ID);
  assert(
    first.pages === second.pages &&
      first.entries.length === second.entries.length &&
      first.entries.every(
        ([id, label], i) =>
          id === second.entries[i][0] && label === second.entries[i][1],
      ),
    "Worker inventory changed between reads",
  );
  // Inventory pagination can take time. Recheck the independent hostname
  // before creating anything. Only Create Worker arbitrates a name conflict.
  await clear();
  const worker = await write("POST", workers, {
    name,
    subdomain: flags,
    tags: [],
    tail_consumers: [],
  });
  isolated(worker, worker.id, env.CLOUDFLARE_ACCOUNT_ID);
  const resource = workers + "/" + worker.id;
  async function empty() {
    isolated(
      await get(workers + "/" + name),
      worker.id,
      env.CLOUDFLARE_ACCOUNT_ID,
    );
    assert.deepEqual(await get(resource + versionQuery), []);
  }
  await clear();
  await empty();
  const jwt = await upload(pkg, write);
  await clear();
  await empty();
  const version = await write("POST", resource + "/versions?deploy=true", {
    compatibility_date: "2026-12-17",
    bindings: [],
    assets: { jwt, config: assetConfig },
    modules: [
      {
        name: "_headers",
        content_type: "text/plain",
        content_base64: pkg.headers,
      },
    ],
    annotations: {
      "workers/message": "zudo-vectors bootstrap " + env.GITHUB_SHA,
    },
  });
  assert.equal(version.number, 1);
  assert.deepEqual(version.urls, []);
  assert.deepEqual(version.bindings, []);
  assert(
    !version.main_module &&
      version.assets?.config?.html_handling === assetConfig.html_handling &&
      version.assets.config.not_found_handling ===
        assetConfig.not_found_handling,
  );
  const [active] = (await get(latest)).deployments;
  assert(activeVersion(active) === version.id && active.id !== version.id);
  const service = "/workers/services/" + name + "/environments/production";
  async function privateWorker() {
    isolated(
      await get(workers + "/" + name),
      worker.id,
      env.CLOUDFLARE_ACCOUNT_ID,
    );
    const versions = await get(resource + versionQuery);
    assert(versions.length === 1 && versions[0].id === version.id);
    const environment = (await get("/workers/services/" + name))
      .default_environment;
    assert.equal(environment.environment, "production");
    assert.deepEqual(environment.script.tags, []);
    const subdomain = await get(scripts + "/subdomain");
    assert(subdomain.enabled === false && subdomain.previews_enabled === false);
    assert.deepEqual(await get(service + "/routes?show_zonename=true"), []);
    assert.deepEqual(await get(service + "/bindings"), []);
    assert.deepEqual((await get(scripts + "/schedules")).schedules, []);
    const [current] = (await get(latest)).deployments;
    assert(current.id === active.id && activeVersion(current) === version.id);
  }
  await privateWorker();
  // cf 1.1.0's unattended domain command enables both conflict overrides.
  // Use its changeset protocol, reject unknowns, and never request replacement.
  const changes = await write(
    "POST",
    scripts + "/domains/changeset?replace_state=true",
    [originSpec],
  );
  // A new category might describe additional work even if the four familiar
  // categories look safe. Never carry an unknown plan into domain attachment.
  assert.deepEqual(
    Object.keys(changes).sort(),
    ["added", "conflicting", "removed", "updated"],
    "unexpected domain changeset categories",
  );
  for (const key of ["removed", "updated", "conflicting"])
    assert.deepEqual(changes[key], []);
  assert(Array.isArray(changes.added) && changes.added.length === 1);
  const [add] = changes.added;
  assert(
    add.hostname === host &&
      add.zone_id === zoneId &&
      add.zone_name === zone &&
      add.service === name &&
      add.environment === "production" &&
      add.enabled === true &&
      add.previews_enabled === false,
  );
  // The plan is not a reservation. Recheck identity and then the live
  // hostname immediately before requesting the single no-override attachment.
  await privateWorker();
  await clear();
  await write("PUT", scripts + "/domains/records", {
    override_scope: false,
    override_existing_origin: false,
    override_existing_dns_record: false,
    origins: [originSpec],
  });
  // Never derive a zone request from a provider-supplied domain until both
  // the Worker and hostname lookup have been checked against the approved zone.
  let firstDomain;
  async function pinnedGet(path) {
    const domainRead = path === byName || path === byHost;
    const data = domainRead
      ? await get(path, afterAttachment)
      : await get(path);
    if (path === workers + "/" + name)
      isolated(data, worker.id, env.CLOUDFLARE_ACCOUNT_ID);
    if (domainRead) {
      assert(Array.isArray(data) && data.length === 1);
      const [row] = data;
      assert(validDomainId(row?.id), "invalid domain ID");
      const expected = {
        ...originSpec,
        id: row.id,
        zone_name: zone,
        environment: "production",
        service: name,
      };
      // Only the legacy 32-character array response can lack a certificate.
      if (row.id.length === 40 || Object.hasOwn(row, "cert_id")) {
        assert(
          typeof row.cert_id === "string" && certificateId.test(row.cert_id),
          "invalid domain certificate",
        );
        expected.cert_id = row.cert_id;
      }
      assert(isDeepStrictEqual(row, expected), "unexpected attached domain");
      firstDomain ??= expected;
      assert(
        isDeepStrictEqual(row, firstDomain),
        "attached domain changed during readback",
      );
    }
    return data;
  }
  const attached = await pinnedGet(byName);
  const [domain] = attached;
  const pins = {
    ...env,
    VECTORS_SITE_WORKER_ID: worker.id,
    VECTORS_SITE_DOMAIN_ID: domain.id,
  };
  assertTarget(attached, flags, pins);
  async function confirmed() {
    await verifyZone();
    await privateWorker();
    const actual = await inspect(pins, pinnedGet);
    assert(actual.id === active.id && activeVersion(actual) === version.id);
  }
  await confirmed();
  await proofReadback();
  await confirmed();
  return activationDigest(active, pins, env.GITHUB_SHA);
}

function checkMetadata(rows, page, { workerInventory = false } = {}) {
  assert(
    Array.isArray(rows) &&
      page &&
      typeof page === "object" &&
      !Array.isArray(page),
    "missing list metadata",
  );
  const keys = ["count", "page", "per_page", "total_count"];
  if (!workerInventory || Object.hasOwn(page, "total_pages"))
    keys.push("total_pages");
  assert.deepEqual(
    Object.keys(page).sort(),
    keys,
    "incomplete or unknown list metadata",
  );
}

// Other bootstrap lists must still fit on one page. Single-page endpoints may
// omit result_info entirely. Never infer missing fields or follow cursors.
function checkPage(path, envelope) {
  const url = new URL(path, "https://api.cloudflare.com");
  const limit = url.searchParams.get("per_page");
  const rows =
    path === latest
      ? envelope.result?.deployments
      : path === scripts + "/schedules"
        ? envelope.result?.schedules
        : envelope.result;
  const page = envelope.result_info;
  // List Domains has no pagination inputs. Require the entire observed
  // count record, including per_page = 0 for an empty filtered result.
  if (url.pathname === domains) {
    assert(path === byName || path === byHost, "unexpected domain filter");
    assert(Array.isArray(rows) && rows.length <= 1, "ambiguous domain list");
    const count = rows.length;
    assert.deepEqual(
      page,
      { page: 1, per_page: count, count, total_count: count },
      "incomplete or unexpected domain metadata",
    );
    return;
  }
  // List Versions may omit total_pages. Only the new Worker's unfiltered
  // first page can prove the complete zero- or one-version inventory here.
  if (url.pathname.endsWith("/versions")) {
    const id = url.pathname.split("/")[3];
    assert(
      id32.test(id) && path === workers + "/" + id + versionQuery,
      "unexpected version query",
    );
    assert(Array.isArray(rows) && rows.length <= 1, "ambiguous version list");
    const count = rows.length;
    const expected = { page: 1, per_page: 2, count, total_count: count };
    if (Object.hasOwn(page ?? {}, "total_pages"))
      expected.total_pages = count === 0 && page.total_pages === 0 ? 0 : 1;
    assert.deepEqual(page, expected, "unexpected version list metadata");
    // privateWorker also matches the ID to the single active version.
    if (count)
      assert(
        rows[0]?.number === 1 &&
          typeof rows[0].id === "string" &&
          rows[0].id.length > 0,
        "unexpected first version",
      );
    return;
  }
  if (limit === null && !Object.hasOwn(envelope, "result_info")) {
    if (Array.isArray(rows))
      assert(
        path.endsWith("/workers/routes") ||
          path.endsWith("/routes?show_zonename=true") ||
          path.endsWith("/bindings") ||
          path === scripts + "/schedules",
        "unexpected unpaged list",
      );
    return;
  }
  checkMetadata(rows, page);
  assert(
    page.page === 1 &&
      Number.isSafeInteger(page.per_page) &&
      page.per_page > 0 &&
      (limit === null || String(page.per_page) === limit) &&
      rows.length <= page.per_page &&
      page.count === rows.length &&
      page.total_count === rows.length &&
      (page.total_pages === 1 || (rows.length === 0 && page.total_pages === 0)),
    "inconsistent or incomplete list",
  );
}

// Direct Uploads documents a null pair for the initial manifest session.
// The two domain filters can also return this pair. Only pinnedGet can
// admit an attached row. checkPage and pinnedGet still validate it in full.
function checkEnvelope(envelope, method, path, status, phase) {
  const empty = (value) => Array.isArray(value) && value.length === 0;
  const fields = ["success", "result", "errors", "messages"];
  if (method === "GET") fields.push("result_info");
  const domainLookup =
    method === "GET" && status === 200 && (path === byName || path === byHost);
  if (phase === afterAttachment)
    assert(domainLookup, "unexpected domain readback");
  assert(
    envelope?.success === true &&
      Object.hasOwn(envelope, "result") &&
      Object.keys(envelope).every((key) => fields.includes(key)) &&
      ((empty(envelope.errors) &&
        (!Object.hasOwn(envelope, "messages") || empty(envelope.messages))) ||
        (method === "POST" &&
          path === scripts + "/assets-upload-session" &&
          envelope.errors === null &&
          envelope.messages === null) ||
        // Only workerPage can admit this nonempty response. inventoryPass
        // still verifies every count and identity on both complete scans.
        (phase === workerInventoryRead &&
          method === "GET" &&
          status === 200 &&
          Object.keys(envelope).length === 5 &&
          envelope.errors === null &&
          envelope.messages === null &&
          Array.isArray(envelope.result) &&
          envelope.result.length > 0 &&
          envelope.result_info !== null &&
          typeof envelope.result_info === "object" &&
          !Array.isArray(envelope.result_info) &&
          path === inventoryPath(envelope.result_info.page)) ||
        (domainLookup &&
          (empty(envelope.result) ||
            (phase === afterAttachment &&
              Array.isArray(envelope.result) &&
              envelope.result.length === 1 &&
              validDomainId(envelope.result[0]?.id) &&
              envelope.result[0].id.length === 40)) &&
          envelope.errors === null &&
          envelope.messages === null)),
    "unsuccessful or ambiguous provider response",
  );
}

// Never use a URL, response field, exception or other request data as a label.
function providerStep(path) {
  if (path === workers) return "create-worker";
  if (path.startsWith(workers + "?")) return "worker-inventory";
  if (path === workers + "/" + name) return "worker-identity";
  if (path === byName) return "service-domains";
  if (path === byHost) return "hostname-domains";
  if (path.endsWith("/workers/routes")) return "zone-routes";
  if (path.includes("/dns_records?"))
    return path.includes("name=*.") ? "wildcard-dns" : "hostname-dns";
  if (path.startsWith("/zones/")) return "zone-ownership";
  if (path.endsWith("/assets-upload-session")) return "asset-session";
  if (path.startsWith("/workers/assets/upload?")) return "asset-upload";
  if (path.endsWith("/versions?deploy=true")) return "first-version";
  if (path.endsWith(versionQuery)) return "version-inventory";
  if (path === latest) return "active-deployment";
  if (path.startsWith(scripts + "/domains/changeset?")) return "domain-plan";
  if (path === scripts + "/domains/records") return "attach-domain";
  return "service-state";
}

// Per invocation. Set the write flag before sending, never infer acceptance.
export function diagnostics() {
  let stage = "startup",
    check = "validation",
    attempted = false;
  return {
    at(label) {
      stage = [
        "dispatch",
        "artifact",
        "admission",
        "authorization",
        "github-preflight",
        "github-before-write",
        "dns-tls",
        "served-content",
        "github-final",
        "summary",
      ].includes(label)
        ? label
        : "unknown";
      check = "validation";
    },
    request(method, path) {
      stage = providerStep(path);
      check = "transport";
      if (method !== "GET") attempted = true;
    },
    checking(step) {
      check = [
        "transport",
        "access",
        "conflict",
        "rate-limit",
        "http",
        "json",
        "envelope",
        "metadata",
        "validation",
      ].includes(step)
        ? step
        : "unknown";
    },
    failure() {
      return `Bootstrap stopped. Stage=${stage} check=${check} provider-write-attempted=${attempted ? "yes" : "no"}. Inspect privately. Do not retry.`;
    },
  };
}

// No automatic retry, redirect, provider output or token forwarding.
export function transport(env, fresh, send = fetch, progress = diagnostics()) {
  async function request(method, path, phase, body, uploadToken, status) {
    const files = path === "/workers/assets/upload?base64=true";
    assert(
      files === Boolean(uploadToken) && files === body instanceof FormData,
    );
    if (path.startsWith("/zones/"))
      assert.equal(
        path.split("/")[2],
        env.VECTORS_ZONE_ID,
        "unapproved zone request",
      );
    const prefix = path.startsWith("/zones/")
      ? ""
      : "/accounts/" + env.CLOUDFLARE_ACCOUNT_ID;
    progress.request(method, path);
    const response = await send(
      "https://api.cloudflare.com/client/v4" + prefix + path,
      {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(60000),
        headers: {
          Authorization: "Bearer " + (uploadToken || env.CLOUDFLARE_API_TOKEN),
          ...(!body || files ? {} : { "Content-Type": "application/json" }),
        },
        body: files ? body : JSON.stringify(body),
      },
    );
    progress.checking(
      response.status === 401 || response.status === 403
        ? "access"
        : response.status === 409
          ? "conflict"
          : response.status === 429
            ? "rate-limit"
            : "http",
    );
    // Only intermediate Direct Upload buckets explicitly expect HTTP 202.
    // A pending creation or attachment is not a completed write.
    assert(
      response.ok &&
        (status
          ? response.status === status
          : response.status === 200 || response.status === 201),
    );
    progress.checking("json");
    const envelope = await response.json();
    progress.checking("envelope");
    checkEnvelope(envelope, method, path, response.status, phase);
    progress.checking("validation");
    return envelope;
  }
  async function api(method, path, ...args) {
    const envelope = await request(method, path, ...args);
    if (method === "PUT" && path === scripts + "/domains/records") return;
    if (method === "GET") {
      progress.checking("metadata");
      checkPage(path, envelope);
      progress.checking("validation");
    }
    return result(envelope, path);
  }
  return {
    workerPage: (index) =>
      request("GET", inventoryPath(index), workerInventoryRead),
    get: (path, phase) => api("GET", path, phase),
    write: async (method, path, ...args) => {
      progress.at("github-before-write");
      await fresh();
      return api(method, path, undefined, ...args);
    },
  };
}

function git(...args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    timeout: 30000,
    env: { PATH: process.env.PATH },
  }).trim();
}
function checkedAssets(digest) {
  const receipt = verifyReceipt(digest);
  assert(
    receipt.commit === git("rev-parse", "HEAD") &&
      receipt.tree === git("rev-parse", "HEAD^{tree}"),
  );
  assert.equal(git("status", "--porcelain", "--untracked-files=all"), "");
  return {
    receipt,
    pkg: assets(receipt, (path) => readFileSync(folder + "/assets/" + path)),
  };
}
async function main(progress) {
  const env = process.env;
  assert(process.argv.length === 3);
  const digest = env.VECTORS_RECEIPT_SHA256;
  if (process.argv[2] === "--verify") {
    checkedAssets(digest);
    console.log("Bootstrap inventory verified", digest);
    return;
  }
  const admitting = process.argv[2] === "--admit";
  if (!admitting) assert.equal(process.argv[2], "--create-once");
  progress.at("dispatch");
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH));
  const head = git("rev-parse", "HEAD");
  progress.at("artifact");
  const { receipt, pkg } = checkedAssets(digest);
  const github = async (path) => {
    progress.checking("transport");
    const response = await fetch(
      "https://api.github.com/repos/" + repo + path,
      {
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: { Authorization: "Bearer " + env.GH_TOKEN },
      },
    );
    progress.checking("http");
    assert(response.ok);
    progress.checking("json");
    const data = await response.json();
    progress.checking("validation");
    return data;
  };
  if (admitting) {
    progress.at("admission");
    const id = await admit(env, event, head, receipt.tree, github);
    appendFileSync(
      env.GITHUB_OUTPUT,
      "run_id=" +
        id +
        "\napproval_sha256=" +
        hash(env.VECTORS_BOOTSTRAP_APPROVAL) +
        "\n",
    );
    console.log(
      "First-site admission verified for run",
      id,
      head,
      receipt.tree,
      digest,
    );
    return;
  }
  progress.at("authorization");
  authorize(env, event, head);
  progress.at("github-preflight");
  const fresh = () => checkRuns(env, github, receipt.tree);
  await fresh();
  const proof = await bootstrap({
    env,
    ...transport(env, fresh, fetch, progress),
    verify: () => pkg,
    proofReadback: async () => {
      progress.at("dns-tls");
      // Wait only for initial public DNS and certificate propagation. Never repeat a write.
      for (let i = 0; ; i++) {
        try {
          const response = await fetch(origin + "/", {
            redirect: "error",
            signal: AbortSignal.timeout(10000),
          });
          await response.body?.cancel();
          assert.equal(response.status, 200);
          break;
        } catch (e) {
          if (
            i >= 11 ||
            ![
              "ENOTFOUND",
              "EAI_AGAIN",
              "ERR_TLS_CERT_ALTNAME_INVALID",
              "ECONNRESET",
            ].includes(e.cause?.code)
          )
            throw e;
          await delay(10000);
        }
      }
      progress.at("served-content");
      await waitForReadback(origin, receipt);
      await assertCompressed(origin);
    },
  });
  progress.at("github-final");
  await fresh();
  progress.at("summary");
  appendFileSync(
    env.GITHUB_STEP_SUMMARY,
    "Canonical HTTPS readback passed. Activation SHA-256 " + proof + "\n",
  );
}
if (import.meta.main) {
  const progress = diagnostics();
  try {
    await main(progress);
  } catch (error) {
    if (process.argv[2] === "--verify") throw error;
    console.error(progress.failure());
    process.exitCode = 1;
  }
}
