import type { PrismaClient, TenantDb } from "@payroll/db";

/** Who is acting, on which company, through which database handles. */
export interface ServiceContext {
  /** Unscoped client: only for things tenantDb can't express (e.g. transactions). */
  db: PrismaClient;
  /** Client scoped to `companyId`: use this for all tenant data. */
  tdb: TenantDb;
  companyId: string;
  actorId: string;
  actorIp?: string | null;
}
