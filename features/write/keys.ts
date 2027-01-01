import type { ChangeSpec, EditorState, Line, StateCommand } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { EditorSelection, EditorState as State } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { indentStep, listLine, nextMarker } from "./list-line.ts";
import { rawBlockAt } from "./raw-blocks.ts";
import { sourceMark, sourcesOf, tailOf } from "./place-id.ts";

/** Enter goes on with the list. On an empty item it steps out, and at the edge it ends the list. An empty to-do becomes plain text at once. A name at the end stays with the first half. */
export const continueList: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  const item = listLine(line.text);
  const own = tailOf(line.text);
  const named = own && main.from >= line.from && main.to <= line.from + own.from ? own : null;
  const indent = /^[ \t]*/.exec(line.text)![0];
  if ((!item && !named && !indent) || state.selection.ranges.length > 1 || main.from < line.from + (item?.start ?? indent.length)) return false;
  if (item?.start === line.length) return item.indent && !item.task ? outdent({ state, dispatch }) : plainLine({ state, dispatch });
  const start = item ? `\n${item.indent}${nextMarker(item.marker)} ${item.task && "[ ] "}` : `\n${indent}`;
  const insert = named ? `${line.text.slice(named.from)}${start}` : start;
  // Words from another card that are split in two came from there, both of them.
  const stays = named && main.to < line.from + named.from ? sourcesOf(line.text).map((one) => ` ${sourceMark(one)}`).join("") : "";
  dispatch(
    state.update({
      changes: [{ from: main.from, to: main.to, insert }, ...(named ? [{ from: line.from + named.from, to: line.to, insert: stays }] : [])],
      selection: EditorSelection.cursor(main.from + insert.length),
      scrollIntoView: true,
      userEvent: "input",
    }),
  );
  return true;
};

/** Takes the sign of an empty item away. The line stays as far in as it is. */
export const plainLine: StateCommand = ({ state, dispatch }) => {
  const line = state.doc.lineAt(state.selection.main.head);
  dispatch(state.update({ changes: { from: line.from + listLine(line.text)!.indent.length, to: line.to }, annotations: isolateHistory.of("full"), userEvent: "delete" }));
  return true;
};

const BRACKETS = /^(\s*)(?:([-*+]|\d+[.)]) +)?\[( ?|[xX])\]$/;

/** `[]` and a space at the start of a line makes a to-do. */
export const bracketsToDo = EditorView.inputHandler.of((view, from, to, text) => {
  const { state } = view;
  const line = state.doc.lineAt(from);
  const found = text === " " && from === to && !rawBlockAt(state, from) && BRACKETS.exec(line.text.slice(0, from - line.from));
  if (!found) return false;
  const [, indent = "", marker = "-", done] = found;
  const insert = `${indent}${marker} [${done || " "}] `;
  view.dispatch({ changes: { from: line.from, to, insert }, selection: { anchor: line.from + insert.length }, annotations: isolateHistory.of("full"), userEvent: "input.type", scrollIntoView: true });
  return true;
});

/** Backspace right before the words of an item steps out, then removes the bullet. */
export const deleteBullet: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  const item = listLine(line.text);
  if (!item || !main.empty || main.head !== line.from + item.start) return false;
  if (item.indent) return outdent({ state, dispatch });
  dispatch(state.update({ changes: { from: line.from, to: main.head }, userEvent: "delete" }));
  return true;
};

export const indent: StateCommand = ({ state, dispatch }) => {
  const lines = selectedLines(state);
  const step = indentStep(nearby(state, lines[0]!));
  const onlyWords = lines.length === 1 && !listLine(lines[0]!.text);
  const changes: ChangeSpec = onlyWords ? { from: state.selection.main.head, insert: "\t" } : lines.map((line) => ({ from: line.from, insert: step }));
  const change = state.changes(changes);
  dispatch(state.update({ changes: change, selection: state.selection.map(change, 1), userEvent: "input.indent" }));
  return true;
};

export const outdent: StateCommand = ({ state, dispatch }) => {
  const changes = selectedLines(state).flatMap((line) => {
    const step = /^(\t| {1,2}(?! *\t))/.exec(line.text)?.[0].length ?? 0;
    return step ? [{ from: line.from, to: line.from + step }] : [];
  });
  if (changes.length) dispatch(state.update({ changes, userEvent: "delete.dedent" }));
  return true;
};

export function selectedLines(state: EditorState): Line[] {
  const { from, to } = state.selection.main;
  const lines = [state.doc.lineAt(from)];
  while (lines.at(-1)!.to < to) lines.push(state.doc.line(lines.at(-1)!.number + 1));
  return lines;
}

const NEARBY = 100;

function* nearby(state: EditorState, line: Line): Generator<string> {
  for (let away = 1; away < NEARBY; away++) {
    if (line.number - away >= 1) yield state.doc.line(line.number - away).text;
    if (line.number + away <= state.doc.lines) yield state.doc.line(line.number + away).text;
  }
}

/** The cursor never rests in front of a bullet: it goes to the words, or on to the line above. */
export const keepOffMarkers = State.transactionFilter.of((transaction) => {
  const { selection, newDoc, startState } = transaction;
  if (!selection?.main.empty || selection.ranges.length > 1 || transaction.docChanged) return transaction;
  const { head } = selection.main;
  const line = newDoc.lineAt(head);
  const words = line.from + (listLine(line.text)?.start ?? 0);
  if (head >= words) return transaction;
  const leaving = startState.selection.main.head === words && line.from > 0;
  return [transaction, { selection: EditorSelection.cursor(leaving ? line.from - 1 : words), sequential: true }];
});
