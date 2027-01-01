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
  assert.equal(await app.page.getByRole("search").count(), 0);
});

test("the find bar tells capitals apart, and replaces all", async (t) => {
  const app = await launch({ "a.md": "Needle, needle and needle" });
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=a.md");
  await app.page.locator(".cm-content", { hasText: "Needle" }).click();
  await app.page.keyboard.press("ControlOrMeta+f");
  await app.page.keyboard.type("needle");
  const found = app.page.locator(".cm-searchMatch");
  await app.page.waitForFunction(() => document.querySelectorAll(".cm-searchMatch").length === 3);
  await app.page.getByLabel("Match case").check();
  await app.page.waitForFunction(() => document.querySelectorAll(".cm-searchMatch").length === 2);
  await app.page.getByLabel("Replace with").fill("pin");
  await app.page.getByRole("button", { name: "Replace all" }).click();
  await app.page.locator(".cm-content", { hasText: "Needle, pin and pin" }).waitFor();
  assert.equal(await found.count(), 0);
  await app.page.getByRole("button", { name: "Close" }).click();
  assert.equal(await app.page.getByRole("search").count(), 0);
});
