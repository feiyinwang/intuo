import type { ChangeSet, Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { addToCard, addToNote } from "../../features/box/compose.ts";
import { cardEvents, keptIn, KEPT_BEHIND, putInside } from "../../features/cards/card-actions.ts";
import type { Choice } from "../../features/cards/choice-tabs.ts";
import { gap, moveCard } from "../../features/cards/move-cards.ts";
import { type Card, headingLevel, lastOwnLine, readCards } from "../../features/cards/read-cards.ts";
import { type Back, undoing, writeSteps } from "../../features/cards/steps.ts";
import { Combine, type Spot } from "../../features/combine/combine.ts";
import { periodPath } from "../../features/daily/daily.ts";
import { engine } from "../../features/engine-link/link.ts";
import { pathOf } from "../../features/links/follow.ts";
import { linkInto } from "../../features/combine/live.ts";
import { quoteInto } from "../../features/combine/quote.ts";
import { el } from "../../features/look/dom.ts";
import { failed, notice } from "../../features/notice/notice.ts";
import type { Page } from "../../features/page/page.ts";
import { titleOf } from "../../features/page/title.ts";
import { faceButton, type OpenFace, show } from "../../features/panes/panes.ts";
import { addressOf } from "../../features/pictures/picture.ts";
import { type OpenNote, openNote } from "../../features/saving/open-note.ts";
import { linkLine } from "../../features/write/link-line.ts";
import { sourcesOf, withoutSource } from "../../features/write/place-id.ts";
import { plainWords } from "../../features/write/plain-words.ts";
import { findPart } from "../../features/links/find-part.ts";
import { Board, type Idea } from "./board.ts";
import { cardsFromParagraphs, lineAfter } from "./edits.ts";
import { layout } from "./layout.ts";
import { Plates } from "./plates.ts";
import { paragraphs, telling, Tree, wordsShared } from "./tree.ts";
import "./map.css";

/** A note on the map: the text it was read from, and what changed since. */
type Source = { note: OpenNote; text: Text; since: ChangeSet | undefined; stop: () => void };
/** A line of a note, wherever the note is on the map. -1 means the note itself. */
type Line = { note: OpenNote; line: number };
/** The topic at the top, which level below it is on the table, the card held from it, and a second one picked for that. */
type Place = { root: number; plate: number; held: number | null; second: number | null };
type Mode = "wide" | "pane" | "phone";

const NOTE = 0;
/** The level that is on the table unless another one was asked for, and the one with the linked cards of other pages. */
const FIRST = 1;
const LINKED = -1;
/** So many notes are looked through for a word. */
const PAGES = 9;
const TABLE_HOLDS = 9;
const HAND_HOLDS = 7;
/** Above so many dots none is named until it is pointed at. */
const NAMES = 24;
const PHONE_NAMES = 4;
const WIDE = 860;
const PHONE = 700;
/** So many cards are shown that a page links to, that link to it, or that have a word. */
const MOST_NAMED = 12;
const MOST_LINKED = 6;
const MOST_FOUND = 24;

/** Opens the map of a page. `back` shows the page again. */
export async function openMap(page: Page, back: () => void, line: number | null = null): Promise<OpenFace> {
  // The note is here already, so it is read while the engine looks up the day.
  const today = periodPath("day", new Date());
  const map = new MapView(page);
  const linked = map.showPage(await openNote(page.path), line);
  map.head(await today, back);
  if (!map.connects) await linked;
  return { dom: map.dom, focus: () => map.appear(), close: () => map.close() };
}

/** The notes that a page links to, and those that link to it, the last changed first. */
async function linkedTo(path: string, names: string[]): Promise<string[]> {
  const [named, { mentions }] = await Promise.all([engine("find", { names: names.slice(0, MOST_NAMED) }), engine("mentions", { path })]);
  const linking = [...new Set(mentions.map((one) => one.path))].slice(0, MOST_LINKED * 2);
  return [...named.filter((one) => one !== null), ...linking];
}

class MapView {
  readonly dom = el("div", { class: "map", tabIndex: -1 });
  private readonly page: Page;
  private today = "";
  private sources: Source[] = [];
  /** Where the lines of each note start among those of the tree. */
  private starts: number[] = [];
  /** The pages that were gone through to come here. */
  private way: OpenNote[] = [];
  /** Cards of other pages that are linked with this one, or that have the words. */
  private outside: number[] = [];
  /** Which cards have the words that are looked for, once that was read. */
  private matches = new Map<number, boolean>();
  private tree = new Tree([]);
  private place: Place = { root: NOTE, plate: FIRST, held: null, second: null };
  private lit: number | null = null;
  /** What was clicked last. A click can move it away from under the pointer before the second one comes. */
  private clicked: Line | null = null;
  /** Whether the next card that is clicked meets the held one. Else it takes its place. */
  private choosing = false;
  private query = "";
  /** The telling words of the held card, and the cards of other notes that have some. */
  private like: Record<string, number> = {};
  private why = new Map<number, string>();
  private broughtFor: number | null = null;
  private counts = new Map<string, { cards: number; pages: Set<number> }>();
  private follow: string | null = null;
  private raisedTo: number | null = null;
  private asked = 0;
  /** Which plate has the linked cards. */
  private linkedPlate = 0;
  private dropped = new Map<number, [number, number]>();
  private mode: Mode = "wide";
  private size = "";
  private frame = 0;
  private sizes = new ResizeObserver(() => this.fit());
  private name = el("h1", { class: "map-name" });
  private trail = el("nav", { class: "map-trail", ariaLabel: "Where you are" });
  private deeper = el("p", { class: "map-deeper" });
  private plates = new Plates({ point: (id) => this.point(id), pick: (id) => this.pick(id), plate: (index) => this.lay(index) });
  private board = new Board({
    pick: (id) => this.pick(id),
    point: (id) => this.point(id),
    enter: (id) => this.enter(id),
    openPage: async (link) => show(await pathOf(link, this.page.path)),
    close: () => {
      this.choosing = false;
      this.go(this.place.root);
    },
    choose: () => {
      this.choosing = !this.choosing;
      this.draw();
    },
    write: (words) => this.write(words),
    find: (words) => this.find(words),
    split: () => this.finish("Every paragraph is a card", [this.change(this.sources[0]!, cardsFromParagraphs(new Tree(this.sources[0]!.note.text.toJSON())))]),
    join: (id, onto, how) => this.join(id, onto, how),
    follow: (word) => {
      this.follow = this.follow === word ? null : word;
      this.outside = this.cardsOutside();
      this.draw();
    },
    above: (id, event) => {
      const level = this.tree.dot(id).depth - this.tree.dot(this.place.root).depth;
      const own = this.tree.pageOf(id) === NOTE && this.tree.dot(id).form === "item";
      const plate = this.plates.aim(event, (plate) => own && plate > 0 && plate < level);
      if (event) this.raisedTo = plate;
      return plate !== null;
    },
    raise: (id) => this.raise(id),
    lay: (id, moved) => {
      if (this.place.held === null && this.lie === "table") this.dropped.set(id, moved);
      this.draw();
    },
  });
  private combine = new Combine({
    room: () => this.dom,
    cardAt: (spot) => {
      const id = this.dotOf(spot);
      return id === null ? undefined : this.cardOf(id);
    },
    shown: (spot) => {
      const id = this.dotOf(spot);
      return id === null ? undefined : this.board.shownAs(id);
    },
    say: (words) => this.page.view.state.facet(cardEvents).forEach(({ say }) => say(words)),
    home: () => this.sources[0]!.note,
    closed: () => this.dom.focus({ preventScroll: true }),
    made: () => void this.holdNew(),
    undone: () => this.refresh(true),
  });

  constructor(page: Page) {
    this.page = page;
    this.dom.append(this.trail, this.plates.dom, this.deeper, this.board.dom);
    this.dom.addEventListener("click", (event) => {
      if (event.detail === 1) this.clicked = null;
      if (event.detail !== 2 || !this.clicked) return;
      event.stopPropagation();
      this.goInto(this.clicked);
    }, true);
    this.dom.onkeydown = (event) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.stopPropagation();
      this.putBack();
    };
  }

  head(today: string, back: () => void): void {
    this.today = today;
    this.dom.prepend(el("div", { class: "map-head" }, this.name, faceButton("back", `Back to ${this.page.path === today ? "today" : titleOf(this.page.path)}`, back)));
  }

  /** Draws at once, and not only when the window tells the size. */
  appear(): void {
    this.fit();
    this.sizes.observe(this.dom);
    // The focus makes a long page lay itself out once more, so the cards are on screen before.
    // Whatever took the keys meanwhile keeps them.
    const { activeElement } = document;
    requestAnimationFrame(() => document.activeElement === activeElement && !this.dom.contains(activeElement) && this.dom.focus({ preventScroll: true }));
  }

  close(): void {
    this.asked++;
    this.combine.destroy();
    for (const { stop } of this.sources) stop();
    this.sizes.disconnect();
    this.plates.close();
    cancelAnimationFrame(this.frame);
  }

  // Which notes are on the map

  /** The cards of a page at once, and then those of others that are linked with it. */
  showPage(note: OpenNote, line: number | null = null): Promise<void> {
    this.load(note);
    this.go(...this.landing(NOTE));
    const held = line === null ? null : this.tree.startingAt(line);
    if (held !== null) this.hold(held);
    return this.bring();
  }

  /** Whether there are two cards to connect. */
  get connects(): boolean {
    return this.level().length > 1;
  }

  /** Puts the linked cards of other pages beside those of this one, or those with the words that are looked for. */
  private async bring(): Promise<void> {
    const ask = ++this.asked;
    const { query } = this;
    const [{ note }] = this.sources as [Source];
    const paths = query ? (await engine("search", { query, limit: PAGES })).map((hit) => hit.path) : await linkedTo(note.path, this.tree.linkedNotes);
    const held = this.place.held === null ? [] : [this.noteOf(this.place.held).path];
    const id = this.place.held;
    this.broughtFor = id;
    const words = id === null || query ? [] : [...telling(this.tree, id).keys()];
    const alike = words.length ? await engine("alike", { words, limit: 24 }) : { paths: [], weights: {} };
    if (ask !== this.asked) return;
    this.like = this.broughtFor === null ? {} : alike.weights;
    const others = [...new Set([...held, ...paths, ...alike.paths])].filter((path) => path !== note.path);
    const notes = await Promise.all(others.map(openNote));
    // The page's own cards are on screen first.
    if (this.connects && !query) await new Promise((painted) => requestAnimationFrame(() => setTimeout(painted)));
    while (this.board.pressed) await new Promise(requestAnimationFrame);
    if (ask !== this.asked) return;
    this.refresh();
    const { root, held: card } = this.place;
    const [top, only] = this.landing(NOTE);
    this.putBeside(notes);
    if (root === top && card === only) this.go(...this.landing(NOTE));
    else this.draw();
    this.broughtFor = this.place.held;
  }

  /** Puts a page on the map. What was on it before glides to its new place. */
  private load(note: OpenNote): void {
    for (const { stop } of this.sources) stop();
    this.rebuild(() => {
      [this.query, this.place.plate] = ["", FIRST];
      this.sources = [this.listen(note)];
    });
  }

  /** Puts other notes in the place of those beside the page, which is not read again. */
  private putBeside(notes: OpenNote[]): void {
    const { tree } = this;
    const [first = tree.dots.length] = tree.pages;
    const was = this.lines();
    const old = new Map(tree.dots.slice(first).map(({ id }) => [id, was(id)!]));
    for (const { stop } of this.sources.splice(1)) stop();
    this.starts.length = 1;
    tree.keepOwn();
    for (const note of notes) {
      this.sources.push(this.listen(note));
      this.starts.push(tree.lines.length + 1);
      tree.addPage(titleOf(note.path), note.text.toJSON());
    }
    this.outside = this.cardsOutside();
    const next = (id: number) => (id < first ? id : this.idAt(old.get(id)!));
    this.renumber(next);
    const { held, second } = this.place;
    if (held !== null) this.place.held = next(held);
    if (second !== null) this.place.second = next(second);
  }

  private listen(note: OpenNote): Source {
    const source: Source = { note, text: note.text, since: undefined, stop: () => {} };
    source.stop = note.listen((changes) => {
      source.since = source.since?.compose(changes) ?? changes;
      this.frame ||= requestAnimationFrame(() => this.refresh());
    });
    return source;
  }

  /** Reads the notes again, and tells what became of each idea. */
  private rebuild(change: () => void, moved: (one: Line) => number | null = ({ line }) => line): (id: number) => number | null {
    const was = this.lines();
    change();
    const { sources } = this;
    const lines: string[] = [];
    this.starts = sources.map(({ note, text }, index) => {
      if (index) lines.push(titleOf(note.path));
      const start = lines.length;
      for (const line of text.toJSON()) lines.push(line);
      return start;
    });
    this.tree = new Tree(lines, this.starts.slice(1).map((start) => start - 1), titleOf(sources[0]!.note.path));
    this.outside = this.cardsOutside();
    const next = (id: number): number | null => {
      const old = was(id);
      if (!old) return null;
      const line = old.line < 0 ? old.line : moved(old);
      return line === null ? null : this.idAt({ note: old.note, line });
    };
    this.renumber(next);
    return next;
  }

  private renumber(next: (id: number) => number | null): void {
    this.plates.renumber(next);
    this.board.renumber(next);
    this.dropped = new Map([...this.dropped].flatMap(([id, spot]) => (next(id) === null ? [] : [[next(id)!, spot] as const])));
    this.lit = null;
  }

  private cardsOutside(): number[] {
    const { tree, query } = this;
    this.matches.clear();
    if (query) return tree.pages.flatMap((page) => tree.dot(page).kids.filter((id) => this.has(id)).toReversed()).slice(0, MOST_FOUND);
    const own = (id: number) => tree.pageOf(id) === NOTE;
    const named = tree.links.flatMap(({ from, to }) => (own(from) && !own(to) ? [this.cardOutside(to)] : []));
    const linking = tree.links.flatMap(({ from, to }) => (own(to) && !own(from) && tree.dot(from).form !== "page" ? [this.cardOutside(from)] : []));
    const newest = linking.toSorted((a, b) => tree.pageOf(a) - tree.pageOf(b) || b - a);
    return unique([...unique(named).slice(0, MOST_NAMED), ...unique(newest).slice(0, MOST_LINKED), ...this.alike()]);
  }

  /** Whether an idea is linked with the held one. What was dropped into it is too. */
  private isTied(id: number): boolean {
    const { tree } = this;
    const { held } = this.place;
    return held !== null && tree.links.some(({ from, to }) => (tree.isInside(from, held) && tree.isInside(to, id)) || (tree.isInside(to, held) && tree.isInside(from, id)));
  }

  /** Cards of other notes that share a telling word with the held one and aren't linked with it. */
  private alike(): number[] {
    const { tree, like } = this;
    this.why.clear();
    this.counts.clear();
    const found = tree.pages.flatMap((page) => tree.dot(page).kids).flatMap((id) => {
      const shared = [...telling(tree, id)].filter(([word]) => like[word]).sort((a, b) => like[b[0]]! - like[a[0]]!);
      if (!shared.length || this.isTied(id)) return [];
      for (const [word] of shared) {
        const pile = this.counts.get(word) ?? { cards: 0, pages: new Set<number>() };
        pile.cards++;
        pile.pages.add(tree.pageOf(id));
        this.counts.set(word, pile);
      }
      if (!shared.some(([word]) => word === this.follow)) return [];
      this.why.set(id, shared.slice(0, 3).map(([, word]) => `“${word}”`).join(", "));
      return [{ id, score: shared.reduce((sum, [word]) => sum + like[word]!, 0) }];
    });
    return found.sort((a, b) => b.score - a.score).slice(0, TABLE_HOLDS).map(({ id }) => id);
  }

  /** The card of another page that an idea is in, or the page itself. */
  private cardOutside(id: number): number {
    let card = id;
    while (this.tree.dot(card).depth > 1) card = this.tree.dot(card).parent;
    return card;
  }

  /** Whether a card has all the words that are looked for, also inside it. */
  private has(id: number): boolean {
    const known = this.matches.get(id);
    if (known !== undefined) return known;
    const { first, last } = this.tree.dot(id);
    const text = this.tree.lines.slice(first, last + 1).join("\n").toLowerCase();
    const has = this.query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
    this.matches.set(id, has);
    return has;
  }

  /** Where ideas are in their notes, as the map is now. */
  private lines(): (id: number) => Line | null {
    const { tree, sources, starts } = this;
    return (id) => {
      const { first, form } = tree.dot(id);
      if (form === "note") return sources[0] ? { note: sources[0].note, line: -1 } : null;
      const index = form === "page" ? starts.indexOf(first + 1) : starts.findLastIndex((start) => start <= first);
      return { note: sources[index]!.note, line: form === "page" ? -1 : first - starts[index]! };
    };
  }

  private idAt({ note, line }: Line): number | null {
    const index = this.sources.findIndex((source) => source.note === note);
    if (index < 0) return null;
    const at = this.starts[index]! + line;
    return line < 0 && !index ? NOTE : at < (this.starts[index + 1] ?? Infinity) - 1 ? this.tree.startingAt(at) : null;
  }

  private noteOf(id: number): OpenNote {
    return (this.lines()(id) ?? { note: this.sources[0]!.note }).note;
  }

  /** The page's own text, when a note is the one that the map lies over. */
  private viewOf(note: OpenNote): { view?: EditorView } {
    return note.path === this.page.path ? { view: this.page.view } : {};
  }

  private spotOf(id: number): Spot {
    const { note, line } = this.lines()(id)!;
    return { note, from: note.text.line(line + 1).from, ...this.viewOf(note) };
  }

  private dotOf({ note, from }: Spot): number | null {
    this.refresh();
    return from <= note.text.length ? this.idAt({ note, line: note.text.lineAt(from).number - 1 }) : null;
  }

  /** An idea as a card of its note. */
  private cardOf(id: number): Card {
    const { line } = this.lines()(id)!;
    const { first, last, form } = this.tree.dot(id);
    return { first: line, last: line + last - first, form: form === "heading" || form === "paragraph" ? form : "bullet", level: headingLevel(this.tree.lines[first]!) };
  }

  // Where you are

  /** A level with one card is no place to connect things, so it is passed over. */
  private landing(id: number): [root: number, held: number | null] {
    if (id === NOTE && this.outside.length) return [id, null];
    const [only, ...more] = this.tree.dot(id).kids;
    if (only === undefined || more.length) return [id, null];
    return this.tree.dot(only).kids.length ? this.landing(only) : [id, only];
  }

  private go(root: number, held: number | null = null, second: number | null = null, plate = root === this.place.root ? this.place.plate : FIRST): void {
    this.choosing &&= held !== null && held === this.place.held && second === null;
    if (root !== this.place.root || held !== this.place.held || plate !== this.place.plate) this.dropped.clear();
    const elsewhere = root !== this.place.root;
    this.place = { root, plate, held, second };
    if (held !== this.broughtFor) {
      this.follow = null;
      if (held === null) {
        // Nothing to ask for: the cards that shared its words go with it.
        [this.like, this.broughtFor] = [{}, null];
        this.outside = this.cardsOutside();
      } else if (!this.query) void this.bring();
    }
    this.lit = null;
    // The words were for the topic that was there.
    if (elsewhere && this.query) this.find("");
    this.draw();
  }

  /** Shows one card. The map stays as it is, and the cards of its level come with it. */
  private hold(id: number): void {
    const { tree } = this;
    const { root } = this.place;
    const plate = tree.dot(id).depth - tree.dot(root).depth;
    if (this.level().includes(id) || this.guests().includes(id)) this.go(root, id);
    else if (plate > 0 && tree.isInside(id, root)) this.go(root, id, null, plate);
    else this.go(tree.dot(id).parent, id, null, FIRST);
  }

  /** A card that was just made, the last of this page, is held next. */
  private async holdNew(): Promise<void> {
    const { clicked } = this;
    this.query = "";
    this.refresh(true);
    await this.bring();
    const made = this.tree.dot(NOTE).kids.at(-1);
    if (made !== undefined && this.clicked === clicked) this.go(NOTE, made, null, FIRST);
  }

  /** Puts the cards of another level on the table, and a held one can meet them. The top one is a single dot, and a click on it goes up. */
  private lay(plate: number): void {
    const { root, held } = this.place;
    if (plate) this.go(root, held, null, plate === this.linkedPlate ? LINKED : plate);
    else this.pick(root);
  }

  private pick(id: number): void {
    const { root, held, second } = this.place;
    this.clicked = id === root ? null : this.lines()(id);
    if (id === second) return this.go(root, held);
    if (id === held) return;
    if (id === root) return this.putBack();
    if (!this.choosing || held === null) this.hold(id);
    else if (this.canJoin(id, held)) this.go(root, held, id);
  }

  /** What is inside a card comes on the table. */
  private enter(id: number): void {
    this.inPage(id, (now) => this.go(...this.landing(now)));
  }

  /** A second click on a dot or a card makes it the top of the map, also with nothing in it yet. */
  private goInto(line: Line): void {
    this.refresh();
    const now = this.idAt(line);
    if (now !== null) this.inPage(now, (id) => this.go(id, this.tree.dot(id).kids.length === 1 ? this.tree.dot(id).kids[0]! : null, null, FIRST));
  }

  private inPage(id: number, then: (id: number) => void): void {
    const line = this.lines()(id)!;
    const { note } = this.sources[0]!;
    if (line.note === note) return then(id);
    const before = this.way.indexOf(line.note);
    this.way = before < 0 ? [...this.way, note] : this.way.slice(0, before);
    this.load(line.note);
    then(this.idAt(line)!);
    void this.bring();
  }

  /** Back to a page that was gone through. */
  private backTo(index: number): void {
    const note = this.way[index]!;
    this.way.length = index;
    void this.showPage(note);
  }

  private find(words: string): void {
    this.query = words.trim();
    this.matches.clear();
    void this.bring();
  }

  /** Whether there is a table with more than the held card. */
  private get canPutBack(): boolean {
    const { root, plate, held } = this.place;
    return held !== null && (plate !== FIRST || this.query !== "" || this.tree.dot(root).kids.length + this.guests().length > 1);
  }

  /** The held card goes back to the table, or the level above comes back, or the page before. */
  private putBack(): void {
    const { tree } = this;
    const { root, plate, held, second } = this.place;
    if (second !== null || this.choosing) {
      this.choosing = false;
      return this.go(root, held);
    }
    if (this.canPutBack) return this.go(root);
    if (plate !== FIRST) return this.go(root, held, null, FIRST);
    let [up, was] = [tree.dot(root).parent, root];
    while (up >= 0 && tree.dot(up).kids.length < 2) [was, up] = [up, tree.dot(up).parent];
    if (up >= 0) this.go(up, was);
    else if (this.way.length) this.backTo(this.way.length - 1);
  }

  /** On another level than the first, all that is there. Else the cards of this topic, then the linked ones of others. A card with nobody beside it meets others as deep as it is. */
  private level(): number[] {
    const { tree, query } = this;
    const { root, plate, held } = this.place;
    const { kids } = tree.dot(root);
    const guests = this.guests();
    const found = (ids: number[]) => (query ? ids.filter((id) => id === held || this.has(id)) : ids);
    if (plate !== FIRST) return found(this.row());
    if (held === null || kids.length > 1 || query) return unique([...found(kids), ...guests]);
    const { depth } = tree.dot(held);
    return unique([...kids, ...guests, ...tree.dots.filter((dot) => dot.id !== NOTE && dot.depth === depth && tree.isInside(dot.id, NOTE)).map((dot) => dot.id)]);
  }

  /** The dots of the level that is on the table. */
  private row(): number[] {
    const { root, plate } = this.place;
    if (plate === LINKED) return this.guests();
    let row = [root];
    for (let level = 1; level <= plate; level++) row = row.flatMap((id) => this.tree.dot(id).kids);
    return row;
  }

  /** What is linked with something inside the topic and lies outside it, or what has the words. */
  private guests(): number[] {
    const { tree, outside, query } = this;
    const { root } = this.place;
    if (root === NOTE || query) return outside;
    const others = tree.links.flatMap(({ from, to }) => {
      const [a, b] = [tree.isInside(from, root), tree.isInside(to, root)];
      const other = a ? to : from;
      return a === b || tree.isInside(root, other) ? [] : [tree.pageOf(other) === NOTE ? other : this.cardOutside(other)];
    });
    return unique(others).slice(0, MOST_NAMED);
  }

  // Two cards

  private canJoin(id: number, onto: number): boolean {
    const { tree } = this;
    return !tree.isInside(id, onto) && !tree.isInside(onto, id) && [id, onto].every((one) => tree.dot(one).form !== "page" && this.noteOf(one).writable);
  }

  private join(id: number, onto: number, how: Choice): void {
    if (!this.canJoin(id, onto)) return this.draw();
    const [one, other] = [this.spotOf(id), this.spotOf(onto)];
    if (how === "combine") {
      this.go(this.place.root, this.place.held);
      void this.combine.start(one, other);
    } else void this.dropIn(one, other);
  }

  /** The card comes out of the one it is in, and stands right after it on the level it was dropped on. */
  private raise(id: number): void {
    const { tree } = this;
    const want = this.raisedTo! + tree.dot(this.place.root).depth;
    let up = id;
    while (tree.dot(up).depth > want) up = tree.dot(up).parent;
    const [card, holder] = [this.cardOf(id), this.cardOf(up)];
    const source = this.sources[0]!;
    const lines = source.text.toJSON();
    if (card.first > holder.last || card.last < holder.first) {
      // It only lies behind that one, so it is let go of and stands in its own place again.
      const named = (target: string) => {
        const at = target.startsWith("#") ? findPart(lines, target.slice(1)) : null;
        return at !== null && at >= card.first && at <= lastOwnLine(lines, card);
      };
      const free = lines.map((line, at) => (at < holder.first || at > holder.last ? line : sourcesOf(line).filter(named).reduce(withoutSource, line)));
      if (free.every((line, at) => line === lines[at])) return this.draw();
      this.go(this.place.root, null, null, this.raisedTo!);
      return this.finish(`Moved out of ${this.nameOf(up, 30)}`, [this.change(source, free)]);
    }
    const indent = (line: string) => /^\s*/.exec(line)![0];
    const [from, to] = [indent(lines[card.first]!), indent(lines[holder.first]!)];
    const words = lines.slice(card.first, card.last + 1).map((line) => to + line.slice(from.length));
    const next = lines.toSpliced(holder.last + 1, 0, ...words).toSpliced(card.first, card.last + 1 - card.first);
    this.go(this.place.root, null, null, this.raisedTo!);
    this.finish(`Moved out of ${this.nameOf(up, 30)}`, [this.change(source, next)]);
  }

  private async dropIn(one: Spot, other: Spot): Promise<void> {
    const card = (spot: Spot) => () => {
      const id = this.dotOf(spot);
      return id === null ? undefined : this.cardOf(id);
    };
    const [from, onto] = [card(one)(), card(other)()];
    if (!from || !onto) return;
    const lines = one.note.text.toJSON();
    if (one.note === other.note) {
      const change = this.sources.find(({ note }) => note === one.note)!;
      const top = readCards(lines).map(({ first, last }) => [first, last] as const);
      const [holds, held] = [onto, from].map(({ first }) => top.find(([start, end]) => start <= first && first <= end));
      // Inside one card its lines only change places. Between two the words go over, and the card stays.
      const quoted = holds && held === holds ? null : quoteInto(lines, from, onto);
      if (quoted) {
        // The two have met, though the card is still there.
        this.place.second = null;
        return this.finish(held?.[0] === from.first ? KEPT_BEHIND : keptIn(plainWords(lines[held ? held[0] : from.first]!).slice(0, 30)), [this.change(change, quoted.named, quoted.quoted)]);
      }
      const told = putInside(lines[onto.first]!);
      const { first, until } = gap(lines, from);
      return this.finish(told, [this.change(change, lines.toSpliced(first, until - first), moveCard(lines, from, onto, "into"))]);
    }
    try {
      this.finish(keptIn(titleOf(one.note.path)), (await linkInto({ ...one, card: card(one) }, { ...other, card: card(other) })).backs);
    } catch (error) {
      failed("Not moved", error);
    }
  }

  // The notes

  /** The new card goes at the end of what is on the table. */
  private write(words: string): void {
    this.refresh();
    const { root } = this.place;
    const source = this.sources[0]!;
    const lines = source.text.toJSON();
    this.finish("New card", [this.change(source, root === NOTE ? addToNote(lines, words).lines : addToCard(lines, this.cardOf(root), words).lines)]);
  }

  private change({ note }: Source, ...steps: string[][]): Back {
    return writeSteps(note, steps, this.viewOf(note).view);
  }

  /** Shows what was written, and says it. */
  private finish(told: string, backs: Back[]): void {
    this.refresh(true);
    if (!this.dom.contains(document.activeElement)) this.dom.focus({ preventScroll: true });
    notice(told, ...undoing(backs, () => this.dom.focus({ preventScroll: true })));
  }

  /** Reads what changed, and stays with the same cards. `own` when the change was made here. */
  private refresh(own = false): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const changed = new Map(this.sources.flatMap(({ note, text, since }) => (since ? [[note, { text, since }] as const] : [])));
    if (!changed.size) return;
    const old = this.tree;
    const update = () => this.sources.forEach((source) => ([source.text, source.since] = [source.note.text, undefined]));
    const next = this.rebuild(update, ({ note, line }) => {
      const one = changed.get(note);
      return one ? lineAfter(one.text, one.since, note.text, line) : line;
    });
    const { root, plate, held, second } = this.place;
    const gone = [second, held, root].find((id) => id !== null && next(id) === null);
    let top = root;
    while (next(top) === null) top = old.dot(top).parent;
    const [card, other] = [held, second].map((id) => (id === null ? null : next(id))) as [number | null, number | null];
    // A card can also move to another topic while it is held.
    if (plate !== FIRST || (held !== null && old.dot(held).parent !== root)) this.place = { root: next(top)!, plate, held: card, second: other };
    else if (card !== null) this.place = { root: this.tree.dot(card).parent, plate, held: card, second: other };
    else [this.place.root, this.place.held, this.place.second] = [...this.landing(next(top)!), null];
    if (plate !== FIRST && !this.row().length) this.place = { root: next(top)!, plate: FIRST, held: null, second: null };
    if (gone !== undefined && gone !== null && !own) notice(`${old.title(gone) || "The picture"} was deleted`);
    this.draw();
  }

  // Drawing

  private fit(): void {
    const { clientWidth, clientHeight } = this.dom;
    if (this.size === `${clientWidth} ${clientHeight}`) return;
    this.size = `${clientWidth} ${clientHeight}`;
    this.mode = innerWidth <= PHONE ? "phone" : this.dom.closest(".pane")?.matches(":only-child") ? (clientWidth >= WIDE ? "wide" : "phone") : "pane";
    this.dom.dataset.mode = this.mode;
    this.draw();
  }

  /** How the cards lie. More than fit in a hand stay on the table. */
  private get lie(): "table" | "fan" {
    const { held } = this.place;
    return held === null || this.why.size > 0 || this.counts.size > 0 || this.level().filter((id) => id !== held).length > HAND_HOLDS ? "table" : "fan";
  }

  private point(id: number | null): void {
    if (this.lit === id) return;
    this.lit = id;
    this.drawPlates();
    let card = id;
    while (card !== null && card >= 0 && !this.board.shownAs(card)) card = this.tree.dot(card).parent;
    this.board.point(card);
  }

  private draw(): void {
    if (!this.size) return;
    const focused = this.dom.contains(document.activeElement);
    this.name.textContent = this.nameOf(NOTE);
    this.drawTrail();
    this.drawPlates();
    this.drawBoard();
    // What had the keys can be gone now, and Escape must still go back.
    if (focused && !this.dom.contains(document.activeElement)) this.dom.focus({ preventScroll: true });
  }

  private drawPlates(): void {
    const { tree, mode, query } = this;
    const { root, plate, held, second } = this.place;
    const { clientWidth, clientHeight } = this.plates.dom;
    const guests = this.guests();
    const level = new Set(this.level());
    const lies = layout(tree, root, guests, clientWidth, clientHeight, mode === "phone" ? 2 : 3);
    const fits = this.row().length <= (mode === "phone" ? PHONE_NAMES : NAMES);
    this.linkedPlate = lies.linked;
    // What is too deep to be drawn is drawn at the dot that holds it.
    const drawn = (id: number) => {
      let at = id;
      while (at >= 0 && !lies.spots.has(at)) at = tree.dot(at).parent;
      return at;
    };
    const links = tree.links.map(({ from, to }) => ({ from: drawn(from), to: drawn(to) })).filter(({ from, to }) => from >= 0 && to >= 0 && !tree.isInside(from, to) && !tree.isInside(to, from));
    this.plates.show({
      tree,
      layout: lies,
      table: plate === LINKED ? lies.linked : plate,
      root,
      guests,
      links,
      planes: lies.plates.map((_, index) => (!index ? "" : index === lies.linked ? (query ? "Found" : "Other pages") : index === 1 ? "Its cards" : index === 2 ? "Inside them" : "Deeper")),
      level,
      lit: this.lit ?? held,
      pair: held !== null && second !== null ? [held, second] : null,
      name: (id) => this.nameOf(id, id === root ? 30 : level.size > 2 ? 18 : 26) + (guests.includes(id) && !this.outside.includes(id) ? `, in ${this.nameOf(tree.dot(id).parent, 18)}` : ""),
      named: (id) => fits && level.has(id),
    });
    this.deeper.textContent = lies.below > 0 ? `${lies.below} more level${lies.below > 1 ? "s" : ""} below. Pick a card to go down.` : "";
  }

  private drawTrail(): void {
    const { tree } = this;
    const { root, held } = this.place;
    const chain: number[] = [];
    for (let id = held ?? root; id >= 0; id = tree.dot(id).parent) chain.unshift(id);
    if (chain[0] !== NOTE) chain.unshift(NOTE);
    const steps: HTMLElement[] = this.way.map((note, index) => el("button", { onclick: () => this.backTo(index) }, this.pageName(note)));
    for (const [index, id] of chain.entries()) {
      const name = this.nameOf(id, chain.length > 2 ? 14 : 20);
      if (index === chain.length - 1) steps.push(el("span", { ariaCurrent: "location" }, name));
      else if (tree.dot(id).form === "page") steps.push(el("button", { onclick: () => this.enter(id) }, name));
      else steps.push(tree.dot(id).kids.length < 2 && index ? el("span", {}, name) : el("button", { onclick: () => this.go(id, null, null, FIRST) }, name));
    }
    const most = this.mode === "wide" ? 4 : 3;
    if (steps.length > most) steps.splice(1, steps.length - most + 1, el("span", {}, "…"));
    // The name of the page is right above.
    this.trail.replaceChildren(...(steps.length > 1 ? steps : []));
  }

  private drawBoard(): void {
    const { tree, mode, lie, query } = this;
    const { root, plate, held, second } = this.place;
    const cards = this.waiting();
    const moved = plate !== FIRST;
    const own = tree.dot(root).kids.length;
    const empty = !query && !tree.dot(NOTE).kids.length && !this.outside.length;
    const text = !query && !moved && held === null && !tree.dot(NOTE).kids.length ? paragraphs(tree) : [];
    const leaf = root !== NOTE && !own;
    const alone = !moved && held !== null && this.level().length === 1;
    const whole = held !== null && tree.dot(held).form === "page";
    const { writable } = held === null ? this.sources[0]!.note : this.noteOf(held);
    const many = query !== "" || cards.length > (held === null ? TABLE_HOLDS : HAND_HOLDS);
    this.board.show({
      place: `${this.sources[0]!.note.path} ${root} ${plate} ${query}`,
      held: held !== null ? this.idea(held) : leaf ? this.idea(root) : null,
      second: second === null ? null : this.idea(second),
      ideas: cards,
      idea: (id, tag) => this.idea(id, tag),
      lie,
      slot: whole || (held === null && !empty && !leaf) || text.length > 0 ? null : !writable ? "locked" : alone || empty || (leaf && held === null) ? "write" : this.choosing ? "choosing" : "drop",
      canClose: this.canPutBack,
      hint: query ? (cards.length ? "" : "No card has these words.") : leaf ? "Nothing in it yet." : empty || alone || many ? "" : moved && held === null ? (plate === LINKED ? "Cards of other pages that are linked with this one." : "What is inside the cards.") : held === null ? "Click a card or a dot to pick it up, double click to go into it." : own === 1 && !moved ? "Nothing else sits beside it, so these come from other topics." : mode === "wide" && !whole ? "Drag one up. A double click goes into it." : "",
      finder: text.length ? null : { count: many && !(held !== null && this.counts.size) ? `${cards.length} card${cards.length === 1 ? "" : "s"}` : "", words: query },
      words: held === null || query || whole ? [] : [...telling(tree, held)].flatMap(([stem, word]) => (this.counts.has(stem) ? [{ stem, word, count: this.counts.get(stem)!.cards, notes: [...this.counts.get(stem)!.pages].map((page) => this.nameOf(page, 24)), on: stem === this.follow }] : [])).sort((a, b) => a.count - b.count).slice(0, 3),
      paragraphs: text.length ? { text: text.map(([first, last]) => tree.lines.slice(first, last + 1).join("\n")), change: writable } : null,
      mayDrag: mode === "wide",
      dropped: this.dropped,
    });
  }

  /** The cards on the table or waiting, with why each is there. Those linked with the held one first, then those sharing a word when they are many. */
  private waiting(): { id: number; tag: string; outside: boolean }[] {
    const { tree, lie } = this;
    const { root, held } = this.place;
    const level = this.level().filter((id) => id !== held);
    const count = new Map<string, number>();
    if (held !== null) for (const id of level) count.set(tree.name(id), (count.get(tree.name(id)) ?? 0) + 1);
    const mine = held !== null && lie === "table" ? wordsShared(tree, held, level) : null;
    const joined = new Set(level.filter((id) => this.isTied(id)));
    const groups: { id: number; tag: string; outside: boolean }[][] = [[], [], [], []];
    for (const id of level) {
      const outside = this.outside.includes(id);
      const tied = joined.has(id);
      const group = tied ? 0 : outside ? 3 : mine?.has(id) ? 1 : 2;
      if (tree.dot(id).form === "page") {
        const { length } = tree.dot(id).kids;
        groups[group]!.push({ id, tag: `A page, ${length} card${length === 1 ? "" : "s"}`, outside: !tied });
        continue;
      }
      const linked = this.linkTag(id);
      const word = tied ? undefined : mine?.get(id);
      const away = tree.dot(id).parent !== root || (held !== null && count.get(tree.name(id))! > 1);
      const place = away ? `${outside ? "" : "in "}${this.nameOf(tree.dot(id).parent, 22)}` : "";
      const tag = tied && !linked.startsWith("From") ? (outside ? `${place} · linked` : `Linked to ${this.nameOf(held!, 18)}`) : word ? [place, `also “${word}”`].filter(Boolean).join(" · ") : linked || place;
      const same = held !== null && outside && !tied && this.why.get(id);
      groups[group]!.push({ id, tag: same ? `in ${place}` : outside && !tied && linked ? `${place} · ${linked}` : tag, outside: outside && (!tied || this.counts.size > 0) });
    }
    return this.why.size && held !== null ? [...groups[0]!, ...groups[3]!, ...groups[1]!, ...groups[2]!] : groups.flat();
  }

  /** Where an idea came from or what it is linked to, in plain words. */
  private linkTag(id: number): string {
    const { tree } = this;
    const own = tree.ties.filter((tie) => tie.from === id);
    const names = (ties: typeof own) => ties.map((tie) => (tie.to === null ? tie.shown : this.nameOf(tie.to, 18)));
    const [first] = own;
    const line = first ? tree.lines[first.line]! : "";
    if (linkLine(line) === "From") return `From ${names(own.filter((tie) => tie.line === first!.line)).join(" and ")}`;
    const others = [...names(own), ...tree.ties.filter((tie) => tie.to === id && linkLine(tree.lines[tie.line]!) !== "From").map((tie) => this.nameOf(tie.from, 18))];
    const said = /\]\]: ?(.+)$/.exec(line)?.[1];
    return others.length ? `Linked to ${others[0]}${others.length > 1 ? ` and ${others.length - 1} more` : said ? `: ${said}` : ""}` : "";
  }

  private idea(id: number, tag = ""): Idea {
    const { kids } = this.tree.dot(id);
    const face = this.tree.face(id);
    if (this.tree.dot(id).form === "page") face.title = this.nameOf(id);
    if (!face.words) face.words = kids.map((kid) => this.tree.title(kid)).filter(Boolean).slice(0, 2).join("\n");
    face.picture ||= kids.map((kid) => this.tree.face(kid).picture).find(Boolean) ?? "";
    const { path } = this.noteOf(id);
    return { id, face, name: this.nameOf(id, 40), address: face.picture && addressOf(path, face.picture), tag: face.page && !tag ? "has its own page" : tag, inside: kids.length };
  }

  private pageName({ path }: OpenNote): string {
    return path === this.today ? "Today" : titleOf(path);
  }

  /** A long line is called by its first words, cut where a phrase ends. */
  private nameOf(id: number, most = 60): string {
    const { form } = this.tree.dot(id);
    const page = form === "page" || form === "note";
    const title = page ? this.pageName(this.noteOf(id)) : this.tree.title(id) || "Picture";
    if (title.length <= most) return title;
    const phrase = /^(.{12,}?)[,.;:，。；：(（]/.exec(title)?.[1];
    return `${phrase && phrase.length <= most ? phrase : title.slice(0, most).replace(/\s+\S*$/, "")}…`;
  }
}

function unique(ids: number[]): number[] {
  return [...new Set(ids)];
}
