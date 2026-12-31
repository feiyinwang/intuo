#[path = "merge.rs"]
pub mod merge;

use crate::files::Folder;
use crate::notes::plain;
use merge::Change;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io;
use std::sync::{Arc, Mutex};

const JOURNAL: &str = "journal";

/// A note open in the editor: the text both sides last agreed on, and the
/// text as the editor has it now.
struct Open {
    agreed: Arc<str>,
    mine: Arc<str>,
    on_disk: bool,
}

#[derive(Serialize, Deserialize)]
struct Unsaved {
    path: String,
    base: Arc<str>,
    text: Arc<str>,
}

/// What was typed since the editor last told us, and how long the text is now.
#[derive(Deserialize)]
pub struct Typed {
    pub changes: Vec<Change>,
    pub length: usize,
}

#[derive(Serialize)]
pub struct Opened {
    pub text: Arc<str>,
    pub exists: bool,
    pub writable: bool,
}

#[derive(Serialize)]
pub struct Saved {
    /// What the editor must still change to show what is on the disk.
    pub changes: Vec<Change>,
    /// The file was removed elsewhere, and nothing unsaved asks for it back.
    pub gone: bool,
    #[serde(skip)]
    pub text: Arc<str>,
}

/// Saves notes without losing words. Text is first noted in a journal outside
/// the notes folder, then joined with whatever is on the disk and written.
pub struct Saving {
    notes: Folder,
    state: Folder,
    open: Mutex<HashMap<String, Open>>,
}

impl Saving {
    pub fn new(notes: Folder, state: Folder) -> Self {
        Self { notes, state, open: Mutex::default() }
    }

    /// Saves what a crash left in the journal. Returns the paths it wrote.
    pub fn recover(&self) -> Vec<String> {
        let mut recovered = Vec::new();
        for file in self.state.list(&["json"]).into_iter().filter(|file| file.starts_with(JOURNAL)) {
            let Ok(Some(bytes)) = self.state.read(&file) else { continue };
            let Ok(unsaved) = serde_json::from_slice::<Unsaved>(&bytes) else { continue };
            self.notes.allow(&unsaved.path);
            let mut open = Open { agreed: unsaved.base, mine: unsaved.text, on_disk: true };
            if self.write(&unsaved.path, &mut open).is_ok() {
                recovered.push(unsaved.path);
            }
        }
        recovered
    }

    pub fn open(&self, path: &str) -> io::Result<Opened> {
        let mut all = self.open.lock().unwrap();
        if let Some(open) = all.get_mut(path) {
            self.write(path, open)?;
        }
        let bytes = self.notes.read(path)?;
        let exists = bytes.is_some();
        let found = plain(&bytes.unwrap_or_default());
        let text: Arc<str> = found.text.into();
        all.insert(path.to_owned(), Open { agreed: text.clone(), mine: text.clone(), on_disk: exists });
        Ok(Opened { text, exists, writable: found.writable })
    }

    /// Makes typed text safe against a crash. Cheap: call it while someone types.
    pub fn keep(&self, path: &str, typed: Typed) -> io::Result<()> {
        let mut all = self.open.lock().unwrap();
        self.note(path, typed, open_note(&mut all, path)?)
    }

    fn note(&self, path: &str, typed: Typed, open: &mut Open) -> io::Result<()> {
        let text = merge::apply(&open.mine, &typed.changes, typed.length)
            .ok_or_else(|| io::Error::other(format!("the changes to {path} do not fit its text")))?;
        open.mine = text.into();
        let unsaved = Unsaved { path: path.to_owned(), base: open.agreed.clone(), text: open.mine.clone() };
        self.state.stash(&journal_file(path), &serde_json::to_vec(&unsaved)?)
    }

    pub fn save(&self, path: &str, typed: Typed) -> io::Result<Saved> {
        let mut all = self.open.lock().unwrap();
        let open = open_note(&mut all, path)?;
        if !typed.changes.is_empty() {
            self.note(path, typed, open)?;
        }
        let before = open.mine.clone();
        let gone = !self.write(path, open)?;
        Ok(Saved { changes: merge::changes(&before, &open.mine), gone, text: open.mine.clone() })
    }

    /// Writes everything not yet written. For leaving the app.
    pub fn save_all(&self) -> io::Result<()> {
        let mut all = self.open.lock().unwrap();
        let results: Vec<_> = all.iter_mut().map(|(path, open)| self.write(path, open)).collect();
        results.into_iter().try_for_each(|result| result.map(drop))
    }

