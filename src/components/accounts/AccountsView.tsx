"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  CreditCard as CreditCardIcon,
  Flame,
  Landmark,
  Layers,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  EditInstrumentModal,
  type InstrumentEditTarget,
} from "@/components/accounts/EditInstrumentModal";
import { AddEntryModal } from "@/components/transactions/AddEntryModal";
import { LuxuryBadge, LuxuryCard } from "@/components/ui/LuxuryCard";
import { useToast } from "@/components/ui/ToastProvider";
import { computeUtilization, getISTDateParts } from "@/lib/financeEngine";
import { formatINR, formatOrdinalDay } from "@/lib/format";
import { useMoneyMate } from "@/lib/MoneyMateContext";
import type { BnplApp } from "@/types/finance";

function getDaysUntilDueIST(
  dueDateDay: number,
  todayDay: number,
  daysInMonth: number,
): number {
  if (dueDateDay >= todayDay) {
    return dueDateDay - todayDay;
  }
  return daysInMonth - todayDay + dueDateDay;
}

function formatDueCountdown(daysLeft: number, dueDateDay: number): string {
  const ordinal = formatOrdinalDay(dueDateDay);
  if (daysLeft === 0) return `Due today (${ordinal})`;
  if (daysLeft === 1) return `Due tomorrow (${ordinal})`;
  return `Due in ${daysLeft}d (${ordinal})`;
}

function getUtilizationMeta(pct: number): {
  label: string;
  badgeClass: string;
  barClass: string;
} {
  if (pct > 60) {
    return {
      label: `High • ${pct}%`,
      badgeClass: "bg-burnt text-ivory-light border border-burnt-dark/30",
      barClass: "bg-burnt-dark",
    };
  }
  if (pct >= 30) {
    return {
      label: `Watch • ${pct}%`,
      badgeClass: "bg-burnt/15 text-burnt-dark border border-burnt/35",
      barClass: "bg-burnt",
    };
  }
  return {
    label: `Healthy • ${pct}%`,
    badgeClass: "bg-ivory-light text-soft-black border border-ivory-border",
    barClass: "bg-soft-black",
  };
}

