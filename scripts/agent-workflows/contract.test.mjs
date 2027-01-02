import test from "node:test";
import assert from "node:assert/strict";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  renameSync,
  existsSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { check, instructions, names } from "./check.mjs";
import { run, choose, advisory, aliasTarget } from "./resolve-bumps.mjs";

const read = (p) => readFileSync(p, "utf8");
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "vectors-"));
  t.after(() => rmSync(dir, { recursive: true }));
  return dir;
}
function snapshot(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((x) => x.isFile())
    .map((x) => [x.parentPath, x.name, read(join(x.parentPath, x.name))]);
}
test("regular checkout, explicit wrappers, aliases, drift and scoped imports", (t) => {
  check(".");
  const dir = temp(t);
  for (const file of ["AGENTS.md", "CLAUDE.md", ".agents", ".claude", ".grok"])
    cpSync(file, join(dir, file), { recursive: true });
  const start = snapshot(dir);
  for (let i = 0; i < 2; i++) {
    check(dir, true);
    assert.deepEqual(snapshot(dir), start);
  }
  for (const client of [".agents", ".claude", ".grok"])
    for (const name of [...names, "l-make-release"]) {
      const file = join(dir, client, "skills", name, "SKILL.md");
      const original = read(file);
      if (client !== ".agents" || name === "l-make-release")
        assert.match(
          original,
          /Forward all arguments unchanged, including flags and quoting/,
        );
      rmSync(file);
      assert.throws(() => check(dir));
      writeFileSync(file, original);
    }
  const wrapper = join(dir, ".claude/skills/l-release/SKILL.md");
  writeFileSync(wrapper, "stale");
  assert.throws(() => check(dir));
  check(dir, true);
  const nested = join(dir, "nested");
  mkdirSync(nested);
  writeFileSync(join(nested, "AGENTS.md"), "local");
  const pointer = join(nested, "CLAUDE.md");
  assert.throws(() => instructions(nested));
  for (const bad of ["local", "@CLAUDE.md", "@AGENTS.md\nlocal"]) {
    writeFileSync(pointer, bad);
    assert.throws(() => instructions(nested));
  }
  writeFileSync(pointer, "@AGENTS.md");
  assert.equal(instructions(nested), "local");
  writeFileSync(join(nested, "AGENTS.md"), "@CLAUDE.md");
  assert.throws(() => instructions(nested));
  check(dir);
  mkdirSync(join(dir, ".codex/skills/l-release"), { recursive: true });
  assert.throws(() => check(dir));
});
const meta = {
  "dist-tags": { latest: "1.2.0", next: "2.0.0-next.9" },
  versions: { "1.2.0": {}, "2.0.0-next.9": {}, "2.0.0-next.10": {} },
};
test("stable, numeric prerelease, stale tag and graduation", () => {
  for (const prefix of ["", "~", "^"])
    assert.equal(choose(prefix + "1.0.0", meta).to, prefix + "1.2.0");
  assert.deepEqual(choose("2.0.0-next.9", meta), {
    to: "2.0.0-next.10",
    reason: "stale prerelease tag",
  });
  assert.equal(choose("1.2.0-next.1", meta).reason, "graduation decision");
  assert(!choose("3.0.0", meta).to);
  for (const spec of [
    "latest",
    "*",
    "workspace:*",
    "catalog:",
    "link:a",
    "file:a",
    "npm:other@1",
    "git+ssh://example",
    "https://example",
  ])
    assert(!choose(spec, meta).to);
});
const audit = (total) =>
  advisory(Number(total > 0), {
    metadata: { vulnerabilities: { total } },
    vulnerabilities: total ? { foo: { fixAvailable: true } } : {},
  });
