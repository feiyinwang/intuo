import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "../../tools/page.ts";

test("the Today row shows the shortcut that opens today", async (t) => {
  const app = await launch({ "One.md": "- an idea\n" });
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=One.md");
  await app.page.getByRole("button", { name: "Sidebar", exact: true }).click();
  const shown = await app.page.locator(".sidebar-row", { hasText: "Today" }).locator("kbd").innerText();
  assert.match(shown, /^(⌘|Ctrl ?)T$/);
  await app.page.locator(".sidebar-row[aria-current]", { hasText: "One" }).waitFor();
  await app.page.keyboard.press("ControlOrMeta+t");
  await app.page.locator(".sidebar-row[aria-current]", { hasText: "One" }).waitFor({ state: "detached" });
  await app.page.locator(".page-title", { hasText: String(new Date().getFullYear()) }).waitFor();
});
