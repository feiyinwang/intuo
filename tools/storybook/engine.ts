import type { Online } from "../../features/engine-link/link.ts";
import type { Shared } from "../../features/share-note/shared-note.ts";

/** Answers like the engine does, from a few invented notes in memory. Nothing is written anywhere. */
export const WALKING = "Walking and thinking.md";
const ATTENTION = "Attention is a budget.md";
export const CARDS = "Every kind of card.md";
export const TO_DOS = "Weekend trip.md";
export const WORDS = "Words in every size.md";
export const PICTURES = "Light by the window.md";
/** A card in it was written from cards of other notes, and so was a sentence. */
export const WRITTEN = "Send it the day before.md";
/** Outside the notes folder, and one that can only be read. */
export const ELSEWHERE = "/Users/mara/Desktop/Reading list.md";
export const ONLY_READ = "An old export.md";

const notes: Record<string, string> = {
  [WALKING]: [
    "Most of what I call thinking happens away from the desk.",
    "",
    "- Ideas arrive between two places",
    "\t- Nietzsche wrote that only thoughts reached by walking have value",
    "\t- The path keeps the body busy and leaves the mind alone",
    "\t- See [[Attention is a budget]]",
    "- A walk has no search bar",
    "- 散步的时候，想法会自己找上来",
    "\t- 不带手机的二十分钟",
    "- What would a note look like if I could only write it standing up?",
    "\t- One line",
    "\t- No heading",
  ].join("\n"),
  [ATTENTION]: ["- Every open tab is a small promise", "\t- I keep about four of them", "- [[Walking and thinking]] is how I close them"].join("\n"),
  [CARDS]: [
    "- A slip has nothing inside",
    "- A card with a few lines",
    "\t- The first line shows below the title",
    "\t- The second one too",
    "- This title is so long that it reads as a whole sentence, runs over several lines, and shows how a card lets go of the words that no longer fit on its paper",
    "\t- A line inside",
    "- A thick card",
    ...Array.from({ length: 14 }, (_, line) => `\t- Reason ${line + 1} to keep an idea on one card`),
  ].join("\n"),
  [WORDS]: [
    "# A page about light",
    "Light in winter comes in low, so every object in the room gets a long shadow and a warm edge, and a **bold word** or a *slanted one* still has to hold its own in a line that wraps.",
    "## What the morning does",
    "### By the window",
    "#### On the desk",
    "##### In the cup",
    "> The best light is the light you wait for.",
    "",
    "- [ ] Photograph the kitchen at eight",
    "- [x] Move the lamp",
    "",
    "1. Open the curtain",
    "2. Wait",
    "",
    "`f/2.8` and a [[Walking and thinking]] link",
  ].join("\n"),
  [TO_DOS]: ["- Weekend trip", "\t- [x] Call the campsite", "\t- [ ] Book the train", "\t- [ ] Pack the tent", "\t- Bring a map", "\tLeave before nine"].join("\n"),
  [PICTURES]: ["The lamp is off in all of them.", "", "![](window.svg)", "", "![](gone.svg)", "", "- The kitchen at eight", "\t- ![](window.svg)", "\t- Steam shows where the light is"].join("\n"),
  [WRITTEN]: [
    "- We decide in the last five minutes.",
    "- The decision happens before the meeting. [[Interviews#^priya|↗]] [[Interviews#^people|↗]]",
    "\t- So send the pages the day before. [[Interviews#^tom|↗]]",
  ].join("\n"),
  "Interviews.md": ["- Priya: we had already agreed in the chat ^priya", "\t- By Tuesday we all knew.", "- People read fast and talk slowly ^people", "\t- Six minutes of reading.", "- Tom sends his pages on Sunday ^tom", "\t- He says Monday changes everything."].join("\n"),
  [ELSEWHERE]: ["- The Death and Life of Great American Cities", "- A Field Guide to Getting Lost"].join("\n"),
  [ONLY_READ]: "Words from a program that is gone",
  "Harbour plan.md": ["- Nobody sits on a bench that faces a wall", "\t- The one by the ferry is always full", "- The street is loud before nine"].join("\n"),
  "A quiet index of everything I still want to read about cities.md": "- Jane Jacobs",
};
const drafts: Record<string, string> = { [CARDS]: "A line that waits to be sent\n\tand one below it", [PICTURES]: "![](window.svg)", [WRITTEN]: "Read this first: [Cities are made of benches](https://example.com/benches)" };
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#c8b89a"/><path d="M0 860 560 420h340v780H0z" fill="#e9dcc0"/><path d="M600 0h210v640H600z" fill="#f7f0dd"/></svg>')}`;
export const TODAY = `${new Date().toLocaleDateString("sv")}.md`;
notes[TODAY] = [
  "- Coffee with Mara about the garden book",
  "\t- She wants pictures on every page",
  "\t- Ask the printer about thicker paper",
  "- A walk has no search bar",
  "\t- Nothing to look up, so I keep thinking",
  "- People stay longer on a bench that faces the street",
  "\t- Seen again at the harbour today",
  "- Two minutes of silence before each meeting",
].join("\n");

