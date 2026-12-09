import { createBrowserClient } from "@supabase/ssr";
import {
  AUTH_COOKIE_NAME,
  getBrowserSupabaseUrl,
  getSupabaseAnonKey,
} from "./config";

/** Creates a cookie-backed Supabase browser client for GoTrue auth. */
export function createClient() {
  return createBrowserClient(getBrowserSupabaseUrl(), getSupabaseAnonKey(), {
    cookieOptions: {
      name: AUTH_COOKIE_NAME,
    },
  });
}
