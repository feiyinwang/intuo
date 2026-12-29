/** A picture ready to draw. `ground` is what lies under it, so that white lines on nothing still show. */
export type Picture = { image: HTMLImageElement; width: number; height: number; ground: string };

const PATIENCE = 10_000;
const GROUND = "#f1f0ed";
const DARK_GROUND = "#8b8881";
const SAMPLE = 32;

/** Null when it can't be had, or a website keeps it to itself. */
export async function load(address: string): Promise<Picture | null> {
  const image = new Image();
  // Without this, a picture from elsewhere may be shown but not put into a new one.
  image.crossOrigin = "anonymous";
  image.src = address;
  const late = new Promise<never>((_, reject) => setTimeout(reject, PATIENCE));
  try {
    await Promise.race([image.decode(), late]);
    const { naturalWidth: width, naturalHeight: height } = image;
    return width && height ? { image, width, height, ground: groundFor(image) } : null;
  } catch {
    return null;
  }
}

function groundFor(image: HTMLImageElement): string {
  const context = Object.assign(document.createElement("canvas"), { width: SAMPLE, height: SAMPLE }).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
  const { data } = context.getImageData(0, 0, SAMPLE, SAMPLE);
  let [light, solid] = [0, 0];
  for (let at = 0; at < data.length; at += 4) {
    const there = data[at + 3]! / 255;
    solid += there;
    light += (there * (data[at]! + data[at + 1]! + data[at + 2]!)) / 3;
  }
  return solid < SAMPLE * SAMPLE * 0.95 && light / solid > 190 ? DARK_GROUND : GROUND;
}
