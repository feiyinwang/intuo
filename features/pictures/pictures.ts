import type { Extension } from "@codemirror/state";
import { addPictures } from "./add-pictures.ts";
import { notePath } from "./picture.ts";
import { showPictures } from "./show-pictures.ts";

/** Shows pictures, and takes new ones, in any editor on a note. */
export function pictures(path: string): Extension {
  return [notePath.of(path), showPictures, addPictures];
}
