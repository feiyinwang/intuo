import { engine } from "../engine-link/link.ts";
import { dayName, dayOf } from "../daily/dates.ts";
import { titleOf } from "../page/title.ts";
import { addressOf } from "../pictures/picture.ts";
import { openNote } from "../saving/open-note.ts";
import { base64, markOf, newKey, toJpeg } from "../share/online.ts";
import { load } from "../share/pictures.ts";
import { type Behind, cardAt, draftOf } from "./article.ts";
import type { Article, Block, Card } from "./reader-page.ts";

/** What readers get of a card. For the whole note it is what each card starts with. */
export type Choice = "open" | "title" | "hidden";

/** A card behind a note. `place` is the path of its note and its name in there, `mark` tells what of it is online. */
export type Kept = { id: string; place: string; title: string; choice: Choice; mark: string };

/** A note that is online, or was about to be. It lies in the notes folder, so another computer can answer too. */
export type Shared = { id: string; note: string; key: string; address: string; since: string; title: string; level: Choice; mark: string; cards: Kept[] };

/** A note as it is now. `behind` has null for a card that is gone. */
export type Reading = { title: string; blocks: Block[]; behind: Map<string, (Behind & { date: string }) | null> };

const TOGETHER = 6;
const MOST_PICTURES = 60;
const WIDEST = 1600;
const TALLEST = 5000;
const SIGNS = "abcdefghijklmnopqrstuvwxyz0123456789";

let known: Shared[] = [];

export async function loadShared(): Promise<Shared[]> {
  return (known = (await engine("shared", {})) as Shared[]);
}
/** Those that readers can open. */
export const online = () => known.filter(({ address }) => address);
export const sharedOf = (path: string) => known.find(({ note }) => note === path);

async function keep(one: Shared): Promise<void> {
  known = [...known.filter(({ id }) => id !== one.id), one];
  await engine("keepShared", { id: one.id, shared: one });
}

export async function forget({ id }: Shared): Promise<void> {
  known = known.filter((one) => one.id !== id);
  await engine("forgetShared", { id });
}

const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => SIGNS[byte % SIGNS.length]).join("");
const send = (method: "PUT" | "POST" | "DELETE", what: string, body: object) => engine("askSite", { method, place: `/n${what}`, body });

/** Reads a note with the cards behind it. Null when the note is gone. */
export async function readNote(path: string): Promise<Reading | null> {
  if ((await engine("find", { names: [path] }))[0] !== path) return null;
  const { title, blocks } = draftOf(titleOf(path), (await openNote(path)).text.toJSON());
  const targets = [...new Set(blocks.flatMap((block) => ("cards" in block && block.cards) || []))];
  const split = targets.map((target) => [target.split("#")[0]!, target.slice(target.indexOf("#") + 1)] as const);
  const paths = await engine("find", { names: split.map(([name]) => name || path) });
  const behind: Reading["behind"] = new Map();
  const places = new Map<string, string>();
  for (const [index, [name, part]] of split.entries()) {
    const note = name ? paths[index] : path;
    const place = `${note ?? name}#${part}`;
    places.set(targets[index]!, place);
    const card = note ? cardAt((await openNote(note)).text.toJSON(), part) : null;
    const day = note && dayOf(titleOf(note));
    behind.set(place, card && { ...card, title: card.title.slice(0, 300), body: addressed(card.body, note!), date: day ? dayName(day) : "" });
  }
  const placed = blocks.map((block) => ("cards" in block && block.cards ? { ...block, cards: [...new Set(block.cards.map((one) => places.get(one)!))] } : block));
  return { title: title.slice(0, 300), blocks: addressed(placed, path), behind };
}

/** Pictures by where the window gets them. */
const addressed = (blocks: Block[], note: string) => blocks.map((block): Block => (block.kind === "picture" ? { ...block, picture: addressOf(note, block.picture) } : block));

