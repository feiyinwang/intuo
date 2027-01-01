import { ChangeSet, type ChangeSpec, EditorState, type Extension, Prec, type StateCommand, type Text, Transaction } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { plainLine } from "../write/keys.ts";
import { listLine } from "../write/list-line.ts";
import { cardsField, linesOf } from "./folds.ts";
import { childIndent, fronts, smaller, stepOf } from "./move-cards.ts";
import { goesOn, headingLevel, headingLevels, isBlank, isOneCard } from "./read-cards.ts";

/** Whether an item at the edge of the open card would become a card of its own if it stepped out. */
function atEdge(state: EditorState): boolean {
  const { open } = state.field(cardsField);
  const line = state.doc.lineAt(state.selection.main.head);
  const first = open && listLine(state.doc.lineAt(open.from).text);
  const item = listLine(line.text);
  return Boolean(first && item && line.from > open!.from && line.to <= open!.to && item.depth <= (/\d/.test(first.marker) ? 0 : 1));
}

/** Enter on an empty item there makes it plain text, since there is nowhere further out to go. */
const endList: StateCommand = ({ state, dispatch }) => {
  const line = state.doc.lineAt(state.selection.main.head);
  return atEdge(state) && listLine(line.text)!.start === line.length && plainLine({ state, dispatch });
};

/** Backspace before the words of an item there puts them behind the line above. */
const join: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  if (!main.empty || !atEdge(state) || main.head !== line.from + listLine(line.text)!.start) return false;
  dispatch(state.update({ changes: { from: line.from - 1, to: main.head }, userEvent: "delete.backward" }));
  return true;
};

/** Every edit a person makes in the text. What the app itself rearranges is only a "move". */
const byHand = (edit: Transaction) => ["input", "delete", "move"].some((kind) => edit.isUserEvent(kind)) && edit.annotation(Transaction.userEvent) !== "move";

/** Deleting and moving lines end at the edge of the open card, since what lies beyond is out of sight. */
const endAtEdge = EditorState.transactionFilter.of((edit) => {
  const { open } = edit.startState.field(cardsField);
  if (!open || !edit.docChanged || !byHand(edit) || edit.isUserEvent("input")) return edit;
  const parts: { from: number; to: number }[] = [];
  let beyond = false;
  let adds = false;
  edit.changes.iterChanges((from, to, _from, _to, inserted) => {
    beyond ||= from < open.from || to > open.to;
    adds ||= inserted.length > 0;
    parts.push({ from: Math.max(from, open.from), to: Math.min(to, open.to) });
  });
  if (!beyond) return edit;
  const changes = parts.filter(({ from, to }) => from < to);
  return adds || !changes.length ? [] : { changes, selection: { anchor: changes[0]!.from }, userEvent: edit.annotation(Transaction.userEvent)!, scrollIntoView: true };
});

/** What is in an open card stays part of it, whatever is written, moved or deleted there. Lines that would start a card of their own go inside, in the same step of undo. */
const keepInside = EditorState.transactionFilter.of((edit) => {
  const { open } = edit.startState.field(cardsField);
  if (!open || !edit.docChanged || !byHand(edit)) return edit;
  const { newDoc } = edit;
  const first = newDoc.lineAt(edit.changes.mapPos(open.from, -1));
  const last = newDoc.lineAt(edit.changes.mapPos(open.to, 1));
  if (first.number === last.number) return edit;
  const linesIn = (doc: Text) => linesOf(doc.slice(first.from, doc.length - newDoc.length + last.to));
  const lines = linesIn(newDoc);
  if (isBlank(first.text) && isOneCard(lines)) return edit;
  const under = headingLevel(first.text) ? underHeading : listLine(first.text) ? underItem : edit.isUserEvent("input") ? underParagraph : () => [];
  const own = ChangeSet.of(under(edit, first.number, lines), newDoc.length);
  const doc = own.apply(newDoc);
  const now = linesIn(doc);
  const changes = isOneCard(now) ? own : own.compose(ChangeSet.of(asOne(doc, first.number, now, own.mapPos(edit.newSelection.main.head, 1), stepOf(linesOf(edit.startState.doc))), doc.length));
  return changes.empty ? edit : [edit, { changes, selection: edit.newSelection.map(changes, 1), sequential: true }];
});

