import type { Meta, StoryObj } from "@storybook/html-vite";
import { PICTURES } from "../../tools/storybook/engine.ts";
import { aPage, part } from "../../tools/storybook/parts.ts";

export default { title: "Features/Pictures", ...aPage(PICTURES, "900px") } satisfies Meta;

/** In the text, on a card, in the writing box, and one whose file is gone. */
export const EveryPlace: StoryObj = {};
export const OverTheWindow: StoryObj = { play: async ({ canvasElement }) => (await part(() => canvasElement.querySelector<HTMLElement>(".stage .picture"))).click() };
