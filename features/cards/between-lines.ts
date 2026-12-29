import { type EditorView, ViewPlugin } from "@codemirror/view";
import { iconButton } from "../look/dom.ts";
import { listLine } from "../write/list-line.ts";
import { addLine } from "./card-actions.ts";
import { cardsField } from "./folds.ts";

const NEAR = 9;
const SIZE = 28;

/** The small plus on the edge between two lines of the open card. */
export const betweenLines = ViewPlugin.fromClass(
  class {
    readonly view: EditorView;
    private after = -1;
    readonly button = iconButton("add", "Add a line here", () => this.add(), { main: true });

    constructor(view: EditorView) {
      this.view = view;
      this.button.classList.add("between-lines");
      this.button.hidden = true;
      this.button.onmousedown = (event) => event.preventDefault();
      view.scrollDOM.append(this.button);
    }

    update(): void {
      this.button.hidden = true;
    }

    destroy(): void {
      this.button.remove();
    }

    follow(event: MouseEvent): void {
      if (event.target instanceof Node && this.button.contains(event.target)) return;
      const line = event.target instanceof Element ? event.target.closest<HTMLElement>(".cm-line.open-card") : null;
      const { open } = this.view.state.field(cardsField);
      this.button.hidden = true;
      if (!line || !open || this.view.state.readOnly) return;
      const box = line.getBoundingClientRect();
      const below = box.bottom - event.clientY < NEAR;
      const above = event.clientY - box.top < NEAR && !line.classList.contains("open-card-first");
      if (!below && !above) return;
      const at = this.view.state.doc.lineAt(this.view.posAtDOM(line));
      this.after = below ? at.number : at.number - 1;
      const area = this.view.scrollDOM.getBoundingClientRect();
      const words = Number.parseFloat(getComputedStyle(line).paddingInlineStart) || 0;
      this.button.style.left = `${box.left - area.left + Math.max(words - SIZE - 34, -8)}px`;
      this.button.style.top = `${(below ? box.bottom : box.top) - area.top + this.view.scrollDOM.scrollTop - SIZE / 2}px`;
      this.button.hidden = false;
    }

    private add(): void {
      const { doc } = this.view.state;
      const above = doc.line(this.after);
      const below = this.after < doc.lines ? listLine(doc.line(this.after + 1).text) : null;
      const item = listLine(above.text);
      const indent = below && item && below.depth > item.depth ? below.indent : (item?.indent ?? "");
      addLine(this.view, above.to, indent);
    }
  },
  {
    eventObservers: {
      mousemove(event) {
        this.follow(event);
      },
    },
  },
);
