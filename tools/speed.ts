/** Times typing, opening and the map in the real interface: `node tools/speed.ts`. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { invented } from "./invented-notes.ts";
import { launch } from "./page.ts";

const limits = JSON.parse(readFileSync(join(import.meta.dirname, "limits.json"), "utf8")) as Record<string, number>;
const KEYS = 80;
const OPENS = 11;

const middle = (times: number[]) => times.toSorted((a, b) => a - b)[times.length >> 1]!;
const late = (times: number[]) => times.toSorted((a, b) => a - b)[Math.floor(times.length * 0.95)]!;

const app = await launch({ "Long.md": invented(9277), "Usual.md": invented(60), "Other.md": invented(80), "Rare.md": "- A zebra\n", ...Object.fromEntries(["Usual", "Long", "Wide"].map((name) => [`On ${name}.md`, Array.from({ length: 19 }, (_, line) => `- Thought ${line} on the water of [[${name}]]`).join("\n")])), "Wide.md": Array.from({ length: 744 }, (_, line) => `- Thought ${line} on ${["water", "grind", "light"][line % 3]} and ${line % 90}`).join("\n") });
const { page } = app;
await app.start();
await page.waitForFunction(() => "intuo" in window && document.querySelector(".cm-content"));
let failed = false;

function report(name: string, limit: number, times: number[]): void {
  const over = middle(times) > limit;
  failed ||= over;
  console.log(`${over ? "TOO SLOW" : "ok      "} ${name.padEnd(34)} middle ${middle(times).toFixed(1)} ms, 95% under ${late(times).toFixed(1)} ms, limit ${limit} ms, ${times.length} runs`);
}

for (const [note, lines] of [["Usual.md", 60], ["Long.md", 9277]] as const) {
  const opens = await page.evaluate(async ([note, runs]) => {
    const { show } = (window as unknown as { intuo: { show(path: string): Promise<void> } }).intuo;
    const times: number[] = [];
    for (let run = 0; run < runs; run++) {
      await show("Other.md");
      await new Promise((resolve) => setTimeout(resolve, 60));
      const start = performance.now();
      await show(note);
      times.push(performance.now() - start);
    }
    return times;
  }, [note, OPENS] as const);
  report(`open, ${lines} lines`, limits.openMs!, opens);

  await page.keyboard.press("ControlOrMeta+Shift+t");
  await page.evaluate(() => {
    const view = (window as unknown as { intuo: { active(): import("@codemirror/view").EditorView } }).intuo.active();
    const middle = view.state.doc.line(view.state.doc.lines >> 1).to;
    view.focus();
    view.dispatch({ selection: { anchor: middle }, scrollIntoView: true });
    const times: number[] = [];
    const painted: number[] = [];
    Object.assign(window, { times, painted });
    addEventListener("keydown", () => {
      const start = performance.now();
      const channel = new MessageChannel();
      let waited = 0;
      channel.port1.onmessage = () => painted.push(performance.now() - start - waited);
      const typed = new Promise<void>((done) => view.contentDOM.addEventListener("input", () => queueMicrotask(done), { once: true }));
      void typed.then(() => {
        const ready = performance.now();
        requestAnimationFrame(() => {
          waited = performance.now() - ready;
          view.contentDOM.getBoundingClientRect();
          times.push(performance.now() - start - waited);
          channel.port2.postMessage(0);
        });
      });
    }, true);
  });
  await page.waitForTimeout(500);
  for (let key = 0; key < KEYS; key++) {
    await page.keyboard.press(key % 6 === 5 ? "Space" : "a");
    await page.waitForTimeout(25);
  }
  // The limit holds for our own work. Without a graphics card the browser often lets a finished
  // frame wait for the next tick, so the painted time is only told here and judged in the real window.
  const [times, painted] = await page.evaluate(() => {
    const kept = window as unknown as { times: number[]; painted: number[] };
    return [kept.times, kept.painted] as const;
  });
  report(`type, ${lines} lines`, limits.typeMs!, times);
  console.log(`         painted after               middle ${middle(painted).toFixed(1)} ms, 95% under ${late(painted).toFixed(1)} ms`);
}

for (const [note, lines] of [["Usual.md", 60], ["Long.md", 9277], ["Wide.md", 744]] as const) {
  const [opens, holds, finds, enters] = await page.evaluate(async ([note, runs]) => {
    const { show } = (window as unknown as { intuo: { show(path: string): Promise<void> } }).intuo;
    await show(note);
    const turn = document.querySelector<HTMLButtonElement>(".pane.active .page-head .button")!;
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const opens: number[] = [];
    const holds: number[] = [];
    const enters: number[] = [];
    const finds: number[] = [];
    const shown = (what: string, words: string) => new Promise<void>((resolve) => {
      const check = () => [...document.querySelectorAll(what)].some((one) => one.textContent === words) && (watch.disconnect(), resolve());
      const watch = new MutationObserver(check);
      watch.observe(document.querySelector(".map")!, { childList: true, subtree: true });
    });
    for (let run = 0; run < runs; run++) {
      const observed = new Promise<void>((resolve) => new MutationObserver((_, watch) => document.querySelector(".map .idea") && (watch.disconnect(), resolve())).observe(document.body, { childList: true, subtree: true }));
      await frame();
      const start = performance.now();
      turn.click();
      await observed;
      document.body.getBoundingClientRect();
      opens.push(performance.now() - start);
      await frame();
      const picked = performance.now();
      document.querySelector<HTMLElement>(".map-queue .idea")!.click();
      document.body.getBoundingClientRect();
      holds.push(performance.now() - picked);
      document.querySelector(".map")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await frame();
      const left = performance.now();
      const look = document.querySelector<HTMLInputElement>(".map-finder input")!;
      const found = shown(".idea-title", "A zebra");
      look.value = "zebra";
      look.dispatchEvent(new Event("input"));
      await found;
      document.body.getBoundingClientRect();
      finds.push(performance.now() - left);
      await frame();
      const card = document.querySelector(".map-queue .idea")!;
      const entered = performance.now();
      const other = shown(".map-name", "Rare");
      card.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      document.querySelector(".idea.core")!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
      await other;
      document.body.getBoundingClientRect();
      enters.push(performance.now() - entered);
      turn.click();
      await frame();
    }
    return [opens.slice(1), holds.slice(1), finds.slice(1), enters.slice(1)] as const;
  }, [note, OPENS] as const);
  report(`open the map, ${lines} lines`, limits.mapMs!, opens);
  report(`pick up a card, ${lines} lines`, limits.mapMs!, holds);
  report(`find a card of another page, ${lines} lines`, limits.mapMs!, finds);
  report(`go into another page, ${lines} lines`, limits.mapMs!, enters);
}
await app.close();
process.exitCode = failed ? 1 : 0;
