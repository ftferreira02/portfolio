import { defineConfig, devices } from "@playwright/test";

const PORT = 3123;
const PADEL = /padel.*\.spec\.ts$/;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  // The demos keep pages busy for seconds at a time; more workers than this overload the single test server.
  workers: 3,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: PADEL },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testIgnore: PADEL },
    // The match renders its 3D court in software here; two at once starve each other's frames
    // and the timing-based checks time out. One match at a time: desktop, then mobile (which
    // Playwright skips if desktop fails).
    { name: "padel-desktop", use: { ...devices["Desktop Chrome"] }, testMatch: PADEL, workers: 1 },
    { name: "padel-mobile", use: { ...devices["Pixel 7"] }, testMatch: PADEL, workers: 1, dependencies: ["padel-desktop"] },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
