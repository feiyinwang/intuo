import assert from "node:assert/strict";
import { existsSync, renameSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

async function started(t: TestContext): Promise<{ app: App; folder: string; away: string }> {
  const app = await launch({ "a.md": "- One\n", "b.md": "- Other\n" });
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=a.md");
  await app.cards.first().waitFor();
  const folder = app.file(".");
  return { app, folder, away: `${folder}-away` };
}

test("while the notes folder is away a page says so, no new folder is made, and the words are saved once it is back", async (t) => {
  const { app, folder, away } = await started(t);
  const { page } = app;
  await page.locator(".box .cm-content").click();
  await page.keyboard.type("typed meanwhile");
  renameSync(folder, away);
  await page.keyboard.press("ControlOrMeta+Enter");
  const screen = page.getByRole("alert");
  await screen.getByText("Your notes folder is missing").waitFor();
  assert.match(await screen.innerText(), new RegExp(folder));
  await page.waitForTimeout(1200);
  assert.ok(!existsSync(folder), "no new folder");

  renameSync(away, folder);
  await screen.waitFor({ state: "detached" });
  await page.waitForTimeout(1500);
  assert.equal(app.read("a.md"), "- One\n- typed meanwhile\n");
  assert.equal(app.read("b.md"), "- Other\n");
  await page.keyboard.type("on");
  assert.equal((await page.locator(".box .cm-content").innerText()).trim(), "on");
});

test("coming back to the window is enough to hear of it", async (t) => {
  const { app, folder, away } = await started(t);
  renameSync(folder, away);
  await app.page.evaluate(() => dispatchEvent(new Event("focus")));
  await app.page.getByRole("alert").waitFor();
});

test("a start without the folder shows the same page", async (t) => {
  const { app } = await started(t);
  await app.page.addInitScript("window.missingFolder = '/Users/someone/Notes'");
  await app.start();
  await app.page.getByRole("alert").getByText("~/Notes").waitFor();
  assert.equal(await app.cards.count(), 0);
});
