import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Trace from the monorepo root so the standalone build includes files outside apps/web.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // The "Generate questions" route publishes with amqplib: a plain Node require, traced into the
  // standalone build, instead of a bundled copy.
  // unpdf (PDF upload) loads pdf.js's own modules at run time, which a bundle would break.
  serverExternalPackages: ["amqplib", "unpdf"],
  // Only for `next dev`. With this cache (Next 16.4.2) a signed-in page reloads itself about twice a
  // second after the dev server is restarted. Try removing this after a Next upgrade.
  experimental: { turbopackFileSystemCacheForDev: false },
  // The account menu is at the bottom left, where Next would put its badge.
  devIndicators: { position: "bottom-right" },
  cacheComponents: true,
  partialPrefetching: true,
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
