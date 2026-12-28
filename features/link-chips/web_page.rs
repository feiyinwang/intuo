//! What a web page says about itself, for a link to it. Only a page the person
//! links to is asked, and only for this.

use serde::Serialize;
use std::io::{self, Read};
use std::process::{Command, Stdio};

/// Pages name themselves near their start.
const MOST: u64 = 2 * 1024 * 1024;

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct WebPage {
    title: String,
    about: String,
    site: String,
    /// Addresses as the page gives them, which may be only a path.
    picture: String,
    icon: String,
}

/// Nothing when the page can't be reached or has no name. A phone has no
/// `curl`, so there it is always nothing.
pub fn web_page(address: &str) -> io::Result<Option<WebPage>> {
    let known = ["https://", "http://"].iter().any(|start| address.to_ascii_lowercase().starts_with(start));
    if !known {
        return Ok(None);
    }
    let mut asked = Command::new("curl")
        .args(["-gfsSL", "--compressed", "--proto", "=https,http", "--max-redirs", "5", "--max-time", "8"])
        .args(["-A", "Mozilla/5.0 (compatible; Intuo)", "-H", "Accept: text/html", "--", address])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut bytes = Vec::new();
    let read = asked.stdout.take().expect("it is piped").take(MOST).read_to_end(&mut bytes);
    let _ = asked.kill();
    asked.wait()?;
    read?;
    Ok(read_page(&String::from_utf8_lossy(&bytes)))
}

fn read_page(html: &str) -> Option<WebPage> {
    let mut page = WebPage::default();
    let mut titled = String::new();
    let mut described = String::new();
    let mut rest = html;
    while let Some(open) = rest.find('<') {
        rest = &rest[open + 1..];
        let name = rest.split(|sign: char| !sign.is_ascii_alphanumeric()).next().unwrap_or("").to_ascii_lowercase();
        match name.as_str() {
            "title" if titled.is_empty() => {
                let words = rest.split_once('>').map_or("", |(_, after)| after);
                titled = plain(words.split('<').next().unwrap_or(""));
            }
            "meta" => {
                let tag = attributes(&rest[name.len()..]);
                let place = match (value_of(&tag, "property"), value_of(&tag, "name")) {
                    ("og:title", _) | (_, "og:title") => &mut page.title,
                    ("og:description", _) | (_, "og:description") => &mut page.about,
                    ("og:site_name", _) | (_, "og:site_name") => &mut page.site,
                    ("og:image", _) | (_, "og:image") => &mut page.picture,
                    (_, "description") => &mut described,
                    _ => continue,
                };
                if place.is_empty() {
                    *place = value_of(&tag, "content").into();
                }
            }
            "link" if page.icon.is_empty() => {
                let tag = attributes(&rest[name.len()..]);
                if value_of(&tag, "rel").split(' ').any(|word| word.eq_ignore_ascii_case("icon")) {
                    page.icon = value_of(&tag, "href").into();
                }
            }
            "body" => break,
            _ => {}
        }
    }
    if page.title.is_empty() {
        page.title = titled;
    }
    if page.about.is_empty() {
        page.about = described;
    }
    // A page in an old encoding would give a broken name, which is worse than its address.
    (!page.title.is_empty() && !page.title.contains('\u{fffd}')).then_some(page)
}

fn value_of<'a>(tag: &'a [(String, String)], name: &str) -> &'a str {
    tag.iter().find(|(key, _)| key == name).map_or("", |(_, value)| value)
}

/// The names and values in a tag, up to its end.
fn attributes(tag: &str) -> Vec<(String, String)> {
    let mut found = Vec::new();
    let mut rest = tag;
    loop {
        rest = rest.trim_start_matches(|sign: char| sign.is_whitespace() || sign == '/');
        let end = rest.find(|sign: char| sign.is_whitespace() || "=>/".contains(sign)).unwrap_or(rest.len());
        if end == 0 {
            return found;
        }
        let name = rest[..end].to_ascii_lowercase();
        rest = rest[end..].trim_start();
        let Some(value) = rest.strip_prefix('=').map(str::trim_start) else { continue };
        let (value, after) = match value.chars().next() {
            Some(quote @ ('"' | '\'')) => value[1..].split_once(quote).unwrap_or(("", "")),
            _ => value.split_at(value.find(|sign: char| sign.is_whitespace() || sign == '>').unwrap_or(value.len())),
        };
        found.push((name, plain(value)));
        rest = after;
    }
}

/// Words without HTML's codes, on one line.
fn plain(html: &str) -> String {
    let mut words = String::new();
    let mut rest = html;
    while let Some(at) = rest.find('&') {
        words.push_str(&rest[..at]);
        rest = &rest[at..];
        let code = rest[1..].split_once(';').map(|(code, _)| code);
        match code.and_then(sign_of) {
            Some(sign) => {
                words.push(sign);
                rest = &rest[code.map_or(0, str::len) + 2..];
            }
            None => {
                words.push('&');
                rest = &rest[1..];
            }
        }
    }
    words.push_str(rest);
    words.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn sign_of(code: &str) -> Option<char> {
    let number = code.strip_prefix('#').and_then(|number| match number.strip_prefix(['x', 'X']) {
        Some(hex) => u32::from_str_radix(hex, 16).ok(),
        None => number.parse().ok(),
    });
    number.and_then(char::from_u32).or(match code {
        "amp" => Some('&'),
        "lt" => Some('<'),
        "gt" => Some('>'),
        "quot" => Some('"'),
        "apos" => Some('\''),
        "nbsp" => Some(' '),
        "ndash" => Some('–'),
        "mdash" => Some('—'),
        "hellip" => Some('…'),
        "rsquo" => Some('’'),
        _ => None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_a_page_says_about_itself() {
        let page = read_page(
            "<!doctype html><HEAD><title>Plain &amp; simple</title>\
             <meta name=description content='In short'><meta content=\"A &#x201C;loft&#8221; > here\" property=og:title />\
             <meta property=\"og:image\" content=\"/a.jpg?x=1&amp;y=2\"><link rel=\"shortcut icon\" href=/i.png></head>\
             <body><meta property=og:site_name content=late>",
        );
        let words = |text: &str| text.to_owned();
        let expected = WebPage {
            title: words("A “loft” > here"),
            about: words("In short"),
            site: words(""),
            picture: words("/a.jpg?x=1&y=2"),
            icon: words("/i.png"),
        };
        assert_eq!(page, Some(expected));
    }

    #[test]
    fn a_broken_or_nameless_page_is_nothing() {
        for html in
            ["", "<", "<meta", "<meta content=\"", "<title>", "<meta =", "<p>Hi & bye", "<title>\u{fffd}</title>"]
        {
            assert_eq!(read_page(html), None, "{html}");
        }
        assert_eq!(read_page("<title>50% &off; 想法").unwrap().title, "50% &off; 想法");
    }

    #[test]
    fn only_web_addresses_are_asked() {
        for address in ["file:///etc/hosts", "-o/tmp/x", "ftp://a.b"] {
            assert_eq!(web_page(address).unwrap(), None);
        }
    }
}
