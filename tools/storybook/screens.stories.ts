import type { Meta, StoryObj } from "@storybook/html-vite";
import { panesElement, show } from "../../features/panes/panes.ts";
import { app } from "./app.ts";
import { TODAY, WALKING } from "./engine.ts";

// There is one app, so these can't stand together on one page.
export default { title: "Screens", tags: ["!autodocs"], parameters: { layout: "fullscreen" } } satisfies Meta;

/** The app itself. Drop one card on another to combine them. */
export const DailyNote: StoryObj = { render: () => app, play: () => show(TODAY) };
export const Note: StoryObj = { render: () => app, play: () => show(WALKING) };
export const Map: StoryObj = {
  render: () => app,
  play: async () => {
    await show(WALKING);
    [...panesElement().querySelectorAll<HTMLElement>(".pane.active .page-head .button")].find((one) => one.textContent === "Map")!.click();
  },
};
