<img src="app/icons/logo.svg" width="56" alt="">

# Intuo Notes

A fast, small notes app. Your notes are plain markdown files in a folder you choose.

[![The first screen of intuo.site: "It’s due tomorrow. All you have is notes." above a window of Intuo Notes with idea cards](docs/intuo-site.jpg)](https://intuo.site)

![10,000 notes with 52,000 cards in Intuo Notes: one note after another opens from the list, then one card after another](docs/intuo-speed.gif)

*10,000 made-up notes with 52,000 cards, at real speed, recorded in Chrome on a 4-core cloud computer.*

- Everything is in memory, so search and links answer at once.
- Your words are safe after a crash, and when another app changes the same note.
- While it is open, it asks GitHub every 20 seconds for a newer version. Your notes are never sent. Only what you copy a link to goes to read.intuo.site: one card, or a note with as much of the cards behind it as you choose. You can take it away again. While a note is online, Intuo Notes asks there every hour what readers want to see.
- When you paste or type a web address in the box, it asks that page for its name and picture.
- [MAP.md](MAP.md) shows every feature and where its code is.

## Download for Mac

**[Download Intuo Notes](https://github.com/feiyinwang/intuo/releases/latest/download/Intuo.dmg)** (macOS 13.3 or newer, Apple and Intel chips)

1. Open the file and drag Intuo Notes into Applications.
2. Open Intuo Notes. The first time, macOS stops it, because it isn't registered with Apple yet. Click **Done**, not Move to Trash, go to System Settings, Privacy & Security, scroll down, click **Open Anyway** and type your Mac password.
3. Your notes are in Documents, Intuo. To use a folder you already have, choose **Intuo Notes, Choose Notes Folder…** in the menu bar.
4. A markdown file from anywhere else opens too: right-click it in Finder and choose **Open With, Intuo Notes**, or use **Open File…** in the menu bar. It stays where it is, and what you write is saved in it.

This is an early version. Make a copy of your notes before you open them with it.

## Build it yourself

You need Node 22 and Rust:

```sh
npm install
npm run build
npx tauri build --config app/tauri.conf.json
```

Licence: GPL v3.
