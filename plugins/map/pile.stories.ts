import type { Meta, StoryObj } from "@storybook/html-vite";
import { pileOf } from "./pile.ts";
import "./map.css";

export default { title: "Features/Pile of cards" } satisfies Meta;

const shown = (word: string, count: number, notes: string[]): StoryObj => ({
  render: () => {
    const pile = pileOf(word, count, notes, () => {});
    pile.style.width = "220px";
    return pile;
  },
});
export const One = shown("harbour", 1, ["Walking and thinking"]);
export const Several = shown("swim", 3, ["Island", "Lake house", "Summer"]);
