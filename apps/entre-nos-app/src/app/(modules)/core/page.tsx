import Link from "next/link";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { getApiInternalUrl } from "@/lib/supabase/config";

interface ApiProfile {
  user_id: string;
  nome: string;
  apelido: string;
  email: string | null;
  role: string;
}

async function fetchApiProfile(): Promise<{
  profile: ApiProfile | null;
  status: string;
}> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return { profile: null, status: "Sem token de sessão" };
  }

  try {
    const response = await fetch(`${getApiInternalUrl()}/me`, {
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      return {
        profile: null,
        status:
          response.status === 404
            ? "Usuário autenticado, mas ainda sem registro em nucleo.pessoa"
            : `API respondeu HTTP ${response.status}`,
      };
    }

    const profile = (await response.json()) as ApiProfile;
    return { profile, status: "Conectado à API" };
  } catch {
    return { profile: null, status: "API FastAPI indisponível no momento" };
  }
}

export default async function Core() {
  const user = await getAuthenticatedUser();
  const { profile, status } = await fetchApiProfile();

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border-2 border-[#fff8e7] bg-[#2d2d2d] p-6 shadow-[3px_4px_0px_1px_#fff8e7]">
        <h1 className="text-2xl font-black text-[#fff8e7]">
          Olá{profile ? `, ${profile.apelido}` : ""}!
        </h1>
        <p className="mt-1 text-sm text-[#fff8e7]/75">
          Sessão ativa como <span className="font-semibold">{user?.email}</span>
        </p>
        <p className="mt-2 text-xs text-[#fff433]">{status}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/financeiro"
          className="rounded-xl border-2 border-[#fff433] bg-[#2d2d2d] p-5 shadow-[3px_4px_0px_1px_#fff433] transition-transform hover:-translate-y-0.5"
        >
          <h2 className="text-lg font-extrabold text-[#fff433]">Financeiro</h2>
          <p className="mt-1 text-sm text-[#fff8e7]/80">
            Despesas, entradas, reservas e importação de faturas.
          </p>
        </Link>
      </div>
    </section>
  );
}
