// Billing dates, date checks, names and the redirect guard.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addDaysISO, dayHeading, isISODate } from "@/lib/dates";
import { distinctNames } from "@/lib/names";
import { advanceBillingDate, daysUntil, rollForward } from "@/lib/subscriptions";
import { confirmNextPath, safeNextPath } from "@/lib/supabase/user";
import { userMessage } from "@/lib/supabase/errors";

describe("subscription billing dates", () => {
  it("keeps the billing day through short months", () => {
    assert.equal(advanceBillingDate("2026-01-31", "monthly", 31), "2026-02-28");
    assert.equal(advanceBillingDate("2026-02-28", "monthly", 31), "2026-03-31");
    assert.equal(advanceBillingDate("2028-01-31", "monthly", 31), "2028-02-29"); // leap year
  });
  it("rolls over the year", () => {
    assert.equal(advanceBillingDate("2026-12-15", "monthly"), "2027-01-15");
    assert.equal(advanceBillingDate("2026-03-01", "yearly"), "2027-03-01");
  });
  it("moves a paused subscription forward to today or later", () => {
    assert.equal(rollForward("2026-01-10", "monthly", 10, "2026-04-05"), "2026-04-10");
    assert.equal(daysUntil("2026-04-10", "2026-04-05"), 5);
  });
});

describe("dates", () => {
  it("accepts only real calendar dates", () => {
    assert.equal(isISODate("2026-02-28"), true);
    assert.equal(isISODate("2026-02-30"), false);
    assert.equal(isISODate("26-2-1"), false);
  });
  it("names days relative to today", () => {
    assert.equal(dayHeading("2026-12-08", "2026-12-08"), "Today");
    assert.equal(dayHeading(addDaysISO("2026-12-08", -1), "2026-12-08"), "Yesterday");
    assert.equal(dayHeading("2025-12-05", "2026-12-08"), "Fri, Dec 5, 2025");
  });
});

describe("names", () => {
  it("numbers people who share a name", () => {
    const names = distinctNames(["1", "2", "3"], new Map([["1", "Dee"], ["2", "dee"], ["3", null]]));
    assert.deepEqual([...names.values()], ["Dee", "dee (2)", "Member"]);
  });
});

describe("safety", () => {
  it("only redirects to the app's own pages after login", () => {
    assert.equal(safeNextPath("/join/abc-123"), "/join/abc-123");
    assert.equal(safeNextPath("//evil.example"), null);
    assert.equal(safeNextPath("/\\evil.example"), null);
    assert.equal(safeNextPath("https://evil.example"), null);
    assert.equal(safeNextPath(undefined), null);
  });
  it("sends email links on to the right page, and only on this site", () => {
    assert.equal(confirmNextPath("/reset-password"), "/reset-password");
    // From the email templates: the full return address the app gave Supabase
    assert.equal(confirmNextPath("https://koin.example.com/auth/confirm?next=/join/abc-123"), "/join/abc-123");
    assert.equal(confirmNextPath("https://koin.example.com/auth/confirm"), null);
    assert.equal(confirmNextPath("https://koin.example.com/groups"), "/groups");
    // Another site's address keeps only the path, so the redirect stays here
    assert.equal(confirmNextPath("https://evil.example/auth/confirm?next=//evil.example"), null);
    assert.equal(confirmNextPath("not a url"), null);
    assert.equal(confirmNextPath(null), null);
  });
  it("never shows database internals to people", () => {
    const quiet = { error: console.error };
    console.error = () => {};
    try {
      assert.equal(
        userMessage({ code: "42501", message: 'new row violates row-level security policy for table "splits"' }),
        "Something went wrong. Please try again.",
      );
      assert.equal(userMessage({ code: "XX000", message: "internal" }, "Try later."), "Try later.");
    } finally {
      console.error = quiet.error;
    }
    assert.equal(userMessage({ code: "42501", message: "Only the group creator can add members" }), "Only the group creator can add members");
    assert.equal(userMessage({ code: "23505", message: "duplicate key" }), "That already exists.");
  });
});
