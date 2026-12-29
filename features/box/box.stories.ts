import type { Meta, StoryObj } from "@storybook/html-vite";
import { CARDS, WALKING } from "../../tools/storybook/engine.ts";
import { el } from "../look/dom.ts";
import { openPage } from "../page/page.ts";

export default { title: "Features/Writing box", parameters: { docs: { story: { height: "200px" } } } } satisfies Meta;

/** The box of a page by itself. What is sent goes to a page that is not shown. */
const box = (path: string): StoryObj => ({
  loaders: [async () => ({ page: await openPage(path) })],
  render: (_args, { loaded }) => {
    const dom = el("div", { class: "s-page" }, loaded.page.dom.querySelector(":scope > .box")!);
    dom.style.height = "160px";
    return dom;
  },
});
export const Empty = box(WALKING);
export const WordsThatWait = box(CARDS);
