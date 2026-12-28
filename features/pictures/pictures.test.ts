import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";
import { placeFor } from "./add-pictures.ts";
import { picturesIn } from "./picture.ts";

const DOT = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="red"/></svg>`;
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function open(t: TestContext, text: string): Promise<App> {
  const app = await launch({ "Ideas/Trip.md": text, "Pictures/red dot.svg": DOT });
  t.after(() => app.close());
  await app.start("/?note=Ideas/Trip.md");
  await app.text.waitFor();
  app.page.setDefaultTimeout(5000);
  return app;
}
const loaded = (app: App, where: string) => app.page.waitForFunction((where) => document.querySelector<HTMLImageElement>(where)?.naturalWidth, where);

/** Pastes a picture like a screenshot tool does. */
const paste = (app: App, where: string) =>
  app.page.evaluate(([where, png]) => {
    const bytes = Uint8Array.from(atob(png!), (sign) => sign.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], "image.png", { type: "image/png" }));
    document.querySelector(where!)!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, [where, PNG]);

test("reads every way a note names a picture", () => {
  const sources = (line: string) => picturesIn(line).map((one) => one.source);
  assert.deepEqual(sources("a ![[b c.png|300]] ![x](<d e.jpg>) ![](f%20g.webp) ![](https://a.b/c)"), ["b c.png", "d e.jpg", "f g.webp", "https://a.b/c"]);
  assert.deepEqual(sources("![[Other note]] ![[talk.mp4]] [no](a.png)"), []);
});

test("names a new picture by note and moment", () => {
  const place = placeFor("Ideas/My trip.md", "image/jpeg", new Date(Date.UTC(2026, 11, 27, 10, 45, 12)), 0.5);
  assert.deepEqual(place, { path: "Ideas/My trip-assets/20261227-104512-8000.jpg", link: "<My trip-assets/20261227-104512-8000.jpg>" });
});

test("pictures show in the note and on a card, and a lost one says so", async (t) => {
  const text = "See ![[red dot.svg|300]] here\n\n![](gone.png)\n\n- Card\n  - ![](../Pictures/red%20dot.svg)\n";
  const app = await open(t, text);
  await loaded(app, ".picture");
  await loaded(app, ".card-picture");
  await app.page.getByText("Picture not found: gone.png").waitFor();
  await app.page.locator(".picture").first().click();
  await app.page.locator(".large-picture").waitFor();
  await app.page.keyboard.press("Escape");
  await app.page.locator(".large-picture").waitFor({ state: "detached" });
  assert.equal(app.read("Ideas/Trip.md"), text);
});

test("a card's picture keeps the same margin of paper on three sides", async (t) => {
  const app = await open(t, "- ![[red dot.svg]] Card\n");
  await loaded(app, ".card-picture");
  const margins = await app.page.locator(".card-picture").evaluate((image: HTMLElement) => {
    const front = image.parentElement!;
    return [image.offsetLeft, image.offsetTop, front.clientWidth - image.offsetLeft - image.offsetWidth];
  });
  assert.deepEqual(margins, [8, 8, 8]);
});

test("the plus in the box adds a picture from the device", async (t) => {
  const app = await open(t, "Words");
  const [chooser] = await Promise.all([app.page.waitForEvent("filechooser"), app.page.getByRole("button", { name: "Add pictures", exact: true }).click()]);
  await chooser.setFiles({ name: "dot.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>') });
  await loaded(app, ".box .picture");
});

test("a pasted picture is stored beside the note", async (t) => {
  const app = await open(t, "Words");
  await paste(app, ".box .cm-content");
  await loaded(app, ".box .picture");
  assert.equal((await app.page.locator(".box .cm-content").innerText()).trim(), "", "only the picture shows, not the text that names it");
  await app.page.keyboard.press("ControlOrMeta+Enter");
  await loaded(app, ".card-picture");
  await app.page.waitForTimeout(700);
  const text = app.read("Ideas/Trip.md");
  const link = /^Words\n\n- !\[image\.png\]\((Trip-assets\/\d{8}-\d{6}-[0-9a-f]{4}\.png)\)$/.exec(text)?.[1];
  assert.ok(link, text);
  assert.match(app.read(`Ideas/${link}`), /PNG/);
});

test("a picture in the box goes with its button or with Backspace, and the words around it stay", async (t) => {
  const app = await open(t, "Words");
  const { page } = app;
  const words = async () => (await page.locator(".box .cm-content").innerText()).trim();
  await page.locator(".box .cm-content").click();
  await page.keyboard.type("before ");
  await paste(app, ".box .cm-content");
  await loaded(app, ".box .picture");
  await page.keyboard.type(" after");
  assert.match(await words(), /^before\s+after$/);
  await page.mouse.move(2, 2);
  const remove = page.getByRole("button", { name: "Delete picture" });
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".picture-holder button")!).opacity === "0");
  await page.locator(".box .picture").hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".picture-holder button")!).opacity === "1");
  await remove.click();
  await page.locator(".box .picture").waitFor({ state: "detached" });
  assert.equal(await words(), "before  after");

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await paste(app, ".box .cm-content");
  await loaded(app, ".box .picture");
  assert.ok(await page.getByRole("button", { name: "Send" }).isEnabled(), "a picture alone can be sent");
  await page.keyboard.press("Backspace");
  await page.locator(".box .picture").waitFor({ state: "detached" });
  assert.match(await words(), /^Write an idea/);
});
