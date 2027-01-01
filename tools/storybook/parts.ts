/** What the stories share: rows with a label, and the rules of a component. */
import { type Component, COMPONENTS } from "../components.ts";
import { el } from "../../features/look/dom.ts";
import { openPage, type Page } from "../../features/page/page.ts";

export const nothing = () => {};

export const rows = (parts: Record<string, Node[]>) =>
  el("div", { class: "s-rows" }, ...Object.entries(parts).map(([label, row]) => el("div", { class: "s-row" }, el("span", { class: "s-label" }, label), el("div", { class: "s-parts" }, ...row))));

/** What `components.ts` says about a component, for its page. */
export function rules(name: keyof typeof COMPONENTS): { docs: { description: { component: string } } } {
  const { made, not, example }: Component = COMPONENTS[name];
  const misuse = not.map(({ when, why, instead }) => `- **Not when:** ${when}. ${why} Use ${instead}.`);
  return { docs: { description: { component: [`Made in \`${made}\`.`, `\`\`\`ts\n${example}\n\`\`\``, ...(misuse.length ? [misuse.join("\n")] : [])].join("\n\n") } } };
}

/** Waits for a part of the page that comes by itself. */
export async function part<T extends Element = HTMLElement>(find: () => T | null | undefined): Promise<T> {
  for (let tries = 0; tries < 100; tries++) {
    const found = find();
    if (found) return found;
    await new Promise((later) => setTimeout(later, 50));
  }
  throw new Error("It did not come");
}

/** A page by itself, as it opens. */
export const aPage = (path: string, height = "620px") => ({
  parameters: { layout: "fullscreen", docs: { story: { inline: false, height } } },
  loaders: [async () => ({ page: await openPage(path) })],
  render: (_args: unknown, { loaded }: { loaded: Record<string, any> }) => el("div", { class: "s-page" }, (loaded.page as Page).dom),
});
