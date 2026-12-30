import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { type App, atRest, launch } from "../../tools/page.ts";

type Sent = { method: string; url: string; body: any };
type Page = { gone: boolean; title: string; blocks: any[]; cards: Map<string, any>; asked: Record<string, number> };

/** The site as far as the app knows it. The real one has tests of its own. */
async function site(t: TestContext) {
  const pages = new Map<string, Page>();
  const web = { sent: [] as Sent[], pages, down: false, refuse: (_: Sent) => false, get page() { return [...pages.values()][0]!; }, title: (words: string) => [...[...pages.values()][0]!.cards.values()].find(({ title }) => title.startsWith(words)) };
  const answer = ({ method, url, body }: Sent): [number, unknown?] => {
    const page = pages.get(body.key);
    if (url === "/n/asked") return [200, body.keys.map((key: string) => (pages.get(key)?.gone === false ? pages.get(key)!.asked : null))];
    if (/^\/n\/[a-z2-7]{12}\/keep$/.test(url)) return [200, { card: { id: body.card, title: "Ask in writing", date: "2026-03-03", size: "2 lines", whole: false, body: [{ kind: "text", runs: [["Questions "], ["first", "b"]] }, { kind: "picture", picture: "0123456789abcdef" }] }, title: "Send it early", address: "https://read.intuo.site/n/abcdefghijkl", pictures: { "0123456789abcdef": "/9j/" } }];
    if (method === "PUT" && url === "/n") {
      const cards = new Map<string, any>(body.cards.map((card: any) => [card.id, Object.keys(card).length === 1 ? page!.cards.get(card.id) : card] as const));
      pages.set(body.key, { gone: false, asked: page?.asked ?? {}, title: body.title, blocks: body.blocks, cards });
      return [200, { address: `https://read.intuo.site/n/${"abcdefghijkl".slice(0, 11)}${"abcdefg"[[...pages.keys()].indexOf(body.key)]}` }];
    }
    if (method === "PUT" && url === "/n/pictures") return [204];
    if (!page || page.gone) return [410];
    if (method === "PUT") page.cards.set(body.card.id, body.card);
    else if (url === "/n/cards") page.cards.delete(body.card);
    else page.gone = true;
    return [204];
  };
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const one = { method: request.method!, url: request.url!, body: JSON.parse(`${Buffer.concat(chunks)}`) };
    if (web.down || web.refuse(one)) return void response.writeHead(503).end();
    web.sent.push(one);
    const [status, said] = answer(one);
    response.writeHead(status).end(said === undefined ? "" : JSON.stringify(said));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.INTUO_SITE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t.after(() => server.close());
  return web;
}

const NOTES = {
  "Early.md": "- We decide in the last five minutes.\n- It happens before the meeting. [[Interviews#^priya|↗]] [[2026-10-19#^read|↗]]\n- So send the pages the day before. ^send\n\t- From [[Interviews#^tom|Tom]] and [[2026-10-19#^only|Silence]]\n",
  "Interviews.md": "- Nobody may read this\n- Priya: agreed in chat ^priya\n\t- By Tuesday we all knew.\n\t- ![[talk.svg]]\n- Tom sends his pages on Sunday ^tom\n\t- He says Monday changes everything.\n",
  "2026-10-19.md": "- People read fast ^read\n\t- Six minutes of reading.\n- Silence is not a yes ^only\n",
  "talk.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="red"/></svg>',
};

async function start(t: TestContext, notes: Record<string, string> = NOTES, size?: { width: number; height: number }): Promise<App> {
  const app = await launch(notes, size);
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await app.start("/?note=Early.md");
  return app;
}
async function open(app: App): Promise<void> {
  await app.page.locator(".share-note-button").click();
  await app.page.locator(".share-note .share-go").waitFor();
  await atRest(app.page.locator(".share-note"));
}
const button = (app: App, name: string) => app.page.locator(".share-note").getByRole("button", { name, exact: true });
const says = (app: App, words: string) => app.page.getByText(words).first().waitFor();
const level = (app: App, name: string) => app.page.getByRole("radio", { name });
const card = (app: App, title: string) => app.page.locator(".k", { hasText: title });
async function choose(app: App, title: string, choice: string): Promise<void> {
  await card(app, title).click();
  await app.page.getByRole("menuitemradio", { name: choice }).click();
}
async function online(app: App): Promise<void> {
  await open(app);
  await button(app, "Copy link").click();
  await says(app, "Link copied. This note is online now.");
}
const people = async (app: App) => (await app.page.locator(".share-note-button b").count()) ? app.page.locator(".share-note-button b").textContent() : null;
/** Lets the app ask the site again, as it does each hour. */
async function askAgain(app: App): Promise<void> {
  await app.start("/?note=Early.md");
  await app.page.locator(".cm-content").first().waitFor();
}

