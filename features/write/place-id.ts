import { Annotation, EditorSelection, EditorState, type StateCommand } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { itemTitle, listLine } from "./list-line.ts";
import { rawBlockAt } from "./raw-blocks.ts";

/** The name at the end of a line that a link can point to, as in `Buy a bike ^bike2`, and where the words before it end. */
export type PlaceId = { id: string; from: number };

const ID = /(?:^|\s+)\^([A-Za-z0-9-]+)\s*$/;

export function placeId(line: string): PlaceId | null {
  if (!line.includes("^")) return null;
  const start = itemTitle(line)?.start ?? listLine(line)?.start ?? 0;
  const found = ID.exec(line.slice(start));
  return found && { id: found[1]!, from: start + found.index };
}

/** A line without its name. */
export function withoutId(line: string): string {
  const own = placeId(line);
  return own ? line.slice(0, own.from) : line;
}

/** Two lines as one. It keeps the name of the first, else that of the second. */
function joined(first: string, second: string): string {
  const id = placeId(first)?.id ?? placeId(second)?.id;
  return `${withoutId(first)}${withoutId(second)}${id ? ` ^${id}` : ""}`;
}

const idAt = (state: EditorState, line: { from: number; text: string }) => (rawBlockAt(state, line.from) ? null : placeId(line.text));

/** Set on a step that means to go past a name. */
const past = Annotation.define<true>();

/** The cursor never rests behind a name, so words typed there stay before it. */
export const keepBeforeId = EditorState.transactionFilter.of((transaction) => {
  const { selection, newDoc, startState } = transaction;
  if (!selection?.main.empty || selection.ranges.length > 1 || transaction.docChanged || transaction.annotation(past)) return transaction;
  const { head } = selection.main;
  const line = newDoc.lineAt(head);
  const own = idAt(startState, line);
  if (!own || head <= line.from + own.from) return transaction;
  const words = line.from + own.from;
  const onward = startState.selection.main.head === words && head === words + 1 && line.to < newDoc.length;
  return [transaction, { selection: EditorSelection.cursor(onward ? line.to + 1 : words), sequential: true, annotations: past.of(true) }];
});

/** Delete at the end of the words, or Backspace at the start of the next line, joins the two without breaking the name. */
const join = (forward: boolean): StateCommand => ({ state, dispatch }) => {
  const { main } = state.selection;
  if (!main.empty || state.selection.ranges.length > 1) return false;
  const here = state.doc.lineAt(main.head);
  const first = forward ? here.number : here.number - 1;
  if (first < 1 || (!forward && main.head !== here.from)) return false;
  const line = state.doc.line(first);
  const own = idAt(state, line);
  if (!own || (forward && main.head !== line.from + own.from)) return false;
  if (first === state.doc.lines) return true;
  const next = state.doc.line(first + 1);
  const insert = joined(line.text, forward ? next.text.slice(listLine(next.text)?.start ?? 0) : next.text);
  dispatch(state.update({ changes: { from: line.from, to: next.to, insert }, selection: EditorSelection.cursor(line.from + own.from), userEvent: forward ? "delete.forward" : "delete.backward" }));
  return true;
};
export const joinForward = join(true);
export const joinBackward = join(false);

/** A pasted copy loses its name when the note has that name already. What is cut or moved keeps it. */
export const freshIds = EditorView.clipboardInputFilter.of((text, state) => {
  if (!text.includes("^")) return text;
  const { from, to } = state.selection.main;
  const taken = new Set<string>();
  for (let number = 1; number <= state.doc.lines; number++) {
    const line = state.doc.line(number);
    const own = line.from >= from && line.to <= to ? null : placeId(line.text);
    if (own) taken.add(own.id);
  }
  return text.split("\n").map((line) => (taken.has(placeId(line)?.id ?? "") ? withoutId(line) : line)).join("\n");
});
