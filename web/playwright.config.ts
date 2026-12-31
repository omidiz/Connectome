import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  timeout: 90_000,
  // Drawing 3D in software can keep a small CI machine busy for several seconds.
  expect: { timeout: 25_000 },
  use: {
    baseURL: "http://localhost:4173",
    launchOptions: {
      // Software WebGL, so the 3D view also runs on machines without a GPU.
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
      ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
    },
  },
  webServer: { command: "npm run preview", url: "http://localhost:4173", reuseExistingServer: !process.env.CI },
});
