import type { Meta, StoryObj } from "@storybook/html-vite";
import { nothing, rules } from "../../tools/storybook/parts.ts";
import { el } from "../look/dom.ts";
import { question } from "./question.ts";

type Args = { first: string; second: string; words: string; linked: boolean };

export default {
  title: "Components/Combine question",
  parameters: rules("question"),
  args: { first: "- Ideas arrive between two places\n\t- The path keeps the body busy and leaves the mind alone", second: "- Every open tab is a small promise\n\t- I keep about four of them", words: "", linked: false },
  render: ({ first, second, words, linked }) => el("div", { class: "s-question" }, question({ cards: [first, second].map((text) => ({ path: "Walking and thinking.md", text })), words, linked }, { type: nothing, end: nothing, back: nothing }).dom),
} satisfies Meta<Args>;

export const NothingWritten: StoryObj<Args> = {};
export const Written: StoryObj<Args> = { args: { words: "Both leave room for the next thought" } };
/** The main button is off until something is written. */
export const AlreadyLinked: StoryObj<Args> = { args: { linked: true } };
export const LongCards: StoryObj<Args> = { args: { first: "- This title is so long that it reads as a whole sentence, runs over several lines, and shows how a card lets go of the words that no longer fit on its paper", second: "- 散步的时候，想法会自己找上来\n\t- 不带手机的二十分钟" } };
