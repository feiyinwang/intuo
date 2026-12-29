//! A click on “Keep it in your notes” on a shared page opens Intuo with an
//! address of its own. The page of the app decides what to do with it.

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

/// What was asked for before the window could hear it.
#[derive(Default)]
pub struct Wanted(Mutex<Vec<String>>);

pub fn on_event(app: &AppHandle, event: &RunEvent) {
    let RunEvent::Opened { urls } = event else { return };
    let addresses = urls.iter().map(|url| url.to_string()).filter(|address| address.starts_with("intuo://keep/"));
    app.state::<Wanted>().0.lock().unwrap().extend(addresses);
    let _ = app.emit("keep", ());
}

/// Each address is handed over once.
#[tauri::command]
pub fn wanted(wanted: State<Wanted>) -> Vec<String> {
    std::mem::take(&mut *wanted.0.lock().unwrap())
}
