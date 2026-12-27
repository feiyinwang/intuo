import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type App, launch } from "../../tools/page.ts";
import { addDays, dayName } from "./dates.ts";

const today = new Date();
const name = dayName(today);
const yesterday = dayName(addDays(today, -1));
let app: App;
before(async () => {
  app = await launch({ [`Archive/2026/${name}.md`]: "- from the archive", "Other.md": "other", [`${yesterday}.md`]: "- before" });
});
after(() => app.close());

const title = () => app.page.locator(".pane.active .page-title").innerText();

test("today opens the day's note from the folder it is in", async () => {
  await app.start("/?note=Other.md");
  await app.text.waitFor();
  await app.page.keyboard.press("ControlOrMeta+t");
  await app.page.getByText("from the archive").waitFor();
  assert.equal(await title(), name);
});

test("the calendar marks days with notes and opens the one you click", async () => {
  await app.page.keyboard.press("ControlOrMeta+]");
  await app.page.locator(`.calendar-day[aria-current="date"]`).waitFor();
  assert.equal(await app.page.locator(`.calendar-day[aria-current="date"]`).innerText(), `${today.getDate()}`);
  const label = (date: Date) => app.page.evaluate((time) => new Date(time).toLocaleDateString(undefined, { dateStyle: "full" }), date.getTime());
  await app.page.getByRole("button", { name: `${await label(addDays(today, -1))}, has a note` }).click();
  await app.page.getByText("before").waitFor();
  assert.equal(await title(), yesterday);
});

test("the button that closes the calendar stays on the page", async () => {
  const place = async (part: string) => (await app.page.locator(part).boundingBox())!;
  const [button, pane] = [await place('[aria-label^="Side panel"]'), await place(".pane")];
  assert.ok(button.x > pane.x + pane.width - 60 && button.x + button.width < pane.x + pane.width);
});

test("a click with ⌘ opens the day beside, and an empty day makes no file until you write", async () => {
  const free = addDays(today, -today.getDate() - 3);
  await app.page.getByRole("button", { name: "Month before" }).click();
  const label = await app.page.evaluate((time) => new Date(time).toLocaleDateString(undefined, { dateStyle: "full" }), free.getTime());
  await app.page.getByRole("button", { name: label }).click({ modifiers: ["ControlOrMeta"] });
  await app.page.locator(".pane").nth(1).waitFor();
  await app.page.waitForFunction((name) => document.querySelector(".pane.active .page-title")?.textContent === name, dayName(free));
  await app.page.waitForTimeout(600);
  assert.throws(() => app.read(`${dayName(free)}.md`));
  await app.page.keyboard.type("first word");
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.press("Enter");
  await app.page.waitForTimeout(700);
  assert.equal(app.read(`${dayName(free)}.md`), "- first word");
});
