use crate::files::Folder;
use crate::links::{Backlinks, key};
use rayon::prelude::*;
use std::collections::HashMap;
use std::sync::Arc;

pub const NOTE: &[&str] = &["md"];

#[derive(Clone)]
pub struct Note {
    pub text: Arc<str>,
    /// `text` in lower case, so search compares bytes. Its lines match `text`'s.
    pub lower: Arc<str>,
    pub changed: u64,
}

impl Note {
    fn new(text: Arc<str>, changed: u64) -> Self {
        let lower = text.to_lowercase().into();
        Self { text, lower, changed }
    }
}

/// Every note of the folder, in memory.
#[derive(Default)]
pub struct Notes {
    pub by_path: HashMap<String, Note>,
    paths_by_key: HashMap<String, Vec<String>>,
    pub backlinks: Backlinks,
}

impl Notes {
    pub fn read_all(folder: &Folder) -> Self {
        let read: Vec<_> = folder
            .list(NOTE)
            .into_par_iter()
            .filter_map(|path| {
                let bytes = folder.read(&path).ok()??;
                let note = Note::new(plain(&bytes).text.into(), folder.changed_at(&path));
                Some((path, note))
            })
            .collect();
        let mut notes = Self::default();
        for (path, note) in read {
            notes.put(path, note);
        }
        notes
    }

    pub fn set(&mut self, path: &str, text: Arc<str>, changed: u64) {
        self.put(path.to_owned(), Note::new(text, changed));
    }

    fn put(&mut self, path: String, note: Note) {
        let old = self.by_path.get(&path).map(|note| note.text.clone());
        if old.is_none() {
            let paths = self.paths_by_key.entry(key(&path)).or_default();
            paths.push(path.clone());
            paths.sort_by_key(|path| (path.matches('/').count(), path.clone()));
        }
        self.backlinks.replace(&path, old.as_deref().unwrap_or(""), &note.text);
        self.by_path.insert(path, note);
    }

    pub fn remove(&mut self, path: &str) {
        let Some(note) = self.by_path.remove(path) else { return };
        self.backlinks.replace(path, &note.text, "");
        if let Some(paths) = self.paths_by_key.get_mut(&key(path)) {
            paths.retain(|one| one != path);
        }
    }

    /// Like `find`, but a name that two notes share means neither.
    pub fn meant(&self, name: &str) -> Option<&str> {
        let paths = self.paths_by_key.get(&key(name))?;
        let path = self.find(name)?;
        let folder = name.trim().rsplit_once('/').map(|(folder, _)| folder);
        let fits = |folder| path.rsplit_once('/').is_some_and(|(found, _)| found.ends_with(folder));
        (paths.len() == 1 || folder.is_some_and(fits)).then_some(path)
    }

    /// What to write in a link to a note: its name, with the folder when
    /// another note has the same name.
    pub fn link_to(&self, path: &str) -> String {
        let whole = path.get(..path.len().saturating_sub(3)).unwrap_or(path);
        let shared = self.paths_by_key.get(&key(path)).is_some_and(|paths| paths.len() > 1);
        if shared { whole } else { whole.rsplit('/').next().unwrap_or(whole) }.to_owned()
    }

    /// The note a name means. With a folder in the name that folder wins,
    /// otherwise the note closest to the top.
    pub fn find(&self, name: &str) -> Option<&str> {
        let paths = self.paths_by_key.get(&key(name))?;
        let wanted = name.trim().trim_end_matches(".md");
        paths
            .iter()
            .find(|path| path.trim_end_matches(".md").ends_with(wanted) && wanted.contains('/'))
            .or_else(|| paths.first())
            .map(String::as_str)
    }
}

/// A file as the editor sees it: `\n` line ends, no byte-order mark.
pub struct Plain {
    pub text: String,
    /// False when the bytes are not UTF-8. Such a note is shown, never written.
    pub writable: bool,
}

pub fn plain(bytes: &[u8]) -> Plain {
    let decoded = String::from_utf8_lossy(bytes);
    let writable = matches!(decoded, std::borrow::Cow::Borrowed(_));
    let text = decoded.strip_prefix('\u{feff}').unwrap_or(&decoded);
    let text = if text.contains('\r') { text.replace("\r\n", "\n").replace('\r', "\n") } else { text.to_owned() };
    Plain { text, writable }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_a_note_by_name() {
        let mut notes = Notes::default();
        for path in ["Archive/Plan.md", "Plan.md", "Ideas/Deep/Other.md"] {
            notes.set(path, "x".into(), 0);
        }
        assert_eq!(notes.find("plan"), Some("Plan.md"));
        assert_eq!(notes.find("Archive/Plan"), Some("Archive/Plan.md"));
        assert_eq!(notes.find("other"), Some("Ideas/Deep/Other.md"));
        notes.remove("Plan.md");
        assert_eq!(notes.find("Plan"), Some("Archive/Plan.md"));
        assert_eq!(notes.find("nothing"), None);
    }
}
