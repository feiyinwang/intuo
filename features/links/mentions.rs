use crate::links::{key, targets};
use crate::notes::Notes;
use serde::Serialize;
use std::collections::{HashMap, HashSet};

/// A line in another note that links to this one.
#[derive(Serialize)]
pub struct Mention {
    pub path: String,
    /// What to write between `[[` and `]]` to mean that note.
    pub link: String,
    pub line: String,
    /// The line of this note it is about, from 1. None when only the note as a
    /// whole is meant.
    pub about: Option<usize>,
}

#[derive(Serialize)]
pub struct Mentions {
    pub mentions: Vec<Mention>,
    /// How many lines the note had when they were placed.
    pub lines: usize,
}

const LONGEST_LINE: usize = 400;
const FEWEST_SHARED: usize = 2;
/// How far the best line must be ahead of the next one.
const CLEAR: f32 = 1.5;
const COMMON: &[&str] = &[
    "the", "and", "for", "that", "this", "with", "you", "are", "was", "were", "have", "has", "had", "not", "but",
    "from", "they", "what", "when", "which", "will", "would", "can", "could", "about", "into", "your", "their",
    "there", "then", "than", "because", "its", "how", "why", "who", "all", "more", "one", "also", "just", "like",
    "https", "http", "www", "com", "我们", "他们", "可以", "就是", "一个", "这个", "那个", "没有", "什么", "因为",
    "所以", "自己",
];

pub fn mentions(notes: &Notes, path: &str) -> Mentions {
    let text = notes.by_path.get(path).map_or("", |note| &note.text);
    let lines: Vec<_> = text.split('\n').collect();
    let mut found = Vec::new();
    let mut plain = Vec::new();
    let mut sources: Vec<_> = notes.backlinks.of(path).iter().filter(|source| *source != path).collect();
    sources.sort_by_key(|source| std::cmp::Reverse(notes.by_path.get(*source).map_or(0, |note| note.changed)));
    for source in sources {
        let Some(note) = notes.by_path.get(source) else { continue };
        let mut above: Vec<&str> = Vec::new();
        for line in prose(&note.text) {
            let indent = |line: &str| line.len() - line.trim_start().len();
            while !line.trim().is_empty() && above.last().is_some_and(|last| indent(last) >= indent(line)) {
                above.pop();
            }
            let holder = above.last().copied();
            if !line.trim().is_empty() {
                above.push(line);
            }
            let Some(part) = parts(line).find(|(name, _)| notes.meant(name) == Some(path)).map(|(_, part)| part) else {
                continue;
            };
            let about = if part.is_empty() { None } else { find_part(&lines, part) };
            if part.is_empty() {
                plain.push((found.len(), line));
            }
            // Words that were taken from here say nothing new, the card they went into does.
            let shown = line.contains("|↗]]");
            let line = if shown { holder.unwrap_or(line) } else { line };
            let line = line.trim().chars().take(LONGEST_LINE).collect();
            found.push(Mention { path: source.clone(), link: notes.link_to(source), line, about });
        }
    }
    let placed = place(&lines, &plain.iter().map(|(_, line)| *line).collect::<Vec<_>>(), &key(path));
    for ((index, _), about) in plain.into_iter().zip(placed) {
        found[index].about = about;
    }
    Mentions { mentions: found, lines: lines.len() }
}

/// The lines a reader reads: not the properties on top, not code.
fn prose(text: &str) -> impl Iterator<Item = &str> {
    let after_properties = text
        .strip_prefix("---\n")
        .and_then(|rest| rest.find("\n---").map(|end| &rest[end + 4..]))
        .and_then(|rest| rest.split_once('\n').map(|(_, rest)| rest));
    let mut fence = None;
    after_properties.unwrap_or(text).split('\n').filter(move |line| {
        let start = line.trim_start();
        let mark = ["```", "~~~"].into_iter().find(|mark| start.starts_with(mark));
        match (fence, mark) {
            (None, Some(mark)) => fence = Some(mark),
            (Some(open), Some(mark)) if open == mark => fence = None,
            (None, None) => return true,
            _ => {}
        }
        false
    })
}

