use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Duration;

/// The only code that touches the disk. Paths are relative to the root, with
/// `/` between folders, so the same path means the same note on every device.
/// A file the person opened from elsewhere goes by its whole path.
#[derive(Clone)]
pub struct Folder {
    root: PathBuf,
    /// The folders of files opened from elsewhere: their pictures are there, and they can be renamed.
    elsewhere: Arc<RwLock<Vec<PathBuf>>>,
}

static TEMPORARY: AtomicU64 = AtomicU64::new(0);
const TEMPORARY_PREFIX: &str = ".intuo-";
const SETTLED: Duration = Duration::from_millis(40);
const SETTLE_TRIES: usize = 10;
const EMPTIED: Duration = Duration::from_secs(2);

impl Folder {
    /// Makes the folder when it isn't there.
    pub fn new(root: impl Into<PathBuf>) -> io::Result<Self> {
        let root = root.into();
        fs::create_dir_all(&root)?;
        Self::existing(root)
    }

    /// For the notes: a disk that is not connected must not look like an empty folder.
    pub fn existing(root: PathBuf) -> io::Result<Self> {
        let opened = fs::read_dir(&root).and_then(|_| root.canonicalize());
        let root = opened.map_err(|error| io::Error::new(error.kind(), format!("{}: {error}", root.display())))?;
        Ok(Self { root, elsewhere: Arc::default() })
    }

    /// An error when the whole folder went away while the app is open.
    pub fn check(&self) -> io::Result<()> {
        present(&self.root)
    }

