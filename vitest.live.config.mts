import { defineConfig } from "vitest/config";
import base from "./vitest.config.mts";

// Calls the real model and uses quota. Never part of `npm run check`.
export default defineConfig({
  resolve: base.resolve,
  test: {
    include: ["tests/live/**/*.live.ts"],
    testTimeout: 15 * 60_000,
    bail: 1,
  },
});
