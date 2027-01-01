import type { Meta, StoryObj } from "@storybook/html-vite";
import { rows, rules } from "../../tools/storybook/parts.ts";
import { el } from "./dom.ts";

const box = (checked: boolean, disabled = false) => el("input", { type: "checkbox", class: "tick-box", checked, disabled, ariaLabel: "Done" });

export default { title: "Components/Tick box", parameters: rules("tickBox") } satisfies Meta;

export const States: StoryObj = { render: () => rows({ open: [box(false)], ticked: [box(true)], "can't be changed": [box(true, true)] }) };
/** In a line of words, and as a mark in a row that is ticked as a whole. */
export const WhereItStands: StoryObj = {
  render: () =>
    rows({
      "in a line": [el("span", {}, box(true), " Move the lamp")],
      "in a row": [el("button", { role: "checkbox", ariaChecked: "true", onclick: ({ currentTarget }) => ((currentTarget as HTMLElement).ariaChecked = `${(currentTarget as HTMLElement).ariaChecked !== "true"}`) }, el("i", { class: "tick-box" }), " Reason 1")],
    }),
};
