import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

const TRIP = "The plan.\n\n- Buy a bike\n\t- check the size\n\t- ask Tom\n\t\t- his shop is on Main St\n- Train\n- Passport\n\n## Later\n\nSlow down\n";

async function open(t: TestContext): Promise<App> {
  const app = await launch({ "a.md": TRIP });
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.cards.first().waitFor();
  return app;
}
const saved = async (app: App, text: string) => {
  for (let tries = 0; app.read("a.md") !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), text);
};
const titles = (app: App) => app.cards.locator(".card-title").allInnerTexts();
const card = (app: App, text: string) => app.cards.filter({ hasText: text });

test("opening and closing cards changes nothing in the file", async (t) => {
  const app = await open(t);
  assert.deepEqual(await titles(app), ["Buy a bike", "Train", "Passport", "Later"]);
  await card(app, "Buy a bike").click();
  await app.page.locator(".inner-row .card", { hasText: "ask Tom" }).click();
  await app.lines.filter({ hasText: "his shop is on Main St" }).waitFor();
  await app.page.keyboard.press("Escape");
  await app.page.locator(".open-card").first().waitFor({ state: "detached" });
  assert.equal((await titles(app)).length, 4);
  await app.page.keyboard.press("ControlOrMeta+Shift+t");
  assert.equal((await titles(app)).length, 0);
  await app.page.keyboard.press("ControlOrMeta+Shift+t");
  assert.equal((await titles(app)).length, 4);
  await app.page.waitForTimeout(600);
  assert.equal(app.read("a.md"), TRIP);
});

test("text in an open card is edited in place", async (t) => {
  const app = await open(t);
  await card(app, "Buy a bike").click();
  await app.lines.filter({ hasText: "check the size" }).click();
  await app.page.keyboard.press("End");
  await app.page.keyboard.type(" twice");
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.type("and pay");
  await saved(app, TRIP.replace("check the size", "check the size twice\n\t- and pay"));
});

test("a deleted card comes back with Undo", async (t) => {
  const app = await open(t);
  await card(app, "Train").getByRole("button", { name: "Delete card" }).click();
  await saved(app, TRIP.replace("- Train\n", ""));
  await app.page.getByRole("button", { name: "Undo" }).click();
  await saved(app, TRIP);
  assert.equal((await titles(app)).length, 4);
});

test("dragging to an edge moves a card, and to the middle joins it", async (t) => {
  const app = await open(t);
  const { mouse } = app.page;
  const drag = async (from: string, onto: string, part: number) => {
    const [a, b] = [(await card(app, from).boundingBox())!, (await card(app, onto).boundingBox())!];
    await mouse.move(a.x + 40, a.y + 20);
    await mouse.down();
    await mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await mouse.move(b.x + b.width * part, b.y + b.height / 2);
    await mouse.up();
  };
  await drag("Passport", "Buy a bike", 0.05);
  await saved(app, TRIP.replace("- Passport\n", "").replace("- Buy", "- Passport\n- Buy"));
  assert.equal(await app.page.locator(".open-card").count(), 0, "a drag is not a click");
  await drag("Train", "Passport", 0.5);
  let id = "";
  for (let tries = 0; !id && tries < 100; tries++, await app.page.waitForTimeout(20)) id = /Train \^(\w{6})/.exec(app.read("a.md"))?.[1] ?? "";
  await saved(app, TRIP.replace("- Train\n- Passport\n", `- Train ^${id}\n`).replace("- Buy", `- Passport\n  Train [[#^${id}|↗]]\n- Buy`));
  assert.match(await app.page.locator(".open-card-first").innerText(), /Passport/, "the words are there to write on");
});

test("keys walk through the cards", async (t) => {
  const app = await open(t);
  await card(app, "Buy a bike").focus();
  await app.page.keyboard.press("ArrowRight");
  await app.page.keyboard.press("Enter");
  await app.page.getByText("Add to Train").waitFor();
});

test("the open card fills the page and Escape goes back one step at a time", async (t) => {
  const app = await open(t);
  await card(app, "Buy a bike").click();
  await app.page.keyboard.press("ControlOrMeta+p");
  await app.page.keyboard.type("fill the page");
  await app.page.keyboard.press("Enter");
  await app.page.locator(".whole-page").waitFor();
  await app.lines.filter({ hasText: "check the size" }).click();
  await app.page.keyboard.press("Escape");
  assert.equal(await app.page.locator(".behind .card").count(), 4, "back to the card, with the note behind it");
  await app.page.keyboard.press("Escape");
  assert.equal(await app.page.locator(".open-card").count(), 0);
});

test("a card inside the open one can be deleted", async (t) => {
  const app = await open(t);
  await card(app, "Buy a bike").click();
  await app.page.locator(".inner-row .card").getByRole("button", { name: "Delete card" }).click();
  await saved(app, TRIP.replace("\t- ask Tom\n\t\t- his shop is on Main St\n", ""));
  await app.page.getByText("Add to Buy a bike").waitFor();
});

test("the mouse closes an open card, beside it or on its button", async (t) => {
  const app = await open(t);
  const closed = () => app.page.locator(".open-card").first().waitFor({ state: "detached" });
  await card(app, "Buy a bike").click();
  await app.page.getByRole("button", { name: "Close" }).click();
  await closed();
  assert.ok(await card(app, "Buy a bike").evaluate((one) => one === document.activeElement));
  await card(app, "Buy a bike").click();
  await app.page.mouse.click(300, 560);
  await closed();
  assert.equal((await titles(app)).length, 4, "a click on another card only closes");
});

test("a small plus adds a line between two lines, and one at the end of an inner card", async (t) => {
  const app = await open(t);
  await card(app, "Buy a bike").click();
  const line = (await app.lines.filter({ hasText: "check the size" }).boundingBox())!;
  await app.page.mouse.move(line.x + line.width / 2, line.y + line.height - 2);
  await app.page.getByRole("button", { name: "Add a line here" }).click();
  await app.page.keyboard.type("two locks");
  const one = TRIP.replace("check the size", "check the size\n\t- two locks");
  await saved(app, one);
  await app.page.locator(".inner-row .card").getByRole("button", { name: "Add to ask Tom" }).click();
  await app.page.keyboard.type("closed on Monday");
  await saved(app, one.replace("Main St", "Main St\n\t\t- closed on Monday"));
});

test("a card without a neighbour keeps the width of half a row", async (t) => {
  const app = await open(t);
  const wide = (text: string) => card(app, text).evaluate((one: HTMLElement) => [one.offsetWidth, one.closest<HTMLElement>(".card-row")!.offsetWidth] as const);
  const [[first], [last, row]] = [await wide("Buy a bike"), await wide("Slow down")];
  assert.equal(last, first);
  assert.ok(last < row / 2);
});

test("a new line at the end of an open card stays in it", async (t) => {
  const app = await open(t);
  await card(app, "Buy a bike").click();
  await app.page.locator(".inner-row .card").click();
  await app.lines.filter({ hasText: "his shop" }).click();
  await app.page.keyboard.press("End");
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.type("closed");
  await saved(app, TRIP.replace("Main St", "Main St\n\t\t- closed"));
});

test("on a phone every card has a row of its own, in sight", async (t) => {
  const app = await open(t);
  await app.page.setViewportSize({ width: 375, height: 700 });
  const [first, next] = [(await card(app, "Buy a bike").boundingBox())!, (await app.cards.nth(1).boundingBox())!];
  assert.ok(next.y > first.y + first.height && next.x + next.width <= 375, JSON.stringify(next));
});
