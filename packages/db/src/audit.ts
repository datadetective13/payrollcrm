import type { PrismaClient } from "./generated/prisma/client";
import type { InputJsonValue } from "./generated/prisma/internal/prismaNamespace";

// Keys whose values must never be written to the audit log in clear text.
const SENSITIVE_KEYS = /^(sin|socialInsuranceNumber|accountNumber|bankAccount|password|secret|token|backupCodes)$/i;

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, SENSITIVE_KEYS.test(k) ? "[REDACTED]" : redact(v)]),
    );
  }
  return value;
}

export interface AuditInput {
  companyId?: string | null;
  actorId: string;
  actorIp?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  changes?: { before?: unknown; after?: unknown };
}

type AuditData = Parameters<PrismaClient["auditEvent"]["create"]>[0]["data"];
/** Anything with auditEvent.create: the base client, a transaction client, or a tenantDb(). */
type AuditWriter<R> = { auditEvent: { create(args: { data: AuditData }): PromiseLike<R> } };

export async function recordAudit<R>(db: AuditWriter<R>, input: AuditInput): Promise<R> {
  return db.auditEvent.create({
    data: {
      companyId: input.companyId ?? null,
      actorId: input.actorId,
      actorIp: input.actorIp ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      ...(input.changes ? { changes: redact(input.changes) as InputJsonValue } : {}),
    },
  });
}
