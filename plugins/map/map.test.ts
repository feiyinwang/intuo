import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { dayName } from "../../features/daily/dates.ts";
import { type App, launch } from "../../tools/page.ts";

const TODAY = `${dayName(new Date())}.md`;
const COFFEE = "Some words first.\n\n- Grind\n\t- fine\n- Time\n\t- 28 s\n- Heat\n";

async function open(t: TestContext, notes: Record<string, string>, address = "/?note=a.md", size?: { width: number; height: number }): Promise<App> {
  const app = await launch(notes, size);
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.page.emulateMedia({ reducedMotion: "reduce" });
  await app.start(address);
  await toMap(app);
  return app;
}
/** The map of the page itself. With fewer than two cards all ideas come first, then it is the page's dot. */
async function toMap(app: App, name = "a"): Promise<void> {
  await app.page.locator(".cm-content").last().waitFor();
  await app.page.waitForFunction(() => document.querySelector(".pane.active .cm-content"));
  await app.page.keyboard.press("ControlOrMeta+Shift+m");
  await app.page.locator(".map[data-mode]").waitFor();
  if ((await app.page.locator(".map-name").innerText()) === "All ideas") await dot(app, name);
}
const toAll = (app: App) => app.page.locator(".map-trail button", { hasText: "All ideas" }).click();
/** Clicks the dot with this name beside it. */
async function dot(app: App, name: string): Promise<void> {
  const label = (await app.page.locator(".map-label", { hasText: new RegExp(`^${name}$`) }).boundingBox())!;
  await app.page.mouse.click(label.x - 12, label.y + 10);
}
const loose = (app: App, name: string) => app.page.locator(".map-queue .idea").filter({ has: app.page.locator(".idea-title", { hasText: name }) });
/** Lets a second card meet the held one without dragging. */
async function meet(app: App, name: string): Promise<void> {
  await app.page.locator(".map-choose").click();
  await loose(app, name).click();
}
const button = (app: App, name: string) => app.page.locator(".map").getByRole("button", { name });
const names = (app: App) => app.page.locator(".map-queue .idea-title").allInnerTexts();
async function file(app: App, wanted: string | RegExp, path = "a.md"): Promise<void> {
  const now = () => { try { return app.read(path); } catch { return ""; } };
  const right = () => (typeof wanted === "string" ? now() === wanted : wanted.test(now()));
  for (let tries = 0; !right() && tries < 150; tries++) await app.page.waitForTimeout(20);
  if (typeof wanted === "string") assert.equal(now(), wanted);
  else assert.match(now(), wanted);
}

const fan = (app: App) => app.page.locator(".fan-button.fan-combine");
/** Holds one card over another until the two buttons come. */
async function hold(app: App, one: string, other: string): Promise<void> {
  const [from, to] = [(await loose(app, one).boundingBox())!, (await loose(app, other).boundingBox())!];
  const { mouse } = app.page;
  await mouse.move(from.x + 60, from.y + 60);
  await mouse.down();
  await mouse.move(to.x + 50, to.y + 60, { steps: 5 });
  await mouse.move(to.x + 60, to.y + 60, { steps: 2 });
  await fan(app).waitFor();
}

test("pick a card, then another: the two buttons put it inside or combine them", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  assert.deepEqual(await names(app), ["Grind", "Time", "Heat"]);
  await loose(app, "Grind").click();
  await meet(app, "Time");
  await button(app, "Drop in").click();
  await file(app, "Some words first.\n\n- Grind\n\t- fine\n\t- Time\n\t\t- 28 s\n- Heat\n");
  assert.equal(await app.page.locator(".idea.core .idea-title").innerText(), "Grind");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, COFFEE);
  await meet(app, "Time");
  await button(app, "Combine").click();
  await app.page.getByRole("button", { name: "Just link them" }).click();
  await file(app, /- Time\n\t- 28 s\n\t- Linked to \[\[#\^(\w{6})\|Grind\]\]\n- Heat\n$/);
  assert.match(app.read("a.md"), /- Grind \^\w{6}\n\t- fine\n/);
  assert.equal(await loose(app, "Time").locator(".idea-tag").innerText(), "Linked to Grind");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, COFFEE);
});

