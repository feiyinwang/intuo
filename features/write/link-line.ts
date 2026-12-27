const LINK_LINE = /^\s*(?:[-*+] |\d+[.)] )?(From|Linked to) (?=.*\[\[[^\]|]*#[^\]]+\]\])/;

/** Whether a line only says where a card came from or what it is linked to, as this app writes it. */
export function linkLine(line: string): "From" | "Linked to" | null {
  return (LINK_LINE.exec(line)?.[1] as "From" | "Linked to" | undefined) ?? null;
}
