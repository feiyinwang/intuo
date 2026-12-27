use crate::Shared;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};

/// How long the interface gets to hand over the last words. Without an
/// answer the engine still writes everything it was told.
const PATIENCE: Duration = Duration::from_millis(500);

static MAY_EXIT: AtomicBool = AtomicBool::new(false);

pub fn on_event(app: &AppHandle, event: &RunEvent) {
    match event {
        #[cfg(target_os = "macos")]
        RunEvent::WindowEvent { event: WindowEvent::CloseRequested { api, .. }, .. } => {
            api.prevent_close();
            let _ = app.hide();
        }
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => {
            let _ = app.show();
        }
        #[cfg(not(target_os = "macos"))]
        RunEvent::WindowEvent { event: WindowEvent::CloseRequested { api, .. }, .. } => {
            api.prevent_close();
            ask(app);
        }
        RunEvent::ExitRequested { api, .. } if !MAY_EXIT.load(Ordering::SeqCst) => {
            api.prevent_exit();
            ask(app);
        }
        RunEvent::Exit => save(app),
        _ => {}
    }
}

pub fn ask(app: &AppHandle) {
    let _ = app.emit("leaving", ());
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(PATIENCE);
        leave(&app);
    });
}

pub fn leave(app: &AppHandle) {
    if !MAY_EXIT.swap(true, Ordering::SeqCst) {
        app.exit(0);
    }
}

/// Starts the app again, after writing what the interface handed over.
pub fn restart(app: &AppHandle) {
    MAY_EXIT.store(true, Ordering::SeqCst);
    save(app);
    app.restart();
}

/// What can't be written now stays in the journal and is written next time.
fn save(app: &AppHandle) {
    let Some(engine) = app.try_state::<Shared>() else { return };
    if let Err(error) = engine.save_all() {
        eprintln!("not saved yet: {error}");
    }
}
