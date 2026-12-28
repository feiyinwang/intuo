import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

const DOT = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="red"/></svg>`;
const LOFT = `<title>x</title><meta property="og:title" content="Loft [by the sea]"><meta property="og:description" content="8 guests"><meta property="og:site_name" content="Stays"><meta property="og:image" content="/dot.svg"><link rel="icon" href="/dot.svg">`;

/** Intuo on one note, and a small web of its own to link to. `/slow` answers when it is let go. */
async function open(t: TestContext): Promise<{ app: App; web: string; letGo: () => void }> {
  let letGo = () => {};
  const waiting = new Promise<void>((resolve) => (letGo = resolve));
  const server = createServer(async ({ url }, answer) => {
    if (url === "/slow") await waiting;
    if (url === "/dot.svg") answer.setHeader("content-type", "image/svg+xml").end(DOT);
    else if (url === "/nonsense") answer.end(`<title>Odd</title><meta property="og:image" content="http://["><link rel="icon" href="http://[">`);
    else if (url === "/nothing") answer.writeHead(404).end();
    else answer.end(LOFT);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const app = await launch({ "a.md": "Words\n" });
  t.after(async () => (letGo(), server.close(), await app.close()));
  await app.start("/?note=a.md");
  await app.page.locator(".box").waitFor();
  app.page.setDefaultTimeout(5000);
  return { app, web: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, letGo };
}

const paste = (app: App, words: string) =>
  app.page.evaluate((words) => {
    const data = new DataTransfer();
    data.setData("text/plain", words);
    document.querySelector(".box .cm-content")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, words);
const words = async (app: App) => (await app.page.locator(".box .cm-content").innerText()).replaceAll(/\s+/g, " ").trim();
const saved = async (app: App, text: string) => {
  for (let tries = 0; app.read("a.md") !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), text);
};

test("a pasted address becomes a chip with a preview, with words before and after it on the same line", async (t) => {
  const { app, web, letGo } = await open(t);
  const { page } = app;
  await page.keyboard.type("Offsite idea ");
  await paste(app, `${web}/slow`);
  await page.locator(".link-chip.asked").waitFor();
  await page.keyboard.type("for May");
  letGo();
  await page.locator(".link-preview").waitFor();
  assert.equal(await words(app), "Offsite idea Loft by the sea for May");
  assert.match(await page.locator(".link-preview").innerText(), /Stays\s+Loft \[by the sea\]\s+8 guests/);
  await page.waitForFunction(() => document.querySelector<HTMLImageElement>(".link-picture")?.naturalWidth);
  await page.keyboard.press("Home");
  await page.keyboard.type("An ");
  await page.keyboard.press("ControlOrMeta+Enter");
  await saved(app, `Words\n\n- An Offsite idea [Loft by the sea](${web}/slow) for May\n`);
  assert.equal(await page.locator(".link-preview").count(), 0);
});

test("a typed address becomes a chip after a space, and Backspace takes it out whole", async (t) => {
  const { app, web } = await open(t);
  const { page } = app;
  await page.keyboard.type(`See ${web}/loft_(big)`);
  assert.equal(await page.locator(".link-chip").count(), 0);
  await page.keyboard.type(" ");
  await page.locator(".link-preview").waitFor();
  assert.equal(await words(app), "See Loft by the sea");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.locator(".link-preview").waitFor({ state: "detached" });
  assert.equal(await words(app), "See");
});

test("the chip folds its preview away and back, and the preview's button deletes the link", async (t) => {
  const { app, web } = await open(t);
  const { page } = app;
  await paste(app, web);
  await page.locator(".link-preview").waitFor();
  await page.locator(".link-chip").click();
  await page.locator(".link-preview").waitFor({ state: "detached" });
  assert.equal(await words(app), "Loft by the sea");
  await page.locator(".link-chip").click();
  await page.getByRole("button", { name: "Delete link" }).click();
  await page.locator(".link-chip").waitFor({ state: "detached" });
  assert.match(await words(app), /^(Write an idea.*)?$/);
});

test("an address that doesn't answer stays as it was typed", async (t) => {
  const { app, web } = await open(t);
  await paste(app, `${web}/nothing`);
  await app.page.locator(".link-chip.asked").waitFor({ state: "detached" });
  assert.equal(await words(app), `${web}/nothing`);
  await app.page.keyboard.press("ControlOrMeta+Enter");
  await saved(app, `Words\n\n- ${web}/nothing\n`);
});

test("a page that names a picture that can't exist still gets its name and preview", async (t) => {
  const { app, web } = await open(t);
  await paste(app, `${web}/nonsense`);
  await app.page.locator(".link-preview").waitFor();
  assert.equal(await words(app), "Odd");
  assert.equal(await app.page.locator(".link-picture").count(), 0);
});
