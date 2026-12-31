import type { Picture } from "./pictures.ts";
import type { Story, Words } from "./story.ts";

/** How the person wants it. `lines` are the ones to show, or null for all. */
export type Wishes = { fill: boolean; from: number; together: boolean; lines: Set<number> | null };

export type Style = { size: number; line: number; weight: number; tight: number; color: string };
/** One thing on the paper. `cut` is the part of a picture that shows, in its own pixels. */
export type Placed =
  | { kind: "words"; x: number; y: number; text: string; style: Style }
  | { kind: "picture"; x: number; y: number; width: number; height: number; picture: Picture; cut: { x: number; y: number; width: number; height: number }; frame: { x: number; y: number; width: number; height: number } };

export type Sheet = { height: number; paper: { x: number; y: number; width: number; height: number }; /** Where on the paper the line with the logo is. */ foot: number; under: number; things: Placed[] };
export type Layout = {
  sheets: Sheet[];
  /** Whether one upright picture could also fill the width. `spare` is how far it can then be moved, in pixels of the sheet. */
  canFill: boolean;
  spare: number;
  /** Whether pictures share a grid, or would. */
  canPart: boolean;
};

export type Measure = (text: string, style: Style) => number;
type Box = { x: number; y: number; width: number; height: number };

export const WIDTH = 1080;
/** More pictures than this nobody swipes through. */
export const MOST_SHEETS = 10;
const [SQUARE, TALL] = [1080, 1350];
const EDGE = { x: 70, y: 64 };
const MARGIN = 20;
const INSET = 52;
const FOOT = 112;
const SIGN = 52;
const PAPER = WIDTH - 2 * EDGE.x;
const ROOM = PAPER - 2 * MARGIN;
const BOTTOM = TALL - 2 * EDGE.y - FOOT;
const TOP_MOST = 820;
const TOP_LEAST = 420;
const GAP = 10;
/** A picture is drawn at most this much larger than it is. */
const LARGEST = 2;
/** From here a picture is a long screenshot, and goes on over several sheets at a width that can be read. */
const LONG = 2.4;
const LONG_WIDTH = 600;
/** On the wide sheet: where the paper starts, and on it the first words and the last. Below them X writes. */
const [WIDE_TOP, WIDE_START, WIDE_END] = [36, 112, 420];
const WIDE_PICTURE = 400;
const GRIDS = [0, 0, 560, 700, 820];
const STEP = 44;

const TITLE: Style = { size: 62, line: 72, weight: 600, tight: -1.6, color: "#0f0e0d" };
const ALONE: Style = { ...TITLE, size: 80, line: 92, tight: -2.4 };
const HEADING: Style = { ...TITLE, size: 44, line: 58, tight: -0.8 };
const TEXT: Style = { size: 39, line: 55, weight: 450, tight: 0, color: "#33312c" };

type Block = { kind: "pictures"; pictures: Picture[] } | { kind: "words"; lines: string[]; style: Style; indent: number; gap: number };

