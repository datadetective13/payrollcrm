"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, recordAudit, type Province } from "@payroll/db";
import { getAuth } from "@/lib/auth";

const SUPPORTED_PROVINCES = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "SK", "YT"]);

export async function createCompany(formData: FormData) {
  const lang = formData.get("lang") === "fr" ? "fr" : "en";
  const h = await headers();
  // Server actions are public endpoints: re-check the session here, never trust the page.
  const session = await getAuth().api.getSession({ headers: h });
  if (!session) redirect(`/${lang}/sign-in`);
  if (!session.user.twoFactorEnabled) redirect(`/${lang}/app/security`);

  const legalName = String(formData.get("legalName") ?? "").trim();
  const province = String(formData.get("province") ?? "");
  if (!legalName || legalName.length > 200) throw new Error("Invalid legal name");
  if (!SUPPORTED_PROVINCES.has(province)) throw new Error("Province not supported yet");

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
