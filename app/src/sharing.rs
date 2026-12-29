//! Puts a shared card on the clipboard or among the downloads.

use crate::update::run;
use percent_encoding::percent_decode_str;
use std::fs::{self, File};
use std::io::{self, Error, ErrorKind, Write};
use std::path::{Path, PathBuf};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager};

const COPY_LINK: &str = "on run {address}\nset the clipboard to address\nend run";
const COPY: &str = r#"on run {place, said}
set picture to read (POSIX file place) as «class PNGf»
if said is "" then
set the clipboard to picture
else
set the clipboard to {«class PNGf»:picture, string:said}
end if
end run"#;

#[tauri::command(async)]
pub fn copy_link(address: String) -> Result<(), String> {
    run("osascript", &["-e", COPY_LINK, &address]).map(drop).map_err(|error| error.to_string())
}

/// The body is the words, then the picture. The header says how long the words are.
#[tauri::command(async)]
pub fn copy_card(request: Request<'_>) -> Result<(), String> {
    let size = request.headers().get("words").and_then(|size| size.to_str().ok()?.parse().ok());
    let (words, png) =
        size.and_then(|size| bytes(&request).ok()?.split_at_checked(size)).ok_or("a card without its words")?;
    let words = std::str::from_utf8(words).map_err(|error| error.to_string())?;
    copy(png, words).map_err(|error| error.to_string())
}

/// Answers where it is.
#[tauri::command(async)]
pub fn save_picture(app: AppHandle, request: Request<'_>) -> Result<PathBuf, String> {
    let name = request.headers().get("name").and_then(|name| name.to_str().ok()).ok_or("a picture without a name")?;
    let name = percent_decode_str(name).decode_utf8_lossy();
    let folder = downloads(&app)?;
    save(&folder, &name, bytes(&request)?).map_err(|error| error.to_string())
}

#[tauri::command(async)]
pub fn show_saved(app: AppHandle, path: PathBuf) -> Result<(), String> {
    if path.parent() != Some(&downloads(&app)?) {
        return Err("not among the downloads".into());
    }
    tauri_plugin_opener::reveal_item_in_dir(path).map_err(|error| error.to_string())
}

fn downloads(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().download_dir().map_err(|error| error.to_string())
}

fn bytes<'a>(request: &'a Request<'_>) -> Result<&'a [u8], String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes),
        InvokeBody::Json(_) => Err("a picture comes as bytes".into()),
    }
}

fn copy(png: &[u8], words: &str) -> io::Result<()> {
    let place = std::env::temp_dir().join("intuo-share.png");
    fs::write(&place, png)?;
    let copied = run("osascript", &["-e", COPY, &place.to_string_lossy(), words]);
    let _ = fs::remove_file(&place);
    copied.map(drop)
}

/// A name that is taken gets a number, so no file is ever lost.
fn save(folder: &Path, name: &str, png: &[u8]) -> io::Result<PathBuf> {
    if name.contains('/') {
        return Err(Error::new(ErrorKind::InvalidInput, "a name, not a path"));
    }
    for number in 1.. {
        let path = folder.join(if number == 1 { format!("{name}.png") } else { format!("{name} ({number}).png") });
        match File::create_new(&path) {
            Ok(mut file) => return file.write_all(png).map(|()| path),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
    }
    unreachable!()
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &[u8] = include_bytes!("../icons/icon.png");

    #[test]
    fn a_saved_picture_never_takes_the_place_of_another() {
        let folder = std::env::temp_dir().join("intuo-share-test");
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        assert_eq!(save(&folder, "Idea", b"one").unwrap(), folder.join("Idea.png"));
        assert_eq!(save(&folder, "Idea", b"two").unwrap(), folder.join("Idea (2).png"));
        assert_eq!(fs::read(folder.join("Idea.png")).unwrap(), b"one");
        save(&folder, "../Idea", b"three").unwrap_err();
    }

    /// Changes the clipboard, so only the release runs it. One test, because there is only one clipboard.
    #[test]
    #[ignore]
    fn what_is_copied_is_on_the_clipboard() {
        let has_picture =
            || String::from_utf8_lossy(&run("osascript", &["-e", "clipboard info"]).unwrap()).contains("PNGf");
        let words = || run("osascript", &["-e", "the clipboard as text"]).map(|said| String::from_utf8(said).unwrap());

        copy(PNG, "Writing is thinking\n想法是写出来的").unwrap();
        assert!(has_picture());
        assert_eq!(words().unwrap().trim_end(), "Writing is thinking\n想法是写出来的");

        copy(PNG, "").unwrap();
        assert!(has_picture());
        words().unwrap_err();

        let address = "https://intuo.site/c/abc234";
        copy_link(address.into()).unwrap();
        assert!(!has_picture());
        assert_eq!(words().unwrap().trim_end(), address);
    }
}
