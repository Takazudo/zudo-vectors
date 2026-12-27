import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { origin } from "./social.js";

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

export function assertRevision(expected, head, currentMain) {
  assert(
    /^[0-9a-f]{40}$/.test(expected) &&
      expected === head &&
      expected === currentMain,
    "stale main or wrong checkout",
  );
}
export function assertOutput(config, output, account) {
  assert.equal(config.settings.accountId, account, "wrong Cloudflare account");
  assert.equal(config.buildContext.isPreview, false, "preview build forbidden");
  assert.deepEqual(
    output,
    worker,
    "unexpected Worker config, routes or previews",
  );
}
export function assertTarget(domains, flags) {
  assert(
    Array.isArray(domains) && domains.length === 1,
    "expected one custom domain",
  );
  const [domain] = domains;
  assert.equal(
    domain.hostname,
    new URL(origin).hostname,
    "unexpected hostname",
  );
  assert.equal(domain.service, worker.name, "unexpected Worker");
  assert.notEqual(domain.enabled, false, "canonical domain disabled");
  assert.notEqual(domain.previews_enabled, true, "domain previews enabled");
  assert.equal(flags.enabled, false, "workers.dev enabled");
  assert.equal(flags.previews_enabled, false, "version URLs enabled");
}

async function main() {
  assert.deepEqual(
    process.argv.slice(2),
    ["--dry-run"],
    "live deployment disabled",
  );
  const { folder, hash, inventory } = await import("./admission.js");
  const { verifyReceipt } = await import("./readback.js");
  const git = (...args) =>
    execFileSync("git", args, { encoding: "utf8", timeout: 30000 }).trim();
  const head = git("rev-parse", "HEAD");
  const digest = hash(readFileSync(folder + "/receipt.json"));
  const receipt = verifyReceipt(digest);
  assert.equal(receipt.commit, head, "receipt belongs to another SHA");
  assert.equal(
    receipt.tree,
    git("rev-parse", "HEAD^{tree}"),
    "receipt belongs to another tree",
  );
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/^(CF_|CLOUDFLARE_)/.test(key),
    ),
  );
  const account = "0".repeat(32);
  const tmp = mkdtempSync(resolve(tmpdir(), "vectors-deploy-"));
  try {
    const cf = (args) =>
      execFileSync(
        "npm",
        [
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
          stdio: "inherit",
          timeout: 300000,
        },
      );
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
    const output = tmp + "/.cloudflare/output/v1";
    const built = output + "/workers/default";
    const json = (path) => JSON.parse(readFileSync(path, "utf8"));
    assertOutput(
      json(output + "/config.json"),
      json(built + "/worker.config.json"),
      account,
    );
    assert.deepEqual(
      inventory(built + "/assets", true),
      receipt.files,
      "packaged files differ from the checked receipt",
    );
    console.log("Static Assets dry run verified for", head, digest);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
if (import.meta.main) await main();
