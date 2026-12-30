import { cardName } from "../../features/links/card-words.ts";
import { picturesIn } from "../../features/pictures/picture.ts";
import { headingLevel, isBlank } from "../../features/cards/read-cards.ts";
import { tuck } from "../../features/cards/tucked.ts";
import { noteName } from "../../features/search/note-name.ts";
import { inline } from "../../features/write/inline.ts";
import { itemTitle, listLine } from "../../features/write/list-line.ts";
import { linkLine } from "../../features/write/link-line.ts";
import { placeId, sourcesOf } from "../../features/write/place-id.ts";
import { plainWords } from "../../features/write/plain-words.ts";
import { titleAndRest } from "../../features/write/title-and-rest.ts";

/** One idea of a note. `own` are the lines with its words, `last` is where everything inside it ends. */
export type Dot = {
  id: number;
  form: "note" | "page" | "item" | "heading" | "paragraph";
  first: number;
  last: number;
  own: number[];
  parent: number;
  depth: number;
  kids: number[];
  /** How many levels are below it. */
  tall: number;
};

/** One link in a line that says where an idea came from or what it is linked to. `target` is the note and the part of it that the link names. */
export type Tie = { line: number; from: number; to: number | null; target: string; shown: string };

/** An idea that names another one, or a whole note. */
export type Link = { from: number; to: number };

export type Face = { title: string; words: string; mark: string; picture: string; code: boolean; page: string };

