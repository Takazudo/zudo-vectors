import assert from "node:assert/strict";

export async function checkOrder(browser, base) {
  const page = await browser.newPage();
  try {
    await page.goto(base + "browse/fine-line/?sort=invalid");
    const sort = page.locator("#sort");
    await sort.waitFor();
    assert.equal(await sort.inputValue(), "");
    assert(!new URL(page.url()).searchParams.has("sort"));
    const rows = page.locator(".results li:not([hidden]) code");
    const original = await rows.allTextContents();
    // Only vary the page's in-memory data. The initial cohort is all ties.
    await page.evaluate(() => {
      const [a, b, c] = window.r04.subjects;
      for (const row of window.r04.subjects)
        row.createdDate = row.updatedDate = null;
      a.createdDate = c.createdDate = "2000-02-29";
      b.createdDate = "1999-01-01";
      a.updatedDate = "2020-03-01";
      b.updatedDate = c.updatedDate = "2021-05-01";
    });
    for (const [mode, indices] of [
      ["created-asc", [1, 0, 2]],
      ["created-desc", [0, 2, 1]],
      ["updated-asc", [0, 1, 2]],
      ["updated-desc", [1, 2, 0]],
      ["", [0, 1, 2]],
    ]) {
      await sort.selectOption(mode);
      assert.deepEqual(await rows.allTextContents(), [
        ...indices.map((i) => original[i]),
        ...original.slice(3),
      ]);
      assert.equal(new URL(page.url()).searchParams.get("sort"), mode || null);
    }
    await sort.selectOption("created-asc");
    await page.selectOption("#category", "stickers");
    await page.fill("#search", "cta");
    assert.deepEqual((await rows.allTextContents()).slice(0, 2), [
      "cta-outlined",
      "cta-pill",
    ]);
    await page.selectOption("#family-filter", "rounded");
    await page.waitForSelector("main[data-family=rounded]");
    await page.click("#locale");
    await page.click('[data-locale="ja"]');
    await page.waitForSelector('html[lang="ja"] #gallery.interactive');
    assert.equal(await sort.inputValue(), "created-asc");
    assert.equal(await page.inputValue("#category"), "stickers");
    assert.equal(await page.inputValue("#search"), "cta");
    assert.equal(await page.inputValue("#family-filter"), "rounded");
    await page.fill("#search", "no-such-result-999");
    await page.click("#clear");
    assert.equal(await sort.inputValue(), "created-asc");
    assert.equal(await rows.count(), original.length);
  } finally {
    await page.close();
  }
}
