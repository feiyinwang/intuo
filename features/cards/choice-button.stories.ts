import type { Meta, StoryObj } from "@storybook/html-vite";
import { nothing, rows, rules } from "../../tools/storybook/parts.ts";
import { type Choice, choiceButton } from "./fan.ts";

type Args = { choice: Choice; aimed: boolean };
const button = (choice: Choice, aimed: boolean) => {
  const dom = choiceButton(choice, nothing);
  dom.classList.toggle("aimed", aimed);
  return dom;
};

export default {
  title: "Components/Round choice button",
  parameters: rules("choiceButton"),
  argTypes: { choice: { control: "inline-radio", options: ["into", "combine"] } },
  args: { choice: "combine", aimed: false },
  render: ({ choice, aimed }) => button(choice, aimed),
} satisfies Meta<Args>;

export const Playground: StoryObj<Args> = {};
export const Both: StoryObj<Args> = { render: () => rows({ "at rest": [button("into", false), button("combine", false)], "under the pointer": [button("into", true), button("combine", true)] }) };
