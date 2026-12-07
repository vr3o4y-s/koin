import type { NextConfig } from "next";

// Safe defaults for every response. (No Content-Security-Policy yet: receipt OCR loads its
// worker and language data from a CDN, and Turnstile and Supabase Realtime would all need listing.)
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" }, // nobody can frame Koin (clickjacking)
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, // invite tokens never leak in Referer
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  experimental: {
    agentFeedback: true,
    serverActions: {
      // Receipt photos are shrunk in the browser first; this leaves headroom
      bodySizeLimit: "2mb",
    },
  },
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
