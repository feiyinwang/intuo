import type { Extension } from "@codemirror/state";
import { addPictures } from "./add-pictures.ts";
import { notePath } from "./picture.ts";
import { type Showing, showPictures } from "./show-pictures.ts";

/** Shows pictures, and takes new ones, in any editor on a note. */
export function pictures(path: string, showing: Showing): Extension {
  return [notePath.of(path), showPictures(showing), addPictures];
}
