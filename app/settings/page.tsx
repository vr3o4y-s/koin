import { Suspense } from "react";
import { PasswordForm } from "@/components/account-forms";
import { AppShell } from "@/components/app-shell";
import { CategoryManager, ProfileForm } from "@/components/settings-forms";
import { Card, PageSkeleton, ui } from "@/components/ui";
import { DEFAULT_KHR_PER_USD, isCurrency } from "@/lib/currency";
import { LOAD_FAILED, userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";

async function SettingsContent() {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  const [{ data: auth }, profileRes, categoriesRes] = await Promise.all([
    supabase.auth.getUser(), // email + pending email change for the Account card
    // avatar_emoji comes from 11_budgets_avatars_live.sql; fall back to the basic columns until it's run
    supabase
      .from("profiles")
      .select("name, default_currency, khr_per_usd, avatar_emoji")
      .eq("id", userId ?? "")
      .maybeSingle()
      .then((res) =>
        res.error?.code === "42703"
          ? supabase.from("profiles").select("name, default_currency, khr_per_usd").eq("id", userId ?? "").maybeSingle()
          : res,
      ),
    // monthly_budget_usd comes from 11_budgets_avatars_live.sql; fall back until it's run
    supabase
      .from("categories")
      .select("id, name, icon, monthly_budget_usd")
      .order("name")
      .then((res) => (res.error?.code === "42703" ? supabase.from("categories").select("id, name, icon").order("name") : res)),
  ]);
  const error = profileRes.error ?? categoriesRes.error;
  if (error) return <p className={ui.error}>{userMessage(error, LOAD_FAILED)}</p>;

  const p = profileRes.data;
  const user = auth.user;
  return (
    <div className="max-w-3xl space-y-4 md:space-y-6">
      <section id="account" className={`${ui.card} scroll-mt-24`}>
        <h2 className="font-display text-xs leading-relaxed uppercase">Account</h2>
        <div className="mt-3 space-y-4">
          <p className="text-sm text-zinc-500">
            Logged in as <strong className="text-foreground">{user?.email}</strong>
          </p>
          <PasswordForm />
        </div>
      </section>

      <Card title="Profile & currency" hint="Your avatar, name and how amounts are entered by default">
        <ProfileForm
          userId={userId ?? ""}
          name={p?.name ?? ""}
          avatarEmoji={(p as { avatar_emoji?: string | null } | null)?.avatar_emoji ?? null}
          defaultCurrency={isCurrency(p?.default_currency) ? p.default_currency : "USD"}
          khrPerUsd={Number(p?.khr_per_usd) || DEFAULT_KHR_PER_USD}
        />
      </Card>
      <div id="categories" className="scroll-mt-24" />
      <Card title="Categories" hint="An emoji, a name and an optional monthly budget (USD) for each">
        <CategoryManager categories={categoriesRes.data ?? []} />
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell active="settings" title="Settings">
      <Suspense fallback={<PageSkeleton />}>
        <SettingsContent />
      </Suspense>
    </AppShell>
  );
}
