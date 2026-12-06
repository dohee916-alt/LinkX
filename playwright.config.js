import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/exhibition",
  timeout: 240000,
  expect: { timeout: 12000 },
  workers: 1,
  reporter: [
    ["list"],
    ["json", { outputFile: "test-results/results.json" }],
    ["html", { open: "never" }],
  ],
  use: {
    browserName: "chromium",
    viewport: { width: 1080, height: 1920 },
    hasTouch: true,
    trace: {
      mode: "retain-on-failure",
      snapshots: false,
      screenshots: false,
      sources: false,
    },
    actionTimeout: 15000,
    navigationTimeout: 30000,
    screenshot: "only-on-failure",
  },
});
