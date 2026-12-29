import type { Meta, StoryObj } from "@storybook/html-vite";
import { rules } from "../../tools/storybook/parts.ts";
import { el, wordButton } from "./dom.ts";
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
