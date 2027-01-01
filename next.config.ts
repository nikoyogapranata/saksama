import type { NextConfig } from "next";

// Stop a wrong deployment while it builds, so the version that works stays online.
if (process.env.VERCEL && process.env.AI_MODE !== "live") {
  throw new Error('Set AI_MODE to "live" in the Vercel project settings, for every environment');
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: process.env.E2E === "1" ? false : undefined,
  // The phone tests use their own folder, so they can run beside `npm run dev`.
  distDir: process.env.E2E === "1" ? ".next/e2e" : ".next",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
