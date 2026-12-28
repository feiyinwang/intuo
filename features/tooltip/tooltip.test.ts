import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type App, launch } from "../../tools/page.ts";

let app: App;
before(async () => {
  app = await launch({ "One.md": "- an idea\n" });
  await app.start("/?note=One.md");
  await app.cards.first().waitFor();
});
after(() => app.close());

const tip = () => app.page.getByRole("tooltip");
const button = (name: string) => app.page.getByRole("button", { name, exact: true });

test("resting on an icon says what it does and its shortcut, inside the window", async () => {
  for (const [name, keys] of [["Sidebar", "\\"], ["Search", "O"], ["Side panel", "]"]] as const) {
    await button(name).hover();
    await tip().filter({ hasText: name }).waitFor();
    assert.ok((await tip().innerText()).endsWith(keys), name);
    const { x, width } = (await tip().boundingBox())!;
    assert.ok(x >= 0 && x + width <= 1200, `${name} is cut off`);
  }
});

test("a click takes the words away, and so does leaving", async () => {
  await button("Side panel").click();
  await app.page.locator(".calendar-day").first().waitFor();
  await app.page.waitForTimeout(400);
  assert.equal(await tip().count(), 0, "nothing shows for an icon that slid under the pointer");
  await button("Sidebar").hover();
  await tip().waitFor();
  await app.page.mouse.move(600, 500);
  await tip().waitFor({ state: "detached" });
});

test("Tab shows the words too", async () => {
  await button("Sidebar").focus();
  await app.page.keyboard.press("Tab");
  await tip().filter({ hasText: "Search" }).waitFor();
});
