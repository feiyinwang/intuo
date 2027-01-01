import type { Meta, StoryObj } from "@storybook/html-vite";
import { pretend, TO_DOS, WRITTEN } from "../../tools/storybook/engine.ts";
import { nothing, part } from "../../tools/storybook/parts.ts";
import { wordButton } from "../look/dom.ts";
import { shareButton } from "./asked.ts";
import { shareNote } from "./share-note.ts";
import type { Shared } from "./shared-note.ts";
import { whatIsOnline } from "./what-is-online.ts";

const online: Shared = {
  id: "a2b3c4d5", note: WRITTEN, key: "", address: "https://read.intuo.site/n/example", since: "2026-12-29", title: "Send it the day before", level: "title", mark: "another",
  cards: [["priya", "Priya: we had already agreed in the chat"], ["people", "People read fast and talk slowly"], ["tom", "Tom sends his pages on Sunday"]].map(([id, title]) => ({ id: id!, place: `Interviews.md#^${id}`, title: title!, choice: "title", mark: "" })),
};
const window = (path: string, shared: Shared[] = [], then: () => unknown = nothing): StoryObj => {
  const open = async () => {
    pretend.shared = shared;
    await shareNote(path);
    await then();
  };
  return { render: () => wordButton("Open it again", () => void open()), play: open };
};
const button = (words: string) => part(() => [...document.querySelectorAll<HTMLElement>(".share-note button")].find(({ textContent }) => textContent === words));

export default { title: "Features/Share note", beforeEach: () => {
  pretend.asked = { priya: 41, tom: 3 };
  return () => void (pretend.shared = []);
} } satisfies Meta;

export const NotOnline = window(WRITTEN);
/** It was changed since, and people asked for two of its cards. */
export const Online = window(WRITTEN, [online]);
export const TakeOffline = window(WRITTEN, [online], async () => (await button("Take offline")).click());
/** What readers get of one card. */
export const OneCard = window(WRITTEN, [], async () => (await part(() => document.querySelector(".note-page")?.shadowRoot?.querySelector<HTMLElement>(".mine"))).click());
export const NoCardsBehind = window(TO_DOS);
/** The note is not among the notes any more. */
export const Gone = window("Gone.md", [{ ...online, note: "Gone.md", title: "A note from last year" }]);
const listOnline = async () => {
  pretend.shared = [online];
  await whatIsOnline();
};
export const WhatIsOnline: StoryObj = { render: () => wordButton("Open it again", () => void listOnline()), play: listOnline };
/** On the button of a page: how many cards people asked for, or a dot when readers still see an older note. */
export const OnItsButton: StoryObj = { render: () => {
  const [many, old] = [shareButton(nothing), shareButton(nothing)];
  many.append(Object.assign(document.createElement("b"), { textContent: "44" }));
  old.append(document.createElement("b"));
  many.style.marginInlineEnd = "24px";
  const both = document.createElement("div");
  both.style.display = "flex";
  both.append(many, old);
  return both;
} };
