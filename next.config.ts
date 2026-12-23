import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // There is another project's lockfile higher up on the builder's Mac, so say where this one starts.
  turbopack: { root: import.meta.dirname },
  headers: async () => [
    // Browsers only allow several threads on pages that are cut off from other sites. Without a fast graphics chip, the depth model needs them.
    { source: "/:path*", headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }, { key: "Cross-Origin-Embedder-Policy", value: "require-corp" }] },
    { source: "/models/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
  ],
};

export default config;
