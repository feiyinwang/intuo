import type { Meta, StoryObj } from "@storybook/html-vite";
import { WRITTEN } from "../../tools/storybook/engine.ts";
import { aPage, part } from "../../tools/storybook/parts.ts";

/** Opens the card that was written from others. */
const button = async (page: HTMLElement) => {
  [...page.querySelectorAll<HTMLElement>(".card")].find((card) => card.textContent!.includes("before the meeting"))!.click();
  return part(() => page.querySelector<HTMLElement>(".stage:not(.behind) .sources-button"));
};

export default { title: "Features/Written from cards", ...aPage(WRITTEN) } satisfies Meta;

/** The cards wait behind a button, so that the text reads as one. */
export const Waiting: StoryObj = { play: async ({ canvasElement }) => void (await button(canvasElement)) };
export const Shown: StoryObj = { play: async ({ canvasElement }) => {
  const one = await button(canvasElement);
  if (one.ariaExpanded === "false") one.click();
} };
