import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Pages anyone can open without being logged in (/join: invite links show a read-only preview)
const PUBLIC_PATHS = ["/login", "/signup", "/forgot-password", "/auth", "/join"];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    }
  );

  // Refreshes the session if needed. Don't put code between createServerClient and this call.
  const { data } = await supabase.auth.getClaims();
  // Guest (anonymous) accounts aren't supported: end any old guest session, so the person is
  // treated as logged out and nothing more is saved under it
  const isGuest = data?.claims?.is_anonymous === true;
  if (isGuest) await supabase.auth.signOut();
  const isLoggedIn = !!data?.claims && !isGuest;

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + "/"));

  if (!isLoggedIn && !isPublic) {
    return redirectKeepingCookies(request, response, "/login");
  }
  if (isLoggedIn && (path === "/login" || path === "/signup" || path === "/forgot-password")) {
    return redirectKeepingCookies(request, response, "/");
  }

  return response;
}

// A redirect must carry over any refreshed auth cookies, or the user gets logged out
function redirectKeepingCookies(request: NextRequest, from: NextResponse, to: string) {
  const url = request.nextUrl.clone();
  url.pathname = to;
  url.search = "";
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}
