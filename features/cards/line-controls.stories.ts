import type { Meta, StoryObj } from "@storybook/html-vite";
import { TO_DOS } from "../../tools/storybook/engine.ts";
import { rules } from "../../tools/storybook/parts.ts";
import { el } from "../look/dom.ts";
import { openPage } from "../page/page.ts";

/** The line with these words, and how far it goes: the square, its menu by the pointer, or by a click. */
type Args = { line: string; shows: "square" | "menu" | "menu with the keys" };
const LINES = ["Weekend trip", "Call the campsite", "Book the train", "Leave before nine", "Bring a map"];
/** The card is still opening, and that puts the square away. */
const OPENING = 400;

export default {
  title: "Components/Line menu",
  parameters: { ...rules("lineMenu"), layout: "fullscreen", docs: { ...rules("lineMenu").docs, story: { inline: false, height: "620px" } } },
  argTypes: { line: { control: "select", options: LINES }, shows: { control: "inline-radio", options: ["square", "menu", "menu with the keys"] } },
  args: { line: "Book the train", shows: "menu" },
  loaders: [async () => ({ page: await openPage(TO_DOS) })],
  render: (_args, { loaded }) => el("div", { class: "s-page" }, loaded.page.dom),
  play: async ({ canvasElement, userEvent, args }) => {
    await userEvent.click(canvasElement.querySelector(".card")!);
    await new Promise((resolve) => setTimeout(resolve, OPENING));
    const line = [...canvasElement.querySelectorAll(".stage:not(.behind) .cm-line")].find(({ textContent }) => textContent.includes(args.line))!;
    const { left, top, height } = line.getBoundingClientRect();
    line.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: left + 100, clientY: top + height / 2 }));
    const square = canvasElement.querySelector(".stage:not(.behind) .line-chip")!;
    if (args.shows === "menu") await userEvent.hover(square);
    if (args.shows === "menu with the keys") await userEvent.click(square);
  },
} satisfies Meta<Args>;

export const Playground: StoryObj<Args> = {};
export const TheSquare: StoryObj<Args> = { args: { shows: "square" } };
export const OfABullet: StoryObj<Args> = { args: { line: "Bring a map" } };
export const OfPlainText: StoryObj<Args> = { args: { line: "Leave before nine" } };
/** It can't be moved or doubled, since it is the card. */
export const OfTheTitle: StoryObj<Args> = { args: { line: "Weekend trip" } };
export const WithTheKeys: StoryObj<Args> = { args: { shows: "menu with the keys" } };