    /// The path to use for a file the person opened, wherever it is.
    pub fn place_of(&self, file: &Path) -> io::Result<String> {
        let file = file.canonicalize()?;
        if let Some(path) = self.relative(&file) {
            return Ok(path);
        }
        let path = file.into_os_string().into_string();
        let path = path.map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "a file name that is not text"))?;
        self.allow(&path);
        Ok(path)
    }

    /// Lets a file outside the root be used, when `path` is one.
    pub fn allow(&self, path: &str) {
        let Some(folder) = Path::new(path).parent().filter(|_| is_elsewhere(path)) else { return };
        let mut elsewhere = self.elsewhere.write().unwrap();
        if !elsewhere.iter().any(|one| one == folder) {
            elsewhere.push(folder.into());
        }
    }

    /// The root, or the folder outside it that was allowed for this path.
    fn base(&self, path: &str) -> Option<PathBuf> {
        if !is_elsewhere(path) {
            return Some(self.root.clone());
        }
        self.elsewhere.read().unwrap().iter().find(|folder| Path::new(path).starts_with(folder)).cloned()
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// The relative path of a file the system told us about.
    pub fn relative(&self, path: &Path) -> Option<String> {
        let parts: Option<Vec<_>> = path.strip_prefix(&self.root).ok()?.iter().map(|part| part.to_str()).collect();
        Some(parts?.join("/")).filter(|path| !hidden(path))
    }

    /// A disk that went away must not come back as a folder of ours.
    fn check_for(&self, path: &str) -> io::Result<()> {
        self.base(path).map_or(Ok(()), |base| present(&base))
    }

    fn full(&self, path: &str) -> io::Result<PathBuf> {
        let base = self.base(path).filter(|_| !path.is_empty());
        let full = base.map(|base| (base.join(path), base)).filter(|(full, base)| {
            let below = full.strip_prefix(base).map(Path::components);
            below.is_ok_and(|mut parts| parts.all(|part| matches!(part, Component::Normal(_))))
        });
        let wrong = || io::Error::new(io::ErrorKind::InvalidInput, format!("not a path inside the folder: {path}"));
        full.map(|(full, _)| full).ok_or_else(wrong)
    }

    /// Every visible file whose name ends in one of `extensions`.
    pub fn list(&self, extensions: &[&str]) -> Vec<String> {
        let mut found = Vec::new();
        let mut folders = vec![self.root.clone()];
        while let Some(folder) = folders.pop() {
            for entry in fs::read_dir(&folder).into_iter().flatten().flatten() {
                let path = entry.path();
                let Some(relative) = self.relative(&path) else { continue };
                match entry.file_type() {
                    Ok(kind) if kind.is_dir() => folders.push(path),
                    Ok(_) if has_extension(&relative, extensions) && path.is_file() => found.push(relative),
                    _ => {}
                }
            }
        }
        found
    }

    /// The names of the files right in a folder, also when it is hidden. None when it isn't there.
    pub fn names(&self, folder: &str) -> Vec<String> {
        let entries = self.full(folder).and_then(fs::read_dir).into_iter().flatten().flatten();
        let files = entries.filter(|entry| entry.path().is_file());
        files.filter_map(|entry| entry.file_name().into_string().ok()).collect()
    }

    pub fn is_file(&self, path: &str) -> bool {
        self.full(path).is_ok_and(|full| full.is_file())
    }

    /// `None` when the folder has no such file.
    pub fn read(&self, path: &str) -> io::Result<Option<Vec<u8>>> {
        match fs::read(self.full(path)?) {
            Ok(bytes) => Ok(Some(bytes)),
            Err(error) if error.kind() == io::ErrorKind::NotFound && is_elsewhere(path) => Ok(None),
            Err(error) if error.kind() == io::ErrorKind::NotFound => self.check().map(|()| None),
            Err(error) => Err(error),
        }
    }

    /// Like `read`, for a file another app just wrote: many empty a file
    /// first and fill it after, so this waits until the file rests.
    /// An empty file gets longer: to save into it would cost one side its words.
    pub fn read_settled(&self, path: &str) -> io::Result<Option<Vec<u8>>> {
        let full = self.full(path)?;
        let mut tries = 0;
        while tries < SETTLE_TRIES {
            let Ok(data) = fs::metadata(&full) else { break };
            let rest = if data.len() == 0 { EMPTIED } else { SETTLED };
            if !matches!(data.modified().map(|time| time.elapsed()), Ok(Ok(age)) if age < rest) {
                break;
            }
            tries += usize::from(data.len() > 0);
            std::thread::sleep(SETTLED);
        }
        self.read(path)
    }

    /// Milliseconds since 1970, 0 when unknown.
    pub fn changed_at(&self, path: &str) -> u64 {
        self.full(path)
            .and_then(fs::metadata)
            .and_then(|data| data.modified())
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map_or(0, |age| age.as_millis() as u64)
    }

    /// Replaces a file in one step: a reader sees the old bytes or the new
    /// ones, never half. Returns false, and writes nothing, when the file no
    /// longer holds `expected`.
    pub fn replace(&self, path: &str, expected: Option<&[u8]>, bytes: &[u8]) -> io::Result<bool> {
        let full = self.full(path)?;
        let target = full.canonicalize().unwrap_or(full);
        let folder = target.parent().unwrap_or(&self.root);
        self.check_for(path)?;
        fs::create_dir_all(folder)?;
        let number = TEMPORARY.fetch_add(1, Ordering::Relaxed);
        let temporary = folder.join(format!("{TEMPORARY_PREFIX}{}-{number}", std::process::id()));
        let written = self.write_then_swap(path, &target, &temporary, expected, bytes);
        if !matches!(written, Ok(true)) {
            let _ = fs::remove_file(&temporary);
        }
        written
    }

    fn write_then_swap(
        &self,
        path: &str,
        target: &Path,
        temporary: &Path,
        expected: Option<&[u8]>,
        bytes: &[u8],
    ) -> io::Result<bool> {
        let mut file = File::create_new(temporary)?;
        file.write_all(bytes)?;
        if let Ok(data) = fs::metadata(target) {
            file.set_permissions(data.permissions())?;
        }
        file.sync_all()?;
        drop(file);
        if self.read(path)?.as_deref() != expected {
            return Ok(false);
        }
        fs::rename(temporary, target)?;
        Ok(true)
    }

    /// Overwrites a file of ours without waiting for the disk to confirm.
    /// It survives a crash of the app, not a power cut.
    pub fn stash(&self, path: &str, bytes: &[u8]) -> io::Result<()> {
        let target = self.full(path)?;
        fs::create_dir_all(target.parent().unwrap_or(&self.root))?;
        // A name of its own, so two at once don't take each other's file away.
        let temporary = target.with_extension(format!("new{}", TEMPORARY.fetch_add(1, Ordering::Relaxed)));
        fs::write(&temporary, bytes)?;
        fs::rename(temporary, target)
    }

    /// Moves a file. Refuses when another file is there.
    pub fn rename(&self, from: &str, to: &str) -> io::Result<()> {
        let (old, new) = (self.full(from)?, self.full(to)?);
        let same_file = || matches!((old.canonicalize(), new.canonicalize()), (Ok(old), Ok(new)) if old == new);
        if new.exists() && !same_file() {
            return Err(io::Error::new(io::ErrorKind::AlreadyExists, format!("{to} is there already")));
        }
        self.check_for(to)?;
        fs::create_dir_all(new.parent().unwrap_or(&self.root))?;
        fs::rename(old, new)
    }

    pub fn remove(&self, path: &str) -> io::Result<()> {
        match fs::remove_file(self.full(path)?) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }
}

