<img src="app/icons/logo.svg" width="56" alt="">

# Intuo

A fast, small notes app. Your notes are plain markdown files in a folder you choose.

- Everything is in memory, so search and links answer at once.
- Your words are safe after a crash, and when another app changes the same note.
- [MAP.md](MAP.md) shows every feature and where its code is.

Early work. To build it you need Node 22 and Rust:

```sh
npm install
npm run build
npx tauri build --config app/tauri.conf.json
```

Licence: GPL v3.
