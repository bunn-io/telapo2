import type { NextConfig } from "next";

// Set only in the Docker builder. Local builds keep Next's defaults.
const lowMemoryBuild = process.env.LOW_MEMORY_BUILD === "1";

const nextConfig: NextConfig = {
  output: "standalone",
  ...(lowMemoryBuild
    ? {
        experimental: {
          // One worker. Next otherwise starts one per core, and each one
          // holds its own copy of the build. That is what gets the EC2
          // deploy OOM-killed.
          cpus: 1,
          webpackMemoryOptimizations: true,
        },
      }
    : {}),
};

export default nextConfig;
