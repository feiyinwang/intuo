import type { Meta, StoryObj } from "@storybook/html-vite";
import { WRITTEN } from "../../tools/storybook/engine.ts";
import { aPage, part } from "../../tools/storybook/parts.ts";

export default { title: "Features/Link chips", ...aPage(WRITTEN) } satisfies Meta;

export const InTheBox: StoryObj = {};
/** A click on the chip shows what the page says about itself. */
export const WithItsPreview: StoryObj = { play: async ({ canvasElement }) => (await part(() => canvasElement.querySelector<HTMLElement>(".link-chip"))).click() };
