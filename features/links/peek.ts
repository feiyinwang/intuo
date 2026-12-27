import { type EditorView, hoverTooltip } from "@codemirror/view";
import { engine } from "../engine-link/link.ts";
import { el } from "../look/dom.ts";
import { plainWords } from "../write/plain-words.ts";
import { linkAt } from "./link-at.ts";

const AFTER = 350;

/** A page as a small card: its name and its first lines. */
export async function pageCard(link: string): Promise<HTMLElement[]> {
  const page = await engine("peek", { link });
  const lines = page?.text ? page.text.split("\n").map((line) => el("p", /^\s/.test(line) ? { class: "deeper" } : {}, plainWords(line))) : [el("p", { class: "deeper" }, "Nothing in it yet. Click to write.")];
  const count = page?.linked ? `${page.linked} ${page.linked === 1 ? "note links" : "notes link"} here` : "";
  return [el("div", { class: "peek-title" }, link.replace(/#\^.*/, "")), ...lines, el("div", { class: "peek-count" }, count)];
}

/** Shows a page while the pointer rests on its link. */
export const peek = hoverTooltip(
  async (view: EditorView, at) => {
    const link = linkAt(view.state, at);
    if (link?.kind !== "wiki" || link.target.startsWith("#")) return null;
    const dom = el("div", { class: "popup peek" }, ...(await pageCard(link.target)));
    return { pos: link.from, end: link.to, above: false, create: () => ({ dom }) };
  },
  { hoverTime: AFTER, hideOnChange: true },
);
