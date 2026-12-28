export type Kind = "strong" | "emphasis" | "struck" | "code" | "wiki" | "embed" | "link" | "image" | "url";

/** A piece of a line, and the marks around its words that a reader needn't see. */
export type Span = { kind: Kind; from: number; to: number; marks: [number, number][]; target: string };

const WORD = /[\p{L}\p{N}_]/u;
/** Ends before a sign that belongs to the sentence. A pair of brackets inside is part of it. */
const ADDRESS = /https?:\/\/[^\s<>\]]*(?:\([^\s<>()\]]*\)|[^\s<>\].,;:!?'"，。；：！？）])/y;
const LINK = /(!?)\[((?:\\.|[^\]\\])*)\]\((<[^>\n]*>|(?:[^\s()]|\([^\s()]*\))*)(?:\s+"[^"]*")?\)/y;
const WIKI = /(!?)\[\[((?:(?!\[\[|\]\]).)+)\]\]/y;
const KINDS: Record<string, Kind> = { "**": "strong", __: "strong", "*": "emphasis", _: "emphasis", "~~": "struck" };

/** Reads one line of markdown. A mark without its partner is plain text. */
export function inline(text: string): Span[] {
  const spans: Span[] = [];
  const open: { mark: string; at: number }[] = [];
  let linkEnds = -1;
  let afterLink = 0;
  const match = (pattern: RegExp, at: number) => {
    pattern.lastIndex = at;
    return pattern.exec(text);
  };
  for (let at = 0; at < text.length; ) {
    if (at === linkEnds) {
      at = afterLink;
      continue;
    }
    const sign = text[at]!;
    if (sign === "\\") {
      at += 2;
    } else if (sign === "`") {
      const mark = /`+/y;
      mark.lastIndex = at;
      const ticks = mark.exec(text)![0];
      const end = new RegExp(`(?<!\`)${ticks}(?!\`)`, "g");
      end.lastIndex = at + ticks.length;
      const closing = end.exec(text);
      if (closing) {
        const to = closing.index + ticks.length;
        spans.push({ kind: "code", from: at, to, marks: [[at, at + ticks.length], [closing.index, to]], target: "" });
        at = to;
      } else at += ticks.length;
    } else if (sign === "[" || (sign === "!" && text[at + 1] === "[")) {
      const wiki = match(WIKI, at);
      const link = wiki ? null : match(LINK, at);
      if (wiki) {
        const [all, bang, inside = ""] = wiki;
        const name = inside.split("|")[0]!;
        const shown = inside.length > name.length ? name.length + 1 : 0;
        const start = at + (bang ? 3 : 2);
        const to = at + all.length;
        spans.push({ kind: bang ? "embed" : "wiki", from: at, to, marks: [[at, start + shown], [to - 2, to]], target: name });
        at = to;
      } else if (link) {
        const [all, bang, words = "", target = ""] = link;
        const start = at + (bang ? 2 : 1);
        const end = start + words.length;
        const to = at + all.length;
        spans.push({ kind: bang ? "image" : "link", from: at, to, marks: [[at, start], [end, to]], target: target.replace(/^<|>$/g, "") });
        if (bang) at = to;
        else [at, linkEnds, afterLink] = [start, end, to];
      } else at++;
    } else if (sign === "h" && !WORD.test(text[at - 1] ?? " ") && match(ADDRESS, at)) {
      const to = ADDRESS.lastIndex;
      spans.push({ kind: "url", from: at, to, marks: [], target: text.slice(at, to) });
      at = to;
    } else if (sign === "*" || sign === "_" || (sign === "~" && text[at + 1] === "~")) {
      const mark = text[at + 1] === sign ? sign + sign : sign;
      const before = text[at - 1] ?? " ";
      const after = text[at + mark.length] ?? " ";
      const partner = open.findLastIndex((one) => one.mark === mark);
      const closes = partner >= 0 && open[partner]!.at + mark.length < at && before.trim() && !(sign === "_" && WORD.test(after));
      if (closes) {
        const from = open[partner]!.at;
        const to = at + mark.length;
        spans.push({ kind: KINDS[mark]!, from, to, marks: [[from, from + mark.length], [at, to]], target: "" });
        open.length = partner;
      } else if (after.trim() && !(sign === "_" && WORD.test(before))) open.push({ mark, at });
      at += mark.length;
    } else at++;
  }
  return spans;
}
