import type { Meta, StoryObj } from "@storybook/html-vite";
import { TO_DOS } from "../../tools/storybook/engine.ts";
import { rules } from "../../tools/storybook/parts.ts";
import { el, wordButton } from "./dom.ts";
import { openPage } from "../page/page.ts";
import { popup } from "./popup.ts";

type Args = { rows: string[] };
const open = (button: HTMLElement, { rows }: Args) =>
  popup(button.getBoundingClientRect(), rows.map((words, index) => el("div", { class: "picker-row", role: "option", ariaSelected: `${index === 0}` }, el("span", { class: "picker-title" }, words))), "link-menu");

export default {
  title: "Components/Menu",
  parameters: rules("menu"),
  args: { rows: ["Walking and thinking", "Attention is a budget", "Tomorrow"] },
  render: (args) => {
    const button = wordButton("Open the menu", () => open(button, args));
    return button;
  },
  play: ({ canvasElement, args }) => void open(canvasElement.querySelector("button")!, args),
} satisfies Meta<Args>;

export const Links: StoryObj<Args> = {};
export const LongNames: StoryObj<Args> = { args: { rows: ["A quiet index of everything I still want to read about cities, rivers and the people beside them", "Short"] } };
/** The square beside a line of an open card, and what it opens. */
export const OfALine: StoryObj<Args> = {
  parameters: { layout: "fullscreen", controls: { disable: true }, docs: { story: { inline: false, height: "620px" } } },
  loaders: [async () => ({ page: await openPage(TO_DOS) })],
  render: (_args, { loaded }) => el("div", { class: "s-page" }, loaded.page.dom),
  play: async ({ canvasElement, userEvent }) => {
    await userEvent.click(canvasElement.querySelector(".card")!);
    // The card is still opening, and that puts the square away.
    await new Promise((resolve) => setTimeout(resolve, 400));
    const line = [...canvasElement.querySelectorAll(".stage:not(.behind) .cm-line")].find((line) => line.textContent.includes("Book"))!;
    const { left, top, height } = line.getBoundingClientRect();
    line.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: left + 100, clientY: top + height / 2 }));
    await userEvent.click(canvasElement.querySelector(".stage:not(.behind) .line-chip")!);
  },
};
