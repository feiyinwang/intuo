import { Annotation, EditorSelection, EditorState, type Line, type StateCommand } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { findPart } from "../links/find-part.ts";
import { itemTitle, listLine } from "./list-line.ts";
import { rawBlockAt } from "./raw-blocks.ts";

/** The name at the end of a line that a link can point to, as in `Buy a bike ^bike2`, and where the words before it end. */
export type PlaceId = { id: string; from: number };

const ID = /(?:^|\s+)\^([A-Za-z0-9-]+)\s*$/;

/** At the end of words that came from another card: a link to it that only shows elsewhere, as in `Buy a bike [[Trip#^bike2|↗]]`. */
const SOURCE = /(?: ?\[\[[^\]|]*#[^\]|]+\|↗\]\])+\s*$/;
export const sourceMark = (target: string) => `[[${target}|↗]]`;

/** Where the words of a line end, before its name and the mark of where they came from. Null when it has neither. */
export function tailOf(line: string): { from: number } | null {
  const own = placeId(line);
  const words = own ? line.slice(0, own.from) : line;
  const source = words.includes("|↗]]") ? SOURCE.exec(words) : null;
  return source ? { from: source.index } : own;
}

/** The cards that the words of a line came from. Two lines that became one can have two. */
export function sourcesOf(line: string): string[] {
  const marks = line.includes("|↗]]") ? SOURCE.exec(withoutName(line)) : null;
  return marks ? [...marks[0].matchAll(/\[\[([^\]|]+)\|/g)].map((one) => one[1]!) : [];
}

/** The line without the mark of one card that its words came from. */
export function withoutSource(line: string, target: string): string {
  const own = placeId(line);
  const words = withoutName(line);
  return sourcesOf(line).includes(target) ? words.replace(` ${sourceMark(target)}`, "").replace(sourceMark(target), "") + (own ? line.slice(own.from) : "") : line;
}

/** How far a line is set in only because it goes on with the item above it. 0 for any other line. */
export function insetAt(state: EditorState, line: Line): number {
  const inset = /^[ \t]+(?=\S)/.exec(line.text)?.[0].length ?? 0;
  return inset && !listLine(line.text) && listOf(state, line.number) ? inset : 0;
}

/** Whether a line that is set in belongs to an item above it. */
function listOf(state: EditorState, line: number): boolean {
  for (let number = line - 1; number > 0; number--) {
    const { text } = state.doc.line(number);
    if (listLine(text)) return true;
    if (text.trim() && !/^[ \t]/.test(text)) return false;
  }
  return false;
}

/** A line without its name. */
export function withoutName(line: string): string {
  const own = placeId(line);
  return own ? line.slice(0, own.from) : line;
}

export function placeId(line: string): PlaceId | null {
  if (!line.includes("^")) return null;
  const start = itemTitle(line)?.start ?? listLine(line)?.start ?? 0;
  const found = ID.exec(line.slice(start));
  return found && { id: found[1]!, from: start + found.index };
}

/** A line without its name and the mark of where it came from. */
export function withoutId(line: string): string {
  const own = tailOf(line);
  return own ? line.slice(0, own.from) : line;
}

/** Two lines as one. It keeps the name of the first, else that of the second. */
function joined(first: string, second: string): string {
  const id = placeId(first)?.id ?? placeId(second)?.id;
  const sources = [...new Set([...sourcesOf(first), ...sourcesOf(second)])].map((one) => ` ${sourceMark(one)}`).join("");
  return `${withoutId(first)}${withoutId(second)}${sources}${id ? ` ^${id}` : ""}`;
}

const idAt = (state: EditorState, line: { from: number; text: string }) => (rawBlockAt(state, line.from) ? null : tailOf(line.text));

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
  const inset = rawBlockAt(state, here.from) ? 0 : insetAt(state, here);
  if (first < 1 || (!forward && main.head !== here.from && here.text.trim() && !(inset && main.head <= here.from + inset))) return false;
  const line = state.doc.line(first);
  if (!forward && !here.text.trim() && here.length && listOf(state, here.number)) {
    // A line that only has the spaces it is set in with reads as empty, so it goes at once.
    const end = line.from + (idAt(state, line)?.from ?? line.length);
    dispatch(state.update({ changes: { from: line.to, to: here.to }, selection: EditorSelection.cursor(end), userEvent: "delete.backward" }));
    return true;
  }
  const next = first < state.doc.lines ? state.doc.line(first + 1) : null;
  const deep = next ? insetAt(state, next) : 0;
  const own = idAt(state, line) ?? (deep && line.text.trim() && !rawBlockAt(state, line.from) ? { from: line.length } : null);
  if (!own || (forward && main.head !== line.from + own.from)) return false;
  if (!next) return true;
  // A line break inside a paragraph reads as a space, except between signs that are written without one.
  const spaced = deep && /[^\s\p{Script=Han}，。！？]$/u.test(withoutId(line.text)) && !/^[\p{Script=Han}]/u.test(next.text.slice(deep));
  const insert = joined(line.text, deep ? (spaced ? " " : "") + next.text.slice(deep) : forward ? next.text.slice(listLine(next.text)?.start ?? 0) : next.text);
  dispatch(state.update({ changes: { from: line.from, to: next.to, insert }, selection: EditorSelection.cursor(line.from + own.from), userEvent: forward ? "delete.forward" : "delete.backward" }));
  return true;
};
export const joinForward = join(true);
export const joinBackward = join(false);

/** Without its words, the mark of where they came from goes too. */
export const noLoneSource = EditorState.transactionFilter.of((transaction) => {
  if (!transaction.docChanged || !transaction.isUserEvent("delete")) return transaction;
  const { newDoc, changes } = transaction;
  const out: { from: number; to: number }[] = [];
  changes.iterChangedRanges((_from, _to, start) => {
    const line = newDoc.lineAt(start);
    const tail = sourcesOf(line.text).length ? tailOf(line.text) : null;
    const words = tail && line.text.slice(0, tail.from);
    if (words !== null && !words.trim()) out.push({ from: line.from + words.length, to: line.from + withoutName(line.text).length });
  });
  return out.length ? [transaction, { changes: out, sequential: true }] : transaction;
});

/** The last text that was copied here, with and without its marks. */
let copied = { with: "", without: "" };

/** Copied words leave without the marks of where they came from. Pasted back here, they have them again. */
export const cleanCopies = [
  EditorView.clipboardOutputFilter.of((text) => {
    if (!text.includes("|↗]]")) return text;
    const without = text.split("\n").map((line) => (sourcesOf(line).length ? withoutId(line) : line)).join("\n");
    copied = { with: text, without };
    return without;
  }),
  EditorView.clipboardInputFilter.of((text, state) => {
    if (!copied.without || text !== copied.without) return text;
    // In another note a mark that only says where on its own page the card is would lead nowhere.
    const there = [...state.doc.iterLines(), ...copied.with.split("\n")];
    return copied.with.split("\n").map((line) => sourcesOf(line).filter((one) => one.startsWith("#") && findPart(there, one.slice(1)) === null).reduce(withoutSource, line)).join("\n");
  }),
];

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
  return text.split("\n").map((line) => (taken.has(placeId(line)?.id ?? "") ? withoutName(line) : line)).join("\n");
});
