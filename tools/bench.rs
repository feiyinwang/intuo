//! Times the engine on invented notes: `bench <count>`.
use intuo_engine::Engine;
use intuo_engine::calls::Call;
use std::hint::black_box;
use std::time::Instant;

fn main() -> std::io::Result<()> {
    let count: usize = std::env::args().nth(1).and_then(|count| count.parse().ok()).unwrap_or(5600);
    let root = std::env::temp_dir().join(format!("intuo-bench-{count}"));
    let (notes, state) = (root.join("notes"), root.join("state"));
    if !notes.exists() {
        std::fs::create_dir_all(&notes)?;
        for note in 0..count {
            let lines = (0..20 + note * 7 % 60).map(|line| {
                format!(
                    "- a line about writing 想法 and thinking number {line} with [[Note {}]]\n",
                    (note * 31 + line * 17) % count
                )
            });
            std::fs::write(
                notes.join(format!("Note {note}.md")),
                format!("# Note {note}\n\n{}", lines.collect::<String>()),
            )?;
        }
    }
    let engine = time("ready to open a note", 1, || Engine::new(notes.clone(), state.clone())).0?;
    time("read every note", 1, || engine.read_all());
    time("open a note", 200, || engine.call(Call::Open { path: "Note 59.md".into() }).unwrap());
    let limits: serde_json::Value = serde_json::from_str(include_str!("limits.json"))?;
    let mut slowest = 0.0f64;
    for query in ["n", "writing", "想法", "number 73 with", "note 4711", "not in any note"] {
        slowest = slowest.max(time(&format!("search \"{query}\""), 50, || engine.search(query, 50)).1);
    }
    let limit = limits["searchMs"].as_f64().unwrap_or(0.0);
    if slowest > limit {
        return Err(std::io::Error::other(format!("a search took {slowest:.1} ms, the limit is {limit} ms")));
    }
    Ok(())
}

fn time<T>(name: &str, runs: usize, mut work: impl FnMut() -> T) -> (T, f64) {
    let mut times = Vec::with_capacity(runs);
    let mut last = None;
    for _ in 0..runs {
        let start = Instant::now();
        last = Some(black_box(work()));
        times.push(start.elapsed().as_secs_f64() * 1000.0);
    }
    times.sort_by(f64::total_cmp);
    println!("{name:32} middle {:7.2} ms  worst {:7.2} ms  runs {runs}", times[runs / 2], times[runs - 1]);
    (last.unwrap(), times[runs / 2])
}
