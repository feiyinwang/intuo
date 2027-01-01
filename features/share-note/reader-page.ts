/**
 * What a reader sees of a shared note. The website draws its pages with this file and `reader-page.css`
 * (its `shared/take-reader.mjs` copies both), and the share window shows its preview with them, so the two can't differ.
 */

/** Words, how they look, and where they lead: b bold, i slanted, s struck, c code. */
export type Run = [text: string, look?: string, href?: string];

/** `picture` is the name of one that was sent along. `cards` are the ids of what is behind it. In a single card, blocks with the same `small` are one card behind it. */
export type Block = { small?: number } & (
  | { kind: "heading"; level: number; runs: Run[] }
  | { kind: "text" | "quote"; runs: Run[]; cards?: string[] }
  | { kind: "item"; depth: number; sign: string; runs: Run[]; cards?: string[] }
  | { kind: "code"; text: string }
  | { kind: "picture"; picture: string }
  | { kind: "line" }
);

/** A card behind a paragraph. Without `body` a reader only gets its title. `date` is the day of its note, as 2026-03-03. */
export type Card = { id: string; title: string; date: string; size: string; whole: boolean; body: Block[] | null };
export type Article = { id: string; title: string; blocks: Block[]; cards: Card[] };

/** What stands below the cards. Empty: what follows from what was asked before. */
export type Step = "" | "asking" | "failed" | "crowded" | "form" | "wrong" | "sending" | "unsent" | "privacy" | "nomail" | "mailed" | "deleted";

export type View = {
  /** The notes stand beside the article. */
  open: boolean;
  /** Every one of many notes is shown. */
  all: boolean;
  /** The article is long, so the way to its notes stands at its end too. */
  long: boolean;
  /** The day on which this browser asked for a card. */
  mine: Readonly<Record<string, string>>;
  /** Asked for, and not looked at since they opened. */
  fresh: ReadonlySet<string>;
  /** Were open, and are not any more. */
  shut: ReadonlySet<string>;
  /** How many that were asked for are gone. */
  lost: number;
  step: Step;
  email: string;
  /** Whether an address waits for the notes. Not known before the site has answered. */
  mail: boolean | undefined;
  news: boolean;
  /** The card that is read in the place of the article. */
  reading: string | null;
  /** How the card that is read can be kept, by what this reader has. */
  keeping: "" | "mac" | "phone" | "other";
  kept: string;
  report: "" | "asked" | "sent" | "failed";
  /** Where the pictures of the article are. */
  pictures: string;
};

/** What only the writer sees in the preview: who asked, by card. */
export type Writer = { asked: Readonly<Record<string, number>>; pictureOf: (name: string) => string };

const isOpen = ({ body, whole }: Card) => body !== null || whole;
const FEW = 10;
const SHOWN = 8;
const MOST_SAID = 99;
export const DAYS = 14;

export const START: View = { open: false, all: false, long: false, mine: {}, fresh: new Set(), shut: new Set(), lost: 0, step: "", email: "", mail: undefined, news: false, reading: null, keeping: "", kept: "", report: "", pictures: "" };

const esc = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");

const LOGO = '<svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true"><rect x="12" y="14" width="6" height="72" rx="3" opacity=".2"/><rect x="26" y="14" width="10" height="72" rx="5" opacity=".36"/><rect x="44" y="14" width="15" height="72" rx="7.5" opacity=".62"/><rect x="67" y="14" width="22" height="72" rx="11"/></svg>';
const sign = (path: string) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
const [BACK, FORWARD, CLOSE, NOTES] = ["M10 3 5 8l5 5", "m6 3 5 5-5 5", "m4 4 8 8m0-8-8 8", "M5.2 2.4h6.4a2 2 0 0 1 2 2v5.6M3.6 5.2h5.6a1.200 1.200 0 0 1 1.200 1.200v6a1.200 1.200 0 0 1-1.200 1.200H3.600a1.200 1.200 0 0 1-1.200-1.200v-6a1.200 1.200 0 0 1 1.200-1.200z"].map(sign) as [string, string, string, string];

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

