"use client";

import { useMemo, useState } from "react";
import {
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Flame,
  Plus,
  Repeat,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { AddRecurringBillModal } from "@/components/budgets/AddRecurringBillModal";
import { BalanceConfigModal } from "@/components/dashboard/BalanceConfigModal";
import { LuxuryBadge, LuxuryCard } from "@/components/ui/LuxuryCard";
import { useToast } from "@/components/ui/ToastProvider";
import { getISTDateParts } from "@/lib/financeEngine";
import { formatINR, formatOrdinalDay } from "@/lib/format";
import { useMoneyMate } from "@/lib/MoneyMateContext";
import type { DailyDaySnapshot, InstrumentType } from "@/types/finance";

function getTileClasses(
  snap: DailyDaySnapshot,
  isToday: boolean,
  isSelected: boolean,
): string {
  const selectedRing = isSelected
    ? "ring-2 ring-burnt ring-offset-2 ring-offset-ivory-card"
    : "";

  if (isToday) {
    return `bg-burnt text-ivory-light border border-burnt-dark ${
      isSelected ? "ring-2 ring-soft-black ring-offset-2 ring-offset-ivory-card" : ""
    }`;
  }
  if (snap.status === "OVER") {
    return `bg-burnt/12 border-2 border-burnt text-soft-black ${selectedRing}`;
  }
  if (snap.status === "UNDER" || snap.status === "ON_LIMIT") {
    return `bg-soft-black text-ivory-light border border-soft-black-border ${selectedRing}`;
  }
  return `bg-ivory-light border border-ivory-border text-soft-black/75 ${selectedRing}`;
}

function getTileBadge(
  snap: DailyDaySnapshot,
  isToday: boolean,
): { label: string; className: string } {
  if (isToday) {
    return {
      label: "TODAY",
      className: "bg-soft-black text-ivory-light",
    };
  }
  if (snap.status === "OVER") {
    return {
      label: "OVER",
      className: "bg-burnt text-ivory-light",
    };
  }
  if (snap.status === "UNDER" || snap.status === "ON_LIMIT") {
    return {
      label: "OK",
      className: "bg-soft-black-card text-ivory-light border border-soft-black-border",
    };
  }
  return {
    label: "PLAN",
    className: "bg-ivory-card text-soft-black/70 border border-ivory-border",
  };
}

/**
 * 30-Day Daily Allowance Grid, IST Auto-Rollover & Recurring Bills / EMIs Command Center.
 */
export function BudgetsView() {
  const {
    state,
    dailyAllowance,
    updateConfig,
    deleteRecurringBill,
    markRecurringBillPaid,
  } = useMoneyMate();
  const { showToast } = useToast();

  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isAddBillOpen, setIsAddBillOpen] = useState(false);

  const activeSelectedDay = selectedDay ?? dailyAllowance.dayOfMonth;

  const selectedDaySnapshot = useMemo(
    () =>
      dailyAllowance.days.find((d) => d.day === activeSelectedDay) ??
      dailyAllowance.days[dailyAllowance.dayOfMonth - 1] ??
      dailyAllowance.days[0],
    [dailyAllowance.days, activeSelectedDay, dailyAllowance.dayOfMonth],
  );

  const selectedDayTransactions = useMemo(() => {
    if (!selectedDaySnapshot) return [];
    return state.transactions.filter(
      (tx) =>
        tx.type === "EXPENSE" &&
        getISTDateParts(tx.timestamp).dateKey === selectedDaySnapshot.dateKey,
    );
  }, [state.transactions, selectedDaySnapshot]);

  const disciplineStats = useMemo(() => {
    const elapsedDays = dailyAllowance.days.filter(
      (d) => d.day <= dailyAllowance.dayOfMonth,
    );
    const daysUnder = elapsedDays.filter(
      (d) => d.status === "UNDER" || d.status === "ON_LIMIT",
    ).length;
    const daysOver = elapsedDays.filter((d) => d.status === "OVER").length;

    let safeStreak = 0;
    for (let i = elapsedDays.length - 1; i >= 0; i--) {
      if (elapsedDays[i].status === "OVER") break;
      safeStreak++;
    }

    const monthlyTarget =
      dailyAllowance.dailyBaseLimit * dailyAllowance.daysInMonth;
    const burnPct =
      monthlyTarget > 0
        ? Math.min(
            100,
            Math.round((dailyAllowance.monthToDateSpent / monthlyTarget) * 100),
          )
        : 0;

    return {
      daysUnder,
      daysOver,
      safeStreak,
      monthlyTarget,
      burnPct,
    };
  }, [dailyAllowance]);

  const recurringSummary = useMemo(() => {
    const totalMonthly = state.recurringBills.reduce(
      (sum, bill) => sum + bill.amount,
      0,
    );
    const paidCount = state.recurringBills.filter(
      (b) => b.lastPaidMonthKey === dailyAllowance.currentMonthKey,
    ).length;
    const pendingTotal = state.recurringBills
      .filter((b) => b.lastPaidMonthKey !== dailyAllowance.currentMonthKey)
      .reduce((sum, b) => sum + b.amount, 0);

    return {
      totalMonthly,
      paidCount,
      pendingCount: state.recurringBills.length - paidCount,
      pendingTotal,
    };
  }, [state.recurringBills, dailyAllowance.currentMonthKey]);

  const resolveInstrumentLabel = (
    instrumentType: InstrumentType,
    instrumentId: string,
  ): string => {
    if (instrumentType === "BANK") {
      const bank = state.bankAccounts.find((b) => b.id === instrumentId);
      return bank ? `${bank.name} •• ${bank.last4}` : "Bank / UPI";
    }
    if (instrumentType === "CC") {
      const card = state.creditCards.find((c) => c.id === instrumentId);
      return card ? `${card.name} •• ${card.last4}` : "Credit Card";
    }
    const bnpl = state.bnplApps.find((a) => a.id === instrumentId);
    return bnpl ? bnpl.name : "BNPL / EMI";
  };

  const handleToggleRollover = () => {
    const nextValue = !dailyAllowance.rolloverEnabled;
    updateConfig({ rolloverEnabled: nextValue });
    showToast({
      title: nextValue
        ? "IST Auto-Rollover Enabled"
        : "IST Auto-Rollover Paused",
      description: nextValue
        ? "Unused daily budget now rolls forward automatically."
        : `Daily cap fixed at ${formatINR(dailyAllowance.dailyBaseLimit)}/day.`,
      variant: "info",
    });
  };

  const handleMarkPaid = (billId: string) => {
    const res = markRecurringBillPaid(billId, true);
    if (res.bill) {
      showToast({
        title: `Marked Paid: ${res.bill.name}`,
        description: `${formatINR(res.bill.amount)} logged for ${dailyAllowance.currentMonthKey}`,
        variant: "success",
      });
    }
  };

  const handleDeleteBill = (billId: string, name: string) => {
    deleteRecurringBill(billId);
    showToast({
      title: `Removed ${name}`,
      description: "Deleted from recurring bills schedule.",
      variant: "revert",
    });
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-ivory-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <LuxuryBadge variant="burnt">Step 8 • IST Allowance Grid</LuxuryBadge>
            <LuxuryBadge variant="black">
              Day {dailyAllowance.dayOfMonth} of {dailyAllowance.daysInMonth} •{" "}
              {dailyAllowance.currentMonthKey}
            </LuxuryBadge>
          </div>
          <h1 className="editorial-serif text-3xl font-semibold tracking-tight text-soft-black sm:text-4xl">
            30-Day Grid &amp; Recurring Bills
          </h1>
          <p className="mt-1 text-sm text-soft-black/70">
            Track daily safe-to-spend limits with automatic IST rollover and settle recurring EMIs &amp; subscriptions.
          </p>
        </div>
      </header>

      {/* Top 2-Card Allowance & Discipline Row */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Hero Card (.hero-burnt-card) */}
        <LuxuryCard
          variant="burnt"
          padding="lg"
          className="lg:col-span-7 flex flex-col justify-between"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <LuxuryBadge
                variant="outline"
                className="text-ivory-light border-ivory-light/30"
              >
                IST Daily Safe-to-Spend
              </LuxuryBadge>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={dailyAllowance.rolloverEnabled}
                  onClick={handleToggleRollover}
                  className="inline-flex items-center gap-2 rounded-full bg-soft-black/30 border border-ivory-light/25 px-3 py-1 text-[11px] font-semibold text-ivory-light transition-colors hover:bg-soft-black/45"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>
                    Auto-Rollover:{" "}
                    {dailyAllowance.rolloverEnabled ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsConfigOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-soft-black px-3 py-1 text-[11px] font-semibold text-ivory-light transition-colors hover:bg-soft-black-card"
                >
                  <SlidersHorizontal className="h-3 w-3 text-burnt" />
                  <span>Edit Daily Limit</span>
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-widest uppercase text-ivory-light/80">
                  Remaining Safe Today
                </p>
                <p
                  data-testid="grid-safe-today"
                  className="editorial-serif tabular-nums mt-1 text-4xl font-semibold text-ivory-light sm:text-5xl"
                >
                  {formatINR(dailyAllowance.todaySafeToSpend)}
                </p>
              </div>

              <div className="rounded-xl bg-soft-black/25 border border-ivory-light/20 px-3.5 py-2 text-right">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ivory-light/75">
                  Spent Today
                </p>
                <p className="font-mono tabular-nums text-base font-bold text-ivory-light">
                  {formatINR(dailyAllowance.todaySpent)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-ivory-light/20 pt-4">
            <div>
              <p className="text-[11px] text-ivory-light/80">Base Daily</p>
              <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-ivory-light sm:text-base">
                {formatINR(dailyAllowance.dailyBaseLimit)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-ivory-light/80">
                + Rollover Carry
              </p>
              <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-ivory-light sm:text-base">
                {formatINR(dailyAllowance.rolloverAccumulated, {
                  showSign: true,
                })}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-ivory-light/80">
                = Effective Today
              </p>
              <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-ivory-light sm:text-base">
                {formatINR(dailyAllowance.todayAllowance)}
              </p>
            </div>
          </div>
        </LuxuryCard>

        {/* Right Contrast Card (.black-card) */}
        <LuxuryCard
          variant="black"
          padding="lg"
          className="lg:col-span-5 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase text-burnt">
                <Flame className="h-3.5 w-3.5" />
                Budget Discipline Scorecard
              </span>
              <LuxuryBadge variant="burnt">
                {disciplineStats.safeStreak}d Streak
              </LuxuryBadge>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-soft-black-border bg-soft-black-card p-3">
                <p className="text-[10px] font-semibold uppercase text-ivory-border/70">
                  Under Limit
                </p>
                <p className="editorial-serif tabular-nums mt-1 text-2xl font-semibold text-ivory-light">
                  {disciplineStats.daysUnder}d
                </p>
              </div>
              <div className="rounded-xl border border-soft-black-border bg-soft-black-card p-3">
                <p className="text-[10px] font-semibold uppercase text-ivory-border/70">
                  Over Limit
                </p>
                <p className="editorial-serif tabular-nums mt-1 text-2xl font-semibold text-burnt">
                  {disciplineStats.daysOver}d
                </p>
              </div>
              <div className="rounded-xl border border-soft-black-border bg-soft-black-card p-3">
                <p className="text-[10px] font-semibold uppercase text-ivory-border/70">
                  Safe Streak
                </p>
                <p className="editorial-serif tabular-nums mt-1 text-2xl font-semibold text-ivory-light">
                  {disciplineStats.safeStreak}d
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2 border-t border-soft-black-border pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ivory-border/75">
                MTD Spend vs {dailyAllowance.daysInMonth}-Day Target
              </span>
              <span className="font-mono tabular-nums font-semibold text-ivory-light">
                {disciplineStats.burnPct}%
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full border border-soft-black-border bg-soft-black-card">
              <div
                className="h-full rounded-full bg-burnt transition-all duration-300"
                style={{ width: `${disciplineStats.burnPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between font-mono text-xs text-ivory-border/80">
              <span>Spent: {formatINR(dailyAllowance.monthToDateSpent)}</span>
              <span>Target: {formatINR(disciplineStats.monthlyTarget)}</span>
            </div>
          </div>
        </LuxuryCard>
      </section>

      {/* Interactive 30/31-Day Burn & Rollover Calendar Grid */}
      <LuxuryCard variant="ivory" padding="md" className="space-y-5">
        <div className="flex flex-col gap-3 border-b border-ivory-border pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
              Click Any Day To Inspect Spend &amp; Rollover
            </p>
            <h2 className="editorial-serif mt-0.5 text-2xl font-semibold text-soft-black">
              {dailyAllowance.daysInMonth}-Day Burn &amp; Rollover Grid
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-soft-black px-2.5 py-1 text-ivory-light">
              OK (Under)
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-burnt px-2.5 py-1 text-ivory-light">
              TODAY
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-burnt bg-burnt/12 px-2.5 py-1 text-burnt-dark">
              OVER
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory-border bg-ivory-light px-2.5 py-1 text-soft-black/75">
              PLAN
            </span>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-7 sm:gap-2.5">
          {dailyAllowance.days.map((snap) => {
            const isToday = snap.day === dailyAllowance.dayOfMonth;
            const isSelected = snap.day === activeSelectedDay;
            const badge = getTileBadge(snap, isToday);

            return (
              <button
                key={snap.dateKey}
                type="button"
                onClick={() => setSelectedDay(snap.day)}
                data-testid={`day-tile-${snap.day}`}
                className={`flex flex-col justify-between rounded-xl p-2.5 text-left transition-transform hover:-translate-y-0.5 ${getTileClasses(
                  snap,
                  isToday,
                  isSelected,
                )}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-85">
                    D{snap.day}
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>
                <p className="font-mono tabular-nums mt-2 truncate text-xs font-bold sm:text-sm">
                  {snap.status === "FUTURE"
                    ? formatINR(snap.dailyBudget)
                    : formatINR(snap.spent)}
                </p>
              </button>
            );
          })}
        </div>

        {/* Clickable Day Inspector Detail Strip */}
        {selectedDaySnapshot ? (
          <div
            data-testid="day-inspector"
            className="rounded-2xl border border-soft-black-border bg-soft-black p-4 sm:p-5 text-ivory-light"
          >
            <div className="flex flex-col gap-3 border-b border-soft-black-border pb-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-burnt text-ivory-light">
                  <CalendarDays className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-mono text-xs font-bold uppercase tracking-wider text-burnt">
                    DAY {selectedDaySnapshot.day} • {selectedDaySnapshot.dateKey}{" "}
                    IST
                  </p>
                  <h3 className="editorial-serif text-lg font-semibold text-ivory-light">
                    Day Inspector
                  </h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="rounded-xl bg-soft-black-card border border-soft-black-border px-3 py-1.5">
                  <span className="text-ivory-border/70">Allowance: </span>
                  <strong className="font-mono tabular-nums text-ivory-light">
                    {formatINR(selectedDaySnapshot.totalAllowance)}
                  </strong>
                  {selectedDaySnapshot.rolloverIn > 0 ? (
                    <span className="ml-1 font-mono text-[11px] text-ivory-border/70">
                      (incl. +{formatINR(selectedDaySnapshot.rolloverIn)})
                    </span>
                  ) : null}
                </div>
                <div className="rounded-xl bg-soft-black-card border border-soft-black-border px-3 py-1.5">
                  <span className="text-ivory-border/70">Spent: </span>
                  <strong className="font-mono tabular-nums text-ivory-light">
                    {formatINR(selectedDaySnapshot.spent)}
                  </strong>
                </div>
                <div className="rounded-xl bg-soft-black-card border border-soft-black-border px-3 py-1.5">
                  <span className="text-ivory-border/70">Delta: </span>
                  <strong
                    className={`font-mono tabular-nums ${
                      selectedDaySnapshot.remaining >= 0
                        ? "text-ivory-light"
                        : "text-burnt"
                    }`}
                  >
                    {selectedDaySnapshot.remaining >= 0
                      ? `+${formatINR(selectedDaySnapshot.remaining)} saved`
                      : `-${formatINR(Math.abs(selectedDaySnapshot.remaining))} over`}
                  </strong>
                </div>
              </div>
            </div>

            <div className="mt-3">
              {selectedDaySnapshot.status === "FUTURE" ? (
                <p className="text-xs text-ivory-border/75">
                  Upcoming IST calendar day. Planned base allowance:{" "}
                  {formatINR(selectedDaySnapshot.dailyBudget)}.
                </p>
              ) : selectedDayTransactions.length === 0 ? (
                <p className="text-xs text-ivory-border/75">
                  No expenses logged on {selectedDaySnapshot.dateKey}. Unused
                  budget rolled forward automatically when Auto-Rollover is ON.
                </p>
              ) : (
                <div className="divide-y divide-soft-black-border">
                  {selectedDayTransactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ivory-light">
                          {tx.merchant}
                        </p>
                        <p className="truncate text-[11px] text-ivory-border/70">
                          {tx.instrumentName} • {tx.category}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums shrink-0 font-bold text-ivory-light">
                        {formatINR(-tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </LuxuryCard>

      {/* Recurring Bills, Subscriptions & Active EMIs Section */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <LuxuryCard
          variant="black"
          padding="md"
          className="lg:col-span-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase text-burnt">
                <CalendarCheck2 className="h-3.5 w-3.5" />
                Recurring Commitments
              </span>
              <LuxuryBadge variant="burnt">
                {state.recurringBills.length} Items
              </LuxuryBadge>
            </div>
            <h2 className="editorial-serif mt-3 text-2xl font-semibold text-ivory-light">
              Bills &amp; Active EMIs
            </h2>
            <p className="mt-1 text-xs text-ivory-border/75">
              Total monthly scheduled bills, subscriptions &amp; Navi / Slice / Snapmint installments.
            </p>

            <div className="mt-5 space-y-2.5 rounded-xl border border-soft-black-border bg-soft-black-card p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ivory-border/75">Monthly Total</span>
                <span className="font-mono tabular-nums font-bold text-ivory-light">
                  {formatINR(recurringSummary.totalMonthly)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-ivory-border/75">
                  Settled ({dailyAllowance.currentMonthKey})
                </span>
                <span className="font-mono tabular-nums font-semibold text-ivory-light">
                  {recurringSummary.paidCount} of {state.recurringBills.length}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-ivory-border/75">Pending Due</span>
                <span className="font-mono tabular-nums font-bold text-burnt">
                  {formatINR(recurringSummary.pendingTotal)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsAddBillOpen(true)}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-burnt px-4 py-2.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
          >
            <Plus className="h-4 w-4" />
            <span>Add Recurring Bill / EMI</span>
          </button>
        </LuxuryCard>

        <LuxuryCard variant="ivory" padding="md" className="lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ivory-border pb-3.5">
            <div>
              <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                Monthly Schedule • IST Due Dates
              </p>
              <h3 className="editorial-serif mt-0.5 text-xl font-semibold text-soft-black">
                Subscriptions, Utilities &amp; EMIs
              </h3>
            </div>
            <LuxuryBadge variant="ivory">
              {recurringSummary.pendingCount} Pending
            </LuxuryBadge>
          </div>

          <div className="mt-3 divide-y divide-ivory-border">
            {state.recurringBills.length === 0 ? (
              <p className="py-8 text-center text-sm text-soft-black/65">
                No recurring bills added yet. Click &ldquo;Add Recurring Bill /
                EMI&rdquo; to track one.
              </p>
            ) : (
              state.recurringBills.map((bill) => {
                const isPaid =
                  bill.lastPaidMonthKey === dailyAllowance.currentMonthKey;
                const instLabel = resolveInstrumentLabel(
                  bill.instrumentType,
                  bill.instrumentId,
                );

                return (
                  <div
                    key={bill.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-soft-black">
                          {bill.name}
                        </p>
                        <span className="rounded-md border border-ivory-border bg-ivory-light px-2 py-0.5 text-[10px] font-semibold text-soft-black/80">
                          {bill.category}
                        </span>
                        {bill.autopay ? (
                          <span className="rounded-md bg-soft-black px-1.5 py-0.5 text-[10px] font-bold uppercase text-ivory-light">
                            Autopay
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-soft-black/65">
                        Due {formatOrdinalDay(bill.dueDateDay)} each month •{" "}
                        {instLabel}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                      <span className="font-mono tabular-nums text-base font-bold text-soft-black">
                        {formatINR(bill.amount)}
                      </span>

                      {isPaid ? (
                        <span className="inline-flex items-center gap-1 rounded-xl bg-soft-black px-3 py-1.5 text-[11px] font-semibold text-ivory-light">
                          <CheckCircle2 className="h-3.5 w-3.5 text-burnt" />
                          <span>Paid • {dailyAllowance.currentMonthKey}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleMarkPaid(bill.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-burnt px-3 py-1.5 text-[11px] font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Mark Paid &amp; Log</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteBill(bill.id, bill.name)}
                        aria-label={`Delete recurring bill ${bill.name}`}
                        className="rounded-xl border border-ivory-border bg-ivory-light p-1.5 text-soft-black/65 transition-colors hover:border-burnt hover:bg-burnt hover:text-ivory-light"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </LuxuryCard>
      </section>

      <BalanceConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
      />
      <AddRecurringBillModal
        isOpen={isAddBillOpen}
        onClose={() => setIsAddBillOpen(false)}
      />
    </div>
  );
}
