"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, recordAudit, type Province } from "@payroll/db";
import type { ActionState } from "@/lib/action-result";
import { getAuth } from "@/lib/auth";

const SUPPORTED_PROVINCES = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "SK", "YT"]);

export async function createCompany(_: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formData.get("lang") === "fr" ? "fr" : "en";
  const h = await headers();
  // Server actions are public endpoints: re-check the session here, never trust the page.
  const session = await getAuth().api.getSession({ headers: h });
  if (!session) redirect(`/${lang}/sign-in`);
  if (!session.user.twoFactorEnabled) redirect(`/${lang}/app/security`);

  const legalName = String(formData.get("legalName") ?? "").trim();
  const province = String(formData.get("province") ?? "");
  if (!legalName || legalName.length > 200) return { error: lang === "fr" ? "Entrez le nom légal de l'entreprise." : "Enter the business's legal name." };
  if (province === "QC") {
    return { error: lang === "fr" ? "La paie au Québec arrive bientôt. Pour l'instant, choisissez une autre province." : "Quebec payroll is coming soon. For now, choose another province." };
  }
  if (!SUPPORTED_PROVINCES.has(province)) return { error: lang === "fr" ? "Choisissez une province." : "Choose a province." };

  const db = getDb();
  const companyId = await db.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: { legalName, province: province as Province, locale: lang, stage: "SETUP" },
    });
    await tx.membership.create({ data: { userId: session.user.id, companyId: company.id, role: "OWNER" } });
    await recordAudit(tx, {
      companyId: company.id,
      actorId: session.user.id,
      actorIp: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      action: "company.created",
      entityType: "Company",
      entityId: company.id,
      changes: { after: { legalName, province } },
    });
    return company.id;
  });
  redirect(`/${lang}/app/c/${companyId}/settings`);
}
