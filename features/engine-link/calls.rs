use crate::drafts::Drafts;
use crate::files::{Folder, has_extension, is_elsewhere};
use crate::mentions::{mentions, peek};
use crate::moving;
use crate::notes::{NOTE, Notes, plain};
use crate::online::{ask_about_note, put_online, take_offline};
use crate::pictures::{Pictures, add};
use crate::saving::{Saving, Typed};
use crate::search::{Hit, alike, by_name, search};
use crate::settings::{FILE, Settings};
use crate::shared;
use crate::web_page::web_page;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashSet;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, RwLock};

/// Files a person may open from elsewhere.
pub const OPENED: &[&str] = &["md", "markdown"];

/// What the interface may ask for. The window and the test page send the same.
#[derive(Deserialize)]
#[serde(tag = "call", rename_all = "camelCase")]
pub enum Call {
    /// A markdown file from anywhere on this device. Answers with the path to open it by.
    OpenFile {
        file: PathBuf,
    },
    Open {
        path: String,
    },
    /// The words in the box of a note that are not sent yet.
    Draft {
        path: String,
    },
    KeepDraft {
        path: String,
        text: String,
    },
    Keep {
        path: String,
        typed: Typed,
    },
    Save {
        path: String,
        typed: Typed,
    },
    Close {
        path: String,
    },
    Search {
        query: String,
        limit: usize,
    },
    /// Notes that share telling words, those with the rarest first.
    Alike {
        words: Vec<String>,
        limit: usize,
    },
    /// The path of the note each name means, or null.
    Find {
        names: Vec<String>,
    },
    /// Notes whose name has the words, and what to write in a link to each.
    Names {
        query: String,
        limit: usize,
    },
    /// Notes with ideas in them, last changed first.
    Mentions {
        path: String,
    },
    Peek {
        link: String,
    },
    /// Renames a note and the links to it. Without `to` it goes to the trash.
    Move {
        from: String,
        to: Option<String>,
    },
    /// A new picture, as base64.
    AddPicture {
        path: String,
        data: String,
    },
    /// Where the notes folder was when it is gone, or null.
    MissingFolder,
    /// What a page on the web says it is about, or null.
    WebPage {
        address: String,
    },
    /// Gives a card a link. Answers with its address.
    PutOnline {
        card: Value,
    },
    TakeOffline {
        address: String,
        key: String,
    },
    /// Asks the site about a note that is shared.
    AskSite {
        method: String,
        place: String,
        body: Value,
    },
    /// The notes that are online, as the notes folder remembers them.
    Shared,
    KeepShared {
        id: String,
        shared: Value,
    },
    ForgetShared {
        id: String,
    },
    Settings,
    ChangeSettings {
        settings: Settings,
    },
}

pub struct Engine {
    folder: Folder,
    state: Folder,
    saving: Saving,
    drafts: Drafts,
    pictures: Pictures,
    notes: RwLock<Notes>,
    ready: (Mutex<bool>, Condvar),
}

impl Engine {
    /// Ready to open and save at once. `read_all` fills search and links.
    pub fn new(notes: PathBuf, state: PathBuf) -> io::Result<Self> {
        let (folder, state) = (Folder::existing(notes)?, Folder::new(state)?);
        let saving = Saving::new(folder.clone(), state.clone());
        let drafts = Drafts::new(state.clone())?;
        let engine = Self {
            drafts,
            pictures: Pictures::default(),
            folder,
            state,
            saving,
            notes: RwLock::default(),
            ready: Default::default(),
        };
        let Settings { open, pinned, .. } = engine.settings()?;
        open.iter().chain(&pinned).for_each(|path| engine.folder.allow(path));
        engine.saving.recover();
        Ok(engine)
    }

    pub fn read_all(&self) {
        let read = Notes::read_all(&self.folder);
        let mut notes = self.notes.write().unwrap();
        let saved_meanwhile = std::mem::replace(&mut *notes, read);
        for (path, note) in saved_meanwhile.by_path {
            notes.set(&path, note.text, note.changed);
        }
        drop(notes);
        *self.ready.0.lock().unwrap() = true;
        self.ready.1.notify_all();
    }

