/** A note is called what its file is called. */
export function titleOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1).replace(/\.(?:md|markdown)$/i, "");
}

/** Whether a note is a file the person opened from outside the notes folder. It goes by its whole path. */
export function isElsewhere(path: string): boolean {
  return path.startsWith("/");
}

/** A folder as a person knows it. */
export function folderName(folder: string): string {
  return folder.replace(/^\/Users\/[^/]+/, "~");
}
