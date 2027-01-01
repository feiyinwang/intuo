import type { Meta, StoryObj } from "@storybook/html-vite";
import { PICTURES, WALKING } from "../../tools/storybook/engine.ts";
import { part } from "../../tools/storybook/parts.ts";
import { wordButton } from "../look/dom.ts";
import { shareCard } from "./share.ts";

const button = (words: string) => part(() => [...document.querySelectorAll<HTMLElement>(".share button")].find(({ textContent }) => textContent === words));
/** The window over one card, after these buttons were pressed. */
const window = (path: string, lines: string[], ...pressed: string[]): StoryObj => {
  const open = async () => {
    await shareCard(path, lines, 0, lines.length - 1);
    for (const words of pressed) (await button(words)).click();
  };
  return { render: () => wordButton("Share a card", () => void open()), play: open };
};
const SHORT = ["- Ideas arrive between two places", "\t- The path keeps the body busy and leaves the mind alone", "\t- 不带手机的二十分钟"];
const LONG = ["- A thick card", ...Array.from({ length: 24 }, (_, line) => `\t- Reason ${line + 1} to keep an idea on one card, said in a sentence that is long enough to run over two lines of a picture`)];

export default { title: "Features/Share card" } satisfies Meta;

export const Card = window(WALKING, SHORT);
export const AsAPicture = window(WALKING, SHORT, "Use a picture instead");
/** The picture on the card can fill it. */
export const WithAPicture = window(PICTURES, ["- The kitchen at eight", "\t- ![](window.svg)", "\t- Steam shows where the light is"], "Use a picture instead");
/** Only some lines of a long one. */
export const APart = window(WALKING, LONG, "Use pictures instead", "Only a part");
