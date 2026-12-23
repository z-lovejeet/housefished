import type { NextConfig } from "next";

/**
 * Browsers only allow several threads on pages that are cut off from other sites. Without a fast graphics chip, the depth models need them.
 * The accurate model is big, so it must never be downloaded twice. Its address changes when the model does (see lib/measure/large.json).
 * Hosts for plain files read the same rules from public/_headers (Netlify) or render.yaml (Render).
 */
const headers: NextConfig["headers"] = async () => [
  { source: "/:path*", headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }, { key: "Cross-Origin-Embedder-Policy", value: "require-corp" }] },
  { source: "/models/:file.onnx", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
  { source: "/models/large-depth/:part", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
];

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // There is another project's lockfile higher up on the builder's Mac, so say where this one starts.
  turbopack: { root: import.meta.dirname },
  // `npm run build:files` makes the whole site a folder of plain files, "out", for any host.
  ...(process.env.PLAIN_FILES ? { output: "export" } : { headers }),
};

export default config;
