import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { type App, atRest, launch } from "../../tools/page.ts";
import { layOutWide, type Style, wrap } from "./layout.ts";

const picture = (width: number, height: number, color: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height / 2}" fill="${color}"/><rect y="${height / 2}" width="${width}" height="${height / 2}" fill="blue"/></svg>`;
const PICTURES = { "upright.svg": picture(600, 900, "red"), "wide.svg": picture(900, 500, "red"), "chat.svg": picture(400, 2400, "red") };
const LONG = Array.from({ length: 14 }, (_, at) => `\t- Line ${at + 1} says that writing a thing down is how I find out what I think about it.\n`).join("");

/** Opens the window on the first card, at its pictures. */
async function share(t: TestContext, text: string, size?: { width: number; height: number }): Promise<App> {
  const app = await shareLink(t, text, size);
  await usePictures(app);
  return app;
}
const usePictures = (app: App) => app.page.locator(".share").getByRole("button", { name: /^Use (a picture|pictures) instead$/ }).click();
async function shareLink(t: TestContext, text: string, size?: { width: number; height: number }): Promise<App> {
  const app = await launch({ "Ideas.md": text, ...PICTURES }, size);
  t.after(() => app.close());
  app.page.setDefaultTimeout(5000);
  await app.page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await app.start("/?note=Ideas.md");
  await app.cards.first().hover();
  await app.cards.first().getByRole("button", { name: "Share card" }).click();
  await app.page.locator(".share-go").waitFor();
  await atRest(app.page.locator(".share"));
  return app;
}
const button = (app: App, name: string) => app.page.locator(".share").getByRole("button", { name, exact: true });
const choice = (app: App, name: string) => app.page.getByRole("radio", { name, exact: true });
/** The color of the picture to share at a place, in its own pixels. */
const color = (app: App, x: number, y: number) => app.page.locator(".share canvas").evaluate((canvas: HTMLCanvasElement, [x, y]) => [...canvas.getContext("2d")!.getImageData(x!, y!, 1, 1).data].slice(0, 3).join(), [x, y]);
const RED = "255,0,0";
const BLUE = "0,0,255";

test("a card is copied as a picture with its words, can be saved too, and the note stays as it was", async (t) => {
  const text = "- Everyone has AI now\n\t- So having it can’t be the point.\n";
  const app = await share(t, text);
  await button(app, "Copy picture").click();
  await app.page.getByText("Copied. Paste it anywhere.").waitFor();
  await app.page.locator(".share").waitFor({ state: "detached" });
  const copied = await app.page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const { width, height } = await createImageBitmap(await item!.getType("image/png"));
    return [width, height, await navigator.clipboard.readText()];
  });
  assert.deepEqual(copied, [1080, 1080, "Everyone has AI now\nSo having it can’t be the point."]);
  const saved = app.page.waitForEvent("download");
  await app.page.getByRole("button", { name: "Save it too" }).click();
  assert.equal((await saved).suggestedFilename(), "Everyone has AI now.png");
  await app.page.getByText("Saved in Downloads").waitFor();
  assert.equal(app.read("Ideas.md"), text);
});

test("an upright photo shows whole, or fills the card and can be moved", async (t) => {
  const app = await share(t, "- Everyone has AI now\n\t- ![[upright.svg]]\n\t- So having it can’t be the point.\n");
  const left = 110;
  assert.notEqual(await color(app, left, 300), RED, "whole leaves room beside it");
  await choice(app, "Fill the card").click();
  assert.equal(await color(app, left, 300), RED);
  const box = (await app.page.locator(".share canvas").boundingBox())!;
  await app.page.mouse.move(box.x + 200, box.y + 200);
  await app.page.mouse.down();
  await app.page.mouse.move(box.x + 200, box.y - 200, { steps: 4 });
  await app.page.mouse.up();
  assert.equal(await color(app, 540, 300), BLUE, "the lower part came up");
  assert.equal(await app.page.locator(".share").count(), 1, "letting go outside doesn't close it");
});

