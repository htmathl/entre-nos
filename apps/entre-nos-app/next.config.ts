import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable:
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_PWA_DEV !== "true",
});

const gotrueInternalUrl = (
  process.env.GOTRUE_INTERNAL_URL || "http://localhost:54321"
).replace(/\/+$/, "");

const apiInternalUrl = (
  process.env.API_INTERNAL_URL || "http://localhost:8000"
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Permite que o Hot Reload (HMR) funcione ao acessar pelo Tailscale (http://entre-nos)
  allowedDevOrigins: [
    "entre-nos",
    "entre-nos.tailb01e14.ts.net",
    "localhost:3001",
    "127.0.0.1:3001",
  ],
  async rewrites() {
    return [
      {
        source: "/auth/v1/:path*",
        destination: `${gotrueInternalUrl}/:path*`,
      },
      {
        source: "/api/:path*",
        destination: `${apiInternalUrl}/:path*`,
      },
    ];
  },
};

export default withSerwist(nextConfig);
