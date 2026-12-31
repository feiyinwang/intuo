use crate::files::{Folder, has_extension, is_elsewhere};
use base64::Engine as _;
use percent_encoding::percent_decode_str;
use std::collections::HashMap;
use std::io;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use unicode_normalization::UnicodeNormalization;

const KINDS: [(&str, &str); 10] = [
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("gif", "image/gif"),
    ("webp", "image/webp"),
    ("avif", "image/avif"),
    ("svg", "image/svg+xml"),
    ("heic", "image/heic"),
    ("bmp", "image/bmp"),
    ("tiff", "image/tiff"),
];
/// A missing picture makes us list the folder again, but not more often than this.
const LIST_AGAIN: Duration = Duration::from_secs(2);

/// Where the pictures are, by file name. Listed when the first one is asked for.
#[derive(Default)]
pub struct Pictures {
    known: Mutex<(Option<Instant>, HashMap<String, String>)>,
}

impl Pictures {
    /// The bytes and type of a picture. `address` is the note's path and what
    /// the note writes for the picture, with a line break between, percent-encoded.
    pub fn read(&self, folder: &Folder, address: &str) -> io::Result<Option<(Vec<u8>, &'static str)>> {
        let address = percent_decode_str(address).decode_utf8_lossy();
        let Some(path) = address.split_once('\n').and_then(|(note, wanted)| self.find(folder, note, wanted)) else {
            return Ok(None);
        };
        Ok(folder.read(&path)?.zip(kind(&path)))
    }

    /// Next to the note first, then from the top, then a file of that name anywhere.
    fn find(&self, folder: &Folder, note: &str, wanted: &str) -> Option<String> {
        kind(wanted)?;
        let own = note.rsplit_once('/').map_or("", |(own, _)| own);
        let there = |from: &str| joined(from, wanted).filter(|path| folder.is_file(path));
        there(own).or_else(|| there("")).or_else(|| self.named(folder, &name(wanted)))
    }

    fn named(&self, folder: &Folder, name: &str) -> Option<String> {
        let mut known = self.known.lock().unwrap();
        let found = known.1.get(name).filter(|path| folder.is_file(path)).cloned();
        if found.is_some() || known.0.is_some_and(|at| at.elapsed() < LIST_AGAIN) {
            return found;
        }
        let mut all = folder.list(&KINDS.map(|(end, _)| end));
        all.sort_by_key(|path| std::cmp::Reverse((path.matches('/').count(), path.clone())));
        let by_name = all.into_iter().map(|path| (self::name(&path), path)).collect();
        *known = (Some(Instant::now()), by_name);
        known.1.get(name).cloned()
    }
}

/// Writes a new picture. It never takes the place of another file.
pub fn add(folder: &Folder, path: &str, base64: &str) -> io::Result<()> {
    let wrong = |why: String| io::Error::new(io::ErrorKind::InvalidInput, why);
    kind(path).ok_or_else(|| wrong(format!("not a picture: {path}")))?;
    let bytes = base64::prelude::BASE64_STANDARD.decode(base64).map_err(|error| wrong(error.to_string()))?;
    match folder.replace(path, None, &bytes)? {
        true => Ok(()),
        false => Err(io::Error::new(io::ErrorKind::AlreadyExists, format!("{path} is there already"))),
    }
}

fn kind(path: &str) -> Option<&'static str> {
    KINDS.iter().find(|(end, _)| has_extension(path, &[end])).map(|(_, kind)| *kind)
}

fn name(path: &str) -> String {
    path.rsplit('/').next().unwrap_or(path).nfc().flat_map(char::to_lowercase).collect()
}

/// `../pics/a.png` seen from `Ideas/Trips` is `Ideas/pics/a.png`. None outside the notes.
fn joined(from: &str, wanted: &str) -> Option<String> {
    let mut parts: Vec<_> = from.split('/').filter(|part| !part.is_empty()).collect();
    for part in wanted.split('/') {
        match part {
            "" | "." => {}
            ".." => drop(parts.pop()?),
            _ => parts.push(part),
        }
    }
    let top = if is_elsewhere(from) { "/" } else { "" };
    Some(format!("{top}{}", parts.join("/")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::scratch;

    #[test]
    fn finds_pictures_beside_the_note_and_by_name() {
        let folder = scratch();
        let pictures = Pictures::default();
        for path in ["Ideas/pics/a.png", "Deep/er/海 边.JPG", "a.png", "note.md"] {
            folder.replace(path, None, path.as_bytes()).unwrap();
        }
        let find = |note: &str, wanted: &str| pictures.find(&folder, note, wanted);
        assert_eq!(find("Ideas/Trip.md", "pics/a.png").as_deref(), Some("Ideas/pics/a.png"));
        assert_eq!(find("Ideas/x/Trip.md", "../pics/a.png").as_deref(), Some("Ideas/pics/a.png"));
        assert_eq!(find("Ideas/Trip.md", "a.png").as_deref(), Some("a.png"));
        assert_eq!(find("Trip.md", "海 边.jpg").as_deref(), Some("Deep/er/海 边.JPG"));
        let other = scratch();
        other.replace("img/b.png", None, b"b").unwrap();
        let from = |name| other.root().join(name).to_str().unwrap().to_owned();
        assert_eq!(find(&from("README.md"), "img/b.png"), None);
        folder.allow(&from("README.md"));
        assert_eq!(find(&from("README.md"), "img/b.png"), Some(from("img/b.png")));
        assert_eq!(find("Trip.md", "../../etc/a.svg"), None);
        assert_eq!(find("Trip.md", "note.md"), None);
        let (bytes, kind) = pictures.read(&folder, "Trip.md%0A%E6%B5%B7%20%E8%BE%B9.jpg").unwrap().unwrap();
        assert_eq!((bytes.as_slice(), kind), ("Deep/er/海 边.JPG".as_bytes(), "image/jpeg"));
    }

    #[test]
    fn a_new_picture_never_replaces_a_file() {
        let folder = scratch();
        add(&folder, "Trip-assets/a.png", "b25l").unwrap();
        assert!(add(&folder, "Trip-assets/a.png", "dHdv").is_err());
        assert!(add(&folder, "Trip.md", "dHdv").is_err());
        assert_eq!(folder.read("Trip-assets/a.png").unwrap().unwrap(), b"one");
    }
}
