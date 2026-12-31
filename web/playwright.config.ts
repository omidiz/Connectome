import { defineConfig } from "@playwright/test";

// Set SITE_URL to test a published site instead of the local build.
const site = process.env.SITE_URL;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  timeout: 90_000,
  // Drawing 3D in software can keep a small CI machine busy for several seconds.
  expect: { timeout: 25_000 },
  use: {
    baseURL: site ?? "http://localhost:4173",
    launchOptions: {
      // Software WebGL, so the 3D view also runs on machines without a GPU.
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
      ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
    },
  },
  // Wrangler serves dist with Cloudflare's own address rules, which `vite preview` does not follow.
  webServer: site
    ? undefined
    : {
        command: "npx --yes wrangler@4 pages dev dist --port 4173",
        url: "http://localhost:4173",
        timeout: 120_000,
        reuseExistingServer: !process.env.CI,
      },
});
