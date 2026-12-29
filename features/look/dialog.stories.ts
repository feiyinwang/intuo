import type { Meta, StoryObj } from "@storybook/html-vite";
import { rules } from "../../tools/storybook/parts.ts";
import { openDialog } from "./dialog.ts";
import { el, wordButton } from "./dom.ts";

type Args = { title: string; words: string };
const open = ({ title, words }: Args) => openDialog(title, "", el("h2", {}, title), el("p", {}, words));

export default {
  title: "Components/Dialog",
  parameters: rules("dialog"),
  args: { title: "Walking and thinking", words: "Most of what I call thinking happens away from the desk." },
  render: (args) => wordButton("Open it again", () => open(args)),
  play: ({ args }) => void open(args),
} satisfies Meta<Args>;

export const Playground: StoryObj<Args> = {};
export const LongWords: StoryObj<Args> = { args: { title: "A quiet index of everything I still want to read about cities, rivers and the people beside them", words: "Light in winter comes in low, so every object in the room gets a long shadow and a warm edge. ".repeat(24) } };
