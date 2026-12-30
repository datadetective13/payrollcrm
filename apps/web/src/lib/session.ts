import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@payroll/db";
import { getAuth } from "./auth";

/** Data access layer: the only place that turns a request into a user. */
export async function getCurrentUser(lang: string, opts: { require2fa?: boolean } = { require2fa: true }) {
  // Read the request first: this marks the render as dynamic before any DB work.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) redirect(`/${lang}/sign-in`);
  const user = session.user;
  if (opts.require2fa && !user.twoFactorEnabled) redirect(`/${lang}/app/security`);
  return { id: user.id, name: user.name, email: user.email, twoFactorEnabled: !!user.twoFactorEnabled };
}

export async function getMemberships(userId: string) {
  return getDb().membership.findMany({
    where: { userId },
    include: { company: { select: { id: true, legalName: true, tradeName: true, province: true, stage: true } } },
    orderBy: { createdAt: "asc" },
  });
}