/** Makes lines one card whose first line can't hold them any more, as when a heading lost its #. The first becomes an item, and those at the edge go under it as they are. */
function asOne(doc: Text, first: number, lines: string[], cursor: number, step: string): ChangeSpec[] {
  const [title = ""] = lines;
  const item = listLine(title);
  const numbered = /\d/.test(item?.marker ?? "");
  const levels = headingLevels(lines);
  const front = fronts(lines, step, step);
  let goes = false;
  return lines.flatMap((text, index) => {
    const { from } = doc.line(first + index);
    if (!index) return [{ from, to: from + /^\s*/.exec(text)![0].length, insert: item ? "" : "- " }];
    if (isBlank(text)) return cursor === from && !text ? [{ from, insert: step }] : [];
    // Code goes along with the line it starts with.
    goes = (!/^[ \t]/.test(text) && !(numbered && /\d/.test(listLine(text)?.marker ?? ""))) || (goes && levels[index]! < 0 && levels[index - 1]! < 0);
    return goes ? [{ from, insert: front[index]! }] : [];
  });
}

/** A heading as big as the card's own would end the card, so it gets smaller, and the new ones with it. When the card's own changed size, all of them do. */
function underHeading({ startState, changes, newDoc }: Transaction, first: number, lines: string[]): ChangeSpec[] {
  const levels = headingLevels(lines);
  const own = levels[0]!;
  const resized = headingLevel(startState.doc.lineAt(startState.field(cardsField).open!.from).text) !== own;
  const parts = levels.flatMap((level, index) => {
    const { from, to } = newDoc.line(first + index);
    return index && level > 0 && (resized || level <= own || touched(changes, from, to)) ? [{ from, level }] : [];
  });
  const by = own + 1 - Math.min(...parts.map(({ level }) => level));
  return by > 0 ? parts.map(({ from, level }) => ({ from, insert: smaller(level, by) })) : [];
}

/** Only new or moved lines go deeper, with the new ones below them. The ones that were inside already are as deep as they should be. */
function underItem({ startState, changes, newDoc, newSelection }: Transaction, first: number, lines: string[]): ChangeSpec[] {
  const numbered = /\d/.test(listLine(lines[0]!)!.marker);
  const { open } = startState.field(cardsField);
  const moves = (text: string, index: number) => {
    const { from, to } = newDoc.line(first + index);
    const item = listLine(text);
    return index > 0 && !(isBlank(text) && newSelection.main.head !== from) && !(numbered && item && /\d/.test(item.marker)) && touched(changes, from, to);
  };
  const start = lines.findIndex((text, index) => !/^[ \t]/.test(text) && moves(text, index));
  if (start < 0) return [];
  const step = stepOf(linesOf(startState.doc));
  const front = fronts(lines, childIndent(linesOf(startState.doc.slice(open!.from, open!.to)), step), step);
  return lines.flatMap((text, index) => (index >= start && moves(text, index) ? [{ from: newDoc.line(first + index).from, insert: front[index]! }] : []));
}

/** A paragraph ends at an empty line, a heading or a list, so what comes after makes it a card with lines inside. */
function underParagraph({ startState, changes, newDoc }: Transaction, first: number, lines: string[]): ChangeSpec[] {
  const end = lines.findIndex((text, index) => isBlank(text) || (index > 0 && !goesOn(text)));
  if (end < 0 || !touched(changes, newDoc.line(first + end).from, newDoc.line(first + lines.length - 1).to)) return [];
  const next = lines.findIndex((text, index) => index >= end && !isBlank(text));
  if (next < 0 && end === lines.length - 1) return [];
  const step = stepOf(linesOf(startState.doc));
  const at = (index: number) => newDoc.line(first + index).from;
  const until = next < 0 ? lines.length - 1 : next;
  const rest = lines.slice(until);
  const levels = headingLevels(rest);
  const front = fronts(rest, step, step);
  /** A plain line becomes an item, unless it is under a heading or in code. */
  const isItem = (text: string, index: number) => levels[index] === 0 && front[index] === step && (isBlank(text) || goesOn(text));
  return [
    ...lines.slice(0, end).map((_, index) => ({ from: at(index), insert: index ? "  " : "- " })),
    { from: at(end), to: at(until) },
    ...rest.flatMap((text, index) => (isBlank(text) && next >= 0 ? [] : [{ from: at(until + index), insert: front[index]! + (isItem(text, index) ? "- " : "") }])),
  ];
}

function touched(changes: ChangeSet, from: number, to: number): boolean {
  let found = false;
  changes.iterChangedRanges((_from, _to, start, end) => (found ||= start <= to && end >= from));
  return found;
}

export const insideOpenCard: Extension = [Prec.highest(keymap.of([{ key: "Enter", run: endList }, { key: "Backspace", run: join }])), keepInside, endAtEdge]; // The last one runs first.
