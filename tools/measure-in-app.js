// Runs inside the real window of a `measure` build and writes what it timed.
(() => {
  const say = (line) => window.__TAURI_INTERNALS__.invoke("report", { line });
  const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));
  const painted = () => new Promise((resolve) => requestAnimationFrame(() => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve(performance.now());
    channel.port2.postMessage(0);
  }));
  const middle = (times) => times.sort((a, b) => a - b)[times.length >> 1].toFixed(1);
  const late = (times) => times.sort((a, b) => a - b)[Math.floor(times.length * 0.95)].toFixed(1);
  const report = (name, times) => say(`${name}: middle ${middle(times)} ms, 95% under ${late(times)} ms, ${times.length} runs`);

  addEventListener("intuo-ready", async () => {
    await painted();
    await say(`ready at ${Date.now()}`);
    await pause(1500);
    const { show, active } = window.intuo;
    for (const note of ["Usual.md", "Long.md"]) {
      const opens = [];
      for (let run = 0; run < 15; run++) {
        await show("Other.md");
        await pause(60);
        const start = performance.now();
        await show(note);
        opens.push(performance.now() - start);
        await painted();
      }
      await report(`open ${note}, without the wait for the next frame`, opens);
      const view = active();
      dispatchEvent(new KeyboardEvent("keydown", { key: "T", code: "KeyT", metaKey: true, shiftKey: true }));
      view.focus();
      view.dispatch({ selection: { anchor: view.state.doc.line(view.state.doc.lines >> 1).to }, scrollIntoView: true });
      await pause(500);
      const work = [];
      const frames = [];
      for (let key = 0; key < 100; key++) {
        const start = performance.now();
        document.execCommand("insertText", false, key % 6 === 5 ? " " : "a");
        await Promise.resolve();
        view.contentDOM.getBoundingClientRect();
        work.push(performance.now() - start);
        frames.push((await painted()) - start);
        await pause(30);
      }
      await report(`type in ${note}, work until laid out`, work);
      await report(`type in ${note}, until the frame is painted`, frames);
    }
    await say("done");
  });
})();
