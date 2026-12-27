import type { ChangeSet, Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { addToCard, addToNote } from "../../features/box/compose.ts";
import { cardEvents, putInside } from "../../features/cards/card-actions.ts";
import type { Choice } from "../../features/cards/fan.ts";
import { gap, moveCard } from "../../features/cards/move-cards.ts";
import { type Card, headingLevel } from "../../features/cards/read-cards.ts";
import { type Back, undoing, writeSteps } from "../../features/cards/steps.ts";
import { Combine, type Spot } from "../../features/combine/combine.ts";
import { periodPath } from "../../features/daily/daily.ts";
import { engine } from "../../features/engine-link/link.ts";
import { pathOf } from "../../features/links/follow.ts";
import { moveAcross } from "../../features/links/move-across.ts";
import { el } from "../../features/look/dom.ts";
import { notice } from "../../features/notice/notice.ts";
import type { Page } from "../../features/page/page.ts";
import { titleOf } from "../../features/page/title.ts";
import { faceButton, type OpenFace, show } from "../../features/panes/panes.ts";
import { addressOf } from "../../features/pictures/picture.ts";
import { type OpenNote, openNote } from "../../features/saving/open-note.ts";
import { linkLine } from "../../features/write/link-line.ts";
import { Board, type Idea } from "./board.ts";
import { cardsFromParagraphs, lineAfter } from "./edits.ts";
import { layout } from "./layout.ts";
import { Plates } from "./plates.ts";
import { paragraphs, Tree, wordsShared } from "./tree.ts";
import "./map.css";

/** A note on the map: the text it was read from, and what changed since. */
type Source = { note: OpenNote; text: Text; since: ChangeSet | undefined; stop: () => void };
/** A line of a note, wherever the note is on the map. -1 means the note itself. */
type Line = { note: OpenNote; line: number };
/** The topic at the top, how many levels below it the table is, the card held from it, and a second one picked for that. */
type Place = { root: number; plate: number; held: number | null; second: number | null };
type Mode = "wide" | "pane" | "phone";

const NOTE = 0;
const PAGES = 9;
const TABLE_HOLDS = 9;
const HAND_HOLDS = 7;
/** Above so many dots none is named until it is pointed at. */
const NAMES = 24;
const PHONE_NAMES = 4;
const WIDE = 860;
const PHONE = 700;
const FOUND = 60;
/** Of a longer note only the first cards are shown beside others. */
const MOST_LINES = 400;
/** So many ideas of other pages are shown with a page. */
const MOST_LINKED = 6;

/** Opens the map of a page, or of all ideas when there is nothing on it to connect. `back` shows the page again. */
export async function openMap(page: Page, back: () => void): Promise<OpenFace> {
  // The note is here already, so it is read while the engine looks up the day.
  const today = periodPath("day", new Date());
  const map = new MapView(page);
  const linked = map.showPage(await openNote(page.path));
  map.head(await today, back);
  if (!map.connects) await linked;
  if (!map.connects) await map.showAll();
  return { dom: map.dom, focus: () => map.appear(), close: () => map.close() };
}

/** The lines of other notes that link to this one, and those notes, the last changed first. */
async function linkedTo(path: string): Promise<{ lines: string[]; notes: OpenNote[] }> {
  const { mentions } = await engine("mentions", { path });
  const paths = [...new Set(mentions.map((one) => one.path))].slice(0, MOST_LINKED * 2);
  return { lines: mentions.map(({ line }) => line), notes: await Promise.all(paths.map(openNote)) };
}

class MapView {
  readonly dom = el("div", { class: "map", tabIndex: -1 });
  private readonly page: Page;
  private today = "";
  private sources: Source[] = [];
  /** Where the lines of each note start among those of the tree. */
  private starts: number[] = [];
  /** Lines that link to the page on the map, and the ideas of other pages that have them. */
  private linking: string[] = [];
  private outside: number[] = [];
  /** Whether the notes stand side by side, or the first of them fills the map. */
  private all = true;
  private tree = new Tree([]);
  private place: Place = { root: NOTE, plate: 2, held: null, second: null };
  private lit: number | null = null;
  /** What was clicked last. A click can move it away from under the pointer before the second one comes. */
  private clicked: Line | null = null;
  /** Whether the next card that is clicked meets the held one. Else it takes its place. */
  private choosing = false;
  private query = "";
  private asked = 0;
  /** The pages of all ideas, asked for ahead while a page is on the map. */
  private near: Promise<string[]> | undefined;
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
    close: () => this.putBack(),
    choose: () => {
      this.choosing = !this.choosing;
      this.draw();
    },
    write: (words) => this.write(words),
    find: (words) => this.find(words),
    split: () => this.finish("Every paragraph is a card", [this.change(this.sources[0]!, cardsFromParagraphs(new Tree(this.sources[0]!.note.text.toJSON())))]),
    join: (id, onto, how) => this.join(id, onto, how),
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
    closed: () => this.dom.focus({ preventScroll: true }),
    made: (note) => {
      if (!this.all) void note.settled().then(() => this.bringLinked());
      else if (!this.sources.some((one) => one.note === note)) void this.showAll();
    },
  });

  constructor(page: Page) {
    this.page = page;
    this.dom.append( this.trail, this.plates.dom, this.deeper, this.board.dom);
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

  /** Today, the page the person came from and those with ideas that changed last, or those where the words are. */
  async showAll(words = ""): Promise<void> {
    const ask = ++this.asked;
    const held = this.all && this.place.held !== null ? this.spotOf(this.place.held) : null;
    const recent = words ? [] : await (this.near ?? engine("withIdeas", { limit: PAGES }));
    this.near = undefined;
    const others = words ? (await engine("search", { query: words, limit: FOUND })).map((hit) => hit.path) : [this.today, this.page.path, ...recent];
    const paths = [...new Set([...(held ? [held.note.path] : []), ...others])].slice(0, PAGES);
    const notes = await Promise.all(paths.map(openNote));
    if (ask !== this.asked) return;
    // Of notes with only text there is just the one the person came from.
    const shown = notes.filter((note) => note.path === this.page.path || recent.includes(note.path) || new Tree(note.text.toJSON()).dots.length > 1);
    this.load(shown, true);
    this.go(NOTE, held && this.dotOf(held));
  }

  /** The ideas of a page at once, and then those of others that link to it. */
  showPage(note: OpenNote): Promise<void> {
    this.asked++;
    this.load([note], false);
    this.go(...this.landing(NOTE));
    return this.bringLinked();
  }

  /** Whether there are two cards to connect. */
  get connects(): boolean {
    return this.level().length > 1;
  }

  private async bringLinked(): Promise<void> {
    const ask = this.asked;
    const [{ note }] = this.sources as [Source];
    const { lines, notes } = await linkedTo(note.path);
    // The page's own cards are on screen first.
    if (this.connects) await new Promise((painted) => requestAnimationFrame(() => setTimeout(painted)));
    if (ask === this.asked) this.near = engine("withIdeas", { limit: PAGES });
    if (ask !== this.asked || this.all || !lines.length) return;
    this.refresh();
    const { root, held } = this.place;
    const [top, only] = this.landing(NOTE);
    if (this.sources.length > 1) this.load([note, ...notes], false, lines);
    else {
      for (const other of notes) {
        this.sources.push(this.listen(other));
        this.starts.push(this.tree.lines.length + 1);
        this.tree.addPage(titleOf(other.path), other.text.toJSON());
      }
      this.linking = lines;
      this.outside = this.linkedIdeas();
    }
    if (root === top && held === only) this.go(...this.landing(NOTE));
    else this.draw();
  }

  /** Puts these notes on the map. What was on it before glides to its new place. */
  private load(notes: OpenNote[], all: boolean, linking: string[] = []): void {
    const same = all ? this.all : !this.all && this.sources[0]?.note === notes[0];
    for (const { stop } of this.sources) stop();
    this.rebuild(() => {
      if (!all && !same) this.query = "";
      if (!same) this.place.plate = all ? 2 : 1;
      [this.all, this.linking] = [all, linking];
      this.sources = notes.map((note) => this.listen(note));
    });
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
    const { all, sources } = this;
    const lines: string[] = [];
    this.starts = sources.map(({ note, text }, index) => {
      if (all || index) lines.push(titleOf(note.path));
      const start = lines.length;
      const own = text.toJSON();
      for (const line of this.isCut(note) ? own.slice(0, MOST_LINES) : own) lines.push(line);
      return start;
    });
    this.tree = new Tree(lines, this.starts.slice(all ? 0 : 1).map((start) => start - 1), all || !sources[0] ? undefined : titleOf(sources[0].note.path));
    this.outside = all ? [] : this.linkedIdeas();
    const next = (id: number): number | null => {
      const old = was(id);
      if (!old) return all ? NOTE : null;
      const line = old.line < 0 ? old.line : moved(old);
      return line === null ? null : this.idAt({ note: old.note, line });
    };
    this.plates.renumber(next);
    this.board.renumber(next);
    this.dropped = new Map([...this.dropped].flatMap(([id, spot]) => (next(id) === null ? [] : [[next(id)!, spot] as const])));
    this.lit = null;
    return next;
  }

  private linkedIdeas(): number[] {
    const { tree, starts, linking } = this;
    const links = ({ first, last }: { first: number; last: number }) => tree.lines.slice(first, last + 1).some((line) => linking.some((one) => line.includes(one)));
    return starts.slice(1).flatMap((start) => tree.dot(tree.startingAt(start - 1)!).kids.filter((id) => links(tree.dot(id))).toReversed()).slice(0, MOST_LINKED);
  }

  /** Where ideas are in their notes, as the map is now. Null for all notes together. */
  private lines(): (id: number) => Line | null {
    const { tree, sources, starts, all } = this;
    return (id) => {
      const { first, form } = tree.dot(id);
      if (form === "note") return all ? null : { note: sources[0]!.note, line: -1 };
      const index = form === "page" ? starts.indexOf(first + 1) : starts.findLastIndex((start) => start <= first);
      return { note: sources[index]!.note, line: form === "page" ? -1 : first - starts[index]! };
    };
  }

  private idAt({ note, line }: Line): number | null {
    const index = this.sources.findIndex((source) => source.note === note);
    if (index < 0) return null;
    const at = this.starts[index]! + line;
    return line < 0 && !this.all && !index ? NOTE : at < (this.starts[index + 1] ?? Infinity) - 1 ? this.tree.startingAt(at) : null;
  }

  private isCut(note: OpenNote): boolean {
    return this.all && !this.query && note.text.lines > MOST_LINES;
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
    const { note, line } = this.lines()(id)!;
    // The end of the last card that is shown of a long note can be missing here.
    const whole = this.isCut(note) ? new Tree(note.text.toJSON()) : this.tree;
    const { first, last, form } = whole.dot(whole === this.tree ? id : whole.startingAt(line)!);
    return { first: line, last: line + last - first, form: form === "heading" || form === "paragraph" ? form : "bullet", level: headingLevel(whole.lines[first]!) };
  }

  // Where you are

  /** A level with one card is no place to connect things, so it is passed over. */
  private landing(id: number): [root: number, held: number | null] {
    if (id === NOTE && this.outside.length) return [id, null];
    const [only, ...more] = this.tree.dot(id).kids;
    if (only === undefined || more.length) return [id, null];
    return this.tree.dot(only).kids.length ? this.landing(only) : [id, only];
  }

  /** The level that is on the table unless another one was asked for. */
  private get first(): number {
    return this.all ? 2 : 1;
  }

  private go(root: number, held: number | null = null, second: number | null = null, plate = root === this.place.root ? this.place.plate : this.first): void {
    this.choosing &&= held !== null && held === this.place.held && second === null;
    if (root !== this.place.root || held !== this.place.held || plate !== this.place.plate) this.dropped.clear();
    this.place = { root, plate, held, second };
    this.lit = null;
    if (!this.all) this.query = "";
    this.draw();
  }

  /** Shows one card. The map stays as it is, and the cards of its level come with it. */
  private hold(id: number): void {
    const { tree } = this;
    const { root } = this.place;
    const plate = tree.dot(id).depth - tree.dot(root).depth;
    if (this.level().includes(id) || this.outside.includes(id)) this.go(root, id);
    else if (plate > 0 && tree.isInside(id, root)) this.go(root, id, null, plate);
    else this.go(this.all ? NOTE : this.tree.dot(id).parent, id, null, this.first);
  }

  /** Puts the cards of another level on the table, and a held one can meet them. The top one is a single dot, and a click on it goes up. */
  private lay(plate: number): void {
    const { root, held } = this.place;
    if (plate) this.go(root, this.all && plate === 1 ? null : held, null, plate);
    else if (!this.all) this.pick(root);
  }

  private pick(id: number): void {
    const { root, held, second } = this.place;
    const { form } = this.tree.dot(id);
    this.clicked = form === "page" || id === root ? null : this.lines()(id);
    if (id === second) return this.go(root, held);
    if (id === held) return;
    if (id === root) return this.putBack();
    if (form === "page") return void this.showPage(this.noteOf(id));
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
    if (now !== null) this.inPage(now, (id) => this.go(id, this.tree.dot(id).kids.length === 1 ? this.tree.dot(id).kids[0]! : null, null, this.first));
  }

  private inPage(id: number, then: (id: number) => void): void {
    const line = this.lines()(id)!;
    const away = this.all || line.note !== this.sources[0]!.note;
    if (away) this.load([line.note], false);
    this.asked++;
    then(this.idAt(line)!);
    if (away) void this.bringLinked();
  }

  private find(words: string): void {
    this.query = words.trim().toLowerCase();
    if (this.all) void this.showAll(this.query);
    else this.draw();
  }

  /** The held card goes back to the table, or the level above comes back. */
  private putBack(): void {
    const { tree } = this;
    const { root, plate, held, second } = this.place;
    if (second !== null || this.choosing) {
      this.choosing = false;
      return this.go(root, held);
    }
    if (held !== null && (this.all || plate > 1 || tree.dot(root).kids.length + this.guests().length > 1)) return this.go(root);
    if (plate !== this.first) return this.lay(this.first);
    let [up, was] = [tree.dot(root).parent, root];
    while (up >= 0 && tree.dot(up).kids.length < 2) [was, up] = [up, tree.dot(up).parent];
    if (up >= 0) this.go(up, was);
    else if (!this.all) void this.showAll();
  }

  /** On another level than the first, all that is there. Else the cards of this topic, then the linked ones of others. A card with nobody beside it meets others as deep as it is. Of all notes come the newest first. */
  private level(): number[] {
    const { tree, all, query } = this;
    const { root, plate, held } = this.place;
    const { kids } = tree.dot(root);
    if (all) {
      const words = query.split(/\s+/).filter(Boolean);
      if (!words.length) return this.row();
      const has = (text: string) => words.every((word) => text.toLowerCase().includes(word));
      const inside = (id: number) => id === held || has(tree.lines.slice(tree.dot(id).first, tree.dot(id).last + 1).join("\n"));
      return this.row().filter((id) => inside(id) || has(tree.lines[tree.dot(tree.pageOf(id)).first]!));
    }
    if (plate > 1) return this.row();
    const guests = this.guests();
    if (held === null || kids.length > 1) return [...kids, ...guests];
    const { depth } = tree.dot(held);
    return [...new Set([...kids, ...guests, ...tree.dots.filter((dot) => dot.depth === depth && tree.isInside(dot.id, NOTE)).map((dot) => dot.id)])];
  }

  /** The dots of the level that is on the table. */
  private row(): number[] {
    const { tree, all } = this;
    const { root, plate } = this.place;
    let row = [root];
    for (let level = 1; level <= plate; level++) row = row.flatMap((id) => (all && level === 2 ? tree.dot(id).kids.toReversed() : tree.dot(id).kids));
    return row;
  }

  private guests(): number[] {
    const { root } = this.place;
    const { tree } = this;
    if (root === NOTE) return this.outside;
    const others = tree.ties.flatMap(({ from, to }) => {
      if (to === null) return [];
      const [a, b] = [tree.dot(from).parent === root, tree.dot(to).parent === root];
      return a === b ? [] : [a ? to : from];
    });
    return [...new Set(others)].filter((id) => !tree.isInside(root, id));
  }

  // Two cards

  private canJoin(id: number, onto: number): boolean {
    const { tree } = this;
    return !tree.isInside(id, onto) && !tree.isInside(onto, id) && [id, onto].every((one) => this.noteOf(one).writable);
  }

  private join(id: number, onto: number, how: Choice): void {
    if (!this.canJoin(id, onto)) return this.draw();
    const [one, other] = [this.spotOf(id), this.spotOf(onto)];
    if (how === "combine") {
      this.go(this.place.root, this.place.held);
      void this.combine.start(one, other);
    } else void this.dropIn(one, other);
  }

  private async dropIn(one: Spot, other: Spot): Promise<void> {
    const card = (spot: Spot) => () => {
      const id = this.dotOf(spot);
      return id === null ? undefined : this.cardOf(id);
    };
    const [from, onto] = [card(one)(), card(other)()];
    if (!from || !onto) return;
    const lines = one.note.text.toJSON();
    const told = putInside(other.note.text.line(onto.first + 1).text);
    if (one.note === other.note) {
      const { first, until } = gap(lines, from);
      return this.finish(told, [this.change(this.sources.find(({ note }) => note === one.note)!, lines.toSpliced(first, until - first), moveCard(lines, from, onto, "into"))]);
    }
    try {
      this.finish(told, await moveAcross({ ...one, card: card(one) }, { ...other, card: card(other) }));
    } catch (error) {
      notice(`Not moved: ${error instanceof Error ? error.message : error}`);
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
    this.near = undefined;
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
    if (this.all || plate > 1 || (held !== null && old.dot(held).parent !== root)) this.place = { root: next(top)!, plate, held: card, second: other };
    else if (card !== null) this.place = { root: this.tree.dot(card).parent, plate, held: card, second: other };
    else [this.place.root, this.place.held, this.place.second] = [...this.landing(next(top)!), null];
    if (plate !== this.first && !this.row().length) this.place = { root: this.all ? NOTE : next(top)!, plate: this.first, held: null, second: null };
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
    return this.all || held === null || this.level().filter((id) => id !== held).length > HAND_HOLDS ? "table" : "fan";
  }

  private point(id: number | null): void {
    if (this.lit === id) return;
    this.lit = id;
    this.drawPlates();
    const depth = this.tree.dot(this.place.root).depth + this.place.plate;
    let card = id;
    while (card !== null && this.tree.dot(card).depth > depth) card = this.tree.dot(card).parent;
    this.board.point(card);
  }

  private draw(): void {
    if (!this.size) return;
    const focused = this.dom.contains(document.activeElement);
    this.name.textContent = this.all ? "All ideas" : this.nameOf(NOTE);
    this.drawTrail();
    this.drawPlates();
    this.drawBoard();
    // What had the keys can be gone now, and Escape must still go back.
    if (focused && !this.dom.contains(document.activeElement)) this.dom.focus({ preventScroll: true });
  }

  private drawPlates(): void {
    const { tree, all, mode } = this;
    const { root, plate, held, second } = this.place;
    const { clientWidth, clientHeight } = this.plates.dom;
    const guests = this.guests();
    const level = new Set(this.level());
    const lies = layout(tree, root, guests, clientWidth, clientHeight, mode === "phone" ? 2 : 3);
    const fits = this.row().length <= (mode === "phone" ? PHONE_NAMES : NAMES);
    this.plates.show({
      tree,
      layout: lies,
      table: plate,
      root,
      guests,
      level,
      lit: this.lit ?? held,
      pair: held !== null && second !== null ? [held, second] : null,
      name: (id) => this.nameOf(id, id === root ? 30 : level.size > 2 ? 18 : 26) + (guests.includes(id) && !this.outside.includes(id) ? `, in ${this.nameOf(tree.dot(id).parent, 18)}` : ""),
      named: (id) => (all ? tree.dot(id).form === "page" : fits && level.has(id)),
    });
    this.deeper.textContent = !all && lies.below > 0 ? `${lies.below} more level${lies.below > 1 ? "s" : ""} below. Pick a card to go down.` : "";
  }

  private drawTrail(): void {
    const { tree } = this;
    const { root, held } = this.place;
    this.trail.hidden = this.all;
    if (this.all) return;
    const chain: number[] = [];
    for (let id = held ?? root; id >= 0; id = tree.dot(id).parent) chain.unshift(id);
    const steps: HTMLElement[] = [el("button", { onclick: () => void this.showAll() }, "All ideas")];
    for (const [index, id] of chain.entries()) {
      const name = this.nameOf(id, chain.length > 2 ? 14 : 20);
      if (index === chain.length - 1) steps.push(el("span", { ariaCurrent: "location" }, name));
      else steps.push(tree.dot(id).kids.length < 2 ? el("span", {}, name) : el("button", { onclick: () => this.go(id) }, name));
    }
    const most = this.mode === "wide" ? 4 : 3;
    if (steps.length > most) steps.splice(1, steps.length - most + 1, el("span", {}, "…"));
    this.trail.replaceChildren(...steps);
  }

  private drawBoard(): void {
    const { tree, all, mode, lie, query } = this;
    const { root, plate, held, second } = this.place;
    const cards = this.waiting();
    const pages = all && plate === 1;
    const moved = plate !== this.first;
    const empty = !query && (all ? tree.dots.every(({ form }) => form === "note" || form === "page") : !tree.dot(NOTE).kids.length && !this.outside.length);
    const text = empty && !all ? paragraphs(tree) : [];
    const own = tree.dot(root).kids.length;
    const leaf = !all && root !== NOTE && !own;
    const alone = !all && !moved && held !== null && this.level().length === 1;
    const { writable } = held === null ? this.sources[0]!.note : this.noteOf(held);
    const many = all || cards.length > (held === null ? TABLE_HOLDS : HAND_HOLDS) || (query !== "" && this.level().length > HAND_HOLDS);
    this.board.show({
      place: `${this.sources[0]?.note.path} ${all} ${root} ${plate}`,
      held: leaf ? this.idea(root) : held === null ? null : this.idea(held),
      second: second === null ? null : this.idea(second),
      ideas: cards,
      idea: (id, tag) => this.idea(id, tag),
      lie,
      slot: (held === null && !empty && !leaf) || text.length > 0 ? null : !writable ? "locked" : alone || empty || leaf ? "write" : this.choosing ? "choosing" : "drop",
      canClose: all || moved || own > 1 || root !== NOTE,
      hint: leaf ? "Nothing in it yet." : empty || alone ? "" : moved && held === null ? (pages ? "The pages on this map." : "What is inside the cards.") : all ? (held === null ? "Newest first, from every page." : mode === "wide" ? "Drag the card here that it belongs with." : "") : many ? "" : held === null ? "Click a card or a dot to pick it up, double click to go into it." : own === 1 && !moved ? "Nothing else sits beside it, so these come from other topics." : mode === "wide" ? "Drag one up. A double click goes into it." : "",
      finder: many && !(all && empty) ? { count: query && !all ? `${cards.length} of ${this.level().length - (held === null ? 0 : 1)}` : `${cards.length} ${pages ? "page" : "card"}${cards.length === 1 ? "" : "s"}` } : null,
      paragraphs: text.length ? { text: text.map(([first, last]) => tree.lines.slice(first, last + 1).join("\n")), change: writable } : null,
      mayDrag: mode === "wide" && !pages,
      dropped: this.dropped,
    });
  }

  /** The cards on the table or waiting, with why each is there. Linked ones first when they are many, then those sharing a word. */
  private waiting(): { id: number; tag: string; outside: boolean }[] {
    const { tree, all, lie, query } = this;
    const { root, held } = this.place;
    const level = this.level().filter((id) => id !== held && (all || !query || tree.dot(id).own.some((line) => tree.lines[line]!.toLowerCase().includes(query))));
    const count = new Map<string, number>();
    if (held !== null) for (const id of level) count.set(tree.name(id), (count.get(tree.name(id)) ?? 0) + 1);
    const mine = held !== null && lie === "table" ? wordsShared(tree, held, level) : null;
    const groups: { id: number; tag: string; outside: boolean }[][] = [[], [], [], []];
    for (const id of level) {
      if (tree.dot(id).form === "page") {
        const { length } = tree.dot(id).kids;
        groups[0]!.push({ id, tag: `${length} card${length === 1 ? "" : "s"}`, outside: false });
        continue;
      }
      const outside = this.outside.includes(id);
      const linked = this.linkTag(id);
      const tied = held !== null && tree.tiesOf(id).some(({ from, to }) => from === held || to === held);
      const word = tied ? undefined : mine?.get(id);
      const away = all || tree.dot(id).parent !== root || (held !== null && count.get(tree.name(id))! > 1);
      const place = away ? (all || outside ? this.nameOf(tree.dot(id).parent, 22) : `in ${this.nameOf(tree.dot(id).parent, 22)}`) : "";
      const tag = tied && !linked.startsWith("From") ? `Linked to ${this.nameOf(held, 18)}` : word && !tied ? [place, `also “${word}”`].filter(Boolean).join(" · ") : linked || place;
      groups[outside && !tied ? 3 : mine ? (tied ? 0 : word ? 1 : 2) : 0]!.push({ id, tag: outside && !tied && linked ? `${place} · ${linked}` : tag, outside: outside && !tied });
    }
    return groups.flat();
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
    if (!face.words) face.words = kids.slice(0, 2).map((kid) => this.tree.title(kid)).join("\n");
    const { path } = this.noteOf(id);
    return { id, face, name: this.nameOf(id, 40), address: face.picture && addressOf(path, face.picture), tag: face.page && !tag ? "has its own page" : tag, inside: kids.length };
  }

  /** A long line is called by its first words, cut where a phrase ends. */
  private nameOf(id: number, most = 60): string {
    const { form } = this.tree.dot(id);
    const page = form === "page" || form === "note";
    if (page && form === "note" && this.all) return "All ideas";
    const { path } = page ? this.noteOf(id) : { path: "" };
    const title = page ? (path === this.today ? "Today" : titleOf(path)) : this.tree.title(id) || "Picture";
    if (page && this.isCut(this.noteOf(id))) return `${title}, its first cards`;
    if (title.length <= most) return title;
    const phrase = /^(.{12,}?)[,.;:，。；：(（]/.exec(title)?.[1];
    return `${phrase && phrase.length <= most ? phrase : title.slice(0, most).replace(/\s+\S*$/, "")}…`;
  }
}
