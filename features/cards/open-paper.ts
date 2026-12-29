import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { el, iconButton } from "../look/dom.ts";
import { appear, arrive, leave } from "../look/motion.ts";
import { cardShown, closeCard, deleteCard } from "./card-actions.ts";
import { share } from "./card-view.ts";
import { cardsField } from "./folds.ts";

/** Lays the open card over the note as a sheet of paper. The note stays put behind it, as a picture. */
export const openPaper = ViewPlugin.fromClass(
  class {
    readonly view: EditorView;
    private readonly paper = el("div", { class: "open-paper" }, el("div", { class: "sheet" }), el("div", { class: "sheet" }), el("div", { class: "card-front" }));
    private readonly tools: HTMLElement;
    private behind: HTMLElement | undefined;
    /** What was at the top of the page: a place in the text, and how far below the edge. */
    private top: { at: number; below: number } | undefined;

    constructor(view: EditorView) {
      this.view = view;
      this.tools = el("div", { class: "open-tools" }, iconButton("share", "Share card", () => this.open && share(view, this.open.from), { size: "middle" }), iconButton("remove", "Delete card", () => this.open && deleteCard(view, this.open.from), { size: "middle" }), iconButton("close", "Close", () => closeCard(view), { keys: "Escape", size: "middle" }));
      if (this.open) queueMicrotask(() => this.lay());
    }

    private get open() {
      return this.view.state.field(cardsField).open;
    }

    /** Runs before the page changes, so the note can still be copied as it was. */
    update(update: ViewUpdate): void {
      const [was, now] = [update.startState.field(cardsField), update.state.field(cardsField)];
      if (was.open && this.top) this.top.at = update.changes.mapPos(this.top.at);
      if (!was.open && now.open) {
        const place = cardShown(this.view, now.open.from)?.getBoundingClientRect();
        this.top = topOf(this.view);
        this.behind = pictureOf(this.view);
        if (this.top) this.top.at = update.changes.mapPos(this.top.at);
        queueMicrotask(() => this.lay(place));
      } else if (was.open && !now.open) {
        const place = was.alone ? undefined : this.paper.getBoundingClientRect();
        const { from } = was.open;
        queueMicrotask(() => this.lift(from, place));
      } else if (was.alone !== now.alone) queueMicrotask(() => this.fill(now.alone));
    }

    destroy(): void {
      this.behind?.remove();
    }

    private lay(place?: DOMRect): void {
      const stage = this.view.dom.parentElement;
      if (!stage || !this.open) return;
      if (this.behind) stage.before(this.behind);
      stage.classList.add("on-top");
      stage.prepend(this.paper);
      stage.append(this.tools);
      this.behind?.addEventListener("mousedown", (event) => (event.preventDefault(), closeCard(this.view)));
      this.fill(this.view.state.field(cardsField).alone);
      this.view.scrollDOM.scrollTop = 0;
      if (!place) return;
      arrive(this.paper, place);
      appear(this.view.scrollDOM, 80);
      const veil = this.behind?.querySelector(".veil");
      if (veil) appear(veil);
    }

    private lift(from: number, place?: DOMRect): void {
      if (this.open) return;
      const stage = this.view.dom.parentElement;
      this.behind?.remove();
      this.behind = undefined;
      stage?.classList.remove("on-top", "whole-page");
      this.paper.remove();
      this.tools.remove();
      const { top } = this;
      if (top) this.view.dispatch({ effects: EditorView.scrollIntoView(Math.min(top.at, this.view.state.doc.length), { y: "start", yMargin: top.below }) });
      else this.view.scrollDOM.scrollTop = 0;
      const card = place && cardShown(this.view, from)?.getBoundingClientRect();
      if (card) leave(el("div", { class: "card-front card-frame leaving" }), place, card);
    }

    private fill(whole: boolean): void {
      this.view.dom.parentElement?.classList.toggle("whole-page", whole);
      if (whole) appear(this.view.scrollDOM);
      this.view.requestMeasure();
    }
  },
);

function topOf(view: EditorView): { at: number; below: number } | undefined {
  if (!view.scrollDOM.scrollTop) return undefined;
  const edge = view.scrollDOM.getBoundingClientRect().top;
  const first = [...view.contentDOM.children].find((child) => child.getBoundingClientRect().bottom > edge);
  return first && { at: view.posAtDOM(first), below: first.getBoundingClientRect().top - edge };
}

/** What the note looks like now. Nothing in it can be used. */
function pictureOf(view: EditorView): HTMLElement {
  const copy = view.scrollDOM.cloneNode(true) as HTMLElement;
  for (const one of copy.querySelectorAll("[contenteditable], [tabindex], .cm-content")) {
    one.removeAttribute("contenteditable");
    one.removeAttribute("tabindex");
  }
  const { scrollTop } = view.scrollDOM;
  const behind = el("div", { class: "behind stage", ariaHidden: "true" }, el("div", { class: view.dom.className }, copy), el("div", { class: "veil" }));
  requestAnimationFrame(() => (copy.scrollTop = scrollTop));
  return behind;
}
