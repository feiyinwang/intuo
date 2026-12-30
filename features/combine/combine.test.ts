import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { type App, atRest, launch } from "../../tools/page.ts";
import { dayName } from "../daily/dates.ts";

const TODAY = `${dayName(new Date())}.md`;
const DAY = "- Tea\n- Dough\n\t- twenty minutes\n- Walks ^walk\n- Lamp\n";
const field = (app: App) => app.page.locator(".meet textarea");
const card = (app: App, text: string) => app.cards.filter({ has: app.page.locator(".card-title", { hasText: text }) });

async function open(t: TestContext, notes: Record<string, string>, path: string, size?: { width: number; height: number }): Promise<App> {
  const app = await launch(notes, size);
  t.after(() => app.close());
  await app.start(`/?note=${path}`);
  await app.cards.first().waitFor();
  return app;
}
const saved = async (app: App, path: string, text: RegExp | string) => {
  const read = () => { try { return app.read(path); } catch { return ""; } };
  // A name is made up each time.
  const now = () => (typeof text === "string" && text.includes("^id") ? read().replace(/\^\w{6}\b/g, "^id") : read());
  const right = () => (typeof text === "string" ? now() === text : text.test(now()));
  for (let tries = 0; !right() && tries < 100; tries++) await app.page.waitForTimeout(20);
  if (typeof text === "string") assert.equal(now(), text);
  else assert.match(now(), text);
};
/** Holds one card over the middle of another, and says where. */
async function hold(app: App, one: string, other: string, rest = true): Promise<{ x: number; y: number }> {
  const [from, to] = [(await card(app, one).boundingBox())!, (await card(app, other).boundingBox())!];
  const { mouse } = app.page;
  await mouse.move(from.x + 40, from.y + 30);
  await mouse.down();
  await mouse.move(to.x + to.width / 2 - 30, to.y + to.height / 2, { steps: 6 });
  const at = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  await mouse.move(at.x, at.y, { steps: 3 });
  if (rest) await atRest(app.page.locator(".choice-tabs"));
  return at;
}
async function combine(app: App, one: string, other: string): Promise<void> {
  const { x, y } = await hold(app, one, other);
  await app.page.mouse.move(x + 16, y, { steps: 5 });
  await app.page.mouse.up();
  await field(app).waitFor();
}

test("a quick drop goes inside, and so does the first tab", async (t) => {
  const app = await open(t, { "a.md": DAY }, "a.md");
  await hold(app, "Tea", "Dough", false);
  await app.page.mouse.up();
  await saved(app, "a.md", "- Tea ^id\n- Dough\n\t- twenty minutes\n\t- Tea [[#^id|↗]]\n- Walks ^walk\n- Lamp\n");
  assert.match(await app.page.locator(".notice").innerText(), /^Added\. The card is kept behind it\.\s*Undo$/);
  await app.page.keyboard.press("Escape");
  await app.page.locator(".open-paper").waitFor({ state: "detached" });
  // The paper is still on its way down, over the cards.
  await app.page.waitForTimeout(300);
  await hold(app, "Lamp", "Walks");
  await app.page.mouse.up();
  await saved(app, "a.md", "- Tea ^id\n- Dough\n\t- twenty minutes\n\t- Tea [[#^id|↗]]\n- Walks ^walk\n  Lamp [[#^id|↗]]\n- Lamp ^id\n");
  assert.equal(await app.page.locator(".meet, .choice-tabs").count(), 0);
});

test("without words the two are linked, once, and undo takes it back", async (t) => {
  const app = await open(t, { "a.md": DAY }, "a.md");
  await combine(app, "Tea", "Walks");
  assert.equal(await app.page.locator(".meet .main").innerText(), "Just link them");
  assert.equal(await field(app).evaluate((one) => one === document.activeElement), true);
  await app.page.keyboard.press("Enter");
  await saved(app, "a.md", DAY.replace("- Tea", "- Tea\n\t- Linked to [[#^walk|Walks]]"));
  assert.match(await card(app, "Tea").innerText(), /Linked to Walks/);
  await combine(app, "Walks", "Tea");
  assert.equal(await app.page.locator(".meet .main").isDisabled(), true);
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.press("Escape");
  await field(app).waitFor({ state: "detached" });
  await app.page.locator(".notice .button").click();
  await saved(app, "a.md", DAY);
});

