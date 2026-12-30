import { type EditorState, type Extension, type Range, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { wordsOf } from "../cards/behind.ts";
import { cardEvents, closeCard, rewrite, showLine } from "../cards/card-actions.ts";
import { cardsField, linesOf } from "../cards/folds.ts";
import { type Behind, quotedIn, sourcesIn } from "../cards/tucked.ts";
import { openLink } from "../links/follow.ts";
import { el, wordButton } from "../look/dom.ts";
import { addressOf, notePath, picturesIn } from "../pictures/picture.ts";
import { linkLine } from "../write/link-line.ts";
import { withoutSource as withoutMark } from "../write/place-id.ts";
import { titleAndRest } from "../write/title-and-rest.ts";
import { withoutSource } from "./link-cards.ts";

/** The open card whose sources were asked for, in each editor. */
const asked = new WeakMap<EditorView, string>();

/** The cards that the open one was made from, in the place of the line that names them. Those that only gave their words wait behind a button, so that the text reads as one. */
class Sources extends WidgetType {
  readonly behind: Behind[];
  private readonly key: string;
  constructor(behind: Behind[]) {
    super();
    this.behind = behind;
    this.key = JSON.stringify(behind);
  }
  override eq(other: Sources): boolean {
    return other.key === this.key;
  }
  override get estimatedHeight(): number {
    return this.behind[0]!.quoted ? 44 : 130;
  }
  override ignoreEvent(): boolean {
    return true;
  }
  toDOM(view: EditorView): HTMLElement {
    // The editor doesn't hear keys from in here.
    const dom = el("div", { class: "sources", onkeydown: (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeCard(view);
      view.focus();
    } });
    const cards = () => this.behind.map((one, index) => this.card(view, dom, one, index));
    if (!this.behind[0]!.quoted) {
      dom.append(...cards());
      return dom;
    }
    const { open } = view.state.field(cardsField);
    const own = open ? view.state.doc.lineAt(open.from).text : "";
    const count = this.behind.length;
    const button = wordButton(`Written from ${count === 1 ? "1 card" : `${count} cards`}`, () => {
      if (asked.get(view) === own) asked.delete(view);
      else asked.set(view, own);
      show();
      view.requestMeasure();
    }, { look: "plain", small: true });
    button.classList.add("sources-button");
    const show = () => {
      const shown = asked.get(view) === own;
      button.ariaExpanded = `${shown}`;
      while (button.nextSibling) button.nextSibling.remove();
      if (shown) dom.append(...cards());
    };
    dom.append(button);
    show();
    return dom;
  }

  private card(view: EditorView, dom: HTMLElement, one: Behind, index: number): HTMLElement {
    const path = view.state.facet(notePath);
    const enter = () => (one.line === null ? void openLink({ kind: "wiki", target: one.target }, path) : showLine(view, one.line));
    const words = el("p", {}, one.text === "" ? "Not there any more" : "");
    const out = wordButton("Take out", (event) => (event.stopPropagation(), takeOut(view, view.posAtDOM(dom), index, one)), { look: "plain", small: true });
    const title = el("div", { class: "source-title" });
    const card = el(
      "div",
      { class: "source card-frame still pressable", tabIndex: 0, role: "button", onclick: enter, onkeydown: (event) => {
        if (event.target !== card || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        event.stopPropagation();
        enter();
      } },
      el("div", {}, title, words, ...(view.state.readOnly ? [] : [out])),
    );
    const call = (name: string) => {
      title.textContent = name;
      card.ariaLabel = `Open card: ${name}`;
      out.ariaLabel = `Take out ${name}`;
    };
    call(one.shown);
    void wordsOf(path, one).then((found) => {
      const { title: name, rest } = titleAndRest(found.text.split("\n").filter((line) => !linkLine(line)).join("\n"));
      if (one.quoted) call(name);
      words.textContent = found.text ? rest.slice(0, 2).join(" ").slice(0, 160) : "Not there any more";
      const picture = found.text.split("\n").flatMap(picturesIn)[0];
      if (!picture) return;
      const image = el("img", { src: addressOf(found.path, picture.source), alt: "", draggable: false });
      image.onerror = () => image.remove();
      card.prepend(image);
    }, () => {});
    return card;
  }
}

/** The card goes back to its place on the page. The one made from it stays. */
function takeOut(view: EditorView, at: number, index: number, { shown, quoted, target }: Behind): void {
  const { open } = view.state.field(cardsField);
  const { doc } = view.state;
  const lines = linesOf(doc);
  const inOpen = (line: number) => open !== null && doc.line(line + 1).from >= open.from && doc.line(line + 1).to <= open.to;
  // Its words may have been written on since, so they stay.
  const next = quoted ? lines.map((line, index) => (inOpen(index) ? withoutMark(line, target) : line)) : withoutSource(lines, doc.lineAt(at).number - 1, index);
  rewrite(view, next, open?.from ?? null);
  for (const { did } of view.state.facet(cardEvents)) did(quoted ? "Let go of the card. Its words stay." : `Took out ${shown}`);
}

function sourcesOf(state: EditorState): DecorationSet {
  const { open, folds } = state.field(cardsField);
  if (!open) return Decoration.none;
  const { doc } = state;
  const [first, last] = [doc.lineAt(open.from).number, doc.lineAt(open.to).number];
  const found: Range<Decoration>[] = [];
  let lines: string[] | undefined;
  for (let number = first; number <= last; number++) {
    const { from, to, text } = doc.line(number);
    if (!text.includes("[[") || linkLine(text) !== "From" || folds.some((fold) => fold.from <= from && to <= fold.to)) continue;
    lines ??= linesOf(doc);
    const behind = sourcesIn(lines, number - 1, number - 1).filter(({ quoted }) => !quoted);
    if (behind.length) found.push(Decoration.replace({ block: true, widget: new Sources(behind) }).range(from, to));
  }
  const quoted = doc.sliceString(open.from, open.to).includes("|↗]]") ? quotedIn(lines ?? linesOf(doc), first - 1, last - 1) : [];
  if (quoted.length) found.push(open.to < doc.length ? Decoration.widget({ block: true, side: -1, widget: new Sources(quoted) }).range(open.to + 1) : Decoration.widget({ block: true, side: 1, widget: new Sources(quoted) }).range(open.to));
  return Decoration.set(found, true);
}

/** Shows the cards that the open one was made from. */
export const sources: Extension = StateField.define<DecorationSet>({
  create: sourcesOf,
  update: (shown, transaction) => (transaction.docChanged || transaction.state.field(cardsField) !== transaction.startState.field(cardsField) ? sourcesOf(transaction.state) : shown),
  provide: (field) => [EditorView.decorations.from(field), EditorView.atomicRanges.of((view) => view.state.field(field).update({ filter: (from, to) => to > from }))],
});
