import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type App, launch } from "../../tools/page.ts";

let app: App;
before(async () => void (app = await launch({ "One.md": "one words", "Two.md": "two words", "Folder/Three.md": "a needle here" })));
after(() => app.close());

const titles = () => app.page.locator(".page-title").allInnerTexts();
const search = async (text: string, key: string) => {
  await app.page.keyboard.press("ControlOrMeta+o");
  await app.page.keyboard.type(text);
  await app.page.locator(".picker-row").first().filter({ hasText: new RegExp(text, "i") }).waitFor();
  await app.page.keyboard.press(key);
};

test("search finds words inside notes and opens them here or beside", async () => {
  await app.start("/?note=One.md");
  await app.text.waitFor();
  await search("needle", "Enter");
  await app.page.locator(".page-title", { hasText: "Three" }).waitFor();
  await search("Two", "ControlOrMeta+Enter");
  await app.page.locator(".page-title", { hasText: "Two" }).waitFor();
  assert.deepEqual(await titles(), ["Three", "Two"]);
});

test("back returns, and undo still works there", async () => {
  await app.page.keyboard.press("ControlOrMeta+w");
  assert.deepEqual(await titles(), ["Three"]);
  await app.text.click();
  await app.page.keyboard.press("ControlOrMeta+End");
  await app.page.keyboard.type(" extra");
  await search("One", "Enter");
  await app.page.locator(".page-title", { hasText: "One" }).waitFor();
  await app.page.getByRole("button", { name: "Back" }).click();
  await app.page.locator(".page-title", { hasText: "Three" }).waitFor();
  assert.equal(await app.lines.innerText(), "a needle here extra");
  await app.page.keyboard.press("ControlOrMeta+z");
  assert.equal(await app.lines.innerText(), "a needle here");
});

test("two panes on one note show the same text", async () => {
  await app.start("/?note=One.md&note=One.md");
  await app.text.nth(1).click();
  await app.page.keyboard.press("ControlOrMeta+End");
  await app.page.keyboard.type("!");
  assert.deepEqual(await app.lines.allInnerTexts(), ["one words!", "one words!"]);
});

test("everything fits a phone", async () => {
  await app.page.setViewportSize({ width: 375, height: 700 });
  await app.start("/?note=One.md");
  await app.text.waitFor();
  for (const name of ["Sidebar ⌘\\", "Search ⌘O", "Side panel ⌘]"]) assert.ok(await app.page.getByRole("button", { name }).isVisible(), name);
  await app.page.getByRole("button", { name: "Side panel ⌘]" }).click();
  await app.page.getByRole("button", { name: "Month before" }).waitFor();
  assert.ok(await app.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test("without a keyboard the list of commands has a button", async () => {
  await app.start("/?note=One.md");
  const phone = await app.browser.newPage({ viewport: { width: 375, height: 700 }, isMobile: true, hasTouch: true });
  await phone.goto(app.page.url());
  await phone.getByRole("button", { name: "Sidebar ⌘\\" }).tap();
  await phone.getByRole("button", { name: "All commands" }).tap();
  await phone.getByText("Rename this note").waitFor();
});