test("the preview is what readers get: titles only, nothing else of the notes, and never the words of a closed card", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await open(app);
  await says(app, "4 of your cards are behind this note.");
  assert.equal(web.sent.length, 0, "nothing is sent before the link is copied");
  await button(app, "Copy link").click();
  await says(app, "Link copied. This note is online now.");
  assert.equal(await app.page.evaluate(() => navigator.clipboard.readText()), "https://read.intuo.site/n/abcdefghijka");
  assert.deepEqual([...web.page.cards.values()].map(({ title, date, size, whole, body }) => [title, date, size, whole, body]), [
    ["Priya: agreed in chat", "", "1 line and a picture", false, null],
    ["People read fast", "2026-10-19", "1 line", false, null],
    ["Tom sends his pages on Sunday", "", "1 line", false, null],
    ["Silence is not a yes", "2026-10-19", "", true, null],
  ]);
  const all = JSON.stringify(web.sent);
  for (const secret of ["Nobody may read", "By Tuesday", "Six minutes", "Monday", "Interviews", "^priya", "Early.md"]) assert.ok(!all.includes(secret), secret);
  assert.equal(app.read("Early.md"), NOTES["Early.md"], "the note stays as it was");
});

test("one choice for the whole note, and a click on a card changes only that one", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await open(app);
  await level(app, "Share everything").click();
  await app.page.getByText("By Tuesday we all knew.").waitFor();
  await level(app, "Hide the titles").click();
  assert.equal(await app.page.locator(".k").count(), 0);
  await level(app, "Show only the titles").click();
  await choose(app, "Priya", "Show it");
  await app.page.getByText("By Tuesday we all knew.").waitFor();
  await choose(app, "People read", "Hide it");
  await card(app, "People read").waitFor({ state: "detached" });
  await button(app, "Undo").click();
  await choose(app, "People read", "Hide it");
  await button(app, "Copy link").click();
  await says(app, "Link copied. This note is online now.");
  assert.equal(web.title("People read"), undefined, "a title that is a secret never leaves the notes");
  const [words, picture] = web.title("Priya").body;
  assert.deepEqual(words, { kind: "text", runs: [["By Tuesday we all knew."]] });
  const sent = web.sent.find(({ url }) => url === "/n/pictures")!;
  assert.equal(picture.picture, sent.body.name);
  assert.ok(sent.body.data.startsWith("/9j/"), "a JPEG");
});

test("a card with nothing more inside is shown whole, and offers no title alone", async (t) => {
  await site(t);
  const app = await start(t);
  await open(app);
  await card(app, "Silence").getByText("this is the whole card").waitFor();
  await card(app, "Silence").click();
  assert.deepEqual(await app.page.getByRole("menuitemradio").allTextContents(), ["Show it", "Hide it"]);
});

test("a changed note stays as it was for readers until it is put online again, at the same address", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await online(app);
  await app.writeOutside("Early.md", `${NOTES["Early.md"]}- Keep it to six pages.\n`);
  await app.page.getByRole("button", { name: "Share note, readers still see an older one" }).waitFor();
  await open(app);
  await says(app, "What readers will see");
  assert.equal(web.page.blocks.length, 3);
  await button(app, "Put the new one online").click();
  await says(app, "The link is the same.");
  assert.deepEqual([web.pages.size, web.page.blocks.length], [1, 4]);
  await app.page.keyboard.press("Escape");
  await app.page.locator(".share-note-button b").waitFor({ state: "detached" });
});

