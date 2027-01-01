import type { Meta, StoryObj } from "@storybook/html-vite";
import { ELSEWHERE, ONLY_READ } from "../../tools/storybook/engine.ts";
import { aPage } from "../../tools/storybook/parts.ts";

export default { title: "Features/Page" } satisfies Meta;

/** A file from outside the notes folder says where it is. */
export const FromElsewhere: StoryObj = aPage(ELSEWHERE);
export const OnlyToRead: StoryObj = aPage(ONLY_READ);
