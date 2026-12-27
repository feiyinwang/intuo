use crate::files::Folder;
use crate::links::targets;
use crate::notes::Notes;
use std::io;

const TRASH: &str = ".trash";

/// A note whose links must change: its path, its bytes now and its new text.
pub struct Relinked {
    path: String,
    before: Vec<u8>,
    after: String,
}

/// Every note that links to `from`, with those links written for `to`.
pub fn relink(folder: &Folder, notes: &Notes, from: &str, to: &str) -> Vec<Relinked> {
    let name = to.strip_suffix(".md").unwrap_or(to);
    let taken = notes.meant(name.rsplit('/').next().unwrap_or(name)).is_some_and(|path| path != from);
    let link = if taken { name } else { name.rsplit('/').next().unwrap_or(name) };
    let relinked = |path: &String| {
        let before = folder.read(path).ok()??;
        let text = std::str::from_utf8(&before).ok()?;
        let mut after = String::with_capacity(text.len());
        let mut done = 0;
        for range in targets(text).into_iter().filter(|range| notes.meant(&text[range.clone()]) == Some(from)) {
            after.push_str(&text[done..range.start]);
            after.push_str(link);
            done = range.end;
        }
        after.push_str(&text[done..]);
        (after != text).then(|| Relinked { path: path.clone(), after, before: before.clone() })
    };
    notes.backlinks.of(from).iter().filter_map(relinked).collect()
}

/// Writes the new links. A note that changed meanwhile keeps its text.
pub fn write(folder: &Folder, relinked: Vec<Relinked>, from: &str, to: &str) -> Vec<String> {
    let place = |path: String| if path == from { to.to_owned() } else { path };
    let written = relinked.into_iter().filter_map(|one| {
        let path = place(one.path);
        folder.replace(&path, Some(&one.before), one.after.as_bytes()).is_ok_and(|done| done).then_some(path)
    });
    written.collect()
}

/// A free place in the trash for a note.
pub fn trash_place(folder: &Folder, path: &str) -> io::Result<String> {
    let name = path.rsplit('/').next().unwrap_or(path);
    let name = name.strip_suffix(".md").unwrap_or(name);
    let places = std::iter::once(format!("{TRASH}/{name}.md")).chain((2..).map(|n| format!("{TRASH}/{name} {n}.md")));
    places.take(10_000).find(|place| !folder.is_file(place)).ok_or_else(|| io::Error::other("the trash is full"))
}
