import type { Meta, StoryObj } from "@storybook/html-vite";
import { WALKING } from "../../tools/storybook/engine.ts";
import { aPage, part } from "../../tools/storybook/parts.ts";
import { findInNote } from "./find.ts";

export default { title: "Features/Find in a note" } satisfies Meta;

export const SomeFound: StoryObj = {
  ...aPage(WALKING),
  play: async ({ loaded, canvasElement, userEvent }) => {
    findInNote(loaded.page.view);
    await userEvent.type(await part(() => canvasElement.querySelector<HTMLInputElement>('.cm-search [name="search"]')), "walk");
  },
};
