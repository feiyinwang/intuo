import type { Meta, StoryObj } from "@storybook/html-vite";
import { WALKING } from "../../tools/storybook/engine.ts";
import { sidebar } from "./sidebar.ts";

export default { title: "Features/Sidebar" } satisfies Meta;

/** The last name is too long for its row. */
export const Notes: StoryObj = {
  render: () => {
    const { dom, update } = sidebar();
    void update(WALKING);
    return dom;
  },
};
