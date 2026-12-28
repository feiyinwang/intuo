import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";
import { addDays, dayName } from "../daily/dates.ts";
import { cardLines, cardLink } from "./card-words.ts";
import { askedAt } from "./complete.ts";

const NOTES = {
  "Ideas/Trip.md": "Rent a bike near the harbour.\n\nFish soup in the evening. See [[Lisbon]].",
  "Lisbon.md": "---\nkind: city\n---\nA city on **seven hills**.\n- by the river",
  "Shop.md": "Bought a lamp.\n\nThe harbour bike shop is open for the [[Trip]].",
  "b.md": "",
};

async function open(t: TestContext, path: string): Promise<App> {
  const app = await launch(NOTES);
  t.after(() => app.close());
  await app.start(`/?note=${path}`);
  await app.text.waitFor();
  return app;
}
const saved = async (app: App, path: string, text: string) => {
  const now = () => { try { return app.read(path); } catch { return null; } };
  for (let tries = 0; now() !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(now(), text);
};
const title = (app: App, name: string) => app.page.locator(".pane.active .pane-title", { hasText: name }).waitFor();

test("knows when a link is being typed", () => {
  assert.deepEqual(askedAt("see [[Li"), { sign: "[[", query: "Li" });
  assert.deepEqual(askedAt("去@明"), { sign: "@", query: "明" });
  assert.deepEqual(askedAt("@"), { sign: "@", query: "" });
  assert.deepEqual(askedAt("【【想"), { sign: "【【", query: "想" });
  for (const text of ["me@home", "a [[b]] c", "@ alone", "[[a|b"]) assert.equal(askedAt(text), null, text);
});

test("[[ and @ offer pages and days, in the note and in the box", async (t) => {
  const app = await open(t, "b.md");
  const { keyboard } = app.page;
  const offered = (text: string) => app.page.locator(`.link-menu [aria-selected="true"]`, { hasText: text }).waitFor();
  await keyboard.type("Go to [[lis");
  await offered("Lisbon");
  await keyboard.press("Enter");
  await keyboard.type(" @tom");
  await offered("Tomorrow");
  await keyboard.press("Enter");
  await keyboard.press("ControlOrMeta+Enter");
  const line = `- Go to [[Lisbon]] [[${dayName(addDays(new Date(), 1))}]]`;
  await saved(app, "b.md", line);
  await keyboard.press("ControlOrMeta+Shift+t");
  await app.text.click();
  await keyboard.press("ControlOrMeta+End");
  await keyboard.type(" and [[New place");
  await offered("New page");
  await keyboard.press("Tab");
  await saved(app, "b.md", `${line} and [[New place]]`);
});

test("a letter typed just before a new page is taken is not lost", async (t) => {
  const app = await open(t, "b.md");
  await app.page.keyboard.type("[[New plac");
  await app.page.locator(".link-menu", { hasText: "New page" }).waitFor();
  await app.page.route("**/call", async (route) => (await new Promise((later) => setTimeout(later, 300)), route.continue()));
  await app.page.keyboard.type("e");
  await app.page.keyboard.press("Tab");
  assert.equal(await app.page.locator(".box .cm-content").innerText(), "[[New place]]");
});

test("a click opens the page, and a page that isn't there starts beside the note", async (t) => {
  const app = await open(t, "Ideas/Trip.md");
  await app.page.locator(".wiki", { hasText: "Lisbon" }).click();
  await title(app, "Lisbon");
  await app.page.getByRole("button", { name: "Back" }).click();
  await title(app, "Trip");
  await app.lines.filter({ hasText: "Fish" }).click({ position: { x: 5, y: 10 } });
  await app.page.keyboard.press("ControlOrMeta+End");
  await app.page.keyboard.type(" [[Porto]] ");
  await app.page.locator(".wiki", { hasText: "Porto" }).click({ modifiers: ["ControlOrMeta"] });
  await title(app, "Porto");
  await app.page.keyboard.type("wine");
  await app.page.keyboard.press("ControlOrMeta+Enter");
  await saved(app, "Ideas/Porto.md", "- wine");
});

test("resting on a link shows its page", async (t) => {
  const app = await open(t, "Ideas/Trip.md");
  await app.page.locator(".wiki").hover();
  const shown = app.page.locator(".peek");
  await shown.waitFor();
  assert.match(await shown.innerText(), /Lisbon\s+A city on seven hills\.\s+by the river\s+1 note links here/);
});

test("a number shows who mentions the paragraph, and Insert links back", async (t) => {
  const app = await open(t, "Ideas/Trip.md");
  await app.lines.filter({ hasText: "harbour" }).locator(".link-count").click();
  const mention = app.page.locator(".mention");
  assert.match(await mention.innerText(), /Shop\s+The harbour bike shop is open/);
  await mention.getByRole("button", { name: "Insert" }).click();
  await saved(app, "Ideas/Trip.md", NOTES["Ideas/Trip.md"].replace("harbour.", "harbour. [[Shop]]"));
  await app.page.locator(".page-title .link-count").click();
  await app.page.locator(".mention-words").click();
  await title(app, "Shop");
});

test("a card gets its name from the words", () => {
  assert.equal(cardLink("fish soup"), "[[fish soup]]");
  assert.equal(cardLink("**fish** soup"), "[[fish soup]]");
  assert.equal(cardLink("tea/coffee?"), "[[tea coffee|tea/coffee?]]");
  const long = "the shop near the harbour sells lamps and chairs from the old ferry";
  assert.equal(cardLink(long), `[[the shop near the harbour sells lamps and chairs from the|${long}]]`);
  assert.deepEqual(cardLines("Soup\n\t- fish\n\t\t- fresh"), { name: "Soup", body: "- fish\n\t- fresh" });
  assert.deepEqual(cardLines("See [[Lisbon]] first"), { name: "See Lisbon first", body: "See [[Lisbon]] first" });
});

test("words selected and [ twice become a card, wherever they are", async (t) => {
  const app = await launch({ "a.md": "Fish soup in the evening.\n\n- Harbour\n\t- old lamp\n\t- chairs" });
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.text.waitFor();
  const { keyboard } = app.page;
  const choose = async (words: string, within = app.lines) => {
    await within.filter({ hasText: words }).first().evaluate((line, words) => {
      const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const at = node.textContent!.indexOf(words);
        if (at < 0) continue;
        line.closest<HTMLElement>(".cm-content")!.focus();
        getSelection()!.setBaseAndExtent(node, at, node, at + words.length);
      }
    }, words);
    await app.page.waitForTimeout(60);
    await keyboard.press("[");
    await keyboard.press("[");
  };
  const made = app.page.locator(".made-card");

  await choose("Fish soup");
  await made.filter({ hasText: "Fish soup" }).waitFor();
  await saved(app, "a.md", "[[Fish soup]] in the evening.\n\n- Harbour\n\t- old lamp\n\t- chairs");

  await app.cards.filter({ hasText: "Harbour" }).click();
  await choose("old lamp");
  await made.filter({ hasText: "old lamp" }).waitFor();
  await saved(app, "a.md", "[[Fish soup]] in the evening.\n\n- Harbour\n\t- [[old lamp]]\n\t- chairs");
  await made.click();
  await title(app, "old lamp");
  await keyboard.type("brass");
  await keyboard.press("ControlOrMeta+Enter");
  await saved(app, "old lamp.md", "- brass");

  await keyboard.type("a new place");
  await keyboard.press("Shift+Home");
  await keyboard.press("[");
  await keyboard.press("[");
  await made.filter({ hasText: "a new place" }).waitFor();
  await keyboard.press("ControlOrMeta+Enter");
  await saved(app, "old lamp.md", "- brass\n- [[a new place]]");
});

test("several lines move into their card, and undo brings them back", async (t) => {
  const app = await launch({ "a.md": "Plan\none\ntwo" });
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.text.click();
  const { keyboard } = app.page;
  await keyboard.press("ControlOrMeta+a");
  await keyboard.press("[");
  await keyboard.press("[");
  await app.page.locator(".made-card", { hasText: "Plan" }).waitFor();
  await saved(app, "a.md", "[[Plan]]");
  await saved(app, "Plan.md", "one\ntwo");
  await keyboard.press("ControlOrMeta+z");
  await keyboard.press("ControlOrMeta+z");
  await saved(app, "a.md", "Plan\none\ntwo");
});
