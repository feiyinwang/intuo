//! What the person asks Intuo to open from somewhere else: a markdown file,
//! or the address behind “Keep it in your notes” on a shared page. The page
//! of the app decides what to do with it.

use intuo_engine::calls::OPENED;
use std::path::PathBuf;
#[cfg(target_os = "macos")]
use std::sync::Mutex;
use tauri::AppHandle;
#[cfg(target_os = "macos")]
use tauri::{Emitter, Manager, RunEvent, State, Url};
use tauri_plugin_dialog::DialogExt;

/// Lets the person pick files, wherever they are.
#[tauri::command(async)]
pub fn choose_files(app: AppHandle) -> Vec<PathBuf> {
    let picked = app.dialog().file().add_filter("Markdown", OPENED).blocking_pick_files();
    picked.into_iter().flatten().filter_map(|file| file.into_path().ok()).collect()
}

/// What was asked for before the window could hear it.
#[cfg(target_os = "macos")]
#[derive(Default)]
pub struct Wanted(Mutex<Vec<String>>);

#[cfg(target_os = "macos")]
pub fn on_event(app: &AppHandle, event: &RunEvent) {
    let RunEvent::Opened { urls } = event else { return };
    app.state::<Wanted>().0.lock().unwrap().extend(urls.iter().filter_map(place));
    let _ = app.show();
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
    }
    let _ = app.emit("wanted", ());
}

/// The path of a file, or an address of ours.
#[cfg(target_os = "macos")]
fn place(url: &Url) -> Option<String> {
    if url.scheme() == "file" {
        return url.to_file_path().ok()?.into_os_string().into_string().ok();
    }
    url.as_str().starts_with("intuo://keep/").then(|| url.to_string())
}

/// Each is handed over once.
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn wanted(wanted: State<Wanted>) -> Vec<String> {
    std::mem::take(&mut *wanted.0.lock().unwrap())
}
