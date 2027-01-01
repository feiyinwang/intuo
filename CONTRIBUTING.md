# Working on Intuo Notes

1. `npm install && npm run setup` once. The second command turns on the check before each commit.
2. Find the feature in [MAP.md](MAP.md). One feature, one folder.
3. Change it, and test what a person would see.
4. `npm run storybook` shows every component by itself. Look there before and after each change to the interface. Every new part or state gets a story in a `.stories.ts` file beside its code.
5. `npm run check` runs what your change touches. `npm run check:all` runs everything.

Rules the check enforces:

- Every code file belongs to a feature on the map.
- The core never imports a plugin.
- The core stays under the size in `tools/limits.json`, and typing, opening and search stay under the times there. A limit is never raised to pass.
- The engine compiles for iOS and Android.
- The look follows [DESIGN.md](DESIGN.md) and `tools/components.ts`.
- Every folder with a style has a story.
- No secrets.

How we decide what good code is: [AGENTS.md](AGENTS.md).

Rules for people:

- Only `features/files` touches the disk.
- Never reformat a note. Opening and saving without an edit leaves every byte as it was.
- Every action has a button or menu item. A shortcut is only a shortcut.
- Everything works at 375 pixels wide.
- The first line of a commit says what changed for a person. Everyone who has Intuo Notes reads it on the update card.

Before a contribution from outside can be merged, its author has to sign a contributor agreement. That keeps a phone version in the app stores possible. The agreement is not written yet, so please open an issue first.
