# Dependencies

Each one is here for a reason. Remove it when the reason is gone.

| Library | Licence | Why |
|---|---|---|
| CodeMirror 6 (`state`, `view`, `commands`, `search`) | MIT | The text editor: cursor, selection, input methods and undo in long notes |
| Tauri 2 | MIT or Apache-2.0 | The window, on Mac now and on iOS and Android later |
| notify | CC0-1.0 | Hears when another app or device changes a note (computers only) |
| rayon | MIT or Apache-2.0 | Reads and searches all notes on every processor core |
| base64, percent-encoding | MIT or Apache-2.0 | Pictures on their way between interface and engine |
| tauri-plugin-opener | MIT or Apache-2.0 | Opens web links in the person's browser |
| tauri-plugin-dialog | MIT or Apache-2.0 | Lets the person choose the notes folder (computers only) |
| memchr | MIT or Unlicense | Finds words in text quickly |
| similar | Apache-2.0 | Finds which lines differ, to join two edits of one note |
| unicode-normalization | MIT or Apache-2.0 | Treats the two ways to write é in a file name as one |
| serde, serde_json | MIT or Apache-2.0 | Messages between interface and engine |
| Inter, Bodoni Moda | OFL-1.1 | The fonts for text and titles |

Only for building and checking: Vite, TypeScript, Playwright, Storybook (shows every component by itself).
