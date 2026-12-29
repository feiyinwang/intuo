import { el } from "../../features/look/dom.ts";
import { calm, spring } from "../../features/look/motion.ts";
import { EDGES, type Layout, type Plate, type Spot } from "./layout.ts";
import type { Link, Tree } from "./tree.ts";

export type Scene = {
  tree: Tree;
  layout: Layout;
  /** Which plate has the ideas on the table. */
  table: number;
  root: number;
  guests: number[];
  /** Links between dots that are drawn. */
  links: Link[];
  /** What is on each plate, in words. */
  planes: string[];
  /** Ideas on the table now. */
  level: Set<number>;
  /** The idea whose way up and whose inside are lit. */
  lit: number | null;
  /** The held idea and a second one picked for it. */
  pair: [number, number] | null;
  name: (id: number) => string;
  /** Whether an idea shows its name when there is room for it. */
  named: (id: number) => boolean;
};
type On = { point: (id: number | null) => void; pick: (id: number) => void; plate: (index: number) => void };

const GLIDE = 460;
const MOST_MOVING = 400;
/** How far the name of a plate stands above its middle. */
const NAME_RISES = 62;
/** How near a dot counts as on it. A plate full of dots must keep room to be clicked itself. */
const REACH = matchMedia("(pointer: coarse)").matches ? 24 : 14;
const SVG = "http://www.w3.org/2000/svg";
/** From back to front. The names are the classes in map.css. */
const LAYERS = ["ground", "over", "edge", "lines", "under", "way", "ties", "tie", "far", "deep", "here", "warm", "lit", "guest", "guest-in", "top"] as const;
type Layer = (typeof LAYERS)[number];

/** The levels as plates in space, with a dot for each idea. */
export class Plates {
  readonly dom = el("div", { class: "map-plates", tabIndex: 0, role: "group", ariaLabel: "Map" });
  private svg = document.createElementNS(SVG, "svg");
  private paths = new Map<Layer, SVGPathElement>();
  private labels = el("div", { class: "map-labels" });
  private scene: Scene | undefined;
  /** Where each dot is drawn right now. */
  private now = new Map<number, Spot>();
  private frame = 0;
  private pointed: number | null = null;
  /** The plate under the pointer, when no dot is. */
  private over: number | null = null;

  constructor(on: On) {
    for (const layer of LAYERS) {
      const path = this.svg.appendChild(document.createElementNS(SVG, "path"));
      path.setAttribute("class", `map-${layer}`);
      this.paths.set(layer, path);
    }
    this.svg.setAttribute("aria-hidden", "true");
    this.dom.append(this.svg, this.labels);
    const point = (id: number | null) => {
      if (id === this.pointed) return;
      this.pointed = id;
      this.dom.ariaLabel = id === null ? "Map" : this.scene!.name(id);
      on.point(id);
    };
    this.dom.onpointermove = (event) => {
      if (event.pointerType !== "mouse") return;
      const id = this.nearest(event);
      this.hover(id === null ? this.plateAt(event) : null);
      point(id);
    };
    this.dom.onpointerleave = () => {
      this.hover(null);
      point(null);
    };
    this.dom.onblur = () => point(null);
    this.dom.onclick = (event) => {
      const id = this.nearest(event);
      const plate = this.plateAt(event);
      if (id !== null) on.pick(id);
      else if (plate !== null) on.plate(plate);
    };
    this.dom.onkeydown = (event) => {
      if (event.key === "Enter" && this.pointed !== null) on.pick(this.pointed);
      else if (event.key.startsWith("Arrow")) point(this.beside(event.key));
      else if (event.key.startsWith("Page")) on.plate(Math.max(1, Math.min(this.scene!.layout.plates.length - 1, this.scene!.table + (event.key === "PageDown" ? 1 : -1))));
      else return;
      event.preventDefault();
    };
  }

  show(scene: Scene): void {
    const moves = this.scene !== undefined && !calm.matches && this.moved(scene);
    const before = this.now;
    this.scene = scene;
    cancelAnimationFrame(this.frame);
    const { spots } = scene.layout;
    if (!moves) {
      this.now = spots;
      return this.draw();
    }
    const from = new Map<number, Spot>();
    for (const [id, spot] of spots) {
      let start = id;
      while (start >= 0 && !before.has(start)) start = scene.tree.dot(start).parent;
      from.set(id, before.get(start) ?? spot);
    }
    const began = performance.now();
    const turn = (time: number) => {
      const part = Math.min(1, Math.max(0, time - began) / GLIDE);
      const done = spring(part);
      this.now = part === 1 ? spots : new Map([...spots].map(([id, { x, y, many }]) => {
        const start = from.get(id)!;
        return [id, { x: start.x + (x - start.x) * done, y: start.y + (y - start.y) * done, many }];
      }));
      this.draw();
      if (part < 1) this.frame = requestAnimationFrame(turn);
    };
    turn(began);
  }