test("the writer sees who asked, opens all at once, and can undo it", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await online(app);
  const id = (title: string) => web.title(title).id;
  web.page.asked = { [id("Priya")]: 41, [id("People")]: 3, [id("Tom")]: 180 };
  await askAgain(app);
  await says(app, "People want to see 3 cards behind “Early”");
  assert.equal(await people(app), "3");
  await app.page.getByRole("button", { name: "See them" }).click();
  await says(app, "3 cards people asked for");
  await atRest(app.page.locator(".share-note"));
  await card(app, "Tom").getByText("99+ asked").waitFor();
  await button(app, "Show all 3").click();
  await says(app, "3 cards are open now");
  assert.ok(["Priya", "People", "Tom"].every((title) => web.title(title).body));
  assert.equal(await people(app), null);
  await button(app, "Undo").click();
  await app.page.locator(".note-head button:enabled", { hasText: "Show all 3" }).waitFor();
  assert.ok(["Priya", "People", "Tom"].every((title) => web.title(title).body === null));
  await app.page.keyboard.press("Escape");
  await askAgain(app);
  await app.page.locator(".share-note-button b").waitFor();
  await app.page.waitForTimeout(200);
  assert.equal(await app.page.locator(".notice").count(), 0, "it reminds once a day");
});

test("when only some get through, only those are open, and only the others are tried again", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await online(app);
  web.page.asked = Object.fromEntries([...web.page.cards.values()].filter(({ whole }) => !whole).map(({ id }) => [id, 2]));
  await askAgain(app);
  await open(app);
  web.refuse = ({ body }) => body.card?.title?.startsWith("Tom");
  await button(app, "Show all 3").click();
  await says(app, "2 of 3 are open");
  assert.equal(web.title("Tom").body, null);
  web.refuse = () => false;
  const before = web.sent.length;
  await button(app, "Try the other one").click();
  await says(app, "It is open now");
  assert.deepEqual([web.sent.length - before, web.title("Tom").body.length], [1, 1]);
});

test("without a connection nothing is said to be done", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await open(app);
  web.down = true;
  await button(app, "Copy link").click();
  await says(app, "It didn’t go through. Please check your connection and try again.");
  web.down = false;
  await button(app, "Copy link").click();
  await says(app, "Link copied. This note is online now.");
  assert.equal(web.pages.size, 1);
  await open(app);
  web.down = true;
  await level(app, "Share everything").click();
  await says(app, "That didn’t go through. Please try again.");
  assert.equal(await level(app, "Show only the titles").getAttribute("aria-checked"), "true");
  await button(app, "Take offline").click();
  await button(app, "Take it offline").click();
  await says(app, "It is still online. Please check your connection and try again.");
});

test("another computer with the same notes knows what is online, and can take it away", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await online(app);
  const folder = app.file(".");
  const other = await launch(folder);
  t.after(() => other.close());
  other.page.setDefaultTimeout(5000);
  await other.start("/?note=Early.md");
  await open(other);
  await other.page.getByText("Online since", { exact: false }).waitFor();
  await button(other, "Take offline").click();
  await says(other, "Readers will not see it any more. What they asked for goes too.");
  await button(other, "Take it offline").click();
  await says(other, "It is offline. The link says that you took it away.");
  assert.equal(web.page.gone, true);
  assert.deepEqual(readdirSync(app.file(".intuo/shared")), []);
});

test("a renamed note stays online, and one that was deleted can still be taken away", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await online(app);
  await app.page.keyboard.press("Control+p");
  await app.page.keyboard.type("Rename this");
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.type("Sooner");
  await app.page.keyboard.press("Enter");
  await says(app, "Renamed to “Sooner”");
  await open(app);
  await app.page.getByText("Online since", { exact: false }).waitFor();
  await app.page.keyboard.press("Escape");
  for (const command of ["Delete this note", "Notes and cards that are online"]) {
    await app.page.locator(".share-note").waitFor({ state: "detached" });
    await app.page.keyboard.press("Control+p");
    await app.page.keyboard.type(command);
    await app.page.keyboard.press("Enter");
    if (command.startsWith("Delete")) await says(app, "“Sooner” deleted");
  }
  await app.page.getByRole("option", { name: "Early" }).click();
  await button(app, "Take it offline").click();
  await says(app, "It is offline. The link says that you took it away.");
  assert.equal(web.page.gone, true);
});

