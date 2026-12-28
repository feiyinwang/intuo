import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "../../tools/page.ts";

test("the notice is in the middle of the page, right above the box, also when the sidebar or the box changes", async (t) => {
  const app = await launch({ "a.md": "- One\n- Two\n" });
  t.after(() => app.close());
  const { page } = app;
  page.setDefaultTimeout(5000);
  await app.start("/?note=a.md");
  /** How far the notice is from the middle of the page, and from the box. */
  const place = () =>
    page.evaluate(() => {
      const [notice, pane, box] = [".notice", ".pane", ".box"].map((name) => document.querySelector(name)!.getBoundingClientRect());
      return [Math.round(notice!.left + notice!.right - pane!.left - pane!.right), Math.round(box!.top - notice!.bottom)];
    });
  await app.cards.filter({ hasText: "One" }).hover();
  await app.cards.filter({ hasText: "One" }).getByRole("button", { name: "Delete" }).click();
  await page.locator(".notice").waitFor();
  assert.deepEqual(await place(), [0, 12]);
  await page.keyboard.press("ControlOrMeta+[");
  await page.waitForTimeout(100);
  assert.deepEqual(await place(), [0, 12]);
  await page.locator(".box .cm-content").click();
  for (const key of ["a", "Shift+Enter", "b"]) await page.keyboard.press(key);
  await page.waitForTimeout(100);
  assert.deepEqual(await place(), [0, 12]);
  await page.getByRole("button", { name: "Undo" }).click();
  await app.cards.filter({ hasText: "One" }).waitFor();
});
