//! A newer Intuo: asks GitHub for it and puts it in the place of this one,
//! with the system's own tools, so the app needs no code for it.

use crate::leaving;
use intuo_engine::files::Folder;
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::{self, Error};
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Manager};

const LATEST: &str = "https://api.github.com/repos/feiyinwang/intuo/releases/latest";
/// Leads to the newest version. GitHub answers this as often as we like, and
/// the address above only 60 times an hour.
const NEWEST: &str = "https://github.com/feiyinwang/intuo/releases/latest";
/// There from the swap until the new app has told about itself.
const SWAPPED: &str = "updated.txt";

#[derive(Serialize)]
pub struct News {
    version: String,
    /// What is new in a version to get. Nothing when this app is the new one.
    changes: Option<Vec<String>>,
}

/// Tells once that this version is new, or that there is a newer one than
/// this and the one that is `known`.
#[tauri::command(async)]
pub fn version_news(app: AppHandle, known: Option<String>) -> Result<Option<News>, String> {
    let news = || {
        let state = state(&app)?;
        if state.read(SWAPPED)?.is_some() {
            state.remove(SWAPPED)?;
            return Ok(Some(News { version: app.package_info().version.to_string(), changes: None }));
        }
        let leads = run("curl", &["-fsS", "--proto", "=https", "--max-time", "20", "-w", "%{redirect_url}", NEWEST])?;
        let leads = String::from_utf8_lossy(&leads);
        let version = leads.rsplit_once("/v").map_or("", |(_, version)| version);
        let own = &app.package_info().version;
        if numbers(version) <= Some([own.major, own.minor, own.patch]) || known.as_deref() == Some(version) {
            return Ok(None);
        }
        let latest = latest()?;
        let changes = text(&latest, "/body")?.lines().filter_map(|line| line.strip_prefix("- "));
        Ok(Some(News { version: version.into(), changes: Some(changes.map(|line| line.trim().into()).collect()) }))
    };
    news().map_err(|error: Error| error.to_string())
}

/// Gets the newest version, takes its place and starts it. Until the last
/// step this app stays as it was.
#[tauri::command(async)]
pub fn update(app: AppHandle) -> Result<(), String> {
    let swap = || {
        let program = std::env::current_exe()?;
        let bundle = program.ancestors().find(|path| path.extension().is_some_and(|end| end == "app"));
        let bundle = bundle.ok_or_else(|| Error::other("not started from an app"))?;
        let work = std::env::temp_dir().join("intuo-update");
        clear(&work)?;
        fs::create_dir_all(&work)?;
        let swapped = download(&work).and_then(|image| replace(bundle, &image, &work.join("image")));
        let _ = clear(&work);
        swapped?;
        state(&app)?.stash(SWAPPED, b"")
    };
    swap().map_err(|error: Error| error.to_string())?;
    leaving::restart(&app);
    Ok(())
}

fn state(app: &AppHandle) -> io::Result<Folder> {
    Folder::new(app.path().app_data_dir().map_err(Error::other)?)
}

fn latest() -> io::Result<Value> {
    Ok(serde_json::from_slice(&run("curl", &["-fsSL", "--proto", "=https", "--max-time", "20", LATEST])?)?)
}

fn download(work: &Path) -> io::Result<PathBuf> {
    let latest = latest()?;
    let image = work.join("Intuo.dmg");
    let address = text(&latest, "/assets/0/browser_download_url")?;
    run("curl", &["-fsSL", "--proto", "=https", "--max-time", "600", "-o", &image.to_string_lossy(), address])?;
    let sum = run("shasum", &["-a", "256", &image.to_string_lossy()])?;
    let wanted = text(&latest, "/assets/0/digest")?.trim_start_matches("sha256:");
    if wanted.len() != 64 || !sum.starts_with(wanted.as_bytes()) {
        return Err(Error::other("the download is damaged"));
    }
    Ok(image)
}

/// Puts the app of a disk image in the place of `bundle`. The new one is
/// complete and checked beside it before the old one moves.
fn replace(bundle: &Path, image: &Path, mounted: &Path) -> io::Result<()> {
    let (new, old) = (bundle.with_file_name(".Intuo-new.app"), bundle.with_file_name(".Intuo-old.app"));
    clear(&new)?;
    clear(&old)?;
    let at = mounted.to_string_lossy();
    run("hdiutil", &["attach", "-nobrowse", "-readonly", "-mountpoint", &at, &image.to_string_lossy()])?;
    let copied = run("ditto", &[&mounted.join("Intuo.app").to_string_lossy(), &new.to_string_lossy()]);
    let _ = run("hdiutil", &["detach", "-force", &at]);
    let ready = copied.and_then(|_| run("codesign", &["--verify", "--deep", "--strict", &new.to_string_lossy()]));
    let swapped = ready.and_then(|_| fs::rename(bundle, &old)).and_then(|()| {
        fs::rename(&new, bundle).inspect_err(|_| {
            let _ = fs::rename(&old, bundle);
        })
    });
    let _ = clear(&new);
    swapped?;
    let _ = clear(&old);
    Ok(())
}

fn clear(folder: &Path) -> io::Result<()> {
    match fs::remove_dir_all(folder) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

pub fn run(program: &str, args: &[&str]) -> io::Result<Vec<u8>> {
    let done = Command::new(program).args(args).output()?;
    if done.status.success() {
        return Ok(done.stdout);
    }
    Err(Error::other(format!("{program}: {}", String::from_utf8_lossy(&done.stderr).trim())))
}

fn text<'a>(value: &'a Value, place: &str) -> io::Result<&'a str> {
    let found = value.pointer(place).and_then(Value::as_str);
    found.ok_or_else(|| Error::other(format!("GitHub's answer has no {place}")))
}

fn numbers(version: &str) -> Option<[u64; 3]> {
    let parts: Option<Vec<u64>> = version.split('.').map(|part| part.parse().ok()).collect();
    parts?.try_into().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_later_number_is_newer() {
        assert!(numbers("0.10.0") > numbers("0.9.3"));
        assert!(numbers("0.2.0-beta") < numbers("0.1.0"), "what can't be read is never newer");
    }

    /// Needs INTUO_IMAGE, a disk image of the app. The release runs it.
    #[test]
    #[ignore]
    fn the_app_of_an_image_takes_the_place_of_the_old_one() {
        let folder = std::env::temp_dir().join("intuo-update-test");
        clear(&folder).unwrap();
        let bundle = folder.join("Intuo.app");
        fs::create_dir_all(&bundle).unwrap();
        fs::write(bundle.join("old"), "").unwrap();
        replace(&bundle, Path::new("no.dmg"), &folder.join("image")).unwrap_err();
        assert!(bundle.join("old").exists(), "a failed update leaves the app as it was");
        replace(&bundle, Path::new(&std::env::var("INTUO_IMAGE").unwrap()), &folder.join("image")).unwrap();
        assert!(!bundle.join("old").exists() && bundle.join("Contents/MacOS").exists());
        assert_eq!(
            fs::read_dir(&folder).unwrap().filter(|one| one.as_ref().unwrap().path() != folder.join("image")).count(),
            1
        );
    }
}
