import { NextResponse, type NextRequest } from "next/server";

const LOCALES = ["en", "fr"] as const;

function preferredLocale(request: NextRequest): (typeof LOCALES)[number] {
  const saved = request.cookies.get("lang")?.value;
  if (saved === "fr" || saved === "en") return saved;
  const accept = request.headers.get("accept-language") ?? "";
  return /^\s*fr\b/i.test(accept) ? "fr" : "en";
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasLocale = LOCALES.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (hasLocale) return;
  request.nextUrl.pathname = `/${preferredLocale(request)}${pathname}`;
  return NextResponse.redirect(request.nextUrl);
}

export const config = {
  // Skip API routes, Next internals and files with an extension.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
