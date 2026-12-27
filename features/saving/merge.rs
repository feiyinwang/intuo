use serde::{Deserialize, Serialize};
use similar::{Algorithm, DiffOp, capture_diff_slices};
use std::ops::Range;

/// One replacement, counted in UTF-16 units like the editor counts.
#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Change {
    pub from: usize,
    pub to: usize,
    pub insert: String,
}

/// Joins two edits of the same text. Where both sides changed the same lines,
/// both versions stay, the one from the disk first.
pub fn merge(base: &str, mine: &str, disk: &str) -> String {
    if mine == base || mine == disk {
        return disk.to_owned();
    }
    if disk == base {
        return mine.to_owned();
    }
    let (base, mine, disk) = (lines(base), lines(mine), lines(disk));
    let (my_edits, disk_edits) = (edits(&base, &mine), edits(&base, &disk));
    let (mut my_next, mut disk_next) = (0, 0);
    let mut at = 0;
    let mut merged: Vec<&str> = Vec::new();
    while my_next < my_edits.len() || disk_next < disk_edits.len() {
        let start = my_edits.get(my_next).into_iter().chain(disk_edits.get(disk_next)).map(|edit| edit.0.start).min();
        let start = start.unwrap_or(at);
        merged.extend(&base[at..start]);
        let (my_first, disk_first) = (my_next, disk_next);
        let mut end = start;
        loop {
            let before = (my_next, disk_next);
            while my_edits.get(my_next).is_some_and(|edit| edit.0.start <= end) {
                end = end.max(my_edits[my_next].0.end);
                my_next += 1;
            }
            while disk_edits.get(disk_next).is_some_and(|edit| edit.0.start <= end) {
                end = end.max(disk_edits[disk_next].0.end);
                disk_next += 1;
            }
            if before == (my_next, disk_next) {
                break;
            }
        }
        let region = start..end;
        let my_side = side(&base, &mine, &my_edits[my_first..my_next], &region);
        let disk_side = side(&base, &disk, &disk_edits[disk_first..disk_next], &region);
        if disk_first == disk_next {
            merged.extend(my_side);
        } else if my_first == my_next {
            merged.extend(disk_side);
        } else {
            let mine_only: Vec<_> = my_side.iter().filter(|line| !disk_side.contains(line)).copied().collect();
            merged.extend(disk_side);
            merged.extend(mine_only);
        }
        at = end;
    }
    merged.extend(&base[at..]);
    join(&merged)
}

type Edit = (Range<usize>, Range<usize>);

fn edits(from: &[&str], to: &[&str]) -> Vec<Edit> {
    capture_diff_slices(Algorithm::Histogram, from, to)
        .into_iter()
        .filter(|op| !matches!(op, DiffOp::Equal { .. }))
        .map(|op| (op.old_range(), op.new_range()))
        .collect()
}