test("nested inventory, composite audit and reviewed writes", async (t) => {
  const root = temp(t),
    name = "@takazudo/foo";
  for (const dir of [
    ".",
    "docs",
    "fixtures",
    "template",
    "generated",
    "vendor",
    "child",
  ]) {
    const path = join(root, dir);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "package-lock.json"), "{}");
    writeFileSync(
      join(path, "package.json"),
      JSON.stringify({
        dependencies: {
          [name]: "^1.0.0",
          bar: "~1.0.0",
          other: "workspace:*",
          alias: "npm:bar",
          cat: "catalog:",
        },
        peerDependencies: { [name]: "1.0.0" },
        overrides: { foo: "1.0.0" },
      }),
    );
  }
  mkdirSync(join(root, "child/.git"));
  symlinkSync(root, join(root, "loop"));
  const before = snapshot(root);
  let calls = [],
    reports = 0;
  const mock = {
    get: async (n) => {
      calls.push(n);
      return meta;
    },
    report: () => {
      reports++;
      return audit(1);
    },
  };
  const plan = await run(
    root,
    ["--composite", "--dry-run", "--apply", "ignored", "--json"],
    mock,
  );
  assert.equal(reports, 2);
  assert.deepEqual(calls, [name, "bar"]);
  assert.equal(plan.roots.length, 2);
  assert.equal(plan.rows.filter((r) => r.to).length, 4);
  assert.equal(plan.rows.filter((r) => r.reason.includes("peer")).length, 2);
  assert.deepEqual(snapshot(root), before);
  assert.throws(() => advisory(1, { error: "network" }));
  await assert.rejects(
    run(root, ["--composite", "--apply", plan.digest], {
      ...mock,
      get: (n) => {
        if (n === "bar") throw Error("lookup");
        return meta;
      },
    }),
  );
  await assert.rejects(run(root, ["--apply", "stale"], mock));
  assert.deepEqual(snapshot(root), before);
  const exact = await run(root, [name], mock);
  assert(exact.rows.every((r) => r.name === name));
  await run(root, ["--composite", "--apply", plan.digest], mock);
  const after = await run(root, ["--composite"], {
    ...mock,
    report: () => audit(0),
  });
  assert(after.rows.every((r) => !r.to));
  assert(
    plan.baseline.every(({ data }) => data.vulnerabilities.foo) &&
      after.baseline.every(({ data }) => !data.vulnerabilities.foo),
  );
  for (const d of ["fixtures", "template", "generated", "vendor", "child"])
    assert(!read(join(root, d, "package.json")).includes("1.2.0"));
});
function checkout(t) {
  const root = temp(t);
  for (const path of ["AGENTS.md", "CLAUDE.md", ".agents", ".claude", ".grok"])
    cpSync(path, join(root, path), { recursive: true });
  return root;
}
test("npm aliases follow the target package for ownership and match both filter names", async (t) => {
  const root = temp(t);
  writeFileSync(join(root, "package-lock.json"), "{}");
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      dependencies: {
        local: "npm:@takazudo/foo@^1.0.0",
        "@takazudo/shim": "npm:bar@1.0.0",
        "@takazudo/bare": "npm:bar",
      },
    }),
  );
  const before = snapshot(root);
  const plan = (...args) =>
    run(root, [...args, "--dry-run"], {
      get: () => assert.fail("aliases are preserved without a lookup"),
      report: () => audit(0),
    });
  const own = {
    file: "package.json",
    root: ".",
    field: "dependencies",
    name: "local",
    from: "npm:@takazudo/foo@^1.0.0",
    alias: "@takazudo/foo",
    reason: "preserve npm alias",
  };
  for (const args of [[], ["all"], ["local"], ["@takazudo/foo"]])
    assert.deepEqual((await plan(...args)).rows, [own]);
  for (const spec of ["NPM:@takazudo/foo", "npm:@takazudo/foo@"])
    assert.equal(aliasTarget(spec), "@takazudo/foo");
  for (const spec of ["npm:^1.0.0", "npm:npm:bar@1", "npm:", "workspace:*"])
    assert.equal(aliasTarget(spec), undefined, spec);
  // A first-party key does not make its third-party target first-party.
  for (const name of ["@takazudo/shim", "bar"])
    await assert.rejects(plan(name), /--composite/);
  const rows = async (...args) =>
    (await plan("--composite", ...args)).rows.map((r) => [r.name, r.alias]);
  const third = [
    ["@takazudo/shim", "bar"],
    ["@takazudo/bare", "bar"],
  ];
  assert.deepEqual(await rows(), [["local", "@takazudo/foo"], ...third]);
  assert.deepEqual(await rows("bar"), third);
  assert.deepEqual(await rows("@takazudo/shim"), third.slice(0, 1));
  await assert.rejects(plan("--composite", "missing"), /unknown filter/);
  assert.deepEqual(snapshot(root), before);
});
test("generator validates all destinations before editing any wrapper", (t) => {
  for (const part of [
    ".grok",
    ".grok/skills",
    ".grok/skills/l-release",
    ".grok/skills/l-release/SKILL.md",
  ]) {
    for (const dangling of [true, false]) {
      const root = checkout(t),
        path = join(root, part),
        target = join(root, "fixture");
      const stale = join(root, ".claude/skills/l-release/SKILL.md");
      writeFileSync(stale, "stale");
      renameSync(path, dangling ? join(root, "saved") : target);
      symlinkSync(target, path);
      const before = snapshot(root);
      assert.throws(() => check(root, true));
      assert.equal(existsSync(target), !dangling);
      assert.deepEqual(snapshot(root), before);
    }
  }
  const root = checkout(t);
  rmSync(join(root, ".grok"), { recursive: true });
  check(root, true);
  check(root);
});
test("alternate directory names cannot hide YAML registrations", (t) => {
  const root = checkout(t),
    dir = join(root, ".codex/skills/alternate");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "SKILL.md");
  for (const field of [
    "name: l-release",
    "name: 'l-release' # comment",
    '"name": "l-release"',
    "name: 'l-make-release'",
    'name: "l-\\u0072elease"',
  ]) {
    writeFileSync(file, "---\r\ndescription: test\r\n" + field + "\r\n---\r\n");
    assert.throws(() => check(root), /alternate/);
  }
  writeFileSync(file, "---\nname: 'local-other'\n---\nname: l-release\n");
  check(root);
});
test("same-byte replacements during review or lookup stop the whole batch", async (t) => {
  for (const kind of ["link", "replacement", "parent", "before-apply"]) {
    const root = temp(t),
      docs = join(root, "docs"),
      file = join(docs, "package.json");
    mkdirSync(docs);
    const raw = JSON.stringify({ dependencies: { "@takazudo/foo": "1.0.0" } });
    for (const dir of [root, docs]) {
      writeFileSync(join(dir, "package.json"), raw);
      writeFileSync(join(dir, "package-lock.json"), "{}");
    }
    const fixture = join(root, "fixtures");
    mkdirSync(fixture);
    const other = join(fixture, "package.json");
    writeFileSync(other, raw);
    const { digest } = await run(root, [], { get: () => meta });
    function swap() {
      if (kind === "parent") {
        renameSync(docs, join(fixture, "saved"));
        symlinkSync(join(fixture, "saved"), docs);
      } else {
        renameSync(file, join(fixture, "original"));
        if (kind === "link") symlinkSync(other, file);
        else writeFileSync(file, raw);
      }
    }
    if (kind === "before-apply") swap();
    await assert.rejects(
      run(root, ["--apply", digest], {
        get: () => {
          if (kind !== "before-apply") swap();
          return meta;
        },
      }),
    );
    for (const path of [file, join(root, "package.json"), other])
      assert.equal(read(path), raw);
    assert.equal(read(join(root, "package-lock.json")), "{}");
  }
});
test("static wrapper routes preserve resolver filters, dry-run and opaque flag values", async (t) => {
  const root = temp(t);
  writeFileSync(join(root, "package-lock.json"), "{}");
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      dependencies: { "@takazudo/foo": "1.0.0", "@takazudo/bar": "1.0.0" },
    }),
  );
  const before = snapshot(root);
  for (const client of [".claude", ".grok"]) {
    const file = join(client, "skills/l-zudo-bump/SKILL.md");
    const route = read(file).match(/read \[l-zudo-bump\]\(([^)]+)\)/);
    const source = resolve(dirname(file), route[1]);
    assert.equal(source, resolve(".agents/skills/l-zudo-bump/SKILL.md"));
    assert.match(read(source), /resolve-bumps\.mjs/);
    const calls = [];
    const plan = await run(
      root,
      ["@takazudo/foo", "--json", "--dry-run", "--apply", 'one "quoted" value'],
      {
        get: (name) => {
          calls.push(name);
          return meta;
        },
      },
    );
    assert.deepEqual(calls, ["@takazudo/foo"]);
    assert.equal(plan.rows[0].to, "1.2.0");
    assert.deepEqual(snapshot(root), before);
  }
});

