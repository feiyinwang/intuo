import { ChangeSet, type ChangeSpec, EditorState, type Extension, Prec, type StateCommand, type Transaction } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { listLine } from "../write/list-line.ts";
import { cardsField, linesOf } from "./folds.ts";
import { childIndent, stepOf } from "./move-cards.ts";
import { headingLevel, isBlank } from "./read-cards.ts";

/** Whether an item at the edge of the open card would become a card of its own if it stepped out. */
function atEdge(state: EditorState): boolean {
  const { open } = state.field(cardsField);
  const line = state.doc.lineAt(state.selection.main.head);
  const first = open && listLine(state.doc.lineAt(open.from).text);
  const item = listLine(line.text);
  return Boolean(first && item && line.from > open!.from && line.to <= open!.to && item.depth <= (/\d/.test(first.marker) ? 0 : 1));
}

/** Enter on an empty item there stays, since there is nowhere further out to go. */
const stay: StateCommand = ({ state }) => {
  const line = state.doc.lineAt(state.selection.main.head);
  return atEdge(state) && listLine(line.text)!.start === line.length;
};

/** Backspace before the words of an item there puts them behind the line above. */
const join: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  if (!main.empty || !atEdge(state) || main.head !== line.from + listLine(line.text)!.start) return false;
  dispatch(state.update({ changes: { from: line.from - 1, to: main.head }, userEvent: "delete.backward" }));
  return true;
};

/** What is written in an open card is part of it. Lines that would start a card of their own go inside, in the same step of undo. */
const keepInside = EditorState.transactionFilter.of((edit) => {
  const { open } = edit.startState.field(cardsField);
  if (!open || !edit.docChanged || !(edit.isUserEvent("input") || edit.isUserEvent("delete.dedent"))) return edit;
  const { newDoc } = edit;
  const first = newDoc.lineAt(edit.changes.mapPos(open.from, -1));
  const last = newDoc.lineAt(edit.changes.mapPos(open.to, 1));
  if (first.number === last.number || headingLevel(first.text)) return edit;
  const lines = linesOf(newDoc.slice(first.from, last.to));
  const changes = ChangeSet.of((listLine(first.text) ? underItem : underParagraph)(edit, first.number, lines), newDoc.length);
  return changes.empty ? edit : [edit, { changes, selection: edit.newSelection.map(changes, 1), sequential: true }];
});

/** Only new or moved lines go deeper, with the new ones below them. The ones that were inside already are as deep as they should be. */
function underItem({ startState, changes, newDoc, newSelection }: Transaction, first: number, lines: string[]): ChangeSpec[] {
  const numbered = /\d/.test(listLine(lines[0]!)!.marker);
  const { open } = startState.field(cardsField);
  let indent: string | undefined;
  return lines.flatMap((text, index) => {
    const { from, to } = newDoc.line(first + index);
    const item = listLine(text);
    const cursorHere = newSelection.main.head === from;
    if (!index || (/^[ \t]/.test(text) && indent === undefined) || headingLevel(text) || (isBlank(text) && !cursorHere) || (numbered && item && /\d/.test(item.marker)) || !touched(changes, from, to)) return [];
    indent ??= childIndent(linesOf(startState.doc.slice(open!.from, open!.to)), stepOf(linesOf(startState.doc)));
    return [{ from, insert: indent }];
  });
}

/** A paragraph ends at an empty line, so what comes after one makes it a card with lines inside. */
function underParagraph({ startState, changes, newDoc }: Transaction, first: number, lines: string[]): ChangeSpec[] {
  const end = lines.findIndex(isBlank);
  if (end < 0 || !touched(changes, newDoc.line(first + end).from, newDoc.line(first + lines.length - 1).to)) return [];
  const next = lines.findIndex((text, index) => index > end && !isBlank(text));
  if (next < 0 && end === lines.length - 1) return [];
  const step = stepOf(linesOf(startState.doc));
  const at = (index: number) => newDoc.line(first + index).from;
  const until = next < 0 ? lines.length - 1 : next;
  return [
    ...lines.slice(0, end).map((_, index) => ({ from: at(index), insert: index ? "  " : "- " })),
    { from: at(end), to: at(until) },
    ...lines.slice(until).flatMap((text, index) => (isBlank(text) && next >= 0 ? [] : [{ from: at(until + index), insert: listLine(text) ? step : `${step}- ` }])),
  ];
}

function touched(changes: ChangeSet, from: number, to: number): boolean {
  let found = false;
  changes.iterChangedRanges((_from, _to, start, end) => (found ||= start <= to && end >= from));
  return found;
}

export const insideOpenCard: Extension = [Prec.highest(keymap.of([{ key: "Enter", run: stay }, { key: "Backspace", run: join }])), keepInside];
