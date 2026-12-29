<img src="app/icons/logo.svg" width="56" alt="">

# Intuo

A fast, small notes app. Your notes are plain markdown files in a folder you choose.

[![The first screen of intuo.site: "It’s due tomorrow. All you have is notes." above a window of Intuo with idea cards](docs/intuo-site.jpg)](https://intuo.site)

- Everything is in memory, so search and links answer at once.
- Your words are safe after a crash, and when another app changes the same note.
- While it is open, it asks GitHub every 20 seconds for a newer version. Your notes are never sent. Only what you copy a link to goes to read.intuo.site: one card, or a note with as much of the cards behind it as you choose. You can take it away again. While a note is online, Intuo asks there every hour what readers want to see.
- When you paste or type a web address in the box, it asks that page for its name and picture.
- [MAP.md](MAP.md) shows every feature and where its code is.

## Download for Mac

**[Download Intuo](https://github.com/feiyinwang/intuo/releases/latest/download/Intuo.dmg)** (macOS 13.3 or newer, Apple and Intel chips)

1. Open the file and drag Intuo into Applications.
2. Open Intuo. The first time, macOS says it can't check the app, because it isn't registered with Apple yet. Close that message, go to System Settings, Privacy & Security, scroll down and click **Open Anyway**.
3. Your notes are in Documents, Intuo. To use a folder you already have, choose **Intuo, Choose Notes Folder…** in the menu bar.

This is an early version. Make a copy of your notes before you open them with it.

## Build it yourself

You need Node 22 and Rust:

```sh
npm install
npm run build
npx tauri build --config app/tauri.conf.json
```

Licence: GPL v3.