/// The links of a line as (name, part): `[[Trip#Plan|shown]]` gives `Trip` and `Plan`.
fn parts(line: &str) -> impl Iterator<Item = (&str, &str)> {
    targets(line).into_iter().filter(|range| line[..range.start].matches('`').count().is_multiple_of(2)).map(|range| {
        let rest = &line[range.end..];
        let part = rest.strip_prefix('#').and_then(|part| part.split(['|', ']']).next()).unwrap_or("");
        (&line[range], part)
    })
}

/// The words of a heading in small letters. A link can't hold every sign, so signs don't count.
fn bare(words: &str) -> String {
    let plain: String = words
        .chars()
        .map(|sign| if sign.is_ascii_punctuation() && !matches!(sign, '-' | '_' | '\'') { ' ' } else { sign })
        .collect();
    plain.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// The line, from 1, that a link's part names: a heading, or `^id` for a line.
pub fn find_part(lines: &[&str], part: &str) -> Option<usize> {
    let wanted = part.trim();
    // Of a heading under others only the last one is looked for.
    let heading = bare(wanted.rsplit('#').next().unwrap_or(wanted));
    let same = |line: &&str| match wanted.strip_prefix('^') {
        Some(id) => line.trim_end().strip_suffix(id).is_some_and(|before| before.ends_with(" ^") || before == "^"),
        None => line.starts_with('#') && bare(line.trim_start_matches('#')) == heading,
    };
    lines.iter().position(same).map(|index| index + 1)
}

/// For each sentence the line that shares its most telling words. A word tells
/// more the fewer lines have it.
fn place(lines: &[&str], sentences: &[&str], own_name: &str) -> Vec<Option<usize>> {
    if sentences.is_empty() {
        return Vec::new();
    }
    let ignored: HashSet<_> = words(own_name).collect();
    let mut having: HashMap<String, Vec<usize>> = HashMap::new();
    let told: Vec<HashSet<String>> = sentences
        .iter()
        .map(|one| words(&one.to_lowercase()).filter(|word| !ignored.contains(word)).collect())
        .collect();
    for word in told.iter().flatten() {
        having.entry(word.clone()).or_default();
    }
    for (index, line) in lines.iter().enumerate() {
        for word in words(&line.to_lowercase()) {
            if let Some(at) = having.get_mut(&word)
                && at.last() != Some(&index)
            {
                at.push(index);
            }
        }
    }
    told.iter()
        .map(|told| {
            let mut scores: HashMap<usize, (usize, f32)> = HashMap::new();
            for at in told.iter().map(|word| &having[word]) {
                for index in at {
                    let score = scores.entry(*index).or_default();
                    *score = (score.0 + 1, score.1 + 1.0 / at.len() as f32);
                }
            }
            let mut best: Vec<_> = scores.into_iter().map(|(index, (shared, score))| (score, shared, index)).collect();
            best.sort_unstable_by(|a, b| b.0.total_cmp(&a.0));
            let (score, shared, index) = *best.first()?;
            let clear = best.get(1).is_none_or(|next| score >= next.0 * CLEAR);
            (shared >= FEWEST_SHARED && clear).then_some(index + 1)
        })
        .collect()
}

/// Words of three letters or more. Chinese has no spaces, so every two signs count as one.
fn words(text: &str) -> impl Iterator<Item = String> {
    let is_wide = |sign: char| ('\u{3040}'..='\u{9fff}').contains(&sign) || ('\u{ac00}'..='\u{d7af}').contains(&sign);
    let mut found = Vec::new();
    for run in text.split(|sign: char| !sign.is_alphanumeric()) {
        for piece in run.chars().collect::<Vec<_>>().chunk_by(|a, b| is_wide(*a) == is_wide(*b)) {
            if is_wide(piece[0]) {
                found.extend(piece.windows(2).map(|pair| pair.iter().collect::<String>()));
            } else if piece.len() > 2 {
                found.push(piece.iter().collect());
            }
        }
    }
    found.into_iter().filter(|word| !COMMON.contains(&word.as_str()))
}

#[derive(Serialize)]
pub struct Peek {
    pub path: String,
    pub text: String,
    /// How many notes link there.
    pub linked: usize,
}

const PEEK_LINES: usize = 8;

/// The first lines of the note a link means, or of the part it names.
pub fn peek(notes: &Notes, link: &str) -> Option<Peek> {
    let (name, part) = link.split_once('#').unwrap_or((link, ""));
    let path = notes.find(name)?;
    let text = &notes.by_path.get(path)?.text;
    let lines: Vec<_> = prose(text).collect();
    let from = if part.is_empty() { 0 } else { find_part(&lines, part).map_or(0, |line| line - 1) };
    let shown = lines[from..].iter().filter(|line| !line.trim().is_empty()).take(PEEK_LINES);
    let text = shown.map(|line| line.chars().take(LONGEST_LINE).collect::<String>()).collect::<Vec<_>>().join("\n");
    Some(Peek { path: path.to_owned(), text, linked: notes.backlinks.of(path).len() })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn notes(all: &[(&str, &str)]) -> Notes {
        let mut notes = Notes::default();
        for (index, (path, text)) in all.iter().enumerate() {
            notes.set(path, (*text).into(), index as u64);
        }
        notes
    }

    fn abouts(notes: &Notes, path: &str) -> Vec<(String, Option<usize>)> {
        mentions(notes, path).mentions.into_iter().map(|one| (one.path, one.about)).collect()
    }

    #[test]
    fn a_link_belongs_to_the_line_it_is_about() {
        let notes = notes(&[
            ("Trip.md", "Intro\n- Rent a bike near the harbour\n- 在海边看日出\n## Food\n- Fish soup ^soup"),
            ("a.md", "The [[Trip]]: is the harbour bike shop open?"),
            ("b.md", "[[Trip]] 想去海边等日出"),
            ("c.md", "[[Trip#Food]] and [[Trip#^soup|soup]]"),
            ("d.md", "[[trip.md]] nothing in common\n```\n[[Trip]]\n```"),
            ("e.md", "---\nup: [[Trip]]\n---\n`[[Trip]]`"),
        ]);
        let expected = [("d.md", None), ("c.md", Some(4)), ("b.md", Some(3)), ("a.md", Some(2))];
        assert_eq!(abouts(&notes, "Trip.md"), expected.map(|(path, about)| (path.to_owned(), about)));
    }

    #[test]
    fn words_taken_from_a_note_are_told_by_the_card_they_went_into() {
        let notes =
            notes(&[("Aunt.md", "My aunt ^a1"), ("Novel.md", "- Anna\n- She never swims\n  My aunt [[Aunt#^a1|↗]]")]);
        assert_eq!(mentions(&notes, "Aunt.md").mentions[0].line, "- She never swims");
    }

    #[test]
    fn a_name_two_notes_share_counts_for_neither() {
        let notes = notes(&[("a/One.md", ""), ("b/One.md", ""), ("c.md", "[[One]]"), ("d.md", "[[b/One]]")]);
        assert_eq!(abouts(&notes, "a/One.md"), []);
        assert_eq!(abouts(&notes, "b/One.md"), [("d.md".to_owned(), None)]);
        assert_eq!((notes.link_to("a/One.md"), notes.link_to("c.md")), ("a/One".into(), "c".into()));
    }

    #[test]
    fn peeks_at_the_part_a_link_names() {
        let notes = notes(&[("Trip.md", "---\na: b\n---\nIntro\n\n## Food\nFish")]);
        assert_eq!(peek(&notes, "trip").unwrap().text, "Intro\n## Food\nFish");
        assert_eq!(peek(&notes, "Trip#food").unwrap().text, "## Food\nFish");
        assert!(peek(&notes, "Other").is_none());
    }
}
