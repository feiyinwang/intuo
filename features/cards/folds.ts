import { invertedEffects } from "@codemirror/commands";
import { type EditorState, type Range, StateEffect, StateField, type Text, type Transaction } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { listLine } from "../write/list-line.ts";
import { CardRow, isSlip, type Shown } from "./card-view.ts";
import { type Card, innerCards, readCards } from "./read-cards.ts";
import { type Behind, quotedIn, sourcesIn, tuckedCards } from "./tucked.ts";

/** A folded stretch of the note, from the start of a line to the end of one. A tucked one lies behind the card that was made from it, and `behind` are those that a card was made from. */
type Fold = { from: number; to: number; inner: boolean; tucked: boolean; behind: Behind[] };
type Span = { from: number; to: number };

export type Cards = {
  folds: Fold[];
  /** The card that is open for reading and adding. */
  open: Span | null;
  /** The open card fills the page. */
  alone: boolean;
  /** The closed card that the plus was pressed on. It gets the next words from the box, once. */
  aimed: Span | null;
};

const setCards = StateEffect.define<Cards>({
  map: (cards, changes) => moved(cards, (at, side) => changes.mapPos(Math.min(at, changes.length), side)),
});

type State = Cards & { looks: DecorationSet };

export const cardsField = StateField.define<State>({
  create: (state) => dressed(state.doc, { folds: foldsOf(state.doc, null), open: null, alone: false, aimed: null }),
  update(cards, transaction) {
    const set = transaction.effects.findLast((effect) => effect.is(setCards));
    if (set) return dressed(transaction.newDoc, transaction.isUserEvent("undo") || transaction.isUserEvent("redo") ? settled(transaction.newDoc, set.value) : set.value);
    if (!transaction.docChanged) return cards;
    return afterEdit(cards, transaction);
  },
  provide: (field) => [
    EditorView.decorations.from(field, (cards) => cards.looks),
    EditorView.atomicRanges.of((view) => view.state.field(field).looks),
  ],
});

/** Undo brings back what was open and folded, along with the words. */
export const undoFolds = invertedEffects.of((transaction) =>
  transaction.effects.some((effect) => effect.is(setCards)) ? [setCards.of(plainCards(transaction.startState))] : [],
);

/** What the history kept may be a little off after a change from outside, so its places are read again. */
function settled(doc: Text, cards: Cards): Cards {
  const at = cards.open && doc.lineAt(Math.min(cards.open.from, doc.length)).from;
  const open = cardSpans(doc).find((card) => card.from === at) ?? null;
  return { folds: cards.folds.length ? foldsOf(doc, open) : [], open, alone: cards.alone && open !== null, aimed: null };
}

function plainCards(state: EditorState): Cards {
  const { folds, open, alone, aimed } = state.field(cardsField);
  return { folds, open, alone, aimed };
}

function moved(cards: Cards, map: (at: number, side: -1 | 1) => number): Cards {
  const span = (one: Span | null) => {
    const now = one && { from: map(one.from, -1), to: map(one.to, 1) };
    return now && now.to > now.from ? now : null;
  };
  return {
    ...cards,
    folds: cards.folds.map((fold) => ({ ...fold, from: map(fold.from, 1), to: map(fold.to, -1) })).filter((fold) => fold.to > fold.from),
    open: span(cards.open),
    aimed: span(cards.aimed),
  };
}

/** Typing leaves every card as it was. A change inside a folded card looks at it again. */
function afterEdit(before: State, transaction: Transaction): State {
  const { changes, newDoc } = transaction;
  const next = moved(before, (at, side) => changes.mapPos(at, side));
  const inFold = before.folds.some((fold) => changes.touchesRange(fold.from, fold.to));
  if (!inFold) return !before.open || (next.open && insideLines(transaction)) ? { ...next, looks: before.looks.map(changes) } : dressed(newDoc, next);
  const now = foldsOf(newDoc, null);
  const starts = new Map(now.map((fold) => [fold.from, fold]));
  const folds = next.folds.flatMap((fold) => (fold.inner ? [fold] : (starts.get(newDoc.lineAt(fold.from).from) ?? [])));
  // What another card was just made from goes behind it, and comes back when that one is gone.
  if (!next.open && next.folds.length && tuckedOf(now) !== tuckedOf(before.folds)) return dressed(newDoc, { ...next, folds: now });
  return dressed(newDoc, { ...next, folds });
}