/** What the page asks the engine to say next, to show a state that is rare in real life. */
export const pretend: { settings: { dailyFolder: string; pinned: string[]; open: string[]; sidebar: boolean; calendar: boolean; online: Online[] }; missingFolder: string | null; shared: Shared[]; asked: Record<string, number>; news: { version: string; changes: string[] } | null } = { settings: { dailyFolder: "", pinned: [ATTENTION], open: [WALKING], sidebar: false, calendar: false, online: [] }, missingFolder: null, shared: [], asked: {}, news: null };

type Call = { call: string; path: string; query: string; names: string[]; link: string; words: string[]; place: string };
const named = (name: string) => Object.keys(notes).find((path) => path === `${name}.md` || path === name) ?? null;
const answers: Record<string, (call: Call) => unknown> = {
  settings: () => pretend.settings,
  open: ({ path }) => ({ text: notes[path] ?? "", exists: path in notes, writable: path !== ONLY_READ }),
  draft: ({ path }) => drafts[path] ?? "",
  save: () => ({ changes: [], gone: false }),
  search: ({ query }) =>
    Object.entries(notes)
      .filter(([path, text]) => `${path} ${text}`.toLowerCase().includes(query.toLowerCase()))
      .map(([path, text]) => ({ path, line: text.split("\n")[0], number: 1 })),
  alike: ({ words }) => ({ paths: Object.keys(notes).filter((path) => words.some((word) => notes[path]!.toLowerCase().includes(word))) }),
  find: ({ names }) => names.map(named),
  names: ({ query }) => Object.keys(notes).map((path) => path.slice(0, -3)).filter((name) => name.toLowerCase().includes(query.toLowerCase())).map((link) => ({ path: `${link}.md`, link })),
  mentions: ({ path }) => ({
    mentions: path === WALKING ? [{ path: ATTENTION, link: "Attention is a budget", line: notes[ATTENTION]!.split("\n")[2], about: 3 }] : [],
    lines: (notes[path] ?? "").split("\n").length,
  }),
  peek: ({ link }) => {
    const [name, part] = link.split("#");
    const text = notes[`${name}.md`] ?? "";
    // A card starts where its name is, and ends before the next one.
    const lines = text.split("\n");
    const first = lines.findIndex((line) => line.endsWith(` ${part}`));
    const next = lines.findIndex((line, at) => at > first && !line.startsWith("\t"));
    return { path: `${name}.md`, text: part ? lines.slice(first, next < 0 ? undefined : next).join("\n") : text, linked: 1 };
  },
  missingFolder: () => pretend.missingFolder,
  webPage: () => ({ title: "Cities are made of benches", about: "Where people sit says more about a street than where they walk.", site: "Example", picture: PICTURE, icon: PICTURE }),
  shared: () => pretend.shared,
  askSite: ({ place }) => (place === "/n/asked" ? pretend.shared.map(() => pretend.asked) : null),
};

const real = globalThis.fetch;
globalThis.fetch = async (asked, options) => {
  const address = String(asked);
  if (address.startsWith("/version-news")) {
    const { news } = pretend;
    pretend.news = null;
    return Response.json(news);
  }
  if (address === "/update") return new Response("", { status: 500 });
  if (address !== "/call") return real(asked, options);
  const call = JSON.parse(String(options!.body)) as Call;
  return Response.json(answers[call.call]?.(call) ?? null);
};

/** The app asks for pictures by an address that only its engine knows. */
const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
Object.defineProperty(HTMLImageElement.prototype, "src", { ...source, set(this: HTMLImageElement, wanted: string) { source.set!.call(this, wanted.startsWith("/picture/") && wanted.endsWith("window.svg") ? PICTURE : wanted); } });
