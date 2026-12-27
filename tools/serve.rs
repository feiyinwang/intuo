//! The engine behind plain HTTP, for tests in a browser:
//! `serve <notes> <state> <pages> <port>`. Port 0 takes a free one. It prints
//! the port once it answers.
use intuo_engine::Engine;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;

fn main() -> std::io::Result<()> {
    let [notes, state, pages, port] = std::env::args().skip(1).collect::<Vec<_>>().try_into().expect("four arguments");
    let engine = Arc::new(Engine::new(notes.into(), state.into())?);
    let reader = engine.clone();
    std::thread::spawn(move || reader.read_all());
    let pages: Arc<Path> = PathBuf::from(pages).into();
    let listener = TcpListener::bind(format!("127.0.0.1:{port}"))?;
    println!("{}", listener.local_addr()?.port());
    for stream in listener.incoming() {
        let (engine, pages, stream) = (engine.clone(), pages.clone(), stream?);
        std::thread::spawn(move || answer(&engine, &pages, stream));
    }
    Ok(())
}

fn answer(engine: &Engine, pages: &Path, mut stream: TcpStream) -> std::io::Result<()> {
    stream.set_nodelay(true)?;
    let mut reader = BufReader::new(stream.try_clone()?);
    loop {
        let mut head = String::new();
        while reader.read_line(&mut head)? > 2 {}
        if head.is_empty() {
            return Ok(());
        }
        let length = head
            .lines()
            .filter_map(|line| line.split_once(':'))
            .find(|(name, _)| name.eq_ignore_ascii_case("content-length"))
            .map_or(0, |(_, value)| value.trim().parse().unwrap_or(0));
        let mut body = vec![0; length];
        reader.read_exact(&mut body)?;
        let path = head.split(' ').nth(1).and_then(|path| path.split('?').next()).unwrap_or("/");
        let (status, kind, bytes) = respond(engine, pages, path, &body);
        write!(stream, "HTTP/1.1 {status}\r\ncontent-type: {kind}\r\ncontent-length: {}\r\n\r\n", bytes.len())?;
        stream.write_all(&bytes)?;
    }
}

fn respond(engine: &Engine, pages: &Path, path: &str, body: &[u8]) -> (&'static str, &'static str, Vec<u8>) {
    let json = |answer: std::io::Result<serde_json::Value>| match answer {
        Ok(value) => ("200 OK", "application/json", value.to_string().into_bytes()),
        Err(error) => ("500 Error", "text/plain", error.to_string().into_bytes()),
    };
    match path {
        "/call" => json(serde_json::from_slice(body).map_err(Into::into).and_then(|call| engine.call(call))),
        "/changed" => json(serde_json::from_slice::<Vec<String>>(body).map_err(Into::into).map(|paths| {
            let files: Vec<_> = paths.iter().map(|path| engine.root().join(path)).collect();
            engine.changed(&files).into()
        })),
        _ if path.starts_with("/picture/") => match engine.picture(&path["/picture/".len()..]) {
            Ok(Some((bytes, kind))) => ("200 OK", kind, bytes),
            _ => ("404 Not Found", "text/plain", Vec::new()),
        },
        _ => {
            let file = pages.join(if path == "/" { "index.html" } else { &path[1..] });
            let kind = match file.extension().and_then(|end| end.to_str()) {
                Some("html") => "text/html",
                Some("js") => "text/javascript",
                Some("css") => "text/css",
                Some("woff2") => "font/woff2",
                _ => "application/octet-stream",
            };
            std::fs::read(file).map_or(("404 Not Found", kind, Vec::new()), |bytes| ("200 OK", kind, bytes))
        }
    }
}
