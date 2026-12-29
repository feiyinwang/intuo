import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** Puts the code and the styles into the page, so that it is one file to open or send. */
const oneFile: Plugin = {
  name: "one-file",
  // After Vite has filled in the last names in the code.
  generateBundle: { order: "post", handler(_options, bundle) {
    const page = Object.values(bundle).find((one) => one.type === "asset" && one.fileName.endsWith(".html"));
    if (page?.type !== "asset") return;
    let html = String(page.source);
    for (const [name, one] of Object.entries(bundle)) {
      if (one === page) continue;
      const tag = one.type === "chunk" ? /<script[^>]*src="[^"]*"[^>]*><\/script>/ : /<link[^>]*rel="stylesheet"[^>]*>/;
      const code = one.type === "chunk" ? `<script type="module">${one.code.replaceAll("</script", "<\\/script")}</script>` : `<style>${one.source}</style>`;
      html = html.replace(tag, () => code);
      delete bundle[name];
    }
    page.source = html;
  } },
};

export default defineConfig({
  build: {
    outDir: join(import.meta.dirname, "../../target/gallery"),
    emptyOutDir: true,
    target: "esnext",
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: Infinity,
    rolldownOptions: { output: { codeSplitting: false } },
  },
  plugins: [oneFile],
});