    pub fn close(&self, path: &str) -> io::Result<()> {
        let mut all = self.open.lock().unwrap();
        if let Some(open) = all.get_mut(path) {
            self.write(path, open)?;
        }
        all.remove(path);
        Ok(())
    }

    /// Joins the unsaved text with the disk. False when the file is gone.
    fn write(&self, path: &str, open: &mut Open) -> io::Result<bool> {
        let unsaved = open.mine != open.agreed;
        let now: Arc<str> = loop {
            let mut bytes = self.notes.read(path)?;
            if bytes.as_deref().is_some_and(|raw| plain(raw).text != *open.agreed) {
                bytes = self.notes.read_settled(path)?;
            }
            let Some(raw) = &bytes else {
                if !unsaved {
                    return Ok(!open.on_disk);
                }
                if self.notes.replace(path, None, open.mine.as_bytes())? {
                    break open.mine.clone();
                }
                continue;
            };
            let disk = plain(raw);
            if !unsaved || *open.mine == *disk.text {
                break disk.text.into();
            }
            if !disk.writable {
                return Err(io::Error::new(io::ErrorKind::InvalidData, format!("{path} is not UTF-8 text")));
            }
            let merged = merge::merge(&open.agreed, &open.mine, &disk.text);
            let original = String::from_utf8_lossy(raw);
            if self.notes.replace(path, Some(raw), merge::onto(&original, &merged).as_bytes())? {
                break merged.into();
            }
        };
        *open = Open { agreed: now.clone(), mine: now, on_disk: true };
        if unsaved { self.state.remove(&journal_file(path)) } else { Ok(()) }.map(|()| true)
    }
}

fn open_note<'a>(all: &'a mut HashMap<String, Open>, path: &str) -> io::Result<&'a mut Open> {
    all.get_mut(path).ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, format!("{path} is not open")))
}

