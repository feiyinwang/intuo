import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
    if (name === "wanted") return [];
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

test("the Sidebar button never moves with the sidebar, and makes room for the window buttons", async (t) => {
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
  const sideBySide = async (from: number, ...names: string[]) => {
    const row = await Promise.all(names.map(box));
    assert.ok(row[0]!.x >= from && row[0]!.x < from + 20, `${names[0]}: ${row[0]!.x}`);
    for (const [index, one] of row.slice(1).entries()) {
      const gap = one.x - row[index]!.x - row[index]!.width;
      assert.ok(gap >= 0 && gap < 10, `${names[index + 1]}: ${gap}`);
      assert.equal(one.y, row[index]!.y);
    }
  };
  const toggle = () => page.getByRole("button", { name: "Sidebar", exact: true }).click();
  const pageLeft = async () => (await page.locator(".pane").boundingBox())!.x;
  await page.getByRole("button", { name: "Search", exact: true }).waitFor();

  for (const [fills, from] of [[false, 84], [true, 8]] as const) {
    if (fills) await fill(true);
    await sideBySide(from, "Sidebar", "Search", "Back", "Forward");
    const before = await box("Sidebar");
    await toggle();
    assert.deepEqual(await box("Sidebar"), before);
    await sideBySide(await pageLeft(), "Back", "Forward");
    await sideBySide((await pageLeft()) - 80, "Search", "Today");
    const level = new Set(await Promise.all(["Sidebar", "Search", "Today", "Back"].map(async (name) => Math.round((await box(name)).y))));
    assert.equal(level.size, 1, "one row");
    await toggle();
  }
});

test("the empty top of the window moves it, and a double-click there fills the screen", async (t) => {
  const { permissions } = JSON.parse(readFileSync(new URL("../capabilities/main.json", import.meta.url), "utf8")) as { permissions: string[] };
  for (const may of ["start-dragging", "internal-toggle-maximize"]) assert.ok(permissions.includes(`core:window:allow-${may}`), may);

  const app = await launch({ "a.md": "- One\n" });
  t.after(() => app.close());
  const { page } = app;
  await app.start("/?note=a.md");
  await page.getByRole("button", { name: "Sidebar", exact: true }).waitFor();
  const isHandle = (x: number, y: number) => page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)!.hasAttribute("data-tauri-drag-region"), [x, y]);
  for (const y of [2, 12, 30, 50]) assert.ok(await isHandle(600, y), `${y} from the top`);
  assert.ok(!(await isHandle(600, 300)), "the note");
});