/** Whether no line came, went or moved. A line of an open card carries its look at its start, which a line that is written anew loses. */
function insideLines({ changes, startState }: Transaction): boolean {
  let inside = true;
  changes.iterChanges((from, to, _from, _to, inserted) => (inside &&= inserted.lines === 1 && to <= startState.doc.lineAt(from).to));
  return inside;
}

const tuckedOf = (folds: Fold[]) => folds.filter((fold) => fold.tucked).length;

export function linesOf(doc: Text): string[] {
  return [...doc.iterLines()];
}

function spanOf(doc: Text, card: Card): Span {
  return { from: doc.line(card.first + 1).from, to: doc.line(card.last + 1).to };
}

function cardSpans(doc: Text): Span[] {
  return readCards(linesOf(doc)).map((card) => spanOf(doc, card));
}

/** Every card folded, and the ones inside the open card too. */
function foldsOf(doc: Text, open: Span | null): Fold[] {
  const lines = linesOf(doc);
  const cards = readCards(lines);
  const tucked = tuckedCards(lines, cards);
  return cards.flatMap((card): Fold[] => {
    const span = spanOf(doc, card);
    const fold = (one: Card, inner: boolean): Fold => ({ ...spanOf(doc, one), inner, tucked: !inner && tucked.has(one.first), behind: (one.form === "heading" ? quotedIn : sourcesIn)(lines, one.first, one.last) });
    if (span.from !== open?.from) return span.to > span.from ? [fold(card, false)] : [];
    return innerCards(lines, card).map((one) => fold(one, true));
  });
}

/** Where the cards inside the open one start that are shown as text now. */
export function looseCards(state: EditorState): number[] {
  const { open, folds } = state.field(cardsField);
  if (!open) return [];
  return foldsOf(state.doc, open).filter((fold) => fold.inner && !folds.some((one) => one.inner && one.from === fold.from)).map((fold) => fold.from);
}

/** Where the card starts that the open one lies behind. */
export function holderOfOpen(state: EditorState): number | null {
  const { open } = state.field(cardsField);
  const lines = linesOf(state.doc);
  const holder = open && tuckedCards(lines, readCards(lines)).get(state.doc.lineAt(open.from).number - 1);
  return holder === null || holder === undefined ? null : state.doc.line(holder + 1).from;
}

/** The card that starts at a position, among the note's own and those inside the open one. */
export function cardAt(state: EditorState, from: number): Card | undefined {
  const lines = linesOf(state.doc);
  const cards = readCards(lines);
  const { open } = state.field(cardsField);
  const lineOf = (at: number) => state.doc.lineAt(at).number - 1;
  const outer = open && cards.find((card) => card.first === lineOf(open.from));
  return [...cards, ...(outer ? innerCards(lines, outer) : [])].find((card) => card.first === lineOf(from));
}

/** Points the box at a card, or at none. */
export function aimAt(state: EditorState, from: number | null): StateEffect<Cards> {
  const card = from === null ? undefined : cardAt(state, from);
  return setCards.of({ ...plainCards(state), aimed: card ? spanOf(state.doc, card) : null });
}

export function openCard(state: EditorState, from: number): StateEffect<Cards> {
  const card = cardAt(state, from);
  const open = card ? spanOf(state.doc, card) : null;
  return setCards.of({ folds: foldsOf(state.doc, open), open, alone: false, aimed: null });
}

export function openInner(state: EditorState, from: number): StateEffect<Cards> {
  const cards = plainCards(state);
  return setCards.of({ ...cards, folds: cards.folds.filter((fold) => fold.from !== from) });
}

export function closeCards(state: EditorState): StateEffect<Cards> {
  return setCards.of({ folds: foldsOf(state.doc, null), open: null, alone: false, aimed: null });
}

