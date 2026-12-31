import { type Measure, type Sheet, type Style, WIDTH } from "./layout.ts";

/** A shared picture is always light, also when the app is dark. */
const GROUND = "#efe8d8";
const PAPER = "#ffffff";
const LEAF = "#f7f6f4";
const INK = "#0f0e0d";
const SOFT = "#64615b";
const CORNER = 40;
const PICTURE_CORNER = 24;
const LEAVES = [{ turn: 2, x: 10, y: -8 }, { turn: -1.8, x: -10, y: 6 }];
/** The four bars of the logo: width and strength. */
const BARS = [[4, 0.2], [6.5, 0.36], [8, 0.62], [10.5, 1]] as const;
const NAME: Style = { size: 38, line: 44, weight: 600, tight: -1.2, color: INK };
const SMALL: Style = { size: 30, line: 36, weight: 450, tight: 0, color: SOFT };

const newCanvas = (height: number) => Object.assign(document.createElement("canvas"), { width: WIDTH, height });

function write(context: CanvasRenderingContext2D, { size, weight, tight, color }: Style): void {
  context.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
  context.fillStyle = color;
  if ("letterSpacing" in context) context.letterSpacing = `${tight}px`;
}

/** Measures words the way they are drawn. The font has to be there first. */
export async function ruler(): Promise<Measure> {
  await Promise.all([450, 600].map((weight) => document.fonts.load(`${weight} 40px Inter`)));
  const context = newCanvas(1).getContext("2d")!;
  let last: Style | undefined;
  return (text, style) => {
    if (style !== last) write(context, (last = style));
    return context.measureText(text).width;
  };
}

export function draw({ height, paper, under, things }: Sheet, place: string): HTMLCanvasElement {
  const canvas = newCanvas(height);
  const context = canvas.getContext("2d")!;
  context.fillStyle = GROUND;
  context.fillRect(0, 0, WIDTH, height);
  context.textBaseline = "alphabetic";

  for (const { turn, x, y } of LEAVES.slice(0, under)) {
    context.save();
    context.translate(WIDTH / 2, height / 2);
    context.rotate((turn * Math.PI) / 180);
    context.translate(x - WIDTH / 2, y - height / 2);
    sheet(context, paper, LEAF, 14);
    context.restore();
  }
  sheet(context, paper, PAPER, 44);

  context.translate(paper.x, paper.y);
  for (const thing of things) {
    if (thing.kind === "words") {
      write(context, thing.style);
      context.fillText(thing.text, thing.x, thing.y + thing.style.line / 2 + thing.style.size * 0.36);
      continue;
    }
    const { picture, frame, cut } = thing;
    context.save();
    context.beginPath();
    context.roundRect(frame.x, frame.y, frame.width, frame.height, PICTURE_CORNER);
    context.clip();
    context.fillStyle = picture.ground;
    context.fill();
    context.imageSmoothingQuality = "high";
    context.drawImage(picture.image, cut.x, cut.y, cut.width, cut.height, thing.x, thing.y, thing.width, thing.height);
    context.restore();
  }

  const line = paper.height - 52;
  let x = 52;
  for (const [width, strength] of BARS) {
    context.globalAlpha = strength;
    context.fillStyle = INK;
    context.beginPath();
    context.roundRect(x, line - 20, width, 40, 4);
    context.fill();
    x += width + 6;
  }
  context.globalAlpha = 1;
  write(context, NAME);
  context.fillText("intuo notes", x + 6, line + 13);
  write(context, SMALL);
  context.textAlign = "right";
  context.fillText(place, paper.width - 52, line + 11);
  return canvas;
}

function sheet(context: CanvasRenderingContext2D, { x, y, width, height }: Sheet["paper"], color: string, shade: number): void {
  context.save();
  context.beginPath();
  context.roundRect(x, y, width, height, CORNER);
  context.fillStyle = color;
  context.shadowColor = "rgb(40 34 26 / 0.3)";
  context.shadowBlur = shade;
  context.shadowOffsetY = shade / 2;
  context.fill();
  context.shadowColor = "transparent";
  context.strokeStyle = "rgb(40 34 26 / 0.1)";
  context.lineWidth = 2;
  context.stroke();
  context.restore();
}

export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((png) => (png ? resolve(png) : reject(new Error("the picture is empty"))), "image/png"));
}