fn journal_file(path: &str) -> String {
    let mut hasher = DefaultHasher::new();
    path.hash(&mut hasher);
    format!("{JOURNAL}/{:016x}.json", hasher.finish())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::scratch;

    fn setup() -> (Folder, Folder, Saving) {
        let (notes, state) = (scratch(), scratch());
        (notes.clone(), state.clone(), Saving::new(notes, state))
    }

    fn put(folder: &Folder, path: &str, text: &str) {
        let old = folder.read(path).unwrap();
        assert!(folder.replace(path, old.as_deref(), text.as_bytes()).unwrap());
    }

    fn read(folder: &Folder, path: &str) -> String {
        String::from_utf8(folder.read(path).unwrap().unwrap()).unwrap()
    }

    fn typed(from: &str, to: &str) -> Typed {
        Typed { changes: merge::changes(from, to), length: to.encode_utf16().count() }
    }

    #[test]
    fn opening_and_saving_changes_no_byte() {
        let (notes, _, saving) = setup();
        for text in ["", "\u{feff}a\r\nb\rc\n\n\n  ", "a", "* x\n- y\n"] {
            put(&notes, "a.md", text);
            let opened = saving.open("a.md").unwrap();
            assert_eq!(saving.save("a.md", typed(&opened.text, &opened.text)).unwrap().changes, []);
            assert_eq!(read(&notes, "a.md"), text);
        }
    }

    #[test]
    fn a_change_from_outside_joins_the_open_note() {
        let (notes, _, saving) = setup();
        put(&notes, "a.md", "one\ntwo\n");
        saving.open("a.md").unwrap();
        put(&notes, "a.md", "one\ntwo\noutside\n");
        let saved = saving.save("a.md", typed("one\ntwo\n", "mine\none\ntwo\n")).unwrap();
        assert_eq!(read(&notes, "a.md"), "mine\none\ntwo\noutside\n");
        assert_eq!(saved.changes, [Change { from: 13, to: 13, insert: "outside\n".into() }]);
        assert_eq!(saving.save("a.md", typed("", "")).unwrap().changes, []);
    }

    #[test]
    fn a_file_caught_half_written_does_not_empty_the_note() {
        let (notes, _, saving) = setup();
        put(&notes, "a.md", "one\n");
        saving.open("a.md").unwrap();
        std::fs::write(notes.root().join("a.md"), "").unwrap();
        let file = notes.root().join("a.md");
        let writer = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(15));
            std::fs::write(file, "one\ntwo\n").unwrap();
        });
        let saved = saving.save("a.md", typed("", "")).unwrap();
        writer.join().unwrap();
        assert_eq!(&*saved.text, "one\ntwo\n");
    }

    #[test]
    fn words_typed_while_another_app_slowly_writes_stay_with_its_words() {
        let (notes, _, saving) = setup();
        put(&notes, "a.md", "one\n");
        saving.open("a.md").unwrap();
        let mut other = std::fs::File::create(notes.root().join("a.md")).unwrap();
        let writer = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(200));
            std::io::Write::write_all(&mut other, b"one\ntheirs\n").unwrap();
        });
        saving.save("a.md", typed("one\n", "mine\none\n")).unwrap();
        writer.join().unwrap();
        assert_eq!(read(&notes, "a.md"), "mine\none\ntheirs\n");
    }

    #[test]
    fn a_note_emptied_on_purpose_elsewhere_is_empty_here() {
        let (notes, _, saving) = setup();
        put(&notes, "a.md", "one\n");
        saving.open("a.md").unwrap();
        std::fs::write(notes.root().join("a.md"), "").unwrap();
        assert_eq!(&*saving.save("a.md", typed("", "")).unwrap().text, "");
    }

    #[test]
    fn leaving_saves_what_was_only_kept() {
        let (notes, _, saving) = setup();
        put(&notes, "a.md", "one\n");
        saving.open("a.md").unwrap();
        saving.keep("a.md", typed("one\n", "a\none\n")).unwrap();
        saving.keep("a.md", typed("a\none\n", "ab\none\n")).unwrap();
        put(&notes, "a.md", "one\noutside\n");
        saving.save_all().unwrap();
        assert_eq!(read(&notes, "a.md"), "ab\none\noutside\n");
    }

    #[test]
    fn changes_that_do_not_fit_are_refused() {
        let (notes, _, saving) = setup();
        put(&notes, "a.md", "one\n");
        saving.open("a.md").unwrap();
        assert!(saving.save("a.md", Typed { length: 99, ..typed("one\n", "two\n") }).is_err());
        assert_eq!(read(&notes, "a.md"), "one\n");
    }

    #[test]
    fn a_crash_loses_nothing() {
        let (notes, state, saving) = setup();
        put(&notes, "a.md", "one\n");
        saving.open("a.md").unwrap();
        saving.keep("a.md", typed("one\n", "one\nunsaved\n")).unwrap();
        drop(saving);
        put(&notes, "a.md", "zero\none\n");
        let next = Saving::new(notes.clone(), state.clone());
        assert_eq!(next.recover(), ["a.md"]);
        assert_eq!(read(&notes, "a.md"), "zero\none\nunsaved\n");
        assert!(next.recover().is_empty());
    }

    #[test]
    fn a_note_removed_elsewhere_comes_back_only_with_unsaved_words() {
        let (notes, _, saving) = setup();
        put(&notes, "a.md", "one\n");
        saving.open("a.md").unwrap();
        notes.remove("a.md").unwrap();
        assert!(saving.save("a.md", typed("one\n", "one\n")).unwrap().gone);
        assert_eq!(notes.read("a.md").unwrap(), None);
        assert!(!saving.save("a.md", typed("one\n", "one\ntwo\n")).unwrap().gone);
        assert_eq!(read(&notes, "a.md"), "one\ntwo\n");
    }

    #[test]
    fn a_new_note_is_written_once_it_has_words() {
        let (notes, _, saving) = setup();
        assert!(!saving.open("new.md").unwrap().exists);
        assert!(!saving.save("new.md", typed("", "")).unwrap().gone);
        assert_eq!(notes.read("new.md").unwrap(), None);
        saving.save("new.md", typed("", "word")).unwrap();
        assert_eq!(read(&notes, "new.md"), "word");
    }

    #[test]
    fn bytes_that_are_not_text_are_never_written() {
        let (notes, _, saving) = setup();
        notes.replace("a.md", None, b"caf\xe9").unwrap();
        let opened = saving.open("a.md").unwrap();
        assert!(!opened.writable);
        assert!(saving.save("a.md", typed(&opened.text, "x")).is_err());
        assert_eq!(notes.read("a.md").unwrap().unwrap(), b"caf\xe9");
    }
}
