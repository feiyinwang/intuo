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
const [UP, DOWN, TOP, BOTTOM] = ["ArrowUp", "ArrowDown", "Alt+ArrowUp", "Alt+ArrowDown"].map((key) => `ControlOrMeta+${key}`) as [string, string, string, string];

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

test("a box stands level with its words and close to them, wherever it shows", async (t) => {
  const app = await open(t, "- [ ] Train\n- Trip\n\t- [ ] Map\n\t- [x] Tent\n");
  const places = () =>
    app.page.locator(".tick-box").evaluateAll((boxes) =>
      boxes.map((box) => {
        const walk = document.createTreeWalker(box.closest(".cm-line, .card")!, NodeFilter.SHOW_TEXT);
        const words = document.createRange();
        while (walk.nextNode()) {
          const text = walk.currentNode as Text;
          if (!text.data.trim() || !(box.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
          words.setStart(text, text.data.search(/\S/));
          words.setEnd(text, words.startOffset + 1);
          break;
        }
        const [own, letter] = [box.getBoundingClientRect(), words.getBoundingClientRect()];
        return { gap: letter.left - own.right, lower: (own.top + own.bottom - letter.top - letter.bottom) / 2 };
      }),
    );
  const level = async (count: number) => {
    const all = await places();
    assert.equal(all.length, count);
    for (const { gap, lower } of all) assert.ok(gap > 6 && gap < 12 && Math.abs(lower) < 1.5, JSON.stringify(all));
  };
  await app.page.locator(".box .cm-content").click();
  await app.page.keyboard.type("[] Plants");
  await level(4);
  await app.cards.filter({ hasText: "Train" }).click({ position: { x: 150, y: 60 } });
  await app.page.locator(".open-card-first .tick-box").waitFor();
  await level(5);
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

test("Enter on an empty to-do in a card makes it plain text, and Undo brings the box back", async (t) => {
  const app = await open(t, "- Trip\n\t- [ ] tent\n\t- [ ] map\n- Other\n");
  await app.cards.filter({ hasText: "Trip" }).click({ position: { x: 150, y: 20 } });
  await app.lines.filter({ hasText: "tent" }).click();
  await press(app, "End", "Enter", "Enter");
  await app.page.keyboard.type("gas");
  await saved(app, "- Trip\n\t- [ ] tent\n\tgas\n\t- [ ] map\n- Other\n");
  await press(app, "Enter");
  await app.page.keyboard.type("food");
  await saved(app, "- Trip\n\t- [ ] tent\n\tgas\n\tfood\n\t- [ ] map\n- Other\n");
  await app.lines.filter({ hasText: "map" }).click();
  await press(app, "End", "Enter", "Enter", "ControlOrMeta+z");
  await app.page.keyboard.type("salt");
  await saved(app, "- Trip\n\t- [ ] tent\n\tgas\n\tfood\n\t- [ ] map\n\t- [ ] salt\n- Other\n");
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

test("the keys move a to-do in an open card, with what is inside it and the cursor", async (t) => {
  const note = "- Trip\n\t- [ ] a\n\t- [ ] b\n\t\t- deep\n\n\t- [x] c\n- Other\n";
  const app = await open(t, note);
  await app.cards.filter({ hasText: "Trip" }).click();
  await app.lines.filter({ hasText: /^.a$/ }).click();
  await press(app, "End", DOWN);
  await saved(app, "- Trip\n\t- [ ] b\n\t\t- deep\n\t- [ ] a\n\n\t- [x] c\n- Other\n");
  await app.page.keyboard.type("!");
  await press(app, BOTTOM, DOWN);
  await saved(app, "- Trip\n\t- [ ] b\n\t\t- deep\n\t- [x] c\n\n\t- [ ] a!\n- Other\n");
  await press(app, TOP, UP);
  await saved(app, "- Trip\n\t- [ ] a!\n\t- [ ] b\n\t\t- deep\n\n\t- [x] c\n- Other\n");
  await press(app, "ControlOrMeta+z");
  await saved(app, "- Trip\n\t- [ ] b\n\t\t- deep\n\t- [x] c\n\n\t- [ ] a!\n- Other\n");
});

test("a to-do that moved stands as far in as the others", async (t) => {
  const app = await open(t, "- Trip\n\t- [ ] map\n\t- [x] tent\n\t- [ ] stove\n");
  await app.cards.click();
  await app.lines.filter({ hasText: "map" }).click();
  await press(app, DOWN);
  await saved(app, "- Trip\n\t- [x] tent\n\t- [ ] map\n\t- [ ] stove\n");
  const places = await app.lines.getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => Math.round(box.getBoundingClientRect().x)));
  assert.equal(new Set(places).size, 1, `boxes start at ${places}`);
});

test("the keys move a closed card that is a to-do, and it keeps the keys", async (t) => {
  const app = await open(t, "- [ ] a\n- b\n- [ ] c\n\t- in c\n\nWords\n\n- [ ] far\n");
  await app.cards.filter({ hasText: "in c" }).focus();
  await press(app, UP);
  await saved(app, "- [ ] a\n- [ ] c\n\t- in c\n- b\n\nWords\n\n- [ ] far\n");
  await press(app, UP, UP);
  await saved(app, "- [ ] c\n\t- in c\n- [ ] a\n- b\n\nWords\n\n- [ ] far\n");
  await press(app, BOTTOM);
  await saved(app, "- [ ] a\n- b\n- [ ] c\n\t- in c\n\nWords\n\n- [ ] far\n");
  assert.match(await app.page.evaluate(() => document.activeElement!.textContent!), /in c/);
  assert.equal(await app.page.locator(".open-card").count(), 0);
});

test("several chosen to-dos move together, and numbers stay in order", async (t) => {
  const app = await open(t, "");
  await app.page.keyboard.type("Plan");
  await press(app, "Enter");
  await app.page.keyboard.type("[] a");
  for (const word of ["b", "c"]) {
    await press(app, "Enter");
    await app.page.keyboard.type(word);
  }
  await press(app, "Shift+ArrowUp", UP, "ControlOrMeta+Enter");
  await saved(app, "- Plan\n  - [ ] b\n  - [ ] c\n  - [ ] a");
  await app.writeOutside("a.md", "- Plan\n  9. [ ] nine\n  10. [ ] ten\n");
  await app.cards.click();
  await app.lines.filter({ hasText: "ten" }).click();
  await press(app, UP);
  await saved(app, "- Plan\n  9. [ ] ten\n  10. [ ] nine\n");
});

test("on any other line the keys keep their usual meaning", async (t) => {
  const note = "- Trip\n\t- a\n\t- [ ] b\n";
  const app = await open(t, note);
  await app.cards.click();
  await app.text.evaluate((text) => text.addEventListener("keydown", (event) => (event as KeyboardEvent).key === "ArrowUp" && (text.dataset.arrived = `${Number(text.dataset.arrived ?? 0) + 1}`)));
  const arrived = () => app.text.getAttribute("data-arrived");
  await app.lines.filter({ hasText: /a$/ }).click();
  await press(app, UP);
  assert.equal(await arrived(), "1");
  await app.lines.filter({ hasText: /b$/ }).click();
  await press(app, UP);
  await saved(app, "- Trip\n\t- [ ] b\n\t- a\n");
  assert.equal(await arrived(), "1");
});
