"use client";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ lang, label }: { lang: string; label: string }) {
  const router = useRouter();
  return (
    <button
      className="w-full text-left text-slate-700"
      onClick={async () => {
        await authClient.signOut();
        router.push(`/${lang}/sign-in`);
      }}
    >
      {label}
    </button>
  );
}
