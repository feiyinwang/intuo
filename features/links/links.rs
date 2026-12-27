use memchr::memmem;
use std::collections::HashMap;
use std::ops::Range;
use unicode_normalization::UnicodeNormalization;

/// What a `[[link]]` and a note's name are compared by: the last part of the
/// path, without `.md`, in one Unicode form and one case.
pub fn key(name: &str) -> String {
    let last = name.trim().rsplit('/').next().unwrap_or(name);
    let bare = match last.len().checked_sub(3).and_then(|at| last.split_at_checked(at)) {
        Some((bare, end)) if end.eq_ignore_ascii_case(".md") => bare,
        _ => last,
    };
    bare.nfc().flat_map(char::to_lowercase).collect()
}

/// Where each link's target name sits in `text`: `[[name#part|shown]]` gives `name`.
pub fn targets(text: &str) -> Vec<Range<usize>> {
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(open) = memmem::find(&text.as_bytes()[from..], b"[[") {
        let start = from + open + 2;
        let line_end = memchr::memchr(b'\n', &text.as_bytes()[start..]).map_or(text.len(), |at| start + at);
        let Some(length) = text[start..line_end].find("]]") else {
            from = start;
            continue;
        };
        let inside = &text[start..start + length];
        if let Some(nested) = inside.rfind("[[") {
            from = start + nested;
            continue;
        }
        let name = inside.split(['#', '|']).next().unwrap_or(inside);
        if !name.trim().is_empty() {
            found.push(start..start + name.len());
        }
        from = start + length + 2;
    }
    found
}

/// Which notes link to a name. A note is known by its path.
#[derive(Default)]
pub struct Backlinks {
    to: HashMap<String, Vec<String>>,
}

impl Backlinks {
    pub fn replace(&mut self, path: &str, old: &str, new: &str) {
        let (old, new) = (keys(old), keys(new));
        for gone in old.iter().filter(|key| !new.contains(key)) {
            if let Some(paths) = self.to.get_mut(gone) {
                paths.retain(|one| one != path);
                if paths.is_empty() {
                    self.to.remove(gone);
                }
            }
        }
        for added in new.into_iter().filter(|key| !old.contains(key)) {
            self.to.entry(added).or_default().push(path.to_owned());
        }
    }

    pub fn of(&self, name: &str) -> &[String] {
        self.to.get(&key(name)).map_or(&[], Vec::as_slice)
    }
}

pub fn keys(text: &str) -> Vec<String> {
    let mut keys: Vec<_> = targets(text).into_iter().map(|range| key(&text[range])).collect();
    keys.sort_unstable();
    keys.dedup();
    keys
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(text: &str) -> Vec<&str> {
        targets(text).into_iter().map(|range| &text[range]).collect()
    }

    #[test]
    fn finds_link_names() {
        assert_eq!(names("a [[One]] b [[Two#part|shown]] ![[pic.png]]"), ["One", "Two", "pic.png"]);
        assert_eq!(names("[[想法]] [[ ]] [[broken\n]] [[a [[b]]"), ["想法", "b"]);
        assert_eq!(names("[["), [""; 0]);
    }

    #[test]
    fn the_same_name_in_any_spelling_is_the_same_note() {
        assert_eq!(key("Ideas/Cafe\u{301}.md"), key("CAFÉ"));
        assert_eq!(key("想法"), "想法");
    }

    #[test]
    fn backlinks_follow_edits() {
        let mut links = Backlinks::default();
        links.replace("a.md", "", "[[One]] [[one]]");
        links.replace("b.md", "", "[[One]]");
        assert_eq!(links.of("ONE"), ["a.md", "b.md"]);
        links.replace("a.md", "[[One]] [[one]]", "[[Two]]");
        assert_eq!(links.of("One"), ["b.md"]);
        assert_eq!(links.of("Two"), ["a.md"]);
    }
}
