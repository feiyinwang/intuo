/** Every colour, size, shadow, movement and icon of the app. The numbers are read from its styles and from what is drawn. */
import type { Meta, StoryObj } from "@storybook/html-vite";
import { el, type Icon, icon, ICONS } from "../../features/look/dom.ts";
import { appear, arrive, comeFrom, flyFrom, leave, rise, slipBehind } from "../../features/look/motion.ts";
import { countOf, type Value, valuesOf, variables } from "./styles.ts";

export default { title: "Foundations" } satisfies Meta;

const SENTENCE = "Most of what I call thinking happens away from the desk.";
const cell = (name: string, more: string, ...parts: Node[]) => el("div", { class: "s-cell" }, el("span", { class: "s-label" }, el("b", {}, name), more), ...parts);
function grid(least: number, cells: Node[]): HTMLElement {
  const dom = el("div", { class: "s-grid" }, ...cells);
  dom.style.setProperty("--least", `${least}px`);
  return dom;
}
const story = (about: string, least: number, fill: () => Node[]): StoryObj => ({ parameters: { docs: { description: { story: about } } }, render: () => grid(least, fill()) });

/* What a colour comes to, over the paper when it can be seen through. */
const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
const probe = document.head.appendChild(el("i"));
function drawnColour(...names: string[]): [number, number, number] {
  pen.clearRect(0, 0, 1, 1);
  for (const name of names) {
    probe.style.color = `var(${name})`;
    pen.fillStyle = getComputedStyle(probe).color;
    pen.fillRect(0, 0, 1, 1);
  }
  const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
  return [red!, green!, blue!];
}
const hex = (colour: number[]) => `#${colour.map((one) => one.toString(16).padStart(2, "0")).join("")}`;
function light(colour: number[]): number {
  const [red, green, blue] = colour.map((one) => (one / 255 <= 0.04045 ? one / 255 / 12.92 : ((one / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}
function contrast(text: string, under: string): number {
  const [high, low] = [light(drawnColour("--paper", under, text)), light(drawnColour("--paper", under))].sort((a, b) => b - a);
  return (high! + 0.05) / (low! + 0.05);
}

const SURFACES = ["--paper", "--frame", "--sheet", "--card", "--hover"];
const TEXTS = ["--ink", "--count", "--ink-soft", "--map-accent", "--map-deep"];

export const Colour = story("Text on every surface, with its measured contrast. Underlined with a wave: under 4.5 to 1.", 280, () => [
  ...[...SURFACES.map((under) => [under, TEXTS] as const), ["--strong", ["--on-strong"]] as const].map(([under, texts]) => {
    const surface = el(
      "div",
      { class: "s-surface" },
      ...texts.map((text) => {
        const ratio = contrast(text, under);
        const words = el("p", {}, SENTENCE, " ", el("small", ratio < 4.5 ? { class: "s-fail" } : {}, `${text} ${ratio.toFixed(1)}`));
        words.style.color = `var(${text})`;
        return words;
      }),
    );
    surface.style.background = `var(${under})`;
    return cell(under, hex(drawnColour("--paper", under)), surface);
  }),
  ...variables((value) => /^(?:light-dark\((?:#|rgb)|#|rgb)/.test(value)).map((name) => {
    const swatch = el("div", { class: "s-swatch" });
    swatch.style.background = `var(${name})`;
    return cell(name, `${hex(drawnColour("--paper", name))}, used ${countOf(name)} times`, swatch);
  }),
]);

const whereOf = ({ where }: Value) => `${where.length} × ${[...new Set(where)].slice(0, 4).join(" · ")}${where.length > 4 ? " …" : ""}`;
const number = ({ value }: Value) => Number.parseFloat(value.startsWith("var(") ? getComputedStyle(document.documentElement).getPropertyValue(value.slice(4, -1)) : value);
const loose = valuesOf(({ property, value }) => (!property.startsWith("--") && /#[0-9a-f]{3,8}\b|rgba?\(/i.test(value) && !/mask/.test(property) ? `${property}: ${value}` : undefined));
export const HandWrittenColours = story("Places that name a colour themselves and use no variable for it.", 380, () => loose.map((one) => cell(one.value, whereOf(one))));

const sizes = valuesOf(({ property, value }) => (property === "font-size" ? value : property === "font" ? /[\d.]+px/.exec(value)?.[0] : undefined)).sort((a, b) => number(b) - number(a));
export const TypeSizes = story("Every size in the styles, the largest first.", 380, () =>
  sizes.map((one) => {
    const words = el("div", {}, "Ideas arrive between two places 想法 128");
    words.style.fontSize = one.value;
    return cell(one.value, whereOf(one), words);
  }),
);

const radii = valuesOf(({ property, value }) => (property === "border-radius" && /^(?:[\d.]+(?:px|%)|var\(--corner-[a-z]+\))$/.test(value) ? value : undefined)).sort((a, b) => number(a) - number(b));
export const Corners = story("Every corner in the styles, on a box of one size.", 200, () =>
  radii.map((one) => {
    const box = el("div", { class: "s-shape" });
    box.style.borderRadius = one.value;
    return cell(one.value, whereOf(one), box);
  }),
);

const shadows = valuesOf(({ property, value }) => (property === "box-shadow" && value !== "none" ? value : undefined));
export const Shadows = story("Every shadow and drawn edge, on the paper of a card.", 260, () =>
  shadows.map((one) => {
    const box = el("div", { class: "s-paper" });
    box.style.boxShadow = one.value;
    return cell(one.value, whereOf(one), box);
  }),
);

const MOVES: Record<string, (part: HTMLElement, from: DOMRect) => unknown> = {
  "comeFrom, cards change places": (part, from) => comeFrom(part, from),
  "arrive, a card opens": (part, from) => arrive(part, from),
  "appear, words fade in": (part) => appear(part),
  "leave, a card closes": (part, from) => leave(part.cloneNode(true) as HTMLElement, part.getBoundingClientRect(), from),
  "rise, new lines come from the box": (part, from) => rise([part], from),
  "flyFrom, a new card comes from the box": (part, from) => flyFrom(part, from),
  "slipBehind, words go into a card": (part, from) => slipBehind(part, "A new line", from),
};
const times = valuesOf(({ property, value }) => (/^(?:transition|animation)$/.test(property) && /\d/.test(value) && !/^auto/.test(value) ? `${property}: ${value}` : undefined));
export const Motion = story("Press a card to see it move. Below: every time in the styles.", 260, () => [
  ...Object.entries(MOVES).map(([name, move]) => {
    const part = el("button", { class: "s-paper s-play" }, "Press");
    part.onclick = () => {
      const now = part.getBoundingClientRect();
      move(part, new DOMRect(now.x - 24, now.y + 60, now.width + 48, now.height - 24));
    };
    return cell(name, "", part);
  }),
  ...times.map((one) => cell(one.value, whereOf(one))),
]);

export const Icons = story("All of them, at the size the app uses.", 110, () => (Object.keys(ICONS) as Icon[]).map((name) => cell(name, "", icon(name))));
