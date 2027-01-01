import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

async function open(t: TestContext, text: string, card = ""): Promise<App> {
  const app = await launch({ "a.md": text });
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=a.md");
  await app.page.locator(".box").waitFor();
  if (card) await app.cards.filter({ hasText: card }).first().click({ position: { x: 150, y: 90 } });
  return app;
}
const saved = async (app: App, text: string) => {
  for (let tries = 0; app.read("a.md") !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), text);
};
const line = (app: App, words: string) => app.lines.filter({ hasText: words });
const chip = (app: App) => app.page.locator(".line-chip:visible");
const menu = async (app: App, words: string) => {
  await line(app, words).hover();
  await chip(app).click();
  return app.page.getByRole("menu");
};
const choose = async (app: App, words: string, item: string) => (await menu(app, words)).getByRole(/^(Text|Heading|Bullets|Numbers|To-do|Quote)/.test(item) ? "menuitemradio" : "menuitem", { name: item, exact: true }).click();
const off = async (app: App, words: string) => {
  const names = await (await menu(app, words)).locator("button:disabled").evaluateAll((all) => all.map((one) => one.ariaLabel));
  await app.page.keyboard.press("Escape");
  return names;
};
/** Takes a line by its chip to the upper or lower half of another, and so many pixels to the side. */
const drag = async (app: App, words: string, onto: string, part: "upper" | "lower", side = 0, drop = true) => {
  await line(app, words).hover();
  const from = (await chip(app).boundingBox())!;
  const to = (await line(app, onto).boundingBox())!;
  const [x, y] = [from.x + 14, from.y + 14];
  await app.page.mouse.move(x, y);
  await app.page.mouse.down();
  await app.page.mouse.move(x + side, to.y + to.height * (part === "upper" ? 0.2 : 0.8), { steps: 4 });
  if (drop) await app.page.mouse.up();
};

const LIST = "- Trip\n\t- train\n\t- tent\n\t- food\n- Other\n";

test("a chip shows beside the line under the pointer, until you type", async (t) => {
  const app = await open(t, LIST);
  await app.cards.first().hover();
  assert.equal(await chip(app).count(), 0, "a closed card has buttons of its own");
  await app.cards.first().click();
  await line(app, "tent").hover();
  const [own, words] = [(await chip(app).boundingBox())!, (await line(app, "tent").boundingBox())!];
  assert.ok(Math.abs(own.y + own.height / 2 - words.y - words.height / 2) < 2, "level with the words");
  await line(app, "tent").click();
  await app.page.keyboard.type("x");
  await chip(app).waitFor({ state: "detached" });
});

test("a line dragged by its chip lands where the drop line is, and Escape lets go", async (t) => {
  const app = await open(t, LIST, "Trip");
  await drag(app, "food", "train", "upper", 0, false);
  await app.page.locator(".drop-line:visible").waitFor();
  await app.page.keyboard.press("Escape");
  await app.page.mouse.up();
  assert.equal(await app.page.locator(".line-held").count(), 0);
  assert.ok(await app.page.locator(".open-card").count(), "the card stays open");
  await drag(app, "food", "Trip", "upper");
  await saved(app, "- Trip\n\t- food\n\t- train\n\t- tent\n- Other\n");
  await app.page.keyboard.press("ControlOrMeta+z");
  await saved(app, LIST);
});

test("to the side a dragged line goes in or out, with what is inside it, and never out of the card", async (t) => {
  const app = await open(t, "- Trip\n\t- train\n\t- tent\n\t\t- poles\n\t- food\n- Other\n", "Trip");
  await app.page.locator(".inner-row .card").click();
  await drag(app, "tent", "train", "lower", 40);
  await saved(app, "- Trip\n\t- train\n\t\t- tent\n\t\t\t- poles\n\t- food\n- Other\n");
  await drag(app, "tent", "food", "lower", -50);
  await saved(app, "- Trip\n\t- train\n\t- food\n\t- tent\n\t\t- poles\n- Other\n");
  assert.equal(await app.lines.count(), 5);
});

test("an open card with a small closed one inside keeps both when its last line moves", async (t) => {
  const app = await open(t, "- Trip\n\t- train\n\t- tent\n\t\t- poles\n\t- food\n- Other\n", "Trip");
  await drag(app, "food", "Trip", "lower");
  await saved(app, "- Trip\n\t- food\n\t- train\n\t- tent\n\t\t- poles\n- Other\n");
  assert.equal(await app.page.locator(".inner-row .card").count(), 1);
  await line(app, "train").click();
  await app.page.keyboard.press("End");
  await app.page.keyboard.type("!");
  await saved(app, "- Trip\n\t- food\n\t- train!\n\t- tent\n\t\t- poles\n- Other\n");
});

