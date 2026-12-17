"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@payroll/db";
import { createDemoCompany } from "@payroll/service";
import type { ActionState } from "@/lib/action-result";
import { toActionError } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/session";

/** Creates "Maple Street Bakery" with 6 months of history, owned by the signed-in user. */
export async function createDemo(_: ActionState, f: FormData): Promise<ActionState> {
  const lang = f.get("lang") === "fr" ? "fr" : "en";
  const user = await getCurrentUser(lang); // re-checks session and 2FA: actions are public endpoints
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  let companyId: string;
  try {
    companyId = await createDemoCompany(getDb(), user.id, ip);
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/${lang}/app/c/${companyId}?done=demo`);
}