test("dragging does the same: a rest opens the buttons, a quick drop goes inside, the slot combines", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  await hold(app, "Heat", "Grind");
  const place = (await fan(app).boundingBox())!;
  await app.page.mouse.move(place.x + 32, place.y + 32, { steps: 4 });
  await app.page.mouse.up();
  await app.page.locator(".meet textarea").waitFor();
  await app.page.keyboard.press("Escape");
  assert.deepEqual(await names(app), ["Grind", "Time", "Heat"]);
  assert.equal(await app.page.locator(".fan-button").count(), 0);
  await loose(app, "Grind").click();
  await loose(app, "Time").dragTo(app.page.locator(".map-slot"));
  await app.page.locator(".meet textarea").waitFor();
  await app.page.keyboard.press("Escape");
  await button(app, "Put it back").click();
  await loose(app, "Heat").dragTo(loose(app, "Grind"));
  await file(app, "Some words first.\n\n- Grind\n\t- fine\n\t- Heat\n- Time\n\t- 28 s\n");
});

test("a card dropped on nothing stays there and changes no byte", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  const before = (await loose(app, "Heat").boundingBox())!;
  await app.page.mouse.move(before.x + 60, before.y + 60);
  await app.page.mouse.down();
  await app.page.mouse.move(before.x + 20, before.y + 360, { steps: 5 });
  await app.page.mouse.up();
  const after = (await loose(app, "Heat").boundingBox())!;
  assert.ok(Math.abs(after.y - before.y - 300) < 4, `${after.y - before.y}`);
  await app.page.waitForTimeout(700);
  assert.equal(app.read("a.md"), COFFEE);
});

test("the keyboard does it all", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  const { page } = app;
  await loose(app, "Time").focus();
  await page.keyboard.press("Enter");
  await page.locator(".map-choose").focus();
  await page.keyboard.press("Enter");
  await loose(app, "Heat").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.locator(".meet textarea").waitFor();
  await page.keyboard.type("Taste");
  await page.keyboard.press("Enter");
  await file(app, /- Taste\n\s+- From \[\[.*#\^\w+\|Heat\]\] and \[\[.*#\^\w+\|Time\]\]\n?$/, TODAY);
  await page.getByRole("button", { name: "Undo" }).click();
  await file(app, COFFEE);
  await page.locator("div.map-plates").focus();
  for (const key of ["ArrowDown", "ArrowDown"]) await page.keyboard.press(key);
  assert.equal(await page.locator("div.map-plates").getAttribute("aria-label"), "fine");
  for (const left of [1, 0]) {
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".idea.core").count(), left && 0);
  }
  await page.locator(".map-name", { hasText: "All ideas" }).waitFor();
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await page.locator(".map").waitFor({ state: "detached" });
  assert.ok(await app.text.isVisible());
});

test("a dot goes down a level, and × comes back up", async (t) => {
  const app = await open(t, { "a.md": "- a\n\t- b\n\t\t- c\n\t\t- d\n\t- e\n- f\n" });
  await loose(app, "a").click();
  await button(app, "2 inside").click();
  assert.deepEqual(await names(app), ["b", "e"]);
  await loose(app, "b").click();
  await button(app, "Put it back").click();
  assert.deepEqual(await names(app), ["b", "e"]);
  await app.page.keyboard.press("Escape");
  assert.equal(await app.page.locator(".idea.core .idea-title").innerText(), "a");
  await app.page.locator(".map-trail button", { hasText: /^a$/ }).click();
  assert.deepEqual(await names(app), ["a", "f"]);
});

/** Clicks a plate near its left corner, where no dot is. */
async function plate(app: App, index: number): Promise<void> {
  const [x, y] = await app.page.evaluate((index) => {
    const box = document.querySelector(".map-plates")!.getBoundingClientRect();
    const corner = document.querySelector(".map-ground")!.getAttribute("d")!.split("Z")[index]!.match(/^M([\d.]+) ([\d.]+)/)!;
    return [box.x + Number(corner[1]) + 12, box.y + Number(corner[2])];
  }, index);
  await app.page.mouse.click(x!, y!);
}

