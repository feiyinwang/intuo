import type { EditorView } from "@codemirror/view";
import { cardsField } from "../../features/cards/folds.ts";
import { el, icon } from "../../features/look/dom.ts";
import { titleOf } from "../../features/page/title.ts";
import { cardsOf, firstOf, type Pile, pilesFor, Tray } from "./tray.ts";
import { pieces, stem as stemOf } from "./tree.ts";
import "./invite.css";

const trays = new WeakMap<Element, Tray>();

/** Takes away what lies under a card that is no longer open. */
export function endInvite(stage: Element): void {
  stage.querySelector(".map-invite")?.remove();
  trays.get(stage)?.close();
  trays.delete(stage);
}

/** The page of an open card was written in. */
export const written = (stage: Element) => trays.get(stage)?.written();

/** Under an open card: one sentence from another note that shares a rarer word with it, and how many more there are. A click lays them out right there. */
export async function invite(view: EditorView, path: string, toMap: (line: number) => void): Promise<void> {
  const card = view.state.field(cardsField).open;
  if (!card || view.state.readOnly) return;
  const { doc } = view.state;
  let piles = await pilesFor(doc.toJSON(), doc.lineAt(card.from).number - 1, path);
  const now = view.state.field(cardsField);
  const stage = view.dom.parentElement;
  if (!piles.length || !stage || now.alone || now.open?.from !== card.from) return;
  endInvite(stage);
  const pill = el("button", { class: "map-invite", ariaExpanded: "false" });
  const say = () => {
    const first = firstOf(piles);
    const more = cardsOf(piles).length - 1;
    const stems = new Set(piles.map(({ stem }) => stem));
    const said = pieces(first.title || first.words).map((part) => (stems.has(stemOf(part.toLowerCase())) ? el("b", {}, part) : part));
    const open = trays.has(stage);
    pill.ariaExpanded = `${open}`;
    pill.classList.toggle("opened", open);
    if (open) pill.replaceChildren(icon("levels"), el("span", {}, "Put them away"));
    else pill.replaceChildren(icon("levels"), el("span", { class: "invite-words" }, ...said), el("span", { class: "invite-more" }, more ? `${more} more` : titleOf(first.note.path)));
  };
  const line = () => view.state.doc.lineAt(view.state.field(cardsField).open!.from).number - 1;
  const renew = (next: Pile[]) => {
    piles = next;
    // It comes back when a step is taken back.
    pill.style.display = piles.length ? "" : "none";
    if (piles.length) say();
  };
  pill.onclick = () => {
    const tray = trays.get(stage);
    tray?.close();
    if (tray) trays.delete(stage);
    else trays.set(stage, new Tray(view, path, piles, { map: () => toMap(line()), piles: renew, away: () => (pill.click(), pill.focus()) }));
    say();
  };
  say();
  stage.append(pill);
}