/** The note's cards with what was chosen for them before. New ones start like the whole note. A card whose note was renamed is still the same. */
export function cardsOf(reading: Reading, shared: Shared | undefined, level: Choice): Kept[] {
  const before = shared?.cards ?? [];
  const nameOf = (place: string) => place.slice(place.indexOf("#"));
  return [...reading.behind].flatMap(([place, card]): Kept[] => {
    const same = before.find((one) => one.place === place) ?? before.find((one) => nameOf(one.place) === nameOf(place) && nameOf(place).startsWith("#^"));
    if (same) return [{ ...same, place, title: card ? card.title : same.title }];
    return card ? [{ id: newId(), place, title: card.title, choice: level, mark: "" }] : [];
  });
}

/** What readers get to see of a card, or null for one that is hidden or gone. */
function cardFor({ id, choice }: Kept, card: ReturnType<Reading["behind"]["get"]>): Card | null {
  if (!card || choice === "hidden") return null;
  const { title, date, size, whole, body } = card;
  return { id, title, date, size, whole, body: choice === "open" && !whole ? body : null };
}

/** A card that is gone from the notes still shows its title, until the writer takes that away. */
const goneCard = ({ id, title }: Kept): Card => ({ id, title, date: "", size: "", whole: false, body: null });

export function articleOf(reading: Reading, cards: Kept[]): Article {
  const ids = new Map(cards.map(({ place, id }) => [place, id]));
  const blocks = reading.blocks.map((block) => ("cards" in block && block.cards ? { ...block, cards: block.cards.flatMap((place) => ids.get(place) ?? []) } : block));
  const shown = cards.flatMap((one) => (reading.behind.get(one.place) ? cardFor(one, reading.behind.get(one.place)) ?? [] : one.choice === "hidden" ? [] : [goneCard(one)]));
  return { id: "", title: reading.title, blocks, cards: shown };
}

export const isGone = (reading: Reading, { place, choice }: Kept) => choice !== "hidden" && !reading.behind.get(place);

const markOfArticle = ({ title, blocks }: Article) => markOf(JSON.stringify([title, blocks]));
const markOfCard = (card: Card | null) => (card ? markOf(JSON.stringify(card)) : "");

/** Whether readers see something else than what the note says now. */
export function isChanged(reading: Reading, shared: Shared): boolean {
  const cards = cardsOf(reading, shared, shared.level);
  const article = articleOf(reading, cards);
  return markOfArticle(article) !== shared.mark || article.cards.some((card) => {
    const one = cards.find(({ id }) => id === card.id)!;
    return !isGone(reading, one) && markOfCard(card) !== one.mark;
  });
}

type Sent = { lost: number };

/** Puts the note online as it is now, at the same address when it is there already. The pictures go first, so a reader never sees a hole. */
export async function putOnline(path: string, reading: Reading, cards: Kept[], level: Choice): Promise<Sent> {
  const before = sharedOf(path);
  const article = articleOf(reading, cards);
  // The key is kept before anything is sent. If the answer is lost, the next try finds the same page.
  const one: Shared = { ...(before ?? { id: newId(), note: path, key: newKey(), address: "", since: dayName(new Date()), mark: "" }), title: reading.title, level, cards };
  if (!before) await keep({ ...one, cards: [] });
  const kept = new Map(before?.cards.map((card) => [card.id, card]));
  const stays = (card: Card) => {
    const old = kept.get(card.id);
    return Boolean(before?.address && old && (isGone(reading, cards.find(({ id }) => id === card.id)!) || old.mark === markOfCard(card)));
  };
  const { swap, lost } = await sendPictures(one.key, [article.blocks, ...article.cards.filter((card) => !stays(card)).map(({ body }) => body ?? [])]);
  const sent = article.cards.map((card) => (stays(card) ? { id: card.id } : { ...card, body: card.body && swap(card.body) }));
  const { address } = (await send("PUT", "", { key: one.key, title: article.title, blocks: swap(article.blocks), cards: sent })) as { address: string };
  const marks = new Map(article.cards.map((card) => [card.id, stays(card) ? kept.get(card.id)!.mark : markOfCard(card)]));
  await keep({ ...one, address, mark: markOfArticle(article), cards: cards.map((card) => ({ ...card, mark: marks.get(card.id) ?? "" })) });
  return { lost };
}