  /** Lights the level under the pointer when a carried card can go there. */
  aim(event: MouseEvent | null, can: (plate: number) => boolean): number | null {
    const plate = event && this.plateAt(event);
    const good = plate !== null && can(plate) ? plate : null;
    this.hover(good);
    return good;
  }

  /** After the note was read again its dots have other numbers. */
  renumber(next: (id: number) => number | null): void {
    this.now = new Map([...this.now].flatMap(([id, spot]) => {
      const now = next(id);
      return now === null ? [] : [[now, spot] as const];
    }));
    this.pointed = null;
  }

  close(): void {
    cancelAnimationFrame(this.frame);
  }

  private moved({ layout: { spots, scale } }: Scene): boolean {
    if (spots.size > MOST_MOVING || scale !== this.scene!.layout.scale) return false;
    for (const [id, { x, y }] of spots) {
      const now = this.now.get(id);
      if (!now || now.x !== x || now.y !== y) return true;
    }
    return false;
  }

  private draw(): void {
    const { tree, layout, table, root, guests, links, planes, level, lit, pair, name, named } = this.scene!;
    const { now } = this;
    const drawn: Record<Layer, string> = { ground: "", over: "", edge: "", lines: "", under: "", way: "", ties: "", tie: "", far: "", deep: "", here: "", warm: "", lit: "", guest: "", "guest-in": "", top: "" };
    const way = new Set<number>();
    for (let id = lit ?? -1; id >= 0; id = tree.dot(id).parent) way.add(id);
    const strong = new Set(pair ?? (lit === null ? [] : [lit]));
    const away = new Set(guests);
    const tied = new Set<number>();

    for (const plate of layout.plates) drawn.ground += outline(plate, layout.scale);
    const edge = layout.plates[table];
    if (edge) drawn.edge = outline(edge, layout.scale);
    const over = layout.plates[this.over ?? -1];
    if (over) drawn.over = outline(over, layout.scale);
    for (const { from, to } of links) {
      const mine = !pair && lit !== null && lit !== root && (tree.isInside(from, lit) || tree.isInside(to, lit));
      if (mine) for (const id of [from, to]) tied.add(id);
      drawn[mine ? "tie" : "ties"] += away.has(from) === away.has(to) ? this.arc(from, to) : this.fall(from, to);
    }
    if (pair) drawn.tie += this.arc(...pair);

    const shown: { id: number; spot: Spot; how: string }[] = [];
    for (const [id, spot] of now) {
      const { parent } = tree.dot(id);
      const below = lit !== null && lit !== root && id !== lit && tree.isInside(id, lit);
      const up = lit !== null && way.has(id);
      if (now.has(parent) && !away.has(id) && id !== root) drawn[pair ? "lines" : up ? "way" : below ? "under" : "lines"] += this.fall(parent, id);
      const warm = !pair && (up || below || tied.has(id));
      const dot = `M${at(spot)}h0`;
      if (id === root) drawn.top += dot;
      else if (away.has(id)) for (const layer of ["guest", "guest-in"] as const) drawn[layer] += dot;
      else drawn[strong.has(id) ? "lit" : warm ? "warm" : level.has(id) ? "here" : spot.many ? "far" : "deep"] += dot;
      const asks = lit !== null && parent === lit && tree.dot(lit).kids.length <= 6;
      if (id === root ? root > 0 : strong.has(id) || (up && !pair) || asks || (away.has(id) && tied.has(id)) || named(id)) shown.push({ id, spot, how: id === root ? "root" : strong.has(id) ? "lit" : level.has(id) ? "" : "deep" });
    }
    for (const [layer, path] of this.paths) path.setAttribute("d", drawn[layer]);
    const names = planes.map((words, index) => {
      const plane = el("span", { class: "map-plane" }, words);
      plane.style.top = `${(layout.plates[index]!.y - NAME_RISES * layout.scale).toFixed(1)}px`;
      return plane;
    });
    this.labels.replaceChildren(...names, ...withRoom(shown.map((one) => ({ ...one, words: name(one.id) })), [...level].flatMap((id) => now.get(id) ?? [])).map(({ spot, how, words }) => {
      const label = el("span", { class: `map-label ${how}` }, words);
      label.style.transform = `translate(${(spot.x + 12).toFixed(1)}px, ${(spot.y - 10).toFixed(1)}px)`;
      label.style.maxWidth = `${Math.max(90, layout.spots.get(root)!.x * 2 - spot.x - 20).toFixed(0)}px`;
      return label;
    }));
  }

