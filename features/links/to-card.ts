import { ChangeSet, type EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { engine } from "../engine-link/link.ts";
import { popup } from "../look/popup.ts";
import { notice } from "../notice/notice.ts";
import { show } from "../panes/panes.ts";
import { openNote } from "../saving/open-note.ts";
import { inline } from "../write/inline.ts";
import { itemTitle, listLine } from "../write/list-line.ts";
import { rawBlockAt } from "../write/raw-blocks.ts";
import { cardLines, cardLink, cardName } from "./card-words.ts";
import { pathOf } from "./follow.ts";
import { linkAt } from "./link-at.ts";
import { pageCard } from "./peek.ts";

/** The selected words, without spaces at the ends or the mark a line starts with. */
function chosen(state: EditorState): { from: number; to: number } | null {
  let { from, to } = state.selection.main;
  const line = state.doc.lineAt(from);
  const start = itemTitle(line.text)?.start ?? listLine(line.text)?.start ?? /^\s*(?:#{1,6}\s+|>\s?)?/.exec(line.text)![0].length;
  from = Math.max(from, line.from + start);
  if (from >= to) return null;
  const text = state.sliceDoc(from, to);
  from += text.length - text.trimStart().length;
  to -= text.length - text.trimEnd().length;
  return from < to ? { from, to } : null;
}

/** The first [ puts brackets around the words, the second makes them a card. */
function press(view: EditorView, path: string): boolean {
  const { state } = view;
  if (state.readOnly || state.selection.ranges.length > 1 || state.selection.main.empty) return false;
  const words = chosen(state);
  if (!words || rawBlockAt(state, state.doc.lineAt(words.from).from)) return false;
  const { from, to } = words;
  const link = linkAt(state, from);
  if (link && link.from <= from && to <= link.to) return true;
  if (state.sliceDoc(from - 1, from) === "[" && state.sliceDoc(to, to + 1) === "]") void makeCard(view, path, from, to);
  else view.dispatch({ changes: [{ from, insert: "[" }, { from: to, insert: "]" }], selection: { anchor: from + 1, head: to + 1 }, userEvent: "input.type" });
  return true;
}

async function makeCard(view: EditorView, path: string, from: number, to: number): Promise<void> {
  const text = view.state.sliceDoc(from, to);
  const moves = text.includes("\n") || inline(text).some(({ kind }) => kind !== "strong" && kind !== "emphasis" && kind !== "struck" && kind !== "code");
  let insert = cardLink(text);
  if (!cardName(text.split("\n")[0]!)) return;
  if (moves) {
    try {
      insert = `[[${await moveInto(path, text)}]]`;
    } catch (error) {
      return notice(`Not made into a card: ${error instanceof Error ? error.message : error}`);
    }
    if (view.state.sliceDoc(from - 1, to + 1) !== `[${text}]`) return;
  }
  const at = from - 1;
  view.dispatch({ changes: { from: at, to: to + 1, insert }, selection: { anchor: at + insert.length }, userEvent: "input.type" });
  await showCard(view, path, at, insert.slice(2, -2).split("|")[0]!);
}

/** Writes the lines into a page of their own. They leave this note only once that page is saved. */
async function moveInto(path: string, text: string): Promise<string> {
  const { name: wanted, body } = cardLines(text);
  let name = wanted;
  for (let count = 2; (await engine("find", { names: [name] }))[0]; count++) name = `${wanted} ${count}`;
  const card = await openNote(await pathOf(name, path));
  card.change(ChangeSet.of({ from: 0, to: card.text.length, insert: body }, card.text.length));
  await card.settled();
  return name;
}

/** Shows the new card under its words until the next key or a click elsewhere. */
async function showCard(view: EditorView, path: string, at: number, link: string): Promise<void> {
  const content = await pageCard(link);
  const place = view.coordsAtPos(at + 2);
  if (!place || !view.hasFocus) return;
  const dom = popup(new DOMRect(place.left, place.top, 0, place.bottom - place.top), content, "peek made-card");
  dom.onclick = async () => {
    dom.remove();
    await show(await pathOf(link, path));
  };
  view.contentDOM.addEventListener("keydown", () => dom.remove(), { once: true });
}

const OPENS = new Set(["[", "【"]);

/** With words selected, pressing [ twice turns them into a card. */
export function toCard(path: string): Extension {
  return [
    EditorView.domEventHandlers({ beforeinput: (event, view) => event.inputType === "insertText" && OPENS.has(event.data ?? "") && press(view, path) }),
    EditorView.inputHandler.of((view, _from, _to, text) => OPENS.has(text) && press(view, path)),
  ];
}
