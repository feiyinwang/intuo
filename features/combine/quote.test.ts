import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { type App, launch } from "../../tools/page.ts";
import { readCards } from "../cards/read-cards.ts";
import { tuckedCards } from "../cards/tucked.ts";
import { quoteInto } from "./quote.ts";

/** Drops the first card into the second one, and says what the note is then. */
function dropped(text: string): string | undefined {
  const lines = text.split("\n");
  const [card, onto] = readCards(lines);
  const next = quoteInto(lines, card!, onto!)?.quoted;
  if (!next) return undefined;
  const cards = readCards(next);
  assert.deepEqual([...tuckedCards(next, cards)], [[cards[0]!.first, cards[1]!.first]], "it lies behind");
  return next.join("\n").replace(/\^\w{6}\b/g, "^id");
}

test("every kind of card keeps its words, and lies behind the one that has them now", () => {
  assert.equal(dropped("- Tea\n- Dough"), "- Tea ^id\n- Dough\n  Tea [[#^id|↗]]");
  assert.equal(dropped("- Tea\n\t- [ ] buy it\n\t- [x] ask Tom\n- Dough\n\t- warm"), "- Tea ^id\n\t- [ ] buy it\n\t- [x] ask Tom\n- Dough\n\t- warm\n\t- Tea\n\t- [ ] buy it\n\t- [x] ask Tom [[#^id|↗]]");
  assert.equal(dropped("- ![[a.png]]\n- Dough\n\t- warm"), "- ![[a.png]] ^id\n- Dough\n\t- warm\n\t- ![[a.png]]\n\t- [[#^id|↗]]");
  assert.equal(dropped("- Tea\n\n1. One\n2. Two"), "- Tea ^id\n\n1. One\n2. Two\n3. Tea [[#^id|↗]]");
  assert.equal(dropped("- Tea\n\n## Later\nSlow"), "- Tea ^id\n\n## Later\nSlow\n\nTea [[#^id|↗]]");
  assert.equal(dropped("- \n- Dough"), undefined, "nothing to say, so it only moves");
});

