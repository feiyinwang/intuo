import type { Meta, StoryObj } from "@storybook/html-vite";
import { pretend } from "../../tools/storybook/engine.ts";
import { wordButton } from "../look/dom.ts";
import { watchVersions } from "./update.ts";

const ask = () => {
  pretend.news = { version: "9.9.9", changes: ["Cards remember where they were", "The Map opens faster on long notes"] };
  watchVersions(async () => {});
};

export default { title: "Features/Update card", beforeEach: () => () => document.querySelector<HTMLElement>(".update .icon-button")?.click() } satisfies Meta;

/** Update shows the failure, as there is nothing to get here. */
export const NewVersion: StoryObj = { render: () => wordButton("Ask again", ask), play: ask };