test("npm stays the only package manager and both old skill folders are aliases", () => {
  assert.equal(JSON.parse(read("package.json")).packageManager, "npm@11.9.0");
  for (const file of ["pnpm-lock.yaml", "pnpm-workspace.yaml"])
    assert(!existsSync(file), file);
  for (const client of [".agents", ".claude", ".grok"])
    assert.match(
      read(join(client, "skills/l-make-release/SKILL.md")),
      /read \[l-release\][\s\S]*Forward all arguments unchanged/,
    );
});

// Evaluate the conditions in the actual workflow files, not a copy of them.
const flow = (name) => read(".github/workflows/" + name + ".yml");
function branches(name, event) {
  const on = flow(name)
    .split("\non:\n")[1]
    .split(/\n(?=\S)/)[0];
  const block = on.match(
    new RegExp("^  " + event + ":\\n((?:    .*(?:\\n|$))+)", "m"),
  );
  return block?.[1].match(/^    branches: \[(.+)\]/m)[1].split(", ") ?? [];
}
function condition(name, job) {
  const body = flow(name).split("\n  " + job + ":\n")[1];
  const [, text] = body.match(/^    if: >-\n((?:      .*\n)+)/m);
  return (context) =>
    Function(
      ...Object.keys(context),
      "return Boolean(" + text + ")",
    )(...Object.values(context));
}
const repo = { id: 1512335506 };
const successful = { success: () => true, cancelled: () => false };
function publishes({
  main = "m",
  develop = "d",
  base = "main",
  candidate = "1",
  ...change
}) {
  const run = {
    event: "push",
    head_branch: "main",
    head_sha: main,
    workflow_id: 469846376,
    path: ".github/workflows/contract.yml",
    conclusion: "success",
    run_attempt: 1,
    repository: repo,
    head_repository: repo,
    ...change,
  };
  if (!branches("publish-vectors", "workflow_run").includes(run.head_branch))
    return false;
  const context = {
    ...successful,
    // GitHub runs workflow_run on the tip of the default branch.
    github: {
      repository: "Takazudo/zudo-vectors",
      event: { repository: repo, workflow_run: run },
      sha: { main, develop }[base],
      run_attempt: "1",
    },
    needs: { gate: { outputs: { candidate } } },
  };
  return (
    condition("publish-vectors", "gate")(context) &&
    condition("publish-vectors", "prepare")(context)
  );
}
test("PRs to main and develop run every required check", () => {
  for (const name of ["contract", "site"]) {
    for (const branch of ["main", "develop"])
      assert(branches(name, "pull_request").includes(branch), name);
    assert.doesNotMatch(
      flow(name),
      /\bif:|paths:|skip ci|secrets|contents: write|id-token/,
    );
  }
  assert.deepEqual(branches("contract", "push"), ["main"]);
  const contract = flow("contract");
  // Admission and publication accept exactly one job and one artifact here.
  assert.deepEqual(contract.match(/^  \w+:$/gm).slice(-1), ["  contract:"]);
  assert.equal(contract.split("actions/upload-artifact@").length, 2);
  for (const step of [
    "agent-workflows/check.mjs",
    "agent-workflows/contract.test.mjs",
    "npm test",
    "tools/rehearse_release.py",
  ])
    assert.equal(
      contract.split("run: ").filter((s) => s.includes(step)).length,
      1,
    );
});
test("only a successful first main push with a candidate reaches publication", () => {
  assert(publishes({}));
  assert(publishes({ develop: "m" }));
  for (const change of [
    { candidate: "" }, // main push without a new manifest, such as this migration
    { event: "pull_request", head_branch: "claude/migration" },
    { event: "pull_request", head_branch: "develop" },
    { event: "push", head_branch: "develop", head_sha: "d" },
    { event: "pull_request", head_branch: "sync/main" },
    // A sync PR opened directly from main passes the branch filter.
    { event: "pull_request", head_branch: "main" },
    { conclusion: "failure" },
    { conclusion: "cancelled" },
    { run_attempt: 2 },
    { head_sha: "older main" },
    { head_repository: { id: 1 } },
    { path: ".github/workflows/site.yml" },
  ])
    assert(!publishes(change), JSON.stringify(change));
});
test("changing the default branch would stop publication, so main stays default", () => {
  assert(!publishes({ base: "develop" }));
  // Equal tips pass the condition. The release code still requires the main ref.
  assert(publishes({ base: "develop", develop: "m" }));
  assert.match(
    read("tools/vectors_release.py"),
    /GITHUB_REF="refs\/heads\/main",\n\s+GITHUB_EVENT_NAME="workflow_run"/,
  );
  assert.match(read("RELEASE.md"), /Keep main as the default branch/);
});
test("site deployment accepts only the first ordinary main push", () => {
  assert.deepEqual(branches("main-deploy", "push"), ["main"]);
  assert.deepEqual(branches("main-deploy", "pull_request"), []);
  const allowed = (github = {}, event = {}, flag = "true") => {
    const context = {
      ...successful,
      github: {
        repository: "Takazudo/zudo-vectors",
        event_name: "push",
        ref: "refs/heads/main",
        sha: "m",
        run_attempt: "1",
        event: {
          repository: repo,
          after: "m",
          deleted: false,
          forced: false,
          ...event,
        },
        ...github,
      },
      needs: { site: { result: "success" } },
      vars: { VECTORS_SITE_AUTODEPLOY: flag },
    };
    return ["site", "deploy"].every((job) =>
      condition("main-deploy", job)(context),
    );
  };
  assert(allowed());
  assert(!allowed({}, {}, ""));
  for (const change of [
    { ref: "refs/heads/develop" },
    { run_attempt: "2" },
    { sha: "other" },
  ])
    assert(!allowed(change));
  assert(!allowed({}, { forced: true }));
});