export function layOut(story: Story, pictures: Map<string, Picture | null>, wishes: Wishes, measure: Measure): Layout {
  const blocks: Block[] = [];
  const most = wishes.together ? 4 : 1;
  let canPart = false;
  let run: Picture[] | undefined;
  for (const part of story.parts) {
    if (wishes.lines && !wishes.lines.has(part.line)) continue;
    if (part.kind === "words") {
      run = undefined;
      blocks.push(wordsBlock(part, measure));
      continue;
    }
    const picture = pictures.get(part.address);
    if (!picture) continue;
    if (run) canPart = true;
    if (!run || run.length === most) blocks.push({ kind: "pictures", pictures: (run = []) });
    run.push(picture);
  }

  const first = blocks.findIndex(({ kind }) => kind === "pictures");
  const top = first < 0 ? undefined : (blocks.splice(first, 1)[0] as Extract<Block, { kind: "pictures" }>);
  if (story.title) {
    const style = !top && !blocks.length ? ALONE : TITLE;
    blocks.unshift({ kind: "words", lines: wrap(story.title, PAPER - 2 * INSET, style, measure), style, indent: 0, gap: 0 });
  }
  const single = top?.pictures.length === 1 ? top.pictures[0]! : undefined;
  if (single && !blocks.length && !isLong(single)) return { sheets: [alone(single)], canFill: false, spare: 0, canPart };

  const flow = new Flow();
  let [canFill, spare] = [false, 0];
  if (top && single && isLong(single)) blocks.splice(1, 0, top);
  else if (top) {
    const [title, next] = blocks;
    const words = title?.kind === "words" ? 34 + title.lines.length * title.style.line : 0;
    const more = next?.kind === "words" ? next.gap + Math.min(next.lines.length, 3) * next.style.line : 0;
    const most = Math.max(TOP_LEAST, Math.min(TOP_MOST, BOTTOM - MARGIN - words - more));
    spare = single ? Math.max(0, (ROOM * single.height) / single.width - most) : 0;
    canFill = spare > 0;
    if (single && canFill && wishes.fill) flow.fill(single, most, wishes.from);
    else flow.pictures(top.pictures, most);
  }
  for (const block of blocks) {
    if (flow.sheets.length > MOST_SHEETS) break;
    if (block.kind === "words") flow.words(block);
    else flow.pictures(block.pictures, BOTTOM - MARGIN);
  }
  return { sheets: flow.done(story.behind), canFill, spare, canPart };
}

/** One sheet twice as wide as high. X cuts any other shape to this and writes the title over the bottom, so nothing is said down there and the logo is on top. */
export function layOutWide(story: Story, pictures: Map<string, Picture | null>, { from, lines }: Wishes, measure: Measure): Sheet {
  const parts = story.parts.filter(({ line }) => !lines || lines.has(line));
  const picture = parts.flatMap((part) => (part.kind === "picture" ? (pictures.get(part.address) ?? []) : []))[0];
  const said = parts.filter((part) => part.kind === "words");
  const paper = { x: EDGE.x, y: WIDE_TOP, width: PAPER, height: WIDTH / 2 };
  const things: Placed[] = [];
  const isAlone = !story.title && !said.length;
  const beside = isAlone ? ROOM : WIDE_PICTURE;
  if (picture) {
    const frame = { x: PAPER - MARGIN - beside, y: WIDE_START, width: beside, height: paper.height - WIDE_START };
    const scale = Math.min(LARGEST, frame.width / picture.width, frame.height / picture.height);
    const isSmall = Math.max(frame.width / picture.width, frame.height / picture.height) > LARGEST;
    things.push(isSmall ? whole(picture, frame, picture.width * scale, picture.height * scale) : covering(picture, frame, from));
  }

  const width = PAPER - 2 * INSET - (picture ? beside : 0);
  let y = WIDE_START;
  const write = (all: string[], style: Style, indent: number) => {
    const room = Math.max(0, Math.floor((WIDE_END - y) / style.line));
    const shown = all.slice(0, room);
    if (shown.length && all.length > room) shown[room - 1] = shorten(shown[room - 1]!, width - indent, style, measure);
    for (const text of shown) {
      things.push({ kind: "words", x: INSET + indent, y, text, style });
      y += style.line;
    }
    return all.length <= room;
  };
  if (story.title) {
    const sizes = [ALONE, TITLE, HEADING].map((style) => ({ style, lines: wrap(story.title, width, style, measure) }));
    const { style, lines } = sizes.find(({ style, lines }) => lines.length * style.line <= WIDE_END - y) ?? sizes.at(-1)!;
    write(lines, style, 0);
  }
  for (const part of said) {
    const { lines, style, indent, gap } = wordsBlock(part, measure, width);
    if (things.some(({ kind }) => kind === "words")) y += gap;
    if (!write(lines, style, indent)) break;
  }
  return { height: WIDTH / 2, paper, foot: SIGN, under: story.behind ? 2 : 0, things };
}