function block(one: Block, address: (name: string) => string): string {
  if (one.kind === "picture") return `<figure><img src="${esc(address(one.picture))}" alt="" loading="lazy"></figure>`;
  if (one.kind === "line") return "<hr>";
  if (one.kind === "code") return `<pre><code>${esc(one.text)}</code></pre>`;
  if (one.kind === "heading") return `<h${Math.min(one.level + 1, 6)}>${words(one.runs)}</h${Math.min(one.level + 1, 6)}>`;
  const [look, depth] = one.kind === "item" ? [`item${one.sign ? " signed" : ""}`, one.depth] : [one.kind, 0];
  const mark = one.kind === "item" ? `<i class="sign" aria-hidden="true">${esc(one.sign)}</i>` : "";
  return `<div class="p ${look}" style="--depth:${depth}">${mark}<p>${words(one.runs)}</p></div>`;
}

const body = (blocks: Block[], address: (name: string) => string) => `<div class="body">${blocks.map((one) => block(one, address)).join("")}</div>`;

/** A card behind the card, with everything in it. Its lines stand as far left as they can. */
function smallCard(blocks: Block[], address: (name: string) => string): string {
  const [first, ...rest] = blocks;
  const named = first && "runs" in first;
  const least = Math.min(...rest.map((one) => (one.kind === "item" ? one.depth : Infinity)));
  const lines = (named ? rest : blocks).map((one) => block(one.kind !== "item" ? one : one.depth > least || one.sign ? { ...one, depth: one.depth - least } : { kind: "text", runs: one.runs }, address));
  const all = `${named ? `<h2>${first.kind === "item" && first.sign ? `${esc(first.sign)} ` : ""}${words(first.runs)}</h2>` : ""}${lines.join("")}`;
  return `<section class="k card-frame">${rowsOf(blocks) > ROWS ? `<div class="start">${all}</div><button type="button" class="more" data-do="whole" aria-expanded="false">Show all</button>` : all}</section>`;
}

/** A card behind the card shows about so many rows of text at first. A little more than that is shown whole. */
const ROWS = 11;
const LETTERS = 38;
const PICTURE_ROWS = 8;
/** Letters of these scripts are twice as wide. */
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;

function rowsOf(blocks: Block[]): number {
  const rows = (text: string) => text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length + (line.match(WIDE)?.length ?? 0)) / LETTERS)), 0);
  return blocks.reduce((sum, one) => sum + ("runs" in one ? rows(plain(one.runs)) : one.kind === "code" ? one.text.split("\n").length : one.kind === "picture" ? PICTURE_ROWS : 1), 0);
}

const act = (name: string, what: string, look = "b main") => `<button type="button" class="${look}" data-do="${what}">${name}</button>`;

/** The first words inside, or what is there when there are none. */
function inside({ body, size }: Card): string {
  const said = (body ?? []).flatMap((one) => ("runs" in one ? [plain(one.runs)] : one.kind === "code" ? [one.text] : [])).join(" ").slice(0, 300);
  return said || size.charAt(0).toUpperCase() + size.slice(1);
}

function face(card: Card, view: View, writer: Writer | undefined, news: boolean): string {
  const open = isOpen(card);
  const tag = view.fresh.has(card.id) && open ? '<small class="good">✓ Just opened</small>' : view.shut.has(card.id) && !open ? "<small>The writer closed it again</small>" : news ? (view.mine[card.id] ? "<small>You asked</small>" : '<small class="good">New</small>') : "";
  const words = `<h3>${esc(nameOf(card))}</h3>${tag}${card.body?.length ? `<p>${esc(inside(card))}</p>` : ""}`;
  if (writer) {
    const asked = open ? 0 : writer.asked[card.id];
    return `<section class="k card-frame mine${open ? "" : " shut"}" data-do="change" data-card="${card.id}" tabindex="0" role="button" aria-haspopup="menu" aria-label="${esc(nameOf(card))}, ${open ? "open" : "only the title"}">${words}${card.whole ? "<small>this is the whole card</small>" : ""}${asked ? `<b class="tag">${atMost(asked)} asked</b>` : ""}</section>`;
  }
  return open
    ? `<button type="button" class="k card-frame${view.reading === card.id ? " now" : ""}" data-do="read" data-card="${card.id}">${words}</button>`
    : `<section class="k card-frame shut">${words}</section>`;
}