test("the menu opens when the pointer rests on the chip, goes when it leaves, and leaves the keys where they are", async (t) => {
  const app = await open(t, LIST, "Trip");
  const list = app.page.getByRole("menu");
  await line(app, "train").click();
  await app.page.keyboard.press("End");
  await line(app, "food").hover();
  await chip(app).hover();
  await list.waitFor();
  await app.page.waitForTimeout(400);
  assert.equal(await app.page.locator(".tip").count(), 0, "no words on top of the menu");
  await list.getByRole("menuitem", { name: "Copy" }).hover();
  await app.page.waitForTimeout(400);
  assert.ok(await list.isVisible(), "there is time to cross over");
  await line(app, "Trip").hover();
  await list.waitFor({ state: "detached" });
  await line(app, "food").hover();
  await chip(app).hover();
  await list.waitFor();
  await app.page.keyboard.type("!");
  await saved(app, LIST.replace("train", "train!"));
  await list.waitFor({ state: "detached" });
  await line(app, "food").hover();
  await chip(app).hover();
  await list.waitFor();
  await app.page.keyboard.press("Escape");
  await list.waitFor({ state: "detached" });
  assert.ok(await app.page.locator(".open-card").count(), "Escape only closed the menu");
  const { x, y } = (await chip(app).boundingBox())!;
  await app.page.mouse.move(x + 8, y + 8);
  await app.page.waitForTimeout(400);
  assert.equal(await list.count(), 0, "closed stays closed until the pointer comes back");
  await line(app, "food").hover();
  await chip(app).hover();
  await list.waitFor();
  await chip(app).click();
  await line(app, "Trip").hover();
  await app.page.waitForTimeout(400);
  assert.ok(await list.isVisible(), "a click keeps it");
  assert.equal(await app.page.evaluate(() => document.activeElement?.ariaLabel), "Bullets", "and gives the keys to what the line is now");
  await app.page.keyboard.press("Escape");
});

test("a line can be dragged while its menu is open", async (t) => {
  const app = await open(t, LIST, "Trip");
  await line(app, "food").hover();
  await chip(app).hover();
  await app.page.getByRole("menu").waitFor();
  const [from, to] = [(await chip(app).boundingBox())!, (await line(app, "train").boundingBox())!];
  await app.page.mouse.down();
  await app.page.mouse.move(from.x + 14, to.y + 4, { steps: 4 });
  assert.equal(await app.page.getByRole("menu").count(), 0);
  await app.page.mouse.up();
  await saved(app, "- Trip\n\t- food\n\t- train\n\t- tent\n- Other\n");
});

test("a line changes its kind, and what would cut the card in two is off", async (t) => {
  const app = await open(t, `${LIST}\n1. One\n2. Two\n3. Three\n`, "Trip");
  await choose(app, "tent", "To-do");
  await saved(app, `${LIST.replace("- tent", "- [ ] tent")}\n1. One\n2. Two\n3. Three\n`);
  await choose(app, "tent", "Heading 2");
  await saved(app, `${LIST.replace("- tent", "- ## tent")}\n1. One\n2. Two\n3. Three\n`);
  await choose(app, "tent", "Bullets");
  await saved(app, `${LIST}\n1. One\n2. Two\n3. Three\n`);
  assert.deepEqual(await off(app, "tent"), ["Quote"]);
  await choose(app, "tent", "Text");
  await saved(app, `${LIST.replace("- tent", "tent")}\n1. One\n2. Two\n3. Three\n`);
  await choose(app, "tent", "Bullets");
  await app.page.getByRole("button", { name: "Close", exact: true }).click();
  await app.cards.filter({ hasText: "One" }).click();
  await choose(app, "Two", "Text");
  await saved(app, `${LIST}\n1. One\n   Two\n2. Three\n`);
  await app.page.keyboard.press("ControlOrMeta+z");
  await choose(app, "Two", "To-do");
  await saved(app, `${LIST}\n1. One\n2. [ ] Two\n3. Three\n`);
  assert.ok((await off(app, "Three")).includes("Bullets"));
});

test("the title of an open card stays one, and is deleted with its card", async (t) => {
  const app = await open(t, "## Trip\n\nwords\n\n## Other\n\nmore\n", "Trip");
  const list = await menu(app, "Trip");
  const names = await list.getByRole("menuitem").evaluateAll((all) => all.map((one) => one.textContent));
  assert.deepEqual(names, ["Add a line below", "Copy", "Delete card"]);
  assert.ok(await list.getByRole("menuitemradio", { name: "Heading 1" }).isDisabled());
  assert.ok(await list.getByRole("menuitemradio", { name: "Text" }).isDisabled());
  await list.getByRole("menuitem", { name: "Delete card" }).click();
  await saved(app, "## Other\n\nmore\n");
});

