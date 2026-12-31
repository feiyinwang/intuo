import { engine } from "../engine-link/link.ts";
import { failed } from "../notice/notice.ts";
import { titleOf } from "../page/title.ts";
import { show } from "../panes/panes.ts";

/** Shows files from anywhere on this device, one after another. Back goes to those before. */
export async function openFiles(files: string[]): Promise<void> {
  for (const file of files) {
    try {
      await show(await engine("openFile", { file }));
    } catch (error) {
      failed(`“${titleOf(file)}” can’t be opened`, error);
    }
  }
}
