/** Reads the app's own style files, so nothing on the page about them is typed by hand. */
import app from "../../app/ui/main.css?inline";
import map from "../../plugins/map/map.css?inline";

type Use = { selector: string; property: string; value: string };
const uses: Use[] = [];

function read(rules: CSSRuleList, above = ""): void {
  for (const rule of rules) {
    const own = rule instanceof CSSStyleRule ? rule.selectorText : "";
    const selector = own.includes("&") ? own.replaceAll("&", above) : `${above} ${own}`.trim();
    if ("style" in rule && !(rule instanceof CSSFontFaceRule) && !(rule instanceof CSSKeyframeRule)) {
      // Longhands of a shorthand with a variable in it are empty, so the text is read.
      for (const part of (rule.style as CSSStyleDeclaration).cssText.split(/;\s*/)) {
        const colon = part.indexOf(":");
        if (colon > 0) uses.push({ selector, property: part.slice(0, colon).trim(), value: part.slice(colon + 1).trim() });
      }
    }
    if ("cssRules" in rule && !(rule instanceof CSSKeyframesRule)) read(rule.cssRules as CSSRuleList, selector);
  }
}
for (const text of [app, map]) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text.replace(/@font-face\s*{[^}]*}/g, ""));
  read(sheet.cssRules);
}

/** The app's variables whose value passes, in the order they are written. */
export function variables(wanted: (value: string) => boolean): string[] {
  return [...new Set(uses.filter(({ selector, property, value }) => /^:root|^\.missing$/.test(selector) && property.startsWith("--") && wanted(value)).map(({ property }) => property))];
}

export type Value = { value: string; where: string[] };

/** Every value that something gives this property, the most used first. */
export function valuesOf(pick: (use: Use) => string | undefined): Value[] {
  const found = new Map<string, string[]>();
  for (const use of uses) {
    const value = pick(use);
    if (value) found.set(value, [...(found.get(value) ?? []), use.selector]);
  }
  return [...found].map(([value, where]) => ({ value, where })).sort((a, b) => b.where.length - a.where.length);
}

/** How often a variable is used. */
export function countOf(variable: string): number {
  return uses.filter(({ value }) => new RegExp(`var\\(${variable}[,)]`).test(value)).length;
}
