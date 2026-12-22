import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // There is another project's lockfile higher up on the builder's Mac, so say where this one starts.
  turbopack: { root: import.meta.dirname },
};

export default config;
