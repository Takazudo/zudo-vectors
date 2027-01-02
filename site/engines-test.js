import { checkStripText } from "./strip-test.js";
import assert from "node:assert/strict";
import * as playwright from "playwright";
import { checkLoading } from "./loading-test.js";
import { checkLocalSwitch, testSwitchObserver } from "./local-switch-test.js";
import { preview } from "./preview.js";
import { checkRouter } from "./router-test.js";
import { checkLogo, checkShell } from "./shell-test.js";
import { checkShowcase } from "./showcase-test.js";
import { checkStability } from "./stability-test.js";
import { checkThemes } from "./theme-test.js";

// The short way through the site that a reader takes, with the pages, dialogs
// and menus where engines have differed before.
async function checkTour(browser, base) {
  for (const prefix of ["", "ja/"])
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      const phone = viewport.width === 390;
      const page = await browser.newPage({
        viewport,
        colorScheme: "light",
        // Only Chromium asks for this. The others allow a copy after a click.
        permissions:
          browser.browserType().name() === "chromium"
            ? ["clipboard-write"]
            : [],
      });
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      const site = base + prefix;
      const menu = page.locator("header .nav a");
      async function arrived(path, content) {
        await page.waitForURL((url) => url.href.startsWith(site + path));
        await page.locator(content).first().waitFor();
        assert.deepEqual(
          await page.evaluate(() => [
            document.documentElement.lang,
            document.documentElement.scrollWidth <= innerWidth,
            document.querySelector("header").getBoundingClientRect().y,
            document.querySelectorAll("main h1").length,
          ]),
          [prefix ? "ja" : "en", true, 0, 1],
          path,
        );
      }

      await page.goto(site);
      await arrived("", ".tile");
      const tile = page.locator(".tile").first();
      await tile.click();
      const styles = page.locator("#quick .choice");
      await styles.first().waitFor();
      assert.equal(await styles.count(), 10);
      await page.locator("#quick .choice[data-style=prism]").click();
      await page.waitForSelector(
        ".choice[data-style=prism][aria-pressed=true]",
      );
      await page.keyboard.press("Escape");
      await page.waitForSelector("#quick", { state: "hidden" });
      assert(await tile.evaluate((el) => el === document.activeElement));

      await menu.nth(0).click();
      await arrived("browse/fine-line/", "#gallery.interactive");
      await page.fill("#search", prefix ? "値札" : "price tag");
      const row = page.locator("#row-label-price-tag");
      await page.waitForFunction(
        () => !document.querySelector("#row-banking-swallow").checkVisibility(),
      );
      await row.click();
      const title = page.locator("#vector-label-price-tag");
      await title.waitFor();
      const icon = page.locator("article", { has: title });
      await icon.locator("[data-act='copy:SVG']").first().click();
      await icon.locator(".export-status", { hasText: "SVG" }).waitFor();
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        icon.locator("[data-act=save]").click(),
      ]);
      assert.equal(file.suggestedFilename(), "label-price-tag-fine-line.svg");
      if (phone) {
        await page.keyboard.press("Escape");
        await title.waitFor({ state: "hidden" });
        assert(await row.evaluate((el) => el === document.activeElement));
      }

      await page.locator("#theme-toggle").click();
      await page.locator("#schemes button[value=dark]").click();
      await page.waitForSelector("html[data-theme=dark]");
      assert.equal(await page.locator("#schemes").isVisible(), false);

      await menu.nth(2).click();
      await arrived("concept/", ".conceptLayout");
      await menu.nth(1).click();
      await arrived("guide/", ".labHead .field");
      await page.selectOption("[data-choice=recipe]", "folded");
      await page.locator("[data-recipe=folded]").waitFor();
      await page.goBack();
      await arrived("concept/", ".conceptLayout");
      await page.goBack();
      await arrived("browse/fine-line/", "#row-label-price-tag.chosen");
      assert(await row.isVisible());

      await page.goto(
        site + "browse/solid/?vector=steam-locomotive#vector-steam-locomotive",
      );
      await arrived("browse/solid/", "#gallery.interactive");
      await page.locator("#vector-steam-locomotive").waitFor();
      assert.equal(await page.locator("#gallery-detail").isVisible(), phone);
      assert.equal(
        await page.locator("html").getAttribute("data-theme"),
        "dark",
      );
      assert.deepEqual(errors, []);
      await page.close();
    }
}

const clock = { now: () => performance.now(), setTimeout, clearTimeout };

