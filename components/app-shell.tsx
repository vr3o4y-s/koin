import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "@/app/login/actions";
import { LivePond } from "./live-pond";
import { HomeIcon, LogoutIcon, ReceiptIcon, RepeatIcon, SettingsIcon, UsersIcon } from "./icons";
import { KoiLogo } from "./koi-logo";

export type Section = "home" | "transactions" | "subscriptions" | "groups" | "settings";

// Each page says which section it is, so the nav needs no usePathname (and no extra Suspense)
const NAV = [
  { key: "home", href: "/", label: "Overview", short: "Home", Icon: HomeIcon },
  { key: "transactions", href: "/transactions", label: "Transactions", short: "Spending", Icon: ReceiptIcon },
  { key: "subscriptions", href: "/subscriptions", label: "Subscriptions", short: "Subs", Icon: RepeatIcon },
  { key: "groups", href: "/groups", label: "Groups", short: "Groups", Icon: UsersIcon },
  { key: "settings", href: "/settings", label: "Settings", short: "Settings", Icon: SettingsIcon },
] as const;

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className={`koi-logo pixel-focus flex items-center gap-2.5 ${light ? "text-[var(--nav-text)]" : ""}`}>
      <KoiLogo />
      <span className="font-display text-sm leading-none uppercase">Koin</span>
    </Link>
  );
}

export function AppShell({
  active,
  title,
  description,
  actions,
  children,
}: {
  active: Section;
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen md:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col pond-nav text-[var(--nav-text)] shadow-[3px_0_0_0_var(--ink)] md:flex">
        <div className="px-5 pt-6">
          <Logo light />
        </div>
        <nav aria-label="Main" className="mt-8 flex flex-col gap-3 px-4">
          {NAV.map(({ key, href, label, Icon }) => {
            const on = key === active;
            return (
              <Link
                key={key}
                href={href}
                aria-current={on ? "page" : undefined}
                className={`nav-link group pixel-focus flex items-center gap-3 px-3 py-2.5 text-[15px] font-semibold ${
                  on
                    ? "pixel-box pixel-sm text-foreground"
                    : "nav-idle text-[var(--nav-text)]/85"
                }`}
              >
                <Icon
                  className={
                    on
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "opacity-80 group-hover:text-emerald-700 group-hover:opacity-100 dark:group-hover:text-emerald-400"
                  }
                />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="flex-1" />
        <div className="pixel-tile pixel-scene mx-4 h-28">
          <LivePond seed={2} />
        </div>
        <form action={logout} className="p-4">
          <button className="nav-link nav-idle group pixel-focus flex w-full items-center gap-3 px-3 py-2.5 text-[15px] font-semibold text-[var(--nav-text)]/85">
            <LogoutIcon />
            Log out
          </button>
        </form>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between pond-nav px-4 py-3 shadow-[0_3px_0_0_var(--ink)] md:hidden">
        <Logo light />
        <form action={logout}>
          <button aria-label="Log out" className="pixel-focus p-2 text-[var(--nav-text)] hover:bg-white/10">
            <LogoutIcon />
          </button>
        </form>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 pt-7 pb-28 sm:px-6 md:px-10 md:pt-10 md:pb-12">
        {(title || actions) && (
          <div className="mb-7 flex flex-wrap items-end justify-between gap-3 md:mb-9">
            <div>
              {title && <h1 className="font-display text-lg leading-relaxed uppercase md:text-2xl">{title}</h1>}
              {description && <p className="mt-2 text-sm text-zinc-500">{description}</p>}
            </div>
            {actions}
          </div>
        )}
        {children}
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 pond-nav pb-[env(safe-area-inset-bottom)] shadow-[0_-3px_0_0_var(--ink)] md:hidden"
      >
        {NAV.map(({ key, href, short, Icon }) => {
          const on = key === active;
          return (
            <Link
              key={key}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`nav-link flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${
                on ? "bg-white/10 text-amber-300" : "text-[var(--nav-text)]/85"
              }`}
            >
              <Icon />
              {short}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
