import { createTrainingClient } from "@/lib/supabase/server";

/**
 * Typed training-schema Supabase client (server-only).
 *
 * `lib/supabase/server.ts` intentionally does not export a client type, so the
 * type is derived from the existing `createTrainingClient()` helper. This module
 * is imported with `import type` only and adds no runtime dependency.
 */
export type TrainingClient = Awaited<ReturnType<typeof createTrainingClient>>;
