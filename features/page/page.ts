import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { undo } from "@codemirror/commands";
import { Box } from "../box/box.ts";
import { cardEvents } from "../cards/card-actions.ts";
import { cards } from "../cards/cards.ts";
import { engine } from "../engine-link/link.ts";
import { el } from "../look/dom.ts";
import { failed, notice } from "../notice/notice.ts";
import { takeDrops } from "../pictures/add-pictures.ts";
import { openNote } from "../saving/open-note.ts";
import { editor } from "../write/editor.ts";
import { folderName, isElsewhere, titleOf } from "./title.ts";

/** `head` holds the title. `writing` is the text the person is typing in: the note, else the box. */
export type Page = { path: string; head: HTMLElement; dom: HTMLElement; view: EditorView; focus: () => void; writing: () => EditorView; close: () => void };

let extensions: (path: string) => Extension = () => [];

/** What other features add to the text of every note. */
export function extendPages(more: (path: string) => Extension): void {
  extensions = more;
}

export async function openPage(path: string): Promise<Page> {
  const [note, draft] = await Promise.all([openNote(path), engine("draft", { path })]);
  note.onTrouble = (error) => failed("Not saved yet", error, "Your words are kept, and Intuo Notes tries again.");
  const dom = el("article", { class: "page" });
  const events = cardEvents.of({
    aimed: (write) => box.aim(write),
    below: () => box.focus(),
    did: (what) => notice(what, { name: "Undo", run: () => (undo(view), view.focus()) }),
    say: (words) => box.say(words),
  });
  /** What the box covers doesn't count as in sight. */
  const underBox = EditorView.scrollMargins.of(({ scrollDOM }) => ({ bottom: note.writable ? Math.max(0, scrollDOM.getBoundingClientRect().bottom - box.dom.getBoundingClientRect().top) : 0 }));
  const stage = dom.appendChild(el("div", { class: "stage" }));
  const view = editor(note, stage, [cards, events, underBox, extensions(path)]);
  const box = new Box(view, note, draft);
  const head = el("div", { class: "page-head" }, el("h1", { class: "page-title" }, titleOf(path)));
  view.scrollDOM.prepend(head);
  if (note.writable) {
    dom.append(box.dom);
    takeDrops(dom, box.view);
  } else head.after(el("p", { class: "page-remark" }, "This file isn't plain text in UTF-8, so it can only be read here."));
  if (isElsewhere(path)) head.after(el("p", { class: "page-remark" }, `In ${folderName(path.slice(0, path.lastIndexOf("/")) || "/")}, outside your notes folder. Saved there as you write.`));
  const close = () => {
    box.close();
    view.destroy();
  };
  return { path, head, dom, view, focus: () => box.focus(), writing: () => (view.hasFocus ? view : box.view), close };
}
