import type { Meta, StoryObj } from "@storybook/html-vite";
import { nothing, rows, rules } from "../../tools/storybook/parts.ts";
import { type Icon, ICONS, wordButton } from "./dom.ts";

type Args = { words: string; look: "main" | "quiet" | "plain"; small: boolean; icon: Icon | undefined; disabled: boolean };
const LOOKS = ["main", "quiet", "plain"] as const;

export default {
  title: "Components/Button with words",
  parameters: rules("wordButton"),
  argTypes: { look: { control: "inline-radio", options: LOOKS }, icon: { control: "select", options: [undefined, ...Object.keys(ICONS)] } },
  args: { words: "Make a card", look: "main", small: false, icon: undefined, disabled: false },
  render: ({ words, look, small, icon, disabled }) => Object.assign(wordButton(words, nothing, { look, small, ...(icon && { icon }) }), { disabled }),
} satisfies Meta<Args>;

export const Playground: StoryObj<Args> = {};
export const Looks: StoryObj<Args> = {
  render: () => rows(Object.fromEntries(LOOKS.map((look) => [look, [wordButton("Save picture", nothing, { look }), wordButton("Save", nothing, { look, small: true }), Object.assign(wordButton("Off", nothing, { look }), { disabled: true })]]))),
};
export const WithIcon: StoryObj<Args> = { args: { words: "Map", look: "quiet", icon: "levels" } };
/** No label is longer than this. */
export const Longest: StoryObj<Args> = { args: { words: "Open the folder of this note", look: "quiet" } };
