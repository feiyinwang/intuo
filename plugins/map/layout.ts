import type { Tree } from "./tree.ts";

export type Spot = { x: number; y: number; many: boolean };
export type Plate = { x: number; y: number; size: number };
export type Layout = {
  spots: Map<number, Spot>;
  plates: Plate[];
  /** Which plate has the linked ideas of other pages, below the levels of the topic. 0 when there are none. */
  linked: number;
  /** How many levels there are below those drawn. */
  below: number;
  scale: number;
};

/** The two edges of a plate that lies in space. */
export const EDGES = [[184, -84], [276, 64]] as const;
const WIDTH = 580;
const ABOVE = 96;
const UNDER = 112;
const GAPS = [0, 224, 224, 182];
const LARGEST = 1.15;
const CROWDED = 24;
/** More dots than this on one level can't be told apart, so it isn't drawn. */
const MOST_ON_LEVEL = 400;
const GOLDEN = 0.618;

/** Where each dot of the topic and of the levels below it is drawn. `guests` are linked ideas of other topics. */
export function layout(tree: Tree, root: number, guests: number[], width: number, height: number, levels: number): Layout {
  const { tall } = tree.dot(root);
  const linked = guests.length ? 1 : 0;
  const deep = Math.min(levels - linked, Math.max(1, readable(tree, root)));
  const gap = GAPS[deep + linked]!;
  const natural = ABOVE + gap * (deep + linked) + UNDER;
  const scale = Math.min(width / WIDTH, height / natural, LARGEST);
  const [center, top] = [width / 2, (height - natural * scale) / 2 + ABOVE * scale];
  const spots = new Map([[root, { x: center, y: top, many: false }]]);
  const plates = [{ x: center, y: top, size: 0.3 }];
  const place = (id: number, across: number, along: number, level: number, many: boolean) => {
    const [a, b] = [(across - 0.5) * scale, (along - 0.5) * scale];
    spots.set(id, { x: center + a * EDGES[0][0] + b * EDGES[1][0], y: top + gap * scale * level + a * EDGES[0][1] + b * EDGES[1][1], many });
  };

  let row = [{ id: root, from: 0, to: 1 }];
  for (let level = 1; level <= deep; level++) {
    const count = row.reduce((sum, one) => sum + tree.dot(one.id).kids.length, 0);
    // Few lie in three rows. Many are spread, so that no two stand in one line.
    const across = (nth: number) => (count > 12 ? 0.08 + 0.84 * ((nth * GOLDEN) % 1) : [0.15, 0.5, 0.85][nth % 3]!);
    const next: typeof row = [];
    for (const { id, from, to } of row) {
      const { kids } = tree.dot(id);
      const wide = (to - from) / Math.max(kids.length, 1);
      for (const [index, kid] of kids.entries()) {
        const start = from + index * wide;
        place(kid, across(next.length), start + wide / 2, level, count > CROWDED);
        next.push({ id: kid, from: start, to: start + wide });
      }
    }
    if (next.length || level === 1) plates.push({ x: center, y: top + gap * scale * level, size: 1.12 });
    row = next;
  }
  for (const [index, id] of guests.entries()) place(id, [0.25, 0.75, 0.5][index % 3]!, (index + 0.5) / guests.length, deep + 1, false);
  if (linked) plates.push({ x: center, y: top + gap * scale * (deep + 1), size: 1.12 });
  return { spots, plates, linked: linked && plates.length - 1, below: tall - deep, scale };
}

function readable(tree: Tree, root: number): number {
  let levels = 0;
  for (let row = tree.dot(root).kids; row.length && (row.length <= MOST_ON_LEVEL || !levels); row = row.flatMap((id) => tree.dot(id).kids)) levels++;
  return levels;
}
