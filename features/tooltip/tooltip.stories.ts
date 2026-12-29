import type { Meta, StoryObj } from "@storybook/html-vite";
import { nothing, rules } from "../../tools/storybook/parts.ts";
import { withTip, wordButton } from "../look/dom.ts";

type Args = { words: string; keys: string };

export default {
  title: "Components/Tooltip",
  parameters: rules("tooltip"),
  args: { words: "Show or hide the sidebar", keys: "Mod-[" },
  render: ({ words, keys }) => withTip(wordButton("Rest here", nothing), words, keys),
  play: ({ canvasElement }) => canvasElement.querySelector("button")!.focus({ focusVisible: true } as FocusOptions),
} satisfies Meta<Args>;

export const WithKeys: StoryObj<Args> = {};
export const OnlyWords: StoryObj<Args> = { args: { words: "Share card", keys: "" } };