test("words become a card on today's page, and one undo takes back both notes", async (t) => {
  const old = "- one\n";
  const app = await open(t, { "f/a.md": DAY, "g/a.md": "", [`days/${TODAY}`]: old }, "f/a.md");
  await combine(app, "Tea", "Dough");
  await app.page.keyboard.type("Both rest");
  await app.page.keyboard.press("Shift+Enter");
  await app.page.keyboard.type("slowly");
  await app.page.keyboard.press("Enter");
  await saved(app, `days/${TODAY}`, /^- one\n- Both rest\n {2}- slowly\n {2}- From \[\[f\/a#\^(\w{6})\|Tea\]\] and \[\[f\/a#\^(\w{6})\|Dough\]\]\n$/);
  const [tea, dough] = [...app.read(`days/${TODAY}`).matchAll(/\^(\w{6})/g)].map((found) => found[1]);
  await saved(app, "f/a.md", DAY.replace("Tea", `Tea ^${tea}`).replace("Dough", `Dough ^${dough}`));
  assert.match(await app.page.locator(".notice").innerText(), /^New card on today’s page\s*Undo$/);
  await app.page.locator(".notice .button").click();
  await saved(app, "f/a.md", DAY);
  await saved(app, `days/${TODAY}`, old);
});

test("on today's page the new card appears there, and its links open the cards", async (t) => {
  const app = await open(t, { [TODAY]: DAY }, TODAY);
  await combine(app, "Tea", "Walks");
  await app.page.keyboard.type("Both warm");
  await app.page.locator(".meet .main").click();
  await saved(app, TODAY, /- Lamp\n- Both warm\n\t- From \[\[#\^\w{6}\|Tea\]\] and \[\[#\^walk\|Walks\]\]\n$/);
  assert.match(await card(app, "Both warm").innerText(), /2 cards$/);
  assert.equal(await card(app, "Both warm").locator(".sheet").count(), 2);
  assert.doesNotMatch(await card(app, "Both warm").innerText(), /line|From/);
  assert.equal(await app.cards.count(), 3, "Dough, Lamp and the new one");
  await app.page.locator(".notice .button").click();
  await saved(app, TODAY, DAY);
  await app.page.waitForFunction(() => document.querySelectorAll(".card").length === 4);
});

const MADE = "- Tea ^tea\n\t- green\n- Dough\n- Both warm\n\t- From [[#^tea|Tea]] and [[b#^far|Far]]\n- Lamp\n";
const names = (app: App) => app.page.locator(".card .card-title").allInnerTexts();

test("a card lies behind the one made from it, opens from there and goes back there", async (t) => {
  const app = await open(t, { "a.md": MADE, "b.md": "- Near\n- Far ^far\n\t- over the hill\n" }, "a.md");
  assert.deepEqual(await names(app), ["Dough", "Both warm", "Lamp"]);
  await card(app, "Both warm").click();
  assert.deepEqual(await app.page.locator(".source-title").allInnerTexts(), ["Tea", "Far"]);
  await app.page.locator(".source", { hasText: "over the hill" }).waitFor();
  await app.page.locator(".source", { hasText: "Tea" }).click();
  await app.page.locator(".open-card-first", { hasText: "Tea" }).waitFor();
  const close = app.page.getByRole("button", { name: "Close" });
  await close.click();
  await app.page.locator(".open-card-first", { hasText: "Both warm" }).waitFor();
  await close.click();
  await app.page.locator(".open-paper").waitFor({ state: "detached" });
  assert.deepEqual(await names(app), ["Dough", "Both warm", "Lamp"]);
  await card(app, "Both warm").click();
  await app.page.locator(".source", { hasText: "Far" }).click();
  await app.page.locator(".open-card-first", { hasText: "Far" }).waitFor();
  assert.equal(app.read("a.md"), MADE, "looking changes nothing");
});

test("a card can be taken out, and comes back when the one made from it goes", async (t) => {
  const app = await open(t, { "a.md": MADE }, "a.md");
  await card(app, "Both warm").click();
  await app.page.getByRole("button", { name: "Take out Tea" }).click();
  await saved(app, "a.md", MADE.replace("[[#^tea|Tea]] and ", ""));
  assert.deepEqual(await app.page.locator(".source-title").allInnerTexts(), ["Far"]);
  await app.page.locator(".notice .button").click();
  await saved(app, "a.md", MADE);
  await app.page.waitForFunction(() => document.querySelectorAll(".source").length === 2);
  await app.page.getByRole("button", { name: "Close" }).click();
  await card(app, "Both warm").hover();
  await card(app, "Both warm").getByRole("button", { name: "Delete card" }).click();
  await app.page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
  assert.deepEqual(await names(app), ["Tea", "Dough", "Lamp"]);
});

test("a change from outside tucks a card away, and brings it back", async (t) => {
  const app = await open(t, { "a.md": MADE.replace("From", "Like") }, "a.md");
  assert.equal(await app.cards.count(), 4);
  await app.writeOutside("a.md", MADE);
  await app.page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
  await app.writeOutside("a.md", MADE.replace("From", "Like"));
  await app.page.waitForFunction(() => document.querySelectorAll(".card").length === 4);
});

test("a combined card shows the pictures of the two, half each", async (t) => {
  const app = await open(t, { "a.md": "- Tea ^tea\n\t- ![[t.png]]\n- Both\n\t- From [[#^tea|Tea]] and [[b#^far|Far]]\n", "b.md": "- Far ^far\n\t- ![[f.png]]\n" }, "a.md");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  for (const name of ["t.png", "f.png"]) writeFileSync(app.file(name), png);
  await app.start("/?note=a.md");
  await app.page.waitForFunction(() => document.querySelectorAll(".pictures-behind img").length === 2);
  const [one, other] = await app.page.locator(".pictures-behind img").evaluateAll((all) => all.map((image) => image.clientWidth));
  assert.ok(one! > 50 && Math.abs(one! - other!) <= 1);
});

test("words that were put back wait for the same two cards, also after a crash", async (t) => {
  const app = await open(t, { "a.md": DAY }, "a.md");
  await combine(app, "Tea", "Dough");
  await app.page.keyboard.type("half a thought");
  await app.page.keyboard.press("Escape");
  await field(app).waitFor({ state: "detached" });
  await app.page.waitForTimeout(100);
  await app.crash();
  await app.start("/?note=a.md");
  await combine(app, "Dough", "Tea");
  await app.page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".meet textarea")?.value === "half a thought");
  await app.page.mouse.click(600, 760);
  assert.equal(await field(app).count(), 1, "a click beside it doesn't lose words");
  assert.equal(app.read("a.md"), DAY);
});

test("when one card is deleted meanwhile, the words go to the box", async (t) => {
  const app = await open(t, { "a.md": DAY }, "a.md");
  await combine(app, "Tea", "Walks");
  await app.page.keyboard.type("not lost");
  await app.writeOutside("a.md", DAY.replace("- Tea\n", "- New first\n- Tea\n"));
  await app.page.waitForTimeout(200);
  assert.equal(await field(app).count(), 1);
  await app.writeOutside("a.md", DAY.replace("- Walks ^walk\n", ""));
  await field(app).waitFor({ state: "detached" });
  assert.match(await app.page.locator(".notice").innerText(), /“Walks” is gone/);
  assert.match(await app.page.locator(".box").innerText(), /not lost/);
});

test("a note whose name no link can hold is named in plain words, and today's page is made", async (t) => {
  const app = await open(t, { "a [1].md": DAY }, "a [1].md");
  await combine(app, "Tea", "Dough");
  await app.page.keyboard.type("Both rest");
  await app.page.keyboard.press("Enter");
  await saved(app, TODAY, "- Both rest\n  - From Tea and Dough");
  assert.equal(app.read("a [1].md"), DAY);
});

test("an empty card only goes inside", async (t) => {
  const app = await open(t, { "a.md": "- Tea\n- \n\t- inside\n" }, "a.md");
  const [from, to] = [(await app.cards.nth(0).boundingBox())!, (await app.cards.nth(1).boundingBox())!];
  await app.page.mouse.move(from.x + 40, from.y + 30);
  await app.page.mouse.down();
  await app.page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 });
  await app.page.waitForTimeout(300);
  assert.equal(await app.page.locator(".choice-tabs").count(), 0);
  await app.page.mouse.up();
  await saved(app, "a.md", "- Tea ^id\n- \n\t- inside\n\t- Tea [[#^id|↗]]\n");
});

test("nothing is written when today's page can only be read", async (t) => {
  const app = await open(t, { "a.md": DAY, [TODAY]: "" }, "a.md");
  writeFileSync(app.file(TODAY), new Uint8Array([0xff, 0xfe, 0x41, 0x00]));
  await combine(app, "Tea", "Dough");
  await app.page.keyboard.type("Both rest");
  await app.page.keyboard.press("Enter");
  await app.page.locator(".notice", { hasText: "can only be read" }).waitFor();
  assert.equal(await field(app).inputValue(), "Both rest");
  assert.equal(app.read("a.md"), DAY);
});

test("leaving the page closes the question, and the words wait", async (t) => {
  const app = await open(t, { "a.md": DAY, "b.md": "- other\n" }, "a.md");
  await combine(app, "Tea", "Dough");
  await app.page.keyboard.type("later");
  await app.page.keyboard.press("ControlOrMeta+t");
  await field(app).waitFor({ state: "detached" });
  await app.page.getByRole("button", { name: "Back" }).click();
  await combine(app, "Tea", "Dough");
  await app.page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".meet textarea")?.value === "later");
});

