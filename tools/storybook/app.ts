/** The app starts as it always does, over the invented notes, and then waits here for the stories that show it. */
import "./engine.ts";
import { el } from "../../features/look/dom.ts";

await import("../../app/ui/main.ts");
export const app = el("div", { class: "s-app" }, document.querySelector(".top")!, document.querySelector(".middle")!);
