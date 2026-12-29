import type { Meta, StoryObj } from "@storybook/html-vite";
import { pretend } from "../../tools/storybook/engine.ts";
import { wordButton } from "../look/dom.ts";

const take = () => void (pretend.missingFolder = "/Volumes/Field notes/Intuo");

export default { title: "Features/Missing folder", beforeEach: () => () => void (pretend.missingFolder = null) } satisfies Meta;

/** The app notices within a second. */
export const Gone: StoryObj = { render: () => wordButton("Take the folder away", take), play: take };
