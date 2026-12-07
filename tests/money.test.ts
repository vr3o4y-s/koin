// Currency, bill splitting and settle-up: the money maths everything else relies on.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { myDebts, myNet, describeNet } from "@/lib/balances";
import { formatMoney, fromUsd, parseAmount, roundTo, toUsd } from "@/lib/currency";
import { netBalances, settleUp, settlementPlan, type SplitWithShares } from "@/lib/settle";
import { computeShares, equalShares, weightedShares } from "@/lib/split";

const sum = (xs: { amount: number }[]) => roundTo(xs.reduce((s, x) => s + x.amount, 0), 2);

describe("currency", () => {
  it("parses typed amounts", () => {
    assert.equal(parseAmount("12.50", "USD"), 12.5);
    assert.equal(parseAmount("1,000", "USD"), 1000);
    assert.equal(parseAmount("40 000", "KHR"), 40000);
  });
  it("rejects amounts that aren't valid for the currency", () => {
    assert.equal(parseAmount("12.505", "USD"), null); // more than cents
    assert.equal(parseAmount("100.5", "KHR"), null); // riel has no decimals
    assert.equal(parseAmount("0", "USD"), null);
    assert.equal(parseAmount("-5", "USD"), null);
    assert.equal(parseAmount("abc", "USD"), null);
  });
  it("converts riel and dollars", () => {
    assert.equal(toUsd(41000, "KHR", 4100), 10);
    assert.equal(toUsd(9.999, "USD", 4100), 10);
    assert.equal(fromUsd(2.5, "KHR", 4000), 10000);
    assert.throws(() => toUsd(100, "KHR", 0));
  });
  it("formats both currencies", () => {
    assert.equal(formatMoney(1234.5, "USD"), "$1,234.50");
    assert.equal(formatMoney(40000, "KHR"), "40,000 ៛");
  });
});

describe("splitting a bill", () => {
  it("splits equally to the cent, extra cents to the first people", () => {
    const shares = equalShares(10, ["a", "b", "c"], "USD");
    assert.deepEqual(shares.map((s) => s.amount), [3.34, 3.33, 3.33]);
    assert.equal(sum(shares), 10);
  });
  it("splits riel in 100s when the total allows", () => {
    assert.deepEqual(equalShares(10000, ["a", "b", "c"], "KHR").map((s) => s.amount), [3400, 3300, 3300]);
    assert.deepEqual(equalShares(1001, ["a", "b"], "KHR").map((s) => s.amount), [501, 500]);
  });
  it("splits by weight and still adds up exactly", () => {
    const shares = weightedShares(100, [{ userId: "a", weight: 1 }, { userId: "b", weight: 2 }], "USD");
    assert.deepEqual(shares.map((s) => s.amount), [33.33, 66.67]);
    assert.equal(sum(shares), 100);
  });
  it("checks exact amounts add up to the total", () => {
    const people = ["a", "b"];
    const short = computeShares(50, "USD", "exact", people, new Map([["a", 20], ["b", 20]]));
    assert.equal(short.ok, false);
    assert.match(!short.ok ? short.error : "", /\$10\.00 still to assign/);
    const exact = computeShares(50, "USD", "exact", people, new Map([["a", 20], ["b", 30]]));
    assert.equal(exact.ok, true);
  });
  it("checks percentages add up to 100", () => {
    const res = computeShares(80, "USD", "percent", ["a", "b"], new Map([["a", 50], ["b", 40]]));
    assert.equal(res.ok, false);
    const ok = computeShares(80, "USD", "percent", ["a", "b"], new Map([["a", 75], ["b", 25]]));
    assert.deepEqual(ok.ok && ok.shares.map((s) => s.amount), [60, 20]);
  });
  it("needs at least one person", () => {
    assert.equal(computeShares(10, "USD", "equal", [], new Map()).ok, false);
  });
});

/** A bill paid by `payer`, everyone else owing their share */
const bill = (payer: string, currency: "USD" | "KHR", shares: Record<string, number>): SplitWithShares => ({
  paid_by: payer,
  currency,
  shares: Object.entries(shares).map(([user_id, share_amount]) => ({ user_id, share_amount, is_settled: user_id === payer })),
});

describe("settling up", () => {
  it("nets what people owe each other", () => {
    const nets = netBalances([bill("a", "USD", { a: 10, b: 10, c: 10 })]).get("USD")!;
    assert.equal(nets.get("a"), 20);
    assert.equal(nets.get("b"), -10);
    assert.equal(nets.get("c"), -10);
  });
  it("ignores shares that are already settled", () => {
    const s = bill("a", "USD", { a: 10, b: 10 });
    s.shares[1].is_settled = true;
    assert.equal(netBalances([s]).get("USD")!.get("b") ?? 0, 0);
  });
  it("clears every balance in at most (people - 1) payments", () => {
    const nets = new Map([["a", 30], ["b", -10], ["c", -15], ["d", -5]]);
    const plan = settleUp(nets, "USD");
    assert.ok(plan.length <= 3);
    const after = new Map(nets);
    for (const p of plan) {
      after.set(p.from, after.get(p.from)! + p.amount);
      after.set(p.to, after.get(p.to)! - p.amount);
    }
    for (const v of after.values()) assert.ok(Math.abs(v) < 0.005);
  });
  it("cancels out debts between the same two people", () => {
    const plan = settlementPlan([bill("a", "USD", { a: 20, b: 20 }), bill("b", "USD", { a: 5, b: 5 })]);
    assert.deepEqual(plan, [{ from: "b", to: "a", amount: 15, currency: "USD" }]);
  });
  it("keeps each currency separate", () => {
    const plan = settlementPlan([bill("a", "USD", { a: 5, b: 5 }), bill("b", "KHR", { a: 4000, b: 4000 })]);
    assert.equal(plan.length, 2);
    assert.deepEqual(plan.map((p) => p.currency).sort(), ["KHR", "USD"]);
  });
});

describe("my balances across groups", () => {
  const groups = [
    { id: "g1", name: "Trip", splits: [bill("me", "USD", { me: 10, dara: 10 })] },
    { id: "g2", name: "Home", splits: [bill("sok", "USD", { me: 25, sok: 25 })] },
  ];
  it("sums what I'm owed and what I owe", () => {
    const all = groups.flatMap((g) => g.splits);
    assert.deepEqual(myNet(all, "me"), [{ currency: "USD", amount: -15 }]);
    assert.equal(describeNet([]), "All settled up");
    assert.equal(describeNet([{ currency: "USD", amount: -15 }]), "you owe $15.00");
  });
  it("lists what I owe before what I'm owed", () => {
    const debts = myDebts(groups, "me");
    assert.deepEqual(
      debts.map((d) => [d.direction, d.other, d.amount]),
      [["owe", "sok", 25], ["owed", "dara", 10]],
    );
  });
});
