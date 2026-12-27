use crate::{Shared, leaving};
use intuo_engine::files::Folder;
use std::io;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

const FILE: &str = "notes-folder.txt";

/// The folder the person chose. An error when it can't be read now: another
/// folder must not take its place without asking.
pub fn chosen(state: &Path) -> io::Result<Option<PathBuf>> {
    let Some(bytes) = Folder::new(state)?.read(FILE)? else { return Ok(None) };
    let folder = PathBuf::from(String::from_utf8_lossy(&bytes).trim());
    std::fs::read_dir(&folder)
        .map_err(|error| io::Error::new(error.kind(), format!("{}: {error}", folder.display())))?;
    Ok(Some(folder))
}

fn choose(state: &Path, folder: &Path) -> io::Result<()> {
    Folder::new(state)?.stash(FILE, folder.to_string_lossy().as_bytes())
}

/// Says why the notes can't be opened, and lets the person choose or quit.
pub fn explain(app: &AppHandle, state: PathBuf, error: &io::Error) {
    let app = app.clone();
    let buttons = MessageDialogButtons::OkCancelCustom("Choose folder…".into(), "Quit".into());
    let message = app.dialog().message(format!("The notes folder can't be opened.\n\n{error}")).title("Intuo");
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

/// Lets the person choose another folder. The app starts again with it.
#[tauri::command(async)]
pub fn choose_folder(app: AppHandle, engine: State<Shared>) -> Result<(), String> {
    let picked = app.dialog().file().set_directory(engine.root()).blocking_pick_folder();
    let Some(folder) = picked.and_then(|folder| folder.into_path().ok()) else { return Ok(()) };
    let state = app.path().app_data_dir().map_err(|error| error.to_string())?;
    choose(&state, &folder).map_err(|error| error.to_string())?;
    leaving::restart(&app);
    Ok(())
}