async function runCheck(browser, check, base, time = clock) {
  const start = time.now();
  let locale,
    phase = "check",
    since = start;
  let observed = new Map();
  function record(language, scenario, step, request) {
    if (language !== locale) observed = new Map();
    locale = language;
    phase = scenario + "." + step;
    since = time.now();
    if (request) {
      const flags = observed;
      flags.set(scenario, false);
      request.seen.then(() => flags.set(scenario, true));
    }
  }
  function timeout() {
    const now = time.now();
    const flags = [...observed].map(([key, seen]) => key + "=" + seen);
    return Error(
      [
        "Still running after 90 seconds",
        "elapsedMs=" + Math.round(now - start),
        "locale=" + (locale ?? "none"),
        "phase=" + phase,
        "phaseMs=" + Math.round(now - since),
        ...flags,
      ].join(" "),
    );
  }

  // Freeze the phase and settle the race before touching the browser.
  const deadline = Promise.withResolvers();
  const limit = 90000;
  const timer = time.setTimeout(() => deadline.reject(timeout()), limit);
  let passed = false;
  try {
    const work = check(browser, base, record);
    await Promise.race([work, deadline.promise]);
    // A busy event loop can delay the timer past the actual deadline.
    if (time.now() - start >= limit) throw timeout();
    passed = true;
  } finally {
    time.clearTimeout(timer);
    // A rejected or stuck close must not replace or delay a check failure.
    const closing = Promise.resolve().then(() => browser.close());
    if (passed) await closing;
    else void closing.catch(() => {});
  }
}

// Exercise the actual watchdog with no browser, network or wall-clock waits.
export async function testWatchdog() {
  function setup(check, close = () => {}) {
    let now = 0,
      fire,
      closes = 0;
    const timer = {
      now: () => now,
      setTimeout(fn, ms) {
        assert.equal(ms, 90000);
        fire = fn;
        return fn;
      },
      clearTimeout(fn) {
        assert.equal(fn, fire);
        fire = undefined;
      },
    };
    const browser = {
      close() {
        closes++;
        return close();
      },
    };
    const result = runCheck(browser, check, "", timer);
    return {
      result,
      advance(ms) {
        now = ms;
      },
      expire() {
        now = 90000;
        fire();
      },
      cleaned() {
        assert.equal(closes, 1);
        assert.equal(fire, undefined);
      },
    };
  }
  for (const [scenario, step] of [
    ["page", "create"],
    ["held", "seen"],
    ["toolbar", "frame"],
  ]) {
    const pending = Promise.withResolvers();
    const stuck = Promise.withResolvers();
    const run = setup(
      (_, __, record) => {
        record(
          "ja",
          scenario,
          step,
          step === "seen" ? { seen: pending.promise } : undefined,
        );
        return pending.promise;
      },
      () => stuck.promise,
    );
    run.expire();
    await assert.rejects(run.result, (error) => {
      assert(
        error.message.includes(
          "elapsedMs=90000 locale=ja phase=" + scenario + "." + step,
        ),
      );
      if (step === "seen") assert(error.message.includes("held=false"));
      return true;
    });
    run.cleaned();
    stuck.resolve();
  }

  const pixel = Promise.withResolvers(),
    reverse = Promise.withResolvers();
  const late = Promise.withResolvers();
  let mark;
  const race = setup(
    (_, __, record) => {
      mark = record;
      record("en", "pixel", "action", { seen: pixel.promise });
      record("en", "reverse", "action", { seen: reverse.promise });
      return late.promise;
    },
    () => {
      pixel.resolve();
      late.resolve();
      throw Error("close failed");
    },
  );
  reverse.resolve();
  await reverse.promise;
  race.advance(80000);
  mark("en", "reverse", "frame");
  race.expire();
  await assert.rejects(
    race.result,
    /phase=reverse.frame phaseMs=10000 pixel=false reverse=true/,
  );
  await late.promise;
  race.cleaned();

  const early = Promise.withResolvers();
  const success = setup(() => early.promise);
  success.advance(89999);
  early.resolve();
  await success.result;
  success.cleaned();

  // The timer task itself may be queued behind an already-due check.
  const overdue = Promise.withResolvers();
  const delayed = setup(() => overdue.promise);
  delayed.advance(90000);
  overdue.resolve();
  await assert.rejects(delayed.result, /Still running after 90 seconds/);
  delayed.cleaned();

  const failure = Error("original failure");
  const failed = setup(
    async () => {
      throw failure;
    },
    async () => {
      throw Error("secondary");
    },
  );
  await assert.rejects(failed.result, (error) => error === failure);
  failed.cleaned();
}

if (import.meta.main) {
  await testWatchdog();
  await testSwitchObserver();
  const engine = process.argv[2];
  const server = preview([]).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/demo/";
  // checkAuthoring and checkHighlight are missing because they read the
  // clipboard, which only Chromium allows in a test. checkPaint compares pixels
  // with limits measured in Chromium.
  for (const check of [
    checkTour,
    checkStripText,
    checkShell,
    checkLogo,
    checkLocalSwitch,
    checkStability,
    checkRouter,
    checkThemes,
    checkShowcase,
    checkLoading,
  ]) {
    const browser = await playwright[engine].launch();
    const start = performance.now();
    const seconds = () =>
      ((performance.now() - start) / 1000).toFixed(1) + " s";
    try {
      await runCheck(browser, check, base);
      console.log("passed", engine, browser.version(), check.name, seconds());
    } catch (error) {
      // Report every check. The engines run only in CI, where a round is slow.
      process.exitCode = 1;
      console.error("FAILED", engine, check.name, seconds(), error);
    }
  }
  server.close();
}
