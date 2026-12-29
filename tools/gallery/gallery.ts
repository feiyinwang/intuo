/**
 * Every colour, size and component of the app on one page: `npm run gallery`.
 * The components are the app's own. Numbers are read from the styles and from what is drawn.
 */
import { CARDS, pretend, WORDS } from "./engine.ts";
import { countOf, type Value, valuesOf, variables } from "./styles.ts";
import { calendar } from "../../features/calendar/calendar.ts";
import { choiceButton } from "../../features/cards/fan.ts";
import { question } from "../../features/combine/question.ts";
import { pickCommand } from "../../features/commands/commands.ts";
import { el, type Icon, icon, iconButton, ICONS, wordButton } from "../../features/look/dom.ts";
import { appear, arrive, comeFrom, flyFrom, leave, rise, slipBehind } from "../../features/look/motion.ts";
import { failed, notice } from "../../features/notice/notice.ts";
import { openPage } from "../../features/page/page.ts";
import { searchNotes } from "../../features/search/search.ts";
import { shareCard } from "../../features/share/share.ts";
import { sidebar } from "../../features/sidebar/sidebar.ts";
import { showSoftwareMap } from "../../features/software-map/software-map.ts";
import { watchVersions } from "../../features/update/update.ts";

const WALKING = "Walking and thinking.md";
const SENTENCE = "Most of what I call thinking happens away from the desk.";
const nothing = () => {};

const label = (name: string, more = "") => el("span", { class: "g-label" }, el("b", {}, name), more && ` ${more}`);
const cell = (name: string, more: string, ...parts: Node[]) => el("div", { class: "g-cell" }, label(name, more), ...parts);
const row = (...parts: Node[]) => el("div", { class: "g-row" }, ...parts);
function wide(name: string, more: string, ...parts: Node[]): HTMLElement {
  const one = cell(name, more, ...parts);
  one.classList.add("wide");
  return one;
}
function stage(part: Node, tall: number): HTMLElement {
  const one = el("div", { class: "g-stage" }, part);
  one.style.setProperty("--tall", `${tall}px`);
  return one;
}

const places = el("nav", { class: "g-bar" });
const page = el("div", { class: "g" }, el("h1", {}, "Intuo gallery"), el("p", { class: "g-about" }, "What the app looks like today. The rules are in DESIGN.md. Change a style in the app and it changes here."), places);
/** What has to be read again when light turns to dark. */
const drawn: (() => void)[] = [];

function section(name: string, about: string, least: number, fill: () => Node[]): void {
  const grid = el("div", { class: "g-grid" });
  grid.style.setProperty("--least", `${least}px`);
  const head = el("h2", { id: name }, name);
  places.append(el("a", { href: `#${name}`, onclick: (event) => (event.preventDefault(), head.scrollIntoView({ block: "start" })) }, name));
  page.append(head, el("p", { class: "g-about" }, about), grid);
  drawn.push(() => grid.replaceChildren(...fill()));
}

/* What a colour comes to, over the paper when it can be seen through. */
const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
const probe = el("i");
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