    fn notes(&self) -> std::sync::RwLockReadGuard<'_, Notes> {
        drop(self.ready.1.wait_while(self.ready.0.lock().unwrap(), |ready| !*ready).unwrap());
        self.notes.read().unwrap()
    }

    pub fn root(&self) -> &Path {
        self.folder.root()
    }

    pub fn missing_folder(&self) -> Option<&Path> {
        self.folder.check().is_err().then(|| self.root())
    }

    pub fn call(&self, call: Call) -> io::Result<Value> {
        Ok(match call {
            Call::OpenFile { file } => json!(self.open_file(&file)?),
            Call::Open { path } => json!(self.saving.open(&path)?),
            Call::Draft { path } => json!(self.drafts.of(&path)),
            Call::KeepDraft { path, text } => json!(self.drafts.keep(&path, text)?),
            Call::Keep { path, typed } => json!(self.saving.keep(&path, typed)?),
            Call::Save { path, typed } => {
                let saved = self.saving.save(&path, typed)?;
                self.remember(&path, (!saved.gone).then(|| saved.text.clone()));
                json!(saved)
            }
            Call::Close { path } => json!(self.saving.close(&path)?),
            Call::Search { query, limit } => json!(self.search(&query, limit)),
            Call::Alike { words, limit } => json!(alike(&self.notes(), &words, limit)),
            Call::Find { names } => {
                let notes = self.notes();
                json!(names.iter().map(|name| notes.find(name)).collect::<Vec<_>>())
            }
            Call::Names { query, limit } => {
                let notes = self.notes();
                let named = |path: String| json!({ "link": notes.link_to(&path), "path": path });
                json!(by_name(&notes, &query, limit).into_iter().map(named).collect::<Vec<_>>())
            }
            Call::Mentions { path } => json!(mentions(&self.notes(), &path)),
            Call::Peek { link } => json!(peek(&self.notes(), &link)),
            Call::Move { from, to } => self.move_note(&from, to)?,
            Call::AddPicture { path, data } => json!(add(&self.folder, &path, &data)?),
            Call::MissingFolder => json!(self.missing_folder()),
            Call::WebPage { address } => json!(web_page(&address)?),
            Call::PutOnline { card } => json!(put_online(&card)?),
            Call::TakeOffline { address, key } => json!(take_offline(&address, &key)?),
            Call::AskSite { method, place, body } => ask_about_note(&method, &place, &body)?,
            Call::Shared => json!(shared::all(&self.folder)),
            Call::KeepShared { id, shared } => json!(shared::keep(&self.folder, &id, &shared)?),
            Call::ForgetShared { id } => json!(shared::forget(&self.folder, &id)?),
            Call::Settings => json!(self.settings()?),
            Call::ChangeSettings { settings } => {
                json!(self.state.stash(FILE, &serde_json::to_vec_pretty(&settings)?)?)
            }
        })
    }

    fn open_file(&self, file: &Path) -> io::Result<String> {
        let path = self.folder.place_of(file)?;
        if has_extension(&path, OPENED) && self.folder.is_file(&path) {
            return Ok(path);
        }
        Err(io::Error::new(io::ErrorKind::InvalidInput, format!("not a markdown file: {path}")))
    }

    /// Answers with where the note is now and which notes changed with it.
    fn move_note(&self, from: &str, to: Option<String>) -> io::Result<Value> {
        self.folder.check()?;
        self.saving.close(from)?;
        let relinked = match &to {
            Some(to) => moving::relink(&self.folder, &self.notes(), from, to),
            None => Vec::new(),
        };
        let to = to.map_or_else(|| moving::trash_place(&self.folder, from), Ok)?;
        if self.folder.is_file(from) {
            self.folder.rename(from, &to)?;
        }
        let changed = moving::write(&self.folder, relinked, from, &to);
        self.drafts.follow(from, &to)?;
        shared::follow(&self.folder, from, &to)?;
        let files = changed.iter().map(String::as_str).chain([from, &to]).filter(|path| !path.starts_with('.'));
        self.changed(&files.map(|path| self.folder.root().join(path)).collect::<Vec<_>>());
        Ok(json!({ "path": to, "changed": changed }))
    }

    /// What the window will ask first, by the call's name and path, so it can
    /// start without waiting for answers.
    pub fn first_answers(&self) -> io::Result<Value> {
        let settings = self.settings()?;
        let mut first = json!({ "settings": settings });
        for path in &settings.open {
            let Ok(opened) = self.saving.open(path) else { continue };
            first[format!("open {path}")] = json!(opened);
            first[format!("draft {path}")] = json!(self.drafts.of(path));
        }
        Ok(first)
    }

    /// The bytes and type of a picture in a note. See `Pictures::read`.
    pub fn picture(&self, address: &str) -> io::Result<Option<(Vec<u8>, &'static str)>> {
        self.pictures.read(&self.folder, address)
    }

    pub fn search(&self, query: &str, limit: usize) -> Vec<Hit> {
        search(&self.notes(), query, limit)
    }

    fn settings(&self) -> io::Result<Settings> {
        let bytes = self.state.read(FILE)?;
        Ok(bytes.map(|bytes| serde_json::from_slice(&bytes)).transpose()?.unwrap_or_default())
    }

    /// Search and links know only what is in the notes folder.
    fn remember(&self, path: &str, text: Option<Arc<str>>) -> bool {
        if is_elsewhere(path) {
            return false;
        }
        let mut notes = self.notes.write().unwrap();
        let known = notes.by_path.get(path).map(|note| &note.text);
        if known == text.as_ref() {
            return false;
        }
        match text {
            Some(text) => notes.set(path, text, self.folder.changed_at(path)),
            None => notes.remove(path),
        }
        true
    }

    /// Reads files again that changed on the disk. Returns the notes that differ.
    /// When the whole folder is gone, search and links keep what they know.
    pub fn changed(&self, files: &[PathBuf]) -> Vec<String> {
        drop(self.notes());
        if self.missing_folder().is_some() {
            return Vec::new();
        }
        let changed: Vec<_> = files.iter().filter_map(|file| self.folder.relative(file)).collect();
        let (mut paths, others): (Vec<_>, Vec<_>) = changed.into_iter().partition(|path| has_extension(path, NOTE));
        if others.iter().any(|path| !path.contains('.')) {
            paths.extend(self.moved_with_a_folder());
        }
        paths.sort_unstable();
        paths.dedup();
        paths.retain(|path| match self.folder.read(path) {
            Ok(bytes) => self.remember(path, bytes.map(|bytes| plain(&bytes).text.into())),
            Err(_) => false,
        });
        paths
    }

    fn moved_with_a_folder(&self) -> Vec<String> {
        let on_disk: HashSet<_> = self.folder.list(NOTE).into_iter().collect();
        let notes = self.notes();
        let gone = notes.by_path.keys().filter(|path| !on_disk.contains(*path));
        let come = on_disk.iter().filter(|path| !notes.by_path.contains_key(*path));
        gone.chain(come).cloned().collect()
    }

    pub fn save_all(&self) -> io::Result<()> {
        self.saving.save_all()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::scratch;

    fn put(folder: &Folder, path: &str, text: &str) -> PathBuf {
        let old = folder.read(path).unwrap();
        folder.replace(path, old.as_deref(), text.as_bytes()).unwrap();
        folder.root().join(path)
    }

    fn setup() -> (Folder, Engine) {
        let notes = scratch();
        let engine = Engine::new(notes.root().into(), scratch().root().into()).unwrap();
        (notes, engine)
    }

    #[test]
    fn a_note_saved_while_the_folder_is_read_keeps_its_new_text() {
        let (folder, engine) = setup();
        put(&folder, "a.md", "old [[One]]");
        engine.call(Call::Open { path: "a.md".into() }).unwrap();
        let typed = json!({ "changes": [{ "from": 0, "to": 11, "insert": "new [[Two]]" }], "length": 11 });
        engine
            .call(serde_json::from_value(json!({ "call": "save", "path": "a.md", "typed": typed })).unwrap())
            .unwrap();
        engine.read_all();
        assert_eq!(engine.search("new", 5).len(), 1);
        assert_eq!(engine.notes().backlinks.of("Two"), ["a.md"]);
        assert!(engine.notes().backlinks.of("One").is_empty());
    }

    #[test]
    fn renaming_a_note_changes_the_links_to_it() {
        let (folder, engine) = setup();
        put(&folder, "Ideas/Trip.md", "I am [[Trip]]");
        put(&folder, "a.md", "\u{feff}[[trip#Food|x]] ![[Ideas/Trip]]\r\n[[Trips]]");
        engine.read_all();
        let moved = engine.move_note("Ideas/Trip.md", Some("Ideas/Journey.md".into())).unwrap();
        assert_eq!(moved["path"], "Ideas/Journey.md");
        let read = |path| String::from_utf8(folder.read(path).unwrap().unwrap()).unwrap();
        assert_eq!(read("a.md"), "\u{feff}[[Journey#Food|x]] ![[Journey]]\r\n[[Trips]]");
        assert_eq!(read("Ideas/Journey.md"), "I am [[Journey]]");
        assert!(engine.move_note("a.md", Some("Ideas/Journey.md".into())).is_err());
    }

    #[test]
    fn a_deleted_note_can_come_back() {
        let (folder, engine) = setup();
        put(&folder, "a.md", "words");
        put(&folder, ".trash/a.md", "older");
        engine.read_all();
        let moved = engine.move_note("a.md", None).unwrap();
        assert_eq!(moved["path"], ".trash/a 2.md");
        assert!(engine.search("words", 5).is_empty());
        engine.move_note(".trash/a 2.md", Some("a.md".into())).unwrap();
        assert_eq!(engine.search("words", 5).len(), 1);
    }

    #[test]
    fn changes_from_outside_reach_search() {
        let (folder, engine) = setup();
        let file = put(&folder, "a/b.md", "one");
        engine.read_all();
        assert!(engine.changed(std::slice::from_ref(&file)).is_empty());
        put(&folder, "a/b.md", "two");
        assert_eq!(engine.changed(&[file]), ["a/b.md"]);
        assert_eq!(engine.search("two", 5)[0].path, "a/b.md");
        std::fs::rename(folder.root().join("a"), folder.root().join("c")).unwrap();
        assert_eq!(engine.changed(&[folder.root().join("a")]), ["a/b.md", "c/b.md"]);
        assert_eq!(engine.search("two", 5)[0].path, "c/b.md");
    }
}
