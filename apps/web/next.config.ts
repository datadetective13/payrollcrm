import type { NextConfig } from "next";

// Env: apps/web/.env is a symlink to the repo-root .env (see README).

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ["@payroll/db", "@payroll/payroll-engine", "@payroll/payments", "@payroll/service"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