section("Colour", "Text on every surface, with its measured contrast. Underlined with a wave: under 4.5 to 1.", 280, () => [
  ...[...SURFACES.map((under) => [under, TEXTS] as const), ["--strong", ["--on-strong"]] as const].map(([under, texts]) => {
    const surface = el(
      "div",
      { class: "g-surface" },
      ...texts.map((text) => {
        const ratio = contrast(text, under);
        const words = el("p", {}, SENTENCE, " ", el("small", ratio < 4.5 ? { class: "g-fail" } : {}, `${text} ${ratio.toFixed(1)}`));
        words.style.color = `var(${text})`;
        return words;
      }),
    );
    surface.style.background = `var(${under})`;
    return cell(under, hex(drawnColour("--paper", under)), surface);
  }),
  ...variables((value) => /^(?:light-dark\((?:#|rgb)|#|rgb)/.test(value)).map((name) => {
    const swatch = el("div", { class: "g-swatch" });
    swatch.style.background = `var(${name})`;
    return cell(name, `${hex(drawnColour("--paper", name))}, used ${countOf(name)} times`, swatch);
  }),
]);

const whereOf = ({ where }: Value) => `${where.length} × ${[...new Set(where)].slice(0, 4).join(" · ")}${where.length > 4 ? " …" : ""}`;
const number = ({ value }: Value) => Number.parseFloat(value.startsWith("var(") ? getComputedStyle(document.documentElement).getPropertyValue(value.slice(4, -1)) : value);
const loose = valuesOf(({ property, value }) => (!property.startsWith("--") && /#[0-9a-f]{3,8}\b|rgba?\(/i.test(value) && !/mask/.test(property) ? `${property}: ${value}` : undefined));
section("Colours written by hand", "Places that name a colour themselves and use no variable for it.", 380, () => loose.map((one) => cell(one.value, whereOf(one))));

const sizes = valuesOf(({ property, value }) => (property === "font-size" ? value : property === "font" ? /[\d.]+px/.exec(value)?.[0] : undefined)).sort((a, b) => number(b) - number(a));
section("Type sizes", "Every size in the styles, the largest first.", 380, () =>
  sizes.map((one) => {
    const words = el("div", {}, "Ideas arrive between two places 想法 128");
    words.style.fontSize = one.value;
    return cell(one.value, whereOf(one), words);
  }),
);
section("Type as it is used", "A real page, with every kind of line.", 600, () => [wide("Note page", "titles, text, quote, to-do, numbers, code, link", stage(kept("words"), 900))]);

const radii = valuesOf(({ property, value }) => (property === "border-radius" && /^(?:[\d.]+(?:px|%)|var\(--corner-[a-z]+\))$/.test(value) ? value : undefined)).sort((a, b) => number(a) - number(b));
section("Corners", "Every corner in the styles, on a box of one size.", 200, () =>
  radii.map((one) => {
    const box = el("div", { class: "g-shape" });
    box.style.borderRadius = one.value;
    return cell(one.value, whereOf(one), box);
  }),
);

const shadows = valuesOf(({ property, value }) => (property === "box-shadow" && value !== "none" ? value : undefined));
section("Shadows", "Every shadow and drawn edge, on the paper of a card.", 260, () =>
  shadows.map((one) => {
    const box = el("div", { class: "g-paper" });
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
section("Motion", "Press a card to see it move. Below: every time in the styles.", 260, () => [
  ...Object.entries(MOVES).map(([name, move]) => {
    const part = el("button", { class: "g-paper g-play" }, "Press");
    part.onclick = () => {
      const now = part.getBoundingClientRect();
      move(part, new DOMRect(now.x - 24, now.y + 60, now.width + 48, now.height - 24));
    };
    return cell(name, "", part);
  }),
  ...times.map((one) => cell(one.value, whereOf(one))),
]);

section("Icons", "All of them, at the size the app uses.", 110, () => (Object.keys(ICONS) as Icon[]).map((name) => cell(name, "", icon(name))));

/** Parts with a life of their own are made once and moved in again. */
const made: Record<string, Node> = {};
function kept(name: string): Node {
  return made[name]!;
}

const opens = (name: string, run: () => unknown) => el("button", { class: "g-ask", onclick: () => void run() }, name);
section("Components", "The real ones, and they work: press, type, tab through. What covers the window opens with a button.", 340, () => {
  const dead = <Button extends HTMLButtonElement>(button: Button) => Object.assign(button, { disabled: true });
  const off = dead(iconButton("back", "Back", nothing));
  return [
    cell("Icon button", "small, off, middle, large, main. Rest on one for its tooltip", row(iconButton("search", "Search", nothing, { keys: "Mod-o" }), off, iconButton("share", "Share card", nothing, { size: "middle" }), iconButton("add", "Add pictures", nothing, { size: "large" }), iconButton("remove", "Delete card", nothing, { size: "middle", main: true }))),
    cell("Button with words", "main, quiet, plain, with an icon", row(wordButton("Update", nothing, { look: "main" }), wordButton("Save picture", nothing), wordButton("Later", nothing, { look: "plain" }), wordButton("Map", nothing, { icon: "levels" }))),
    cell("Button with words", "off, and small", row(dead(wordButton("Update", nothing, { look: "main" })), dead(wordButton("Save picture", nothing)), wordButton("Undo", nothing, { small: true }), wordButton("Take out", nothing, { look: "plain", small: true }))),
    cell("Round choice button", "only when two cards meet", row(choiceButton("into"), choiceButton("combine"))),
    cell("Notice", "", row(opens("Card deleted", () => notice("Card deleted", { name: "Undo", run: nothing })), opens("A long one", () => failed("Not saved yet", new Error("No space left on device (os error 28)"), "Your words are kept, and Intuo tries again.")))),
    cell("Picker", "", row(opens("Search notes", searchNotes), opens("All commands", pickCommand))),
    cell("Update card", "Update shows the failure, as there is nothing to get", row(opens("A new version", newVersion))),
    cell("Missing folder", "goes by itself after 5 seconds", row(opens("Take the folder away", loseFolder))),
    cell("Share card", "", row(opens("Share a card", () => shareCard(WALKING, ["- Ideas arrive between two places", "\t- The path keeps the body busy and leaves the mind alone", "\t- 不带手机的二十分钟"], 0, 2)))),
    cell("Software map", "", row(opens("Software map", showSoftwareMap))),
    cell("Calendar", "", kept("calendar")),
    cell("Sidebar", "the last name is too long for its row", kept("sidebar")),
    wide("Cards and the writing box", "a slip, a few lines, a very long title, a thick stack; words that wait to be sent", stage(kept("cards"), 760)),
    wide("Combine, nothing written", "", stage(asked("", false), 460)),
    wide("Combine, already linked", "the main button is off until something is written", stage(asked("", true), 460)),
  ];
});
section("Together", "The app itself. Rest on a link, open a card, drop one on another, open the Map.", 600, () => [wide("Intuo", "", kept("app"))]);

function asked(words: string, linked: boolean): HTMLElement {
  const cards = [
    { path: WALKING, text: "- Ideas arrive between two places\n\t- The path keeps the body busy and leaves the mind alone" },
    { path: WALKING, text: "- Every open tab is a small promise\n\t- I keep about four of them" },
  ];
  return question({ cards, words, linked }, { type: nothing, end: nothing, back: nothing }).dom;
}
function newVersion(): void {
  pretend.news = { version: "9.9.9", changes: ["Cards remember where they were", "The Map opens faster on long notes"] };
  watchVersions(async () => {});
}
function loseFolder(): void {
  pretend.missingFolder = "/Volumes/Field notes/Intuo";
  setTimeout(() => (pretend.missingFolder = null), 5000);
}

const modes = (["light", "dark"] as const).map((mode) =>
  el("button", { onclick: () => turn(mode) }, mode === "light" ? "Light" : "Dark"),
);
function turn(mode: "light" | "dark"): void {
  document.documentElement.style.colorScheme = mode;
  modes.forEach((button, index) => (button.ariaPressed = `${(index === 0) === (mode === "light")}`));
  drawn.forEach((draw) => draw());
}

document.body.append(page, probe);
// The app starts as it always does, and then moves into its frame on this page.
await import("../../app/ui/main.ts");
made.app = el("div", { class: "g-stage g-app" }, document.querySelector(".top")!, document.querySelector(".middle")!);
const [cards, words] = await Promise.all([openPage(CARDS), openPage(WORDS)]);
made.cards = cards.dom;
made.words = words.dom;
const [days, list] = [calendar(), sidebar()];
days.update(`${new Date().toLocaleDateString("sv")}.md`);
void list.update(WALKING);
made.calendar = days.dom;
made.sidebar = list.dom;
places.append(el("span"), ...modes);
turn(matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
scrollTo(0, 0);
