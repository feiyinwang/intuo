import { closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, searchKeymap, searchPanelOpen, SearchQuery, selectMatches, setSearchQuery } from "@codemirror/search";
import type { Extension } from "@codemirror/state";
import { EditorView, keymap, type Panel, runScopeHandlers } from "@codemirror/view";
import { foldCards, unfoldCards } from "../cards/card-actions.ts";
import { el, iconButton, wordButton } from "../look/dom.ts";

/** Words inside closed cards can't be shown, so cards are text while finding. */
export function findInNote(view: EditorView): void {
  if (!searchPanelOpen(view.state)) unfoldCards(view);
  openSearchPanel(view);
}

function findBar(view: EditorView): Panel {
  const ask = () => view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: words.value, replace: other.value, caseSensitive: sameCase.checked, wholeWord: whole.checked, regexp: pattern.checked })) });
  const field = (label: string, enter: (back: boolean) => void) =>
    el("input", {
      class: "find-field",
      placeholder: label,
      ariaLabel: label,
      oninput: ask,
      onkeydown: (event) => {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        enter(event.shiftKey);
      },
    });
  const tick = () => el("input", { type: "checkbox", class: "tick-box", onchange: ask });
  const words = field("Find", (back) => (back ? findPrevious : findNext)(view));
  const other = field("Replace with", () => replaceNext(view));
  const [sameCase, whole, pattern] = [tick(), tick(), tick()];
  // Opening it again puts the keys here.
  words.setAttribute("main-field", "true");
  const show = () => {
    const query = getSearchQuery(view.state);
    if (words.value !== query.search) words.value = query.search;
    if (other.value !== query.replace) other.value = query.replace;
    [sameCase.checked, whole.checked, pattern.checked] = [query.caseSensitive, query.wholeWord, query.regexp];
  };
  show();
  const small = { small: true };
  const middle = (keys: string) => ({ keys, size: "middle" as const });
  const rows = [
    [words, iconButton("previous", "Previous", () => findPrevious(view), middle("Mod-Shift-g")), iconButton("next", "Next", () => findNext(view), middle("Mod-g")), wordButton("Select all", () => selectMatches(view), small), iconButton("close", "Close", () => closeSearchPanel(view), middle("Escape"))],
    view.state.readOnly ? [] : [other, wordButton("Replace", () => replaceNext(view), small), wordButton("Replace all", () => replaceAll(view), small)],
    [el("label", {}, sameCase, "Match case"), el("label", {}, whole, "Whole words"), el("label", {}, pattern, "Regular expression")],
  ];
  const dom = el("div", { class: "find-bar", role: "search", onkeydown: (event) => { if (runScopeHandlers(view, event, "search-panel")) event.preventDefault(); } }, ...rows.filter((row) => row.length).map((row) => el("div", {}, ...row)));
  return { dom, top: true, mount: () => words.select(), update: ({ transactions }) => transactions.some(({ effects }) => effects.some((effect) => effect.is(setSearchQuery))) && show() };
}

export const find: Extension = [
  search({ top: true, createPanel: findBar }),
  EditorView.updateListener.of(({ startState, state, view }) => {
    if (searchPanelOpen(startState) && !searchPanelOpen(state)) queueMicrotask(() => foldCards(view));
  }),
  keymap.of(searchKeymap.filter(({ key }) => key !== "Mod-d")),
];
