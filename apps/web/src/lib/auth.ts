import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { getDb } from "@payroll/db";
import { codeEmail, resetEmail, sendEmail } from "./email";

/** How long an emailed code works. */
export const CODE_MINUTES = 10;
/** How long a password-reset link works. */
export const RESET_MINUTES = 30;

function createAuth() {
  return betterAuth({
    appName: "Payroll CRM",
    database: prismaAdapter(getDb(), { provider: "postgresql", transaction: true }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      // The first emailed code confirms the address (see databaseHooks): no separate link.
      requireEmailVerification: false,
      // "Forgot password?": a one-time link by email. Better Auth answers the same way whether
      // or not the address has an account, so the form can't be used to find out who's a user.
      resetPasswordTokenExpiresIn: RESET_MINUTES * 60,
      // A reset signs the account out everywhere (someone else may know the old password).
      revokeSessionsOnPasswordReset: true,
      async sendResetPassword({ user, url }) {
        const u = user as typeof user & { locale?: string | null };
        await sendEmail(resetEmail(u.email, u.name, url, { locale: u.locale ?? "en", minutes: RESET_MINUTES }));
      },
    },
    session: {
      expiresIn: 60 * 60 * 12, // 12h: this app holds payroll and banking data
      updateAge: 60 * 60,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        // Each call sends an email: keep it from being used to flood someone's inbox.
        "/two-factor/send-otp": { window: 60, max: 5 },
        "/two-factor/verify-otp": { window: 60, max: 10 },
      },
    },
    user: {
      additionalFields: {
        platformRole: { type: "string", input: false, defaultValue: "NONE" },
        locale: { type: "string", input: true, defaultValue: "en" },
      },
    },
    databaseHooks: {
      user: {
        update: {
          // Two-factor only turns on after an emailed code is entered, which proves the person
          // reads that inbox: mark the address verified at the same moment.
          before: async (data) => (data.twoFactorEnabled === true ? { data: { ...data, emailVerified: true } } : undefined),
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Emailed codes are the only second factor and they're mandatory. Turning two-factor on
        // without entering a code (enable with method "otp") or off again isn't allowed.
        if (ctx.path === "/two-factor/enable" || ctx.path === "/two-factor/disable") {
          throw new APIError("FORBIDDEN", { message: "Two-factor sign-in uses emailed codes and can't be changed." });
        }
      }),
    },
    plugins: [
      twoFactor({
        issuer: "Payroll CRM",
        otpOptions: {
          period: CODE_MINUTES,
          storeOTP: "hashed",
          allowedAttempts: 5,
          async sendOTP({ user, otp }) {
            const u = user as typeof user & { locale?: string | null };
            await sendEmail(codeEmail(u.email, u.name, otp, { locale: u.locale ?? "en", confirming: !u.twoFactorEnabled, minutes: CODE_MINUTES }));
          },
        },
      }),
      nextCookies(),
    ],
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
