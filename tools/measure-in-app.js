addEventListener("load", async () => {
  const say = (line) => window.__TAURI_INTERNALS__.invoke("report", { line });
  const wait = async (find, what) => { for (let i = 0; i < 100; i++) { const x = find(); if (x) return x; await new Promise((r) => setTimeout(r, 100)); } await say("MISSING " + what); throw 0; };
  const named = (name) => [...document.querySelectorAll(".share button")].find((b) => b.textContent === name);
  try {
    await say(navigator.userAgent);
    for (const what of ["Copy a link instead", "Copy"]) {
      const card = await wait(() => document.querySelector(".card"), "card");
      card.querySelector("[aria-label='Share card']").click();
      const go = await wait(() => named(what), "window");
      await new Promise((r) => setTimeout(r, 500));
      await say("SIDE " + document.querySelector(".share-side").innerText.replaceAll("\n", " | "));
      if (what === "Copy") await say("PNG " + document.querySelector(".share canvas").toDataURL("image/png"));
      go.click();
      const notice = await wait(() => document.querySelector(".notice"), "notice after " + what + ": " + (document.querySelector(".share-status")?.textContent ?? ""));
      await say("NOTICE " + notice.innerText.replaceAll("\n", " | "));
      if (what === "Copy") {
        notice.querySelector("button").click();
        const saved = await wait(() => [...document.querySelectorAll(".notice")].find((n) => /Saved/.test(n.textContent)), "saved notice");
        await say("NOTICE " + saved.innerText.replaceAll("\n", " | "));
      }
      notice.remove();
    }
    await say("DONE");
  } catch (e) { await say("ERROR " + e + " " + (document.querySelector(".share-status")?.textContent ?? "")); }
});
