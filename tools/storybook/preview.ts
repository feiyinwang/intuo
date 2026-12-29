import "../../app/ui/main.css";
import "./storybook.css";
import "./app.ts";
import type { Preview } from "@storybook/html-vite";
import { clearNotice } from "../../features/notice/notice.ts";

export default {
  tags: ["autodocs"],
  parameters: { layout: "padded", controls: { expanded: true } },
  initialGlobals: { theme: "light" },
  globalTypes: {
    theme: { description: "Light or dark", toolbar: { icon: "mirror", dynamicTitle: true, items: [{ value: "light", title: "Light" }, { value: "dark", title: "Dark" }] } },
  },
  decorators: [
    (story, { globals }) => {
      document.documentElement.style.colorScheme = globals.theme;
      return story();
    },
  ],
  /** What a story opened over the window goes away with it. */
  beforeEach: () => {
    const before = new Set(document.body.children);
    return () => {
      clearNotice();
      for (const part of [...document.body.children]) if (!before.has(part)) part.remove();
    };
  },
} satisfies Preview;
