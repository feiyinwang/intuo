import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type App, launch } from "../../tools/page.ts";

let app: App;
before(async () => void (app = await launch({ "One.md": "- an idea\n" })));
after(() => app.close());

const card = () => app.page.locator(".update");
const button = (name: string) => card().getByRole("button", { name });
const start = async (news: unknown) => {
  await app.page.route("**/version-news", (route) => route.fulfill({ json: news }));
  await app.start("/?note=One.md");
  await app.cards.first().waitFor();
};

test("a newer version shows what changed, and Later puts it away", async () => {
  await start({ version: "9.1.0", changes: ["Cards can sing"] });
  await card().filter({ hasText: "Intuo 9.1.0 is ready" }).filter({ hasText: "Cards can sing" }).waitFor();
  await button("Later").click();
  assert.equal(await card().count(), 0);
});

test("the engine has the last words before the app closes for the update", async () => {
  await start({ version: "9.1.0", changes: [] });
  let known: (text: string) => void;
  const text = new Promise<string>((resolve) => (known = resolve));
  await app.page.route("**/update", async (route) => {
    const open = await fetch(new URL("/call", app.page.url()), { method: "POST", body: JSON.stringify({ call: "open", path: "One.md" }) });
    known(await open.text());
    await route.fulfill({ json: null });
  });
  await app.page.keyboard.press("ControlOrMeta+Shift+t");
  await app.text.click();
  await app.page.keyboard.press("ControlOrMeta+End");
  await app.page.keyboard.type(" kept");
  await button("Update").click();
  await card().filter({ hasText: "Getting Intuo 9.1.0" }).waitFor();
  assert.match(await text, /kept/);
});

test("an update that fails says so and offers the download", async () => {
  await app.page.unroute("**/update");
  await start({ version: "9.1.0", changes: [] });
  await button("Update").click();
  await button("Download").waitFor();
});

test("the new version says it's there, on a phone's width too", async () => {
  await app.page.setViewportSize({ width: 375, height: 700 });
  await start({ version: "9.1.0", changes: null });
  await card().filter({ hasText: "You’re on Intuo 9.1.0" }).waitFor();
  await card().evaluate((card) => Promise.all(card.getAnimations().map((one) => one.finished)));
  const { x, width } = (await card().boundingBox())!;
  assert.ok(x >= 0 && x + width <= 375);
});
