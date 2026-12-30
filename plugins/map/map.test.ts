import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { dayName } from "../../features/daily/dates.ts";
import { type App, atRest, launch, placeOf } from "../../tools/page.ts";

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
async function toMap(app: App): Promise<void> {
  await app.page.locator(".cm-content").last().waitFor();
  await app.page.waitForFunction(() => document.querySelector(".pane.active .cm-content"));
  await app.page.keyboard.press("ControlOrMeta+Shift+m");
  await app.page.locator(".map[data-mode]").waitFor();
}
const find = (app: App, words: string) => app.page.getByRole("searchbox").fill(words);
/** Clicks the dot with this name beside it. */
async function dot(app: App, name: string): Promise<void> {
  const label = await placeOf(app.page.locator(".map-label", { hasText: new RegExp(`^${name}$`) }));
  await app.page.mouse.click(label.x - 12, label.y + 10);
}
const loose = (app: App, name: string | RegExp) => app.page.locator(":is(.map-queue, .map-shelf) .idea").filter({ has: app.page.locator(".idea-title", { hasText: name }) });
/** Lets a second card meet the held one without dragging. */
async function meet(app: App, name: string | RegExp): Promise<void> {
  await app.page.locator(".map-choose").click();
  await loose(app, name).click();
}
const button = (app: App, name: string) => app.page.locator(".map").getByRole("button", { name });
const names = (app: App) => app.page.locator(":is(.map-queue, .map-shelf) .idea-title").allInnerTexts();
async function file(app: App, wanted: string | RegExp, path = "a.md"): Promise<void> {
  const read = () => { try { return app.read(path); } catch { return ""; } };
  // A name is made up each time.
  const now = () => (typeof wanted === "string" && wanted.includes("^id") ? read().replace(/\^\w{6}\b/g, "^id") : read());
  const right = () => (typeof wanted === "string" ? now() === wanted : wanted.test(now()));
  for (let tries = 0; !right() && tries < 150; tries++) await app.page.waitForTimeout(20);
  if (typeof wanted === "string") assert.equal(now(), wanted);
  else assert.match(now(), wanted);
}

const held = (app: App, name: string) => app.page.locator(".idea.core .idea-title", { hasText: name });
/** Moves a held card a little to the side, which picks the other tab. */
async function toCombine(app: App, name: string | RegExp): Promise<void> {
  const { x, y } = await placeOf(loose(app, name));
  await app.page.mouse.move(x + 80, y + 60, { steps: 4 });
}
/** Holds one card over another until the tabs come. */
async function hold(app: App, one: string | RegExp, other: string | RegExp): Promise<void> {
  const [from, to] = [await placeOf(loose(app, one)), await placeOf(loose(app, other))];
  const { mouse } = app.page;
  await mouse.move(from.x + 60, from.y + 60);
  await mouse.down();
  await mouse.move(to.x + 50, to.y + 60, { steps: 5 });
  await mouse.move(to.x + 60, to.y + 60, { steps: 2 });
  await atRest(app.page.locator(".choice-tabs"));
}

test("pick a card, then another: the two buttons put it inside or combine them", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  assert.deepEqual(await names(app), ["Grind", "Time", "Heat"]);
  await loose(app, "Grind").click();
  await meet(app, "Time");
  await button(app, "Drop in").click();
  await file(app, "Some words first.\n\n- Grind\n\t- fine\n\t- Time\n\t- 28 s [[#^id|↗]]\n- Time ^id\n\t- 28 s\n- Heat\n");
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

test("a new card is the one that is held, and Undo lets go of it", async (t) => {
  const app = await open(t, { [TODAY]: COFFEE }, `/?note=${encodeURIComponent(TODAY)}`);
  await loose(app, "Grind").click();
  await meet(app, "Time");
  await button(app, "Combine").click();
  await app.page.keyboard.type("Fine is slow");
  await app.page.keyboard.press("Enter");
  await held(app, "Fine is slow").waitFor();
  assert.deepEqual(await names(app), ["Heat"], "the two it was made from are behind it");
  await loose(app, "Heat").dragTo(app.page.locator(".map-slot"));
  assert.deepEqual(await app.page.locator(".meet-title").allInnerTexts(), ["Heat", "Fine is slow"]);
  await app.page.keyboard.press("Escape");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, COFFEE, TODAY);
  await loose(app, "Grind").waitFor();
  assert.deepEqual(await names(app), ["Grind", "Time", "Heat"]);
  assert.equal(await app.page.locator(".notice").count(), 0, "nobody is told that it was deleted");
});

