import type { Line, Range } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { inline } from "./inline.ts";
import { itemTitle, listLine } from "./list-line.ts";
import { insetAt, placeId, tailOf } from "./place-id.ts";
import { rawBlockAt, rawBlocks } from "./raw-blocks.ts";

const styles = {
  strong: Decoration.mark({ class: "strong" }),
  emphasis: Decoration.mark({ class: "emphasis" }),
  struck: Decoration.mark({ class: "struck" }),
  code: Decoration.mark({ class: "code" }),
  wiki: Decoration.mark({ class: "wiki" }),
  embed: Decoration.mark({ class: "embed" }),
  link: Decoration.mark({ class: "web-link" }),
  image: Decoration.mark({ class: "embed" }),
  url: Decoration.mark({ class: "url" }),
};
const headings = [1, 2, 3, 4, 5, 6].map((level) => Decoration.line({ class: `h${level}` }));
const titles = [1, 2, 3, 4, 5, 6].map((level) => Decoration.line({ class: `item-title title-${level}` }));
const quote = Decoration.line({ class: "quote" });
const raw = { code: Decoration.line({ class: "code-line" }), properties: Decoration.line({ class: "properties" }) };
const hide = Decoration.replace({});

class Marker extends WidgetType {
  readonly text: string;
  constructor(text: string) {
    super();
    this.text = text;
  }
  override eq(other: Marker): boolean {
    return other.text === this.text;
  }
  toDOM(): HTMLElement {
    const marker = document.createElement("span");
    marker.className = this.text === "•" ? "marker bullet" : "marker";
    marker.textContent = this.text;
    return marker;
  }
}

/** The box of a to-do, to tick and to clear. `line` says where its line starts. */
export function tickBox(view: EditorView, done: boolean, line: () => number): HTMLInputElement {
  const box = document.createElement("input");
  box.type = "checkbox";
  box.className = "tick-box";
  box.checked = done;
  box.ariaLabel = "Done";
  box.disabled = view.state.readOnly;
  box.onmousedown = (event) => event.preventDefault();
  box.onclick = (event) => event.stopPropagation();
  box.onchange = () => {
    const { from, text } = view.state.doc.lineAt(line());
    const at = from + text.indexOf("[") + 1;
    view.dispatch({ changes: { from: at, to: at + 1, insert: done ? " " : "x" }, userEvent: "input" });
  };
  return box;
}

class Checkbox extends WidgetType {
  readonly done: boolean;
  constructor(done: boolean) {
    super();
    this.done = done;
  }
  override eq(other: Checkbox): boolean {
    return other.done === this.done;
  }
  toDOM(view: EditorView): HTMLElement {
    const marker = document.createElement("span");
    marker.className = "marker";
    marker.append(tickBox(view, this.done, () => view.posAtDOM(marker)));
    return marker;
  }
}

const bullet = Decoration.replace({ widget: new Marker("•") });
const checked = Decoration.replace({ widget: new Checkbox(true) });
const unchecked = Decoration.replace({ widget: new Checkbox(false) });
const itemLines = new Map<string, Decoration>();

function itemLine(depth: number, done: boolean): Decoration {
  const key = `${depth} ${done}`;
  let line = itemLines.get(key);
  if (!line) {
    line = Decoration.line({ class: `item${depth ? " deeper" : ""}${done ? " done" : ""}`, attributes: { style: `--depth:${depth}` } });
    itemLines.set(key, line);
  }
  return line;
}

/** How the marker of an item looks: a bullet, its number or a box to tick. */
export function markerOf(marker: string, task: string): Decoration {
  if (task) return task === "x" ? checked : unchecked;
  return /\d/.test(marker) ? Decoration.replace({ widget: new Marker(marker) }) : bullet;
}

/** Whether the cursor is in there, so the marks have to show. */
function touches(view: EditorView, from: number, to: number): boolean {
  return view.hasFocus && view.state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

/** Whether the cursor is behind the words, as while a name is being typed. */
function cursorBehind(view: EditorView, words: number, end: number): boolean {
  const { empty, head } = view.state.selection.main;
  return view.hasFocus && empty && head > words && head <= end;
}

type Look = { all: DecorationSet; markers: DecorationSet };

const HEADING = /^(#{1,6})(?: +|$)/;
const QUOTE = /^> ?/;

function look(view: EditorView): Look {
  const { state } = view;
  const all: Range<Decoration>[] = [];
  const markers: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    for (let at = from; at <= to; ) {
      const line = state.doc.lineAt(at);
      at = line.to + 1;
      const block = rawBlockAt(state, line.from);
      if (block) {
        all.push(raw[block.kind].range(line.from));
        continue;
      }
      const start = lineLook(view, line, all, markers);
      const own = tailOf(line.text);
      const end = line.from + (own?.from ?? line.length);
      if (own && !(placeId(line.text)?.from === own.from && cursorBehind(view, end, line.to))) all.push(hide.range(end, line.to));
      for (const span of inline(line.text.slice(start, own?.from))) {
        const spanFrom = line.from + start + span.from;
        const spanTo = line.from + start + span.to;
        all.push(styles[span.kind].range(spanFrom, spanTo));
        if (span.kind === "embed" || span.kind === "image" || touches(view, spanFrom, spanTo)) continue;
        for (const [a, b] of span.marks) all.push(hide.range(line.from + start + a, line.from + start + b));
      }
    }
  }
  return { all: Decoration.set(all, true), markers: Decoration.set(markers, true) };
}

/** Dresses the line itself. Returns where its words start. */
function lineLook(view: EditorView, line: Line, all: Range<Decoration>[], markers: Range<Decoration>[]): number {
  const item = listLine(line.text);
  if (item && item.start > item.indent.length + item.marker.length) {
    // The space stays: without a letter in the line, a browser puts the next one elsewhere.
    all.push(itemLine(item.depth, item.task === "x").range(line.from), markerOf(item.marker, item.task).range(line.from, line.from + item.start - 1));
    markers.push(hide.range(line.from, line.from + item.start));
    const title = itemTitle(line.text);
    if (!title) return item.start;
    all.push(titles[title.level - 1]!.range(line.from));
    if (!touches(view, line.from, line.to)) all.push(hide.range(line.from + item.start, line.from + title.start));
    return title.start;
  }
  const heading = HEADING.exec(line.text);
  if (heading) {
    all.push(headings[heading[1]!.length - 1]!.range(line.from));
    if (!touches(view, line.from, line.to)) all.push(hide.range(line.from, line.from + heading[0].length));
    return heading[0].length;
  }
  // Words that go on under an item stand where its words do, not where the spaces in the file put them.
  const inset = insetAt(view.state, line);
  if (inset) {
    all.push(hide.range(line.from, line.from + inset));
    markers.push(hide.range(line.from, line.from + inset));
    return inset;
  }
  const quoted = QUOTE.exec(line.text)?.[0].length ?? 0;
  if (quoted) {
    all.push(quote.range(line.from));
    if (!touches(view, line.from, line.to)) all.push(hide.range(line.from, line.from + quoted));
  }
  return quoted;
}

/** Shows markdown as it reads. Only looks at the part on the screen. */
const plugin = ViewPlugin.fromClass(
  class {
    look: Look;
    constructor(view: EditorView) {
      this.look = look(view);
    }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged) this.look = look(update.view);
    }
  },
  {
    decorations: (shown) => shown.look.all,
    provide: (own) => EditorView.atomicRanges.of((view) => view.plugin(own)?.look.markers ?? Decoration.none),
  },
);

export const liveLook = [rawBlocks, plugin];
