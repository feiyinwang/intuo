//! The window around the engine. No rules about notes live here.

#[cfg(desktop)]
mod leaving;
#[cfg(desktop)]
mod menu;
#[cfg(desktop)]
mod notes_folder;
#[cfg(desktop)]
mod opening;
#[cfg(target_os = "macos")]
mod sharing;
#[cfg(target_os = "macos")]
mod update;
#[cfg(desktop)]
mod watching;

use intuo_engine::Engine;
use intuo_engine::calls::Call;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::http::Response;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};

type Shared = Arc<Engine>;

#[tauri::command(async)]
fn call(engine: State<Shared>, call: Call) -> Result<Value, String> {
    engine.call(call).map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().setup(|app| start(app.handle())).register_asynchronous_uri_scheme_protocol(
        "note",
        |context, request, answer| {
            let engine = context.app_handle().state::<Shared>().inner().clone();
            std::thread::spawn(move || answer.respond(picture(&engine, request.uri().path())));
        },
    );
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_dialog::init());
    #[cfg(target_os = "macos")]
    let builder = builder.manage(opening::Wanted::default());
    let builder = builder.invoke_handler(tauri::generate_handler![
        call,
        leave,
        open_outside,
        #[cfg(desktop)]
        notes_folder::choose_folder,
        #[cfg(desktop)]
        opening::choose_files,
        #[cfg(target_os = "macos")]
        opening::wanted,
        #[cfg(target_os = "macos")]
        update::version_news,
        #[cfg(target_os = "macos")]
        update::update,
        #[cfg(target_os = "macos")]
        sharing::copy_link,
        #[cfg(target_os = "macos")]
        sharing::copy_card,
        #[cfg(target_os = "macos")]
        sharing::save_picture,
        #[cfg(target_os = "macos")]
        sharing::show_saved,
        #[cfg(feature = "measure")]
        report
    ]);
    let app = builder.build(tauri::generate_context!()).expect("the window could not start");
    app.run(|_app, _event| {
        #[cfg(desktop)]
        leaving::on_event(_app, &_event);
        #[cfg(target_os = "macos")]
        opening::on_event(_app, &_event);
    });
}

fn start(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let state = folder_from("INTUO_STATE").map_or_else(|| app.path().app_data_dir(), Ok)?;
    let mut place = PathBuf::new();
    let opened = notes_folder(app, &state).and_then(|notes| {
        place.clone_from(&notes);
        let engine = Engine::new(notes, state.clone())?;
        let first = engine.first_answers()?;
        Ok((Arc::new(engine), first))
    });
    let (engine, first): (Shared, _) = match opened {
        Ok(opened) => opened,
        #[cfg(desktop)]
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            window(app, format!("window.missingFolder = {}", serde_json::to_string(&place)?))?;
            notes_folder::wait_for(app.clone(), place);
            return Ok(());
        }
        #[cfg(desktop)]
        Err(error) => {
            notes_folder::explain(app, state, &error);
            return Ok(());
        }
        #[cfg(mobile)]
        Err(error) => return Err(error.into()),
    };
    app.manage(engine.clone());
    window(app, format!("window.firstAnswers = {first}"))?;

    #[cfg(desktop)]
    {
        menu::build(app)?;
        // Without it, changes made by other programs show when a note is opened again.
        if let Err(error) = watching::start(app.clone(), engine.clone()) {
            eprintln!("can't watch the notes folder: {error}");
        }
    }
    std::thread::spawn(move || engine.read_all());
    Ok(())
}

/// The window, with what it knows before it asks.
fn window(app: &AppHandle, known: String) -> tauri::Result<()> {
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default()).initialization_script(known);
    #[cfg(desktop)]
    let window =
        window.disable_drag_drop_handler().title("Intuo Notes").inner_size(1100.0, 780.0).min_inner_size(375.0, 400.0);
    #[cfg(target_os = "macos")]
    let window = window
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(22.0, 33.0));
    #[cfg(feature = "measure")]
    let window = window.initialization_script(include_str!("../../tools/measure-in-app.js"));
    window.build().map(drop)
}

/// The one given for a test, the one used before, or a new `Intuo` among the person's documents.
fn notes_folder(app: &AppHandle, _state: &std::path::Path) -> std::io::Result<PathBuf> {
    if let Some(given) = folder_from("INTUO_NOTES") {
        return Ok(given);
    }
    #[cfg(desktop)]
    if let Some(chosen) = notes_folder::chosen(_state)? {
        return Ok(chosen);
    }
    let first = app.path().document_dir().map_err(std::io::Error::other)?.join("Intuo");
    std::fs::create_dir_all(&first)?;
    #[cfg(desktop)]
    notes_folder::choose(_state, &first)?;
    Ok(first)
}

fn folder_from(variable: &str) -> Option<PathBuf> {
    std::env::var_os(variable).map(PathBuf::from)
}

fn picture(engine: &Engine, address: &str) -> Response<Vec<u8>> {
    let (status, kind, bytes) = match engine.picture(address.trim_start_matches('/')) {
        Ok(Some((bytes, kind))) => (200, kind, bytes),
        _ => (404, "text/plain", Vec::new()),
    };
    // Only our own window can ask, and Share draws pictures into a new one.
    let answer = Response::builder().status(status).header("content-type", kind);
    answer.header("access-control-allow-origin", "*").body(bytes).expect("a plain answer")
}

/// Web and mail addresses only, so a note can't start a program.
#[tauri::command(async)]
fn open_outside(address: &str) -> Result<(), String> {
    let known = ["https://", "http://", "mailto:"].iter().any(|start| address.to_ascii_lowercase().starts_with(start));
    if !known {
        return Err(format!("not a web address: {address}"));
    }
    tauri_plugin_opener::open_url(address, None::<&str>).map_err(|error| error.to_string())
}

/// The interface has handed over every word, so the app may close.
#[tauri::command(async)]
fn leave(_app: AppHandle) {
    #[cfg(desktop)]
    leaving::leave(&_app);
}

#[cfg(feature = "measure")]
#[tauri::command(async)]
fn report(engine: State<Shared>, line: String) {
    use std::io::Write;
    let path = folder_from("INTUO_STATE").unwrap_or_else(|| engine.root().into()).join("measured.txt");
    let _ =
        std::fs::OpenOptions::new().create(true).append(true).open(path).and_then(|mut file| writeln!(file, "{line}"));
}
