import { Facet } from "@codemirror/state";
import { pictureAddress } from "../engine-link/link.ts";
import { inline } from "../write/inline.ts";

const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|svg|heic|bmp|tiff)$/i;
const OUTSIDE = /^https?:/i;

/** The note an editor writes in. Pictures are looked for from there. */
export const notePath = Facet.define<string, string>({ combine: (paths) => paths[0] ?? "" });

export type Picture = { from: number; to: number; source: string };

/** The pictures a line shows. An embedded note is not one. */
export function picturesIn(line: string): Picture[] {
  if (!line.includes("![")) return [];
  return inline(line).flatMap(({ kind, from, to, target }) => {
    if (kind === "image" && OUTSIDE.test(target)) return [{ from, to, source: target }];
    const source = kind === "image" ? decoded(target) : target.split("#")[0]!.trim();
    return (kind === "image" || kind === "embed") && PICTURE.test(source) ? [{ from, to, source }] : [];
  });
}

function decoded(target: string): string {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

export function addressOf(note: string, source: string): string {
  return OUTSIDE.test(source) ? source : pictureAddress(`${note}\n${source}`);
}
