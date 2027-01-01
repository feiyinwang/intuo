---
name: Intuo Notes
light:
  paper: "#ffffff"
  frame: "#f2f1f0"
  sheet: "#ffffff"
  card: "#f7f6f4"
  hover: "#e4e3e0"
  ink: "#0f0e0d"
  ink-soft: "#64615b"
  count: "#33312c"
  strong: "#0f0e0d"
  on-strong: "#fafaf9"
  line: "#e4e2de"
  line-strong: "#c9c7c2"
  page-edge: "#e0dfdd"
  selection: "#dcd9d2"
  focus: "#3786c3"
  edge: "rgb(40 34 26 / 0.09)"
  shade: "rgb(40 34 26 / 0.24)"
  deep-shade: "rgb(40 34 26 / 0.4)"
  veil: "rgb(255 255 255 / 0.84)"
dark:
  paper: "#161513"
  frame: "#0f0e0d"
  sheet: "#292725"
  card: "#21201f"
  hover: "#2a2927"
  ink: "#fafaf9"
  ink-soft: "#9d9993"
  count: "#cccac6"
  strong: "#fafaf9"
  on-strong: "#0f0e0d"
  line: "#34332f"
  line-strong: "#4a4844"
  page-edge: "#272622"
  selection: "#45433d"
  focus: "#3786c3"
  edge: "rgb(255 245 235 / 0.09)"
  shade: "rgb(0 0 0 / 0.5)"
  deep-shade: "rgb(0 0 0 / 0.5)"
  veil: "rgb(22 21 19 / 0.84)"
sizes:
  corner-part: "8px"
  corner-panel: "12px"
  corner-card: "16px"
  corner-sheet: "20px"
  corner-full: "999px"
  button: "40px"
shadows:
  float: "0 18px 40px -12px light-dark(rgb(40 34 26 / 0.24), rgb(0 0 0 / 0.7)), 0 2px 6px -2px light-dark(rgb(40 34 26 / 0.08), rgb(0 0 0 / 0.4))"
  rest: "0 0 0 1px var(--edge), 0 8px 20px -12px var(--shade)"
  raised: "0 0 0 1px var(--edge), var(--float)"
  target: "0 0 0 2px var(--strong), 0 14px 30px -12px var(--deep-shade)"
motion:
  out: "cubic-bezier(0.23, 1, 0.32, 1)"
  soft-out: "cubic-bezier(0.16, 1, 0.3, 1)"
  press: "transform 160ms var(--out)"
---

# Design of Intuo Notes

The values above are the only place where the look is decided. `node tools/theme.ts` writes them to `features/look/theme.css`, and the check fails when the two differ. In a style each one is `var(--name)`.

## Surfaces

- **frame**: The window behind the pages.
- **paper**: A page, and a list that floats over one.
- **sheet**: A card, and a notice or question that floats over a page.
- **card**: A card that lies still, the papers behind a card, code.
- **hover**: What the pointer is on, what is picked.
- **veil**: Over a page while something in front of it is open.

## Text

- **ink**: Words to read.
- **ink-soft**: Second lines, counts, hints, labels. At least 4.5 to 1 on every surface.
- **count**: Small signs in the writing box, and the dots of the Map that can be picked.
- **strong**, **on-strong**: A main button and its words, and the ring around the card where a held one lands.
- **selection**: Behind selected text.
- **focus**: The ring around what has the keys.

## Lines and shadows

- **line**: Between two parts of one thing.
- **line-strong**: The edge of a box to tick.
- **page-edge**: Around a page.
- **edge**: The first line of every shadow. Not used alone where a shadow fits.
- **shade**, **deep-shade**, **float**: What the shadows are made of.
- **rest**: A card on the page or on the Map.
- **raised**: Whatever floats: menus, notices, questions, a card in the hand.
- **target**: The card where a held one lands.

The Map has a few colours of its own in `plugins/map/map.css`. Its accent means one thing: linked.

## Corners

- **corner-part**: Things in a card or a panel: pictures, rows, small buttons.
- **corner-panel**: Menus, fields, notices.
- **corner-card**: Every card, wherever it is shown.
- **corner-sheet**: Pages, open cards, questions, large panels.
- **corner-full**: Buttons with words.

The writing box keeps its own 28 pixels. Marks smaller than a button, such as a box to tick, have 2 to 6.

## Size of text

Cards, the Map and the question use 12, 14, 16 and 18 pixels: small facts, second lines and buttons, titles on the Map and words being typed, titles on the page. A title in the large serif face has its own size. The other parts of the app are not decided yet.

## Buttons

- **button**: The height of a button with words. 32 pixels inside a notice or a slot.
- **main** is black, one in a view. **quiet** is grey. **plain** is only words, for the way back.
- A button with only an icon is 28 pixels, 32 on a card or panel, 44 in the writing box.
- The choice while a card is held over another is two tabs of 32 pixels, on the upper edge of the card below. A move of 14 pixels to the side switches, so nobody has to reach them.

## Components

Twelve parts are used again and again: icon button, button with words, choice tabs, card, combine question, notice, tooltip, menu, choices, line menu, dialog, search list. `tools/components.ts` says where each is made and what it is not for. `node tools/rules.ts` holds the app against it and against this file. It runs in the check, and after each edit of an agent. `tools/known.json` lists what is older than the rules, and only gets shorter.

### Choices

One of two or three, such as what to share, or who sees what. `choices()` in `features/look/choices.ts`.

- What is picked is grey. Black stays with the main button.
- Each is as high as a button. One with a line of explanation shows a round dot too.
- In a menu, rows use the class `menu-row`: 32 pixels, 44 for a finger, grey for what is picked, no tick.

### Line menu

The square beside a line of an open card, or of a page without cards. It has the size of an icon button and lies on **frame**, 4 pixels left of the line, level with its first row.

- It shows what the line is: a letter or an icon. Under the pointer it has the grey of a quiet button, since in the dark **hover** can't be seen on a card. It comes with the pointer and goes when you type.
- The menu opens when the pointer rests on it for 120 milliseconds, and closes 250 after it left both. A click keeps it open and gives it the keys. Only a click or a key takes the keys away from the note.
- Held and moved, it takes the line along, with what is inside. A black line shows where it lands, and its left end how far in.
- First what the line can be, four in a row of 36 pixels. Then what can be done with it, in rows of 32 pixels, 44 for a finger. Only what the line is now is grey, and what the pointer is on.
- What the line can't be is pale. What can't be done is left out.
- A finger taps the line to get the square. The command “Change or move this line” opens the menu by the keys.

## Movement

- **press**: Every button gives way a little when it is pressed.
- **out**: Small things that come or change.
- **soft-out**: Panels and questions that open.
