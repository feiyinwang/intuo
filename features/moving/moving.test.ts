import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

async function open(t: TestContext): Promise<App> {
  const app = await launch({ "Trip.md": "sea", "a.md": "to [[Trip]]", ".trash/x.txt": "" });
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=Trip.md&note=a.md");
  await app.text.nth(1).waitFor();
  return app;
}
const titled = (app: App, name: string) => app.page.locator(".page-title", { hasText: name }).waitFor();

test("a click on the title renames the note and its links, and Undo turns it back", async (t) => {
  const app = await open(t);
  await app.text.first().click();
  await app.page.keyboard.press("ControlOrMeta+End");
  await app.page.keyboard.type(" and sun");
  await app.page.locator(".page-title", { hasText: "Trip" }).click({ position: { x: 5, y: 20 } });
  await app.page.keyboard.type("Journey");
  await app.page.locator(".title-hint", { hasText: "Links to it change too" }).waitFor();
  await app.page.keyboard.press("Enter");
  await app.page.locator(".notice", { hasText: "Renamed to “Journey”" }).waitFor();
  await titled(app, "Journey");
  assert.equal(app.read("Journey.md"), "sea and sun");
  assert.equal(app.read("a.md"), "to [[Journey]]");
  assert.throws(() => app.read("Trip.md"));
  await app.page.locator(".wiki", { hasText: "Journey" }).waitFor();
  await app.page.getByRole("button", { name: "Undo" }).click();
  await titled(app, "Trip");
  assert.equal(app.read("a.md"), "to [[Trip]]");
});

test("a title keeps its name on Escape, on a click elsewhere, and when another note has the new one", async (t) => {
  const app = await open(t);
  const title = app.page.locator(".page-title").first();
  const edit = () => title.click({ position: { x: 5, y: 20 } });
  await edit();
  await app.page.keyboard.type("Sea");
  await app.page.keyboard.press("ControlOrMeta+z");
  await app.page.keyboard.press("Escape");
  assert.equal(await title.innerText(), "Trip");
  await edit();
  await app.page.keyboard.type("Sea");
  await app.text.first().click();
  assert.equal(await title.innerText(), "Trip");
  await edit();
  await app.page.keyboard.type("a");
  await app.page.locator(".title-hint", { hasText: "“a” exists already" }).waitFor();
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.press("ControlOrMeta+a");
  await app.page.keyboard.press("Backspace");
  await app.page.locator(".title-hint", { hasText: "needs a name" }).waitFor();
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.press("Escape");
  assert.equal(await app.page.locator(".title-hint").count(), 0);
  assert.equal(app.read("Trip.md"), "sea");
  assert.equal(app.read("a.md"), "to [[Trip]]");
});

test("a deleted note leaves its pane and comes back with Undo", async (t) => {
  const app = await open(t);
  await app.text.first().click();
  await app.page.keyboard.press("ControlOrMeta+p");
  await app.page.keyboard.type("delete this");
  await app.page.keyboard.press("Enter");
  await app.page.locator(".notice", { hasText: "deleted" }).waitFor();
  assert.deepEqual(await app.page.locator(".pane-title").allInnerTexts(), ["a"]);
  assert.equal(app.read(".trash/Trip.md"), "sea");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await titled(app, "Trip");
  assert.equal(app.read("Trip.md"), "sea");
});