test("a card that is gone from the notes can't be opened, and its title can be taken away", async (t) => {
  const web = await site(t);
  const app = await start(t);
  await online(app);
  web.page.asked = { [web.title("People").id]: 9 };
  await app.writeOutside("2026-10-19.md", "- Silence is not a yes ^only\n");
  await askAgain(app);
  await open(app);
  await says(app, "One card is not in your notes any more");
  await says(app, "“People read fast”, 9 asked");
  await button(app, "Remove its title too").click();
  await app.page.getByText("One card is not in your notes any more").waitFor({ state: "detached" });
  await app.page.locator(".note-levels button:enabled").first().waitFor();
  assert.equal(web.title("People"), undefined);
});

test("300 cards behind a note open at once", async (t) => {
  const web = await site(t);
  const many = Array.from({ length: 300 }, (_, at) => at);
  const app = await start(t, { "Early.md": many.map((at) => `- Line ${at} [[Pile#^c${at}|↗]]`).join("\n"), "Pile.md": many.map((at) => `- Card ${at} ^c${at}\n\t- Inside ${at}`).join("\n") });
  await online(app);
  assert.equal(web.page.cards.size, 300);
  web.page.asked = Object.fromEntries([...web.page.cards.keys()].slice(100, 112).map((id) => [id, 1]));
  await askAgain(app);
  await open(app);
  await app.page.locator(".k").first().getByText("Card 10").waitFor();
  await button(app, "Show all 12").click();
  await says(app, "12 cards are open now");
  assert.equal([...web.page.cards.values()].filter(({ body }) => body).length, 12);
});

test("a card of someone else's page is kept with its picture and where it came from, once", async (t) => {
  await site(t);
  const app = await start(t);
  const keep = (address: string) => app.page.evaluate((detail) => dispatchEvent(new CustomEvent("keep", { detail })), address);
  for (const wrong of ["intuo://keep/../c/x", "https://read.intuo.site/n/abcdefghijkl", "intuo://keep/abcdefghijkl/"]) await keep(wrong);
  await keep("intuo://keep/abcdefghijkl/card0001");
  await says(app, "Kept in “Kept from the web”");
  const text = app.read("Kept from the web.md");
  assert.match(text, /^- Ask in writing\n\t- Questions \*\*first\*\*\n\t- !\[\]\(<Kept from the web-assets\/[\w-]+\.jpg>\)\n\t- From \[Send it early\]\(https:\/\/read\.intuo\.site\/n\/abcdefghijkl\), 3 March 2026\n$/);
  assert.ok(existsSync(app.file(/<(.*)>/.exec(text)![1]!)));
  await keep("intuo://keep/abcdefghijkl/card0001");
  await says(app, "You have this card already");
  assert.equal(app.read("Kept from the web.md"), text);
});

test("everything can be reached with the keyboard and on a small screen", async (t) => {
  await site(t);
  const app = await start(t, NOTES, { width: 375, height: 667 });
  await open(app);
  const box = await app.page.locator(".share-note").evaluate((one) => [one.scrollWidth, one.clientWidth]);
  assert.equal(box[0], box[1], "nothing sticks out");
  await card(app, "Priya").focus();
  assert.equal(await app.page.locator(".note-preview").evaluate((one) => one.scrollLeft + one.scrollTop), 0, "the preview stays in its place");
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.press("ArrowDown");
  await app.page.keyboard.press("ArrowUp");
  await app.page.keyboard.press("Escape");
  await app.page.locator(".note-menu").waitFor({ state: "detached" });
  assert.equal(await app.page.locator(".share-note").count(), 1, "Escape closes one thing at a time");
  await button(app, "Copy link").click();
  await says(app, "Link copied. This note is online now.");
});

test("a card dropped into another one lies behind the note, open, and keeps its place there", async (t) => {
  const web = await site(t);
  const app = await start(t, { "Early.md": "- Big\n\t- one\n\t- Small\n\t\t- inside\n\t- Small\n\t\t- again\n" });
  await open(app);
  assert.equal(await level(app, "Share everything").getAttribute("aria-checked"), "true");
  assert.equal(await app.page.locator(".k").count(), 2);
  await button(app, "Copy link").click();
  await app.page.locator(".share-note").waitFor({ state: "detached" });
  assert.deepEqual(web.page.blocks.map(({ runs }) => runs[0][0]), ["Big", "one"]);
  assert.deepEqual([...web.page.cards.values()].map(({ title, body }) => [title, body[0].runs[0][0]]), [["Small", "inside"], ["Small", "again"]]);
  await open(app);
  assert.equal(await app.page.getByText("You changed this note since").count(), 0);
});
