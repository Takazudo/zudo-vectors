import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { folder, hash, inventory, origin } from "./admission.js";
import {
  assertCompressed,
  verifyReceipt,
  waitForReadback,
} from "./readback.js";

const repository = "Takazudo/zudo-vectors";
const workflow = ".github/workflows/main-deploy.yml";
const hostname = new URL(origin).hostname;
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
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const identifier = /^[a-zA-Z0-9_-]{16,64}$/;
const accountId = /^[a-f0-9]{32}$/;
const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    timeout: 30000,
    env: { PATH: process.env.PATH },
  }).trim();

export function assertRevision(expected, head, currentMain) {
  assert(
    /^[0-9a-f]{40}$/.test(expected) &&
      expected === head &&
      expected === currentMain,
    "stale main or wrong checkout",
  );
}
export function assertContext(env, event, head) {
  assert(
    env.VECTORS_SITE_AUTODEPLOY === "true" &&
      env.GITHUB_ACTIONS === "true" &&
      env.GITHUB_EVENT_NAME === "push" &&
      env.GITHUB_REPOSITORY === repository &&
      env.GITHUB_REPOSITORY_ID === "1512335506" &&
      env.GITHUB_REF === "refs/heads/main" &&
      env.GITHUB_WORKFLOW_REF ===
        repository + "/" + workflow + "@refs/heads/main" &&
      env.GITHUB_WORKFLOW_SHA === head &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      /^[1-9]\d*$/.test(env.GITHUB_RUN_ID) &&
      event.repository.id === 1512335506 &&
      event.repository.full_name === repository &&
      event.ref === env.GITHUB_REF &&
      event.deleted === false &&
      event.forced === false,
    "requires an enabled first main push",
  );
  assertRevision(env.GITHUB_SHA, head, event.after);
  assert(
    accountId.test(env.CLOUDFLARE_ACCOUNT_ID) &&
      env.CLOUDFLARE_ACCOUNT_ID !== "0".repeat(32) &&
      identifier.test(env.VECTORS_SITE_WORKER_ID) &&
      identifier.test(env.VECTORS_SITE_DOMAIN_ID) &&
      identifier.test(env.VECTORS_SITE_INITIAL_DEPLOYMENT_ID) &&
      env.CLOUDFLARE_API_TOKEN?.trim() &&
      env.GH_TOKEN?.trim() &&
      /^[a-f0-9]{64}$/.test(env.VECTORS_RECEIPT_SHA256),
    "missing production configuration",
  );
}
export function assertRun(run, head, live) {
  assert(
    run.workflow_id === 469970700 &&
      run.path === workflow &&
      run.repository.id === 1512335506 &&
      run.head_repository.id === 1512335506 &&
      run.head_branch === "main" &&
      run.event === "push" &&
      run.head_sha === head &&
      run.run_attempt === 1 &&
      (live
        ? run.status === "in_progress" && run.conclusion === null
        : run.status === "completed" && run.conclusion === "success"),
    "unexpected, canceled or retried workflow",
  );
}

export function assertOutput(config, output, account) {
  assert(config.settings.accountId === account, "wrong Cloudflare account");
  assert.equal(config.buildContext.isPreview, false, "preview build forbidden");
  assert.deepEqual(
    config,
    {
      producer: { name: "cf", version: "1.1.0" },
      settings: { accountId: account },
      buildContext: { isPreview: false, mode: "production" },
    },
    "unexpected build config",
  );
  assert.deepEqual(
    output,
    worker,
    "unexpected Worker config, routes or previews",
  );
}

export function assertTarget(domains, flags, pins) {
  assert(
    Array.isArray(domains) && domains.length === 1,
    "expected one custom domain",
  );
  const [domain] = domains;
  assert.equal(domain.hostname, hostname, "unexpected hostname");
  assert.equal(domain.service, worker.name, "unexpected Worker");
  assert(
    domain.id === pins.VECTORS_SITE_DOMAIN_ID &&
      domain.zone_name === "zudolab.dev" &&
      accountId.test(domain.zone_id) &&
      domain.environment === "production",
    "unexpected domain identity",
  );
  assert.equal(domain.enabled, true, "canonical domain disabled");
  assert.equal(domain.previews_enabled, false, "domain previews enabled");
  assert.equal(flags.enabled, false, "workers.dev enabled");
  assert.equal(flags.previews_enabled, false, "version URLs enabled");
}

