import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

const SHOP = "- Shop plan\n\t- open in May\n\t- # Loops\n\t- Write a post\n\t- Share it\n\t\t- ask Tom\n\t- # Money\n\t\t- rent\n\t\t- ## Later\n\t\t- a loan\n\t- # Still empty\n- Other\n";

async function openShop(t: TestContext): Promise<App> {
  const app = await launch({ "a.md": SHOP });
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.cards.filter({ hasText: "Shop plan" }).click();
  await app.page.locator(".inner-row .card").first().waitFor();
  return app;
}
const small = (app: App) => app.page.locator(".inner-row .card");

test("in an open card each heading is a small card, and the file stays as it was", async (t) => {
  const app = await openShop(t);
  assert.deepEqual(await small(app).locator(".card-title").allInnerTexts(), ["Loops", "Money"]);
  assert.equal(await app.lines.filter({ hasText: "Still empty" }).innerText(), " Still empty");
  await small(app).filter({ hasText: "Money" }).click();
  await app.lines.filter({ hasText: "a loan" }).waitFor();
  assert.equal(await app.page.locator(".title-1").first().innerText(), " Money");
  assert.equal(await app.page.locator(".title-2").innerText(), " Later");
  await app.page.keyboard.press("Escape");
  await app.page.locator(".open-card").first().waitFor({ state: "detached" });
  await app.page.waitForTimeout(600);
  assert.equal(app.read("a.md"), SHOP);
});

test("plus on a heading's card adds a line beside the others under it", async (t) => {
  const app = await openShop(t);
  await small(app).filter({ hasText: "Loops" }).getByRole("button", { name: "Add to Loops" }).click();
  await app.page.keyboard.type("Reply to all");
  const wanted = SHOP.replace("\t\t- ask Tom\n", "\t\t- ask Tom\n\t- Reply to all\n");
  for (let tries = 0; app.read("a.md") !== wanted && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), wanted);
});
