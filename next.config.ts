import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["node:sqlite", "sqlite"],
  webpack: (config, { isServer }) => {
    if (isServer) {
      const externals = Array.isArray(config.externals)
        ? config.externals
        : config.externals
          ? [config.externals]
          : [];
      externals.push(({ request }: { request?: string }, callback: (err?: Error | null, result?: string) => void) => {
        if (request === "node:sqlite" || request === "sqlite") {
          return callback(null, "commonjs node:sqlite");
        }
        callback();
      });
      config.externals = externals;
    }
    return config;
  },
};

export default nextConfig;
