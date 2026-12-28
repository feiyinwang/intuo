import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "../../tools/page.ts";

/** What the Mac app gives the page, with a window that can fill the screen. */
function macWindow(): void {
  Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
  const heard = new Map<string, ((event: unknown) => void)[]>();
  let full = false;
  const answer = async (name: string, args: { call?: object; event?: string; handler?: (event: unknown) => void }) => {
    if (name === "call") return (await fetch("/call", { method: "POST", body: JSON.stringify(args.call) })).json();
    if (name === "plugin:window|is_fullscreen") return full;
    if (name === "plugin:event|listen") heard.set(args.event!, [...(heard.get(args.event!) ?? []), args.handler!]);
    return null;
  };
  Object.assign(globalThis, {
    isTauri: true,
    __TAURI_INTERNALS__: { invoke: answer, transformCallback: (run: unknown) => run, metadata: { currentWindow: { label: "main" } } },
    fillScreen: (fills: boolean) => {
      full = fills;
      for (const run of heard.get("tauri://resize")!) run({ payload: { width: 1, height: 1 } });
    },
  });
}

test("the icons stand on the page, and without the sidebar they make room for the window buttons", async (t) => {
  const app = await launch({ "a.md": "- One\n" });
  t.after(() => app.close());
  const { page } = app;
  page.setDefaultTimeout(5000);
  await page.addInitScript(macWindow);
  await app.start("/?note=a.md");
  const box = async (name: string) => (await page.getByRole("button", { name, exact: true }).boundingBox())!;
  const fill = async (fills: boolean) => {
    await page.evaluate((fills) => (globalThis as unknown as { fillScreen: (fills: boolean) => void }).fillScreen(fills), fills);
    await page.waitForFunction((fills) => document.documentElement.classList.contains("window-buttons") !== fills, fills);
  };
  const inOrder = async (from: number, closed: boolean) => {
    // An open sidebar has a search of its own.
    const row = await Promise.all(["Sidebar", ...(closed ? ["Search"] : []), "Back"].map(box));
    const [sidebar, back] = [row[0]!, row.at(-1)!];
    assert.ok(sidebar.x >= from && sidebar.x < from + 20, `${closed ? "closed" : "open"}: ${sidebar.x}`);
    for (const [index, one] of row.slice(1).entries()) {
      const gap = one.x - row[index]!.x - row[index]!.width;
      assert.ok(gap >= 0 && gap < 10, `${gap}`);
    }
    assert.equal(back.y, sidebar.y);
  };
  await page.getByRole("button", { name: "Search", exact: true }).waitFor();
  const head = page.locator(".sidebar-head");
  const pageLeft = async () => (await page.locator(".pane").boundingBox())!.x;

  await inOrder(84, true);
  await fill(true);
  await inOrder(await pageLeft(), true);

  await page.getByRole("button", { name: "Sidebar", exact: true }).click();
  assert.ok((await pageLeft()) > 200);
  await inOrder(await pageLeft(), false);
  const [first, icon] = [(await head.boundingBox())!, await box("Sidebar")];
  assert.ok(Math.abs(first.y + first.height / 2 - icon.y - icon.height / 2) < 2, "Intuo's name is level with the icons");
  await fill(false);
  await inOrder(await pageLeft(), false);
  assert.ok((await head.boundingBox())!.y > 48, "the window buttons stay free");
});
