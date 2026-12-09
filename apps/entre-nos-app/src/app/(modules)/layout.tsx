import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { SignOutButton } from "@/components/auth/sign-out-button";

export default async function ModulesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/");
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#2d2d2d] text-[#fff8e7]">
      <header className="border-b-2 border-[#fff8e7]/20 px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link
              href="/core"
              className="text-lg font-black tracking-tight text-[#fff433]"
            >
              entre-nós
            </Link>
            <nav className="flex items-center gap-4 text-sm font-semibold">
              <Link
                href="/core"
                className="text-[#fff8e7]/80 hover:text-[#fff433] transition-colors"
              >
                Hub
              </Link>
              <Link
                href="/financeiro"
                className="text-[#fff8e7]/80 hover:text-[#fff433] transition-colors"
              >
                Financeiro
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-[#fff8e7]/70">
              {user.email}
            </span>
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 p-4 sm:p-6">
        {children}
      </main>
    </div>
  );
}
