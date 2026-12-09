"use client";

import "./style.css";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getSafeNextPath } from "@/lib/supabase/config";

function mapAuthError(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("invalid login credentials")) {
    return "Email ou senha incorretos.";
  }
  if (normalized.includes("email not confirmed")) {
    return "Email ainda não confirmado.";
  }
  if (normalized.includes("too many requests")) {
    return "Muitas tentativas. Aguarde alguns instantes.";
  }
  return "Não foi possível entrar. Verifique sua conexão e tente novamente.";
}

export default function Home() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Preencha email e senha para continuar.");
      return;
    }

    setIsLoading(true);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (authError) {
        setError(mapAuthError(authError.message));
        return;
      }

      const nextParam = new URLSearchParams(window.location.search).get("next");
      router.replace(getSafeNextPath(nextParam));
      router.refresh();
    } catch {
      setError("Erro inesperado ao conectar ao servidor de autenticação.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="corpo">
      <div className="container">
        <div className="form_area">
          <p className="title">ENTRAR</p>
          <form onSubmit={handleSubmit} noValidate>
            <div className="form_group">
              <label className="sub_title" htmlFor="email">
                Email
              </label>
              <input
                placeholder="Seu email"
                id="email"
                name="email"
                autoComplete="email"
                className="form_style"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
                required
              />
            </div>
            <div className="form_group">
              <label className="sub_title" htmlFor="password">
                Senha
              </label>
              <input
                placeholder="Sua senha"
                id="password"
                name="password"
                autoComplete="current-password"
                className="form_style"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
                required
              />
            </div>
            {error ? (
              <p className="form_error" role="alert">
                {error}
              </p>
            ) : null}
            <div>
              <button className="btn" type="submit" disabled={isLoading}>
                {isLoading ? "ENTRANDO..." : "ENTRAR"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