test("release selection on real records: site-only, bot, mismatch and published history", (t) => {
  const root = temp(t);
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "fixture",
        GIT_AUTHOR_EMAIL: "fixture@example.invalid",
        GIT_COMMITTER_NAME: "fixture",
        GIT_COMMITTER_EMAIL: "fixture@example.invalid",
      },
    }).trim();
  const commit = (message) => {
    git("add", "-A");
    git("commit", "-qm", message);
    return git("rev-parse", "HEAD");
  };
  const select = (code, env) =>
    execFileSync(
      "python3",
      ["-B", "-c", code + "; print(r.version if r else 'HOLD')"],
      {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          PATH: process.env.PATH,
          PYTHONPATH: resolve("tools"),
          ...env,
        },
      },
    ).trim();
  const target = () => select("import release_spec as s; r = s.target()");
  const rehearsed = (event, baseRef) =>
    select("import rehearse_release as s; r = s.candidate()", {
      GITHUB_EVENT_NAME: event,
      GITHUB_BASE_REF: baseRef,
    });
  const sha = (raw) => createHash("sha256").update(raw).digest("hex");
  for (const path of [
    "contract/releases",
    "contract/release-tag-policy.json",
    "notes",
    "CHANGELOG.md",
  ])
    cpSync(path, join(root, path), { recursive: true });
  git("init", "-q", "-b", "main");
  const base = commit("published history");
  const records = readdirSync("contract/releases").map((name) =>
    JSON.parse(read("contract/releases/" + name)),
  );
  const latest = records.find(
    (r) => !records.some((other) => other.previous === r.version),
  );
  const version = latest.version.replace(/\d+$/, (n) => Number(n) + 1);
  const notes = "notes/" + version + ".md";
  const file = "contract/releases/" + version + ".json";

  mkdirSync(join(root, "site"));
  writeFileSync(join(root, "site/page.css"), "a{}");
  commit("site only");
  assert.equal(target(), "HOLD");
  git("reset", "-q", "--hard", base);

  git("switch", "-qc", "release");
  const text = "## English\nFAIL 8/18\n## 日本語\nFAIL 8/18\n";
  writeFileSync(join(root, notes), text);
  const record = {
    ...latest,
    version,
    previous: latest.version,
    base,
    notes,
    notesSha256: sha(text),
    policy: sha(read("contract/release-tag-policy.json")),
  };
  const write = (value) =>
    writeFileSync(
      join(root, file),
      JSON.stringify(
        Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
        ),
        null,
        2,
      ) + "\n",
    );
  write(record);
  writeFileSync(
    join(root, "CHANGELOG.md"),
    read("CHANGELOG.md").replace(
      "# Changelog\n\n",
      `# Changelog\n\n- [${version}](${notes})\n`,
    ),
  );
  const head = commit("release");
  assert.equal(target(), version);

  for (const change of [
    { policy: "0".repeat(64) },
    { notesSha256: "0".repeat(64) },
    { previous: "9.9.9" },
    { base: "0".repeat(40) },
  ]) {
    git("reset", "-q", "--hard", base);
    git("checkout", "-q", head, "--", ".");
    write({ ...record, ...change });
    commit("mismatch");
    assert.throws(target, JSON.stringify(change));
  }

  // Extra bytes in the release commit are rejected. A later bot commit is never a candidate.
  git("reset", "-q", "--hard", base);
  git("checkout", "-q", head, "--", ".");
  writeFileSync(join(root, "package.json"), "{}");
  commit("bot change inside the release");
  assert.throws(target, /release-only diff/);
  git("reset", "-q", "--hard", head);
  writeFileSync(join(root, "package.json"), "{}");
  commit("bot change after the release commit");
  assert.equal(target(), "HOLD");

  git("switch", "-q", "main");
  git("merge", "-q", "--no-ff", "-m", "owner merge", head);
  assert.equal(target(), version);
  for (const [event, ref] of [
    ["pull_request", "main"],
    ["push", ""],
    ["workflow_run", ""],
    ["push", "develop"],
  ])
    assert.equal(rehearsed(event, ref), version);

  // Contract checks test the merge of a sync PR into a develop that moved on.
  const accepted = git("rev-parse", "HEAD");
  git("switch", "-qc", "develop", base);
  writeFileSync(join(root, "next-round.txt"), "next");
  commit("development after the freeze");
  git("merge", "-q", "--no-ff", "-m", "sync", accepted);
  assert.throws(target, /release-only diff/);
  assert.throws(() => rehearsed("pull_request", "main"), /release-only diff/);
  assert.equal(rehearsed("pull_request", "develop"), "HOLD");
  write({ ...record, policy: "invalid" });
  assert.throws(
    () => rehearsed("pull_request", "develop"),
    /manifest digest policy/,
  );
  git("reset", "-q", "--hard");
  git("switch", "-q", "main");

  writeFileSync(join(root, "later.txt"), "later");
  commit("next main push");
  assert.equal(target(), "HOLD");
});
test("release code stops on stale approval, duplicate CI, partial delivery and unknown registry state", () => {
  execFileSync(
    "python3",
    [
      "-B",
      "tools/test_vectors_release.py",
      "Evidence.test_review_records", // stale or withdrawn approval, moved head
      "Controls.test_changed_admission_after_prepare",
      "Evidence.test_actual_jobs_required", // duplicate, rerun or skipped CI
      "Evidence.test_completed_or_explicitly_skipped", // partial delivery
      "Controls.test_duplicate_before_write",
      "Controls.test_consumed_or_published", // version already on npm
      "Controls.test_registry_poll_only_retries_exact_not_found",
      "Controls.test_registry_poll_delayed_and_bounded",
    ],
    { stdio: "pipe" },
  );
});