test("dragging does the same: a rest opens the tabs, a quick drop goes inside, the slot combines", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  await hold(app, "Heat", "Grind");
  await toCombine(app, "Grind");
  await app.page.mouse.up();
  await app.page.locator(".meet textarea").waitFor();
  await app.page.keyboard.press("Escape");
  assert.deepEqual(await names(app), ["Grind", "Time", "Heat"]);
  assert.equal(await app.page.locator(".choice-tabs").count(), 0);
  await loose(app, "Grind").click();
  await loose(app, "Time").dragTo(app.page.locator(".map-slot"));
  await app.page.locator(".meet textarea").waitFor();
  await app.page.keyboard.press("Escape");
  await button(app, "Put it back").click();
  await loose(app, "Heat").dragTo(loose(app, "Grind"));
  await file(app, "Some words first.\n\n- Grind\n\t- fine\n\t- Heat [[#^id|↗]]\n- Time\n\t- 28 s\n- Heat ^id\n");
});

test("linked cards that arrive while a card is held wait until it is let go", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  await app.page.route("**/call", async (route) => (await new Promise((later) => setTimeout(later, 500)), route.continue()));
  await find(app, "28");
  const grip = await placeOf(loose(app, "Heat"));
  await app.page.mouse.move(grip.x + 60, grip.y + 60);
  await app.page.mouse.down();
  await app.page.mouse.move(grip.x + 90, grip.y + 90, { steps: 3 });
  await app.page.waitForTimeout(900);
  assert.equal(await app.page.locator(".idea.carried").count(), 1);
  assert.equal(await app.page.locator(".map-queue .idea").count(), 3, "with the place it came from");
  await app.page.mouse.up();
  await app.page.waitForFunction(() => document.querySelectorAll(".map-queue .idea").length === 1);
});

test("a card dropped on nothing stays there and changes no byte", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  const before = await placeOf(loose(app, "Heat"));
  await app.page.mouse.move(before.x + 60, before.y + 60);
  await app.page.mouse.down();
  await app.page.mouse.move(before.x + 20, before.y + 360, { steps: 5 });
  await app.page.mouse.up();
  const after = await placeOf(loose(app, "Heat"));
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
  await file(app, /- Taste\n\s+- From \[\[#\^\w+\|Heat\]\] and \[\[#\^\w+\|Time\]\]\n?$/);
  await page.getByRole("button", { name: "Undo" }).click();
  await file(app, COFFEE);
  await page.locator("div.map-plates").focus();
  for (const key of ["ArrowDown", "ArrowDown"]) await page.keyboard.press(key);
  assert.equal(await page.locator("div.map-plates").getAttribute("aria-label"), "fine");
  for (const left of [1, 0]) {
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".idea.core").count(), left && 0);
  }
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".map-name").innerText(), "a", "at the top there is nowhere further out");
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await page.locator(".map").waitFor({ state: "detached" });
  assert.ok(await app.text.isVisible());
});

test("a dot goes down a level, × puts the card back and Escape comes back up", async (t) => {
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
  await file(app, "- a\n\t- b\n\t\t- c ^id\n\t- e\n- f\n\t- g\n\t  c [[#^id|↗]]\n");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, "- a\n\t- b\n\t\t- c\n\t- e\n- f\n\t- g\n");
  await app.page.keyboard.press("Escape");
  await app.page.keyboard.press("Escape");
  assert.deepEqual(await names(app), ["a", "f"]);
  await plate(app, 2);
  await loose(app, "g").click();
  await meet(app, "b");
  await button(app, "Drop in").click();
  await file(app, "- a\n\t- b ^id\n\t\t- c\n\t- e\n- f\n\t- g\n\t  b\n\t  c [[#^id|↗]]\n");
  await app.page.locator("div.map-plates").focus();
  await app.page.keyboard.press("PageUp");
  assert.equal(await app.page.locator(".idea.core .idea-title").innerText(), "g");
  assert.deepEqual(await names(app), ["a", "f"]);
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
  await find(app, "card 12");
  await app.page.locator(".map-count", { hasText: /^13 cards$/ }).waitFor();
  await loose(app, "Card 121").click();
  assert.equal(await app.page.locator(".map-count").innerText(), "12 cards", "the words stay while a card is held");
  await find(app, "");
  await app.page.locator(".map-count", { hasText: "129 cards" }).waitFor();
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
  await toMap(app);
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
  assert.equal(await app.page.locator(".map-choices").count(), 0);
});

