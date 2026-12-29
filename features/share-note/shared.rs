//! Which notes are online, and how to change them there. It is written into
//! the notes folder, so another computer with the same notes can answer too.
//! The page decides what is in it. Only the note's path is known here.

use crate::files::Folder;
use serde_json::{Value, json};
use std::io::{self, Error, ErrorKind};

const PLACE: &str = ".intuo/shared";

pub fn all(folder: &Folder) -> Vec<Value> {
    let names = folder.names(PLACE).into_iter().filter(|name| name.strip_suffix(".json").is_some_and(is_id));
    let read = |name| serde_json::from_slice(&folder.read(&format!("{PLACE}/{name}")).ok()??).ok();
    names.filter_map(read).collect()
}

pub fn keep(folder: &Folder, id: &str, shared: &Value) -> io::Result<()> {
    let path = path_of(id)?;
    let bytes = serde_json::to_vec_pretty(shared)?;
    for _ in 0..3 {
        if folder.replace(&path, folder.read(&path)?.as_deref(), &bytes)? {
            return Ok(());
        }
    }
    Err(Error::other(format!("{path} keeps changing")))
}

pub fn forget(folder: &Folder, id: &str) -> io::Result<()> {
    folder.remove(&path_of(id)?)
}

/// A note that moved is still the one that is online.
pub fn follow(folder: &Folder, from: &str, to: &str) -> io::Result<()> {
    for mut one in all(folder).into_iter().filter(|one| one["note"] == from) {
        one["note"] = json!(to);
        let id = one["id"].as_str().unwrap_or_default().to_owned();
        keep(folder, &id, &one)?;
    }
    Ok(())
}

fn path_of(id: &str) -> io::Result<String> {
    is_id(id).then(|| format!("{PLACE}/{id}.json")).ok_or_else(|| Error::new(ErrorKind::InvalidInput, "not an id"))
}

fn is_id(id: &str) -> bool {
    !id.is_empty() && id.bytes().all(|sign| sign.is_ascii_lowercase() || sign.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::scratch;

    #[test]
    fn what_is_online_is_kept_and_follows_its_note() {
        let folder = scratch();
        assert!(all(&folder).is_empty());
        keep(&folder, "abc2", &json!({ "id": "abc2", "note": "a.md" })).unwrap();
        keep(&folder, "abc2", &json!({ "id": "abc2", "note": "a.md", "level": "all" })).unwrap();
        folder.replace(".intuo/shared/abc2 2.json", None, b"{}").unwrap();
        folder.replace(".intuo/shared/half.json", None, b"{").unwrap();
        follow(&folder, "a.md", "b/c.md").unwrap();
        assert_eq!(all(&folder), [json!({ "id": "abc2", "note": "b/c.md", "level": "all" })]);
        for id in ["", "../a", "A", "a/b"] {
            keep(&folder, id, &json!({})).unwrap_err();
        }
        forget(&folder, "abc2").unwrap();
        assert!(all(&folder).is_empty());
    }
}
