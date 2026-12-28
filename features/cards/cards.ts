import type { Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { betweenLines } from "./between-lines.ts";
import { cardEvents, leaveCard, toggleAlone } from "./card-actions.ts";
import { cardsField, undoFolds } from "./folds.ts";
import { insideOpenCard } from "./keep-inside.ts";
import { openPaper } from "./open-paper.ts";

const PINCH = 1.1;

/** A cursor inside a folded card would type where nobody sees it, so the keys go to the card or the box. */
const noHiddenCursor = EditorView.updateListener.of(({ view, transactions, selectionSet, focusChanged }) => {
  if (!(selectionSet || focusChanged) || !view.hasFocus) return;
  const { main } = view.state.selection;
  const fold = main.empty && view.state.field(cardsField).folds.find((fold) => fold.from <= main.head && main.head <= fold.to);
  if (!fold) return;
  const clicked = transactions.some((one) => one.isUserEvent("select.pointer"));
  queueMicrotask(() => {
    const shown = clicked ? null : view.domAtPos(fold.from).node;
    const near = shown instanceof HTMLElement ? shown.querySelector<HTMLElement>(".card") : null;
    if (near) near.focus();
    else for (const { below } of view.state.facet(cardEvents)) below();
  });
});

let pinch = 1;
const pinching = EditorView.domEventHandlers({
  wheel(event, view) {
    if (!event.ctrlKey || !event.deltaY) return false;
    event.preventDefault();
    toggleAlone(view, event.deltaY < 0);
    return true;
  },
  gesturechange(event: Event) {
    event.preventDefault();
    pinch = (event as Event & { scale: number }).scale;
    return true;
  },
  gestureend(_event: Event, view: EditorView) {
    if (pinch > PINCH) toggleAlone(view, true);
    else if (pinch < 1 / PINCH) toggleAlone(view, false);
    pinch = 1;
    return true;
  },
} as Parameters<typeof EditorView.domEventHandlers>[0]);

export const cards: Extension = [cardsField, undoFolds, insideOpenCard, noHiddenCursor, openPaper, betweenLines, pinching, keymap.of([{ key: "Escape", run: leaveCard }])];