/** Sends each picture once, and answers how to name them in what is sent after. One that can't be had is left out. */
async function sendPictures(key: string, all: Block[][]): Promise<{ swap: (blocks: Block[]) => Block[]; lost: number }> {
  const addresses = [...new Set(all.flat().flatMap((block) => (block.kind === "picture" ? [block.picture] : [])))];
  const names = new Map<string, string>();
  await eachOf(addresses.slice(0, MOST_PICTURES), async (address) => {
    const picture = await load(address);
    if (!picture) return;
    const { image, width, height, ground } = picture;
    const smaller = Math.min(1, WIDEST / width, TALLEST / height);
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(width * smaller)), height: Math.max(1, Math.round(height * smaller)) });
    const context = canvas.getContext("2d")!;
    context.fillStyle = ground;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = await base64(await toJpeg(canvas));
    const name = markOf(data);
    await send("PUT", "/pictures", { key, name, data });
    names.set(address, name);
  });
  const swap = (blocks: Block[]) => blocks.flatMap((block): Block[] => (block.kind !== "picture" ? [block] : names.has(block.picture) ? [{ ...block, picture: names.get(block.picture)! }] : []));
  return { swap, lost: addresses.length - names.size };
}

/** Changes what readers get of some cards. Answers with those that did not get through. */
export async function changeCards(path: string, reading: Reading, changes: ReadonlyMap<string, Choice>, level?: Choice): Promise<string[]> {
  const shared = sharedOf(path);
  if (!shared?.address) return [];
  const failed: string[] = [];
  const done = new Map<string, Kept>();
  await eachOf(shared.cards.filter(({ id, choice }) => changes.has(id) && changes.get(id) !== choice), async (one) => {
    const next = { ...one, choice: changes.get(one.id)! };
    try {
      const card = cardFor(next, reading.behind.get(one.place));
      if (card) {
        const { swap } = await sendPictures(shared.key, [card.body ?? []]);
        await send("PUT", "/cards", { key: shared.key, card: { ...card, body: card.body && swap(card.body) } });
      } else if (next.choice === "hidden") await send("DELETE", "/cards", { key: shared.key, card: one.id });
      else return void failed.push(one.id);
      done.set(one.id, { ...next, mark: markOfCard(card) });
    } catch {
      failed.push(one.id);
    }
  });
  const now = sharedOf(path);
  if (now && (done.size || level)) await keep({ ...now, level: level ?? now.level, cards: now.cards.map((one) => done.get(one.id) ?? one) });
  return failed;
}

export async function takeOffline(shared: Shared): Promise<void> {
  await send("DELETE", "", { key: shared.key });
  await forget(shared);
}

/** How many asked for each card, by the note. One that is no longer online is forgotten. */
export async function whoAsked(): Promise<Map<string, Record<string, number>>> {
  await loadShared();
  const all = online();
  if (!all.length) return new Map();
  const answers = (await send("POST", "/asked", { keys: all.map(({ key }) => key) })) as (Record<string, number> | null)[];
  const found = new Map<string, Record<string, number>>();
  for (const [index, one] of all.entries()) {
    const asked = answers[index];
    if (asked) found.set(one.id, asked);
    else await forget(one);
  }
  return found;
}

/** A few at a time. The first error ends it once those that run are done. */
async function eachOf<One>(all: One[], run: (one: One) => Promise<void>): Promise<void> {
  const left = [...all];
  const work = async () => {
    for (let one = left.shift(); one !== undefined; one = left.shift()) await run(one);
  };
  const done = await Promise.allSettled(Array.from({ length: Math.min(TOGETHER, all.length) }, work));
  const wrong = done.find((one) => one.status === "rejected");
  if (wrong) throw wrong.reason;
}
