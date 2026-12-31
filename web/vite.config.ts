/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { copyFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/**
 * Cloudflare Pages answers unknown addresses with index.html, so the app can open any page directly,
 * but only while there is no 404.html at the root. One in each file folder keeps missing files a 404.
 */
const missingFiles: Plugin = {
  name: "missing-files",
  apply: "build",
  closeBundle() {
    for (const folder of ["assets", "data", "viewer"]) copyFileSync("missing.html", `dist/${folder}/404.html`);
  },
};

export default defineConfig({
  plugins: [react(), missingFiles],
  test: { include: ["src/**/*.test.ts"] },
});
