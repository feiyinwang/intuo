import { copyLink, engine, type Online } from "../engine-link/link.ts";
import { changeSettings, settings } from "../settings/settings.ts";

export type Card = { title: string; words: string; pictures: Blob[] };

/** What the site takes for one picture. A chat shows only a small preview for more. */
const MOST_BYTES = 600_000;
const MOST_TITLE = 200;
const MOST_WORDS = 5000;

/** Copies the link to a card, and first puts the card online unless this very card is there already. */
export async function linkTo({ title, words, pictures }: Card): Promise<Online> {
  const card = { title: title.slice(0, MOST_TITLE), words: words.slice(0, MOST_WORDS), pictures: await Promise.all(pictures.map(base64)) };
  const mark = markOf(JSON.stringify(card));
  let one = settings().online.find((one) => one.mark === mark);
  if (!one) {
    const key = newKey();
    one = { address: await engine("putOnline", { card: { ...card, key } }), key, title: card.title, mark };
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
