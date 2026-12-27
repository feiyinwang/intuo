import { engine } from "../engine-link/link.ts";
import { titleOf } from "../page/title.ts";

/** How a note is linked to from others. Null when no link can hold its name. */
export async function linkName(path: string): Promise<string | null> {
  if (/[[\]|#^]/.test(path)) return null;
  const known = await engine("names", { query: titleOf(path), limit: 50 });
  return known.find((one) => one.path === path)?.link ?? path.replace(/\.md$/i, "");
}
