import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

const TRIP = "The plan.\n\n- Buy a bike\n\t- check the size\n- Passport\n";

async function open(t: TestContext, text: string, size?: { width: number; height: number }): Promise<App> {
  const app = await launch({ "a.md": text, "b.md": "other" }, size);
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.page.locator(".box").waitFor();
  return app;
}

const saved = async (app: App, text: string) => {
  for (let tries = 0; app.read("a.md") !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), text);
};
const inBox = (app: App) => app.page.locator(".box .cm-content").innerText();

test("an idea with points becomes a card at the end, and ⌘Z puts it back in the box", async (t) => {
  const app = await open(t, TRIP);
  const { keyboard } = app.page;
  await keyboard.type("Book the train");
  await keyboard.press("Enter");
  await keyboard.press("Tab");
  await keyboard.type("window seat 靠窗");
  await keyboard.press("ControlOrMeta+Enter");
  await saved(app, `${TRIP.trimEnd()}\n- Book the train\n\t- window seat 靠窗\n`);
  assert.equal(await app.cards.count(), 3);
  await keyboard.press("ControlOrMeta+z");
  await saved(app, TRIP);
  assert.match(await inBox(app), /Book the train\n.*window seat 靠窗/s);
});

test("Enter on an empty line steps out, then sends", async (t) => {
  const app = await open(t, "");
  for (const key of ["O", "n", "e", "Enter", "Tab", "a", "Enter", "Enter", "Enter"]) await app.page.keyboard.press(key);
  await saved(app, "- One\n  - a");
  assert.match(await inBox(app), /^Write an idea/);
});

test("words go into the open card until it is let go", async (t) => {
  const app = await open(t, TRIP);
  await app.cards.filter({ hasText: "Buy a bike" }).click();
  await app.page.getByText("Add to Buy a bike").waitFor();
  await app.page.keyboard.type("ask Tom");
  await app.page.keyboard.press("ControlOrMeta+Enter");
  const added = "The plan.\n\n- Buy a bike\n\t- check the size\n\t- ask Tom\n- Passport\n";
  await saved(app, added);
  await app.page.getByRole("button", { name: "Write a new card instead" }).click();
  await app.page.keyboard.type("New");
  await app.page.getByRole("button", { name: "Send" }).click();
  await saved(app, `${added}- New\n`);
});

test("the plus sends the next words into that card, once", async (t) => {
  const app = await open(t, TRIP);
  await app.cards.filter({ hasText: "Passport" }).getByRole("button", { name: "Add to Passport" }).click();
  await app.page.getByText("Add to Passport").waitFor();
  await app.page.keyboard.type("photo");
  await app.page.keyboard.press("ControlOrMeta+Enter");
  await saved(app, `${TRIP}\t- photo\n`);
  assert.equal(await app.page.locator(".open-card").count(), 0);
  assert.equal(await app.page.locator(".box-target").innerText(), "");
  await app.page.keyboard.type("New");
  await app.page.keyboard.press("ControlOrMeta+Enter");
  await saved(app, `${TRIP}\t- photo\n- New\n`);
});

test("unsent words are there after another note and after a crash", async (t) => {
  const app = await open(t, TRIP);
  await app.page.keyboard.type("half an id");
  await app.page.waitForTimeout(150);
  await app.crash();
  await app.start("/?note=b.md");
  await app.page.locator(".box").waitFor();
  assert.doesNotMatch(await inBox(app), /half/);
  await app.start("/?note=a.md");
  await app.page.locator(".box").getByText("half an id").waitFor();
  assert.match(await inBox(app), /half an id/);
  assert.equal(app.read("a.md"), TRIP);
});

test("sending works by touch size too", async (t) => {
  const app = await open(t, TRIP, { width: 375, height: 700 });
  await app.page.keyboard.type("From the phone");
  await app.page.getByRole("button", { name: "Send" }).click();
  await saved(app, `${TRIP}- From the phone\n`);
  assert.ok(await app.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test("a card sent into a long note is not hidden by the box over it", async (t) => {
  const app = await open(t, Array.from({ length: 30 }, (_, index) => `- Idea ${index}\n`).join(""));
  await app.page.keyboard.type("The last one");
  await app.page.keyboard.press("ControlOrMeta+Enter");
  const sent = app.cards.filter({ hasText: "The last one" });
  await sent.waitFor();
  await app.page.waitForTimeout(700);
  const [card, box, page] = [(await sent.boundingBox())!, (await app.page.locator(".box").boundingBox())!, (await app.page.locator(".stage").boundingBox())!];
  assert.ok(card.y + card.height <= box.y, `${card.y + card.height} ${box.y}`);
  assert.ok(page.y + page.height > box.y + box.height, "the note goes on under the box");
});

test("the send button is off until there is something to send", async (t) => {
  const app = await open(t, TRIP);
  const send = app.page.getByRole("button", { name: "Send" });
  assert.ok(await send.isDisabled());
  await app.page.keyboard.type("  ");
  assert.ok(await send.isDisabled(), "spaces are nothing to send");
  await app.page.keyboard.type("Hi");
  assert.ok(await send.isEnabled());
  await send.click();
  await saved(app, `${TRIP}- Hi\n`);
  assert.ok(await send.isDisabled());
});

test("a dash and a space make a bullet, Enter goes on with it and Backspace takes it away", async (t) => {
  const app = await open(t, TRIP);
  const { keyboard } = app.page;
  const bullets = app.page.locator(".box .marker");
  await keyboard.type("Pack");
  await keyboard.press("Enter");
  await keyboard.type("-");
  assert.equal(await bullets.count(), 0, "a dash alone can still become something else");
  await keyboard.type(" shoes");
  await keyboard.press("Enter");
  await keyboard.press("Tab");
  await keyboard.type("laces");
  assert.match(await inBox(app), /^Pack\n•\s*shoes\n•\s*laces$/);
  const [one, two] = await bullets.evaluateAll((all) => all.map((marker) => marker.getBoundingClientRect().x));
  assert.ok(two! > one!, "Tab goes one deeper");
  await keyboard.press("Enter");
  assert.equal(await bullets.count(), 3);
  await keyboard.press("Backspace");
  await keyboard.press("Backspace");
  assert.equal(await bullets.count(), 2);
  await keyboard.press("Enter");
  await saved(app, `${TRIP.trimEnd()}\n- Pack\n\t- shoes\n\t\t- laces\n`);
});

test("a bullet without words can't be sent", async (t) => {
  const app = await open(t, TRIP);
  await app.page.keyboard.type("- ");
  assert.equal(await app.page.locator(".box .marker").count(), 1);
  assert.ok(await app.page.getByRole("button", { name: "Send" }).isDisabled());
  await app.page.keyboard.press("Enter");
  assert.match(await inBox(app), /^Write an idea/);
  assert.equal(app.read("a.md"), TRIP);
});
