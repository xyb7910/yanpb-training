import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * Unit-test configuration (root).
 *
 * - Unit tests live in `tests/unit/**` and run in a plain Node environment.
 * - `@/...` mirrors the `apps/training-hub/tsconfig.json` path alias so tests can
 *   import app-level pure modules (`@/lib/format`, `@/lib/errors`, ...).
 * - Workspace packages (`@yanpb/*`) are npm-workspace symlinks whose `exports`
 *   point at TypeScript sources; Vite resolves + transforms them directly, so no
 *   alias is required. No database / network access is mocked or required here.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./apps/training-hub", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // `forks` (vitest default) spawns child processes with piped stdio, which is
    // blocked in restricted/sandboxed environments. `threads` uses worker_threads
    // and keeps `npm run test` runnable there; these tests need no process isolation.
    pool: "threads",
    include: ["tests/unit/**/*.test.ts"],
    // Keep DB-touching e2e specs out of the unit run (they live in tests/e2e).
    exclude: ["tests/e2e/**", "node_modules/**", "**/.next/**"],
  },
});
