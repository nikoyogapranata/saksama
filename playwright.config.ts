import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const DATABASE_PORT = 3199;

export default defineConfig({
  testDir: "tests/e2e",
  // The development server compiles a page the first time it is opened.
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Pixel 7"],
    viewport: { width: 390, height: 844 },
  },
  webServer: [
    {
      // In-memory database, so these tests never touch the real Supabase project.
      command: "node tests/e2e/fake-supabase.ts",
      url: `http://localhost:${DATABASE_PORT}`,
      env: { PORT: String(DATABASE_PORT) },
      reuseExistingServer: false,
    },
    {
      // A production server refuses the mock model, so these tests use the development server.
      command: `npm run dev -- -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        AI_MODE: "mock", // never spend the free quota in tests
        E2E: "1",
        SUPABASE_URL: `http://localhost:${DATABASE_PORT}`,
        SUPABASE_SECRET_KEY: "not-a-real-key",
      },
    },
  ],
});
