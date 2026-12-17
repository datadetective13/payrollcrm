import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { getDb } from "@payroll/db";

function createAuth() {
  return betterAuth({
    appName: "Payroll CRM",
    database: prismaAdapter(getDb(), { provider: "postgresql", transaction: true }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      // TODO(Phase 2): turn on once an email provider is wired up.
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 12, // 12h: this app holds payroll and banking data
      updateAge: 60 * 60,
    },
    rateLimit: { enabled: true, storage: "database" },
    user: {
      additionalFields: {
        platformRole: { type: "string", input: false, defaultValue: "NONE" },
        locale: { type: "string", input: true, defaultValue: "en" },
      },
    },
    plugins: [twoFactor({ issuer: "Payroll CRM" }), nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];

let instance: Auth | undefined;

/** Created on first use, so `next build` can collect pages without a database. */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}
