import type { Extension } from "@codemirror/state";
import { backlinks } from "./backlinks.ts";
import { completeLinks } from "./complete.ts";
import { follow } from "./follow.ts";
import { peek } from "./peek.ts";
import { toCard } from "./to-card.ts";

/** Everything links do in the text of a note. */
export function links(path: string): Extension {
  return [completeLinks, toCard(path), follow(path), peek, backlinks(path)];
}
