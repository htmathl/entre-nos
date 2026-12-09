import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import {
  AUTH_COOKIE_NAME,
  SERVER_SUPABASE_URL,
  createServerAuthFetch,
  getSupabaseAnonKey,
} from "./config";

/** Creates a per-request Supabase server client backed by Next.js cookies. */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(SERVER_SUPABASE_URL, getSupabaseAnonKey(), {
    cookieOptions: {
      name: AUTH_COOKIE_NAME,
    },
    global: {
      fetch: createServerAuthFetch(),
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies; proxy.ts handles refreshes.
        }
      },
    },
  });
}

/** Validates the current user against GoTrue once per request. */
export const getAuthenticatedUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  return user;
});
