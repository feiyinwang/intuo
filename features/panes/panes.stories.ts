import type { Meta, StoryObj } from "@storybook/html-vite";
import { app } from "../../tools/storybook/app.ts";
import { TO_DOS, WALKING } from "../../tools/storybook/engine.ts";
import { closePane, panesElement, show } from "./panes.ts";

// There is one app, so this can't stand with others on one page.
export default { title: "Features/Panes", tags: ["!autodocs"], parameters: { layout: "fullscreen" }, render: () => app } satisfies Meta;

/** Two notes beside each other. */
export const Two: StoryObj = {
  beforeEach: () => () => void (panesElement().children.length > 1 && closePane()),
  play: async () => {
    await show(WALKING);
    await show(TO_DOS, true);
  },
};
