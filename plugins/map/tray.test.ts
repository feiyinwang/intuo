import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { type App, atRest, launch, placeOf } from "../../tools/page.ts";

const PAGE = "- She never learned to swim\n- Nobody asks\n";
const AUNT = { "Aunt.md": "My aunt taught us to swim.\n" };
const pill = (app: App) => app.page.locator(".map-invite");
const lying = (app: App, words: string) => app.page.locator(".tray .idea", { hasText: words });
const opened = (app: App) => app.page.locator(".stage.on-top");

/** Opens a card of a note, with other notes that have some of its words. */
async function open(t: TestContext, notes: Record<string, string>, title = "She never learned to swim", size?: { width: number; height: number }): Promise<App> {
  const app = await launch({ "a.md": PAGE, ...notes }, size);
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.page.emulateMedia({ reducedMotion: "reduce" });
  await app.start("/?note=a.md");
  await app.cards.filter({ hasText: title }).click();
  return app;
}
/** Carries a card over the open one. */
async function carry(app: App, words: string): Promise<void> {
  if (!(await app.page.locator(".tray").count())) await pill(app).click();
  const [from, to] = [await placeOf(lying(app, words)), await placeOf(opened(app))];
  await app.page.mouse.move(from.x + 40, from.y + 30);
  await app.page.mouse.down();
  await app.page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 6 });
}
async function drop(app: App, words: string): Promise<void> {
  await carry(app, words);
  await app.page.mouse.up();
}
/** A note, with every new name written as `new`. */
const read = (app: App, path = "a.md") => app.read(path).replace(/\^[a-z0-9]{6}\b/g, "^new");
async function file(app: App, wanted: string, path = "a.md"): Promise<void> {
  for (let tries = 0; read(app, path) !== wanted && tries < 150; tries++) await app.page.waitForTimeout(20);
  assert.equal(read(app, path), wanted);
}

test("under an open card lies one sentence of another note, and a click brings its cards", async (t) => {
  const app = await open(t, { ...AUNT, "Island.md": "- Children swim early\n- Bread\n", "Lamp.md": "- Lamp\n" });
  assert.match(await pill(app).innerText(), /swim[^]*1 more$/);
  await pill(app).click();
  assert.deepEqual((await app.page.locator(".tray .idea-title").allInnerTexts()).toSorted(), ["Children swim early", "My aunt taught us to swim."]);
  await pill(app).click();
  assert.equal(await app.page.locator(".tray").count(), 0);
  assert.equal(app.read("a.md"), PAGE);
});

test("nothing lies there when no other note has a word of the card", async (t) => {
  const app = await open(t, { "Lamp.md": "- Lamp and the and she never\n" });
  await opened(app).waitFor();
  await app.page.waitForTimeout(900);
  assert.equal(await pill(app).count(), 0);
});

test("many cards lie in piles first, one for each word", async (t) => {
  const app = await open(t, Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`Note ${index}.md`, index < 5 ? `- They swim at ${index}\n` : `- Leo learned number ${index}\n`])));
  await pill(app).click();
  await app.page.getByRole("button", { name: /^Show 5 cards with swim/ }).click();
  assert.equal(await app.page.locator(".tray .idea").count(), 5);
});

test("Chinese words are found too", async (t) => {
  const app = await open(t, { "a.md": "- 她从来没学过游泳\n- 没有人问\n", "岛.md": "岛上的孩子先会游泳再会认字。\n" }, "她从来没学过游泳");
  assert.match(await pill(app).innerText(), /游泳/);
});