test("a click on a plate brings its cards, and a held one can meet them", async (t) => {
  const app = await open(t, { "a.md": "- a\n\t- b\n\t\t- c\n\t- e\n- f\n\t- g\n" });
  await plate(app, 2);
  assert.deepEqual(await names(app), ["b", "e", "g"]);
  assert.equal(await loose(app, "g").locator(".idea-tag").innerText(), "in f");
  await loose(app, "g").click();
  assert.deepEqual(await names(app), ["b", "e"]);
  await plate(app, 3);
  assert.equal(await app.page.locator(".idea.core .idea-title").innerText(), "g");
  assert.deepEqual(await names(app), ["c"]);
  await meet(app, "c");
  await button(app, "Drop in").click();
  await file(app, "- a\n\t- b\n\t- e\n- f\n\t- g\n\t\t- c\n");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, "- a\n\t- b\n\t\t- c\n\t- e\n- f\n\t- g\n");
  await app.page.keyboard.press("Escape");
  await app.page.keyboard.press("Escape");
  assert.deepEqual(await names(app), ["a", "f"]);
  await plate(app, 0);
  await app.page.locator(".map-name", { hasText: "All ideas" }).waitFor();
  await plate(app, 1);
  assert.deepEqual(await names(app), ["a"]);
  assert.equal(await loose(app, "a").locator(".idea-tag").innerText(), "2 cards");
  await plate(app, 3);
  assert.deepEqual(await names(app), ["g", "b", "e"]);
  await loose(app, "g").click();
  await meet(app, "b");
  await button(app, "Drop in").click();
  await file(app, "- a\n\t- e\n- f\n\t- g\n\t\t- b\n\t\t\t- c\n");
  await app.page.locator("div.map-plates").focus();
  await app.page.keyboard.press("PageUp");
  assert.equal(await app.page.locator(".idea.core .idea-title").innerText(), "g");
  assert.deepEqual(await names(app), ["f", "a"]);
});

test("a level with one card is passed over, and its card meets others as deep", async (t) => {
  const app = await open(t, { "a.md": "- all\n\t- a\n\t\t- a1\n\t- b\n\t\t- b1\n\t\t- b2\n" });
  assert.deepEqual(await names(app), ["a", "b"]);
  await loose(app, "a").click();
  await button(app, "1 inside").click();
  assert.equal(await app.page.locator(".idea.core .idea-title").innerText(), "a1");
  assert.deepEqual(await names(app), ["b1", "b2"]);
  assert.equal(await loose(app, "b1").locator(".idea-tag").innerText(), "in b");
});

test("unused words are there after a crash", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  const both = async () => {
    await loose(app, "Grind").click();
    await meet(app, "Heat");
    await button(app, "Combine").click();
  };
  await both();
  await app.page.keyboard.type("half a thou");
  await app.page.waitForTimeout(500);
  await app.crash();
  await app.start("/?note=a.md");
  await toMap(app);
  await both();
  await app.page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".meet textarea")?.value === "half a thou");
  assert.equal(app.read("a.md"), COFFEE);
});

test("many cards can be searched, the linked first", async (t) => {
  const many = Array.from({ length: 130 }, (_, index) => `- Card ${index}${index === 1 ? " about filters" : index === 99 ? " with a filter" : ""}${index === 1 ? "\n\t- ↔ [[#Card 120|Card 120]]: so" : ""}`).join("\n");
  const app = await open(t, { "a.md": many });
  assert.equal(await app.page.locator(".map-count").innerText(), "130 cards");
  await app.page.getByRole("searchbox").fill("card 12");
  assert.equal(await app.page.locator(".map-count").innerText(), "11 of 130");
  await loose(app, "Card 121").click();
  assert.equal(await app.page.locator(".map-count").innerText(), "129 cards");
  await button(app, "Put it back").click();
  const scrolled = () => app.page.evaluate(() => document.querySelector(".map-queue")!.scrollTop);
  await loose(app, "Card 20").scrollIntoViewIfNeeded();
  const before = await scrolled();
  assert.ok(before > 100);
  await loose(app, "Card 20").click();
  assert.equal(await scrolled(), 0);
  await button(app, "Put it back").click();
  assert.equal(await scrolled(), before);
  await loose(app, "Card 1 about filters").click();
  assert.deepEqual((await names(app)).slice(0, 3), ["Card 120", "Card 99 with a filter", "Card 0"]);
  assert.equal(await loose(app, "Card 99").locator(".idea-tag").innerText(), "also “filter”");
});

