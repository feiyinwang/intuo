import type { Meta, StoryObj } from "@storybook/html-vite";
import { rules } from "../../tools/storybook/parts.ts";
import { choices } from "./choices.ts";

type Args = { names: string[]; words: string[]; picked: number; off: number | null };

/** It takes what is clicked, as a window would. */
function shown({ names, words, picked, off }: Args): HTMLElement {
  const group = choices("What to share", names.map((name, at) => ({ name, on: at === picked, off: at === off, ...(words[at] && { words: words[at] }), pick: () => group.replaceWith(shown({ names, words, picked: at, off })) })));
  group.style.width = "320px";
  return group;
}

export default {
  title: "Components/Choices",
  parameters: rules("choices"),
  args: { names: ["The whole card", "Only a part"], words: [], picked: 0, off: null },
  render: shown,
} satisfies Meta<Args>;

export const Playground: StoryObj<Args> = {};
export const WithWords: StoryObj<Args> = { args: { names: ["Share everything", "Show only the titles", "Hide the titles"], words: ["Readers can open every card.", "Readers can ask to see a card.", "Readers see only the article."], picked: 1 } };
export const OneIsOff: StoryObj<Args> = { args: { picked: 1, off: 0 } };
