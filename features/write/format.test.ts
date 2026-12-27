import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorState, type StateCommand } from "@codemirror/state";
import { bullets, heading, mark, numbers, plain, quote, toDo, webLink } from "./format.ts";

/** Runs a command on text where `|` marks the cursor or both ends of the selection. */
function after(text: string, command: StateCommand): string {
  const [first = "", second, third] = text.split("|");
  const doc = [first, second, third].join("");
  let state = EditorState.create({ doc, selection: { anchor: first.length, head: first.length + (third === undefined ? 0 : second!.length) } });
  command({ state, dispatch: (change) => (state = change.state) });
  const { from, to, empty } = state.selection.main;
  const now = state.doc.toString();
  return empty ? `${now.slice(0, from)}|${now.slice(from)}` : `${now.slice(0, from)}|${now.slice(from, to)}|${now.slice(to)}`;
}

test("marks go on and off", () => {
  assert.equal(after("a |word| b", mark("**")), "a **|word|** b");
  assert.equal(after("a **|word|** b", mark("**")), "a |word| b");
  assert.equal(after("a |**word**| b", mark("**")), "a |word| b");
  assert.equal(after("a **|word|** b", mark("*")), "a ***|word|*** b");
  assert.equal(after("|", mark("*")), "*|*");
  assert.equal(after("see |this|", webLink), "see [this](|)");
});

test("lines change their kind", () => {
  assert.equal(after("|one\ntwo|", bullets), "- |one\n- two|");
  assert.equal(after("- |one\n- two|", bullets), "|one\ntwo|");
  assert.equal(after("- |one\n\n- two|", numbers), "1. |one\n\n2. two|");
  assert.equal(after("\t- |one", toDo), "\t- [ ] |one");
  assert.equal(after("## |one", heading(3)), "### |one");
  assert.equal(after("- |one", quote), "> |one");
  assert.equal(after("# |one", plain), "|one");
});
