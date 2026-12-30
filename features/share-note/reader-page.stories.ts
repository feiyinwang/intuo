import type { Meta, StoryObj } from "@storybook/html-vite";
import { el } from "../look/dom.ts";
import readerLook from "./reader-page.css?inline";
import { type Article, type Card, cardPage, readerPage, START, type View } from "./reader-page.ts";

const card = (id: string, title: string, inside: string | null): Card => ({ id, title, date: "2026-03-03", size: "4 lines", whole: false, body: inside === null ? null : [{ kind: "text", runs: [[inside]] }] });

const cards = [
  card("people", "People read fast and talk slowly", null),
  card("priya", "Priya: we had already agreed in the chat", null),
  card("last", "Minutes 35 to 40 decide", "Nobody argued until the last slide."),
];

const ARTICLE: Article = {
  id: "example",
  title: "Send it the day before",
  blocks: [
    { kind: "text", runs: [["We present for forty minutes and decide in the last five."]] },
    { kind: "text", runs: [["The decision happens before the meeting. The team had already agreed in chat the day before."]], cards: cards.map(({ id }) => id) },
  ],
  cards,
};

const page = (more: Partial<View>) => () => {
  const root = el("div", { class: "reader" });
  root.innerHTML = readerPage(ARTICLE, { ...START, ...more });
  return el("div", {}, el("style", {}, readerLook), root);
};

export default { title: "Features/Shared note" } satisfies Meta;

export const Closed: StoryObj = { render: page({}) };
export const ItsNotes: StoryObj = { render: page({ open: true }) };
export const Asked: StoryObj = { render: page({ open: true, step: "form", mine: { people: "2026-12-29", priya: "2026-12-29" } }) };
export const ANoteIsRead: StoryObj = { render: page({ open: true, reading: "last" }) };
export const ASingleCard: StoryObj = { render: () => {
  const root = el("div", { class: "reader" });
  root.innerHTML = cardPage("Decisions happen before the meeting", ARTICLE.blocks.map((one) => ({ ...one, cards: [] })), (name) => name);
  return el("div", {}, el("style", {}, readerLook), root);
} };
export const ACardWithASmallOne: StoryObj = { render: () => {
  const root = el("div", { class: "reader" });
  root.innerHTML = cardPage("Why people leave their tools", [
    { kind: "text", runs: [["They forget where their notes are."]] },
    { kind: "text", runs: [["Marta keeps three apps open"]], small: 1 },
    { kind: "item", depth: 1, sign: "", runs: [["Calendar, notes and mail."]], small: 1 },
    { kind: "item", depth: 2, sign: "", runs: [["She copies between them."]], small: 1 },
    { kind: "text", runs: [["They stop trusting search."]] },
  ], (name) => name);
  return el("div", {}, el("style", {}, readerLook), root);
} };
