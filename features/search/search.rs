use crate::notes::{Note, Notes};
use memchr::memmem::Finder;
use rayon::prelude::*;
use serde::Serialize;

#[derive(Serialize)]
pub struct Hit {
    pub path: String,
    /// The line that matched, empty when only the title did.
    pub line: String,
    /// Its number in the note, from 1.
    pub number: usize,
}

#[derive(PartialEq, Eq, PartialOrd, Ord)]
enum Rank {
    SameTitle,
    TitleStart,
    InTitle,
    InText,
}

const LONGEST_LINE: usize = 160;

/// Notes that hold every word of `query`, best first. No query gives the
/// notes that changed last.
pub fn search(notes: &Notes, query: &str, limit: usize) -> Vec<Hit> {
    let query = query.trim().to_lowercase();
    let words = finders(&query);
    best(notes, &query, &words, limit, Rank::InText).into_iter().map(|(path, note)| hit(path, note, &words)).collect()
}

/// Like `search`, but only titles count.
pub fn by_name(notes: &Notes, query: &str, limit: usize) -> Vec<String> {
    let query = query.trim().to_lowercase();
    best(notes, &query, &finders(&query), limit, Rank::InTitle).into_iter().map(|(path, _)| path.clone()).collect()
}

/// The notes with at least two ideas that changed last.
pub fn with_ideas(notes: &Notes, limit: usize) -> Vec<&String> {
    let mut all: Vec<_> = notes.by_path.iter().collect();
    all.sort_unstable_by_key(|(path, note)| (std::cmp::Reverse(note.changed), *path));
    all.into_iter()
        .filter(|(_, note)| note.text.lines().filter(|line| is_idea(line)).nth(1).is_some())
        .map(|(path, _)| path)
        .take(limit)
        .collect()
}

fn is_idea(line: &str) -> bool {
    let item = ["- ", "* ", "+ ", "## ", "### "].iter().find_map(|mark| line.strip_prefix(mark));
    item.or_else(|| line.trim_start_matches(|sign: char| sign.is_ascii_digit()).strip_prefix(". "))
        .is_some_and(|words| !words.trim().is_empty())
}

fn finders(query: &str) -> Vec<Finder<'_>> {
    query.split_whitespace().map(|word| Finder::new(word.as_bytes())).collect()
}

fn best<'a>(notes: &'a Notes, query: &str, words: &[Finder], limit: usize, least: Rank) -> Vec<(&'a String, &'a Note)> {
    let mut found: Vec<_> = notes
        .by_path
        .par_iter()
        .filter_map(|(path, note)| {
            Some((rank(path, note, query, words, &least)?, std::cmp::Reverse(note.changed), path, note))
        })
        .collect();
    let order = |a: &(Rank, _, &String, &Note), b: &(Rank, _, &String, &Note)| (&a.0, a.1, a.2).cmp(&(&b.0, b.1, b.2));
    if found.len() > limit {
        found.select_nth_unstable_by(limit, order);
        found.truncate(limit);
    }
    found.sort_unstable_by(order);
    found.into_iter().map(|(_, _, path, note)| (path, note)).collect()
}

fn rank(path: &str, note: &Note, query: &str, words: &[Finder], least: &Rank) -> Option<Rank> {
    let title = title(path).to_lowercase();
    let in_title = |word: &Finder| word.find(title.as_bytes()).is_some();
    if title == query {
        Some(Rank::SameTitle)
    } else if title.starts_with(query) {
        Some(Rank::TitleStart)
    } else if words.iter().all(in_title) {
        Some(Rank::InTitle)
    } else if *least == Rank::InTitle {
        None
    } else {
        words.iter().all(|word| in_title(word) || word.find(note.lower.as_bytes()).is_some()).then_some(Rank::InText)
    }
}

fn hit(path: &str, note: &Note, words: &[Finder]) -> Hit {
    let first = words.iter().filter_map(|word| word.find(note.lower.as_bytes())).min();
    let number = first.map_or(0, |at| memchr::memchr_iter(b'\n', &note.lower.as_bytes()[..at]).count() + 1);
    let line = number.checked_sub(1).and_then(|index| note.text.split('\n').nth(index)).unwrap_or("");
    Hit { path: path.to_owned(), line: line.trim().chars().take(LONGEST_LINE).collect(), number }
}

pub fn title(path: &str) -> &str {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.rsplit_once('.').map_or(name, |(title, _)| title)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths(notes: &Notes, query: &str) -> Vec<String> {
        search(notes, query, 10).into_iter().map(|hit| hit.path).collect()
    }

    #[test]
    fn titles_come_before_text_and_new_before_old() {
        let mut notes = Notes::default();
        for (path, text, changed) in [
            ("Writing.md", "x", 1),
            ("Writing daily.md", "x", 2),
            ("On writing.md", "x", 3),
            ("Old.md", "about writing", 4),
            ("New.md", "first\nabout Writing 想法", 5),
            ("Other.md", "nothing", 6),
        ] {
            notes.set(path, text.into(), changed);
        }
        assert_eq!(paths(&notes, "WRITING"), ["Writing.md", "Writing daily.md", "On writing.md", "New.md", "Old.md"]);
        assert_eq!(paths(&notes, "想法 about"), ["New.md"]);
        assert_eq!(paths(&notes, "")[..2], ["Other.md", "New.md"]);
        assert!(paths(&notes, "missing").is_empty());
        assert_eq!(by_name(&notes, "writing", 2), ["Writing.md", "Writing daily.md"]);
        notes.set("Cards.md", "# Day\n\n- one\n2. two\n".into(), 3);
        notes.set("One.md", "- one\n- \n  - in\n".into(), 9);
        assert_eq!(with_ideas(&notes, 10), ["Cards.md"]);
        let hit = &search(&notes, "想法", 10)[0];
        assert_eq!((hit.line.as_str(), hit.number), ("about Writing 想法", 2));
    }
}
