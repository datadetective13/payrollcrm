import type { PrismaClient } from "./generated/prisma/client";
import type { CompanyRole } from "./generated/prisma/enums";

// Models that belong to exactly one company. Every new tenant-owned model
// must be added here so tenantDb() scopes it automatically.
export const TENANT_MODELS = new Set<string>([
  "Membership", "AuditEvent", "Employee", "PayRun", "PayStub", "MoneyMovement", "Remittance",
]);

const WHERE_OPS = new Set([
  "findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany",
  "count", "aggregate", "groupBy", "update", "updateMany", "delete", "deleteMany", "upsert",
]);
const CREATE_OPS = new Set(["create", "createMany", "createManyAndReturn"]);

/**
 * Returns a client where every query on a tenant-owned model is forced to
 * `companyId`. Reads can't see other companies' rows; writes can't create
 * rows for another company.
 */
export function tenantDb(db: PrismaClient, companyId: string) {
  return db.$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          const a = (args ?? {}) as Record<string, unknown>;

          if (WHERE_OPS.has(operation)) {
            a["where"] = { ...(a["where"] as object | undefined), companyId };
          }
          if (operation === "upsert") {
            a["create"] = { ...(a["create"] as object), companyId };
          }
          if (CREATE_OPS.has(operation)) {
            const data = a["data"];
            a["data"] = Array.isArray(data)
              ? data.map((d: object) => ({ ...d, companyId }))
              : { ...(data as object), companyId };
          }
          return query(a as typeof args);
        },
      },
    },
  });
}

export type TenantDb = ReturnType<typeof tenantDb>;

export class ForbiddenError extends Error {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/** Throws unless the user belongs to the company with one of the allowed roles. */
export async function requireMembership(
  db: PrismaClient,
  userId: string,
  companyId: string,
  allowedRoles?: readonly CompanyRole[],
) {
  const membership = await db.membership.findUnique({
    where: { userId_companyId: { userId, companyId } },
  });
  if (!membership) throw new ForbiddenError("Not a member of this company");
  if (allowedRoles && !allowedRoles.includes(membership.role)) {
    throw new ForbiddenError(`Requires role: ${allowedRoles.join(" or ")}`);
  }
  return membership;
}