/// What one side turned the base lines of `region` into.
fn side<'a>(base: &[&'a str], new: &[&'a str], edits: &[Edit], region: &Range<usize>) -> Vec<&'a str> {
    let mut result = Vec::new();
    let mut at = region.start;
    for (old, now) in edits {
        result.extend(&base[at..old.start]);
        result.extend(&new[now.clone()]);
        at = old.end;
    }
    result.extend(&base[at..region.end]);
    result
}

fn lines(text: &str) -> Vec<&str> {
    text.split_inclusive('\n').collect()
}

/// A last line without its line end gets one when another line follows it.
fn join(lines: &[&str]) -> String {
    let mut text = String::new();
    for line in lines {
        if !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        text.push_str(line);
    }
    text
}

/// The replacements that turn `from` into `to`.
pub fn changes(from: &str, to: &str) -> Vec<Change> {
    let (old, new) = (lines(from), lines(to));
    let mut at = (0, 0);
    let mut found = Vec::new();
    for (gone, come) in edits(&old, &new) {
        let start = at.1 + units(&old[at.0..gone.start]);
        let end = start + units(&old[gone.clone()]);
        found.push(Change { from: start, to: end, insert: new[come].concat() });
        at = (gone.end, end);
    }
    found
}

/// `text` with `changes` made, or `None` when they do not fit it. The result
/// must be `length` units long, which catches two sides that drifted apart.
pub fn apply(text: &str, changes: &[Change], length: usize) -> Option<String> {
    let mut result = String::with_capacity(text.len() + 64);
    let (mut unit, mut byte) = (0, 0);
    let mut advance = |to: usize| -> Option<Range<usize>> {
        let start = byte;
        let mut rest = text[byte..].chars();
        while unit < to {
            let next = rest.next()?;
            unit += next.len_utf16();
            byte += next.len_utf8();
        }
        (unit == to).then_some(start..byte)
    };
    for change in changes {
        result.push_str(&text[advance(change.from)?]);
        advance(change.to)?;
        result.push_str(&change.insert);
    }
    result.push_str(&text[byte..]);
    (result.encode_utf16().count() == length).then_some(result)
}

fn units(lines: &[&str]) -> usize {
    lines.iter().map(|line| line.encode_utf16().count()).sum()
}

/// Writes `text` over the bytes it came from: lines that did not change keep
/// their own line ends, new lines get the kind the file mostly uses.
pub fn onto(original: &str, text: &str) -> String {
    let (mark, body) = match original.strip_prefix('\u{feff}') {
        Some(body) => ("\u{feff}", body),
        None => ("", original),
    };
    if !body.contains('\r') {
        return format!("{mark}{text}");
    }
    let raw = raw_lines(body);
    let old: Vec<_> = raw.iter().map(|line| line.0).collect();
    let new: Vec<_> = text.split('\n').collect();
    let windows = raw.iter().filter(|line| line.1 == "\r\n").count();
    let usual = if windows * 2 >= raw.len() - 1 { "\r\n" } else { "\n" };
    let mut result = String::from(mark);
    for op in capture_diff_slices(Algorithm::Histogram, &old, &new) {
        for (step, index) in op.new_range().enumerate() {
            let own = matches!(op, DiffOp::Equal { .. }).then(|| raw[op.old_range().start + step].1);
            let end = own.filter(|end| !end.is_empty()).unwrap_or(usual);
            result.push_str(new[index]);
            if index + 1 < new.len() {
                result.push_str(end);
            }
        }
    }
    result
}

/// Each line with its own line end: `\n`, `\r\n`, `\r`, or none for the last.
fn raw_lines(text: &str) -> Vec<(&str, &str)> {
    let mut found = Vec::new();
    let mut rest = text;
    while let Some(at) = rest.find(['\r', '\n']) {
        let length = if rest[at..].starts_with("\r\n") { 2 } else { 1 };
        found.push((&rest[..at], &rest[at..at + length]));
        rest = &rest[at + length..];
    }
    found.push((rest, ""));
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn edits_in_different_places_are_both_kept() {
        assert_eq!(merge("a\nb\nc\nd\n", "a!\nb\nc\nd\n", "a\nb\nc\nd\ne\n"), "a!\nb\nc\nd\ne\n");
        assert_eq!(merge("a\nb\nc\n", "a\nc\n", "a\nb\nc\nd\n"), "a\nc\nd\n");
    }

    #[test]
    fn edits_of_the_same_line_are_both_kept() {
        assert_eq!(merge("a\nb\nc", "a\nmine\nc", "a\ndisk\nc"), "a\ndisk\nmine\nc");
        assert_eq!(merge("a", "a mine", "a disk"), "a disk\na mine");
        assert_eq!(merge("a\nb\n", "a\nmine\n", "a\n"), "a\nmine\n");
        assert_eq!(merge("a\nb\n", "a\n", "a\ndisk\n"), "a\ndisk\n");
    }

    #[test]
    fn no_new_line_is_ever_lost() {
        let mut seed = 7u64;
        let mut random = move |limit: usize| {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (seed >> 33) as usize % limit
        };
        for round in 0..5000 {
            let base: Vec<String> = (0..random(9)).map(|_| format!("base {}", random(4))).collect();
            let mut edit = |name: &str| {
                let mut lines = base.clone();
                for step in 0..random(5) {
                    let at = random(lines.len() + 1);
                    match random(3) {
                        0 if at < lines.len() => drop(lines.remove(at)),
                        1 if at < lines.len() => lines[at] = format!("{name} {round} {step}"),
                        _ => lines.insert(at, format!("{name} {round} {step}")),
                    }
                }
                lines
            };
            let (mine, disk) = (edit("mine"), edit("disk"));
            let merged = merge(&base.join("\n"), &mine.join("\n"), &disk.join("\n"));
            for line in mine.iter().chain(&disk).filter(|line| !base.contains(line)) {
                assert!(merged.lines().any(|one| one == line), "{line} lost\n{base:?}\n{mine:?}\n{disk:?}\n{merged}");
            }
        }
    }

    #[test]
    fn changes_turn_one_text_into_the_other() {
        let (from, to) = ("想法 😀\nb\nc\n", "想法 😀\nB\nc\nd");
        let length = to.encode_utf16().count();
        assert_eq!(apply(from, &changes(from, to), length).unwrap(), to);
        assert_eq!(apply(from, &changes(from, to), length + 1), None);
        assert_eq!(apply(from, &[Change { from: 4, to: 4, insert: "x".into() }], 11), None, "inside the emoji");
        assert_eq!(apply("a", &[Change { from: 9, to: 9, insert: "x".into() }], 2), None);
        assert_eq!(changes("same", "same"), []);
    }

    #[test]
    fn untouched_lines_keep_their_bytes() {
        let original = "\u{feff}a\r\nb\nc\r\nd\re";
        assert_eq!(onto(original, "a\nb\nc\nd\ne"), original);
        assert_eq!(onto(original, "a\nb\nnew\nc\nd\ne"), "\u{feff}a\r\nb\nnew\r\nc\r\nd\re");
        assert_eq!(onto("a\nb", "a\nc"), "a\nc");
        assert_eq!(onto("a\r\nb", "a\nb\nc"), "a\r\nb\r\nc");
    }
}