test("Enter that picks a Chinese word doesn't send", async (t) => {
  const app = await open(t, { "a.md": DAY }, "a.md");
  await combine(app, "Tea", "Dough");
  await field(app).evaluate((one) => {
    for (const how of [{ isComposing: true }, { keyCode: 229 }]) for (const key of ["Enter", "Escape"]) one.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...how }));
  });
  assert.equal(await field(app).count(), 1);
});

test("the question fits a small window, long words and long cards", async (t) => {
  const long = "word ".repeat(300).trim();
  const app = await open(t, { "a.md": `- ${long}\n- ${"长".repeat(400)}\n- Lamp\n` }, "a.md", { width: 640, height: 480 });
  await combine(app, "word", "长");
  await field(app).fill("line\n".repeat(60));
  const { width, height } = (await app.page.locator(".meet").boundingBox())!;
  const overflow = await app.page.locator(".meet").evaluate((one) => one.scrollWidth - one.clientWidth);
  assert.equal(overflow, 0, `${width} by ${height}`);
  await app.page.locator(".meet .main").scrollIntoViewIfNeeded();
  assert.ok((await field(app).boundingBox())!.height <= 480 * 0.41);
  await app.page.setViewportSize({ width: 375, height: 600 });
  assert.equal(await app.page.locator(".meet").evaluate((one) => one.scrollWidth - one.clientWidth), 0);
});