test("a note of paragraphs shows its words, and one step makes them cards", async (t) => {
  const app = await open(t, { "a.md": "One.\nMore.\n\nTwo.\n", "b.md": "" });
  await button(app, "Make each paragraph a card").click();
  await file(app, "- One.\n  More.\n\n- Two.\n");
  assert.deepEqual(await names(app), ["One.", "Two."]);
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, "One.\nMore.\n\nTwo.\n");
  await app.start("/?note=b.md");
  await toMap(app, "b");
  await app.page.getByRole("textbox", { name: "Write a card" }).fill("First");
  await app.page.keyboard.press("Enter");
  await file(app, "- First", "b.md");
});

test("beside its text the map follows what is written and deleted there", async (t) => {
  const app = await open(t, { "a.md": COFFEE.replace("\t- fine\n", "\t- fine\n\t- ↔ [[#Time|Time]]: longer\n") }, "/?note=a.md&note=a.md");
  const { page } = app;
  assert.equal(await page.locator(".map").getAttribute("data-mode"), "pane");
  await dot(app, "Time");
  assert.equal(await page.locator(".idea.core .idea-title").innerText(), "Time");
  const text = page.locator(".pane").first();
  await text.locator(".cm-content").first().focus();
  await page.keyboard.press("ControlOrMeta+Shift+t");
  await text.locator(".cm-line", { hasText: /^[• -]*Time$/ }).click();
  await page.keyboard.press("End");
  await page.keyboard.type("line");
  await page.locator(".idea.core .idea-title", { hasText: "Timeline" }).waitFor();
  await file(app, COFFEE.replace("Time", "Timeline").replace("\t- fine\n", "\t- fine\n\t- ↔ [[#Timeline|Time]]: longer\n"));
  await page.keyboard.press("ControlOrMeta+d");
  await page.getByText("Timeline was deleted").waitFor();
  assert.equal(await page.locator(".idea.core").count(), 0);
});

test("a file that isn't plain text can be looked at, not changed", async (t) => {
  const app = await open(t, { "a.md": Buffer.from([0x2d, 0x20, 0x61, 0xff, 0x0a, 0x2d, 0x20, 0x62, 0x0a]) as unknown as string });
  await loose(app, "b").click();
  assert.equal(await app.page.locator(".map-slot").innerText(), "This note can only be read");
  await app.page.locator(".map-queue .idea").first().click();
  assert.equal(await app.page.locator(".map-choice").count(), 0);
});

