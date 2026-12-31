import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ForbiddenError, getDb, requireMembership, tenantDb, type CompanyRole } from "@payroll/db";
import type { ServiceContext } from "@payroll/service";
import { getAuth } from "./auth";

export const ROLES = {
  manage: ["OWNER", "ADMIN"] as CompanyRole[],
  approve: ["OWNER", "ADMIN", "APPROVER"] as CompanyRole[],
  view: ["OWNER", "ADMIN", "APPROVER", "VIEWER"] as CompanyRole[],
  /** downloading reports (CSV/PDF): files with pay and tax details leave the app */
  export: ["OWNER", "ADMIN"] as CompanyRole[],
};

/**
 * The one way into a company's data: checks session, 2FA and membership/role,
 * then returns a tenant-scoped service context. Use in pages AND server actions.
 */
export async function companyContext(lang: string, companyId: string, roles: CompanyRole[] = ROLES.view) {
  const h = await headers();
  const session = await getAuth().api.getSession({ headers: h });
  if (!session) redirect(`/${lang}/sign-in`);
  if (!session.user.twoFactorEnabled) redirect(`/${lang}/app/security`);
  const db = getDb();
  let membership;
  try {
    membership = await requireMembership(db, session.user.id, companyId, roles);
  } catch (e) {
    if (e instanceof ForbiddenError) notFound();
    throw e;
  }
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const ctx: ServiceContext = {
    db, tdb: tenantDb(db, companyId), companyId, actorId: session.user.id,
    actorIp: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  };
  return { ctx, company, membership, user: session.user };
}

export const can = (role: CompanyRole, action: keyof typeof ROLES) => ROLES[action].includes(role);
