import { defineConfig } from "vitest/config";
import base from "./vitest.config.mts";

// Calls the real fallback model and uses quota. Only `npm run capture` uses this.
export default defineConfig({
  resolve: base.resolve,
  test: { include: ["tests/live/capture.run.ts"], testTimeout: 25 * 60_000 },
});
