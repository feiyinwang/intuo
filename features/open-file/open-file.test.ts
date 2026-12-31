import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function start(t: TestContext) {
  const other = realpathSync(mkdtempSync(join(tmpdir(), "intuo-other-")));
  const app = await launch({ "Home.md": "- At home\n", "Guide.md": "- Of my notes, see [[README]]\n" });
  t.after(async () => (await app.close(), rmSync(other, { recursive: true, force: true })));
  mkdirSync(join(other, "docs/img"), { recursive: true });
  writeFileSync(join(other, "README.md"), "---\r\ntags: [a]\r\n---\r\nSee [more](docs/more.md)\r\n\r\n- First\r\n- Second\r\n");
  writeFileSync(join(other, "docs/more.md"), "![](img/dot.png)\n");
  writeFileSync(join(other, "docs/img/dot.png"), PNG);
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=Home.md");
  await app.text.waitFor();
  return { app, other, readme: join(other, "README.md") };
}
const openWith = (app: App, ...files: string[]) => app.page.evaluate((detail) => dispatchEvent(new CustomEvent("wanted", { detail })), files);
const titled = (app: App, name: string) => app.page.locator(".page-title", { hasText: name }).waitFor();
const says = (app: App, words: string) => app.page.locator(".notice", { hasText: words }).waitFor();
async function until(right: () => boolean): Promise<void> {
  for (const end = Date.now() + 5000; !right(); await new Promise((resolve) => setTimeout(resolve, 30))) assert.ok(Date.now() < end, "it never came");
}
async function send(app: App, words: string): Promise<void> {
  await app.page.locator(".box .cm-content").click();
  await app.page.keyboard.type(words);
  await app.page.keyboard.press("ControlOrMeta+Enter");
}

test("a file from elsewhere opens, says where it is, and is written where it is", async (t) => {
  const { app, other, readme } = await start(t);
  const before = readFileSync(readme, "utf8");
  await openWith(app, readme);
  await titled(app, "README");
  await app.page.locator(".page-remark", { hasText: other }).waitFor();
  assert.equal(readFileSync(readme, "utf8"), before, "opening changes nothing");
  await send(app, "Third");
  await until(() => readFileSync(readme, "utf8") !== before);
  assert.equal(readFileSync(readme, "utf8"), `${before}- Third\r\n`);
  assert.throws(() => app.read("README.md"), "no copy among the notes");
  await app.page.getByRole("button", { name: "Back", exact: true }).click();
  await titled(app, "Home");
});

test("its links and pictures work, and it is open again after a crash", async (t) => {
  const { app, readme } = await start(t);
  await openWith(app, readme);
  await titled(app, "README");
  await app.lines.filter({ hasText: "See" }).getByText("more").click({ modifiers: ["ControlOrMeta"] });
  await titled(app, "more");
  await app.page.waitForFunction(() => [...document.images].some((one) => one.naturalWidth === 1));
  await app.crash();
  await app.start();
  await titled(app, "README");
  await titled(app, "more");
});

test("words written by another app show when the person comes back", async (t) => {
  const { app, readme } = await start(t);
  await openWith(app, readme);
  await titled(app, "README");
  writeFileSync(readme, `${readFileSync(readme, "utf8")}- From outside\r\n`);
  await app.page.evaluate(() => dispatchEvent(new Event("focus")));
  await app.text.getByText("From outside").waitFor();
});

test("a file of the notes folder opens as the note it is", async (t) => {
  const { app } = await start(t);
  await openWith(app, app.file("Guide.md"));
  await titled(app, "Guide");
  assert.equal(await app.page.locator(".page-remark").count(), 0);
});

test("it is not deleted or shared, search leaves it out, and what can't be opened says so", async (t) => {
  const { app, other, readme } = await start(t);
  await openWith(app, readme);
  await titled(app, "README");
  const run = async (command: string) => {
    await app.page.keyboard.press("ControlOrMeta+p");
    await app.page.keyboard.type(command);
    await app.page.keyboard.press("Enter");
  };
  await run("Delete this note");
  await says(app, "outside your notes folder");
  await run("Share this note");
  await says(app, "can be shared");
  assert.ok(readFileSync(readme));
  await send(app, "Zebra");
  await until(() => readFileSync(readme, "utf8").includes("Zebra"));
  await app.page.keyboard.press("ControlOrMeta+o");
  await app.page.keyboard.type("Zebra");
  await app.page.getByText("New note “Zebra”").waitFor();
  assert.equal(await app.page.locator("dialog, .picker").getByText("README").count(), 0);
  await app.page.keyboard.press("Escape");
  renameSync(join(other, "docs/img/dot.png"), join(other, "dot.png"));
  await openWith(app, join(other, "dot.png"));
  await says(app, "can’t be opened");
  await openWith(app, join(other, "none.md"));
  await says(app, "“none” can’t be opened");
});
