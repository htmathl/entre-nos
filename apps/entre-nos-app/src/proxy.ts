import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Executa em todas as rotas de página, ignorando:
     * - proxies de API/Auth (/api, /auth/v1)
     * - assets internos do Next (_next/static, _next/image)
     * - arquivos de PWA e mídia estática
     */
    "/((?!api(?:/|$)|auth/v1(?:/|$)|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|sw\\.js(?:\\.map)?|swe-worker|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
