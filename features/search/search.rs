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

#[derive(Serialize)]
pub struct Alike {
    pub paths: Vec<String>,
    /// How telling each word is. Words that many notes have are left out.
    pub weights: std::collections::HashMap<String, f32>,
}

/// A word in more than one of so many notes tells nothing.
const TELLING: f32 = 12.0;
/// But a word in no more notes than this always tells something, or a small folder would have none.
const FEW: f32 = 6.0;

pub fn alike(notes: &Notes, wanted: &[String], limit: usize) -> Alike {
    let having: Vec<(&String, Vec<usize>)> = notes
        .by_path
        .par_iter()
        .filter_map(|(path, note)| {
            let text = format!("{} {}", title(path).to_lowercase(), note.lower);
            let mut has = vec![false; wanted.len()];
            for word in text.split(|sign: char| !sign.is_alphanumeric()).filter(|word| word.len() > 2) {
                let word = stem(word);
                for (index, one) in wanted.iter().enumerate() {
                    has[index] |= *one == word;
                }
            }
            // Words written without spaces are looked for as they are.
            for (index, one) in wanted.iter().enumerate() {
                has[index] |=
                    one.chars().any(|sign| ('\u{3040}'..='\u{9fff}').contains(&sign)) && text.contains(one.as_str());
            }
            let found: Vec<_> = (0..wanted.len()).filter(|index| has[*index]).collect();
            (!found.is_empty()).then_some((path, found))
        })
        .collect();
    let all = notes.by_path.len() as f32;
    let count = |index| having.iter().filter(|(_, found)| found.contains(&index)).count() as f32;
    let weights: Vec<f32> = (0..wanted.len())
        .map(|index| (count(index), all / count(index).max(1.0)))
        .map(|(count, rare)| if rare < TELLING && count > FEW { 0.0 } else { rare.ln().max(0.1) })
        .collect();
    let mut scored: Vec<_> = having
        .iter()
        .map(|(path, found)| (found.iter().map(|index| weights[*index]).sum::<f32>(), *path))
        .filter(|(score, _)| *score > 0.0)
        .collect();
    scored.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(b.1)));
    Alike {
        paths: scored.into_iter().take(limit).map(|(_, path)| path.clone()).collect(),
        weights: wanted.iter().cloned().zip(weights).filter(|(_, weight)| *weight > 0.0).collect(),
    }
}

/// The same as `stem` in the map's tree.ts.
fn stem(word: &str) -> String {
    let short = ["ing", "ed", "es", "s", "e"].iter().find_map(|end| word.strip_suffix(end)).unwrap_or(word);
    if short.chars().count() < 3 {
        return word.into();
    }
    let mut signs: Vec<char> = short.chars().collect();
    if let [.., a, b] = signs[..]
        && a == b
        && !"aeiou".contains(a)
    {
        signs.pop();
    }
    signs.into_iter().collect()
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
        let hit = &search(&notes, "想法", 10)[0];
        assert_eq!((hit.line.as_str(), hit.number), ("about Writing 想法", 2));
    }

    #[test]
    fn notes_that_share_rarer_words_come_first() {
        let mut notes = Notes::default();
        for index in 0..20 {
            notes.set(&format!("Lamp {index}.md"), "They walked home".into(), 1);
        }
        notes.set("Aunt.md", "She taught us swimming on an island".into(), 1);
        notes.set("Beach.md", "Nobody swims".into(), 1);
        notes.set("岛.md", "孩子先会游泳".into(), 1);
        let words = |words: &[&str]| words.iter().map(|word| word.to_string()).collect::<Vec<_>>();
        let found = alike(&notes, &words(&["swim", "island", "walk"]), 10);
        assert_eq!(found.paths, ["Aunt.md", "Beach.md"]);
        assert!(!found.weights.contains_key("walk"), "a word of nearly every note tells nothing");
        assert_eq!(alike(&notes, &words(&["游泳"]), 10).paths, ["岛.md"]);
    }
}
