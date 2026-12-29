import type { Meta, StoryObj } from "@storybook/html-vite";
import { calendar } from "./calendar.ts";

export default { title: "Features/Calendar" } satisfies Meta;

export const Today: StoryObj = {
  render: () => {
    const { dom, update } = calendar();
    update(`${new Date().toLocaleDateString("sv")}.md`);
    return dom;
  },
};
