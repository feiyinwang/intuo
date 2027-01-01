import { isolateHistory } from "@codemirror/commands";
import { Facet, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { aimAt, cardAt, cardsField, closeCards, foldAfter, holderOfOpen, linesOf, looseCards, openCard, openInner, showAlone, showAsText } from "./folds.ts";
import { quoteInto } from "../combine/quote.ts";
import { headingLevel, readCards } from "./read-cards.ts";
import { itemTitle } from "../write/list-line.ts";
import { tailOf } from "../write/place-id.ts";
import { plainWords } from "../write/plain-words.ts";
import { arrive, calm } from "../look/motion.ts";
import { picturesIn } from "../pictures/picture.ts";
import { Rest } from "./choice-tabs.ts";
import { glide } from "./glide.ts";
import { canMove, childIndent, type Drop, gap, moveCard, stepOf } from "./move-cards.ts";

/** Called when the box should show another card, or get the cursor too, and when keys leave the cards. */
export const cardEvents = Facet.define<{ aimed: (write: boolean) => void; below: () => void; did: (what: string) => void; say: (words: string) => void }>();

/** What happens when a card is combined with the one it rests on. Without it, a card only goes inside. */
export const combining = Facet.define<(view: EditorView, from: number, onto: number) => void>();

const tell = (view: EditorView) => view.state.facet(cardEvents);

export function enterCard(view: EditorView, from: number): void {
  if (dragged || closeCard(view)) return;
  view.dispatch({ effects: openCard(view.state, from) });
  for (const { aimed } of tell(view)) aimed(true);
}

/** Opens the card that a line, from 0, is in, and brings the line to the middle. */
export function showLine(view: EditorView, line: number): void {
  const { doc } = view.state;
  const at = doc.line(line + 1).from;
  const { folds, open } = view.state.field(cardsField);
  const card = readCards(linesOf(doc)).find((one) => one.first <= line && line <= one.last);
  if (card && (folds.length || open)) {
    const from = doc.line(card.first + 1).from;
    if (open?.from !== from) view.dispatch({ effects: openCard(view.state, from) });
    const inner = view.state.field(cardsField).folds.find((fold) => fold.inner && fold.from <= at && at <= fold.to);
    if (inner) view.dispatch({ effects: openInner(view.state, inner.from) });
    for (const { aimed } of tell(view)) aimed(true);
  }
  view.dispatch({ effects: EditorView.scrollIntoView(at, { y: "center" }) });
}

/** Starts a new line at the end of a card inside the open one. */
export function addInside(view: EditorView, from: number): void {
  const card = cardAt(view.state, from);
  if (!card) return;
  const { doc } = view.state;
  const own = linesOf(doc).slice(card.first, card.last + 1);
  view.dispatch({ effects: openInner(view.state, from) });
  addLine(view, doc.line(card.last + 1).to, childIndent(own, stepOf(linesOf(doc))));
}

export function addLine(view: EditorView, after: number, indent: string): void {
  const insert = `\n${indent}- `;
  view.dispatch({ changes: { from: after, insert }, selection: { anchor: after + insert.length }, userEvent: "input", scrollIntoView: true });
  view.focus();
}

export function enterInner(view: EditorView, from: number): void {
  const { doc } = view.state;
  const at = doc.lineAt(from);
  // In a heading the cursor would bring out its marks, so it goes to the end of the card.
  const last = itemTitle(at.text) || headingLevel(at.text) ? cardAt(view.state, at.from)?.last : undefined;
  view.dispatch({ effects: openInner(view.state, at.from), selection: { anchor: last === undefined ? at.to : doc.line(last + 1).to } });
  view.focus();
}

/** The next words from the box go into this card. A second time lets go of it. */
export function aim(view: EditorView, from: number): void {
  const { aimed } = view.state.field(cardsField);
  view.dispatch({ effects: aimAt(view.state, aimed?.from === from ? null : from) });
  for (const { aimed } of tell(view)) aimed(true);
}

/** Leaves the full page first, then the card. One that lies behind another goes back there. False when nothing was open. */
export function leaveCard(view: EditorView): boolean {
  const { open, alone } = view.state.field(cardsField);
  if (!open) return false;
  if (!alone && gatherFirst(view, () => leaveCard(view))) return true;
  const holder = alone ? null : holderOfOpen(view.state);
  view.dispatch({ effects: alone ? showAlone(view.state, false) : holder === null ? closeCards(view.state) : openCard(view.state, holder) });
  if (alone) return true;
  for (const { aimed } of tell(view)) aimed(holder !== null);
  // A cursor has no place among closed cards.
  if (view.hasFocus && holder === null) queueMicrotask(() => cardShown(view, open.from)?.focus({ preventScroll: true }));
  return true;
}

/** Closes the open card at once and gives it the keyboard. False when nothing was open. */
export function closeCard(view: EditorView): boolean {
  const { open } = view.state.field(cardsField);
  if (!open) return false;
  toggleAlone(view, false);
  if (gatherFirst(view, () => closeCard(view))) return true;
  leaveCard(view);
  queueMicrotask(() => cardShown(view, open.from)?.focus({ preventScroll: true }));
  return true;
}

/** Lines with lines under them first gather into a small card, then the card closes. A second try closes at once. */
function gatherFirst(view: EditorView, close: () => void): boolean {
  const { open } = view.state.field(cardsField);
  if (!open || calm.matches) return false;
  const loose = looseCards(view.state);
  if (!loose.length) return false;
  const places = loose.map((from) => view.coordsAtPos(from));
  view.dispatch({ effects: openCard(view.state, open.from) });
  loose.forEach((from, index) => {
    const [card, place] = [cardShown(view, from), places[index]];
    const lines = card?.parentElement?.getBoundingClientRect();
    if (card && place && lines) arrive(card, new DOMRect(lines.left, place.top, view.contentDOM.clientWidth - 136, card.offsetHeight / 2));
  });
  setTimeout(() => view.state.field(cardsField).open?.from === open.from && close(), 600);
  return true;
}

export function cardShown(view: EditorView, from: number): HTMLElement | undefined {
  return [...view.contentDOM.querySelectorAll<HTMLElement>(".card")].find((card) => view.posAtDOM(card.closest(".card-row")!) + Number(card.dataset.at) === from);
}

/** Puts new lines in the place of the old, as one step to undo. */
export function rewrite(view: EditorView, lines: string[], openFrom: number | null): void {
  const { doc } = view.state;
  const next = Text.of(lines.length ? lines : [""]);
  glide(view, { changes: difference(doc, next), effects: foldAfter(next, openFrom), annotations: isolateHistory.of("full"), userEvent: "move" });
}

/** The one stretch where two texts differ. */
export function difference(from: Text, to: Text): { from: number; to: number; insert: string } {
  const [a, b] = [from.toString(), to.toString()];
  const most = Math.min(a.length, b.length);
  let start = 0;
  while (start < most && a[start] === b[start]) start++;
  let end = 0;
  while (end < most - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return { from: start, to: a.length - end, insert: b.slice(start, b.length - end) };
}

export function deleteCard(view: EditorView, from: number): void {
  const card = cardAt(view.state, from);
  if (!card) return;
  const lines = linesOf(view.state.doc);
  const { first, until } = gap(lines, card);
  rewrite(view, lines.toSpliced(first, until - first), openAbove(view, from));
  view.focus();
  for (const { aimed, did } of tell(view)) {
    aimed(false);
    did(deletedWords(lines.slice(card.first, card.last + 1), "the card"));
  }
}

/** What the notice says when these lines went. */
export function deletedWords(lines: string[], other: string): string {
  const [title = "", ...inside] = lines.filter((line) => line.trim());
  const also = inside.length ? ` and the ${inside.length === 1 ? "line" : `${inside.length} lines`} inside` : "";
  return `Deleted ${shortName(title, other)}${also}`;
}

function shortName(line: string, other: string): string {
  const name = plainWords(line) || other;
  return name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME)}…` : name;
}

/** The start of the open card, if a change at `from` leaves it where it is. */
function openAbove(view: EditorView, from: number): number | null {
  const { open } = view.state.field(cardsField);
  return open && open.from < from ? open.from : null;
}

export function toggleAlone(view: EditorView, alone = !view.state.field(cardsField).alone): void {
  const cards = view.state.field(cardsField);
  if (cards.open && cards.alone !== alone) view.dispatch({ effects: showAlone(view.state, alone) });
}

/** Shows every card as text to edit by hand, or folds them again. */
export function toggleText(view: EditorView): void {
  const { folds, open } = view.state.field(cardsField);
  if (folds.length || open) unfoldCards(view);
  else foldCards(view);
}

export function unfoldCards(view: EditorView): void {
  view.dispatch({ effects: showAsText() });
}

export function foldCards(view: EditorView): void {
  view.dispatch({ effects: closeCards(view.state) });
}

export function dropCard(view: EditorView, from: number, target: number, drop: Drop): void {
  const [card, onto] = [cardAt(view.state, from), cardAt(view.state, target)];
  if (!card || !onto || card.first === onto.first || !canMove(card, onto, drop)) return;
  const lines = linesOf(view.state.doc);
  const quoted = drop === "into" ? quoteInto(lines, card, onto) : null;
  if (quoted) goOn(view, onto.first, quoted);
  else rewrite(view, moveCard(lines, card, onto, drop), null);
  for (const { did } of tell(view)) did(quoted ? KEPT_BEHIND : drop === "into" ? putInside(lines[onto.first]!) : "Moved");
}

/** Opens the card that got new words, with the cursor behind them. They are its own now, to write on. */
function goOn(view: EditorView, first: number, { quoted, at }: { quoted: string[]; at: number }): void {
  const start = (line: number) => quoted.slice(0, line).reduce((sum, one) => sum + one.length + 1, 0);
  rewrite(view, quoted, start(first));
  const end = start(at) + (tailOf(quoted[at]!)?.from ?? quoted[at]!.length);
  view.dispatch({ selection: { anchor: end }, effects: EditorView.scrollIntoView(end, { y: "nearest", yMargin: 64 }) });
  for (const { aimed } of tell(view)) aimed(true);
  view.focus();
}

/** What the notice says when the words of a card went into another one on its page. */
export const KEPT_BEHIND = "Added. The card is kept behind it.";
export const keptIn = (place: string) => `Added. The card stays in ${place}.`;

/** What the notice says when a card went into the one that starts with this line. */
export function putInside(line: string): string {
  return `Put inside ${shortName(line, "the card")}`;
}

export function keyOnCard(view: EditorView, card: HTMLElement, from: number, event: KeyboardEvent, enter: (view: EditorView, from: number) => void): void {
  if (event.target !== card || event.isComposing) return;
  const all = [...view.dom.querySelectorAll<HTMLElement>(".card")];
  const go = (by: number) => {
    const next = all[all.indexOf(card) + by];
    if (next) next.focus();
    else if (by > 0) for (const { below } of tell(view)) below();
  };
  const actions: Record<string, () => void> = {
    Enter: () => enter(view, from),
    " ": () => enter(view, from),
    Delete: () => deleteCard(view, from),
    Backspace: () => deleteCard(view, from),
    ArrowDown: () => go(1),
    ArrowRight: () => go(1),
    ArrowUp: () => go(-1),
    ArrowLeft: () => go(-1),
  };
  if (event.metaKey || event.ctrlKey || event.altKey || !actions[event.key]) return;
  event.preventDefault();
  event.stopPropagation();
  actions[event.key]!();
}

const DRAG_AFTER = 6;
const EDGE = 0.22;
const LONGEST_NAME = 40;
let dragged = false;

/** Follows the pointer: the middle of a card joins, or combines after a rest, and its edges reorder. */
export function dragCard(view: EditorView, card: HTMLElement, from: number, down: PointerEvent): void {
  dragged = false;
  if (down.button !== 0 || down.pointerType === "touch" || (down.target as Element).closest(".icon-button, .tick-box")) return;
  let over: { element: HTMLElement; drop: Drop; at: number } | undefined;
  const rest = new Rest((small) => {
    card.style.transformOrigin = `${down.clientX - began.left}px ${down.clientY - began.top}px`;
    card.classList.toggle("small", small);
  });
  const stop = new AbortController();
  const options = { signal: stop.signal };

  const clear = () => {
    over?.element.classList.remove("drop-into", "drop-before", "drop-after");
    over = undefined;
  };
  const began = card.getBoundingClientRect();
  const hasWords = (at: number) => {
    const one = cardAt(view.state, at);
    const text = one && linesOf(view.state.doc).slice(one.first, one.last + 1);
    return text !== undefined && (plainWords(text[0]!) !== "" || text.some((line) => picturesIn(line).length > 0));
  };
  const end = () => {
    stop.abort();
    clear();
    rest.end();
    card.classList.remove("dragging");
    card.style.translate = "";
    setTimeout(() => (dragged = false));
  };
  addEventListener("pointermove", (move) => {
    const [x, y] = [move.clientX - down.clientX, move.clientY - down.clientY];
    if (!dragged && Math.hypot(x, y) < DRAG_AFTER) return;
    dragged = true;
    card.classList.add("dragging");
    card.style.translate = `${x}px ${y}px`;
    if (rest.chosen(move.clientX, move.clientY)) return;
    const before = over?.element;
    clear();
    const element = document.elementsFromPoint(move.clientX, move.clientY).find((one) => one !== card && one.matches(".card") && view.dom.contains(one)) as HTMLElement | undefined;
    if (!element) return rest.end();
    const box = element.getBoundingClientRect();
    const sideBySide = box.width < element.closest(".card-row")!.clientWidth * 0.75;
    const part = sideBySide ? (move.clientX - box.left) / box.width : (move.clientY - box.top) / box.height;
    const at = view.posAtDOM(element.closest(".card-row")!) + Number(element.dataset.at);
    const wanted: Drop = part < EDGE ? "before" : part > 1 - EDGE ? "after" : "into";
    const [mine, onto] = [cardAt(view.state, from), cardAt(view.state, at)];
    const drop = mine && onto && canMove(mine, onto, wanted) ? wanted : "into";
    over = { element, drop, at };
    element.classList.add(`drop-${drop}`);
    if (drop !== "into" || element !== before) rest.end();
    if (drop === "into" && view.state.facet(combining).length && !view.state.readOnly && hasWords(from) && hasWords(at)) rest.over(move.clientX, move.clientY, box);
  }, options);
  addEventListener("pointerup", () => {
    const target = over && { at: over.at, drop: over.drop };
    const both = rest.choice === "combine";
    end();
    if (target && both) for (const combine of view.state.facet(combining)) combine(view, from, target.at);
    else if (target) dropCard(view, from, target.at, target.drop);
  }, options);
  addEventListener("pointercancel", end, options);
  addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !dragged) return;
    event.stopPropagation();
    end();
  }, { ...options, capture: true });
}