function shorten(text: string, width: number, style: Style, measure: Measure): string {
  const all = [...signs.segment(text)].map(({ segment }) => segment);
  while (all.length && measure(`${all.join("").trimEnd()}…`, style) > width) all.pop();
  return `${all.join("").trimEnd()}…`;
}

/** Fills one sheet after the other. */
class Flow {
  readonly sheets: Placed[][] = [[]];
  private y = 0;

  private get here(): Placed[] {
    return this.sheets.at(-1)!;
  }

  /** Room of this height, on the next sheet when this one is full. */
  private room(height: number, gap: number, start: number): number {
    if (this.here.length && this.y + gap + height > BOTTOM) {
      this.sheets.push([]);
      this.y = 0;
    }
    const y = this.here.length ? this.y + gap : start;
    this.y = y + height;
    return y;
  }

  words({ lines, style, indent, gap }: Extract<Block, { kind: "words" }>): void {
    const above = this.here.at(-1)?.kind === "picture" ? 34 : gap;
    for (const [index, text] of lines.entries()) {
      // The first two lines stay together, and so do the last two.
      const together = Math.min(2, lines.length - index) * (index === 0 || index === lines.length - 2 ? 1 : 0) || 1;
      if (this.here.length && this.y + (index ? 0 : above) + together * style.line > BOTTOM) this.sheets.push([]);
      if (!this.here.length) this.y = 0;
      this.here.push({ kind: "words", x: INSET + indent, y: this.room(style.line, index ? 0 : above, INSET - 8), text, style });
    }
  }

  pictures(all: Picture[], most: number): void {
    const [one] = all;
    if (all.length > 1) {
      const y = this.room(GRIDS[all.length]!, 30, MARGIN);
      for (const [index, frame] of grid(all.length, y).entries()) this.here.push(covering(all[index]!, frame, 0.3));
    } else if (isLong(one!)) this.long(one!);
    else {
      const scale = Math.min(ROOM / one!.width, most / one!.height, LARGEST);
      const [width, height] = [one!.width * scale, one!.height * scale];
      const air = width < ROOM * 0.6 && height < most * 0.6 ? 40 : 0;
      const frame = { x: MARGIN, y: this.room(height + 2 * air, 30, MARGIN), width: ROOM, height: height + 2 * air };
      this.here.push(whole(one!, frame, width, height));
    }
  }

  fill(picture: Picture, height: number, from: number): void {
    this.here.push(covering(picture, { x: MARGIN, y: this.room(height, 0, MARGIN), width: ROOM, height }, from));
  }

  /** Fills what is left of this sheet, then whole ones. It gets a little narrower rather than leave a small rest for one more. */
  private long(picture: Picture): void {
    const full = BOTTOM - MARGIN;
    const left = this.here.length ? BOTTOM - this.y - 34 : full;
    const start = left < full / 2 ? full : left;
    const wanted = (LONG_WIDTH * picture.height) / picture.width;
    const sheets = Math.max(1, Math.round((wanted - start) / full) + 1);
    const height = Math.min(wanted, start + (Math.min(sheets, MOST_SHEETS) - 1) * full);
    const scale = height / picture.height;
    for (let done = 0; done < height - 1; ) {
      const piece = Math.min(done ? full : start, height - done);
      const frame = { x: MARGIN, y: this.room(piece, 34, MARGIN), width: ROOM, height: piece };
      this.here.push({ ...whole(picture, frame, picture.width * scale, piece), cut: { x: 0, y: done / scale, width: picture.width, height: piece / scale } });
      done += piece;
    }
  }

  done(behind: number): Sheet[] {
    const several = this.sheets.length > 1;
    const height = several || this.y + FOOT > SQUARE - 2 * EDGE.y ? TALL : SQUARE;
    return this.sheets.map((things, index) => ({
      height,
      paper: { x: EDGE.x, y: EDGE.y, width: PAPER, height: height - 2 * EDGE.y },
      foot: height - 2 * EDGE.y - SIGN,
      under: behind ? 2 : index < this.sheets.length - 1 ? 1 : 0,
      things,
    }));
  }
}

