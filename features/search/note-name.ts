/** A name every system can store: no slashes or colons, no dot in front. */
export function noteName(typed: string): string {
  return typed.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").replace(/\.md$/i, "");
}
