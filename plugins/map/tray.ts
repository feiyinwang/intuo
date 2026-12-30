import { undo } from "@codemirror/commands";
import { Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { cardEvents, keptIn } from "../../features/cards/card-actions.ts";
import { type Choice, Rest } from "../../features/cards/choice-tabs.ts";
import { cardsField, openCard } from "../../features/cards/folds.ts";
import { type Card, headingLevel, readCards } from "../../features/cards/read-cards.ts";
import { undoing } from "../../features/cards/steps.ts";
import { Combine, type Spot } from "../../features/combine/combine.ts";
import { engine } from "../../features/engine-link/link.ts";
import { findPart } from "../../features/links/find-part.ts";
import { linkInto } from "../../features/combine/live.ts";
import { running } from "../../features/combine/quote.ts";
import { placeId, sourcesOf, withoutId } from "../../features/write/place-id.ts";
import { el, wordButton } from "../../features/look/dom.ts";
import { appear } from "../../features/look/motion.ts";
import { failed, notice } from "../../features/notice/notice.ts";
import { titleOf } from "../../features/page/title.ts";
import { forget, type OpenNote, openNote } from "../../features/saving/open-note.ts";
import { pileOf } from "./pile.ts";
import { pieces, stem as stemOf, telling, Tree } from "./tree.ts";
import "./map.css";
import "./tray.css";

/** A card of another note, by where it starts in it. */
export type Kin = { note: OpenNote; from: number; id: string; title: string; words: string };
export type Pile = { stem: string; word: string; kin: Kin[] };

const PILES = 3;
/** Notes that are opened for one word at most. */
const NOTES = 24;
/** So many cards are looked at in one go. More of them lie in piles first. */
const AT_ONCE = 6;
const ENOUGH = 120;
const FAR_ENOUGH = 6;
const LIFTED = 146;

/** Read as the map reads other notes: its name first, then its cards, each paragraph one. */
const treeOf = (note: OpenNote) => new Tree([titleOf(note.path), ...note.text.toJSON()], [0]);

function cardIn({ note, from }: Spot): Card | undefined {
  if (from > note.text.length) return undefined;
  const lines = note.text.toJSON();
  // As the page shows it, where the page has cards.
  const shown = readCards(lines).find(({ first }) => first === note.text.lineAt(from).number - 1);
  if (shown) return shown;
  const tree = treeOf(note);
  const id = tree.startingAt(note.text.lineAt(from).number);
  if (id === null) return undefined;
  const { first, last, form } = tree.dot(id);
  return { first: first - 1, last: last - 1, form: form === "heading" || form === "paragraph" ? form : "bullet", level: headingLevel(lines[first - 1]!) };
}

/** Reads a note again. Whether its file was taken away. */
async function isGone(note: OpenNote): Promise<boolean> {
  await note.settled();
  let gone = false;
  const before = note.onGone;
  note.onGone = () => (gone = true);
  await note.refresh();
  note.onGone = before;
  if (gone) forget(note.path);
  return gone;
}

function kinIn(note: OpenNote, stem: string): Kin[] {
  const tree = treeOf(note);
  return tree.dots.filter(({ depth }) => depth === 2).flatMap(({ id: dot, first, last, kids }) => {
    const text = tree.lines.slice(first, last + 1).map(withoutId).join("\n").toLowerCase();
    if (!pieces(text).some((word) => stemOf(word) === stem)) return [];
    const face = tree.face(dot);
    const id = tree.dot(dot).own.map((line) => placeId(tree.lines[line]!)?.id).find(Boolean) ?? "";
    return [{ note, from: note.text.line(first).from, id, title: face.title, words: face.words || kids.map((kid) => tree.title(kid)).slice(0, 2).join("\n") }];
  });
}

/** The cards of other notes that share a word with the card on this line, by word, the rarest first. */
export async function pilesFor(lines: string[], line: number, path: string): Promise<Pile[]> {
  const tree = new Tree(["", ...lines], [0]);
  const id = tree.startingAt(line + 1);
  if (id === null) return [];
  // What was dropped in already isn't offered again.
  const shown = readCards(lines).find((one) => one.first === line);
  const { first, last } = shown ? { first: shown.first + 1, last: shown.last + 1 } : tree.dot(id);
  const taken = tree.lines.slice(first, last + 1).flatMap(sourcesOf).filter((one) => !one.startsWith("#"));
  const inside = new Set(await Promise.all(taken.map(async (one) => {
    const [name = "", ...part] = one.split("#");
    const [where] = await engine("find", { names: [name] });
    const note = where && (await openNote(where).catch(() => null));
    const at = note ? findPart(note.text.toJSON(), part.join("#")) : null;
    return at === null ? "" : `${where} ${at}`;
  })));
  const here = tree.lines.slice(first, last + 1).map(withoutId).join("\n");
  const isInside = ({ note, from }: Kin) => {
    const card = cardIn({ note, from });
    if (!card) return false;
    // Also when no mark tells, as from a note that no link can name.
    const words = running(note.text.toJSON(), card).filter(({ text }) => text);
    if (words.length && words.every(({ text }) => here.includes(text))) return true;
    for (let at = card.first; at <= card.last; at++) if (inside.has(`${note.path} ${at}`)) return true;
    return false;
  };
  // Asked word by word, because this note has them all.
  const asked = await Promise.all([...telling(tree, id)].map(async ([stem, word]) => ({ stem, word, paths: (await engine("alike", { words: [stem], limit: NOTES })).paths.filter((one) => one !== path) })));
  const piles: Pile[] = [];
  for (const { stem, word, paths } of asked.filter((one) => one.paths.length).sort((a, b) => a.paths.length - b.paths.length)) {
    const kin = (await Promise.all(paths.map(openNote))).filter((note) => note.writable).flatMap((note) => kinIn(note, stem)).filter((one) => !isInside(one));
    if (kin.length) piles.push({ stem, word, kin });
    if (piles.length === PILES) break;
  }
  return piles.sort((a, b) => a.kin.length - b.kin.length);
}

/** The one card that says most: it shares the most words, then has the most to read, up to a point. */
export function firstOf(piles: Pile[]): Kin {
  const shares = new Map<string, number>();
  const key = (kin: Kin) => `${kin.note.path} ${kin.from}`;
  for (const { kin } of piles) for (const one of kin) shares.set(key(one), (shares.get(key(one)) ?? 0) + 1);
  const says = (kin: Kin) => Math.min(`${kin.title} ${kin.words}`.length, ENOUGH);
  return piles.flatMap(({ kin }) => kin).sort((a, b) => shares.get(key(b))! - shares.get(key(a))! || says(b) - says(a))[0]!;
}

/** Every card once, though it can lie in more than one pile. */
export const cardsOf = (piles: Pile[]): Kin[] => [...new Map(piles.flatMap(({ kin }) => kin).map((one) => [`${one.note.path} ${one.from}`, one])).values()];

/** Lies under the open card, on its own page: the piles, or the cards of one. They go into the open card, or are combined with it. */
export class Tray {
  readonly dom = el("section", { class: "tray", ariaLabel: "In your other notes" });
  private readonly view: EditorView;
  private readonly path: string;
  private piles: Pile[];
  private readonly on: { map: () => void; piles: (piles: Pile[]) => void; away: () => void };
  private readonly combine: Combine;
  private readonly watch: ResizeObserver;
  private open: Pile | undefined;
  private busy = false;
  private few = false;

  constructor(view: EditorView, path: string, piles: Pile[], on: { map: () => void; piles: (piles: Pile[]) => void; away: () => void }) {
    [this.view, this.path, this.piles, this.on] = [view, path, piles, on];
    const stage = view.dom.parentElement!;
    const page = view.dom.closest<HTMLElement>(".page")!;
    this.combine = new Combine({
      room: () => page,
      cardAt: cardIn,
      shown: ({ note }) => (note.path === path ? stage : (this.dom.querySelector<HTMLElement>(".meeting") ?? undefined)),
      say: () => {},
      home: () => this.own!,
      made: () => {
        for (const { aimed } of view.state.facet(cardEvents)) aimed(false);
        [...view.dom.querySelectorAll<HTMLElement>(".card")].at(-1)?.scrollIntoView({ block: "nearest" });
      },
    });
    this.watch = new ResizeObserver(() => this.place());
    this.watch.observe(stage);
    page.classList.add("has-tray");
    // Before the box, so that Tab goes from the card to what lies under it.
    const box = page.querySelector(":scope > .box");
    if (box) box.before(this.dom);
    else page.append(this.dom);
    this.dom.onkeydown = (event) => this.key(event);
    this.has = this.marks();
    this.follow();
    this.settle();
    this.draw();
    this.place();
    void openNote(path).then((note) => (this.own = note));
  }

  private own: OpenNote | undefined;
  private stops: (() => void)[] = [];
  private has = "";
  private looking: ReturnType<typeof setTimeout> | undefined;

  /** The cards keep their places while their notes change, by another pane, another app or the keys that take a step back. */
  private follow(): void {
    for (const stop of this.stops) stop();
    const all = [...new Set(this.piles.flatMap(({ kin }) => kin))];
    this.stops = [...new Set(all.map(({ note }) => note))].map((note) => note.listen((changes) => {
      for (const one of all) if (one.note === note) one.from = changes.mapPos(one.from, 1);
      this.lookAgain();
    }));
  }

  /** The page was written in. What the open card has from others can be gone then, or back. */
  written(): void {
    if (this.marks() !== this.has) this.lookAgain();
  }

  /** What the open card has from others now. */
  private marks(): string {
    const { open } = this.view.state.field(cardsField);
    return open ? this.view.state.sliceDoc(open.from, open.to).split("\n").flatMap(sourcesOf).join() : "";
  }

  private lookAgain(): void {
    clearTimeout(this.looking);
    if (!this.busy) this.looking = setTimeout(() => void this.fresh(), 500);
  }

  private async fresh(): Promise<void> {
    await this.own?.settled();
    const { open } = this.view.state.field(cardsField);
    if (!open || !this.dom.isConnected) return;
    this.has = this.marks();
    const { doc } = this.view.state;
    this.renew(await pilesFor(doc.toJSON(), doc.lineAt(open.from).number - 1, this.path));
  }

  private key(event: KeyboardEvent): void {
    const cards = [...this.dom.querySelectorAll<HTMLElement>(".idea")];
    const at = cards.indexOf(document.activeElement as HTMLElement);
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (event.key === "Escape") this.on.away();
    else if (event.key === "z" && (event.metaKey || event.ctrlKey) && !event.shiftKey) undo(this.view);
    else if (by && at >= 0) cards[at + by]?.focus();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  close(): void {
    this.watch.disconnect();
    clearTimeout(this.looking);
    for (const stop of this.stops) stop();
    this.dom.closest(".page")?.classList.remove("has-tray");
    this.dom.remove();
  }

  private place(): void {
    const stage = this.view.dom.parentElement;
    const page = this.dom.parentElement;
    if (!page || !stage) return this.watch.disconnect();
    const box = page.querySelector<HTMLElement>(":scope > .box");
    const bottom = (box ? page.getBoundingClientRect().bottom - box.getBoundingClientRect().top : 0) + 8;
    this.dom.style.top = `${stage.offsetTop + stage.offsetHeight + 26}px`;
    this.dom.style.bottom = `${bottom}px`;
  }

  private draw(): void {
    const { open, piles } = this;
    const map = wordButton("See in Map", this.on.map, { look: "plain", small: true });
    if (!open) {
      this.dom.replaceChildren(el("div", { class: "tray-head" }, map), el("div", { class: "map-piles" }, ...piles.map((pile) => this.pile(pile))));
    } else {
      const back = !this.few && piles.length > 1 ? [wordButton("Put them back", () => this.turn(undefined), { look: "plain", small: true })] : [];
      this.dom.replaceChildren(el("div", { class: "tray-head" }, el("h2", {}, ...(this.few ? ["In your other notes"] : [el("mark", {}, open.word), ` on ${open.kin.length} cards`])), ...back, map), el("div", { class: "tray-cards" }, ...open.kin.map((kin) => this.card(kin))));
    }
    appear(this.dom);
  }

  /** A few cards lie there at once, whatever word brought them. The one that was shown first comes first. */
  private settle(): void {
    const all = cardsOf(this.piles);
    this.few = all.length <= AT_ONCE;
    if (!all.length) return void (this.open = undefined);
    if (!this.few) return;
    const first = firstOf(this.piles);
    this.open = { stem: "", word: "", kin: [first, ...all.filter((one) => one.note !== first.note || one.from !== first.from)] };
  }

  private turn(pile: Pile | undefined): void {
    this.open = pile;
    this.draw();
    this.dom.querySelector<HTMLElement>(".idea")?.focus({ preventScroll: true });
  }

  private pile(pile: Pile): HTMLElement {
    const notes = [...new Set(pile.kin.map(({ note }) => titleOf(note.path)))];
    return pileOf(pile.word, pile.kin.length, notes, () => this.turn(pile));
  }

  private marked(text: string): (string | HTMLElement)[] {
    return pieces(text).map((part) => ((this.few ? this.piles : [this.open!]).some(({ stem }) => stem === stemOf(part.toLowerCase())) ? el("mark", {}, part) : part));
  }

  /** It is dragged like any card of the page. Enter drops it in. */
  private card(kin: Kin): HTMLElement {
    const card = el("div", { class: "idea", role: "button", tabIndex: 0, ariaLabel: `Drop in ${kin.title || "a picture"}` },
      el("div", { class: "idea-front card-frame" }, el("div", { class: `idea-title${kin.title.length > 60 ? " long" : ""}` }, ...this.marked(kin.title)), ...(kin.words ? [el("div", { class: "idea-words" }, ...this.marked(kin.words))] : []), el("div", { class: "idea-tag" }, titleOf(kin.note.path))));
    card.onkeydown = (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.join(kin, card, "into", true);
    };
    card.onpointerdown = (event) => this.lift(kin, card, event);
    return card;
  }

  /** Follows the pointer with a card until it is let go, over the open one or not. */
  private lift(kin: Kin, card: HTMLElement, down: PointerEvent): void {
    if (down.button !== 0 || down.pointerType === "touch" || (down.target as Element).closest("button")) return;
    const box = card.getBoundingClientRect();
    const stage = this.view.dom.parentElement!;
    const hole = el("div", { class: "idea tray-hole" });
    const rest = new Rest((small) => {
      card.style.transformOrigin = `${down.clientX - box.left}px ${down.clientY - box.top}px`;
      card.classList.toggle("small", small);
    });
    let carried = false;
    let over = false;
    const move = (event: PointerEvent) => {
      const [x, y] = [event.clientX - down.clientX, event.clientY - down.clientY];
      if (!carried && Math.hypot(x, y) < FAR_ENOUGH) return;
      if (!carried) {
        carried = true;
        card.before(hole);
        document.body.append(card);
        Object.assign(card.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${LIFTED}px` });
        card.classList.add("carried");
      }
      card.style.translate = `${x}px ${y}px`;
      card.style.rotate = `${Math.max(-6, Math.min(6, x / 30))}deg`;
      if (rest.chosen(event.clientX, event.clientY)) return;
      const at = stage.getBoundingClientRect();
      over = event.clientX > at.left && event.clientX < at.right && event.clientY > at.top && event.clientY < at.bottom;
      stage.classList.toggle("takes", over);
      // The open card can be as high as the window, so the tabs stay by the pointer.
      if (over) rest.over(event.clientX, event.clientY, new DOMRect(event.clientX, event.clientY - 40));
      else rest.end();
    };
    const up = (event: PointerEvent) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      removeEventListener("keydown", escape, true);
      const { choice } = rest;
      rest.end();
      if (!carried) return;
      const swallow = (click: Event) => click.stopPropagation();
      addEventListener("click", swallow, true);
      setTimeout(() => removeEventListener("click", swallow, true));
      stage.classList.remove("takes");
      card.classList.remove("carried", "small");
      card.removeAttribute("style");
      hole.replaceWith(card);
      if (over && event.type === "pointerup") this.join(kin, card, choice);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !carried) return;
      event.preventDefault();
      event.stopPropagation();
      up(new PointerEvent("pointercancel"));
    };
    addEventListener("keydown", escape, true);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  }

  private join(kin: Kin, card: HTMLElement, how: Choice, keys = false): void {
    const { open } = this.view.state.field(cardsField);
    if (!open || !this.own || this.busy) return;
    const [one, other]: [Spot, Spot] = [{ note: kin.note, from: kin.from }, { note: this.own, from: open.from }];
    if (how === "combine") {
      card.classList.add("meeting");
      void this.combine.start(one, { ...other, view: this.view }).then(() => card.classList.remove("meeting"));
    } else {
      card.classList.add("going");
      void this.dropIn(one, other, keys ? [...this.dom.querySelectorAll(".idea")].indexOf(card) : null).finally(() => card.classList.remove("going"));
    }
  }

  /** The open card stays open, with the new one in it. */
  private async dropIn(one: Spot, other: Spot, key: number | null): Promise<void> {
    this.busy = true;
    try {
      const told = keptIn(titleOf(one.note.path));
      const reopen = () => {
        const { open } = this.view.state.field(cardsField);
        // Not a step of its own: the keys take back the words, and the card stays open.
        if (open) this.view.dispatch({ effects: openCard(this.view.state, open.from), annotations: Transaction.addToHistory.of(false) });
      };
      // The new line is shown as soon as it is written, which is before this note is saved.
      const stop = other.note.listen(() => (stop(), setTimeout(reopen)));
      // It leaves the tray at once.
      const moving = this.dom.querySelector<HTMLElement>(".going");
      if (moving) moving.style.visibility = "hidden";
      // Another app can have taken the note away, and writing in it would bring it back.
      if (await isGone(one.note)) {
        await this.fresh();
        this.draw();
        return notice(`${titleOf(one.note.path)} isn’t there any more`);
      }
      const { backs, at } = await linkInto({ note: one.note, card: () => cardIn(one) }, { note: other.note, card: () => cardIn(other), view: this.view });
      reopen();
      // The words are this card's own now: the cursor stands behind them, to go on writing.
      this.view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "nearest", yMargin: 64 }) });
      if (key === null) this.view.focus();
      notice(told, ...undoing(backs, () => (reopen(), this.lookAgain())));
      // The engine finds words in what is saved.
      await Promise.all([one.note.settled(), other.note.settled()]);
      await this.fresh();
      if (key !== null) {
        const left = this.dom.querySelectorAll<HTMLElement>(".idea");
        (left[Math.min(key, left.length - 1)] ?? this.view.contentDOM).focus({ preventScroll: true });
      }
    } catch (error) {
      await this.fresh();
      this.draw();
      failed("Not added", error);
    } finally {
      this.busy = false;
      // What was written meanwhile, such as a step taken back at once.
      this.written();
    }
  }

  private renew(piles: Pile[]): void {
    this.piles = piles;
    this.open = this.open && piles.find(({ stem }) => stem === this.open!.stem);
    this.settle();
    this.follow();
    this.on.piles(piles);
    this.dom.style.display = piles.length ? "" : "none";
    this.dom.closest(".page")?.classList.toggle("has-tray", piles.length > 0);
    if (piles.length && this.dom.isConnected) this.draw();
  }
}