function DeleteInstrumentControl({
  itemKey,
  label,
  confirmDeleteKey,
  onArm,
  onCancel,
  onConfirm,
}: {
  itemKey: string;
  label: string;
  confirmDeleteKey: string | null;
  onArm: (key: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (confirmDeleteKey === itemKey) {
    return (
      <div className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-lg bg-burnt px-2.5 py-1.5 text-[11px] font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
        >
          Confirm
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-ivory-border bg-ivory-light px-2 py-1.5 text-[11px] font-semibold text-soft-black"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onArm(itemKey)}
      aria-label={`Delete ${label}`}
      title={`Delete ${label}`}
      className="inline-flex items-center justify-center rounded-lg border border-ivory-border bg-ivory-light p-1.5 text-soft-black/70 transition-colors hover:border-burnt hover:bg-burnt hover:text-ivory-light"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}

/**
 * Accounts, Credit Cards & BNPL/EMI Command Center (Navi, Slice, LazyPay, Snapmint).
 */
export function AccountsView() {
  const {
    state,
    isHydrated,
    liquidBankBalance,
    bankBalancesById,
    addTransaction,
    deleteBankAccount,
    deleteCreditCard,
    deleteBnplApp,
  } = useMoneyMate();
  const { showToast } = useToast();

  const [editTarget, setEditTarget] = useState<InstrumentEditTarget | null>(null);
  const [repayInstrumentId, setRepayInstrumentId] = useState<string | null>(
    null,
  );
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const istParts = useMemo(
    () =>
      getISTDateParts(
        isHydrated
          ? state.lastSyncedAt ?? "2026-11-29T12:00:00+05:30"
          : "2026-11-29T12:00:00+05:30",
      ),
    [isHydrated, state.lastSyncedAt],
  );

  const ccTotals = useMemo(() => {
    const used = state.creditCards.reduce((sum, c) => sum + c.used, 0);
    const limit = state.creditCards.reduce((sum, c) => sum + c.limit, 0);
    return computeUtilization(limit, used);
  }, [state.creditCards]);

  const bnplTotals = useMemo(() => {
    const used = state.bnplApps.reduce((sum, a) => sum + a.used, 0);
    const limit = state.bnplApps.reduce((sum, a) => sum + a.limit, 0);
    const activeEmiCount = state.bnplApps.filter(
      (a) => (a.activeEmiMonthly ?? 0) > 0 || a.used > 0,
    ).length;
    const totalMonthlyEmi = state.bnplApps.reduce(
      (sum, a) => sum + (a.activeEmiMonthly ?? 0),
      0,
    );
    return {
      ...computeUtilization(limit, used),
      activeEmiCount,
      totalMonthlyEmi,
    };
  }, [state.bnplApps]);

  const primaryBank =
    state.bankAccounts.find((b) => b.isPrimary) ?? state.bankAccounts[0];

  const handleTestBnplSpend = (app: BnplApp) => {
    const created = addTransaction({
      type: "EXPENSE",
      merchant: `${app.provider} Quick Test`,
      amount: 250,
      feeOrTaxAmount: 15,
      feeLabel: `${app.provider} Fee & GST`,
      category: "EMI & BNPL",
      instrumentType: "BNPL",
      instrumentId: app.id,
      instrumentName: app.name,
      autoCaptured: true,
    });

    showToast({
      title: `${app.provider} +${formatINR(created.amount)} Used`,
      description: `Added to ${app.name} without deducting liquid bank cash.`,
      variant: "success",
    });
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-ivory-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <LuxuryBadge variant="burnt">Instruments &amp; Credit Lines</LuxuryBadge>
            <LuxuryBadge variant="black">
              {state.bankAccounts.length} Banks • {state.creditCards.length} Cards •{" "}
              {state.bnplApps.length} BNPL
            </LuxuryBadge>
          </div>
          <h1 className="editorial-serif text-3xl font-semibold tracking-tight text-soft-black sm:text-4xl">
            Accounts, Cards &amp; BNPL
          </h1>
          <p className="mt-1 text-sm text-soft-black/70">
            Manage HDFC &amp; SBI liquid accounts, credit card utilization, and Navi, LazyPay, Slice &amp; Snapmint EMI lines.
          </p>
        </div>
      </header>

      {/* Top 3-Card Summary Strip */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <LuxuryCard variant="burnt" padding="md">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase text-ivory-light/85">
              <Wallet className="h-3.5 w-3.5" />
              Total Liquid Cash
            </span>
            <span className="font-mono text-[11px] text-ivory-light/80">
              {state.bankAccounts.length} Banks
            </span>
          </div>
          <p className="editorial-serif tabular-nums mt-3 text-3xl font-semibold text-ivory-light">
            {formatINR(liquidBankBalance)}
          </p>
          <p className="mt-2 text-xs text-ivory-light/80 truncate">
            {primaryBank?.upiId
              ? `Primary UPI: ${primaryBank.upiId}`
              : primaryBank
                ? `${primaryBank.name} •• ${primaryBank.last4}`
                : "No primary bank linked yet"}
          </p>
        </LuxuryCard>

        <LuxuryCard variant="black" padding="md">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase text-ivory-border/80">
              <CreditCardIcon className="h-3.5 w-3.5 text-burnt" />
              Total Credit Card Due
            </span>
            <span className="font-mono text-[11px] text-burnt font-semibold">
              {ccTotals.utilizationPct}% Util
            </span>
          </div>
          <p className="editorial-serif tabular-nums mt-3 text-3xl font-semibold text-ivory-light">
            {formatINR(ccTotals.used)}
          </p>
          <p className="mt-2 font-mono text-xs text-ivory-border/75">
            Limit {formatINR(ccTotals.limit)} • Avail {formatINR(ccTotals.available)}
          </p>
        </LuxuryCard>

        <LuxuryCard variant="ivory" padding="md">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase text-soft-black/65">
              <Layers className="h-3.5 w-3.5 text-burnt" />
              Total BNPL &amp; EMI Used
            </span>
            <LuxuryBadge variant="black">
              {bnplTotals.activeEmiCount} Active
            </LuxuryBadge>
          </div>
          <p className="editorial-serif tabular-nums mt-3 text-3xl font-semibold text-soft-black">
            {formatINR(bnplTotals.used)}
          </p>
          <p className="mt-2 font-mono text-xs text-soft-black/70">
            Avail {formatINR(bnplTotals.available)} • EMI {formatINR(bnplTotals.totalMonthlyEmi)}/mo
          </p>
        </LuxuryCard>
      </section>

      {/* Section 1: Liquid Bank & UPI Accounts */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
              Section 1 • Auto-Minus Enabled
            </p>
            <h2 className="editorial-serif text-2xl font-semibold text-soft-black">
              Liquid Bank &amp; UPI Accounts
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setEditTarget({ kind: "BANK" })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-soft-black px-3.5 py-2 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Bank Account</span>
          </button>
        </div>

        {state.bankAccounts.length === 0 ? (
          <LuxuryCard variant="ivory" padding="md">
            <p className="text-sm font-medium text-soft-black/75">
              No bank accounts added yet. Click{" "}
              <strong className="text-soft-black">+ Add Bank Account</strong>{" "}
              above to track your real HDFC, SBI, or UPI liquid balance.
            </p>
          </LuxuryCard>
        ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {state.bankAccounts.map((bank) => {
            const liveBal =
              bankBalancesById[bank.id] ?? bank.openingBalance;
            return (
              <LuxuryCard key={bank.id} variant="ivory" padding="md">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-soft-black text-ivory-light">
                        <Landmark className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-soft-black">
                          {bank.name} •• {bank.last4}
                        </p>
                        {bank.upiId ? (
                          <p className="font-mono text-[11px] text-soft-black/65">
                            {bank.upiId}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {bank.isPrimary ? (
                      <LuxuryBadge variant="burnt">Primary</LuxuryBadge>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setEditTarget({ kind: "BANK", item: bank })}
                      className="inline-flex items-center gap-1 rounded-lg border border-ivory-border bg-ivory-light px-2.5 py-1.5 text-[11px] font-semibold text-soft-black transition-colors hover:border-burnt hover:text-burnt-dark"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                    <DeleteInstrumentControl
                      itemKey={`BANK:${bank.id}`}
                      label={`${bank.name} •• ${bank.last4}`}
                      confirmDeleteKey={confirmDeleteKey}
                      onArm={setConfirmDeleteKey}
                      onCancel={() => setConfirmDeleteKey(null)}
                      onConfirm={() => {
                        deleteBankAccount(bank.id);
                        setConfirmDeleteKey(null);
                        showToast({
                          title: `Deleted ${bank.name}`,
                          description: "Removed bank account from ledger.",
                          variant: "revert",
                        });
                      }}
                    />
                  </div>
                </div>

                <div className="mt-5 flex items-end justify-between border-t border-ivory-border pt-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-soft-black/60">
                      Live Auto-Synced Balance
                    </p>
                    <p className="editorial-serif tabular-nums mt-0.5 text-3xl font-semibold text-soft-black">
                      {formatINR(liveBal)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-soft-black/60">Opening</p>
                    <p className="font-mono tabular-nums text-sm font-semibold text-soft-black/85">
                      {formatINR(bank.openingBalance)}
                    </p>
                  </div>
                </div>
              </LuxuryCard>
            );
          })}
        </div>
        )}
      </section>

      {/* Section 2: Credit Cards */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
              Section 2 • Limits &amp; Utilization
            </p>
            <h2 className="editorial-serif text-2xl font-semibold text-soft-black">
              Credit Cards
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setEditTarget({ kind: "CC" })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-soft-black px-3.5 py-2 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Credit Card</span>
          </button>
        </div>

        {state.creditCards.length === 0 ? (
          <LuxuryCard variant="ivory" padding="md">
            <p className="text-sm font-medium text-soft-black/75">
              No credit cards added yet. Click{" "}
              <strong className="text-soft-black">+ Add Credit Card</strong>{" "}
              above to track limits, utilization % &amp; due dates.
            </p>
          </LuxuryCard>
        ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {state.creditCards.map((card) => {
            const util = computeUtilization(card.limit, card.used);
            const utilMeta = getUtilizationMeta(util.utilizationPct);
            const daysLeft = getDaysUntilDueIST(
              card.dueDateDay,
              istParts.day,
              istParts.daysInMonth,
            );

            return (
              <LuxuryCard key={card.id} variant="ivory" padding="md">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-soft-black">
                      {card.name} •• {card.last4}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-soft-black/65">
                      <CalendarClock className="h-3.5 w-3.5 text-burnt" />
                      <span>
                        {formatDueCountdown(daysLeft, card.dueDateDay)} • Cycle{" "}
                        {formatOrdinalDay(card.billingCycleDay)}
                      </span>
                    </p>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${utilMeta.badgeClass}`}
                  >
                    {utilMeta.label}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-ivory-border bg-ivory-light p-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-soft-black/60">
                      Unbilled Used
                    </p>
                    <p className="font-mono tabular-nums mt-0.5 text-sm font-bold text-soft-black">
                      {formatINR(util.used)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-soft-black/60">
                      Total Limit
                    </p>
                    <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-soft-black/85">
                      {formatINR(util.limit)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-soft-black/60">
                      Available
                    </p>
                    <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-burnt-dark">
                      {formatINR(util.available)}
                    </p>
                  </div>
                </div>

                {/* Utilization Bar */}
                <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full border border-ivory-border bg-ivory-light">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${utilMeta.barClass}`}
                    style={{ width: `${util.utilizationPct}%` }}
                  />
                </div>

                {(card.nextBillDueAmount ?? 0) > 0 ? (
                  <div
                    data-testid={`cc-next-bill-due-${card.id}`}
                    className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-soft-black px-3 py-2 text-ivory-light"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ivory-border/80">
                      <CalendarClock className="h-3.5 w-3.5 text-burnt" />
                      <span>Next Bill Due</span>
                    </span>
                    <span className="font-mono tabular-nums text-xs font-bold text-ivory-light">
                      {formatINR(card.nextBillDueAmount ?? 0)} •{" "}
                      {formatOrdinalDay(card.dueDateDay)}
                    </span>
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                  <DeleteInstrumentControl
                    itemKey={`CC:${card.id}`}
                    label={`${card.name} •• ${card.last4}`}
                    confirmDeleteKey={confirmDeleteKey}
                    onArm={setConfirmDeleteKey}
                    onCancel={() => setConfirmDeleteKey(null)}
                    onConfirm={() => {
                      deleteCreditCard(card.id);
                      setConfirmDeleteKey(null);
                      showToast({
                        title: `Deleted ${card.name}`,
                        description: "Removed credit card from ledger.",
                        variant: "revert",
                      });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setEditTarget({ kind: "CC", item: card })}
                    className="inline-flex items-center gap-1 rounded-xl border border-ivory-border bg-ivory-light px-3 py-1.5 text-xs font-semibold text-soft-black transition-colors hover:border-soft-black/40"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRepayInstrumentId(card.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-burnt px-3.5 py-1.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
                  >
                    <CreditCardIcon className="h-3.5 w-3.5" />
                    <span>Pay Bill</span>
                  </button>
                </div>
              </LuxuryCard>
            );
          })}
        </div>
        )}
      </section>

      {/* Section 3: BNPL, Credit Lines & EMI Apps */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
              Section 3 • Navi, LazyPay, Slice, Snapmint &amp; Paytm Postpaid
            </p>
            <h2 className="editorial-serif text-2xl font-semibold text-soft-black">
              BNPL, Credit Lines &amp; EMI Apps
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setEditTarget({ kind: "BNPL" })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-soft-black px-3.5 py-2 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add BNPL / EMI App</span>
          </button>
        </div>

        {state.bnplApps.length === 0 ? (
          <LuxuryCard variant="ivory" padding="md">
            <p className="text-sm font-medium text-soft-black/75">
              No BNPL or EMI apps added yet. Click{" "}
              <strong className="text-soft-black">+ Add BNPL / EMI App</strong>{" "}
              above to track Navi, LazyPay, Slice, Snapmint, Simpl, or Paytm Postpaid.
            </p>
          </LuxuryCard>
        ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {state.bnplApps.map((app) => {
            const util = computeUtilization(app.limit, app.used);
            const utilMeta = getUtilizationMeta(util.utilizationPct);
            const daysLeft = getDaysUntilDueIST(
              app.dueDateDay,
              istParts.day,
              istParts.daysInMonth,
            );

            return (
              <LuxuryCard
                key={app.id}
                variant="ivory"
                padding="md"
                className="flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <LuxuryBadge variant="black">
                          {app.provider === "PAYTM_POSTPAID"
                            ? "Paytm Postpaid"
                            : app.provider}
                        </LuxuryBadge>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${utilMeta.badgeClass}`}
                        >
                          {utilMeta.label}
                        </span>
                      </div>
                      <h3 className="editorial-serif mt-2 text-lg font-semibold text-soft-black">
                        {app.name}
                      </h3>
                    </div>
                  </div>

                  <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-soft-black/70">
                    <CalendarClock className="h-3.5 w-3.5 text-burnt" />
                    <span>{formatDueCountdown(daysLeft, app.dueDateDay)}</span>
                  </p>

                  <div className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl border border-ivory-border bg-ivory-light p-2.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-soft-black/60">
                        Used
                      </p>
                      <p className="font-mono tabular-nums mt-0.5 text-xs font-bold text-soft-black sm:text-sm">
                        {formatINR(util.used)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-soft-black/60">
                        Limit
                      </p>
                      <p className="font-mono tabular-nums mt-0.5 text-xs font-semibold text-soft-black/85 sm:text-sm">
                        {formatINR(util.limit)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-soft-black/60">
                        Avail
                      </p>
                      <p className="font-mono tabular-nums mt-0.5 text-xs font-semibold text-burnt-dark sm:text-sm">
                        {formatINR(util.available)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full border border-ivory-border bg-ivory-light">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${utilMeta.barClass}`}
                      style={{ width: `${util.utilizationPct}%` }}
                    />
                  </div>

                  {(app.activeEmiMonthly ?? 0) > 0 || app.note ? (
                    <div
                      data-testid={`bnpl-next-bill-due-${app.id}`}
                      className="mt-3 rounded-xl bg-soft-black px-3 py-2 text-ivory-light"
                    >
                      {(app.activeEmiMonthly ?? 0) > 0 ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ivory-border/80">
                            <CalendarClock className="h-3.5 w-3.5 text-burnt" />
                            <span>Next Bill Due</span>
                          </span>
                          <span className="font-mono tabular-nums text-xs font-bold text-ivory-light">
                            {formatINR(app.activeEmiMonthly ?? 0)} •{" "}
                            {formatOrdinalDay(app.dueDateDay)}
                          </span>
                        </div>
                      ) : null}
                      {app.note ? (
                        <p className="mt-1 text-[11px] text-ivory-border/75">
                          {app.note}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ivory-border pt-3">
                  <button
                    type="button"
                    onClick={() => handleTestBnplSpend(app)}
                    className="inline-flex items-center gap-1 rounded-full border border-ivory-border bg-ivory-light px-2.5 py-1 text-[11px] font-semibold text-soft-black transition-colors hover:border-burnt hover:text-burnt-dark"
                  >
                    <Flame className="h-3 w-3 text-burnt" />
                    <span>+ Test Spend</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <DeleteInstrumentControl
                      itemKey={`BNPL:${app.id}`}
                      label={app.name}
                      confirmDeleteKey={confirmDeleteKey}
                      onArm={setConfirmDeleteKey}
                      onCancel={() => setConfirmDeleteKey(null)}
                      onConfirm={() => {
                        deleteBnplApp(app.id);
                        setConfirmDeleteKey(null);
                        showToast({
                          title: `Deleted ${app.name}`,
                          description: "Removed BNPL / EMI app from ledger.",
                          variant: "revert",
                        });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setEditTarget({ kind: "BNPL", item: app })}
                      className="inline-flex items-center gap-1 rounded-xl border border-ivory-border bg-ivory-light px-2.5 py-1.5 text-[11px] font-semibold text-soft-black hover:border-soft-black/40"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRepayInstrumentId(app.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-burnt px-3 py-1.5 text-[11px] font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
                    >
                      <span>Pay Due</span>
                    </button>
                  </div>
                </div>
              </LuxuryCard>
            );
          })}
        </div>
        )}
      </section>

      <EditInstrumentModal
        target={editTarget}
        onClose={() => setEditTarget(null)}
      />

      <AddEntryModal
        isOpen={repayInstrumentId !== null}
        onClose={() => setRepayInstrumentId(null)}
        initialTab="REPAYMENT"
        initialInstrumentId={repayInstrumentId ?? undefined}
      />
    </div>
  );
}
