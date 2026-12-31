use crate::leaving;
use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Emitter};

/// Commands of the interface that need a place a new person can find.
const COMMANDS: [(&str, &str); 3] = [
    ("Open a markdown file", "Open File…"),
    ("Choose the notes folder", "Choose Notes Folder…"),
    ("All commands", "All Commands…"),
];

/// The system's own Quit ends the app without asking the interface for the
/// last words, so ours takes its place.
pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let quit = MenuItemBuilder::with_id("quit", "Quit Intuo Notes").accelerator("CmdOrCtrl+Q").build(app)?;
    let mut own = SubmenuBuilder::new(app, "Intuo Notes");
    for (command, label) in COMMANDS {
        own = own.item(&MenuItemBuilder::with_id(command, label).build(app)?);
    }
    let own = own.separator().hide().hide_others().separator().item(&quit).build()?;
    let edit = SubmenuBuilder::new(app, "Edit").cut().copy().paste().select_all().build()?;
    let window = SubmenuBuilder::new(app, "Window").minimize().fullscreen().close_window().build()?;
    app.set_menu(MenuBuilder::new(app).items(&[&own, &edit, &window]).build()?)?;
    app.on_menu_event(|app, event| {
        let id = event.id().as_ref();
        if id == "quit" {
            leaving::ask(app);
        } else if COMMANDS.iter().any(|(command, _)| *command == id) {
            let _ = app.emit("command", id);
        }
    });
    Ok(())
}
