import type { FieldErrors } from "@/lib/action-result";

/**
 * State for the invite creation form: success carries the one-time plaintext
 * code plus the exact parameters that were persisted (so the confirmation card
 * never guesses expiry/usage).
 */
export type InviteFormState =
  | { status: "idle" }
  | {
      status: "success";
      code: string;
      message: string;
      scope: "org" | "class";
      role: string;
      expiresAt: string;
      maxUses: number;
      classLabel: string | null;
    }
  | { status: "error"; message: string; fieldErrors?: FieldErrors };

export const IDLE_INVITE_FORM_STATE: InviteFormState = { status: "idle" };