test("a picture is shown, and a card that is a link opens its page", async (t) => {
  const app = await open(t, { "a.md": "- ![[dot.svg]]\n- [[Kettle]]\n- Cup\n\t- ![[dot.svg]]\n\t- blue\n", "Kettle.md": "hot", "dot.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>' });
  await app.page.waitForFunction(() => document.querySelector<HTMLImageElement>(".idea-picture")?.naturalWidth === 9);
  const cup = loose(app, "Cup");
  assert.equal(await cup.locator(".idea-picture").count(), 1, "also one on a line inside");
  assert.equal(await cup.locator(".idea-words").innerText(), "blue");
  await loose(app, "Kettle").first().click();
  await button(app, "Open its page").click();
  await app.page.locator(".page-title", { hasText: "Kettle" }).waitFor();
  assert.equal(await app.page.locator(".map").count(), 0);
});

test("the map stays with a note that gets another name", async (t) => {
  const app = await open(t, { "a.md": COFFEE });
  await app.page.keyboard.press("ControlOrMeta+p");
  await app.page.keyboard.type("Rename this");
  await app.page.keyboard.press("Enter");
  await app.page.locator(".map .title-hint").waitFor();
  await app.page.keyboard.type("Coffee");
  await app.page.keyboard.press("Enter");
  await app.page.locator(":is(.page-head, .map-head) .button", { hasText: "Back to Coffee" }).waitFor();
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

test("a word brings cards of any note, and one of them goes into a card of this page", async (t) => {
  const app = await open(t, MANY);
  await loose(app, "Time").click();
  await find(app, "kiln");
  await loose(app, /^Kiln$/).waitFor();
  assert.deepEqual(await names(app), ["Glaze", "Kiln", "See the kiln."]);
  assert.equal(await app.page.locator(".idea.core .idea-title").innerText(), "Time", "the held card stays");
  assert.equal(await loose(app, /^Kiln$/).locator(".idea-tag").innerText(), "Clay · Linked to Glaze");
  await find(app, "no such word");
  await app.page.getByText("No card has these words.").waitFor();
  await find(app, "kiln");
  await loose(app, /^Kiln$/).waitFor();
  await meet(app, /^Kiln$/);
  await button(app, "Drop in").click();
  await file(app, COFFEE.replace("\t- 28 s\n", "\t- 28 s\n\t- Kiln [[Clay#^k|↗]]\n"));
  for (const path of ["Clay.md", "Links.md"]) assert.equal(app.read(path), MANY[path], "the card stays where it is");
  await app.page.getByRole("button", { name: "Undo" }).click();
  for (const [path, text] of Object.entries(MANY)) await file(app, text, path);
  await find(app, "");
  await loose(app, "Grind").waitFor();
  await button(app, "Put it back").click();
  assert.deepEqual(await names(app), ["Grind", "Time", "Heat"]);
});

test("two cards of different pages are combined on the page of the map", async (t) => {
  const app = await open(t, MANY);
  await find(app, "t");
  await loose(app, /^Bread$/).waitFor();
  await hold(app, "Time", /^Bread$/);
  await toCombine(app, /^Bread$/);
  await app.page.mouse.up();
  await app.page.locator(".meet textarea").waitFor();
  await app.page.keyboard.type("Both need time");
  await app.page.keyboard.press("Enter");
  await file(app, /- Time \^(\w{6})\n\t- 28 s\n- Heat\n- Both need time\n\t- From \[\[#\^\1\|Time\]\] and \[\[.*#\^\w{6}\|Bread\]\]\n$/);
  await held(app, "Both need time").waitFor();
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, DAY, TODAY);
  await file(app, COFFEE);
});

const LINKS = {
  [TODAY]: "- Two hours\n\t- like [[Walking#^ten|a walk]]\n- Meetings\n\t- so I start late, see [[Attention]]\n- Dentist\n",
  "Walking.md": "- Ideas come late ^ten\n\t- quiet helps, as in [[attention]]\n- No headphones\n",
  "Attention.md": "- Long start\n- Pings\n",
};

test("today is joined to the cards and pages it links to, from the line with the link", async (t) => {
  const app = await open(t, LINKS, `/?note=${TODAY}`);
  await app.page.locator(".map-apart:visible").waitFor();
  assert.deepEqual(await names(app), ["Two hours", "Meetings", "Dentist", "Ideas come late", "Attention"]);
  assert.equal(await loose(app, "Attention").locator(".idea-tag").innerText(), "A page, 2 cards");
  assert.deepEqual((await app.page.locator(".map-plane").allInnerTexts()).filter(Boolean), ["Its cards", "Inside them", "Other pages"]);
  await loose(app, "Meetings").click();
  assert.equal((await names(app))[0], "Attention", "what the held card links to comes first");
  const ends = await app.page.evaluate(() => {
    const box = document.querySelector(".map-plates")!.getBoundingClientRect();
    const near = [...document.querySelectorAll(".map-label")].map((label) => ({ name: label.textContent!, x: label.getBoundingClientRect().x - box.x - 12, y: label.getBoundingClientRect().y - box.y + 10 }));
    const numbers = document.querySelector(".map-tie")!.getAttribute("d")!.match(/[\d.]+/g)!.map(Number);
    return [numbers.slice(0, 2), numbers.slice(-2)].map(([x, y]) => near.find((one) => Math.hypot(one.x - x!, one.y - y!) < 3)?.name);
  });
  assert.deepEqual(ends, ["so I start late…", "Attention"]);
  await plate(app, 3);
  await button(app, "Put it back").click();
  assert.deepEqual(await names(app), ["Ideas come late", "Attention"]);
});

test("going into a linked page is a double click, and the path leads back through each page", async (t) => {
  const app = await open(t, LINKS, `/?note=${TODAY}`);
  const path = async () => (await app.page.locator(".map-trail > *").allInnerTexts()).join("/");
  const at = (name: string) => app.page.locator(".map-name", { hasText: name }).waitFor();
  await loose(app, "Ideas come late").dblclick();
  await at("Walking");
  assert.match(await path(), /^Today\/Walking\/Ideas come/);
  await loose(app, "Attention").dblclick();
  await at("Attention");
  await loose(app, "Meetings").waitFor();
  assert.deepEqual((await names(app)).toSorted(), ["Ideas come late", "Long start", "Meetings", "Pings"]);
  assert.equal(await path(), "Today/Walking/Attention");
  await app.page.keyboard.press("Escape");
  await at("Walking");
  await loose(app, "Attention").dblclick();
  await at("Attention");
  await app.page.locator(".map-trail button", { hasText: "Today" }).click();
  await at("Today");
  assert.equal(await path(), "");
  for (const [name, text] of Object.entries(LINKS)) assert.equal(app.read(name), text);
});

test("a page's map has the cards of others that link to it, and those that only name it are left out", async (t) => {
  const app = await launch({
    "Coffee.md": "- Grind ^g\n\t- fine\n- Time\n",
    [TODAY]: "- Slow heat, as in [[Coffee]]\n- Coffee is named here, not linked\n- Bitter\n\t- like [[Coffee#^g|Grind]]\n",
    "Text.md": "[[Coffee]] in a page without cards.\n",
  });
  t.after(() => app.close());
  await app.start("/?note=Coffee.md");
  await app.page.locator(":is(.page-head, .map-head) .button").click();
  await app.page.locator(".map-apart:visible").waitFor();
  assert.deepEqual(await names(app), ["Grind", "Time", "Bitter", "Slow heat, as in Coffee", "Coffee"]);
  assert.equal(await app.page.locator(".map-apart:visible").innerText(), "From other pages");
  assert.equal(await loose(app, "Bitter").locator(".idea-tag").innerText(), "Today");
  assert.deepEqual(new Set(await app.page.locator(".map-label").allInnerTexts()), new Set(["Grind", "Time", "Coffee", "Bitter", "Slow heat, as in…"]));
  await plate(app, 2);
  assert.deepEqual(await names(app), ["fine"]);
  await app.page.keyboard.press("Escape");
  await loose(app, "Bitter").click();
  assert.deepEqual(await names(app), ["Grind", "Time", "Slow heat, as in Coffee", "Coffee"]);
  await meet(app, "Time");
  await button(app, "Drop in").click();
  await file(app, /- Bitter\n\t- like \[\[Coffee#\^g\|Grind\]\]\n\t- Time \[\[Coffee#\^\w{6}\|↗\]\]\n$/, TODAY);
  await file(app, /^- Grind \^g\n\t- fine\n- Time \^\w{6}\n$/, "Coffee.md");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, "- Grind ^g\n\t- fine\n- Time\n", "Coffee.md");
  await app.page.keyboard.press("Escape");
  await loose(app, "Grind").click();
  await meet(app, "Time");
  await button(app, "Combine").click();
  await app.page.keyboard.type("Fast is sour");
  await app.page.keyboard.press("Enter");
  await held(app, "Fast is sour").waitFor();
  await file(app, /- Fast is sour\n\t- From \[\[#\^\w{6}\|Time\]\] and \[\[#\^g\|Grind\]\]\n$/, "Coffee.md");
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
  const label = await placeOf(app.page.locator(".map-label", { hasText: /^Kiln/ }));
  await app.page.mouse.dblclick(label.x - 12, label.y + 10);
  await here("Kiln");
  await loose(app, "a").waitFor();
  assert.deepEqual(await names(app), ["slow", "hot", "a"]);
  assert.equal(await app.page.locator(".map-name").innerText(), "b");
  await app.page.locator(".map-trail button", { hasText: /^a$/ }).click();
  await loose(app, "Grind").dblclick();
  await here("fine");
});

test("a click shows one card, and the next click another, while the map stays", async (t) => {
  const app = await open(t, { "a.md": "- a\n\t- b\n\t- e\n- f\n\t- g\n" });
  const core = () => app.page.locator(".idea.core .idea-title").allInnerTexts();
  await loose(app, "a").click();
  await loose(app, "f").click();
  assert.deepEqual([await core(), await names(app)], [["f"], ["a"]]);
  assert.equal(await app.page.locator(".map-choices").count(), 0);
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

test("a held card has the page's own cards first, and piles of other notes that share its words", async (t) => {
  const app = await open(t, { "a.md": "- She never learned to swim\n- Nobody asks\n", "Aunt.md": "My aunt taught us to swim.\n", "Island.md": "- Children swim early\n", "Leo.md": "- Leo learned a knot\n" });
  await loose(app, "She never").click();
  await app.page.locator(".map-pile").nth(1).waitFor();
  assert.deepEqual(await app.page.locator(".map-apart:visible").allInnerTexts(), ["On this page", "In your other notes"]);
  await app.page.getByRole("button", { name: /^Show 2 cards with swim/ }).click();
  assert.deepEqual((await names(app)).toSorted(), ["Children swim early", "My aunt taught us to swim.", "Nobody asks"]);
  await meet(app, "My aunt");
  await button(app, "Drop in").click();
  await file(app, /swim\n {2}My aunt taught us to swim\. \[\[Aunt#\^\w{6}\|↗\]\]\n- Nobody/);
  await button(app, "Put them back").click();
  await app.page.getByRole("button", { name: /^Show 1 card with swim from Island$/ }).waitFor();
  assert.equal(await app.page.locator(".map-shelf", { hasText: "My aunt" }).count(), 0, "what is in it already isn't offered again");
});

/** Drags a card of the second level onto the one above. */
async function raise(app: App, name: string): Promise<void> {
  const from = await placeOf(loose(app, name));
  const level = await app.page.evaluate(() => {
    const box = document.querySelector(".map-plates")!.getBoundingClientRect();
    const corner = document.querySelector(".map-ground")!.getAttribute("d")!.split("Z")[1]!.match(/^M([\d.]+) ([\d.]+)/)!;
    return [box.x + Number(corner[1]) + 12, box.y + Number(corner[2])] as const;
  });
  await app.page.mouse.move(from.x + 40, from.y + 40);
  await app.page.mouse.down();
  await app.page.mouse.move(...level, { steps: 8 });
  await app.page.mouse.up();
}

test("a card dragged onto the level above comes out of the one it is in", async (t) => {
  const app = await open(t, { "a.md": "- Anna\n\t- waits\n\t- swims\n\t\t- badly\n- Leo\n" });
  await plate(app, 2);
  await raise(app, "swims");
  await file(app, "- Anna\n\t- waits\n- swims\n\t- badly\n- Leo\n");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, "- Anna\n\t- waits\n\t- swims\n\t\t- badly\n- Leo\n");
});

test("a card whose words went into another lies behind it here too, and the level above lets go of it", async (t) => {
  const note = "- Grind\n\t- fine\n\t- Warm it [[#^heatid|↗]]\n- Time\n- Heat ^heatid\n";
  const app = await open(t, { "a.md": note });
  assert.deepEqual(await names(app), ["Grind", "Time"]);
  await plate(app, 2);
  await raise(app, "Heat");
  await file(app, note.replace(" [[#^heatid|↗]]", ""));
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, note);
});
