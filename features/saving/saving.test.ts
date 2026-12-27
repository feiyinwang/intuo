import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

const saved = async (app: App, text: string) => {
  for (let tries = 0; app.read("a.md") !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), text);
};

async function open(t: TestContext, text: string): Promise<App> {
  const app = await launch({ "a.md": text });
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.text.click();
  await app.page.keyboard.press("ControlOrMeta+End");
  return app;
}

test("typing is saved on its own", async (t) => {
  const app = await open(t, "one");
  await app.page.keyboard.type(" two 想法");
  await saved(app, "one two 想法");
});

test("words typed right before a crash are there afterwards", async (t) => {
  const app = await open(t, "one");
  await app.page.keyboard.type(" two");
  await app.page.waitForTimeout(120);
  assert.equal(app.read("a.md"), "one", "not written to the note yet");
  await app.crash();
  assert.equal(app.read("a.md"), "one two");
});

test("another app's change appears while typing goes on", async (t) => {
  const app = await open(t, "one\n\nlast");
  await app.page.keyboard.type(" mine");
  const outside = app.writeOutside("a.md", "one\noutside\n\nlast");
  await app.page.keyboard.type(" more");
  await outside;
  await saved(app, "one\noutside\n\nlast mine more");
  assert.deepEqual(await app.lines.allInnerTexts(), ["one", "outside", "\n", "last mine more"]);
});
