//! The engine: every note in memory, one door to the disk.
//! Each module lives in the folder of its feature.

#[path = "../../features/engine-link/calls.rs"]
pub mod calls;
#[path = "../../features/box/drafts.rs"]
pub mod drafts;
#[path = "../../features/files/files.rs"]
pub mod files;
#[path = "../../features/links/links.rs"]
pub mod links;
#[path = "../../features/links/mentions.rs"]
pub mod mentions;
#[path = "../../features/moving/moving.rs"]
pub mod moving;
#[path = "../../features/notes/notes.rs"]
pub mod notes;
#[path = "../../features/share/online.rs"]
pub mod online;
#[path = "../../features/pictures/pictures.rs"]
pub mod pictures;
#[path = "../../features/saving/saving.rs"]
pub mod saving;
#[path = "../../features/search/search.rs"]
pub mod search;
#[path = "../../features/settings/settings.rs"]
pub mod settings;
#[path = "../../features/share-note/shared.rs"]
pub mod shared;
#[path = "../../features/link-chips/web_page.rs"]
pub mod web_page;

pub use calls::Engine;