test("a small move to the side switches the tabs, and back, from anywhere", async (t) => {
  const app = await open(t, { "a.md": DAY }, "a.md");
  const { x, y } = await hold(app, "Tea", "Dough");
  const picked = () => app.page.locator(".choice-tabs").getAttribute("data-choice");
  for (const [side, wanted] of [[10, "into"], [16, "combine"], [80, "combine"], [70, "combine"], [64, "into"], [40, "into"], [56, "combine"], [38, "into"]] as const) {
    await app.page.mouse.move(x + side, y);
    assert.equal(await picked(), wanted, `${side} from where it rested`);
  }
  const [tabs, below] = [(await app.page.locator(".choice-tabs").boundingBox())!, (await card(app, "Dough").locator(".card-title").boundingBox())!];
  assert.ok(tabs.y + tabs.height <= below.y, "the title below stays readable");
  await app.page.mouse.up();
  await saved(app, "a.md", "- Tea ^id\n- Dough\n\t- twenty minutes\n\t- Tea [[#^id|↗]]\n- Walks ^walk\n- Lamp\n");
});

test("the tabs stay in the window, and close when the card moves on", async (t) => {
  const app = await open(t, { "a.md": DAY }, "a.md", { width: 420, height: 700 });
  await hold(app, "Tea", "Walks");
  const { x, y, width } = (await app.page.locator(".choice-tabs").boundingBox())!;
  assert.ok(x >= 0 && y >= 0 && x + width <= 420, `at ${x}, ${y}`);
  await app.page.mouse.move(210, 660, { steps: 6 });
  assert.equal(await app.page.locator(".choice-tabs").count(), 0);
  await app.page.keyboard.press("Escape");
  await app.page.mouse.up();
  assert.equal(app.read("a.md"), DAY);
});
