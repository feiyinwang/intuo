import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "../../tools/page.ts";

test("⌘F finds words inside cards, and Escape folds them again", async (t) => {
  const app = await launch({ "a.md": "- one\n\t- needle\n- two" });
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=a.md");
  await app.page.locator(".card").first().waitFor();
  await app.page.keyboard.press("ControlOrMeta+f");
  await app.page.keyboard.type("needle");
  await app.page.keyboard.press("Enter");
  await app.page.locator(".cm-searchMatch-selected", { hasText: "needle" }).waitFor();
  await app.page.keyboard.press("Escape");
  await app.page.locator(".card").first().waitFor();
  assert.equal(await app.page.locator(".cm-search").count(), 0);
});
