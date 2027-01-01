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
/** What typing `@` offers. One row is grey, and the keys or the pointer move it. */
export const WhatToLinkTo: StoryObj = {
  ...aPage(WALKING),
  play: async ({ loaded }) => {
    const { view } = loaded.page;
    view.focus();
    const end = view.state.doc.length;
    view.dispatch({ changes: { from: end, insert: "\n@" }, selection: { anchor: end + 2 }, userEvent: "input.type" });
  },
};
