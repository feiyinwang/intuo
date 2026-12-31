import { engine } from "../engine-link/link.ts";
import { isElsewhere, titleOf } from "../page/title.ts";

/** How a note is linked to from others. Null when no link can hold its name, or it is not among the notes. */
export async function linkName(path: string): Promise<string | null> {
  if (/[[\]|#^]/.test(path) || isElsewhere(path)) return null;
  const known = await engine("names", { query: titleOf(path), limit: 50 });
  return known.find((one) => one.path === path)?.link ?? path.replace(/\.md$/i, "");
}