// A zone route can shadow the custom domain even when assigned to another Worker.
export function assertZone(routes) {
  assert(Array.isArray(routes));
  for (const route of routes) {
    const host = route.pattern
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .split("/")[0];
    assert(
      /^\*?[a-z0-9.-]*$/.test(host) &&
        host &&
        route.script !== worker.name &&
        !(host.startsWith("*")
          ? hostname.endsWith(host.slice(1))
          : host === hostname),
      "competing Worker route",
    );
  }
}
export function activeVersion(deployment) {
  assert(
    identifier.test(deployment?.id) &&
      deployment.strategy === "percentage" &&
      deployment.versions?.length === 1 &&
      deployment.versions[0].percentage === 100 &&
      uuid.test(deployment.versions[0].version_id),
    "missing or split deployment",
  );
  return deployment.versions[0].version_id;
}

const script = "/workers/scripts/" + worker.name;
// Cloudflare documents the first deployment as the one serving traffic.
const latest = script + "/deployments?page=1&per_page=1";

// cf 1.1.0 reads service tags and can PATCH script-settings when the
// standalone build would strip a dashboard grouping. Require both views.
function compatibleTags(tags) {
  assert(
    Array.isArray(tags) &&
      tags.every(
        (tag) =>
          typeof tag === "string" && !/^cf:(service|environment)=/.test(tag),
      ),
    "unknown or conflicting Worker tags",
  );
  return [...tags].sort();
}

export async function inspect(pins, get) {
  const servicePath = "/workers/services/" + worker.name;
  const service = servicePath + "/environments/production";
  const info = await get("/workers/workers/" + worker.name);
  assert(
    info.name === worker.name && info.id === pins.VECTORS_SITE_WORKER_ID,
    "unexpected Worker identity",
  );
  const current = (await get(servicePath)).default_environment;
  assert.equal(
    current?.environment,
    "production",
    "unexpected default environment",
  );
  assert.deepEqual(
    compatibleTags(info.tags),
    compatibleTags(current.script?.tags),
    "inconsistent Worker tags",
  );
  const domains = await get("/workers/domains?service=" + worker.name);
  assertTarget(domains, info.subdomain, pins);
  assertTarget(
    await get("/workers/domains?hostname=" + hostname),
    await get(script + "/subdomain"),
    pins,
  );
  assertZone(await get("/zones/" + domains[0].zone_id + "/workers/routes"));
  assert.deepEqual(
    await get(service + "/routes?show_zonename=true"),
    [],
    "extra Worker routes",
  );
  assert.deepEqual(await get(service + "/bindings"), [], "unexpected bindings");
  assert.deepEqual(
    (await get(script + "/schedules")).schedules,
    [],
    "unexpected schedules",
  );
  const active = (await get(latest)).deployments[0];
  activeVersion(active);
  return active;
}

// The successful run records this digest after readback. A manually supplied
// deployment message alone cannot authorize replacing that deployment.
export function activationDigest(active, pins, sha) {
  return hash(
    JSON.stringify([
      pins.CLOUDFLARE_ACCOUNT_ID,
      pins.VECTORS_SITE_WORKER_ID,
      pins.VECTORS_SITE_DOMAIN_ID,
      sha,
      active.id,
      activeVersion(active),
    ]),
  );
}

// Only the separately approved bootstrap or a successful ancestor deployment
// by this workflow may be replaced. Unknown manual changes require review.
export async function assertPrior(active, pins, github, ancestor) {
  const version = activeVersion(active);
  if (active.id === pins.VECTORS_SITE_INITIAL_DEPLOYMENT_ID) return;
  const match = /^zudo-vectors ([a-f0-9]{40}) ([1-9]\d*) ([a-f0-9-]+)$/.exec(
    active.annotations?.["workers/message"],
  );
  assert(
    match && match[3] === version && match[1] !== pins.GITHUB_SHA,
    "unknown active deployment",
  );
  assertRun(await github("/actions/runs/" + match[2]), match[1], false);
  const { jobs } = await github("/actions/runs/" + match[2] + "/jobs");
  const name =
    "Verified activation " + activationDigest(active, pins, match[1]);
  assert(
    jobs.some(
      (job) =>
        job.name === name &&
        job.run_attempt === 1 &&
        job.head_sha === match[1] &&
        job.status === "completed" &&
        job.conclusion === "success",
    ),
    "unverified prior activation",
  );
  ancestor(match[1]);
}

