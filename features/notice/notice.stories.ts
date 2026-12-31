import type { Meta, StoryObj } from "@storybook/html-vite";
import { nothing, rules } from "../../tools/storybook/parts.ts";
import { wordButton } from "../look/dom.ts";
import { failed, notice } from "./notice.ts";

type Args = { text: string; action: string };
const show = ({ text, action }: Args) => notice(text, action ? { name: action, run: nothing } : undefined);

export default {
  title: "Components/Notice",
  parameters: rules("notice"),
  args: { text: "Card deleted", action: "Undo" },
  render: (args) => wordButton("Show again", () => show(args)),
  play: ({ args }) => show(args),
} satisfies Meta<Args>;

export const WithUndo: StoryObj<Args> = {};
export const OnlyWords: StoryObj<Args> = { args: { text: "Copied", action: "" } };
const fail = () => failed("Not saved yet", new Error("No space left on device (os error 28)"), "Your words are kept, and Intuo Notes tries again.");
/** The system said “os error 28”. A person reads what that means, and what comes next. */
export const SomethingFailed: StoryObj<Args> = { parameters: { controls: { disable: true } }, render: () => wordButton("Show again", fail), play: fail };