test("a picture is shown, and a card that is a link opens its page", async (t) => {
  const app = await open(t, { "a.md": "- ![[dot.svg]]\n- [[Kettle]]\n", "Kettle.md": "hot", "dot.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>' });
  await app.page.waitForFunction(() => document.querySelector<HTMLImageElement>(".idea-picture")?.naturalWidth === 9);
  await loose(app, "Kettle").click();
  await button(app, "Open its page").click();
  await app.page.locator(".page-title", { hasText: "Kettle" }).waitFor();
  assert.equal(await app.page.locator(".map").count(), 0);
});

test("the map stays with a note that gets another name", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  await app.page.keyboard.press("ControlOrMeta+p");
  await app.page.keyboard.type("Rename this");
  await app.page.keyboard.press("Enter");
  await app.page.getByPlaceholder("New name").fill("Coffee");
  await app.page.getByText("Rename to “Coffee”").click();
  await app.page.locator(".face-button", { hasText: "Back to Coffee" }).waitFor();
});

test("everything fits a phone, and two taps let cards meet", async (t) => {
  const app = await open(t, { "a.md": COFFEE }, "/?note=a.md", { width: 375, height: 700 });
  await loose(app, "Grind").click();
  await meet(app, "Time");
  assert.ok(await app.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button(app, "Combine").click();
  await app.page.getByRole("button", { name: "Just link them" }).click();
  await file(app, /Linked to/);
  assert.ok(await app.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

const DAY = "- Bread\n\t- slow night\n- Walks ^walk\n\t- see [[#Bread|it]]\n";
const MANY = { [TODAY]: DAY, "a.md": COFFEE, "Clay.md": "- Kiln\n- Glaze\n\t- Linked to [[#^k|Kiln]]\n".replace("Kiln\n", "Kiln ^k\n"), "Text.md": "Only words about bread.\n", "Links.md": "See [[Clay#^k|the kiln]].\n" };

test("all ideas: the newest first, from today, this page and those with cards", async (t) => {
  const app = await launch(MANY);
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.page.locator(".face-button", { hasText: "Map" }).click();
  await toAll(app);
  await loose(app, "Kiln").waitFor();
  assert.deepEqual((await names(app)).slice(0, 5), ["Walks", "Bread", "Heat", "Time", "Grind"]);
  assert.deepEqual(new Set((await app.page.locator(".map-label").allInnerTexts())), new Set(["Today", "a", "Clay"]));
  assert.equal(await loose(app, "Glaze").locator(".idea-tag").innerText(), "Linked to Kiln");
  assert.equal(await loose(app, "Walks").locator(".idea-tag").innerText(), "Today");
  await app.page.getByRole("searchbox").fill("glaze");
  await app.page.waitForFunction(() => document.querySelectorAll(".map-queue .idea").length === 1);
  await app.page.getByRole("searchbox").fill("");
  await loose(app, "Bread").waitFor();
  await dot(app, "Clay");
  await app.page.locator(".map-name", { hasText: "Clay" }).waitFor();
  assert.deepEqual(await names(app), ["Kiln", "Glaze"]);
  await button(app, "Back to a").click();
  await app.page.locator(".map").waitFor({ state: "detached" });
  for (const [path, text] of Object.entries(MANY)) assert.equal(app.read(path), text);
});

test("a card goes into one of another page, and links to it and in it follow", async (t) => {
  const app = await launch(MANY);
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.page.locator(".face-button").click();
  await toAll(app);
  await loose(app, "Time").click();
  await meet(app, "Kiln");
  await button(app, "Drop in").click();
  await file(app, COFFEE.replace("\t- 28 s\n", "\t- 28 s\n\t- Kiln ^k\n"));
  await file(app, "- Glaze\n\t- Linked to [[a#^k|Kiln]]\n", "Clay.md");
  await file(app, "See [[a#^k|the kiln]].\n", "Links.md");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, COFFEE);
  await file(app, MANY["Clay.md"]!, "Clay.md");
  await file(app, MANY["Links.md"]!, "Links.md");
  await meet(app, "Walks");
  await button(app, "Drop in").click();
  await file(app, new RegExp(`- Walks \\^walk\\n\\t+- see \\[\\[${TODAY.slice(0, -3)}#Bread\\|it\\]\\]`));
  await file(app, "- Bread\n\t- slow night\n", TODAY);
});

test("a long page shows its first cards, and the last of them still moves whole", async (t) => {
  const long = Array.from({ length: 398 }, (_, line) => `\t- in ${line}`).join("\n");
  const app = await launch({ "a.md": `- One\n${long}\n- Two\n\t- p\n\t- q\n- Three\n`, "b.md": "- Four\n- Five\n" });
  t.after(() => app.close());
  await app.start("/?note=b.md");
  await app.page.locator(".face-button").click();
  await toAll(app);
  await loose(app, "Two").waitFor();
  assert.deepEqual(await names(app), ["Five", "Four", "Two", "One"]);
  await loose(app, "Four").click();
  await meet(app, "Two");
  await button(app, "Drop in").click();
  await file(app, "- Four\n\t- Two\n\t\t- p\n\t\t- q\n- Five\n", "b.md");
  await file(app, `- One\n${long}\n- Three\n`);
});

test("two cards of different pages are combined on today's page", async (t) => {
  const app = await launch(MANY);
  t.after(() => app.close());
  await app.page.emulateMedia({ reducedMotion: "reduce" });
  await app.start("/?note=a.md");
  await app.page.locator(".face-button").click();
  await toAll(app);
  await loose(app, "Kiln").waitFor();
  await hold(app, "Time", "Bread");
  const place = (await fan(app).boundingBox())!;
  await app.page.mouse.move(place.x + 32, place.y + 32, { steps: 4 });
  await app.page.mouse.up();
  await app.page.locator(".meet textarea").waitFor();
  await app.page.keyboard.type("Both need time");
  await app.page.keyboard.press("Enter");
  await file(app, /^- Bread \^(\w{6})\n\t- slow night\n- Walks \^walk\n.*\n- Both need time\n\t- From \[\[a#\^\w{6}\|Time\]\] and \[\[#\^\1\|Bread\]\]\n$/, TODAY);
  assert.equal(await loose(app, "Both need time").locator(".idea-tag").innerText(), "From Time and Bread");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, DAY, TODAY);
  await file(app, COFFEE);
});

test("a page's map has the ideas of others that link to it, and a day is never a dot", async (t) => {
  const app = await launch({
    "Coffee.md": "- Grind ^g\n\t- fine\n- Time\n",
    [TODAY]: "- Slow heat, as in [[Coffee]]\n- Coffee is named here, not linked\n- Bitter\n\t- like [[Coffee#^g|Grind]]\n",
    "Text.md": "[[Coffee]] in a page without cards.\n",
  });
  t.after(() => app.close());
  await app.start("/?note=Coffee.md");
  await app.page.locator(".face-button").click();
  await app.page.locator(".map-name", { hasText: "Coffee" }).waitFor();
  assert.deepEqual(await names(app), ["Grind", "Time", "Bitter", "Slow heat, as in Coffee"]);
  assert.equal(await app.page.locator(".map-apart").innerText(), "From other pages");
  assert.equal(await loose(app, "Bitter").locator(".idea-tag").innerText(), "Today");
  assert.deepEqual(new Set(await app.page.locator(".map-label").allInnerTexts()), new Set(["Grind", "Time", "Bitter", "Slow heat, as in…"]));
  await plate(app, 2);
  assert.deepEqual(await names(app), ["fine"]);
  await app.page.keyboard.press("Escape");
  await loose(app, "Bitter").click();
  assert.deepEqual(await names(app), ["Grind", "Time", "Slow heat, as in Coffee"]);
  await meet(app, "Time");
  await button(app, "Drop in").click();
  await file(app, /- Bitter\n\t- like \[\[Coffee#\^g\|Grind\]\]\n\t- Time\n$/, TODAY);
  await file(app, "- Grind ^g\n\t- fine\n", "Coffee.md");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, "- Grind ^g\n\t- fine\n- Time\n", "Coffee.md");
  await app.page.keyboard.press("Escape");
  await loose(app, "Grind").click();
  await meet(app, "Time");
  await button(app, "Combine").click();
  await app.page.keyboard.type("Fast is sour");
  await app.page.keyboard.press("Enter");
  await loose(app, "Fast is sour").waitFor();
});

test("a second click on a card or a dot goes into it", async (t) => {
  const app = await open(t, { "a.md": COFFEE, "b.md": "- Kiln, see [[a]]\n\t- slow\n\t- hot\n- Clay\n" });
  const here = (name: string) => app.page.locator(".map-trail [aria-current]", { hasText: name }).waitFor();
  await loose(app, "Time").dblclick();
  await here("28 s");
  assert.match(await app.page.locator(".map-trail").innerText(), /Time/);
  await app.page.keyboard.press("Escape");
  await loose(app, "Heat").dblclick();
  await here("Heat");
  assert.equal(await app.page.locator(".idea.core .idea-title").innerText(), "Heat");
  assert.deepEqual(await names(app), []);
  await app.page.locator(".map-slot textarea").fill("rises");
  await button(app, "Add").click();
  await file(app, `${COFFEE.trimEnd()}\n\t- rises\n`);
  await app.page.keyboard.press("Escape");
  const label = (await app.page.locator(".map-label", { hasText: /^Kiln/ }).boundingBox())!;
  await app.page.mouse.dblclick(label.x - 12, label.y + 10);
  await here("Kiln");
  assert.deepEqual(await names(app), ["slow", "hot"]);
  assert.equal(await app.page.locator(".map-name").innerText(), "b");
  await toAll(app);
  await loose(app, "Grind").dblclick();
  await here("fine");
});

test("a click shows one card, and the next click another, while the map stays", async (t) => {
  const app = await open(t, { "a.md": "- a\n\t- b\n\t- e\n- f\n\t- g\n" });
  const core = () => app.page.locator(".idea.core .idea-title").allInnerTexts();
  await loose(app, "a").click();
  await loose(app, "f").click();
  assert.deepEqual([await core(), await names(app)], [["f"], ["a"]]);
  assert.equal(await app.page.locator(".map-choice").count(), 0);
  await dot(app, "f");
  assert.deepEqual(await core(), ["f"], "a click on the shown one changes nothing");
  const ground = () => app.page.locator(".map-ground").getAttribute("d");
  const before = await ground();
  await dot(app, "g");
  assert.deepEqual([await core(), await names(app)], [["g"], ["b", "e"]]);
  assert.equal(await ground(), before);
  await app.page.locator(".map-choose").click();
  await app.page.keyboard.press("Escape");
  await loose(app, "b").click();
  assert.deepEqual(await core(), ["b"], "it was not the second one after all");
});
