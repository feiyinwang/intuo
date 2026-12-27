import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { inline, type Span } from "../write/inline.ts";
import { rawBlockAt } from "../write/raw-blocks.ts";

const LINKS = new Set(["wiki", "embed", "link", "url"]);

/** The link at a position, with its place in the note. */
export function linkAt(state: EditorState, at: number): Span | undefined {
  const line = state.doc.lineAt(at);
  if (rawBlockAt(state, line.from)) return undefined;
  const column = at - line.from;
  const span = inline(line.text).findLast((span) => LINKS.has(span.kind) && span.from <= column && column <= span.to);
  return span && { ...span, from: span.from + line.from, to: span.to + line.from };
}

/** The link under the pointer. */
export function linkUnder(view: EditorView, target: EventTarget | null): Span | undefined {
  const words = target instanceof Element && target.closest<HTMLElement>(".wiki, .embed, .web-link, .url");
  return words && view.contentDOM.contains(words) ? linkAt(view.state, view.posAtDOM(words, 0)) : undefined;
}
