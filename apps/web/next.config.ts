import type { NextConfig } from "next";

const isVercel = process.env.VERCEL === "1";

const nextConfig: NextConfig = {
  // PGlite ships WASM/native assets that must load outside the server bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  transpilePackages: ["@focusgate/shared-contracts"],
  poweredByHeader: false,
  experimental: {
    // Keep visited pages in the client router cache for a short while, so
    // moving back and forth between sidebar sections does not re-run the whole
    // server render every time. Server actions still call revalidatePath, which
    // drops the affected entries immediately.
    staleTimes: { dynamic: 30 },
  },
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
