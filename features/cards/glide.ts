import type { TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { comeFrom } from "../look/motion.ts";

const shown = (view: EditorView) =>
  [...view.contentDOM.querySelectorAll<HTMLElement>(".card")].map((card) => ({
    card,
    from: view.posAtDOM(card.closest(".card-row")!) + Number(card.dataset.at),
    words: card.textContent,
  }));

/** Changes the note, and lets the cards slide from their old places to the new ones. */
export function glide(view: EditorView, change: TransactionSpec): void {
  const before = shown(view).map((one) => ({ ...one, place: one.card.getBoundingClientRect() }));
  const transaction = view.state.update(change);
  view.dispatch(transaction);
  for (const { card, from, words } of shown(view)) {
    const same = before.find((one) => one.words === words) ?? before.find((one) => transaction.changes.mapPos(one.from, 1) === from);
    if (!same) continue;
    before.splice(before.indexOf(same), 1);
    comeFrom(card, same.place);
  }
}
