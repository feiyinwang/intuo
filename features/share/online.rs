//! Talks to the site where shared cards and notes are. Only what a person
//! shares is ever sent. The site's side is the folder `shared` in its own
//! repository.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io::{self, Error, Write};
use std::process::{Command, Stdio};

const SITE: &str = "https://read.intuo.site";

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
    let answer: Value = serde_json::from_slice(&ask("POST", "/c", &serde_json::to_vec(card)?)?)?;
    let address = answer["address"].as_str().filter(|address| id_in(address).is_some());
    address.map(str::to_owned).ok_or_else(|| Error::other("the site gave no address"))
}

/// Also fine when it is gone already.
pub fn take_offline(address: &str, key: &str) -> io::Result<()> {
    let id = id_in(address).ok_or_else(|| Error::other("not the address of a card"))?;
    ask("DELETE", &format!("/c/{id}"), &serde_json::to_vec(&json!({ "key": key }))?).map(drop)
}

/// Asks the site about a shared note. The page knows what there is to ask.
pub fn ask_about_note(method: &str, place: &str, body: &Value) -> io::Result<Value> {
    let of_a_note = place.starts_with("/n") && place.bytes().all(|sign| sign.is_ascii_alphanumeric() || sign == b'/');
    if !of_a_note || !["PUT", "POST", "DELETE"].contains(&method) {
        return Err(Error::other(format!("not a question about a note: {method} {place}")));
    }
    let answer = ask(method, place, &serde_json::to_vec(body)?)?;
    Ok(if answer.is_empty() { Value::Null } else { serde_json::from_slice(&answer)? })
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
        .args(["--data-binary", "@-", "--", &format!("{site}{place}")])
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
    fn only_notes_are_asked_about() {
        for (method, place) in [("GET", "/n"), ("PUT", "/c"), ("PUT", "/n/../c"), ("PUT", "/n?a"), ("-o", "/n")] {
            let error = ask_about_note(method, place, &Value::Null).unwrap_err();
            assert!(error.to_string().starts_with("not a question"), "{method} {place}");
        }
    }

    #[test]
    fn only_the_address_of_a_card_is_one() {
        assert_eq!(id_in("https://read.intuo.site/c/abc234"), Some("abc234"));
        for address in [
            "https://read.intuo.site/c/",
            "https://read.intuo.site/c/a/b",
            "https://read.intuo.site.b.c/c/a",
            "https://b.c/c/a",
            "",
        ] {
            assert_eq!(id_in(address), None, "{address}");
        }
    }
}