export function showAsText(): StateEffect<Cards> {
  return setCards.of({ folds: [], open: null, alone: false, aimed: null });
}

/** The cards as they are, each where a line that moved took it. The open one got so many letters longer, and lines only moved inside it. */
export function foldsAt(state: EditorState, place: (at: number) => number, longer: number): StateEffect<Cards> {
  const cards = moved(plainCards(state), place);
  const { open } = state.field(cardsField);
  return setCards.of({ ...cards, open: open && { from: open.from, to: open.to + longer }, folds: cards.folds.sort((a, b) => a.from - b.from) });
}

export function showAlone(state: EditorState, alone: boolean): StateEffect<Cards> {
  return setCards.of({ ...plainCards(state), alone });
}

/** Folds the cards of a rearranged note. The open card stays open. */
export function foldAfter(doc: Text, openFrom: number | null): StateEffect<Cards> {
  const card = openFrom === null ? undefined : cardSpans(doc).find((card) => card.from === openFrom);
  return setCards.of({ folds: foldsOf(doc, card ?? null), open: card ?? null, alone: false, aimed: null });
}

const openLine = Decoration.line({ class: "open-card" });
const openItem = Decoration.line({ class: "open-card open-item" });
const openFirst = Decoration.line({ class: "open-card open-card-first" });
/** Starts lower, so that it stays clear of the buttons. */
const openLongFirst = Decoration.line({ class: "open-card open-card-first long" });
const LONG_TITLE = 60;
const nothing = Decoration.replace({ block: true });

function dressed(doc: Text, cards: Cards): State {
  const looks: Range<Decoration>[] = [];
  const { open, folds, aimed } = cards;
  if (open) {
    const first = doc.lineAt(open.from).number;
    const last = doc.lineAt(open.to).number;
    const ofList = listLine(doc.line(first).text) !== null;
    for (let number = first; number <= last; number++) {
      looks.push((number === first ? (doc.line(number).length > LONG_TITLE ? openLongFirst : openFirst) : ofList ? openItem : openLine).range(doc.line(number).from));
    }
    if (open.from > 0) looks.push(nothing.range(0, open.from - 1));
    if (open.to < doc.length) looks.push(nothing.range(open.to + 1, doc.length));
  }
  /** Whether nothing but blank lines stands between a fold and the next one. */
  const joined = (index: number) => {
    const [fold, next] = [folds[index]!, folds[index + 1]];
    return next !== undefined && next.inner === fold.inner && onlyBlank(doc, fold.to, next.from);
  };
  for (let index = 0; index < folds.length; index++) {
    const fold = folds[index]!;
    if (open && (fold.to < open.from || fold.from > open.to)) continue;
    if (fold.tucked) {
      looks.push(nothing.range(fold.from, joined(index) ? folds[index + 1]!.from - 1 : fold.to));
      continue;
    }
    const near = [index];
    for (let next = index; near.length < 3 && joined(next); ) if (!folds[++next]!.tucked) near.push(next);
    const cells = inCells(near.map((one): Shown => ({ at: folds[one]!.from - fold.from, text: doc.sliceString(folds[one]!.from, folds[one]!.to), behind: folds[one]!.behind })));
    let last = near[cells.flat().length - 1]!;
    while (joined(last) && folds[last + 1]!.tucked) last++;
    const to = joined(last) ? folds[last + 1]!.from - 1 : folds[last]!.to;
    looks.push(Decoration.replace({ block: true, widget: new CardRow(cells, fold.inner, aimed ? aimed.from - fold.from : -1) }).range(fold.from, to));
    index = last;
  }
  return { ...cards, looks: Decoration.set(looks, true) };
}

/** The two places of a row. Two low cards share the second one beside a high card. */
function inCells([first, second, third]: Shown[]): Shown[][] {
  if (!second) return [[first!]];
  if (third && !isSlip(first!.text) && isSlip(second.text) && isSlip(third.text)) return [[first!], [second, third]];
  return [[first!], [second]];
}

function onlyBlank(doc: Text, from: number, to: number): boolean {
  return to - from < 200 && !doc.sliceString(from, to).trim();
}
