import { EditorView, keymap } from "@codemirror/view";
import { engine, openOutside } from "../engine-link/link.ts";
import { showLine } from "../cards/card-actions.ts";
import { linesOf } from "../cards/folds.ts";
import { isElsewhere } from "../page/title.ts";
import { activePage, show } from "../panes/panes.ts";
import type { Span } from "../write/inline.ts";
import { findPart } from "./find-part.ts";
import { linkAt, linkUnder } from "./link-at.ts";

const OUTSIDE = /^(?:https?|mailto):/i;

/** Where the note of a link is, or would be: the folder it names, else beside the note it is in. */
export async function pathOf(link: string, from: string): Promise<string> {
  const name = link.split("#")[0]!.trim();
  const [found] = await engine("find", { names: [name] });
  if (found) return found;
  const folder = name.includes("/") && !isElsewhere(from) ? "" : from.slice(0, from.lastIndexOf("/") + 1);
  return `${folder}${name.replace(/\.md$/i, "")}.md`;
}

/** Goes where a link in the note `from` points. */
export async function openLink(link: Pick<Span, "kind" | "target">, from: string, beside = false): Promise<void> {
  if (link.kind === "wiki" || link.kind === "embed") {
    const [name = "", ...part] = link.target.split("#");
    if (name.trim() || beside) await show(name.trim() ? await pathOf(name, from) : from, beside);
    const page = activePage();
    const line = page && part.length ? findPart(linesOf(page.view.state.doc), part.join("#")) : null;
    if (line !== null) showLine(page!.view, line);
  } else if (OUTSIDE.test(link.target)) await openOutside(link.target);
  else if (/\.md$/i.test(link.target)) await show(await pathOf(decodeURI(link.target), from), beside);
}

/** A click on a link goes there, and to the card it names. With the cursor already in it, a click edits it. */
export function follow(path: string) {
  const at = (view: EditorView, event: MouseEvent) => {
    if (event.button !== 0 || event.shiftKey || event.altKey) return undefined;
    const link = linkUnder(view, event.target);
    const { main } = view.state.selection;
    const editing = view.hasFocus && link && main.from <= link.to && main.to >= link.from;
    return editing && !(event.metaKey || event.ctrlKey) ? undefined : link;
  };
  const key = (view: EditorView) => {
    const link = view.state.selection.main.empty && linkAt(view.state, view.state.selection.main.head);
    if (link) void openLink(link, path);
    return Boolean(link);
  };
  return [
    EditorView.domEventHandlers({
      mousedown: (event, view) => {
        if (!at(view, event)) return false;
        event.preventDefault();
        return true;
      },
      click: (event, view) => {
        const link = at(view, event);
        if (link) void openLink(link, path, event.metaKey || event.ctrlKey);
        return Boolean(link);
      },
    }),
    keymap.of([{ key: "Mod-Enter", run: key }, { key: "Alt-Enter", run: key }]),
  ];
}
