/**
 * What a reader sees of a shared note. The website draws its pages with this file and `reader-page.css`
 * (its `shared/take-reader.mjs` copies both), and the share window shows its preview with them, so the two can't differ.
 */

/** Words, how they look, and where they lead: b bold, i slanted, s struck, c code. */
export type Run = [text: string, look?: string, href?: string];

/** `picture` is the name of one that was sent along. `cards` are the ids of what is behind it. */
export type Block =
  | { kind: "heading"; level: number; runs: Run[] }
  | { kind: "text" | "quote"; runs: Run[]; cards?: string[] }
  | { kind: "item"; depth: number; sign: string; runs: Run[]; cards?: string[] }
  | { kind: "code"; text: string }
  | { kind: "picture"; picture: string }
  | { kind: "line" };

/** A card behind a paragraph. Without `body` a reader only gets its title. `date` is the day of its note, as 2026-03-03. */
export type Card = { id: string; title: string; date: string; size: string; whole: boolean; body: Block[] | null };
export type Article = { id: string; title: string; blocks: Block[]; cards: Card[] };

/** What happened with a card on this side. `others` asked for it too. */
export type Mine = { state: "asking" | "failed" } | { state: "asked"; now: boolean; day: string; others: number };

export type View = {
  /** The paragraph that is open, by its place among the blocks. */
  chosen: number | null;
  /** Every title of a long list is shown. */
  long: boolean;
  picked: ReadonlySet<string>;
  mine: Readonly<Record<string, Mine>>;
  /** The card that is read over the article. */
  reading: string | null;
  report: "" | "asked" | "sent" | "failed";
  /** What the button to keep a card says, and what it says of itself after a click. */
  keep: string;
  kept: string;
  /** Intuo did not open, so it is offered. */
  missing: boolean;
  /** Where the pictures are, before their names. */
  pictures: string;
};

/** What only the writer sees in the preview: who asked, by card. */
export type Writer = { asked: Readonly<Record<string, number>>; pictureOf: (name: string) => string };

const isOpen = ({ body, whole }: Card) => body !== null || whole;
const FEW = 3;
const SHOWN = 2;
const MOST_SAID = 99;

export const START: View = { chosen: null, long: false, picked: new Set(), mine: {}, reading: null, report: "", keep: "Save as Markdown", kept: "", missing: false, pictures: "" };

const esc = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");

const LOGO = '<svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true"><rect x="12" y="14" width="6" height="72" rx="3" opacity=".2"/><rect x="26" y="14" width="10" height="72" rx="5" opacity=".36"/><rect x="44" y="14" width="15" height="72" rx="7.5" opacity=".62"/><rect x="67" y="14" width="22" height="72" rx="11"/></svg>';
const sign = (path: string) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
const [BACK, FORWARD, CLOSE, TICK] = ["M10 3 5 8l5 5", "m6 3 5 5-5 5", "m4 4 8 8m0-8-8 8", "m4 8.5 2.7 2.7L12 5.5"].map(sign) as [string, string, string, string];

const TAGS: Record<string, string> = { b: "strong", i: "em", s: "s", c: "code" };
const SAFE = /^(?:https?:|mailto:)/i;

function words(runs: Run[]): string {
  return runs.map(([text, look = "", href = ""]) => {
    let html = esc(text);
    for (const one of look) if (TAGS[one]) html = `<${TAGS[one]}>${html}</${TAGS[one]}>`;
    return SAFE.test(href) ? `<a href="${esc(href)}" rel="nofollow noopener" target="_blank">${html}</a>` : html;
  }).join("");
}