test("dropped words go on behind the card's own, ready to write on, and stay where they came from", async (t) => {
  const app = await open(t, AUNT);
  await drop(app, "My aunt");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim. [[Aunt#^new|↗]]\n- Nobody asks\n");
  await file(app, "My aunt taught us to swim. ^new\n", "Aunt.md");
  assert.doesNotMatch(await opened(app).innerText(), /↗|\[\[|\^/);
  await app.page.keyboard.type(" I believed her.");
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.type("So I jumped.");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim. I believed her. [[Aunt#^new|↗]]\n  So I jumped.\n- Nobody asks\n");
  await opened(app).locator(".cm-line", { hasText: "My aunt" }).click({ modifiers: ["ControlOrMeta"] });
  await app.page.locator(".pane.active .pane-title", { hasText: "Aunt" }).waitFor();
  assert.ok(await opened(app).first().isVisible(), "the card stays open beside it");
});

const SHAPES: { what: string; page?: string; title?: string; from: string; words: string; becomes: string }[] = [
  { what: "code keeps its spaces", from: "- How to swim\n  ```\n  kick();\n    glide();\n  ```\n", words: "How to swim", becomes: "- She never learned to swim\n  How to swim [[From#^new|↗]]\n  ```\n  kick();\n    glide();\n  ```\n- Nobody asks\n" },
  { what: "a section keeps its heading, paragraphs and list", from: "## Swim school\n\nThe first day was cold.\n\n- Towel\n- [ ] Goggles\n\n## Bread\n", words: "Swim school", becomes: "- She never learned to swim\n  - ## Swim school\n\n    The first day was cold.\n\n    - Towel\n    - Goggles [[From#Swim school|↗]]\n- Nobody asks\n" },
  { what: "a list goes on", page: "- She never learned to swim\n\t- Not even here\n- Nobody asks\n", from: "My aunt taught us to swim.\n", words: "My aunt", becomes: "- She never learned to swim\n\t- Not even here\n\t- My aunt taught us to swim. [[From#^new|↗]]\n- Nobody asks\n" },
  { what: "numbers count on", page: "1. Learn to swim\n2. Leave\n\n- Nobody asks\n", title: "Learn to swim", from: "My aunt taught us to swim.\n", words: "My aunt", becomes: "1. Learn to swim\n2. Leave\n3. My aunt taught us to swim. [[From#^new|↗]]\n\n- Nobody asks\n" },
  { what: "a section goes on with a paragraph", page: "## The swim chapter\n\nShe never learned.\n\n## Other\n\nText\n", title: "The swim chapter", from: "My aunt taught us to swim.\n", words: "My aunt", becomes: "## The swim chapter\n\nShe never learned.\n\nMy aunt taught us to swim. [[From#^new|↗]]\n\n## Other\n\nText\n" },
];
for (const { what, page = PAGE, title, from, words, becomes } of SHAPES) {
  test(`dropped in: ${what}`, async (t) => {
    const app = await open(t, { "a.md": page, "From.md": from }, title);
    await drop(app, words);
    await file(app, becomes);
  });
}

test("a note that no link can name gives its words only", async (t) => {
  const app = await open(t, { "Draft [old] #2.md": "My aunt taught us to swim.\n" });
  await drop(app, "My aunt");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim.\n- Nobody asks\n");
  await pill(app).waitFor({ state: "hidden" });
});

test("⌘Z and Undo take the words out again, and the card is offered again", async (t) => {
  const app = await open(t, AUNT);
  await drop(app, "My aunt");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim. [[Aunt#^new|↗]]\n- Nobody asks\n");
  await app.page.keyboard.press("ControlOrMeta+z");
  await file(app, PAGE);
  assert.ok(await opened(app).isVisible(), "the card stays open");
  await lying(app, "My aunt").waitFor();
  await drop(app, "My aunt");
  await app.page.getByRole("button", { name: "Undo" }).click();
  await file(app, PAGE);
  await lying(app, "My aunt").waitFor();
});

test("the mark goes with its words, stays with both halves, and never leaves the app", async (t) => {
  const app = await open(t, { ...AUNT, "Island.md": "- Children swim early\n" });
  const { keyboard } = app.page;
  await drop(app, "My aunt");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim. [[Aunt#^new|↗]]\n- Nobody asks\n");
  await drop(app, "Children");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim. [[Aunt#^new|↗]]\n  Children swim early [[Island#^new|↗]]\n- Nobody asks\n");
  await keyboard.press("Home");
  await keyboard.press("Backspace");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim. Children swim early [[Aunt#^new|↗]] [[Island#^new|↗]]\n- Nobody asks\n");
  const copied = await app.page.evaluate(() => {
    const data = new DataTransfer();
    const text = document.querySelector<HTMLElement>(".stage.on-top .cm-content")!;
    text.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
    return data.getData("text/plain");
  });
  assert.doesNotMatch(copied, /↗/);
  await keyboard.press("End");
  await keyboard.press("Shift+Home");
  await keyboard.press("Backspace");
  await file(app, "- She never learned to swim\n  \n- Nobody asks\n");
});

test("another app can change the other note, or take it away", async (t) => {
  const app = await open(t, { ...AUNT, "Island.md": "- Children swim early\n" });
  await pill(app).click();
  await app.writeOutside("Aunt.md", "A line about bread.\n\nMy aunt taught us to swim.\n");
  await drop(app, "My aunt");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim. [[Aunt#^new|↗]]\n- Nobody asks\n");
  rmSync(app.file("Island.md"));
  await drop(app, "Children");
  await app.page.locator(".notice", { hasText: "Island isn’t there any more" }).waitFor();
  assert.equal(existsSync(app.file("Island.md")), false);
});

test("the keyboard does it all, and Escape puts a carried card back", async (t) => {
  const app = await open(t, { ...AUNT, "Island.md": "- Children swim early\n" });
  const { keyboard } = app.page;
  await carry(app, "My aunt");
  await keyboard.press("Escape");
  await app.page.mouse.up();
  assert.equal(await app.page.locator(".tray .idea").count(), 2);
  assert.equal(app.read("a.md"), PAGE);
  await lying(app, "My aunt").focus();
  await keyboard.press("Enter");
  await keyboard.press("Enter");
  await file(app, "- She never learned to swim\n  My aunt taught us to swim. [[Aunt#^new|↗]]\n- Nobody asks\n");
  await app.page.waitForFunction(() => document.activeElement?.closest(".tray .idea"));
  await keyboard.press("Escape");
  await app.page.locator(".tray").waitFor({ state: "detached" });
  assert.ok(await opened(app).isVisible());
});

test("a rest over the open card opens the two tabs, and Combine makes a card on this page", async (t) => {
  const app = await open(t, AUNT);
  await carry(app, "My aunt");
  await atRest(app.page.locator(".choice-tabs"));
  const { x, y, width } = await placeOf(opened(app));
  await app.page.mouse.move(x + width / 2 + 20, y + 40, { steps: 4 });
  await app.page.mouse.up();
  await app.page.locator(".meet textarea").waitFor();
  await app.page.keyboard.type("Everyone can but her");
  await app.page.keyboard.press("Enter");
  await file(app, "- She never learned to swim ^new\n- Nobody asks\n- Everyone can but her\n  - From [[Aunt#^new|My aunt taught us to swim.]] and [[#^new|She never learned to swim]]\n");
});

test("a note that can only be read is offered nothing, and gives nothing", async (t) => {
  const binary = (text: string) => Buffer.concat([Buffer.from(text), Buffer.from([0xff, 0x0a])]) as unknown as string;
  const app = await open(t, { "a.md": binary(PAGE), ...AUNT });
  await opened(app).waitFor();
  await app.page.waitForTimeout(900);
  assert.equal(await pill(app).count(), 0);
  const other = await open(t, { "Aunt.md": binary("- They swim\n") });
  await opened(other).waitFor();
  await other.page.waitForTimeout(900);
  assert.equal(await pill(other).count(), 0);
});

test("it all fits a phone", async (t) => {
  const app = await open(t, AUNT, undefined, { width: 375, height: 700 });
  await pill(app).click();
  await lying(app, "My aunt").waitFor();
  assert.ok(await app.page.evaluate(() => [...document.querySelectorAll(".map-invite, .tray, .tray .idea")].every((one) => one.getBoundingClientRect().left >= 0 && one.getBoundingClientRect().right <= innerWidth)));
});