test("a card with headings goes in as it is, and not as a row of bullets", () => {
  assert.equal(dropped("## Tea\nHot\n\n## Later\nSlow"), "## Tea ^id\nHot\n\n## Later\nSlow\n\n### Tea\nHot [[#^id|↗]]");
  const tea = "# Tea\n![[a.png]]\n- hot\n  - [ ] buy it\n\n## Green\n| x | y |\n```\n# code\n```\nlast";
  const inside = "  - # Tea\n    ![[a.png]]\n    - hot\n      - [ ] buy it\n\n  - ## Green\n    | x | y |\n    ```\n    # code\n    ```\n    last [[#Tea|↗]]";
  assert.equal(dropped(`${tea}\n\n# Dough\n- warm`), `${tea.replace("Tea", "Tea ^id")}\n\n# Dough\n- warm\n\n## ${tea.slice(2).replace("## Green", "### Green")} [[#^id|↗]]`);
  const named = quoteInto(`- Dough\n\n${tea}`.split("\n"), { first: 2, last: 12, form: "heading", level: 1 }, { first: 0, last: 0, form: "bullet", level: 0 })!;
  assert.equal(named.quoted.join("\n"), `- Dough\n${inside}\n\n${tea}`);
  assert.match(named.quoted[named.at]!, /last \[\[/);
  assert.equal(dropped("- Tea\n\t- # Hot\n\t- milk\n- Dough"), "- Tea ^id\n\t- # Hot\n\t- milk\n- Dough\n\t- Tea\n\t\t- # Hot\n\t\t- milk [[#^id|↗]]");
});

const NOTE = "- Tea ^teatea\n\t- hot and strong\n- Dough\n\t- twenty minutes\n\t- Tea\n\t- hot and strong [[#^teatea|↗]]\n- Lamp\n";
const card = (app: App, text: string) => app.cards.filter({ has: app.page.locator(".card-title", { hasText: text }) });
const names = (app: App) => app.page.locator(".card .card-title").allInnerTexts();
async function open(t: TestContext, notes: Record<string, string>): Promise<App> {
  const app = await launch(notes);
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.start("/?note=a.md");
  await app.cards.first().waitFor();
  return app;
}
/** Shows where the words of the open card came from. */
const ask = (app: App) => app.page.getByRole("button", { name: /^Written from/ }).click();
const cards = (app: App, count: number) => app.page.waitForFunction((count) => document.querySelectorAll(".card").length === count, count);
async function saved(app: App, text: string): Promise<void> {
  for (let tries = 0; app.read("a.md") !== text && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.equal(app.read("a.md"), text);
}
async function remove(app: App, name: string): Promise<void> {
  await card(app, name).hover();
  await card(app, name).getByRole("button", { name: "Delete card" }).click();
}

test("dropped words can be written on at once, look like the rest, and leave the card behind as it was", async (t) => {
  const app = await open(t, { "a.md": "- Tea\n\t- hot and strong\n- Dough\n\t- twenty minutes\n- Lamp\n" });
  const [from, to] = [(await card(app, "Tea").boundingBox())!, (await card(app, "Dough").boundingBox())!];
  await app.page.mouse.move(from.x + 40, from.y + 30);
  await app.page.mouse.down();
  await app.page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 });
  await app.page.mouse.up();
  await app.page.locator(".open-card-first", { hasText: "Dough" }).waitFor();
  const rows = app.page.locator(".cm-line.open-card");
  assert.deepEqual(await rows.allInnerTexts().then((all) => all.map((one) => one.replace(/^[^\p{L}]+/u, "").trim())), ["Dough", "twenty minutes", "Tea", "hot and strong"], "no mark, no box");
  assert.equal(await app.page.locator(".source").count(), 0, "the card is there when it is asked for");
  await app.page.keyboard.type(", with milk");
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.type("Then bake");
  for (let tries = 0; !app.read("a.md").includes("Then bake") && tries < 100; tries++) await app.page.waitForTimeout(20);
  const id = /Tea \^(\w{6})/.exec(app.read("a.md"))![1]!;
  await saved(app, `- Tea ^${id}\n\t- hot and strong\n- Dough\n\t- twenty minutes\n\t- Tea\n\t- hot and strong, with milk [[#^${id}|↗]]\n\t- Then bake\n- Lamp\n`);
  await ask(app);
  await app.page.locator(".source", { hasText: "hot and strong" }).waitFor();
  await app.page.keyboard.press("Escape");
  await app.page.locator(".open-paper").waitFor({ state: "detached" });
  assert.deepEqual(await names(app), ["Dough", "Lamp"]);
});

test("Undo after a drop takes back all of it, and the page is as it was", async (t) => {
  const note = "- Tea\n- Dough\n\t- warm\n- Lamp\n";
  const app = await open(t, { "a.md": note });
  for (const undo of [() => app.page.getByRole("button", { name: "Undo" }).click(), () => app.page.keyboard.press("ControlOrMeta+z")]) {
    await card(app, "Tea").dragTo(card(app, "Dough"));
    await app.page.locator(".open-card-first", { hasText: "Dough" }).waitFor();
    await undo();
    await saved(app, note);
    await app.page.locator(".open-paper").waitFor({ state: "detached" });
    await cards(app, 3);
  }
});

test("the open card shows where its words came from, and lets go of it without losing them", async (t) => {
  const app = await open(t, { "a.md": NOTE.replace("- Lamp", "\t- Far away [[b#^farfar|↗]]\n- Lamp"), "b.md": "- Far away ^farfar\n\t- over the hill\n" });
  assert.deepEqual(await names(app), ["Dough", "Lamp"]);
  assert.match(await card(app, "Dough").locator(".card-count").innerText(), /2 cards$/);
  await card(app, "Dough").click();
  await ask(app);
  await app.page.locator(".source", { hasText: "over the hill" }).waitFor();
  assert.deepEqual(await app.page.locator(".source-title").allInnerTexts(), ["Tea", "Far away"]);
  await app.page.getByRole("button", { name: "Take out Tea" }).click();
  await saved(app, NOTE.replace(" [[#^teatea|↗]]", "").replace("- Lamp", "\t- Far away [[b#^farfar|↗]]\n- Lamp"));
  await app.page.getByRole("button", { name: "Close" }).click();
  await cards(app, 3);
  assert.deepEqual(await names(app), ["Tea", "Dough", "Lamp"]);
});

test("the card comes back when the one with its words goes, and when only the words go", async (t) => {
  const app = await open(t, { "a.md": NOTE });
  await remove(app, "Dough");
  await cards(app, 2);
  assert.deepEqual(await names(app), ["Tea", "Lamp"]);
  await app.page.getByRole("button", { name: "Undo" }).click();
  await saved(app, NOTE);
  await cards(app, 2);
  assert.deepEqual(await names(app), ["Dough", "Lamp"]);
  await app.writeOutside("a.md", NOTE.replace("\t- Tea\n\t- hot and strong [[#^teatea|↗]]\n", ""));
  await cards(app, 3);
});

test("a card whose own words are gone is said to be gone, and nothing else changes", async (t) => {
  const app = await open(t, { "a.md": NOTE.replace("- Tea ^teatea\n\t- hot and strong\n", "") });
  await card(app, "Dough").click();
  await ask(app);
  await app.page.locator(".source", { hasText: "Not there any more" }).waitFor();
});

test("one card in two others lies behind the first, and is found from both", async (t) => {
  const app = await open(t, { "a.md": NOTE.replace("- Lamp", "- Lamp\n\t- strong [[#^teatea|↗]]") });
  assert.deepEqual(await names(app), ["Dough", "Lamp"]);
  await card(app, "Lamp").click();
  await ask(app);
  await app.page.locator(".source", { hasText: "Tea" }).click();
  await app.page.locator(".open-card-first", { hasText: "Tea" }).waitFor();
});

test("writing goes on behind the last words, also at the end of the note", async (t) => {
  for (const after of ["", "\n- Lamp\n"]) {
    const app = await open(t, { "a.md": `- Tea ^teatea\n- Dough\n  Tea [[#^teatea|↗]]${after}` });
    await card(app, "Dough").click();
    await app.page.locator(".sources-button").waitFor();
    await app.page.locator(".cm-line", { hasText: "Tea" }).last().click();
    await app.page.keyboard.press("End");
    await app.page.keyboard.type(" is hot.");
    await app.page.keyboard.press("Enter");
    await app.page.keyboard.type("Then bake.");
    await saved(app, `- Tea ^teatea\n- Dough\n  Tea is hot. [[#^teatea|↗]]\n  Then bake.${after}`);
  }
});

test("words copied to another note don't point to a card that isn't there", async (t) => {
  const app = await open(t, { "a.md": NOTE, "c.md": "Here.\n" });
  await app.page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await card(app, "Dough").click();
  await app.page.locator(".cm-line", { hasText: "twenty minutes" }).click();
  await app.page.keyboard.press("ControlOrMeta+a");
  await app.page.keyboard.press("ControlOrMeta+c");
  await app.start("/?note=c.md");
  await app.page.locator(".cm-line", { hasText: "Here." }).click();
  await app.page.keyboard.press("ControlOrMeta+a");
  await app.page.keyboard.press("ControlOrMeta+v");
  for (let tries = 0; !app.read("c.md").includes("strong") && tries < 100; tries++) await app.page.waitForTimeout(20);
  assert.match(app.read("c.md"), /strong/);
  assert.doesNotMatch(app.read("c.md"), /↗/);
});

test("others read the article once, with the card it came from beside it", async (t) => {
  const app = await open(t, { "a.md": NOTE });
  await card(app, "Dough").hover();
  await card(app, "Dough").getByRole("button", { name: "Share card" }).click();
  const page = app.page.locator(".share .page");
  await page.locator("aside", { hasText: "Tea" }).waitFor();
  assert.match(await page.innerText(), /Written from 1 note/);
  assert.match(await page.locator("aside").innerText(), /hot and strong/);
});
