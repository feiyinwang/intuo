import { isolateHistory } from "@codemirror/commands";
import { EditorSelection, Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { itemTitle, listLine } from "../write/list-line.ts";
import { rawBlockAt } from "../write/raw-blocks.ts";
import { cardShown, difference } from "./card-actions.ts";
import { cardsField, foldsAt, linesOf } from "./folds.ts";
import { glide } from "./glide.ts";
import { isBlank, itemEnd } from "./read-cards.ts";

export type Where = "up" | "down" | "top" | "bottom";
/** Line numbers from 0, both included. */
export type Stretch = { first: number; last: number };

/** Where the closed card starts that has the keys. */
export function cardWithKeys(view: EditorView): number | null {
  const card = document.activeElement?.closest<HTMLElement>(".card");
  return card && view.contentDOM.contains(card) ? view.posAtDOM(card.closest(".card-row")!) + Number(card.dataset.at) : null;
}

/** Moves the to-dos at the cursor, or the one a closed card starts with, among the items beside them. What is inside goes along. False when there is no to-do. */
export function moveToDo(view: EditorView, where: Where, card: number | null = null): boolean {
  const { state } = view;
  const { doc } = state;
  const { main } = state.selection;
  const lineOf = (at: number) => doc.lineAt(at).number - 1;
  const cards = state.field(cardsField, false);
  const within = cards?.open ? { first: lineOf(cards.open.from), last: lineOf(cards.open.to) } : { first: 0, last: doc.lines - 1 };
  const unseen = new Set(cards?.folds.filter((fold) => fold.tucked).map((fold) => lineOf(fold.from)));
  const chosen = { first: lineOf(card ?? main.from), last: lineOf(card ?? main.to) };
  if (state.readOnly || rawBlockAt(state, card ?? main.from)) return false;
  const order = toDoOrder(linesOf(doc), chosen, within, where, unseen);
  if (!order) return false;
  if (order.every(({ line }, index) => line === index)) return true;
  putInOrder(view, order, card === null ? "follow" : "leave");
  if (card !== null) cardShown(view, view.state.doc.line(order.findIndex(({ line }) => line === lineOf(card)) + 1).from)?.focus();
  return true;
}

/** Lines in their new order. `line` is where one stood before, and null for a new one. */
export type Order = { line: number | null; text: string }[];

/** Gives the note these lines, as one step to undo. What is folded goes where its lines went, and so does the cursor: followed, out of sight, or not at all. */
export function putInOrder(view: EditorView, order: Order, cursor: "follow" | "keep" | "leave"): void {
  const { state } = view;
  const { doc } = state;
  const { main } = state.selection;
  const cards = state.field(cardsField, false);

  const next = Text.of(order.map(({ text }) => text));
  const newLine = new Map(order.map(({ line }, index) => [line, index + 1]));
  const moved = (at: number): number => {
    const from = doc.lineAt(at);
    const number = newLine.get(from.number - 1);
    // A line that went leaves its place to the one below.
    if (!number) return from.number < doc.lines ? moved(from.to + 1) : next.length;
    const to = next.line(number);
    // Counted from the end, since a number in front may have got longer.
    return Math.max(to.to - (from.to - at), to.from);
  };
  const changes = difference(doc, next);
  // A fold whose lines are written anew would open, so it is told where it went.
  const inFold = cards?.folds.some((fold) => fold.from <= changes.to && fold.to >= changes.from);
  glide(view, {
    changes,
    ...(cursor !== "leave" && { selection: EditorSelection.range(moved(main.anchor), moved(main.head)), scrollIntoView: cursor === "follow" }),
    ...(inFold && { effects: foldsAt(state, moved, next.length - doc.length) }),
    annotations: isolateHistory.of("full"),
    userEvent: "move",
  });
}

/** The same, for the to-do that the first chosen line is in. Null when it is in none. */
function toDoOrder(lines: string[], { first, last }: Stretch, within: Stretch, where: Where, unseen: ReadonlySet<number>): Order | null {
  let at = first;
  while (at > within.first && !listLine(lines[at]!) && /^\s/.test(lines[at]!)) at--;
  return listLine(lines[at]!)?.task ? orderAfter(lines, { first: at, last }, within, where, unseen) : null;
}

/** The lines after items moved among those beside them, each with its old number. In a numbered list the numbers stay where they were. */
export function orderAfter(lines: string[], chosen: Stretch, within: Stretch, where: Where, unseen: ReadonlySet<number> = new Set()): { line: number; text: string }[] {
  const at = chosen.first;
  const items = itemsBeside(lines, at, within);
  const from = items.findIndex((item) => item.first === at);
  const count = items.filter((item) => item.first >= at && item.first <= Math.max(chosen.last, at)).length;
  const most = items.length - count;
  let to = { up: from - 1, down: from + 1, top: 0, bottom: most }[where];
  // A card that lies behind another is passed along with the next one.
  if (where === "up") while (to >= 0 && unseen.has(items[to]!.first)) to--;
  if (where === "down") while (to <= most && unseen.has(items[to + count - 1]!.first)) to++;
  const order = lines.map((text, line) => ({ line, text }));
  if (to < 0 || to > most) return order;

  const sorted = [...items];
  sorted.splice(to, 0, ...sorted.splice(from, count));
  const own = (item: Stretch) => listLine(lines[item.first]!)!.marker;
  const block = sorted.flatMap((item, index) => {
    const [first, ...inside] = order.slice(item.first, item.last + 1);
    const place = items[index]!;
    const title = /\d/.test(own(item)) ? first!.text.replace(own(item), own(place)) : first!.text;
    // The blank lines between items stay where they are.
    return [{ line: first!.line, text: title }, ...inside, ...order.slice(place.last + 1, items[index + 1]?.first ?? 0)];
  });
  return [...order.slice(0, items[0]!.first), ...block, ...order.slice(items.at(-1)!.last + 1)];
}

/** The items of the same list that are as deep as the one at a line, that one too. */
export function itemsBeside(lines: string[], at: number, within: Stretch): Stretch[] {
  const own = listLine(lines[at]!)!;
  const isBeside = (line: number) => {
    const item = listLine(lines[line]!);
    return item !== null && item.indent === own.indent && /\d/.test(item.marker) === /\d/.test(own.marker) && !itemTitle(lines[line]!);
  };
  const stretch = (first: number): Stretch => ({ first, last: itemEnd(lines, first, within.last + 1) });
  const meets = (above: Stretch, below: number) => lines.slice(above.last + 1, below).every(isBlank);
  const items = [stretch(at)];
  for (let line = at - 1; line >= within.first; line--) {
    if (listLine(lines[line]!)?.indent !== own.indent) continue;
    if (!isBeside(line) || !meets(stretch(line), items[0]!.first)) break;
    items.unshift(stretch(line));
  }
  for (let line = items.at(-1)!.last + 1; line <= within.last; line = items.at(-1)!.last + 1) {
    while (line < within.last && isBlank(lines[line]!)) line++;
    if (!isBeside(line)) break;
    items.push(stretch(line));
  }
  return items;
}
