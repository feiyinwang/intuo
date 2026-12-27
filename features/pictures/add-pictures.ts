import { EditorView } from "@codemirror/view";
import { engine } from "../engine-link/link.ts";
import { el } from "../look/dom.ts";
import { notice } from "../notice/notice.ts";
import { notePath } from "./picture.ts";

const LARGEST = 20 * 1024 * 1024;

/** `Trip.md` keeps its pictures in `Trip-assets`, named by the moment they came. */
export function placeFor(note: string, type: string, now: Date, random: number): { path: string; link: string } {
  const folder = `${note.replace(/\.md$/i, "")}-assets`;
  const moment = now.toISOString().slice(0, 19).replaceAll(/[-:]/g, "").replace("T", "-");
  const ending = type === "image/jpeg" ? "jpg" : type.slice(type.indexOf("/") + 1).replace(/\+.*/, "");
  const name = `${moment}-${Math.floor(random * 0x10000).toString(16).padStart(4, "0")}.${ending}`;
  const link = `${folder.slice(folder.lastIndexOf("/") + 1)}/${name}`;
  return { path: `${folder}/${name}`, link: /[\s()]/.test(link) ? `<${link}>` : link };
}

function base64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]!);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function add(view: EditorView, files: File[], words: string): Promise<void> {
  for (const file of files) {
    if (file.size > LARGEST) {
      notice("That picture is over 20 MB, so it was not added.");
      continue;
    }
    try {
      const { path, link } = placeFor(view.state.facet(notePath), file.type, new Date(), Math.random());
      await engine("addPicture", { path, data: await base64(file) });
      view.dispatch(view.state.replaceSelection(`![${words}](${link})`), { userEvent: "input", scrollIntoView: true });
    } catch (error) {
      notice(`The picture was not added: ${error instanceof Error ? error.message : error}`);
    }
  }
}

const picturesOf = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((file) => file.type.startsWith("image/"));

/** Pasted and dropped pictures are stored beside the note. */
export const addPictures = EditorView.domEventHandlers({
  paste(event, view) {
    const files = event.clipboardData?.getData("text/plain") ? [] : picturesOf(event.clipboardData);
    if (!files.length || view.state.readOnly) return false;
    event.preventDefault();
    void add(view, files, "image.png");
    return true;
  },
  drop(event, view) {
    const files = picturesOf(event.dataTransfer);
    if (!files.length || view.state.readOnly) return false;
    event.preventDefault();
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (at !== null) view.dispatch({ selection: { anchor: at } });
    void add(view, files, "");
    return true;
  },
});

/** Lets the person pick pictures from their device. */
export function choosePictures(view: EditorView): void {
  const input = el("input", { type: "file", accept: "image/*", multiple: true });
  input.onchange = () => void add(view, [...input.files!], "");
  input.click();
}
