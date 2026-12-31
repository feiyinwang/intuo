import { copyLink, engine, type Online } from "../engine-link/link.ts";
import { changeSettings, settings } from "../settings/settings.ts";
import type { Block } from "../share-note/reader-page.ts";
import { sendPictures } from "../share-note/shared-note.ts";
import type { Picture } from "./pictures.ts";

/** `cover` is the picture that a chat shows with the link, and `wide` the one on X. */
export type Card = { title: string; blocks: Block[]; cover: Blob; wide: Blob };

/** What the site takes for one picture. A chat shows only a small preview for more. */
const MOST_BYTES = 600_000;
const MOST_TITLE = 300;
const WIDEST = 1600;
const TALLEST = 5000;

/** Copies the link to a card, and first puts the card online unless this very card is there already. */
export async function linkTo({ title, blocks, cover, wide }: Card): Promise<Online> {
  const card = { title: title.slice(0, MOST_TITLE), blocks, cover: await base64(cover), wide: await base64(wide) };
  const mark = markOf(JSON.stringify(card));
  let one = settings().online.find((one) => one.mark === mark);
  if (!one) {
    const key = newKey();
    // The pictures go first, so a reader never sees a hole.
    const { swap } = await sendPictures(key, [blocks]);
    one = { address: await engine("putOnline", { card: { ...card, blocks: swap(blocks), key } }), key, title: card.title, mark };
    changeSettings({ online: [one, ...settings().online] });
  }
  await copyLink(one.address);
  return one;
}

export async function takeOffline(one: Online): Promise<void> {
  await engine("takeOffline", { address: one.address, key: one.key });
  changeSettings({ online: settings().online.filter(({ address }) => address !== one.address) });
}

/** As good as it can be within what the site takes. */
export async function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  for (let quality = 0.92; quality > 0.3; quality -= 0.1) {
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (jpeg && jpeg.size <= MOST_BYTES) return jpeg;
  }
  throw new Error("the picture is too large");
}

/** A picture as readers get it: not larger than a screen needs. */
export function photo({ image, width, height, ground }: Picture): Promise<string> {
  const smaller = Math.min(1, WIDEST / width, TALLEST / height);
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(width * smaller)), height: Math.max(1, Math.round(height * smaller)) });
  const context = canvas.getContext("2d")!;
  context.fillStyle = ground;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return toJpeg(canvas).then(base64);
}

export async function base64(blob: Blob): Promise<string> {
  const reader = new FileReader();
  await new Promise((resolve, reject) => {
    reader.onload = resolve;
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  return (reader.result as string).split(",")[1]!;
}

/** Who has it can change what it was made for. */
export const newKey = () => [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** Tells one card from another: two numbers of 32 bits, mixed from every sign. */
export function markOf(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let at = 0; at < text.length; at++) {
    const sign = text.charCodeAt(at);
    a = Math.imul(a ^ sign, 2654435761);
    b = Math.imul(b ^ sign, 1597334677);
    a ^= b >>> 15;
    b ^= a >>> 13;
  }
  return [a, b].map((half) => (half >>> 0).toString(16).padStart(8, "0")).join("");
}