  /** A line from one level to another. */
  private fall(a: number, b: number): string {
    const [p, q] = [this.now.get(a)!, this.now.get(b)!];
    const middle = ((p.y + q.y) / 2).toFixed(1);
    return `M${at(p)}C${p.x.toFixed(1)} ${middle} ${q.x.toFixed(1)} ${middle} ${at(q)}`;
  }

  private arc(a: number, b: number): string {
    const [p, q] = [this.now.get(a), this.now.get(b)];
    if (!p || !q) return "";
    const deep = 22 + Math.hypot(q.x - p.x, q.y - p.y) * 0.12;
    return `M${at(p)}Q${((p.x + q.x) / 2).toFixed(1)} ${((p.y + q.y) / 2 + deep).toFixed(1)} ${at(q)}`;
  }

  private hover(plate: number | null): void {
    if (plate === this.over) return;
    this.over = plate;
    this.dom.classList.toggle("over", plate !== null);
    this.draw();
  }

  private plateAt(event: MouseEvent): number | null {
    const { plates, scale } = this.scene!.layout;
    const box = this.dom.getBoundingClientRect();
    const index = plates.findIndex(({ x, y, size }) => {
      const [across, down] = [event.clientX - box.left - x, event.clientY - box.top - y];
      const [[ax, ay], [bx, by]] = EDGES;
      const turn = ax * by - ay * bx;
      const [a, b] = [(across * by - down * bx) / turn, (down * ax - across * ay) / turn];
      return Math.max(Math.abs(a), Math.abs(b)) <= (size * scale) / 2;
    });
    return index < 0 ? null : index;
  }

  private nearest(event: MouseEvent): number | null {
    const box = this.dom.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    let best: number | null = null;
    let least = REACH;
    for (const [id, spot] of this.now) {
      const far = Math.hypot(spot.x - x, spot.y - y);
      if (far < least) [best, least] = [id, far];
    }
    return best;
  }

  /** The next dot for an arrow key: up and down go through the levels, left and right along one. */
  private beside(key: string): number {
    const { tree, root } = this.scene!;
    const from = this.pointed ?? root;
    const { parent, kids, depth } = tree.dot(from);
    if (key === "ArrowUp") return this.now.has(parent) ? parent : from;
    if (key === "ArrowDown") return kids.find((id) => this.now.has(id)) ?? from;
    const row = [...this.now.keys()].filter((id) => tree.dot(id).depth === depth).sort((a, b) => a - b);
    return row[row.indexOf(from) + (key === "ArrowRight" ? 1 : -1)] ?? from;
  }
}

/** Leaves out names that would lie over another one or over a dot. The lit ones always stay. */
function withRoom<T extends { spot: Spot; how: string; words: string }>(labels: T[], dots: Spot[]): T[] {
  const placed: T[] = [];
  const wide = ({ words }: T) => [...words].reduce((sum, sign) => sum + (sign > "\u2e80" ? 15 : 8), 16);
  const over = (a: T, b: T) => Math.abs(a.spot.y - b.spot.y) < 18 && a.spot.x < b.spot.x + wide(b) && b.spot.x < a.spot.x + wide(a);
  const covers = (one: T) => dots.some(({ x, y }) => Math.abs(y - one.spot.y) < 10 && x > one.spot.x && x < one.spot.x + wide(one));
  for (const label of labels.toSorted((a, b) => Number(Boolean(b.how)) - Number(Boolean(a.how)))) if (label.how || (!covers(label) && !placed.some((one) => over(one, label)))) placed.push(label);
  return placed;
}

const at = ({ x, y }: { x: number; y: number }) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** A plate with round corners. */
function outline({ x, y, size }: Plate, scale: number): string {
  const half = (size * scale) / 2;
  const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => ({ x: x + half * (a * EDGES[0][0] + b * EDGES[1][0]), y: y + half * (a * EDGES[0][1] + b * EDGES[1][1]) }));
  const round = size < 1 ? 5 : 9;
  const toward = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const long = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const part = Math.min(round, long / 3) / long;
    return at({ x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part });
  };
  return `${corners.map((corner, index) => `${index ? "L" : "M"}${toward(corner, corners[(index + 3) % 4]!)}Q${at(corner)} ${toward(corner, corners[(index + 1) % 4]!)}`).join("")}Z`;
}
