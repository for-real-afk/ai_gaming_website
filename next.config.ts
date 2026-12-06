import type { NextConfig } from "next";
import { dataEnvOverrides } from "./data-env";

// DATA_ENV=staging → use .env.staging.local (aiweek-staging) instead of the main project's keys. Default: prod.
Object.assign(process.env, dataEnvOverrides(process.env.DATA_ENV, process.env));

// CSP is set per request in middleware (it carries a nonce); these are static and apply to every response, assets included.
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// /dev mockups are files named *.dev.tsx: routes only in `next dev`, or in a build made with DEV_PAGES=on. Not in prod images.
const DEV_ROUTES = process.env.NODE_ENV !== "production" || process.env.DEV_PAGES === "on";

const nextConfig: NextConfig = {
  pageExtensions: DEV_ROUTES ? ["dev.tsx", "tsx", "ts"] : ["tsx", "ts"],
  output: "standalone",
  compress: true,
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  // Not a secret: inlined so the browser shows the same Hot Seat closing time the server enforces.
  env: { HOT_SEAT_CLOSES_AT: process.env.HOT_SEAT_CLOSES_AT || "23:30" },
  headers: async () => [{ source: "/:path*", headers: SECURITY_HEADERS }],
  // Native .node binary (Heist Lv3 map PNG); load from node_modules at runtime instead of bundling.
  serverExternalPackages: ["@resvg/resvg-js"],
  // Font file read by the map rasteriser; keep it in traced serverless output.
  outputFileTracingIncludes: { "/api/heist": ["./node_modules/next/dist/compiled/@vercel/og/noto-sans-v27-latin-regular.ttf"] },
};

export default nextConfig;
