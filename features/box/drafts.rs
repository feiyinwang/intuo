use crate::files::Folder;
use std::collections::BTreeMap;
use std::io;
use std::sync::Mutex;

const FILE: &str = "drafts.json";

/// Words typed in a box and not sent, by the path of the note.
pub struct Drafts {
    state: Folder,
    by_path: Mutex<BTreeMap<String, String>>,
}

impl Drafts {
    pub fn new(state: Folder) -> io::Result<Self> {
        let by_path = state.read(FILE)?.map(|bytes| serde_json::from_slice(&bytes)).transpose()?.unwrap_or_default();
        Ok(Self { state, by_path: Mutex::new(by_path) })
    }

    pub fn of(&self, path: &str) -> String {
        self.by_path.lock().unwrap().get(path).cloned().unwrap_or_default()
    }

    pub fn keep(&self, path: &str, text: String) -> io::Result<()> {
        let mut drafts = self.by_path.lock().unwrap();
        if text.is_empty() {
            drafts.remove(path);
        } else {
            drafts.insert(path.to_owned(), text);
        }
        self.state.stash(FILE, &serde_json::to_vec(&*drafts)?)
    }

    /// Takes the drafts of a moved note along, also those of its parts: `note.md#part`.
    pub fn follow(&self, from: &str, to: &str) -> io::Result<()> {
        let mut drafts = self.by_path.lock().unwrap();
        let part = |path: &str| {
            path.strip_prefix(from).filter(|rest| rest.is_empty() || rest.starts_with('#')).map(str::to_owned)
        };
        let moved: Vec<_> = drafts.keys().filter_map(|path| Some((path.clone(), part(path)?))).collect();
        for (old, rest) in moved {
            let text = drafts.remove(&old).unwrap_or_default();
            drafts.insert(format!("{to}{rest}"), text);
        }
        self.state.stash(FILE, &serde_json::to_vec(&*drafts)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::scratch;

    #[test]
    fn unsent_words_are_there_after_a_restart() {
        let state = scratch();
        let drafts = Drafts::new(state.clone()).unwrap();
        drafts.keep("a.md", "half an 想法".into()).unwrap();
        drafts.keep("b.md", "sent".into()).unwrap();
        drafts.keep("b.md", String::new()).unwrap();
        drafts.keep("b.md#map", "part".into()).unwrap();
        drafts.follow("b.md", "c.md").unwrap();
        let next = Drafts::new(state).unwrap();
        assert_eq!((next.of("b.md#map").as_str(), next.of("c.md#map").as_str()), ("", "part"));
        assert_eq!((next.of("a.md").as_str(), next.of("b.md").as_str()), ("half an 想法", ""));
    }
}
