import { defineConfig } from "playwright/test";

const PORT = 3210;

// Runs against the production build, so run `npm run build` first.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  webServer: { command: `npm start -- --port ${PORT}`, url: `http://localhost:${PORT}` },
});
