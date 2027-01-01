import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

async function open(t: TestContext, text: string): Promise<App> {
  const app = await launch({ "a.md": text });
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=a.md");
  await app.page.locator(".box").waitFor();
  return app;
}
const saved = async (app: App, text: string) => {
  for (let tries = 0; app.read("a.md") !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), text);
};
const press = async (app: App, ...keys: string[]) => {
  for (const key of keys) await app.page.keyboard.press(key);
};

test("a to-do on a closed card has a box, and ticking it leaves the card closed", async (t) => {
  const app = await open(t, "- [ ] Milk ^milk1\n- Trip\n  - [ ] map\n  - tent\n");
  const box = (card: string) => app.cards.filter({ hasText: card }).getByRole("checkbox");
  await box("Milk").click();
  await box("Trip").click();
  await saved(app, "- [x] Milk ^milk1\n- Trip\n  - [x] map\n  - tent\n");
  assert.ok(await box("Milk").isChecked());
  assert.equal(await app.page.locator(".open-card").count(), 0);
  await box("Milk").click();
  await saved(app, "- [ ] Milk ^milk1\n- Trip\n  - [x] map\n  - tent\n");
});

test("an open card that is a to-do has its box too", async (t) => {
  const app = await open(t, "- [ ] Milk\n- Bread\n");
  await app.cards.filter({ hasText: "Milk" }).click();
  await app.lines.getByRole("checkbox").click();
  await saved(app, "- [x] Milk\n- Bread\n");
});