const plain = (runs: Run[]) => runs.map(([text]) => text).join("");
const count = (many: number, one: string) => `${many} ${one}${many === 1 ? "" : "s"}`;
export const atMost = (many: number) => (many > MOST_SAID ? `${MOST_SAID}+` : `${many}`);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** 2026-03-03 as “3 March”, with the year when it is another one than `year`. */
export function said(day: string, year = new Date().getFullYear()): string {
  const [y, m, d] = day.split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]}${y === year ? "" : ` ${y}`}` : "";
}

export function nameOf({ title, date }: Pick<Card, "title" | "date">): string {
  return title || (date ? `A note from ${said(date)}` : "A note without a title");
}

const about = (card: Card, size: string) => [card.title && said(card.date), size].filter(Boolean).join(", ");

function block(one: Block, at: number, view: View, there: ReadonlySet<string>, address: (name: string) => string, asked = 0): string {
  if (one.kind === "picture") return `<figure><img src="${esc(address(one.picture))}" alt="" loading="lazy"></figure>`;
  if (one.kind === "line") return "<hr>";
  if (one.kind === "code") return `<pre><code>${esc(one.text)}</code></pre>`;
  if (one.kind === "heading") return `<h${Math.min(one.level + 1, 6)}>${words(one.runs)}</h${Math.min(one.level + 1, 6)}>`;
  const behind = one.cards?.filter((id) => there.has(id)).length ?? 0;
  const [look, depth] = one.kind === "item" ? [`item${one.sign ? " signed" : ""}`, one.depth] : [one.kind, 0];
  const mark = one.kind === "item" ? `<i class="sign" aria-hidden="true">${esc(one.sign)}</i>` : "";
  const chip = behind ? `<button class="chip" data-do="choose" data-at="${at}" aria-expanded="${view.chosen === at}">${count(behind, "note")}${asked ? `<b>, ${atMost(asked)} asked for</b>` : ""}</button>` : "";
  return `<div class="p ${look}${behind ? " has" : ""}${view.chosen === at ? " on" : ""}" style="--depth:${depth}"${behind ? ` data-do="choose" data-at="${at}"` : ""}>${mark}<p>${words(one.runs)}${chip}</p></div>`;
}

const body = (blocks: Block[], address: (name: string) => string) => `<div class="body">${blocks.map((one, at) => block(one, at, START, new Set(), address)).join("")}</div>`;

function waiting({ now, day, others }: Mine & { state: "asked" }): string {
  const also = others ? ` You and ${atMost(others)} ${others === 1 ? "other" : "others"} asked.` : "";
  return now
    ? '<p class="done">✓ Asked</p><p class="soft">The writer sees this when they open Intuo. Come back later.</p>'
    : `<p class="done">✓ You asked on ${said(day)}</p><p class="soft">${also ? `${also.trim()} The writer hasn’t opened it.` : "Not open yet. It will show here when it is."}</p>`;
}

/** A card by itself, for a paragraph with few. */
function face(card: Card, view: View, address: (name: string) => string, writer?: Writer): string {
  const mine = view.mine[card.id];
  const asked = writer?.asked[card.id] ?? 0;
  const open = card.body !== null;
  let more = "";
  if (open && !card.whole) more = `${body(card.body!, address)}${writer ? "" : keepButton(card, view)}`;
  else if (!open && !card.whole && !writer) {
    if (mine?.state === "asked") more = waiting(mine);
    else if (mine?.state === "asking") more = '<button class="b" disabled>Asking…</button>';
    else if (mine?.state === "failed") more = `<p class="bad">That didn’t go through.</p><button class="b main" data-do="ask" data-card="${card.id}">Try again</button>`;
    else more = `<button class="b" data-do="ask" data-card="${card.id}">Ask to see it</button>`;
  }
  const inside = `<h3>${esc(nameOf(card))}</h3><p class="soft">${about(card, card.whole ? "this is the whole card" : open ? "" : card.size)}</p>${more}`;
  if (!writer) return `<section class="k" data-card="${card.id}">${inside}</section>`;
  const tag = asked && !open ? `<b class="tag">${atMost(asked)} asked</b>` : "";
  return `<section class="k mine" data-do="change" data-card="${card.id}" tabindex="0" role="button" aria-haspopup="menu" aria-label="${esc(nameOf(card))}, ${open ? "open" : "only the title"}">${inside}${tag}</section>`;
}

function keepButton(card: Card, view: View): string {
  return `<button class="b keep" data-do="keep" data-card="${card.id}">${esc(view.kept || view.keep)}</button>${view.missing ? '<p class="soft">Intuo did not open. <a href="https://intuo.site" target="_blank" rel="noopener">Get Intuo</a></p>' : ""}`;
}

/** Many cards: what can be read comes first, the others are ticked. */
function list(cards: Card[], view: View): string {
  const [open, shut] = [cards.filter(isOpen), cards.filter((card) => !isOpen(card))];
  const left = shut.filter(({ id }) => view.mine[id]?.state !== "asked");
  const shown = view.long || shut.length <= FEW ? shut : shut.slice(0, SHOWN);
  const picked = left.filter(({ id }) => view.picked.has(id)).length;
  const row = (card: Card) => `<span><b>${esc(nameOf(card))}</b><small>${about(card, card.body || card.whole ? "" : card.size)}</small></span>`;
  const [asking, failed] = ["asking", "failed"].map((state) => left.some(({ id }) => view.mine[id]?.state === state));
  const ask = picked ? (picked === 1 ? "Ask to see this card" : `Ask to see these ${picked}`) : left.length < shut.length ? (left.length === 1 ? "Ask to see the other one" : `Ask to see the other ${left.length}`) : left.length === 1 ? "Ask to see it" : `Ask to see all ${left.length}`;
  return [
    open.length ? `<h2>${open.length} you can read now</h2>${open.map((card) => `<button class="k row${view.reading === card.id ? " now" : ""}" data-do="read" data-card="${card.id}">${row(card)}${FORWARD}</button>`).join("")}` : "",
    shut.length ? `<h2>${open.length ? `${shut.length} you can ask to see` : "Behind this paragraph"}</h2>` : "",
    ...shown.map((card) => view.mine[card.id]?.state === "asked"
      ? `<div class="k row">${row(card)}<em>✓ Asked</em></div>`
      : `<button class="k row${view.picked.has(card.id) ? " picked" : ""}" role="checkbox" aria-checked="${view.picked.has(card.id)}" data-do="pick" data-card="${card.id}">${row(card)}<i class="tick">${TICK}</i></button>`),
    shown.length < shut.length ? `<button class="more" data-do="long">${count(shut.length - shown.length, "more title")}</button>` : "",
    !shut.length ? "" : left.length
      ? `<div class="foot">${failed ? '<p class="bad">That didn’t go through.</p>' : ""}<button class="b main" data-do="askmany"${asking ? " disabled" : ""}>${asking ? "Asking…" : failed ? "Try again" : ask}</button></div>`
      : '<div class="foot"><p class="done">✓ You asked to see all. Come back later.</p></div>',
  ].join("");
}

function reading(cards: Card[], view: View, address: (name: string) => string): string {
  const open = cards.filter(isOpen);
  const at = open.findIndex(({ id }) => id === view.reading);
  const card = open[at];
  if (!card) return "";
  const turn = (by: number, name: string, icon: string) => `<button class="round" data-do="read" data-card="${open[at + by]?.id ?? ""}" aria-label="${name}"${open[at + by] ? "" : " disabled"}>${icon}</button>`;
  return `<div class="over" data-do="shut"><section class="read" role="dialog" aria-label="${esc(nameOf(card))}" tabindex="-1"><header>${turn(-1, "Card before", BACK)}<span>${at + 1} of ${open.length}</span>${turn(1, "Next card", FORWARD)}<button class="round" data-do="shut" aria-label="Back to the article">${CLOSE}</button></header><h2>${esc(nameOf(card))}</h2><p class="soft">${card.title ? said(card.date) : ""}</p>${body(card.body ?? [], address)}${keepButton(card, view)}</section></div>`;
}

function report({ report }: View): string {
  if (report === "sent") return '<p class="done">✓ Thank you. We will look at it.</p>';
  if (!report) return '<button class="small" data-do="report">Report this page</button>';
  return `<section class="k"><h3>What is wrong?</h3>${report === "failed" ? '<p class="bad">That didn’t go through. Try again.</p>' : ""}<button class="b" data-do="reported" data-kind="private">It shows private information</button><button class="b" data-do="reported" data-kind="other">It is something else</button></section>`;
}

const HOME = "https://intuo.site";

/** A single card as a page of its own, all of it in one piece. */
export function cardPage(title: string, blocks: Block[], address: (name: string) => string): string {
  // As on the card in the app, what it begins with stands above its title.
  const end = blocks.findIndex(({ kind }) => kind !== "picture");
  const top = blocks.slice(0, end < 0 ? blocks.length : end);
  return `<div class="alone"><main>${top.length ? body(top, address) : ""}${title ? `<h1>${esc(title)}</h1>` : ""}${top.length < blocks.length ? body(blocks.slice(top.length), address) : ""}<a class="made" href="${HOME}">${LOGO}intuo</a></main><footer><a href="${HOME}">Made from notes in Intuo. Get the app</a></footer></div>`;
}

/** The whole page of a note. With `writer` it is the preview in the app. */
export function readerPage(article: Article, view: View, writer?: Writer): string {
  const address = writer?.pictureOf ?? ((name: string) => `${view.pictures}${name}.jpg`);
  const there = new Map(article.cards.map((card) => [card.id, card]));
  const ids = new Set(there.keys());
  const at = view.chosen;
  const chosen = at === null ? undefined : article.blocks[at];
  const cards = [...new Set((chosen && "cards" in chosen && chosen.cards) || [])].flatMap((id) => there.get(id) ?? []);
  // What can be read comes first.
  if (!writer) cards.sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)));
  const many = !writer && cards.length > FEW;
  const panel = !cards.length
    ? '<p class="soft">Click a paragraph to see the notes behind it.</p>'
    : many ? list(cards, view) : `<h2>Behind this paragraph</h2>${cards.map((card) => face(card, view, address, writer)).join("")}`;
  const close = cards.length && !writer ? `<button class="round away" data-do="away" aria-label="Close">${CLOSE}</button>` : "";
  const has = article.blocks.some((one) => "cards" in one && one.cards?.some((id) => ids.has(id)));
  return `<div class="page${has ? " behind" : ""}"><article>${writer ? `<p class="by">${LOGO}Written from notes in Intuo</p>` : `<p><a class="by" href="${HOME}">${LOGO}Written from notes in Intuo</a></p>`}<h1>${esc(article.title)}</h1>${article.blocks.map((one, at) => block(one, at, view, ids, address, writer && "cards" in one ? one.cards?.filter((id) => writer.asked[id] && there.get(id)?.body === null).length : 0)).join("")}${writer ? "" : `<footer><a href="${HOME}">What is Intuo?</a>${report(view)}</footer>`}</article>${has ? `<aside class="${cards.length ? "full" : ""}" aria-live="polite">${close}${panel}</aside>` : ""}${view.reading ? reading(cards, view, address) : ""}</div>`;
}

/** A card as the lines of a note. `picture` says what to write for one. */
export function markdownOf(card: Card, from: { title: string; address: string }, picture: (name: string) => string): string {
  const run = ([text, look = "", href = ""]: Run) => {
    const mark = [...look].map((one) => ({ b: "**", i: "*", s: "~~", c: "`" })[one] ?? "").join("");
    const marked = `${mark}${text}${[...mark.matchAll(/\*\*|~~|\*|`/g)].reverse().join("")}`;
    return href && href !== text ? `[${marked}](${href})` : marked;
  };
  const line = (one: Block): string[] => {
    if (one.kind === "picture") return [`\t- ${picture(one.picture)}`];
    if (one.kind === "line") return [];
    if (one.kind === "code") return ["\t- ```", ...one.text.split("\n").map((line) => `\t  ${line}`), "\t  ```"];
    const depth = one.kind === "item" ? one.depth : 0;
    return [`${"\t".repeat(depth + 1)}- ${one.runs.map(run).join("").replaceAll("\n", " ")}`];
  };
  const source = `\t- From [${from.title.replaceAll(/[[\]\s]+/g, " ").trim()}](${from.address})${card.date ? `, ${said(card.date, 0)}` : ""}`;
  return [`- ${nameOf(card).replaceAll(/\s+/g, " ")}`, ...(card.body ?? []).flatMap(line), source].join("\n");
}

export const wordsOfCard = (card: Card) => [nameOf(card), ...(card.body ?? []).flatMap((one) => ("runs" in one ? [plain(one.runs)] : one.kind === "code" ? [one.text] : []))].join("\n");
