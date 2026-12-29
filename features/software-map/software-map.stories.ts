import type { Meta, StoryObj } from "@storybook/html-vite";
import { wordButton } from "../look/dom.ts";
import { showSoftwareMap } from "./software-map.ts";

const open = () => void showSoftwareMap();

export default { title: "Features/Software map" } satisfies Meta;

export const Open: StoryObj = { render: () => wordButton("Software map", open), play: open };
