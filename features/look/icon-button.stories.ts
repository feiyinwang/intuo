import type { Meta, StoryObj } from "@storybook/html-vite";
import { nothing, rows, rules } from "../../tools/storybook/parts.ts";
import { type Icon, iconButton, ICONS } from "./dom.ts";

type Args = { icon: Icon; label: string; size: "small" | "middle" | "large" | "roomy"; main: boolean; keys: string; disabled: boolean };

export default {
  title: "Components/Icon button",
  parameters: rules("iconButton"),
  argTypes: { icon: { control: "select", options: Object.keys(ICONS) }, size: { control: "inline-radio", options: ["small", "middle", "large", "roomy"] } },
  args: { icon: "search", label: "Search", size: "small", main: false, keys: "Mod-o", disabled: false },
  render: ({ icon, label, disabled, ...look }) => Object.assign(iconButton(icon, label, nothing, look), { disabled }),
} satisfies Meta<Args>;

export const Playground: StoryObj<Args> = {};
export const Sizes: StoryObj<Args> = {
  render: () => rows({ small: [iconButton("search", "Search", nothing)], middle: [iconButton("share", "Share card", nothing, { size: "middle" })], large: [iconButton("add", "Add pictures", nothing, { size: "large" })], "roomy, large on a phone": [iconButton("sidebar", "Sidebar", nothing, { size: "roomy" })] }),
};
export const Main: StoryObj<Args> = { args: { icon: "send", label: "Send", size: "large", main: true, keys: "Mod-Enter" } };
export const Off: StoryObj<Args> = {
  render: () => rows({ usual: [Object.assign(iconButton("back", "Back", nothing), { disabled: true })], main: [Object.assign(iconButton("send", "Send", nothing, { size: "large", main: true }), { disabled: true })] }),
};
