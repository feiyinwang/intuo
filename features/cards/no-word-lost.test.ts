import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "../../tools/page.ts";

const STEPS = 60;
const START = "Intro w0.\n\n- w1\n\t- w2\n\t\t- w3\n- w4\n\n1. w5\n2. w6\n\n## w7\n\nw8\n\n### w9\n- w10\n";

/** The same numbers every time, so a failure can be repeated. */
function dice(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * sides);
  };
}

for (const seed of [1, 2]) {
  test(`random use loses no word, round ${seed}`, async (t) => {
    const app = await launch({ "a.md": START });
    t.after(() => app.close());
    const { page } = app;
    page.setDefaultTimeout(3000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await app.start("/?note=a.md");
    await page.locator(".stage:not(.behind) .card").first().waitFor();
    const roll = dice(seed);
    const words = Array.from({ length: 11 }, (_, index) => `w${index}`);
    const done: string[] = [];
    const cards = page.locator(".stage:not(.behind) .card");
    const send = async () => {
      const word = `w${words.length}`;
      words.push(word);
      await page.locator(".box .cm-content").click();
      await page.keyboard.type(word);
      if (roll(2)) {
        await page.keyboard.press("Enter");
        await page.keyboard.press("Tab");
        words.push(`w${words.length}`);
        await page.keyboard.type(words.at(-1)!);
      }
      await page.keyboard.press("ControlOrMeta+Enter");
    };
    const actions: Record<string, () => Promise<unknown>> = {
      send,
      "open a card": async () => (await cards.count()) && cards.nth(roll(await cards.count())).click({ position: { x: 20, y: 20 } }),
      escape: () => page.keyboard.press("Escape"),
      "join cards": async () => {
        const count = await cards.count();
        if (count > 1) await cards.nth(roll(count)).dragTo(cards.nth(roll(count)), { targetPosition: { x: [6, 60][roll(2)]!, y: 20 } });
      },
      "undo and redo": async () => {
        await app.text.focus();
        await page.keyboard.press("ControlOrMeta+z");
        await page.keyboard.press("ControlOrMeta+Shift+Z");
      },
      "text and back": () => page.keyboard.press("ControlOrMeta+Shift+t"),
      "delete and undo": async () => {
        if (!(await cards.count())) return;
        await cards.first().getByRole("button", { name: "Delete card" }).click();
        await page.getByRole("button", { name: "Undo" }).click();
      },
      "change outside": async () => {
        const word = `w${words.length}`;
        words.push(word);
        await page.waitForTimeout(500);
        await app.writeOutside("a.md", `${word}\n\n${app.read("a.md")}`);
      },
    };
    const names = Object.keys(actions);
    for (let step = 0; step < STEPS; step++) {
      const name = names[roll(names.length)]!;
      done.push(name);
      await actions[name]!();
    }
    await page.waitForTimeout(700);
    const text = app.read("a.md");
    const missing = words.filter((word) => !new RegExp(`\\b${word}\\b`).test(text));
    assert.deepEqual(missing, [], `${done.join(", ")}\n${text}`);
  });
}
