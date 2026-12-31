import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type App, atRest, launch } from "../../tools/page.ts";

let app: App;
before(async () => void (app = await launch({ "One.md": "- an idea\n" })));
after(() => app.close());

const card = () => app.page.locator(".update");
const button = (name: string) => card().getByRole("button", { name });
const start = async (news: unknown) => {
  await app.page.route("**/version-news?*", (route) => route.fulfill({ json: news }));
  await app.start("/?note=One.md");
  await app.cards.first().waitFor();
};

test("a newer version shows what changed, and Later puts it away", async () => {
  await start({ version: "9.1.0", changes: ["Cards can sing"] });
  await card().filter({ hasText: "Intuo Notes 9.1.0 is ready" }).filter({ hasText: "Cards can sing" }).waitFor();
  await button("Later").click();
  assert.equal(await card().count(), 0);
});

test("an open app hears of each new version, and a version put away waits a day", async () => {
  let news: { version: string; changes: string[] } | null = null;
  await app.page.unroute("**/version-news?*");
  await app.page.route("**/version-news?*", (route) => route.fulfill({ json: route.request().url().endsWith(`=${news?.version}`) ? null : news }));
  await app.page.clock.install();
  await app.start("/?note=One.md");
  await app.cards.first().waitFor();
  const later = async (seconds: number) => {
    const answer = app.page.waitForResponse("**/version-news?*");
    await app.page.clock.fastForward(seconds * 1000);
    await answer;
  };
  news = { version: "9.1.0", changes: ["Cards can sing"] };
  await later(20);
  await button("Later").click();
  await later(20);
  assert.equal(await card().count(), 0);
  news = { version: "9.2.0", changes: ["Cards can dance"] };
  await later(20);
  await card().filter({ hasText: "9.2.0" }).waitFor();
  await button("Later").click();
  await later(24 * 60 * 60);
  await card().filter({ hasText: "9.2.0" }).waitFor();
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
  await card().filter({ hasText: "Getting Intuo Notes 9.1.0" }).waitFor();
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
  await card().filter({ hasText: "You’re on Intuo Notes 9.1.0" }).waitFor();
  await atRest(card());
  const { x, width } = (await card().boundingBox())!;
  assert.ok(x >= 0 && x + width <= 375);
});
