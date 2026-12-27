use serde::{Deserialize, Serialize};

pub const FILE: &str = "settings.json";

/// Kept outside the notes folder, one file per device.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// Where a new note for a day, week, month, quarter or year goes.
    pub daily_folder: String,
    pub pinned: Vec<String>,
    /// The notes on screen, left to right.
    pub open: Vec<String>,
    pub sidebar: bool,
    pub calendar: bool,
}
