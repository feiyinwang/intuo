import type { Meta, StoryObj } from "@storybook/html-vite";
import { CARDS } from "../../tools/storybook/engine.ts";
import { rules } from "../../tools/storybook/parts.ts";
import { el } from "../look/dom.ts";
import { openPage } from "../page/page.ts";

type Args = { words: string; still: boolean; target: boolean };

export default {
  title: "Components/Card",
  parameters: rules("card"),
  args: { words: "Ideas arrive between two places", still: false, target: false },
  render: ({ words, still, target }) => {
    const frame = el("div", { class: `card-frame${still ? " still" : ""}` }, words);
    frame.style.cssText = "width: 220px; padding: 20px; font: 600 16px/22px var(--text-font);";
    return el("div", { class: target ? "aimed" : "" }, frame);
  },
} satisfies Meta<Args>;

export const Playground: StoryObj<Args> = {};
export const LyingStill: StoryObj<Args> = { args: { still: true } };
export const ACardLandsHere: StoryObj<Args> = { args: { target: true } };
/** A slip, a few lines, a very long title and a thick stack, as a note shows them. */
export const OnAPage: StoryObj<Args> = {
  parameters: { layout: "fullscreen", controls: { disable: true }, docs: { story: { inline: true, height: "760px" } } },
  loaders: [async () => ({ page: await openPage(CARDS) })],
  render: (_args, { loaded }) => el("div", { class: "s-page" }, loaded.page.dom),
};
