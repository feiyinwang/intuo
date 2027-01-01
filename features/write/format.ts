import { type ChangeSpec, EditorSelection, type StateCommand } from "@codemirror/state";
import { listLine } from "./list-line.ts";
import { selectedLines } from "./keys.ts";
import { rawBlockAt } from "./raw-blocks.ts";

/** Puts marks around the words, or takes them away. Without a selection it takes the word at the cursor. */
export const mark = (sign: string): StateCommand => ({ state, dispatch }) => {
  const change = state.changeByRange((range) => {
    const { from, to } = range.empty ? (state.wordAt(range.head) ?? range) : range;
    const size = sign.length;
    const inside = state.sliceDoc(from, to);
    const around = state.sliceDoc(Math.max(0, from - size), from) === sign && state.sliceDoc(to, to + size) === sign;
    const single = sign.length === 1 && state.sliceDoc(Math.max(0, from - 2), from) === sign + sign;
    if (around && !single) return { changes: [{ from: from - size, to: from }, { from: to, to: to + size }], range: EditorSelection.range(from - size, to - size) };
    if (inside.length > 2 * size && inside.startsWith(sign) && inside.endsWith(sign)) {
      return { changes: [{ from, to: from + size }, { from: to - size, to }], range: EditorSelection.range(from, to - 2 * size) };
    }
    return { changes: [{ from, insert: sign }, { from: to, insert: sign }], range: EditorSelection.range(from + size, to + size) };
  });
  dispatch(state.update(change, { userEvent: "input", scrollIntoView: true }));
  return true;
};

/** `[words](address)`, with the cursor where the address goes. */
export const webLink: StateCommand = ({ state, dispatch }) => {
  const { from, to } = state.selection.main;
  const words = state.sliceDoc(from, to);
  dispatch(state.update({ changes: { from, to, insert: `[${words}]()` }, selection: { anchor: words ? from + words.length + 3 : from + 1 }, userEvent: "input" }));
  return true;
};

type Rewrite = (words: string, index: number) => string;

/** Gives every selected line a new start. Lines that all have it already lose it. */
const lineStart = (start: Rewrite, has: (line: string) => boolean): StateCommand => ({ state, dispatch }) => {
  const lines = selectedLines(state).filter((line, _, all) => !rawBlockAt(state, line.from) && (all.length === 1 || line.text.trim()));
  if (!lines.length) return true;
  const off = lines.every((line) => has(line.text));
  const changes: ChangeSpec[] = lines.map((line, index) => {
    const indent = /^\s*/.exec(line.text)![0];
    const old = listLine(line.text)?.start ?? /^\s*(?:#{1,6} +|> ?)?/.exec(line.text)![0].length;
    return { from: line.from, to: line.from + old, insert: indent + (off ? "" : start(line.text, index)) };
  });
  const change = state.changes(changes);
  dispatch(state.update({ changes: change, selection: state.selection.map(change, 1), userEvent: "input" }));
  return true;
};

const markerOf = (line: string) => listLine(line);

export const bullets = lineStart(() => "- ", (line) => /[-*+]/.test(markerOf(line)?.marker ?? "") && !markerOf(line)?.task);
export const numbers = lineStart((_, index) => `${index + 1}. `, (line) => /\d/.test(markerOf(line)?.marker ?? ""));
export const toDo = lineStart((line) => `${/\d/.test(markerOf(line)?.marker ?? "") ? markerOf(line)!.marker : "-"} [ ] `, (line) => Boolean(markerOf(line)?.task));
export const quote = lineStart(() => "> ", (line) => /^\s*>/.test(line));
export const heading = (level: number) => lineStart(() => `${"#".repeat(level)} `, (line) => new RegExp(`^#{${level}} `).test(line));
export const plain = lineStart(() => "", () => true);
