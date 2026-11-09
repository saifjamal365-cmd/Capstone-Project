import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // the local Supabase auth redirect uses 127.0.0.1, so allow dev tools from it
  allowedDevOrigins: ["127.0.0.1"],
  partialPrefetching: true,
  experimental: {
    // shared resources can be files up to 10 MB (the storage bucket has the same limit)
    serverActions: { bodySizeLimit: "11mb" },
  },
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
