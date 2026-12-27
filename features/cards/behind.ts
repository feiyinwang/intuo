import { engine } from "../engine-link/link.ts";
import { findPart } from "../links/find-part.ts";
import { el } from "../look/dom.ts";
import { addressOf, picturesIn } from "../pictures/picture.ts";
import type { Behind } from "./tucked.ts";

const MOST = 2;

/** The words of a card that another was made from, and the note they are in. No words when it is gone. */
export async function wordsOf(path: string, { target, text }: Behind): Promise<{ path: string; text: string }> {
  if (text !== null) return { path, text };
  const found = await engine("peek", { link: target });
  const [, ...part] = target.split("#");
  return found && findPart(found.text.split("\n"), part.join("#")) === 0 ? found : { path, text: "" };
}

/** The first picture of each, side by side. Nothing when none has one. */
export function picturesBehind(path: string, behind: Behind[]): HTMLElement {
  const strip = el("div", { class: "card-picture pictures-behind" });
  const first = behind.slice(0, MOST);
  const show = (all: { path: string; text: string }[]) => {
    const images = all.flatMap(({ path, text }) => {
      const picture = text.split("\n").flatMap(picturesIn)[0];
      return picture ? [el("img", { src: addressOf(path, picture.source), alt: "", draggable: false })] : [];
    });
    for (const image of images) image.onerror = () => image.remove();
    strip.replaceChildren(...images);
  };
  show(first.map(({ text }) => ({ path, text: text ?? "" })));
  if (first.some(({ text }) => text === null)) void Promise.all(first.map((one) => wordsOf(path, one))).then(show, () => {});
  return strip;
}
