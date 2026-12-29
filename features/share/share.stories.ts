import type { Meta, StoryObj } from "@storybook/html-vite";
import { WALKING } from "../../tools/storybook/engine.ts";
import { wordButton } from "../look/dom.ts";
import { shareCard } from "./share.ts";

const open = () => void shareCard(WALKING, ["- Ideas arrive between two places", "\t- The path keeps the body busy and leaves the mind alone", "\t- 不带手机的二十分钟"], 0, 2);

export default { title: "Features/Share card" } satisfies Meta;

export const Card: StoryObj = { render: () => wordButton("Share a card", open), play: open };
