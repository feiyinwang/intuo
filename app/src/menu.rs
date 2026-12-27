use crate::leaving;
use tauri::AppHandle;
use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};

/// The system's own Quit ends the app without asking the interface for the
/// last words, so ours takes its place.
pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let quit = MenuItemBuilder::with_id("quit", "Quit Intuo").accelerator("CmdOrCtrl+Q").build(app)?;
    let own = SubmenuBuilder::new(app, "Intuo").hide().hide_others().separator().item(&quit).build()?;
    let edit = SubmenuBuilder::new(app, "Edit").cut().copy().paste().select_all().build()?;
    let window = SubmenuBuilder::new(app, "Window").minimize().fullscreen().close_window().build()?;
    app.set_menu(MenuBuilder::new(app).items(&[&own, &edit, &window]).build()?)?;
    app.on_menu_event(|app, event| {
        if event.id() == "quit" {
            leaving::ask(app);
        }
    });
    Ok(())
}