function mailForm({ step, email }: View): string {
  const wrong = { wrong: "Check the address.", unsent: "That didn’t go through. Try again." }[step as string];
  return `<label for="mail">Your email</label><input id="mail" type="email" autocomplete="email" maxlength="254" data-do="type" value="${esc(email)}"${wrong ? ' aria-invalid="true" aria-describedby="wrong"' : ""}>${wrong ? `<p class="bad" id="wrong">${wrong}</p>` : ""}<button type="button" class="b main" data-do="mail"${step === "sending" ? " disabled" : ""}>${step === "sending" ? "One moment…" : "Email me"}</button>`;
}

/** Asking, and what follows from it. One thing at a time. */
function foot(cards: Card[], view: View): string {
  const closed = cards.filter((card) => !isOpen(card));
  const left = closed.filter(({ id }) => !view.mine[id] && !view.shut.has(id));
  const waiting = closed.filter(({ id }) => view.mine[id] && !view.shut.has(id));
  const part = (title: string, more = "") => `<div class="foot" role="status"><h2>${title}</h2>${more}</div>`;
  const choices = (...all: string[]) => `<div class="two">${all.join("")}</div>`;
  switch (view.step) {
    case "asking": return `<div class="foot bare"><button type="button" class="b main" disabled>Asking…</button></div>`;
    case "failed": return part("That didn’t go through", act("Try again", "ask"));
    case "crowded": return part("Too many tries", `<p>Wait a minute, then ask again.</p>${act("Try again", "ask")}`);
    case "form": case "wrong": case "sending": case "unsent":
      return part("We asked the writer", `<p>Want to know when ${waiting.length === 1 ? "it opens" : "they open"}?</p>${mailForm(view)}${choices(act("No, thanks", "nomail", "small"), act("Privacy", "privacy", "small line"))}`);
    case "privacy": return part("Your email", `<p>The writer never sees it. We delete it after one email, or after ${DAYS} days if the notes stay closed. Our mail service keeps a delivery record for 30 days.</p>${choices(act("Back", "form", "small"))}`);
    case "nomail": return part("We asked the writer", "<p>Come back any time to look.</p>");
    case "deleted": return part("Your email is deleted", "<p>Come back any time to look.</p>");
  }
  const lost = view.lost ? `<p>${count(view.lost, "note")} you asked for ${view.lost === 1 ? "is" : "are"} gone.</p>` : "";
  if (left.length) {
    const some = left.length < cards.length;
    const what = Object.keys(view.mine).length ? (left.length === 1 ? "the new one" : `the ${left.length} new ones`) : some ? `the other ${left.length === 1 ? "one" : left.length}` : left.length === 1 ? "it" : `all ${left.length}`;
    return `<div class="foot bare">${lost}${act(`Ask to see ${what}`, "ask")}</div>`;
  }
  const forget = act("Delete my email", "unmail", "small line");
  const failed = view.kept && !view.reading ? `<p class="bad">${view.kept}</p>` : "";
  // They saw the notes open before the email went out.
  if (!waiting.length) return lost || view.mail ? `<div class="foot">${lost}${view.mail ? forget + failed : ""}</div>` : "";
  if (view.step === "mailed" || view.mail) {
    const news = `<button type="button" class="news" role="checkbox" aria-checked="${view.news}" data-do="news"><i class="tick-box"></i>Keep my email for news about Intuo Notes</button>`;
    return part("We’ll email you", `<p>${view.news ? "One more step for the news: confirm it in your inbox." : `Once, when ${waiting.length === 1 ? "the note opens" : "the notes open"}. Then we delete your email.`}</p>${news}${choices(forget)}${failed}`);
  }
  const day = waiting.map(({ id }) => view.mine[id]!).sort().at(-1)!;
  if (Date.now() - Date.parse(day) > DAYS * 86_400_000) return `<div class="foot">${lost}<p>${waiting.length === cards.length ? "The notes" : `The other ${waiting.length === 1 ? "one" : waiting.length}`} stayed closed.</p></div>`;
  const opened = cards.some((card) => isOpen(card) && view.mine[card.id]);
  const form = view.mail === false ? mailForm(view) : "";
  return opened ? part(`${waiting.length === 1 ? "One is" : `${waiting.length} are`} still closed`, lost + form) : part(`You asked on ${said(day)}`, `<p>Not open yet.</p>${lost}${form}`);
}