/** How this app wrote such lines before: `- ↔ [[#Time|Time]]: it runs longer`. */
const OLD_LINK = /^\s*(?:[-*+] )?↔ \[\[#/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const APART = /^(?:>|\|)/;
const LONE_LINK = /^\[\[[^\]]+\]\]$/;
const WORDS = /\S/;
const MARKERS = new Set("-*+0123456789");
/** What ends the name of a note in a link. */
const NAME_ENDS = new Set("[]|#");
const NOTE = 0;
/** Most ideas have nothing inside. They share this. */
const NONE: number[] = [];

/** An idea whose lines go on. Levels end the same way whether a note writes them as headings or as bullets. */
type Open = { id: number; heading: number; depth: number };

/** The ideas of one note, or of several whose lines stand after each other. */
export class Tree {
  readonly lines: string[];
  readonly dots: Dot[];
  readonly ties: Tie[] = [];
  /** Lines before the first idea, or all of them when there is none. */
  readonly lead: number[] = [];
  private readonly own: string | undefined;
  /** The dots of the other notes. */
  readonly pages: number[] = [];
  private names: (string | undefined)[] = [];
  private byName: Map<string, number[]> | undefined;
  private byMark: Map<string, number> | undefined;
  private found: Link[] | undefined;
  private namedLines = new Map<string, number[]>();
  private scanned = 0;

  /** `pages` are the lines with the name of a note, each before the lines of that note. With a `title` the lines before them are a note of that name, and the others stand apart from it. */
  constructor(lines: string[], pages: number[] = [], title?: string) {
    this.lines = lines;
    this.own = title;
    this.dots = [{ id: NOTE, form: "note", first: 0, last: lines.length - 1, own: [], parent: -1, depth: 0, kids: NONE, tall: 0 }];
    if (!pages.length || title !== undefined) this.read(NOTE, 0, pages[0] ?? lines.length);
    this.readPages(pages, 1);
  }

  /** Puts another note beside those that are here. The dots before keep their numbers. */
  addPage(title: string, lines: readonly string[]): void {
    const first = this.lines.length;
    for (const line of [title, ...lines]) this.lines.push(line);
    this.byName = this.byMark = this.found = undefined;
    this.readPages([first], this.dots.length);
  }

  /** Takes away the notes beside this one. The dots before them keep their numbers. */
  keepOwn(): void {
    const [first] = this.pages;
    if (first === undefined) return;
    const end = this.dot(first).first;
    this.dots.length = first;
    this.names.length = Math.min(this.names.length, first);
    this.lines.length = end;
    this.scanned = Math.min(this.scanned, end);
    this.pages.length = 0;
    this.byName = this.byMark = this.found = undefined;
    this.ties.splice(0, Infinity, ...this.ties.filter(({ line }) => line < end));
    this.namedLines = new Map([...this.namedLines].flatMap(([name, on]) => (on[0]! < end ? [[name, on.filter((line) => line < end)] as const] : [])));
  }

  /** `from` is the first dot that is new. */
  private readPages(pages: number[], from: number): void {
    const { lines } = this;
    for (const [index, first] of pages.entries()) {
      const until = pages[index + 1] ?? lines.length;
      const page = this.add("page", first, this.own === undefined ? NOTE : -1);
      this.pages.push(page);
      this.read(page, first + 1, until);
    }
    for (let id = this.dots.length - 1; id >= from; id--) {
      const parent = this.dots[this.dots[id]!.parent];
      if (!parent) continue;
      parent.tall = Math.max(parent.tall, this.dots[id]!.tall + 1);
      parent.last = Math.max(parent.last, this.dots[id]!.last);
    }
    for (const tie of this.ties) tie.to = this.find(tie.target, tie.from);
    this.tuck();
  }

  /** The cards of a page that another of its cards was made from lie inside that one, as they do on the page. */
  private tuck(): void {
    const onPage = (id: number) => this.dot(id).parent === NOTE || this.dots[this.dot(id).parent]?.form === "page";
    const pairs = this.ties.flatMap(({ line, from, to }): [number, number][] => {
      if (to === null || !onPage(to) || linkLine(this.lines[line]!) !== "From") return [];
      let holder = from;
      while (!onPage(holder)) holder = this.dot(holder).parent;
      return this.dot(holder).form !== "heading" && this.dot(holder).parent === this.dot(to).parent ? [[holder, to]] : [];
    });
    for (let line = 0; line < this.lines.length; line++) {
      const text = this.lines[line]!;
      if (!text.includes("|↗]]")) continue;
      for (const target of sourcesOf(text).filter((one) => one.startsWith("#"))) {
        const from = this.lastUpTo(line);
        const to = this.find(target, from);
        if (to === null || !onPage(to)) continue;
        let holder = from;
        while (!onPage(holder)) holder = this.dot(holder).parent;
        if (this.dot(holder).parent === this.dot(to).parent) pairs.push([holder, to]);
      }
    }
    const moved = tuck(pairs);
    for (const [held, holder] of moved) {
      const above = this.dot(this.dot(held).parent);
      above.kids = above.kids.filter((id) => id !== held);
      this.dot(held).parent = holder;
      const { kids } = this.dot(holder);
      this.dot(holder).kids = [...kids, held];
    }
    if (!moved.size) return;
    const settle = (id: number, depth: number): number => {
      const dot = this.dot(id);
      dot.depth = depth;
      dot.tall = Math.max(0, ...dot.kids.map((kid) => settle(kid, depth + 1) + 1));
      return dot.tall;
    };
    for (const { id, parent } of this.dots) if (parent < 0) settle(id, 0);
  }

  private add(form: Dot["form"], line: number, parent: number): number {
    const above = this.dots[parent];
    const id = this.dots.length;
    this.dots.push({ id, form, first: line, last: line, own: [line], parent, depth: above ? above.depth + 1 : 0, kids: NONE, tall: 0 });
    if (!above) return id;
    if (above.kids === NONE) above.kids = [id];
    else above.kids.push(id);
    return id;
  }

  dot(id: number): Dot {
    return this.dots[id]!;
  }

  /** The dot that starts on this line. */
  startingAt(line: number): number | null {
    const id = this.lastUpTo(line);
    return id > NOTE && this.dot(id).first === line ? id : null;
  }

  /** The last dot that starts on this line or before. They are in the order of the lines. */
  private lastUpTo(line: number): number {
    let [low, high] = [1, this.dots.length - 1];
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (this.dots[middle]!.first <= line) low = middle + 1;
      else high = middle - 1;
    }
    return high;
  }

  /** The note that an idea is in, when there are several. */
  pageOf(id: number): number {
    let at = id;
    while (at > NOTE && this.dot(at).form !== "page") at = this.dot(at).parent;
    return at;
  }

  isInside(id: number, top: number): boolean {
    for (let at = id; at >= 0; at = this.dot(at).parent) if (at === top) return true;
    return false;
  }

  name(id: number): string {
    return (this.names[id] ??= id === NOTE ? "" : this.nameFrom(this.lines[this.dot(id).first]!));
  }

  /** What a link to this idea says. Another idea of the same name needs the one above it too. */
  address(id: number): string {
    const name = this.name(id);
    const above = this.named(name).length > 1 ? this.name(this.dot(id).parent) : "";
    return above ? `${above}#${name}` : name;
  }

  /** Every link between the ideas that are here, from the very line that has it. */
  get links(): Link[] {
    if (this.found) return this.found;
    const here = new Set(["", this.own?.toLowerCase(), ...this.pages.map((page) => this.lines[this.dot(page).first]!.toLowerCase())]);
    // Most links lead to notes that are not here, so only lines where one may lead here are read closely.
    const lines = [...this.namedOn()].flatMap(([name, on]) => (here.has(name.split("/").at(-1)!.toLowerCase()) ? on : []));
    this.found = [];
    for (const line of [...new Set(lines)].sort((a, b) => a - b)) {
      let from = this.lastUpTo(line);
      while (this.dot(from).last < line && this.dot(from).parent >= NOTE) from = this.dot(from).parent;
      for (const { kind, target } of inline(this.lines[line]!)) {
        const to = kind === "wiki" ? this.meant(target, from) : null;
        if (to !== null && to !== from) this.found.push({ from, to });
      }
    }
    return this.found;
  }

  /** The names of other notes that the note itself links to. */
  get linkedNotes(): string[] {
    const end = this.pages.length ? this.dot(this.pages[0]!).first : this.lines.length;
    return [...this.namedOn()].flatMap(([name, [first]]) => (name && first! < end ? [name] : []));
  }

  /** On which lines a note is named after [[, for each name. Lines that came later are added. */
  private namedOn(): Map<string, number[]> {
    for (; this.scanned < this.lines.length; this.scanned++) {
      const line = this.lines[this.scanned]!;
      for (let at = line.indexOf("[["); at >= 0; at = line.indexOf("[[", at + 2)) {
        let end = at + 2;
        while (end < line.length && !NAME_ENDS.has(line[end]!)) end++;
        const name = line.slice(at + 2, end).trim();
        const on = this.namedLines.get(name);
        if (on) on.push(this.scanned);
        else this.namedLines.set(name, [this.scanned]);
      }
    }
    return this.namedLines;
  }

  title(id: number): string {
    return titleAndRest(this.lines[this.dot(id).first]!).title;
  }

  /** What a card shows of an idea, in the note's own words, from no more lines than fit on it. */
  face(id: number, most = 12): Face {
    const { own, form } = this.dot(id);
    const lines = own.slice(0, most).map((line) => this.lines[line]!);
    const code = lines.some((line) => FENCE.test(line));
    const words = lines.filter((line) => !FENCE.test(line));
    const { title, rest } = titleAndRest(words.join("\n"));
    const item = form === "item" ? listLine(words[0]!) : null;
    const lone = (item ? words[0]!.slice(item.start) : words[0]!).trim();
    const mark = item?.task ? (item.task === "x" ? "☑" : "☐") : item && /\d/.test(item.marker) ? item.marker : "";
    const picture = lines.map((line) => picturesIn(line)[0]?.source).find(Boolean) ?? "";
    return { title, words: rest.join("\n"), mark, picture, code, page: LONE_LINK.test(lone) ? inline(lone)[0]!.target : "" };
  }

  /** A picture without words is called by its file. */
  private nameFrom(line: string): string {
    const { title } = titleAndRest(line);
    return cardName(title) || noteName(picturesIn(line)[0]?.source ?? "") || title.replace(/[[\]|#]/g, "").trim();
  }

  private named(name: string): number[] {
    if (!this.byName) {
      this.byName = new Map();
      for (let id = 1; id < this.dots.length; id++) {
        const own = this.name(id);
        const same = this.byName.get(own);
        if (same) same.push(id);
        else this.byName.set(own, [id]);
      }
    }
    return this.byName.get(name) ?? [];
  }

  /** What a link means: the idea it names, else the whole note. */
  private meant(target: string, from: number): number | null {
    return this.find(target, from) ?? this.noteMeant(target, from) ?? null;
  }

  private noteMeant(target: string, from: number): number | undefined {
    const note = target.split("#")[0]!.trim();
    const named = note.split("/").at(-1)!.toLowerCase();
    return !note ? this.pageOf(from) : named === this.own?.toLowerCase() ? NOTE : this.pages.find((id) => this.lines[this.dot(id).first]!.toLowerCase() === named);
  }

  /** The idea a link means: one of the same note, or of another one that is here. */
  private find(target: string, from: number): number | null {
    const parts = target.split("#").slice(1).map((part) => part.trim());
    const page = this.noteMeant(target, from);
    if (page === undefined || !parts.length) return null;
    if (parts[0]!.startsWith("^")) {
      const line = this.marks().get(`${page} ${parts[0]!.slice(1).toLowerCase()}`);
      return line === undefined ? null : this.lastUpTo(line);
    }
    const above = parts.at(-2);
    const all = this.named(parts.at(-1)!).filter((id) => id !== from && this.pageOf(id) === page);
    return all.find((id) => !above || this.name(this.dot(id).parent) === above) ?? null;
  }

  /** The lines with a mark that links can point to, by note and mark. */
  private marks(): Map<string, number> {
    if (!this.byMark) {
      this.byMark = new Map();
      for (let line = 0; line < this.lines.length; line++) {
      const text = this.lines[line]!;
        const id = placeId(text)?.id.toLowerCase();
        const key = id && `${this.pageOf(this.lastUpTo(line))} ${id}`;
        if (key && !this.byMark.has(key)) this.byMark.set(key, line);
      }
    }
    return this.byMark;
  }

  /** Reads the lines of one note. Its ideas go under `base`. */
  private read(base: number, from: number, end: number): void {
    const { lines, dots } = this;
    const ofNote = dots.length;
    const open: Open[] = [{ id: base, heading: 0, depth: -1 }];
    const top = () => open.at(-1)!;
    const add = (form: Dot["form"], line: number, heading: number, depth: number) => open.push({ id: this.add(form, line, top().id), heading, depth });
    let written = 0;
    const close = (ends: (one: Open) => boolean) => {
      while (open.length > 1 && ends(top())) this.dot(open.pop()!.id).last = written;
    };
    let afterBlank = true;
    for (let at = this.start(from, end); at < end; at++) {
      const line = lines[at]!;
      const start = firstWord(line, 0);
      if (start < 0) {
        afterBlank = true;
        continue;
      }
      const level = line[0] === "#" ? headingLevel(line) : 0;
      const item = MARKERS.has(line[start]!) ? listLine(line) : null;
      const until = level || item ? at : this.blockEnd(at, end);
      if (level) {
        close((one) => one.depth >= 0 || one.heading >= level);
        add("heading", at, level, -1);
      } else if (item) {
        const title = (line.includes("#") && itemTitle(line)?.level) || 7;
        close((one) => one.depth > item.depth || (one.depth === item.depth && ((one.heading || 7) >= title || this.dot(one.id).parent === base)));
        if (!this.isLink(at, top().id, base) && firstWord(line, item.start) >= 0) add("item", at, title === 7 ? 0 : title, item.depth);
      } else {
        const text = !APART.test(line) && until === at;
        const goesOn = /^[ \t]|^!\[/.test(line) || (text && !afterBlank && this.dot(top().id).form === "paragraph");
        if (!goesOn) close((one) => one.depth >= 0);
        if (this.isLink(at, top().id, base)) {
          // It says something of the idea it is in, and is none of its words.
        } else if (text && top().id === base && (dots.length > ofNote || base !== NOTE)) add("paragraph", at, 0, 0);
        else if (top().id !== base) this.addWords(this.dot(top().id).own, at, until);
        else if (base === NOTE && dots.length === ofNote) this.addWords(this.lead, at, until);
      }
      at = until;
      written = at;
      afterBlank = false;
    }
    close(() => true);
  }

  private addWords(own: number[], first: number, until: number): void {
    for (let line = first; line <= until; line++) if (!isBlank(this.lines[line]!)) own.push(line);
  }

  /** Whether a line only links the idea it is in to others. */
  private isLink(line: number, from: number, base: number): boolean {
    const text = this.lines[line]!;
    if (from === base || !text.includes("[[") || !(linkLine(text) || OLD_LINK.test(text))) return false;
    for (const { kind, target, marks: [open, close] } of inline(text)) {
      if (kind === "wiki" && target.includes("#")) this.ties.push({ line, from, to: null, target, shown: text.slice(open![1], close![0]) });
    }
    return true;
  }

  /** The last line of a fence that starts here, else this line. */
  private blockEnd(at: number, end: number): number {
    const fence = FENCE.exec(this.lines[at]!)?.[1];
    if (!fence) return at;
    for (let line = at + 1; line < end; line++) if (this.lines[line]!.trim().startsWith(fence)) return line;
    return end - 1;
  }

  /** Properties are no ideas, and one heading over everything is the note's title. */
  private start(from: number, end: number): number {
    const { lines } = this;
    let start = from;
    if (from < end && /^---\s*$/.test(lines[from]!)) {
      const close = lines.findIndex((line, index) => index > from && /^---\s*$/.test(line));
      start = close < 0 || close >= end ? from : close + 1;
    }
    while (start < end && isBlank(lines[start]!)) start++;
    const title = start < end ? headingLevel(lines[start]!) : 0;
    if (!title) return start;
    for (let at = start + 1; at < end; at++) {
      const level = headingLevel(lines[at]!);
      if (level && level <= title) return start;
      at = level ? at : this.blockEnd(at, end);
    }
    return start + 1;
  }
}

/** Where the first sign that isn't a space stands. A long note asks this for each line. */
function firstWord(line: string, from: number): number {
  for (let at = from; at < line.length; at++) {
    const code = line.charCodeAt(at);
    if (code < 128 && code !== 32 && (code < 9 || code > 13)) return at;
    if (code > 127) {
      const rest = line.slice(at).search(WORDS);
      return rest < 0 ? -1 : at + rest;
    }
  }
  return -1;
}

/** Paragraphs of a note that has no cards yet, as pairs of first and last line. */
export function paragraphs(tree: Tree): [number, number][] {
  const found: [number, number][] = [];
  for (const line of tree.lead) {
    if (APART.test(tree.lines[line]!) || FENCE.test(tree.lines[line]!)) continue;
    const last = found.at(-1);
    if (last && last[1] === line - 1) last[1] = line;
    else found.push([line, line]);
  }
  return found;
}

const COMMON = new Set("about after again also another because been before being between could does each every first from have into just like longer made make more most much must only other over same should slowly some such than that their them then there these they thing this those through under very want well were what when where which while will with without would your".split(" "));

const READ_LINES = 3;
const JOINING = /[的了是在很和不我你他她它这那有就也都与及把被让]/;

/** The rarer words of an idea, to find others that share one. Chinese has no spaces, so there each two signs count. */
function rareWords(tree: Tree, id: number): Set<string> {
  const rare = new Set<string>();
  for (const line of tree.dot(id).own.slice(0, READ_LINES)) {
    for (const [word] of plainWords(tree.lines[line]!).toLowerCase().matchAll(/\p{Script=Han}+|[^\P{L}\p{Script=Han}]+/gu)) {
      if (/\p{Script=Han}/u.test(word)) {
        for (let at = 0; at + 1 < word.length; at++) if (!JOINING.test(word.slice(at, at + 2))) rare.add(word.slice(at, at + 2));
      } else if (word.length > 3 && !COMMON.has(word)) rare.add(word.replace(/s$/, ""));
    }
  }
  return rare;
}

/** For each of the others a rarer word it shares with this idea. A word that many of them have tells nothing. */
export function wordsShared(tree: Tree, id: number, others: number[]): Map<number, string> {
  const mine = rareWords(tree, id);
  const having = new Map<string, number[]>();
  for (const other of others) {
    for (const word of rareWords(tree, other)) {
      if (!mine.has(word)) continue;
      const same = having.get(word);
      if (same) same.push(other);
      else having.set(word, [other]);
    }
  }
  const shared = new Map<number, string>();
  for (const [word, ids] of [...having].sort((a, b) => a[1].length - b[1].length)) {
    if (ids.length > Math.max(2, others.length / 4)) break;
    for (const other of ids) if (!shared.has(other)) shared.set(other, word);
  }
  return shared;
}

const SMALL = new Set("the and for you are was not but his her him she has had can out who how its one two all day now got did get see off too any may way own our let put old new say said says goes going went come came comes take back down away still never".split(" "));

export function stem(word: string): string {
  const short = word.replace(/(?:ing|ed|es|s|e)$/, "");
  return short.length < 3 ? word : short.replace(/([^aeiou])\1$/, "$1");
}

const HAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** Common words of two signs and more. A single sign says too little anyway. */
const USUAL = new Set("我们 你们 他们 她们 它们 自己 大家 这个 那个 这些 那些 这里 那里 这样 那样 什么 怎么 为什么 一个 一些 一样 一下 一直 没有 不是 不会 不能 不要 可以 可能 应该 需要 因为 所以 但是 如果 虽然 然后 还是 还有 或者 而且 已经 从来 正在 以后 以前 时候 现在 今天 明天 昨天 就是 都是 也是 只是 知道 觉得 起来 出来 过来 回来".split(" "));
let segmenter: Intl.Segmenter | undefined;

/** Text in pieces, each a word or what is between two. Chinese and Japanese have no spaces, so their words are looked up. */
export function pieces(text: string): string[] {
  return text.split(/([\p{L}\p{N}]+)/u).filter(Boolean).flatMap((part) => {
    if (!HAN.test(part)) return [part];
    segmenter ??= new Intl.Segmenter("zh", { granularity: "word" });
    return [...segmenter.segment(part)].map(({ segment }) => segment);
  });
}

const tells = (word: string) => (HAN.test(word) ? word.length > 1 && !USUAL.has(word) : word.length > 2 && !COMMON.has(word) && !SMALL.has(word));

/** The telling words of an idea: how they compare, and how they are written. */
export function telling(tree: Tree, id: number): Map<string, string> {
  const found = new Map<string, string>();
  for (const line of tree.dot(id).own) for (const word of pieces(plainWords(tree.lines[line]!).toLowerCase())) {
    if (/[\p{L}\p{N}]/u.test(word) && tells(word) && !found.has(stem(word))) found.set(stem(word), word);
  }
  return found;
}
