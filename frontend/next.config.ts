import type { NextConfig } from "next";

// Browser protection headers for every page (HTTPS-only is already sent by Vercel).
const securityHeaders = [
  // no other site may show these pages inside a frame (stops click-jacking); forms and <base> stay on this site
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // the microphone is for the Interview Coach only; no camera, location or payment features
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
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
