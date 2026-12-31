use crate::{Shared, leaving};
use intuo_engine::files::Folder;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

const FILE: &str = "notes-folder.txt";

/// The folder the person chose, or the first one the app made.
pub fn chosen(state: &Path) -> io::Result<Option<PathBuf>> {
    let Some(bytes) = Folder::new(state)?.read(FILE)? else { return Ok(None) };
    Ok(Some(PathBuf::from(String::from_utf8_lossy(&bytes).trim())))
}

pub fn choose(state: &Path, folder: &Path) -> io::Result<()> {
    Folder::new(state)?.stash(FILE, folder.to_string_lossy().as_bytes())
}

/// Says why the notes can't be opened, and lets the person choose or quit.
pub fn explain(app: &AppHandle, state: PathBuf, error: &io::Error) {
    let app = app.clone();
    let buttons = MessageDialogButtons::OkCancelCustom("Choose folder…".into(), "Quit".into());
    let message = app.dialog().message(format!("The notes folder can't be opened.\n\n{error}")).title("Intuo Notes");
    message.buttons(buttons).show(move |wants| {
        if !wants {
            return leaving::leave(&app);
        }
        app.clone().dialog().file().pick_folder(move |picked| {
            match picked.and_then(|folder| folder.into_path().ok()).map(|folder| choose(&state, &folder)) {
                Some(Ok(())) => leaving::restart(&app),
                _ => leaving::leave(&app),
            }
        });
    });
}

/// Starts the app again once the folder is back.
pub fn wait_for(app: AppHandle, folder: PathBuf) {
    std::thread::spawn(move || {
        while !folder.is_dir() {
            std::thread::sleep(Duration::from_secs(1));
        }
        leaving::restart(&app);
    });
}

/// Lets the person choose another folder. The app starts again with it.
#[tauri::command(async)]
pub fn choose_folder(app: AppHandle) -> Result<(), String> {
    let mut dialog = app.dialog().file();
    if let Some(engine) = app.try_state::<Shared>() {
        dialog = dialog.set_directory(engine.root());
    }
    let picked = dialog.blocking_pick_folder();
    let Some(folder) = picked.and_then(|folder| folder.into_path().ok()) else { return Ok(()) };
    let state = app.path().app_data_dir().map_err(|error| error.to_string())?;
    choose(&state, &folder).map_err(|error| error.to_string())?;
    leaving::restart(&app);
    Ok(())
}
