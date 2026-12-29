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
    /// Cards with a link, last shared first.
    pub online: Vec<Online>,
    /// The last day that said which cards people asked for, and those cards.
    pub asked_on: String,
    pub asked_for: Vec<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Online {
    pub address: String,
    /// Takes the card away again.
    pub key: String,
    pub title: String,
    /// The same card has the same mark.
    pub mark: String,
}