fn present(folder: &Path) -> io::Result<()> {
    if folder.is_dir() {
        return Ok(());
    }
    Err(io::Error::new(io::ErrorKind::NotFound, format!("the folder is missing: {}", folder.display())))
}

/// Whether a path means a file outside the notes folder.
pub fn is_elsewhere(path: &str) -> bool {
    path.starts_with('/')
}

fn hidden(path: &str) -> bool {
    path.split('/').any(|part| part.starts_with('.'))
}

pub fn has_extension(path: &str, extensions: &[&str]) -> bool {
    path.rsplit_once('.').is_some_and(|(_, end)| extensions.iter().any(|one| one.eq_ignore_ascii_case(end)))
}

#[cfg(test)]
pub fn scratch() -> Folder {
    let number = TEMPORARY.fetch_add(1, Ordering::Relaxed);
    let root = std::env::temp_dir().join(format!("intuo-test-{}-{number}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    Folder::new(root).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_paths_outside_the_folder() {
        let folder = scratch();
        for path in ["", "../a.md", "/etc/passwd", "a/../../b.md"] {
            assert!(folder.read(path).is_err(), "{path}");
            assert!(folder.replace(path, None, b"x").is_err(), "{path}");
        }
    }

    #[test]
    fn a_file_from_elsewhere_can_be_used_once_it_was_opened() {
        let (folder, other) = (scratch(), scratch());
        other.replace("a.md", None, b"one").unwrap();
        let file = other.root().join("a.md");
        let path = file.to_str().unwrap();
        assert!(folder.read(path).is_err());
        assert_eq!(folder.place_of(&file).unwrap(), path);
        assert!(folder.replace(path, Some(b"one"), b"two").unwrap());
        assert_eq!(other.read("a.md").unwrap().unwrap(), b"two");
        assert!(folder.read(&path.replace("a.md", "../a.md")).is_err());
        fs::remove_dir_all(other.root()).unwrap();
        assert!(folder.replace(path, None, b"three").is_err());
        assert!(!other.root().exists());

        folder.replace("b/c.md", None, b"x").unwrap();
        assert_eq!(folder.place_of(&folder.root().join("b/../b/c.md")).unwrap(), "b/c.md");
    }

    #[test]
    fn does_not_overwrite_a_file_that_changed() {
        let folder = scratch();
        assert!(folder.replace("a/b.md", None, b"one").unwrap());
        assert!(!folder.replace("a/b.md", Some(b"other"), b"two").unwrap());
        assert!(!folder.replace("a/b.md", None, b"two").unwrap());
        assert_eq!(folder.read("a/b.md").unwrap().unwrap(), b"one");
        assert!(folder.replace("a/b.md", Some(b"one"), b"two").unwrap());
        assert_eq!(folder.read("a/b.md").unwrap().unwrap(), b"two");
        assert_eq!(fs::read_dir(folder.root().join("a")).unwrap().count(), 1, "no temporary file is left");
    }

    #[test]
    fn a_missing_notes_folder_is_not_made_again() {
        let folder = scratch();
        folder.replace("a.md", None, b"one").unwrap();
        fs::remove_dir_all(folder.root()).unwrap();
        assert!(folder.read("a.md").is_err());
        assert!(folder.replace("a.md", None, b"two").is_err());
        assert!(folder.rename("a.md", "b.md").is_err());
        assert!(Folder::existing(folder.root().into()).is_err());
        assert!(!folder.root().exists());
    }

    #[test]
    fn two_stashes_at_once_both_succeed() {
        let folder = scratch();
        std::thread::scope(|scope| {
            for text in ["one", "two"] {
                let folder = &folder;
                scope.spawn(move || (0..300).for_each(|_| folder.stash("settings.json", text.as_bytes()).unwrap()));
            }
        });
        assert_eq!(fs::read_dir(folder.root()).unwrap().count(), 1);
    }

    #[test]
    fn lists_visible_notes_only() {
        let folder = scratch();
        for path in ["a.md", "b/c.MD", "b/d.png", ".git/e.md", "b/.f.md"] {
            folder.replace(path, None, b"x").unwrap();
        }
        let mut found = folder.list(&["md"]);
        found.sort();
        assert_eq!(found, ["a.md", "b/c.MD"]);
    }
}
