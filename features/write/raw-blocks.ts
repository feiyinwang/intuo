import { type EditorState, StateField, type Text } from "@codemirror/state";

/** Stretches whose text means itself: code between fences, and properties at the top. */
export type RawBlock = { from: number; to: number; kind: "code" | "properties" };

const EDGE = /^\s*(```|~~~)|^---\s*$/;

function find(doc: Text): RawBlock[] {
  const blocks: RawBlock[] = [];
  let start = -1;
  let fence = "";
  let at = 0;
  for (const line of doc.iterLines()) {
    const end = at + line.length;
    if (start < 0) {
      const mark = at === 0 && /^---\s*$/.test(line) ? "---" : /^\s*(`{3,}|~{3,})[^`]*$/.exec(line)?.[1];
      if (mark) [start, fence] = [at, mark];
    } else if (line.trim().startsWith(fence) && !line.trim().slice(fence.length).replaceAll(fence[0]!, "").trim()) {
      blocks.push({ from: start, to: end, kind: fence === "---" ? "properties" : "code" });
      start = -1;
    }
    at = end + 1;
  }
  if (start >= 0 && fence !== "---") blocks.push({ from: start, to: doc.length, kind: "code" });
  return blocks;
}

export const rawBlocks = StateField.define<RawBlock[]>({
  create: (state) => find(state.doc),
  update(blocks, { changes, docChanged, startState, newDoc }) {
    if (!docChanged) return blocks;
    let edge = false;
    changes.iterChangedRanges((from, to, newFrom, newTo) => {
      edge ||= hasEdge(startState.doc, from, to) || hasEdge(newDoc, newFrom, newTo);
    });
    if (edge) return find(newDoc);
    return blocks.map((block) => ({ ...block, from: changes.mapPos(block.from, -1), to: changes.mapPos(block.to, 1) }));
  },
});

function hasEdge(doc: Text, from: number, to: number): boolean {
  for (let line = doc.lineAt(from); ; line = doc.line(line.number + 1)) {
    if (EDGE.test(line.text)) return true;
    if (line.to >= to) return false;
  }
}

export function rawBlockAt(state: EditorState, at: number): RawBlock | undefined {
  return state.field(rawBlocks, false)?.find((block) => block.from <= at && at <= block.to);
}
