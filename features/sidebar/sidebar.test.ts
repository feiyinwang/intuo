import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "../../tools/page.ts";

test("the sidebar starts with Intuo, and its small icons search and open today", async (t) => {
  const app = await launch({ "One.md": "- an idea\n" });
  t.after(() => app.close());
  const { page } = app;
  page.setDefaultTimeout(5000);
  await app.start("/?note=One.md");
  await page.getByRole("button", { name: "Sidebar", exact: true }).click();
  const head = page.locator(".sidebar-head");
  assert.equal(await head.innerText(), "Intuo");
  assert.equal(await page.getByRole("button", { name: "Search", exact: true }).count(), 1, "one search in sight");
  await head.getByRole("button", { name: "Today", exact: true }).hover();
  await page.getByRole("tooltip").filter({ hasText: /^Today\s*(⌘|Ctrl ?)T$/ }).waitFor();
  await page.locator(".sidebar-row[aria-current]", { hasText: "One" }).waitFor();
  await head.getByRole("button", { name: "Today", exact: true }).click();
  await page.locator(".page-title", { hasText: String(new Date().getFullYear()) }).waitFor();
  await head.getByRole("button", { name: "Search", exact: true }).click();
  await page.locator(".picker-shade").waitFor();
});
