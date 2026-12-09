import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import {
  AUTH_COOKIE_NAME,
  SERVER_SUPABASE_URL,
  createServerAuthFetch,
  getSafeNextPath,
  getSupabaseAnonKey,
} from "./config";

function buildExternalUrl(request: NextRequest, pathname: string): URL {
  const forwardedHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const forwardedProto = request.headers.get("x-forwarded-proto");

  if (forwardedHost) {
    const proto =
      forwardedProto ??
      (forwardedHost.includes(".ts.net")
        ? "https"
        : request.nextUrl.protocol.replace(":", "") || "http");
    return new URL(pathname, `${proto}://${forwardedHost}`);
  }

  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  return url;
}

function redirectWithCookies(
  target: URL,
  sourceResponse: NextResponse
): NextResponse {
  const redirectResponse = NextResponse.redirect(target);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

/** Refreshes the GoTrue session cookie and enforces route authentication. */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    SERVER_SUPABASE_URL,
    getSupabaseAnonKey(),
    {
      cookieOptions: {
        name: AUTH_COOKIE_NAME,
      },
      global: {
        fetch: createServerAuthFetch(),
      },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
          Object.entries(headers).forEach(([key, value]) => {
            response.headers.set(key, value);
          });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  if (!user && pathname !== "/") {
    const loginUrl = buildExternalUrl(request, "/");
    if (pathname !== "/core") {
      loginUrl.searchParams.set("next", `${pathname}${search}`);
    }
    return redirectWithCookies(loginUrl, response);
  }

  if (user && pathname === "/") {
    const nextPath = getSafeNextPath(request.nextUrl.searchParams.get("next"));
    return redirectWithCookies(buildExternalUrl(request, nextPath), response);
  }

  return response;
}
