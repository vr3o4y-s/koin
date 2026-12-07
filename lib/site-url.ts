import { headers } from "next/headers";

const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * The app's public address (no trailing slash), for links that are opened outside the app:
 * email confirmation links and group invite links.
 *
 * 1. SITE_URL, if set (e.g. https://koin.example.com). Set it on Vercel once you have a custom domain.
 * 2. On Vercel's production deployment: the project's production domain (Vercel provides it).
 * 3. Otherwise the address this request came in on (local development, preview deployments).
 */
export async function siteUrl(): Promise<string> {
  // Read the request first: environment variables are then read at request time, not baked in at build
  const h = await headers();

  const configured = process.env.SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  const production = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined;
  if (production) return `https://${production}`;

  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return "http://localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (LOCAL.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}
