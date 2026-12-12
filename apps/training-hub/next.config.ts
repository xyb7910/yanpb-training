import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.resolve(process.cwd(), "../..");

const nextConfig: NextConfig = {
  transpilePackages: [
    "@yanpb/ui",
    "@yanpb/database-types",
    "@yanpb/shared-types",
    "@yanpb/shared-validation",
    "@yanpb/auth-helpers",
  ],
  // Monorepo: the app lives in apps/training-hub, workspace packages in packages/.
  // Turbopack resolves aliases relative to the project root, so use relative paths.
  turbopack: {
    root: repoRoot,
    resolveAlias: {
      "@yanpb/ui": "../../packages/ui/src/index.ts",
      "@yanpb/database-types": "../../packages/database-types/src/index.ts",
      "@yanpb/shared-types": "../../packages/shared-types/src/index.ts",
      "@yanpb/shared-validation": "../../packages/shared-validation/src/index.ts",
      "@yanpb/auth-helpers": "../../packages/auth-helpers/src/index.ts",
    },
  },
  outputFileTracingRoot: repoRoot,
  typedRoutes: false,
  // Type checking runs as its own gate (`npm run typecheck`, CI + pre-commit) so
  // the bundler step does not spawn a `tsc` child process during `next build`.
  typescript: { ignoreBuildErrors: true },
};

export default nextConfig;
