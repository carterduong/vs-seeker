import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "ui",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../dist/ui",
    emptyOutDir: true,
    assetsInlineLimit: 0,     // the page may only load files, so images cannot be inlined into the script
    assetsDir: "",            // flat, because main.ts serves files by name only
    target: "esnext",         // Electron's own Chromium is the only browser
    modulePreload: { polyfill: false },
  },
});
