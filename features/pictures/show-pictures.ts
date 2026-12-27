import { type EditorState, type Range } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { el } from "../look/dom.ts";
import { rawBlockAt } from "../write/raw-blocks.ts";
import { addressOf, notePath, picturesIn } from "./picture.ts";

/** Sizes seen before, so the text under a picture doesn't jump the next time. */
const sizes = new Map<string, { width: number; height: number }>();

class Shown extends WidgetType {
  readonly address: string;
  readonly source: string;
  constructor(address: string, source: string) {
    super();
    this.address = address;
    this.source = source;
  }
  override eq(other: Shown): boolean {
    return other.address === this.address;
  }
  toDOM(view: EditorView): HTMLElement {
    const image = el("img", { class: "picture", src: this.address, alt: this.source, decoding: "async", ...sizes.get(this.address) });
    image.onload = () => {
      sizes.set(this.address, { width: image.naturalWidth, height: image.naturalHeight });
      view.requestMeasure();
    };
    image.onerror = () => image.replaceWith(el("span", { class: "no-picture" }, `Picture not found: ${this.source}`));
    image.onclick = () => showLarge(image.src, this.source);
    return el("span", { class: "picture-holder" }, image);
  }
  override ignoreEvent(event: Event): boolean {
    return event.type !== "dragstart";
  }
}

/** One picture over the whole window. Any click or Escape closes it. */
function showLarge(address: string, source: string): void {
  const dialog = el("dialog", { class: "large-picture", ariaLabel: source, onclick: () => dialog.close(), onclose: () => dialog.remove() }, el("img", { src: address, alt: source }));
  document.body.append(dialog);
  dialog.showModal();
}

function touches(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

function shown(view: EditorView): DecorationSet {
  const { state } = view;
  const note = state.facet(notePath);
  const found: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    for (let at = from; at <= to; ) {
      const line = state.doc.lineAt(at);
      at = line.to + 1;
      const pictures = picturesIn(line.text);
      if (!pictures.length || rawBlockAt(state, line.from)) continue;
      for (const { from, to, source } of pictures) {
        const [start, end] = [line.from + from, line.from + to];
        const widget = new Shown(addressOf(note, source), source);
        if (view.hasFocus && touches(state, start, end)) found.push(Decoration.widget({ widget, side: 1 }).range(end));
        else found.push(Decoration.replace({ widget }).range(start, end));
      }
    }
  }
  return Decoration.set(found, true);
}

/** Pictures stand where the text names them. With the cursor there, the text shows above. */
export const showPictures = ViewPlugin.fromClass(
  class {
    shown: DecorationSet;
    constructor(view: EditorView) {
      this.shown = shown(view);
    }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged) this.shown = shown(update.view);
    }
  },
  { decorations: (plugin) => plugin.shown },
);
