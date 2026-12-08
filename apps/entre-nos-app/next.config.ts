import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development" && process.env.ENABLE_PWA_DEV !== "true",
});

const nextConfig: NextConfig = {
  // Permite que o Hot Reload (HMR) funcione ao acessar pelo Tailscale (http://entre-nos)
  allowedDevOrigins: [
    "entre-nos",
    "entre-nos.tailb01e14.ts.net",
    "localhost:3001",
    "127.0.0.1:3001",
  ],
};

export default withSerwist(nextConfig);