/** The cards in the order of the article. For a reader those come first that just changed, then what can be read. */
function sorted({ blocks, cards }: Article, view: View, writer?: Writer): Card[] {
  const order = new Map([...new Set(blocks.flatMap((one) => ("cards" in one && one.cards) || []))].map((id, at) => [id, at]));
  const rank = (card: Card) => (writer ? (isOpen(card) ? 0 : -(writer.asked[card.id] ?? 0)) : view.fresh.has(card.id) && isOpen(card) ? 0 : view.shut.has(card.id) ? 1 : isOpen(card) ? 2 : view.mine[card.id] ? 4 : 3);
  return [...cards].sort((a, b) => rank(a) - rank(b) || (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
}

function pane(cards: Card[], view: View, writer?: Writer): string {
  const shown = view.all || writer || cards.length <= FEW ? cards : cards.slice(0, SHOWN);
  const closed = cards.filter((card) => !isOpen(card));
  const news = !writer && closed.some(({ id }) => view.mine[id]) && closed.some(({ id }) => !view.mine[id]);
  const more = cards.length - shown.length;
  return `<aside aria-label="Notes behind this article" tabindex="-1">${notesHead(cards.length, !writer)}${shown.map((card) => face(card, view, writer, news && !isOpen(card))).join("")}${more ? act(`${more} more`, "all", "more") : ""}${writer ? "" : foot(cards, view)}</aside>`;
}

const notesHead = (many: number, closes = true) => `<header><b>${count(many, "note")}</b>${closes ? `<button type="button" class="round" data-do="away" aria-label="Close the notes">${CLOSE}</button>` : ""}</header>`;
const wayTo = (notes: string, open: boolean, opened = 0) => `<p><button type="button" class="from" data-do="open" aria-expanded="${open}">${NOTES}${opened ? `${count(opened, "note")} just opened` : `Written from ${notes}`}${FORWARD}</button></p>`;
const back = (words: string, what: string) => `<button type="button" class="back" data-do="${what}">${BACK}<span>${esc(words)}</span></button>`;

function reading(card: Card, view: View, title: string, address: (name: string) => string): string {
  return `<article class="note">${back(title, "shut")}<h1>${esc(nameOf(card))}</h1>${(card.body ?? []).map((one) => block(one, address)).join("")}<p class="end">${view.kept ? `<span role="status">${esc(view.kept)}</span>` : act("Keep this note", "keep", "small line")}</p></article>`;
}

function keeping({ keeping, kept }: View): string {
  const get = (look: string) => `<a class="${look}" href="${HOME}" target="_blank" rel="noopener">Get Intuo Notes for Mac</a>`;
  const ways = { mac: get("b main") + act("Save as Markdown", "save", "small"), other: act("Save as Markdown", "save") + get("small"), phone: act("Send it to myself", "send") + act("Copy the words", "copy", "small") }[keeping || "other"];
  return `<article class="keeping">${back("The note", "unkeep")}<div><h1>Keep it in Intuo Notes</h1><p>A notes app. Your notes stay on your Mac.</p>${ways}<p role="status">${esc(kept)}</p></div></article>`;
}

function report({ report }: View): string {
  if (report === "sent") return '<p class="done">✓ Thank you. We will look at it.</p>';
  if (report === "") return "";
  return `<section class="k card-frame"><h3>What is wrong?</h3>${report === "failed" ? '<p class="bad">That didn’t go through. Try again.</p>' : ""}<button class="b" data-do="reported" data-kind="private">It shows private information</button><button class="b" data-do="reported" data-kind="other">It is something else</button></section>`;
}

const HOME = "https://intuo.site";

/** A single card as a page of its own, all of it in one piece. The cards that it was made from lie beside it, behind a button. */
export function cardPage(title: string, all: Block[], address: (name: string) => string, open = false): string {
  const blocks = all.filter(({ small }) => small === undefined);
  const inside = [...new Set(all.flatMap(({ small }) => small ?? []))].map((one) => all.filter(({ small }) => small === one));
  // As on the card in the app, what it begins with stands above its title.
  const end = blocks.findIndex(({ kind }) => kind !== "picture");
  const top = blocks.slice(0, end < 0 ? blocks.length : end);
  const card = `<div class="alone"><main class="card-frame">${top.length ? body(top, address) : ""}${title ? `<h1>${esc(title)}</h1>` : ""}${inside.length ? wayTo(count(inside.length, "note"), open) : ""}${top.length < blocks.length ? body(blocks.slice(top.length), address) : ""}<a class="made" href="${HOME}">${LOGO}intuo notes</a></main><footer><a href="${HOME}">Made from notes in Intuo Notes. Get the app</a></footer></div>`;
  return inside.length ? `<div class="page${open ? " behind" : ""}">${card}<aside${open ? "" : " hidden"} aria-label="Notes behind this card" tabindex="-1">${notesHead(inside.length)}${inside.map((one) => smallCard(one, address)).join("")}</aside></div>` : card;
}

/** Makes such a page answer: the button brings in the notes, and they go by their cross, Escape or a tap beside them. A long one opens up. */
export function answerCard(root: HTMLElement): void {
  const [page, notes, way] = [".page", "aside", ".from"].map((one) => root.querySelector<HTMLElement>(one));
  if (!page || !notes || !way) return;
  const turn = (open: boolean) => {
    notes.hidden = !open;
    notes.classList.toggle("fresh", open);
    page.classList.toggle("behind", open);
    way.ariaExpanded = `${open}`;
    (open ? notes : way).focus({ preventScroll: true });
  };
  root.addEventListener("click", ({ target }) => {
    const one = target as Element;
    if (one.closest("a")) return;
    const more = one.closest<HTMLElement>("[data-do=whole]");
    if (more) {
      const card = more.closest<HTMLElement>(".k")!;
      const whole = card.classList.toggle("whole");
      more.ariaExpanded = `${whole}`;
      more.textContent = whole ? "Show less" : "Show all";
      // The end of a long card is far below its start.
      if (!whole) card.scrollIntoView({ block: "nearest" });
    } else if (one.closest(".from")) turn(Boolean(notes.hidden));
    else if (one.closest(".round") || (!notes.hidden && !one.closest("aside") && getComputedStyle(notes).position === "absolute")) turn(false);
  });
  const leave = (event: KeyboardEvent) => {
    if (!root.isConnected) return root.ownerDocument.removeEventListener("keydown", leave);
    if (event.key !== "Escape" || notes.hidden) return;
    event.preventDefault();
    turn(false);
  };
  root.ownerDocument.addEventListener("keydown", leave);
}

/** The whole page of a note. With `writer` it is the preview in the app. */
export function readerPage(article: Article, view: View, writer?: Writer): string {
  const address = writer?.pictureOf ?? ((name: string) => `${view.pictures}${name}.jpg`);
  const cards = sorted(article, view, writer);
  const card = cards.find(({ id }) => id === view.reading);
  const many = cards.filter((card) => view.fresh.has(card.id) && isOpen(card)).length;
  const way = cards.length ? wayTo(count(cards.length, "note"), view.open, many) : "";
  const end = `<footer><a class="made" href="${HOME}">${LOGO}intuo notes</a>${writer ? "" : `<span>${view.report ? "" : act("Report", "report", "small line")}<a href="${HOME}">Get the app</a></span>${report(view)}`}</footer>`;
  const main = card && view.keeping ? keeping(view) : card ? reading(card, view, article.title, address) : `<article><h1>${esc(article.title)}</h1>${way}${article.blocks.map((one) => block(one, address)).join("")}${view.long ? way : ""}${end}</article>`;
  return `<div class="page${view.open && cards.length ? " behind" : ""}${card ? " reads" : ""}">${main}${view.open && cards.length ? pane(cards, view, writer) : ""}</div>`;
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
