import type { NextConfig } from "next";

const isVercel = process.env.VERCEL === "1";

const nextConfig: NextConfig = {
  // PGlite ships WASM/native assets that must load outside the server bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  transpilePackages: ["@focusgate/shared-contracts"],
  poweredByHeader: false,
  // Keep local previews clean; this only hides the dev-only overlay.
  devIndicators: false,
  // Prevent Next.js output file tracing from bundling local DB files or
  // local-only PGlite WASM (~16 MB/route x 30 routes) into Vercel Serverless Functions.
  outputFileTracingExcludes: {
    "*": [
      "./.data/**",
      ".data/**",
      "**/.data/**",
      "../../apps/android/**",
      "../../apps/windows-agent/**",
      "../../.android-tools/**",
      ...(isVercel
        ? [
            "node_modules/@electric-sql/pglite/**",
            "../../node_modules/@electric-sql/pglite/**",
            "**/node_modules/@electric-sql/pglite/**",
          ]
        : []),
    ],
  },
};

export default nextConfig;
