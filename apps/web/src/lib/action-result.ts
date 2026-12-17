import { ForbiddenError } from "@payroll/db";
import { UserError } from "@payroll/service";

export type ActionState = { error?: string; field?: string; ok?: boolean } | undefined;

/** Turns expected errors into a message for the form; anything else is a real bug and rethrows. */
export function toActionError(e: unknown): ActionState {
  if (e instanceof UserError) return { error: e.message, ...(e.field ? { field: e.field } : {}) };
  if (e instanceof ForbiddenError) return { error: "You don't have permission to do that." };
  throw e;
}