test("a long card becomes several pictures, or only the ticked lines", async (t) => {
  const app = await share(t, `- Writing is thinking\n${LONG}`);
  await app.page.getByText("1 of 2", { exact: true }).waitFor();
  const saved: string[] = [];
  app.page.on("download", (one) => saved.push(one.suggestedFilename()));
  await choice(app, "Only a part").click();
  await button(app, "Copy picture").waitFor();
  const lines = app.page.getByRole("checkbox");
  assert.equal(await lines.count(), 14);
  await lines.last().click();
  await lines.first().focus();
  await app.page.keyboard.press("Space");
  assert.equal(await lines.first().getAttribute("aria-checked"), "false");
  assert.equal(await app.page.evaluate(() => document.activeElement?.getAttribute("data-name")), "1", "the keyboard stays where it was");
  await choice(app, "The whole card").click();
  await button(app, "Save 2 pictures").click();
  await app.page.getByText("Saved 2 pictures in Downloads").waitFor();
  await app.page.waitForTimeout(200);
  assert.deepEqual(saved, ["Writing is thinking 1.png", "Writing is thinking 2.png"]);
});

test("a card that is far too long asks what to share", async (t) => {
  const app = await share(t, `- All of it\n${LONG.repeat(12)}`);
  await app.page.getByText("This card is too long to share whole. Tick what you want to show.").waitFor();
  assert.equal(await choice(app, "The whole card").isDisabled(), true);
  await button(app, "Copy picture").waitFor();
});

test("a long screenshot goes on over the next picture, and its title comes first", async (t) => {
  const app = await share(t, "- What we agreed\n\t- ![[chat.svg]]\n");
  assert.equal(await color(app, 540, 700), RED);
  assert.notEqual(await color(app, 540, 90), RED);
  await button(app, "Next picture").click();
  assert.notEqual(await color(app, 540, 110), "255,255,255");
});

test("a lost picture is left out and said, and alone there is nothing to share", async (t) => {
  const app = await share(t, "- Idea\n\t- ![[gone.png]]\n\t- ![[wide.svg]]\n\n- ![[gone.png]]\n");
  await app.page.getByText("One picture could not be found, so it is left out.").waitFor();
  assert.equal(await color(app, 540, 200), RED);
  await app.page.keyboard.press("Escape");
  await app.cards.nth(1).hover();
  await app.cards.nth(1).getByRole("button", { name: "Share card" }).click();
  await app.page.getByText("There is nothing to share.", { exact: false }).waitFor();
  assert.equal(await button(app, "Copy link").isDisabled(), true);
});

test("two pictures share a card, or get one each", async (t) => {
  const app = await share(t, "- Two\n\t- ![[wide.svg]]\n\t- ![[upright.svg]]\n");
  await button(app, "Copy picture").waitFor();
  await choice(app, "One by one").click();
  await button(app, "Save 2 pictures").waitFor();
});

test("an open card can be shared, and Escape only closes the window", async (t) => {
  const app = await share(t, "- Idea\n\t- More words\n");
  await app.page.keyboard.press("Escape");
  await app.cards.first().click();
  await app.page.locator(".open-tools").getByRole("button", { name: "Share card" }).click();
  await app.page.locator(".share-go").waitFor();
  await app.page.keyboard.press("Escape");
  await app.page.locator(".share").waitFor({ state: "detached" });
  await app.page.locator(".open-tools").waitFor();
});

test("everything can be reached on a small screen", async (t) => {
  const app = await share(t, `- Writing is thinking\n${LONG}`, { width: 375, height: 640 });
  await choice(app, "Only a part").click();
  const box = await app.page.locator(".share").evaluate((one) => [one.scrollWidth, one.clientWidth]);
  assert.equal(box[0], box[1], "nothing sticks out");
  await button(app, "Copy picture").click();
  await app.page.getByText("Copied. Paste it anywhere.").waitFor();
});

test("words break where people would break them", () => {
  const measure = (text: string) => [...text].length;
  const lines = (text: string, width: number) => wrap(text, width, {} as Style, measure);
  assert.deepEqual(lines("one two, three", 8), ["one two,", "three"]);
  assert.deepEqual(lines("想法是写出来的，不是找到的。", 8).filter((line) => /^[，。]/.test(line)), []);
  assert.deepEqual(lines("abcdefghij", 4), ["abcd", "efgh", "ij"]);
});

