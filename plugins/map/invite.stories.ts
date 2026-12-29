import type { Meta, StoryObj } from "@storybook/html-vite";
import { panesElement, show } from "../../features/panes/panes.ts";
import { app } from "../../tools/storybook/app.ts";
import { TODAY } from "../../tools/storybook/engine.ts";

// There is one app, so these can't stand together on one page.
export default { title: "Features/Your other notes", tags: ["!autodocs"], parameters: { layout: "fullscreen" }, render: () => app } satisfies Meta;

/** Waits for a part of the page that comes by itself. */
async function part(find: () => HTMLElement | null | undefined): Promise<HTMLElement> {
  for (let tries = 0; tries < 100; tries++) {
    const found = find();
    if (found) return found;
    await new Promise((later) => setTimeout(later, 50));
  }
  throw new Error("It did not come");
}

async function sentence(): Promise<HTMLElement> {
  await show(TODAY);
  if (!panesElement().querySelector(".stage.on-top")) (await part(() => [...panesElement().querySelectorAll<HTMLElement>(".card")].find((card) => card.textContent!.includes("bench")))).click();
  return part(() => panesElement().querySelector<HTMLElement>(".map-invite"));
}

/** An open card, with one sentence of another note that shares a word with it. */
export const OneSentence: StoryObj = { play: async () => {
  const pill = await sentence();
  if (pill.ariaExpanded === "true") pill.click();
} };
/** A click on the sentence lays the cards out. Each can be dragged into the open one. */
export const LaidOut: StoryObj = { play: async () => {
  const pill = await sentence();
  if (pill.ariaExpanded === "false") pill.click();
} };
