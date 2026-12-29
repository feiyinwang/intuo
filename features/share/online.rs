//! Cards that have a link: puts one on intuo.site, or takes it away. Nothing
//! else about a note is ever sent. The site's side is `cards.js` in its own
//! repository.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io::{self, Error, Write};
use std::process::{Command, Stdio};

const SITE: &str = "https://intuo.site";

#[derive(Serialize, Deserialize)]
pub struct Card {
    /// Made by us. Only who has it can take the card away.
    key: String,
    title: String,
    words: String,
    /// JPEG as base64.
    pictures: Vec<String>,
}

/// Answers with the address of the card.
pub fn put_online(card: &Card) -> io::Result<String> {
    let answer: Value = serde_json::from_slice(&ask("POST", "", &serde_json::to_vec(card)?)?)?;
    let address = answer["address"].as_str().filter(|address| id_in(address).is_some());
    address.map(str::to_owned).ok_or_else(|| Error::other("the site gave no address"))
}

/// Also fine when it is gone already.
pub fn take_offline(address: &str, key: &str) -> io::Result<()> {
    let id = id_in(address).ok_or_else(|| Error::other("not the address of a card"))?;
    ask("DELETE", &format!("/{id}"), &serde_json::to_vec(&json!({ "key": key }))?).map(drop)
}

fn id_in(address: &str) -> Option<&str> {
    let id = address.strip_prefix(SITE)?.strip_prefix("/c/")?;
    (!id.is_empty() && id.bytes().all(|sign| sign.is_ascii_alphanumeric())).then_some(id)
}

/// A phone has no `curl`, so there it is always an error. The words go in
/// through a pipe, where other programs can't read them.
fn ask(method: &str, place: &str, body: &[u8]) -> io::Result<Vec<u8>> {
    // Tests bring a site of their own.
    let site = std::env::var("INTUO_SITE").unwrap_or_else(|_| SITE.into());
    let mut asked = Command::new("curl")
        .args(["-gfsS", "--max-time", "60", "-X", method, "-H", "content-type: application/json"])
        .args(["--data-binary", "@-", "--", &format!("{site}/c{place}")])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    // When curl stops early its own words say why.
    let _ = asked.stdin.take().expect("it is piped").write_all(body);
    let done = asked.wait_with_output()?;
    if done.status.success() {
        Ok(done.stdout)
    } else {
        Err(Error::other(String::from_utf8_lossy(&done.stderr).trim()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_address_of_a_card_is_one() {
        assert_eq!(id_in("https://intuo.site/c/abc234"), Some("abc234"));
        for address in
            ["https://intuo.site/c/", "https://intuo.site/c/a/b", "https://intuo.site.b.c/c/a", "https://b.c/c/a", ""]
        {
            assert_eq!(id_in(address), None, "{address}");
        }
    }
}
