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

test("in full screen the icons move to where the window buttons were, and back", async (t) => {
  const app = await launch({ "a.md": "- One\n" });
  t.after(() => app.close());
  const { page } = app;
  page.setDefaultTimeout(5000);
  await page.addInitScript(macWindow);
  await app.start("/?note=a.md");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const left = async (name: string) => (await button(name).boundingBox())!.x;
  const fill = (fills: boolean) => page.evaluate((fills) => (globalThis as unknown as { fillScreen: (fills: boolean) => void }).fillScreen(fills), fills);
  await button("Search").waitFor();
  const [sidebar, search] = [await left("Sidebar"), await left("Search")];
  assert.ok(sidebar > 80, "room for the three buttons of the window");
  for (const closed of [true, false]) {
    if (!closed) await button("Sidebar").click();
    const back = await left("Back");
    await fill(true);
    await page.waitForFunction((was) => document.querySelector('[aria-label="Sidebar"]')!.getBoundingClientRect().x < was, sidebar);
    assert.ok((await left("Sidebar")) < 30, `${await left("Sidebar")}`);
    const moved = sidebar - (await left("Sidebar"));
    assert.equal(search - (await left("Search")), moved);
    assert.equal(back - (await left("Back")), closed ? moved : 0, "Back follows only when no sidebar stands before it");
    await fill(false);
    await page.waitForFunction((was) => document.querySelector('[aria-label="Sidebar"]')!.getBoundingClientRect().x === was, sidebar);
    assert.equal(await left("Back"), back);
  }
});
