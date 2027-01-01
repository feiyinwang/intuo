import type { Meta, StoryObj } from "@storybook/html-vite";
import { WALKING } from "../../tools/storybook/engine.ts";
import { aPage, part } from "../../tools/storybook/parts.ts";
import { el } from "../look/dom.ts";
import { popup } from "../look/popup.ts";
import { pageCard } from "./peek.ts";

export default { title: "Features/Links" } satisfies Meta;

/** A number says how many notes mention this one. A click shows their sentences. */
export const WhoLinksHere: StoryObj = { ...aPage(WALKING), play: async ({ canvasElement }) => (await part(() => canvasElement.querySelector<HTMLElement>(".page-head .link-count"))).click() };
/** What shows while the pointer rests on a link. */
export const APageFromItsLink: StoryObj = { render: () => el("p", {}, "See Attention is a budget"), play: async ({ canvasElement }) => void popup(canvasElement.querySelector("p")!.getBoundingClientRect(), await pageCard("Attention is a budget"), "peek") };