test("numbers count on after a line moved, came or went", async (t) => {
  const app = await open(t, "1. One\n2. Two\n3. Three\n", "One");
  await drag(app, "Three", "One", "upper");
  await saved(app, "1. Three\n2. One\n3. Two\n");
  await choose(app, "One", "Delete");
  await saved(app, "1. Three\n2. Two\n");
  await choose(app, "Three", "Add a line below");
  await app.page.keyboard.type("New");
  await saved(app, "1. Three\n2. New\n3. Two\n");
});

test("deleting takes what is inside along, says so, and is one step to undo", async (t) => {
  const text = "- Trip\n\t- train\n\t- tent\n\t\t- poles\n\t\t- gas\n- Other\n";
  const app = await open(t, text, "Trip");
  await app.page.locator(".inner-row .card").click();
  await choose(app, "tent", "Delete");
  await saved(app, "- Trip\n\t- train\n- Other\n");
  await app.page.getByText("Deleted tent and the 2 lines inside").waitFor();
  await app.page.getByRole("button", { name: "Undo" }).click();
  await saved(app, text);
});

test("a line that is linked to keeps its name, and its copy has none", async (t) => {
  const app = await open(t, "- Trip\n\t- tent ^tent1\n- Other\n", "Trip");
  await choose(app, "tent", "Duplicate");
  await saved(app, "- Trip\n\t- tent ^tent1\n\t- tent\n- Other\n");
});

test("a page of plain words has the chip too, and code moves as one and keeps its words", async (t) => {
  const text = "One\n\n```\n- a\n# b\n```\n\nTwo\n";
  const app = await open(t, text);
  await line(app, "# b").click();
  await app.page.keyboard.press("ControlOrMeta+l");
  const list = await menu(app, "# b");
  assert.equal(await list.getByRole("menuitemradio").count(), 0);
  await list.getByRole("menuitem", { name: "Move down" }).click();
  await saved(app, "One\n\nTwo\n\n```\n- a\n# b\n```\n");
});

test("a heading takes what is under it along, among headings of its size", async (t) => {
  const app = await open(t, "# Trip\n\nwords\n\n### One\n\na\n\n### Two\n\nb\n\n# Other\n\nmore\n", "Trip");
  await app.page.locator(".inner-row .card").filter({ hasText: "Two" }).click();
  await choose(app, "Two", "Move up");
  await saved(app, "# Trip\n\nwords\n\n### Two\n\nb\n\n### One\n\na\n\n# Other\n\nmore\n");
});

test("when the note changes elsewhere, the menu closes and a held line is let go", async (t) => {
  const app = await open(t, LIST, "Trip");
  const list = await menu(app, "tent");
  await app.writeOutside("a.md", LIST.replace("train", "bus"));
  await list.waitFor({ state: "detached" });
  await drag(app, "food", "bus", "upper", 0, false);
  await app.writeOutside("a.md", LIST.replace("train", "car"));
  await app.page.locator(".line-held").waitFor({ state: "detached" });
  await app.page.mouse.up();
  await line(app, "car").waitFor();
  assert.equal(app.read("a.md"), LIST.replace("train", "car"));
});

test("without a pointer a command opens the menu, and a tap shows the chip, also on a phone", async (t) => {
  const app = await open(t, LIST, "Trip");
  await line(app, "tent").click();
  await app.page.keyboard.press("ControlOrMeta+p");
  await app.page.keyboard.type("change or move");
  await app.page.keyboard.press("Enter");
  const list = app.page.getByRole("menu");
  await list.waitFor();
  await app.page.keyboard.press("ArrowDown");
  await app.page.keyboard.press("Enter");
  await saved(app, "- Trip\n\t- tent\n\t- train\n\t- food\n- Other\n");
  await app.page.setViewportSize({ width: 375, height: 700 });
  await line(app, "food").evaluate((one) => {
    const { left, top, height } = one.getBoundingClientRect();
    one.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true, clientX: left + 50, clientY: top + height / 2 }));
  });
  await chip(app).waitFor();
  await app.page.setViewportSize({ width: 375, height: 560 });
  await app.page.waitForTimeout(300);
  const own = (await chip(app).boundingBox())!;
  assert.ok(own.x >= 0, JSON.stringify(own));
  await chip(app).click();
  const place = (await list.boundingBox())!;
  assert.ok(place.x >= 0 && place.x + place.width <= 375 && place.y >= 0 && place.y + place.height <= 560, JSON.stringify(place));
});

test("a file that can't be changed only offers to copy", async (t) => {
  const app = await open(t, LIST);
  writeFileSync(app.file("b.md"), Buffer.from("caf\xe9\nwords\n", "latin1"));
  await app.start("/?note=b.md");
  const names = await (await menu(app, "words")).getByRole("menuitem").allTextContents();
  assert.deepEqual(names, ["Copy"]);
});