/** Only a picture: the paper takes its shape. */
function alone(picture: Picture): Sheet {
  const scale = Math.min(ROOM / picture.width, (BOTTOM - MARGIN) / picture.height, LARGEST);
  const [width, height] = [picture.width * scale, picture.height * scale];
  const paper = { width: Math.max(width, 480) + 2 * MARGIN, height: height + MARGIN + FOOT };
  const sheet = paper.height > SQUARE - 2 * EDGE.y ? TALL : SQUARE;
  const frame = { x: MARGIN, y: MARGIN, width: paper.width - 2 * MARGIN, height };
  return { height: sheet, paper: { ...paper, x: (WIDTH - paper.width) / 2, y: (sheet - paper.height) / 2 }, foot: paper.height - SIGN, under: 0, things: [whole(picture, frame, width, height)] };
}

const isLong = ({ width, height }: Picture) => height / width > LONG && width >= 200;

function whole(picture: Picture, frame: Box, width: number, height: number): Extract<Placed, { kind: "picture" }> {
  return { kind: "picture", picture, frame, x: frame.x + (frame.width - width) / 2, y: frame.y + (frame.height - height) / 2, width, height, cut: { x: 0, y: 0, width: picture.width, height: picture.height } };
}

/** Fills the frame. `from` says what stays when it is too long or too wide: 0 is the start, 1 the end. */
function covering(picture: Picture, frame: Box, from: number): Placed {
  const scale = Math.max(frame.width / picture.width, frame.height / picture.height);
  const [width, height] = [frame.width / scale, frame.height / scale];
  return { kind: "picture", picture, frame, ...frame, cut: { x: (picture.width - width) / 2, y: (picture.height - height) * from, width, height } };
}

/** Two side by side, three with the first one tall, four in a square. */
function grid(count: number, y: number): Box[] {
  const height = GRIDS[count]!;
  const [half, low] = [(ROOM - GAP) / 2, (height - GAP) / 2];
  const at = (column: number, row: number, tall: boolean): Box => ({ x: MARGIN + column * (half + GAP), y: y + row * (low + GAP), width: half, height: tall ? height : low });
  if (count === 2) return [at(0, 0, true), at(1, 0, true)];
  if (count === 3) return [at(0, 0, true), at(1, 0, false), at(1, 1, false)];
  return [at(0, 0, false), at(1, 0, false), at(0, 1, false), at(1, 1, false)];
}

function wordsBlock({ text, depth, heading }: Words, measure: Measure, width = PAPER - 2 * INSET): Extract<Block, { kind: "words" }> {
  const [style, indent] = [heading ? HEADING : TEXT, Math.min(depth, 4) * STEP];
  return { kind: "words", lines: wrap(text, width - indent, style, measure), style, indent, gap: heading ? 34 : 24 };
}

const words = new Intl.Segmenter(undefined, { granularity: "word" });
const signs = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Breaks between words, also in languages without spaces, and never before a comma or a full stop. */
export function wrap(text: string, width: number, style: Style, measure: Measure): string[] {
  const pieces: string[] = [];
  for (const { segment, isWordLike } of words.segment(text)) {
    if (pieces.length && !isWordLike && !/^[\s(\[{“‘「『（《]/.test(segment)) pieces[pieces.length - 1] += segment;
    else pieces.push(segment);
  }
  const lines: string[] = [];
  let line = "";
  const add = (piece: string) => {
    if (measure((line + piece).trimEnd(), style) <= width) line += piece;
    else {
      if (line.trim()) lines.push(line.trimEnd());
      line = piece.trimStart();
    }
  };
  for (const piece of pieces) {
    if (measure(piece, style) <= width) add(piece);
    else for (const { segment } of signs.segment(piece)) add(segment);
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}
