import type { Meta, StoryObj } from "@storybook/html-vite";
import { rows, rules } from "../../tools/storybook/parts.ts";
import { type Choice, choiceTabs } from "./choice-tabs.ts";

type Args = { choice: Choice; lean: number };
const tabs = ({ choice, lean }: Args) => {
  const { dom, show } = choiceTabs();
  dom.style.position = "relative";
  show(choice, lean);
  return dom;
};

export default {
  title: "Components/Choice tabs",
  parameters: rules("choiceTabs"),
  argTypes: { choice: { control: "inline-radio", options: ["into", "combine"] }, lean: { control: { type: "range", min: -14, max: 14 } } },
  args: { choice: "into", lean: 0 },
  render: tabs,
} satisfies Meta<Args>;

export const Playground: StoryObj<Args> = {};
export const Both: StoryObj<Args> = { render: () => rows({ "Drop in": [tabs({ choice: "into", lean: 0 }), tabs({ choice: "into", lean: 12 })], Combine: [tabs({ choice: "combine", lean: 0 }), tabs({ choice: "combine", lean: -12 })] }) };