test("on X nothing is said where X writes the title, however long the card is", () => {
  const measure = (text: string, { size }: Style) => ([...text].length * size) / 2;
  const wishes = { fill: false, from: 0, together: true, lines: null };
  for (const title of ["Short", "A title that goes on ".repeat(20)]) {
    const parts = Array.from({ length: 9 }, (_, line) => ({ kind: "words" as const, line, text: "More words ".repeat(9), depth: 0, heading: false }));
    const { height, paper, things } = layOutWide({ title, parts, behind: 0 }, new Map(), wishes, measure);
    const said = things.flatMap((thing) => (thing.kind === "words" ? [thing] : []));
    assert.ok(said.every(({ y, style }) => paper.y + y + style.line <= height * 0.85), title);
    assert.equal(said.at(-1)!.text.endsWith("…"), title !== "Short", "a title that is cut says so");
  }
});

/** A small intuo.site of its own. It keeps what it was sent. */
type Sent = { method: string; url: string; body: { key: string; title: string; blocks: { kind: string; picture?: string; runs?: string[][] }[]; cover: string; wide: string; name?: string; data?: string } };
async function site(t: TestContext) {
  const web = { sent: [] as Sent[], down: false };
  const server = createServer(async (request, answer) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    if (web.down) return void answer.writeHead(503).end();
    web.sent.push({ method: request.method!, url: request.url!, body: JSON.parse(`${Buffer.concat(chunks)}`) });
    if (request.url === "/n/pictures") return void answer.writeHead(204).end();
    answer.end(JSON.stringify({ address: `https://read.intuo.site/c/card${web.sent.length}` }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.INTUO_SITE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t.after(() => server.close());
  return web;
}

test("a link puts only this card online, the same card once, and it can be taken away", async (t) => {
  const web = await site(t);
  const app = await shareLink(t, "- Everyone has AI now\n\t- So having it can’t be the point.\n\t- ![[wide.svg]]\n\n- Something private\n");
  await button(app, "Copy link").click();
  await app.page.getByText("Link copied. This card is online now.").waitFor();
  assert.equal(await app.page.evaluate(() => navigator.clipboard.readText()), "https://read.intuo.site/c/card2");
  const [picture, { body: { key, ...card } }] = web.sent as [Sent, Sent];
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.deepEqual([picture.url, picture.body.key], ["/n/pictures", key], "its picture came first");
  assert.deepEqual([card.title, card.blocks], ["Everyone has AI now", [{ kind: "text", runs: [["So having it can’t be the point."]] }, { kind: "picture", picture: picture.body.name }]]);
  assert.ok(card.cover.startsWith("/9j/"), "a JPEG for the chat");
  const wide = await app.page.evaluate(async (jpeg) => {
    const { width, height } = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${jpeg}`)).blob());
    return [width, height];
  }, card.wide);
  assert.deepEqual(wide, [1080, 540], "X would cut any other shape");

  const open = async () => {
    await app.cards.first().hover();
    await app.cards.first().getByRole("button", { name: "Share card" }).click();
    await app.page.locator(".share-go").waitFor();
  };
  await open();
  await button(app, "Copy link").click();
  await app.page.locator(".share").waitFor({ state: "detached" });
  assert.equal(web.sent.length, 2, "it was online already");

  await app.start("/?note=Ideas.md");
  await app.cards.first().waitFor();
  const takeAway = async () => {
    await app.page.keyboard.press("ControlOrMeta+p");
    await app.page.getByRole("dialog").getByRole("textbox").fill("Notes and cards that are online");
    await app.page.getByRole("option", { name: "Notes and cards that are online" }).click();
    await app.page.getByRole("option", { name: "Everyone has AI now" }).click();
    await app.page.getByRole("option", { name: "Take it offline" }).click();
  };
  web.down = true;
  await takeAway();
  await app.page.getByText("It is still online.", { exact: false }).waitFor();
  web.down = false;
  await takeAway();
  await app.page.getByText("It is offline.", { exact: false }).waitFor();
  assert.deepEqual([web.sent.at(-1)!.method, web.sent.at(-1)!.url, web.sent.at(-1)!.body], ["DELETE", "/c/card2", { key }]);
});

test("a link has the ticked lines only, and without a connection the window says so", async (t) => {
  const web = await site(t);
  const app = await shareLink(t, `- Writing is thinking\n${LONG}`);
  await choice(app, "Only a part").click();
  await app.page.getByRole("checkbox").first().click();
  web.down = true;
  await button(app, "Copy link").click();
  await app.page.getByText("It was not copied.", { exact: false }).waitFor();
  web.down = false;
  await button(app, "Copy link").click();
  await app.page.getByText("Link copied.", { exact: false }).waitFor();
  const said = web.sent[0]!.body.blocks.map(({ runs }) => runs?.flat().join(""));
  assert.ok(said[0]!.startsWith("Line 2 says") && !said.some((line) => line!.startsWith("Line 14 ")), said.join("\n"));
});

test("the cards that a card was made from are beside it, and none says more than what is shared", async (t) => {
  const web = await site(t);
  const app = await shareLink(t, `- Dough\n${LONG}\t- Tea\n\t- hot and strong [[#^teatea|↗]]\n\t- Coal [[#^coalco|↗]]\n- Tea ^teatea\n\t- hot and strong\n- Coal ^coalco\n\t- said by Tom\n`);
  const beside = app.page.locator(".share-page aside");
  await beside.getByText("Coal").waitFor();
  assert.equal(await beside.getByText("hot and strong").count(), 1);
  assert.equal(await app.page.locator(".share-page").getByText("said by Tom").count(), 0);
  await choice(app, "Only a part").click();
  await app.page.locator(".share").getByRole("checkbox", { name: "hot and strong" }).click();
  await app.page.locator(".share").getByRole("checkbox", { name: "Coal" }).click();
  await button(app, "Copy link").click();
  await app.page.getByText("Link copied. This card is online now.").waitFor();
  const sent = web.sent.at(-1)!.body.blocks as { runs?: string[][]; small?: number }[];
  assert.deepEqual(sent.map(({ runs, small }) => [runs!.map(([text]) => text).join(""), small] as const).filter(([text]) => !text.startsWith("Line")), [["hot and strong", undefined], ["Coal", undefined], ["Tea", 0], ["Coal", 1]]);
});

test("a long card beside it shows its start, and all of it when asked", async (t) => {
  await site(t);
  const app = await shareLink(t, `- Dough\n\t- Tea\n${LONG.trimEnd()} [[#^teatea|↗]]\n- Tea ^teatea\n${LONG}`);
  const beside = app.page.locator(".share-page aside .k");
  const tall = () => beside.evaluate((one: HTMLElement) => one.offsetHeight);
  assert.ok((await tall()) < 300, `${await tall()}`);
  await beside.getByRole("button", { name: "Show all" }).click();
  assert.ok((await tall()) > 600, `${await tall()}`);
  await beside.getByRole("button", { name: "Show less" }).click();
  assert.ok((await tall()) < 300);
});

test("a link is the first choice, and shows a card of any length in one piece", async (t) => {
  const web = await site(t);
  const app = await shareLink(t, `- All of it\n\t- ![[wide.svg]]\n${LONG.repeat(12)}`);
  assert.equal(await app.page.locator(".share canvas").count(), 0);
  const preview = app.page.locator(".share-page");
  assert.equal(await preview.getByText("Line 14 says").count(), 12, "nothing is cut");
  assert.ok(await preview.evaluate((one) => one.scrollHeight > one.clientHeight * 3));
  await usePictures(app);
  assert.equal(await choice(app, "The whole card").isDisabled(), true);
  await button(app, "Back to the link").click();
  assert.equal(await choice(app, "The whole card").getAttribute("aria-checked"), "true", "what was ticked for pictures is not kept");
  await button(app, "Copy link").click();
  await app.page.getByText("Link copied. This card is online now.").waitFor();
  assert.equal(web.sent.at(-1)!.body.blocks.length, 1 + 14 * 12);
});