export async function promote({ pins, github, get, upload, activate, verify }) {
  async function fresh() {
    assertRun(
      await github("/actions/runs/" + pins.GITHUB_RUN_ID),
      pins.GITHUB_SHA,
      true,
    );
    assertRevision(
      pins.GITHUB_SHA,
      git("rev-parse", "HEAD"),
      (await github("/git/ref/heads/main")).object.sha,
    );
  }
  const prior = await inspect(pins, get);
  await assertPrior(prior, pins, github, (sha) =>
    git("merge-base", "--is-ancestor", sha, pins.GITHUB_SHA),
  );
  verify();
  await fresh();
  const version = upload();
  assert(
    uuid.test(version) && version !== activeVersion(prior),
    "missing new Worker version",
  );
  assert(
    (await get(script + "/versions/" + version)).id === version,
    "unknown uploaded version",
  );
  verify();
  const current = await inspect(pins, get);
  assert(
    current.id === prior.id && activeVersion(current) === activeVersion(prior),
    "concurrent deployment",
  );
  await fresh();
  const deployment = await activate({
    strategy: "percentage",
    versions: [{ version_id: version, percentage: 100 }],
    annotations: {
      "workers/message": [
        "zudo-vectors",
        pins.GITHUB_SHA,
        pins.GITHUB_RUN_ID,
        version,
      ].join(" "),
    },
  });
  const actual = await inspect(pins, get);
  assert(
    deployment.id === actual.id &&
      actual.id !== prior.id &&
      activeVersion(actual) === version,
    "activation mismatch",
  );
  return actual;
}

