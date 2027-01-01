/** The parts that are used again and again, and how. `tools/rules.ts` holds every change against this. */
export type Component = {
  name: string;
  /** Where it is made, and the only place where its look is written. */
  made: string;
  look: string;
  /** What it must not be used for. Each line comes from a mistake that was in the app. */
  not: { when: string; why: string; instead: string }[];
  example: string;
};

export const COMPONENTS = {
  iconButton: {
    name: "Icon button",
    made: "features/look/dom.ts",
    look: "features/look/look.css",
    not: [{ when: "A size or corner is set from outside", why: "The same button had four sizes.", instead: 'iconButton(…, { size: "small" | "middle" | "large" | "roomy" })' }],
    example: 'iconButton("close", "Close", close, { keys: "Escape", size: "middle" })',
  },
  wordButton: {
    name: "Button with words",
    made: "features/look/dom.ts",
    look: "features/look/look.css",
    not: [
      { when: "A button with words has a look of its own", why: "Ten places each drew their own.", instead: 'wordButton("Save", save, { look: "main" | "quiet" | "plain" })' },
      { when: "A view has a second main button", why: "The main one is where the eye goes first.", instead: "the quiet look" },
    ],
    example: 'wordButton("Update", get, { look: "main" })',
  },
  // Not two buttons with words: the pointer never presses these, and the dark part slides between them.
  choiceTabs: {
    name: "Choice tabs",
    made: "features/cards/choice-tabs.ts",
    look: "features/cards/cards.css",
    not: [{ when: "Anything but Drop in and Combine", why: "The tabs mean that two cards meet.", instead: "wordButton" }],
    example: "const { dom, show } = choiceTabs()",
  },
  tickBox: {
    name: "Tick box",
    made: "the class tick-box",
    look: "features/look/card-and-tick.css",
    not: [{ when: "A box to tick has a size of its own", why: "Three places had 16, 20 and 24 pixels.", instead: 'the class "tick-box", and a row of 44 pixels where a finger has to hit it' }],
    example: 'el("label", {}, el("input", { type: "checkbox", class: "tick-box" }), "Match case")',
  },
  card: {
    name: "Card",
    made: "the class card-frame",
    look: "features/look/card-and-tick.css",
    not: [{ when: "A card draws its own edge", why: "Four places did, with three different corners.", instead: 'the class "card-frame", with "still" for one that lies still' }],
    example: 'el("div", { class: "card-front card-frame" }, …)',
  },
  question: { name: "Combine question", made: "features/combine/question.ts", look: "features/combine/combine.css", not: [], example: "question({ cards, words, linked }, on)" },
  notice: {
    name: "Notice",
    made: "features/notice/notice.ts",
    look: "features/notice/notice.css",
    not: [{ when: "It shows an error in the system's words", why: "Nobody can act on “os error 28”.", instead: 'failed("Not renamed", error)' }],
    example: 'notice("New card", { name: "Undo", run: undo })',
  },
  tooltip: { name: "Tooltip", made: "features/tooltip/tooltip.ts", look: "features/tooltip/tooltip.css", not: [], example: 'withTip(button, "Search", "Mod-o")' },
  menu: {
    name: "Menu",
    made: "features/look/popup.ts",
    look: "features/look/look.css",
    not: [{ when: "A row that is a button has a height or a sign of its own for what is picked", why: "Two menus had rows of 32 and of 40 pixels, one with a tick and one without.", instead: 'the class "menu-row"' }],
    example: 'popup(place, [el("button", { class: "menu-row", role: "menuitem" }, "Copy")], "")',
  },
  choices: {
    name: "Choices",
    made: "features/look/choices.ts",
    look: "features/look/look.css",
    not: [
      { when: "What is picked has a black ring", why: "Black is for the main button, and grey for what is picked.", instead: "the grey it comes with" },
      { when: "More than one can be picked", why: "They look as if one goes when another comes.", instead: "boxes to tick" },
    ],
    example: 'choices("What to share", [{ name: "The whole card", on: true, pick }, { name: "Only a part", on: false, pick }])',
  },
  // No icon button that opens a menu: it shows what its line is, comes with the pointer, and is held to move the line.
  lineMenu: {
    name: "Line menu",
    made: "features/cards/line-controls.ts",
    look: "features/cards/cards.css",
    not: [
      { when: "The thing is no line of text", why: "The square means that this line can be moved and changed.", instead: "iconButton and popup, as a closed card has buttons of its own" },
      { when: "What is picked is black or has a ring", why: "The first version had both, and no other menu does.", instead: "var(--hover), for what the pointer is on and what is picked" },
      { when: "It is the only way to do something", why: "A finger has no hover.", instead: "a command as well, as in changeLine(view)" },
    ],
    example: "EditorView extensions: [lineControls]",
  },
  dialog: {
    name: "Dialog",
    made: "features/look/dialog.ts",
    look: "features/look/look.css",
    not: [
      { when: "A window over the page has a frame of its own", why: "Two did, with different edges and ways to close.", instead: 'openDialog("Share card", "share", …)' },
    ],
    example: 'openDialog("Share card", "share", el("h2", {}, "Share card"), …)',
  },
  searchList: {
    name: "Search list",
    made: "features/picker/picker.ts",
    look: "features/picker/picker.css",
    not: [{ when: "It asks for a new name", why: "It is for finding what is there.", instead: "the title itself, as in features/moving/moving.ts" }],
    example: 'pick({ placeholder: "Search notes", find })',
  },
} satisfies Record<string, Component>;

export const LONGEST_LABEL = 28;

/** Buttons that are a row, a chip, a day or a choice in a list, so they are none of the above. */
export const OTHER_BUTTONS: Record<string, { count: number; what: string }> = {
  "app/ui/main.ts": { count: 1, what: "a row of the sidebar" },
  "features/cards/line-controls.ts": { count: 2, what: "what a line is, and what can be done with it" },
  "features/calendar/calendar.ts": { count: 1, what: "days, weeks and months" },
  "features/link-chips/link-chips.ts": { count: 2, what: "a chip, a link with its picture" },
  "features/links/backlinks.ts": { count: 2, what: "a number, a sentence that links here" },
  "features/look/choices.ts": { count: 1, what: "one of a few" },
  "features/share/share.ts": { count: 1, what: "lines to tick" },
  "features/share-note/share-note.ts": { count: 1, what: "what readers see of one card" },
  "features/sidebar/sidebar.ts": { count: 1, what: "a row" },
  "plugins/map/board.ts": { count: 4, what: "steps into a card, the empty place" },
  "plugins/map/invite.ts": { count: 1, what: "a sentence of another note" },
  "plugins/map/map.ts": { count: 3, what: "where you are" },
  "plugins/map/pile.ts": { count: 1, what: "a pile of cards" },
};

/** A picture on the whole screen has no frame, so it is no dialog. */
export const FRAMELESS = "features/pictures/show-pictures.ts";

/** One main button after another, never two at once. */
export const MAINS: Record<string, number> = { "features/update/update.ts": 2 };
