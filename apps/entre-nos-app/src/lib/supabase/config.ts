export const AUTH_COOKIE_NAME = "sb-entre-nos-auth-token";

/** Placeholder base URL for server-side Supabase calls rewritten to GoTrue. */
export const SERVER_SUPABASE_URL = "http://supabase.internal";

export function getSupabaseAnonKey(): string {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY não está definida. Configure-a em apps/entre-nos-app/.env.local."
    );
  }
  return key;
}

export function getBrowserSupabaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return "http://localhost:3001";
}

export function getGotrueInternalUrl(): string {
  return (process.env.GOTRUE_INTERNAL_URL || "http://localhost:54321").replace(
    /\/+$/,
    ""
  );
}

export function getApiInternalUrl(): string {
  return (process.env.API_INTERNAL_URL || "http://localhost:8000").replace(
    /\/+$/,
    ""
  );
}

/**
 * Rewrites `/auth/v1/*` requests made by `@supabase/ssr` on the server
 * directly to the internal GoTrue endpoint (which serves routes at `/`).
 */
export function createServerAuthFetch(): typeof fetch {
  const authPrefix = `${SERVER_SUPABASE_URL}/auth/v1`;
  const gotrueBase = getGotrueInternalUrl();

  return (input, init) => {
    if (typeof input === "string") {
      const target = input.startsWith(authPrefix)
        ? `${gotrueBase}${input.slice(authPrefix.length)}`
        : input;
      return fetch(target, init);
    }

    if (input instanceof URL) {
      const raw = input.toString();
      const target = raw.startsWith(authPrefix)
        ? `${gotrueBase}${raw.slice(authPrefix.length)}`
        : raw;
      return fetch(target, init);
    }

    if (input.url.startsWith(authPrefix)) {
      const target = `${gotrueBase}${input.url.slice(authPrefix.length)}`;
      return fetch(new Request(target, input), init);
    }

    return fetch(input, init);
  };
}

/** Validates post-login redirect targets to prevent open redirects. */
export function getSafeNextPath(
  rawNext: string | null | undefined,
  fallback = "/core"
): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return fallback;
  }
  if (rawNext === "/") {
    return fallback;
  }
  return rawNext;
}
