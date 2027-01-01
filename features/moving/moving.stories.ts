import type { Meta, StoryObj } from "@storybook/html-vite";
import { app } from "../../tools/storybook/app.ts";
import { WALKING } from "../../tools/storybook/engine.ts";
import { show } from "../panes/panes.ts";
import { renameNote } from "./moving.ts";

// There is one app, so this can't stand with others on one page.
export default { title: "Features/Renaming", tags: ["!autodocs"], parameters: { layout: "fullscreen" }, render: () => app } satisfies Meta;

/** The title itself is typed in, and a line below says what Enter does. */
export const InTheTitle: StoryObj = { play: async () => {
  await show(WALKING);
  renameNote();
} };
