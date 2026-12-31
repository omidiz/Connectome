import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

// Vite does not recognise `new Worker(new URL(...))` when a comment sits between
// the two, and then inlines the worker's unbundled source as a data URL.
const exposeWorkers: Plugin = {
  name: "expose-neuroglancer-workers",
  enforce: "pre",
  transform(code, id) {
    if (id.includes("neuroglancer/lib") && code.includes("webpackChunkName")) {
      return { code: code.replace(/\/\* webpackChunkName: [^*]*\*\/\s*/g, ""), map: null };
    }
  },
};

export default defineConfig({
  plugins: [exposeWorkers],
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "",
  publicDir: false,
  resolve: {
    conditions: [
      "neuroglancer/datasource:none_by_default",
      "neuroglancer/datasource/precomputed:enabled",
      "neuroglancer/kvstore:none_by_default",
      "neuroglancer/kvstore/http:enabled",
      "neuroglancer/kvstore/gcs:enabled",
      "neuroglancer/kvstore/s3:enabled",
      "module", "browser", "import", "default",
    ],
  },
  // The chunk worker starts workers of its own, so it needs the same plugin.
  worker: { format: "es", plugins: () => [exposeWorkers] },
  build: {
    outDir: fileURLToPath(new URL("../public/viewer", import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096,
  },
});
