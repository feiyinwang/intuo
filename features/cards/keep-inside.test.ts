import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";

/** Opens the card with these words and puts the cursor at the end of its first line. */
async function inCard(t: TestContext, text: string, title: string): Promise<App> {
  const app = await launch({ "a.md": text });
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=a.md");
  await app.cards.filter({ hasText: title }).click();
  await app.lines.filter({ hasText: title }).click();
  await app.page.keyboard.press("End");
  return app;
}
const saved = async (app: App, text: string) => {
  for (let tries = 0; app.read("a.md") !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), text);
};
const press = async (app: App, ...keys: string[]) => {
  for (const key of keys) await app.page.keyboard.press(key);
};
const paste = (app: App, text: string) => app.page.evaluate((text) => {
  const data = new DataTransfer();
  data.setData("text/plain", text);
  document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
}, text);
/** Closes the open card and tells how many cards the note has. */
async function closed(app: App): Promise<number> {
  await app.page.getByRole("button", { name: "Close", exact: true }).click();
  await app.page.locator(".open-card").first().waitFor({ state: "detached" });
  return app.cards.count();
}

test("lines typed under the title of an open card are inside it when it closes", async (t) => {
  const app = await inCard(t, "- Try it\n- Other\n", "Try it");
  await press(app, "Enter");
  await app.page.keyboard.type("one");
  await press(app, "Enter");
  await app.page.keyboard.type("two");
  await saved(app, "- Try it\n  - one\n  - two\n- Other\n");
  assert.equal(await closed(app), 2);
});

test("nothing steps out of an open card: Enter on an empty line, Shift-Tab and Backspace", async (t) => {
  const app = await inCard(t, "- Try it\n\t- a\n\t\t- b\n- Other\n", "Try it");
  await press(app, "Enter", "Enter", "Shift+Tab");
  await app.page.keyboard.type("x");
  await saved(app, "- Try it\n\t- x\n\t- a\n\t\t- b\n- Other\n");
  await press(app, "Backspace", "Backspace");
  await saved(app, "- Try it\n\t- a\n\t\t- b\n- Other\n");
  await app.page.keyboard.type("!");
  await saved(app, "- Try it!\n\t- a\n\t\t- b\n- Other\n");
  assert.equal(await closed(app), 2);
});

test("one Undo takes back a line and its place", async (t) => {
  const app = await inCard(t, "- Try it\n- Other\n", "Try it");
  await press(app, "Enter");
  await saved(app, "- Try it\n  - \n- Other\n");
  await press(app, "ControlOrMeta+z");
  await saved(app, "- Try it\n- Other\n");
});

test("pasted lines go inside the open card and keep their levels", async (t) => {
  const app = await inCard(t, "- Try it\n- Other\n", "Try it");
  await paste(app, "\n- a\n  - b\nplain");
  await saved(app, "- Try it\n  - a\n    - b\n  plain\n- Other\n");
  assert.equal(await closed(app), 2);
});

test("a paragraph card takes lines inside after an empty line", async (t) => {
  const app = await inCard(t, "- First\n\nJust words\n\n# Later\n\nMore\n", "Just words");
  await press(app, "Enter", "Enter");
  await app.page.keyboard.type("inside");
  await saved(app, "- First\n\n- Just words\n  - inside\n\n# Later\n\nMore\n");
  assert.equal(await closed(app), 3);
});

test("a numbered list goes on as one card, and text outside an open card is written as before", async (t) => {
  const app = await inCard(t, "1. One\n2. Two\n\n- Other\n", "One");
  await press(app, "Enter");
  await app.page.keyboard.type("half");
  await saved(app, "1. One\n2. half\n2. Two\n\n- Other\n");
  assert.equal(await closed(app), 2);
  await press(app, "ControlOrMeta+Shift+t");
  await app.lines.filter({ hasText: "Other" }).click();
  await press(app, "End", "Enter");
  await app.page.keyboard.type("next");
  await saved(app, "1. One\n2. half\n2. Two\n\n- Other\n- next\n");
});

test("headings written in an open heading are parts of it, one size smaller", async (t) => {
  const app = await inCard(t, "# Plan\n\n# Other\n\nx\n", "Plan");
  await press(app, "Enter");
  await app.page.keyboard.type("# Price");
  await press(app, "Enter");
  await app.page.keyboard.type("one dollar");
  await press(app, "Enter");
  await app.page.keyboard.type("# Speed");
  await press(app, "Enter");
  await app.page.keyboard.type("two a day");
  await saved(app, "# Plan\n## Price\none dollar\n## Speed\ntwo a day\n\n# Other\n\nx\n");
  assert.equal(await closed(app), 2);
});

test("pasted headings keep their order of size, and code stays code", async (t) => {
  const app = await inCard(t, "## Plan\n\n## Other\n\nx\n", "Plan");
  await paste(app, "\n# A\n## B\n```\n# code\n```");
  await saved(app, "## Plan\n### A\n#### B\n```\n# code\n```\n\n## Other\n\nx\n");
  assert.equal(await closed(app), 2);
});

test("headings pasted in an open bullet are items of it, with their lines under them", async (t) => {
  const app = await inCard(t, "- Try it\n- Other\n", "Try it");
  await paste(app, "\nfirst\n# A\n\ntext\n- b\n![](p.png)\n## C\n| x | y |");
  await saved(app, "- Try it\n  first\n  - # A\n\n    text\n    - b\n    ![](p.png)\n  - ## C\n    | x | y |\n- Other\n");
  assert.equal(await closed(app), 2);
});

test("a heading or a list right under an open paragraph is inside it", async (t) => {
  for (const [typed, inside] of [["# A", "  - # A"], ["- a", "  - a"]] as const) {
    const app = await inCard(t, "- First\n\nJust words\n\n# Later\n\nMore\n", "Just words");
    await press(app, "Enter");
    await app.page.keyboard.type(typed);
    await saved(app, `- First\n\n- Just words\n${inside}\n\n# Later\n\nMore\n`);
    assert.equal(await closed(app), 3);
  }
});

test("taking things away doesn't let anything out of an open card", async (t) => {
  const cases: { note: string; title: string; keys: string[]; becomes: string }[] = [
    { note: "# Plan\n\none\n\n## Part\ntwo\n\n# Other\n\nx\n", title: "Plan", keys: ["Home", "Delete"], becomes: "- Plan\n\n  one\n\n  - ## Part\n    two\n\n# Other\n\nx\n" },
    { note: "- First\n\nPlan\nb\nlast\n\n# Other\n\nx\n", title: "Plan", keys: ["ArrowDown", "Backspace"], becomes: "- First\n\n- Plan\n  \n  last\n\n# Other\n\nx\n" },
    { note: "- First\n- Plan\n  - one\n  - two\n- Other\n", title: "Plan", keys: ["ControlOrMeta+d"], becomes: "- First\n- \n  - one\n  - two\n- Other\n" },
    { note: "- First\n- Plan\n  - one\n- Other\n", title: "Plan", keys: ["ArrowDown", "Alt+ArrowDown", "End", "Delete"], becomes: "- First\n- Plan\n  - one\n- Other\n" },
  ];
  for (const { note, title, keys, becomes } of cases) {
    const app = await inCard(t, note, title);
    await press(app, ...keys);
    await saved(app, becomes);
    assert.equal(await closed(app), note.startsWith("#") ? 2 : 3);
  }
});
