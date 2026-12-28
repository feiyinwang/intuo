use crate::Shared;
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use std::sync::mpsc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// Changes come in bursts, for example while another device syncs.
const BURST: Duration = Duration::from_millis(100);

struct Watching(#[allow(dead_code)] RecommendedWatcher);

pub fn start(app: AppHandle, engine: Shared) -> notify::Result<()> {
    let (tell, told) = mpsc::channel();
    let mut watcher = notify::recommended_watcher(tell)?;
    watcher.watch(engine.root(), RecursiveMode::Recursive)?;
    app.manage(Watching(watcher));
    std::thread::spawn(move || {
        while let Ok(first) = told.recv() {
            std::thread::sleep(BURST);
            let events = std::iter::once(first).chain(told.try_iter()).flatten();
            let files: Vec<_> = events.filter(|event| !event.kind.is_access()).flat_map(|event| event.paths).collect();
            let changed = engine.changed(&files);
            if !changed.is_empty() || engine.missing_folder().is_some() {
                let _ = app.emit("changed", changed);
            }
        }
    });
    Ok(())
}
