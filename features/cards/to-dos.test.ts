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

test("[] and a space makes a to-do, in the box and in a card", async (t) => {
  const app = await open(t, "- Trip\n  - tent\n");
  await app.page.keyboard.type("[] Milk");
  await press(app, "Enter");
  await app.page.keyboard.type("Bread");
  await press(app, "ControlOrMeta+Enter");
  await saved(app, "- Trip\n  - tent\n- [ ] Milk\n- [ ] Bread\n");
  await app.cards.filter({ hasText: "Trip" }).click();
  await app.lines.filter({ hasText: "tent" }).click();
  await press(app, "End", "Enter");
  await app.page.keyboard.type("[] map");
  await saved(app, "- Trip\n  - tent\n  - [ ] map\n- [ ] Milk\n- [ ] Bread\n");
});

test("⌘L makes the line with the cursor a to-do, in the box or in the open card", async (t) => {
  const app = await open(t, "- Trip\n  - tent\n");
  await app.page.locator(".box .cm-content").click();
  await press(app, "ControlOrMeta+l");
  await app.page.keyboard.type("Milk");
  await press(app, "ControlOrMeta+Enter");
  await saved(app, "- Trip\n  - tent\n- [ ] Milk\n");
  await app.cards.filter({ hasText: "Trip" }).click();
  await app.lines.filter({ hasText: "tent" }).click();
  await press(app, "ControlOrMeta+l");
  await press(app, "End");
  await app.page.keyboard.type("!");
  await saved(app, "- Trip\n  - [ ] tent!\n- [ ] Milk\n");
});