async function request(url, token, payload) {
  const response = await fetch(url, {
    method: payload ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(25000),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  assert(response.ok, "API request failed");
  return response.json();
}
export function result(envelope, path) {
  assert(
    envelope.success === true && envelope.result != null,
    "Cloudflare request failed",
  );
  const page = envelope.result_info;
  if (path === latest) {
    // Only this GET requests a partial list. No older record can be active.
    const rows = envelope.result.deployments;
    assert(
      page?.page === 1 &&
        page.per_page === 1 &&
        (page.count === undefined || page.count === 1) &&
        [page.total_count, page.total_pages].every(
          (n) => n === undefined || (Number.isSafeInteger(n) && n > 0),
        ) &&
        Array.isArray(rows) &&
        rows.length === 1,
      "expected first page with exactly one active deployment",
    );
    activeVersion(rows[0]);
    return envelope.result;
  }
  if (page)
    assert(
      !(
        page.total_pages > 1 ||
        page.page > 1 ||
        page.cursors?.after ||
        page.total_count > envelope.result.length
      ),
      "incomplete Cloudflare list",
    );
  return envelope.result;
}

export function uploadedId(log) {
  const matches = [
    ...log.matchAll(/Worker Version ID:[ \t]*([0-9a-f-]+)[ \t]*$/gm),
  ];
  assert(
    matches.length === 1 && uuid.test(matches[0][1]),
    "no unique uploaded version",
  );
  return matches[0][1];
}

export function assertBuild(output, account, files) {
  const workerPath = output + "/workers/default";
  for (const [path, names] of [
    [output, ["config.json", "workers"]],
    [output + "/workers", ["default"]],
    [workerPath, ["assets", "worker.config.json"]],
  ]) {
    assert(lstatSync(path).isDirectory());
    assert.deepEqual(readdirSync(path).sort(), names, "unexpected build files");
  }
  const json = (path) => {
    assert(lstatSync(path).isFile());
    return JSON.parse(readFileSync(path, "utf8"));
  };
  assertOutput(
    json(output + "/config.json"),
    json(workerPath + "/worker.config.json"),
    account,
  );
  assert.deepEqual(
    inventory(workerPath + "/assets", true),
    files,
    "packaged files differ from the checked receipt",
  );
}

async function main() {
  const pins = process.env;
  assert(
    process.argv.length === 3 &&
      ["--dry-run", "--deploy"].includes(process.argv[2]),
    "select --dry-run or --deploy",
  );
  const live = process.argv[2] === "--deploy";
  const head = git("rev-parse", "HEAD");
  if (live) {
    assertContext(
      pins,
      JSON.parse(readFileSync(pins.GITHUB_EVENT_PATH, "utf8")),
      head,
    );
    assert(
      !git("status", "--porcelain", "--untracked-files=all"),
      "dirty checkout",
    );
  }
  const digest =
    pins.VECTORS_RECEIPT_SHA256 ?? hash(readFileSync(folder + "/receipt.json"));
  const receipt = verifyReceipt(digest);
  assert.equal(receipt.commit, head, "receipt belongs to another SHA");
  assert.equal(
    receipt.tree,
    git("rev-parse", "HEAD^{tree}"),
    "receipt belongs to another tree",
  );
  const account = live ? pins.CLOUDFLARE_ACCOUNT_ID : "0".repeat(32);
  const tmp = mkdtempSync(resolve(tmpdir(), "vectors-deploy-"));
  try {
    // Only the legacy credential-free PR check uses the npm cache. The main
    // workflow installs the CLI separately under its supported Node version.
    const cli = pins.VECTORS_CF_CLI;
    if (live || cli) {
      assert(
        cli && process.versions.node === "24.22.0",
        "unexpected CLI runtime",
      );
      const pkg = JSON.parse(
        readFileSync(resolve(dirname(cli), "../package.json"), "utf8"),
      );
      assert(pkg.name === "cf" && pkg.version === "1.1.0", "unexpected CLI");
    }
    const cf = (args, upload = false) => {
      assert(!upload || (live && cli));
      const env = {
        HOME: tmp,
        PATH: dirname(process.execPath) + ":" + pins.PATH,
        NO_COLOR: "1",
        CI: "true",
        ...(!cli
          ? {
              npm_config_cache:
                pins.npm_config_cache || resolve(pins.HOME, ".npm"),
            }
          : {}),
        ...(upload
          ? {
              CLOUDFLARE_ACCOUNT_ID: account,
              CLOUDFLARE_API_TOKEN: pins.CLOUDFLARE_API_TOKEN,
            }
          : {}),
      };
      const child = spawnSync(
        cli ? process.execPath : "npm",
        cli
          ? [cli, ...args]
          : [
              "exec",
              "--offline",
              "--yes",
              "--package=cf@1.1.0",
              "--",
              "cf",
              ...args,
            ],
        {
          cwd: tmp,
          env,
          encoding: "utf8",
          stdio: live ? "pipe" : "inherit",
          timeout: 300000,
        },
      );
      assert(!child.error && child.status === 0, "Cloudflare CLI failed");
      // cf emits progress and version identifiers on stderr in CI.
      return live ? child.stdout + "\n" + child.stderr : "";
    };
    cpSync(folder + "/assets", tmp + "/assets", { recursive: true });
    writeFileSync(
      tmp + "/cloudflare.config.ts",
      "export default " +
        JSON.stringify({ accountId: account, worker }) +
        ";\n",
      { flag: "wx" },
    );
    cf([
      "deploy",
      "./assets",
      "--mode",
      "production",
      "--no-provision",
      "--dry-run",
    ]);
    const verify = () =>
      assertBuild(tmp + "/.cloudflare/output/v1", account, receipt.files);
    verify();
    const versionArgs = [
      "workers",
      "versions",
      "create",
      "--prebuilt",
      "--mode",
      "production",
      "--message",
      "zudo-vectors " + head,
    ];
    cf([...versionArgs, "--dry-run"]);
    verify();
    console.log("Static Assets dry run verified for", head, digest);
    if (!live) return;

    const github = (path) =>
      request(
        "https://api.github.com/repos/" + repository + path,
        pins.GH_TOKEN,
      );
    const api = async (path, data) => {
      const scope = path.startsWith("/zones/") ? "" : "/accounts/" + account;
      return result(
        await request(
          "https://api.cloudflare.com/client/v4" + scope + path,
          pins.CLOUDFLARE_API_TOKEN,
          data,
        ),
        path,
      );
    };
    const active = await promote({
      pins,
      github,
      get: (path) => api(path),
      verify,
      upload: () => uploadedId(cf(versionArgs, true)),
      activate: (data) => api(script + "/deployments", data),
    });
    await waitForReadback(origin, receipt);
    await assertCompressed(origin);
    appendFileSync(
      pins.GITHUB_OUTPUT,
      "proof=" + activationDigest(active, pins, head) + "\n",
    );
    console.log("Canonical deploy verified", head);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    if (process.argv[2] !== "--deploy") throw error;
    // Do not print CLI output, API bodies or assertion values from the live job.
    console.error(
      "Deployment stopped. Inspect the active version and readback before any further push.",
    );
    process.exitCode = 1;
  }
}
