/** What the stories share: rows with a label, and the rules of a component. */
import { type Component, COMPONENTS } from "../components.ts";
import { el } from "../../features/look/dom.ts";

export const nothing = () => {};

export const rows = (parts: Record<string, Node[]>) =>
  el("div", { class: "s-rows" }, ...Object.entries(parts).map(([label, row]) => el("div", { class: "s-row" }, el("span", { class: "s-label" }, label), el("div", { class: "s-parts" }, ...row))));

/** What `components.ts` says about a component, for its page. */
export function rules(name: keyof typeof COMPONENTS): { docs: { description: { component: string } } } {
  const { made, not, example }: Component = COMPONENTS[name];
  const misuse = not.map(({ when, why, instead }) => `- **Not when:** ${when}. ${why} Use ${instead}.`);
  return { docs: { description: { component: [`Made in \`${made}\`.`, `\`\`\`ts\n${example}\n\`\`\``, ...(misuse.length ? [misuse.join("\n")] : [])].join("\n\n") } } };
}
