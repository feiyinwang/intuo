import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "safari16.4",
    modulePreload: false,
  },
  server: { port: 5190, strictPort: true, proxy: { "/call": "http://127.0.0.1:5191" } },
});
