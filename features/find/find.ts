import { openSearchPanel, search, searchKeymap, searchPanelOpen } from "@codemirror/search";
import type { Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { foldCards, unfoldCards } from "../cards/card-actions.ts";

/** Words inside closed cards can't be shown, so cards are text while finding. */
export function findInNote(view: EditorView): void {
  if (!searchPanelOpen(view.state)) unfoldCards(view);
  openSearchPanel(view);
}

export const find: Extension = [
  search({ top: true }),
  EditorView.updateListener.of(({ startState, state, view }) => {
    if (searchPanelOpen(startState) && !searchPanelOpen(state)) queueMicrotask(() => foldCards(view));
  }),
  keymap.of(searchKeymap.filter(({ key }) => key !== "Mod-d")),
];
