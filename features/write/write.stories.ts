import type { Meta, StoryObj } from "@storybook/html-vite";
import { WORDS } from "../../tools/storybook/engine.ts";
import { aPage } from "../../tools/storybook/parts.ts";
import { unfoldCards } from "../cards/card-actions.ts";

export default { title: "Features/Words of a note", ...aPage(WORDS, "900px") } satisfies Meta;

/** Titles, text, a quote, to-dos, numbers, code and a link, with the cards shown as text. */
export const EveryKindOfLine: StoryObj = { play: async ({ loaded }) => void unfoldCards(loaded.page.view) };
