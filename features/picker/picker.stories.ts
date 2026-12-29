import type { Meta, StoryObj } from "@storybook/html-vite";
import { nothing, rules } from "../../tools/storybook/parts.ts";
import { pickCommand } from "../commands/commands.ts";
import { wordButton } from "../look/dom.ts";
import { searchNotes } from "../search/search.ts";
import { pick } from "./picker.ts";

const opens = (run: () => void): StoryObj => ({ render: () => wordButton("Open it again", run), play: run });

export default { title: "Components/Search list", parameters: rules("searchList") } satisfies Meta;

export const Notes: StoryObj = opens(searchNotes);
export const Commands: StoryObj = opens(pickCommand);
export const NothingFound: StoryObj = opens(() => pick({ placeholder: "Search notes", find: () => [] }));
export const LongNames: StoryObj = opens(() => pick({ placeholder: "Search notes", find: () => [{ title: "A quiet index of everything I still want to read about cities, rivers and the people beside them", detail: "Jane Jacobs, and a very long line after that which goes on", pick: nothing }] }));
