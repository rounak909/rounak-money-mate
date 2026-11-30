"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CreditCard,
  Flame,
  Landmark,
  MessageSquareText,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import type { NavTabId } from "@/components/AppShell";
import { BalanceConfigModal } from "@/components/dashboard/BalanceConfigModal";
import { AddEntryModal } from "@/components/transactions/AddEntryModal";
import { LuxuryBadge, LuxuryCard } from "@/components/ui/LuxuryCard";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR } from "@/lib/format";
import { formatISTDateTime, getISTDateParts } from "@/lib/financeEngine";
import { useMoneyMate } from "@/lib/MoneyMateContext";
import type { InstrumentType, TransactionCategory } from "@/types/finance";

export interface DashboardViewProps {
  onNavigate: (tab: NavTabId) => void;
}

type FeedFilter = "ALL" | "BANK" | "CC" | "BNPL";

interface SpendPreset {
  id: string;
  label: string;
  merchant: string;
  amount: number;
  feeOrTaxAmount: number;
  feeLabel: string;
  category: TransactionCategory;
  instrumentType: InstrumentType;
  instrumentId: string;
}

const SPEND_PRESETS: SpendPreset[] = [
  {
    id: "preset-swiggy",
    label: "Swiggy -₹250 (UPI)",
    merchant: "Swiggy",
    amount: 250,
    feeOrTaxAmount: 22,
    feeLabel: "GST & Platform Fee",
    category: "Food & Dining",
    instrumentType: "BANK",
    instrumentId: "bank-hdfc-4821",
  },
  {
    id: "preset-zomato",
    label: "Zomato -₹380 (HDFC CC)",
    merchant: "Zomato",
    amount: 380,
    feeOrTaxAmount: 31,
    feeLabel: "Restaurant GST & Fee",
    category: "Food & Dining",
    instrumentType: "CC",
    instrumentId: "cc-hdfc-8834",
  },
  {
    id: "preset-blinkit",
    label: "Blinkit -₹195 (UPI)",
    merchant: "Blinkit",
    amount: 195,
    feeOrTaxAmount: 19,
    feeLabel: "Handling & Surge Fee",
    category: "Groceries",
    instrumentType: "BANK",
    instrumentId: "bank-hdfc-4821",
  },
  {
    id: "preset-amazon",
    label: "Amazon -₹1,299 (ICICI CC)",
    merchant: "Amazon India",
    amount: 1299,
    feeOrTaxAmount: 24,
    feeLabel: "Card Processing & GST",
    category: "Shopping",
    instrumentType: "CC",
    instrumentId: "cc-icici-5109",
  },
  {
    id: "preset-lazypay",
    label: "LazyPay Food -₹320",
    merchant: "LazyPay Food Order",
    amount: 320,
    feeOrTaxAmount: 18,
    feeLabel: "LazyPay Convenience Fee",
    category: "Food & Dining",
    instrumentType: "BNPL",
    instrumentId: "bnpl-lazypay",
  },
  {
    id: "preset-slice",
    label: "Slice Borrow -₹650",
    merchant: "Slice Borrow Draw",
    amount: 650,
    feeOrTaxAmount: 35,
    feeLabel: "Slice Processing & GST",
    category: "EMI & BNPL",
    instrumentType: "BNPL",
    instrumentId: "bnpl-slice",
  },
  {
    id: "preset-snapmint",
    label: "Snapmint EMI -₹1,800",
    merchant: "Snapmint Gadget EMI",
    amount: 1800,
    feeOrTaxAmount: 95,
    feeLabel: "Snapmint EMI Interest & GST",
    category: "EMI & BNPL",
    instrumentType: "BNPL",
    instrumentId: "bnpl-snapmint",
  },
];

const SAMPLE_SMS_LIST: Array<{ label: string; sms: string }> = [
  {
    label: "Swiggy UPI",
    sms: "Alert: Rs 250.00 debited from HDFC Bank A/c XX4821 via UPI to SWIGGY (incl. Rs 22 GST & platform fee). Ref 633489991102",
  },
  {
    label: "Amazon CC",
    sms: "ICICI Bank Credit Card XX5109 spent Rs 1,499.00 at AMAZON INDIA (processing fee Rs 29). Ref 88412991",
  },
  {
    label: "LazyPay",
    sms: "LazyPay: Rs 410 spent at Zomato (convenience fee Rs 18). Repay by 18th.",
  },
  {
    label: "Slice",
    sms: "Slice: Rs 850 billed towards Slice Borrow (processing fee Rs 42). Ref SL882104",
  },
  {
    label: "Snapmint EMI",
    sms: "Snapmint: EMI of Rs 2,967.00 due/billed for Electronics (interest & GST Rs 110). Ref SM449102",
  },
];

const QUICK_CATEGORIES: TransactionCategory[] = [
  "Food & Dining",
  "Groceries",
  "Shopping",
  "Transport",
  "Bills & Utilities",
  "Subscriptions",
  "EMI & BNPL",
  "Health & Wellness",
  "Other",
];

const FEED_FILTERS: Array<{ id: FeedFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "BANK", label: "Bank / UPI" },
  { id: "CC", label: "Credit Cards" },
  { id: "BNPL", label: "BNPL / EMI" },
];

function formatISTTimeLabel(isoTimestamp: string): string {
  return formatISTDateTime(isoTimestamp);
}

/**
 * Luxury Editorial Home Dashboard wired live to MoneyMateContext.
 */
export function DashboardView({ onNavigate }: DashboardViewProps) {
  const {
    state,
    bankBalancesById,
    dailyAllowance,
    monthlyPnl,
    addTransaction,
    deleteTransaction,
    parseAndAddSms,
    syncWebhookQueue,
    clearDemoTransactions,
  } = useMoneyMate();
  const { showToast } = useToast();

  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [isWebhookTesting, setIsWebhookTesting] = useState(false);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("ALL");

  // Inline Quick-Add Expense state
  const [quickMerchant, setQuickMerchant] = useState("");
  const [quickAmount, setQuickAmount] = useState("");
  const [quickFee, setQuickFee] = useState("");
  const [quickCategory, setQuickCategory] =
    useState<TransactionCategory>("Food & Dining");
  const [quickInstrumentKey, setQuickInstrumentKey] = useState(
    "BANK:bank-hdfc-4821",
  );
  const [quickError, setQuickError] = useState("");

  // Live SMS Auto-Parser state
  const [smsText, setSmsText] = useState(SAMPLE_SMS_LIST[0].sms);
  const [smsError, setSmsError] = useState("");

  const primaryBank =
    state.bankAccounts.find((b) => b.isPrimary) ?? state.bankAccounts[0];
  const primaryBankId = primaryBank?.id ?? "";
  const hdfcLiveBalance = primaryBank
    ? (bankBalancesById[primaryBank.id] ?? primaryBank.openingBalance)
    : 0;

  const hdfcAutoDeducted = useMemo(() => {
    let total = 0;
    for (const tx of state.transactions) {
      if (
        tx.type === "EXPENSE" &&
        tx.instrumentType === "BANK" &&
        tx.instrumentId === primaryBankId
      ) {
        total += tx.amount;
      } else if (
        tx.type === "REPAYMENT" &&
        (tx.sourceBankAccountId ?? primaryBankId) === primaryBankId
      ) {
        total += tx.amount;
      }
    }
    return Math.round(total * 100) / 100;
  }, [state.transactions, primaryBankId]);

  const latestPrimaryTx = useMemo(
    () =>
      state.transactions.find(
        (tx) =>
          (tx.instrumentType === "BANK" && tx.instrumentId === primaryBankId) ||
          (tx.type === "REPAYMENT" &&
            (tx.sourceBankAccountId ?? primaryBankId) === primaryBankId),
      ) ?? state.transactions[0],
    [state.transactions, primaryBankId],
  );

  const creditSummary = useMemo(() => {
    const ccUsed = state.creditCards.reduce((sum, c) => sum + c.used, 0);
    const ccLimit = state.creditCards.reduce((sum, c) => sum + c.limit, 0);
    const bnplUsed = state.bnplApps.reduce((sum, b) => sum + b.used, 0);
    const bnplLimit = state.bnplApps.reduce((sum, b) => sum + b.limit, 0);
    const totalUsed = ccUsed + bnplUsed;
    const totalLimit = ccLimit + bnplLimit;
    const pct =
      totalLimit > 0 ? Math.min(100, Math.round((totalUsed / totalLimit) * 1000) / 10) : 0;
    return { totalUsed, totalLimit, pct };
  }, [state.creditCards, state.bnplApps]);

  const currentMonthPnl = monthlyPnl[0];

  const burnProgressPct = useMemo(() => {
    if (dailyAllowance.todayAllowance <= 0) return 100;
    return Math.min(
      100,
      Math.round((dailyAllowance.todaySpent / dailyAllowance.todayAllowance) * 100),
    );
  }, [dailyAllowance.todayAllowance, dailyAllowance.todaySpent]);

  const isSafeZone = dailyAllowance.todaySafeToSpend >= 0;

  const instrumentOptions = useMemo(() => {
    const banks = state.bankAccounts.map((b) => ({
      key: `BANK:${b.id}`,
      label: `${b.name} •• ${b.last4} (Bank/UPI)`,
    }));
    const cards = state.creditCards.map((c) => ({
      key: `CC:${c.id}`,
      label: `${c.name} •• ${c.last4} (Credit Card)`,
    }));
    const bnpls = state.bnplApps.map((a) => ({
      key: `BNPL:${a.id}`,
      label: `${a.name} (BNPL/EMI)`,
    }));
    return [...banks, ...cards, ...bnpls];
  }, [state.bankAccounts, state.creditCards, state.bnplApps]);

  const filteredTransactions = useMemo(() => {
    if (feedFilter === "ALL") return state.transactions;
    return state.transactions.filter((tx) => tx.instrumentType === feedFilter);
  }, [state.transactions, feedFilter]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;

    for (const tx of state.transactions) {
      if (tx.type !== "EXPENSE") continue;
      const parts = getISTDateParts(tx.timestamp);
      if (parts.monthKey !== dailyAllowance.currentMonthKey) continue;
      map.set(tx.category, (map.get(tx.category) ?? 0) + tx.amount);
      total += tx.amount;
    }

    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount: Math.round(amount * 100) / 100,
        pct: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [state.transactions, dailyAllowance.currentMonthKey]);

  const disciplineInsight = useMemo(() => {
    const safe = dailyAllowance.todaySafeToSpend;
    if (safe >= 600) {
      return {
        badge: "HIGH DISCIPLINE",
        title: "Surplus Rollover Building",
        body: `You still have ${formatINR(safe)} safe to spend today. Keep discretionary food/UPI spends light to roll unused allowance into tomorrow.`,
      };
    }
    if (safe >= 0) {
      return {
        badge: "MINDFUL PACE",
        title: "Hold Discretionary Spends",
        body: `Only ${formatINR(safe)} remains in today's safe zone. Avoid tapping LazyPay, Slice, or Snapmint for impulse buys today.`,
      };
    }
    return {
      badge: "GUARDRAIL BREACHED",
      title: "Pause Spend & Protect Cashflow",
      body: `Today's allowance is over by ${formatINR(Math.abs(safe))}. Lock non-essential UPI and BNPL checkouts until tomorrow's IST reset.`,
    };
  }, [dailyAllowance.todaySafeToSpend]);

  const handlePresetSpend = (preset: SpendPreset) => {
    let targetInstrumentId: string | undefined;

    if (preset.instrumentType === "BANK") {
      targetInstrumentId = primaryBank?.id;
    } else if (preset.instrumentType === "CC") {
      targetInstrumentId =
        state.creditCards.find((c) => c.id === preset.instrumentId)?.id ??
        state.creditCards[0]?.id;
    } else {
      targetInstrumentId =
        state.bnplApps.find((a) => a.id === preset.instrumentId)?.id ??
        state.bnplApps[0]?.id;
    }

    if (!targetInstrumentId) {
      showToast({
        title: "No Linked Instrument Yet",
        description:
          "Add a Bank, Card, or BNPL line in Accounts & BNPL (or Load Demo Data in Sync).",
        variant: "info",
      });
      return;
    }

    const created = addTransaction({
      type: "EXPENSE",
      merchant: preset.merchant,
      amount: preset.amount,
      feeOrTaxAmount: preset.feeOrTaxAmount,
      feeLabel: preset.feeLabel,
      category: preset.category,
      instrumentType: preset.instrumentType,
      instrumentId: targetInstrumentId,
      autoCaptured: true,
    });

    showToast({
      title:
        preset.instrumentType === "BANK"
          ? `Auto-Deducted ${formatINR(created.amount)}`
          : `Logged on ${created.instrumentName}`,
      description: `${created.merchant} • GST/Fee ${formatINR(created.feeOrTaxAmount)}`,
      variant: "success",
    });
  };

  const resolvedQuickInstrumentKey = instrumentOptions.some(
    (opt) => opt.key === quickInstrumentKey,
  )
    ? quickInstrumentKey
    : (instrumentOptions[0]?.key ?? "");

  const handleQuickAddSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (instrumentOptions.length === 0 || !resolvedQuickInstrumentKey) {
      setQuickError(
        "Add a Bank, Credit Card, or BNPL line in Accounts & BNPL first.",
      );
      return;
    }

    const amount = Number.parseFloat(quickAmount);
    const fee = quickFee ? Number.parseFloat(quickFee) : 0;

    if (!quickMerchant.trim()) {
      setQuickError("Enter a merchant or description.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setQuickError("Enter a valid spend amount in ₹.");
      return;
    }
    if (!Number.isFinite(fee) || fee < 0 || fee >= amount) {
      setQuickError("Fee/GST must be ₹0 or less than the total amount.");
      return;
    }

    const [instTypeRaw, instId] = resolvedQuickInstrumentKey.split(":");
    const instrumentType = (instTypeRaw as InstrumentType) || "BANK";

    const created = addTransaction({
      type: "EXPENSE",
      merchant: quickMerchant.trim(),
      amount,
      feeOrTaxAmount: fee,
      ...(fee > 0 ? { feeLabel: "GST / Platform Fee" } : {}),
      category: quickCategory,
      instrumentType,
      instrumentId: instId || primaryBankId,
      autoCaptured: false,
    });

    showToast({
      title: `Spend Logged: ${formatINR(created.amount)}`,
      description: `${created.merchant} via ${created.instrumentName}`,
      variant: "success",
    });

    setQuickMerchant("");
    setQuickAmount("");
    setQuickFee("");
    setQuickError("");
  };

  const handleParseSms = () => {
    const result = parseAndAddSms(smsText);
    if (!result.success || !result.addedTransaction) {
      setSmsError(result.error ?? "Unable to parse SMS alert.");
      return;
    }
    setSmsError("");
    const tx = result.addedTransaction;
    showToast({
      title: `SMS Auto-Captured: ${formatINR(tx.amount)}`,
      description: `${tx.merchant} • ${tx.instrumentName}${
        tx.feeOrTaxAmount > 0 ? ` (Fee ${formatINR(tx.feeOrTaxAmount)})` : ""
      }`,
      variant: "success",
    });
  };

  const handleTestLiveWebhook = async () => {
    if (isWebhookTesting) return;
    setIsWebhookTesting(true);
    setSmsError("");

    try {
      const postRes = await fetch("/api/webhook/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          smsText,
          sender: "MoneyMate-Dashboard",
        }),
      });
      const postData = (await postRes.json()) as {
        ok?: boolean;
        error?: string;
        queuedCount?: number;
      };

      if (!postRes.ok || !postData.ok) {
        setSmsError(postData.error ?? "Webhook API rejected the SMS payload.");
        return;
      }

      const synced = await syncWebhookQueue();
      if (synced.syncedCount > 0) {
        const latest = synced.transactions[synced.transactions.length - 1];
        showToast({
          title: `Webhook Synced: ${formatINR(latest.amount)}`,
          description: `${latest.merchant} • ${latest.instrumentName} via /api/webhook/sms`,
          variant: "success",
        });
      } else {
        setSmsError("Webhook accepted SMS, but queue returned 0 pending items.");
      }
    } catch {
      setSmsError("Network error calling /api/webhook/sms.");
    } finally {
      setIsWebhookTesting(false);
    }
  };

  const handleDeleteTx = (id: string, merchant: string, amount: number) => {
    deleteTransaction(id);
    showToast({
      title: `Reverted ${formatINR(amount)}`,
      description: `${merchant} removed and instrument balance restored.`,
      variant: "revert",
    });
  };

  const handleResetClean = () => {
    clearDemoTransactions();
    showToast({
      title: "Reset to Clean ₹0 State",
      description: "Cleared transactions and reset balances to ₹0.",
      variant: "info",
    });
  };

  return (
    <div className="space-y-6">
      {/* Editorial Dashboard Header */}
      <header className="flex flex-col gap-3 border-b border-ivory-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <LuxuryBadge variant="burnt">Live Command Center</LuxuryBadge>
            <LuxuryBadge variant="black">IST • {dailyAllowance.todayDateKey}</LuxuryBadge>
          </div>
          <h1 className="editorial-serif text-3xl font-semibold tracking-tight text-soft-black sm:text-4xl">
            Personal Finance Overview
          </h1>
          <p className="mt-1 text-sm text-soft-black/70">
            Real-time HDFC UPI auto-deductions, credit/BNPL limits, and IST daily allowance for {state.ownerName}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsEntryModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-burnt px-4 py-2.5 text-xs font-semibold text-ivory-light shadow-sm transition-colors hover:bg-burnt-dark"
          >
            <Plus className="h-4 w-4" />
            <span>Add Income / Expense / Pay Bill</span>
          </button>
        </div>
      </header>

      {/* 1. Top Hero Grid (2 Cards) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Hero Card (.hero-burnt-card) */}
        <LuxuryCard variant="burnt" padding="lg" className="lg:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-soft-black/25 px-3 py-1 text-[11px] font-semibold tracking-wide text-ivory-light border border-ivory-light/20">
                  <Landmark className="h-3.5 w-3.5" />
                  <span>
                    {primaryBank
                      ? `${primaryBank.name} •• ${primaryBank.last4}`
                      : "No Bank Account Linked"}
                  </span>
                </span>
                {primaryBank?.upiId ? (
                  <span className="font-mono text-[11px] text-ivory-light/85">
                    {primaryBank.upiId}
                  </span>
                ) : !primaryBank ? (
                  <button
                    type="button"
                    onClick={() => onNavigate("accounts")}
                    className="text-[11px] font-semibold underline text-ivory-light/90 hover:text-ivory-light"
                  >
                    Add bank in Accounts &amp; BNPL →
                  </button>
                ) : null}
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-ivory-light/15 px-2.5 py-1 text-[11px] font-semibold text-ivory-light">
                <span className="h-2 w-2 rounded-full bg-ivory-light animate-pulse" />
                Auto-Synced
              </span>
            </div>

            {/* Quick Header Action Buttons */}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handlePresetSpend(SPEND_PRESETS[0])}
                className="inline-flex items-center gap-1.5 rounded-xl bg-soft-black px-3 py-1.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-soft-black-card"
              >
                <Zap className="h-3.5 w-3.5 text-burnt" />
                <span>Test Swiggy -₹250</span>
              </button>
              <button
                type="button"
                onClick={() => setIsConfigOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ivory-light/15 border border-ivory-light/25 px-3 py-1.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-ivory-light/25"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Set Balance / Limit</span>
              </button>
              <button
                type="button"
                onClick={handleResetClean}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ivory-light/10 border border-ivory-light/20 px-3 py-1.5 text-xs font-semibold text-ivory-light/95 transition-colors hover:bg-ivory-light/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset ₹0</span>
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-widest uppercase text-ivory-light/80">
                  Live Liquid HDFC Balance
                </p>
                <p
                  data-testid="hdfc-live-balance"
                  className="editorial-serif tabular-nums mt-1.5 text-4xl font-semibold tracking-tight text-ivory-light sm:text-5xl"
                >
                  {formatINR(hdfcLiveBalance)}
                </p>
              </div>

              {latestPrimaryTx ? (
                <div className="rounded-xl bg-soft-black/25 border border-ivory-light/20 px-3 py-2 text-right">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-ivory-light/75">
                    Latest Delta
                  </p>
                  <p className="font-mono tabular-nums text-xs font-semibold text-ivory-light">
                    {latestPrimaryTx.type === "INCOME"
                      ? formatINR(latestPrimaryTx.amount, { showSign: true })
                      : formatINR(-latestPrimaryTx.amount)}{" "}
                    • {latestPrimaryTx.merchant}
                  </p>
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-ivory-light/20 pt-4">
            <div>
              <p className="text-[11px] text-ivory-light/80">Opening</p>
              <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-ivory-light sm:text-base">
                {formatINR(primaryBank?.openingBalance ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-ivory-light/80">Auto-Deducted</p>
              <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-ivory-light sm:text-base">
                {formatINR(-hdfcAutoDeducted)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-ivory-light/80">Net Remaining</p>
              <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-ivory-light sm:text-base">
                {formatINR(hdfcLiveBalance)}
              </p>
            </div>
          </div>
        </LuxuryCard>

        {/* Right Contrast Card (.black-card) */}
        <LuxuryCard variant="black" padding="lg" className="lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ivory-border/80">
                IST Day {dailyAllowance.dayOfMonth} of {dailyAllowance.daysInMonth}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase ${
                  isSafeZone
                    ? "bg-burnt text-ivory-light"
                    : "bg-ivory-light text-burnt-dark"
                }`}
              >
                {isSafeZone ? "SAFE ZONE" : "OVER LIMIT"}
              </span>
            </div>

            <div className="mt-4">
              <p className="text-xs font-semibold tracking-widest uppercase text-ivory-border/75">
                Today&apos;s Safe-to-Spend Allowance
              </p>
              <p
                data-testid="daily-safe-to-spend"
                className="editorial-serif tabular-nums mt-1.5 text-3xl font-semibold text-ivory-light sm:text-4xl"
              >
                {formatINR(dailyAllowance.todaySafeToSpend)}
              </p>
            </div>

            {/* Burn Progress Bar */}
            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-ivory-border/80">
                <span>
                  Spent today:{" "}
                  <strong className="font-mono tabular-nums text-ivory-light">
                    {formatINR(dailyAllowance.todaySpent)}
                  </strong>
                </span>
                <span className="font-mono tabular-nums">
                  Cap {formatINR(dailyAllowance.todayAllowance)}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-soft-black-card border border-soft-black-border">
                <div
                  className="h-full rounded-full bg-burnt transition-all duration-300"
                  style={{ width: `${burnProgressPct}%` }}
                />
              </div>
              <p className="text-[11px] text-ivory-border/70">
                {dailyAllowance.rolloverEnabled
                  ? `Includes ${formatINR(dailyAllowance.rolloverAccumulated)} unused IST rollover (base ${formatINR(dailyAllowance.dailyBaseLimit)}/day).`
                  : `Fixed ${formatINR(dailyAllowance.dailyBaseLimit)}/day cap (rollover paused).`}
              </p>
            </div>
          </div>

          {/* Clickable Summary Links */}
          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate("accounts")}
              className="group rounded-xl border border-soft-black-border bg-soft-black-card p-3 text-left transition-colors hover:border-burnt/60"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-ivory-border/75">
                <span className="flex items-center gap-1">
                  <CreditCard className="h-3.5 w-3.5 text-burnt" />
                  Cards + BNPL Used
                </span>
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="font-mono tabular-nums mt-1.5 text-base font-semibold text-ivory-light">
                {formatINR(creditSummary.totalUsed)}
              </p>
              <p className="mt-0.5 text-[10px] text-ivory-border/65">
                {state.creditCards.length === 0 && state.bnplApps.length === 0
                  ? "No cards or BNPL lines added"
                  : `Navi • LazyPay • Slice • Snapmint (${creditSummary.pct}%)`}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("pnl")}
              className="group rounded-xl border border-soft-black-border bg-soft-black-card p-3 text-left transition-colors hover:border-burnt/60"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-ivory-border/75">
                <span className="flex items-center gap-1">
                  {currentMonthPnl.status === "PROFIT" ? (
                    <TrendingUp className="h-3.5 w-3.5 text-burnt" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5 text-burnt" />
                  )}
                  This Month P&amp;L
                </span>
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="font-mono tabular-nums mt-1.5 text-base font-semibold text-ivory-light">
                {formatINR(currentMonthPnl.netProfitOrLoss, { showSign: true })}
              </p>
              <p className="mt-0.5 text-[10px] text-ivory-border/65">
                Tax/Fee Cut: {formatINR(currentMonthPnl.totalFeesAndTaxes)}
              </p>
            </button>
          </div>
        </LuxuryCard>
      </section>

      {/* 2. Interactive Action Row (2 Cards) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 1-Tap Spend Simulator (.ivory-card) */}
        <LuxuryCard variant="ivory" padding="md" className="lg:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ivory-border pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                  Instant Ledger Simulation
                </p>
                <h2 className="editorial-serif mt-0.5 text-xl font-semibold text-soft-black">
                  1-Tap Spend Simulator
                </h2>
              </div>
              <LuxuryBadge variant="burnt">Live Deduct</LuxuryBadge>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {SPEND_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetSpend(preset)}
                  className="group inline-flex items-center gap-1.5 rounded-full border border-ivory-border bg-ivory-light px-3 py-1.5 text-xs font-semibold text-soft-black transition-all hover:border-burnt hover:bg-burnt hover:text-ivory-light active:scale-[0.98]"
                >
                  <Flame className="h-3 w-3 text-burnt group-hover:text-ivory-light" />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Inline Quick-Add Expense Form */}
          <form
            onSubmit={handleQuickAddSubmit}
            className="mt-5 rounded-2xl border border-ivory-border bg-ivory-light p-4 space-y-3"
          >
            <p className="text-xs font-semibold tracking-wide uppercase text-soft-black/75">
              Quick-Add Custom Spend
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                placeholder="Merchant (e.g. Uber, Cafe)"
                value={quickMerchant}
                onChange={(e) => {
                  setQuickMerchant(e.target.value);
                  setQuickError("");
                }}
                aria-label="Merchant name"
                className="sm:col-span-5 rounded-xl border border-ivory-border bg-ivory-card px-3 py-2 text-xs font-medium text-soft-black outline-none focus:border-burnt"
              />
              <input
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                placeholder="Amount ₹"
                value={quickAmount}
                onChange={(e) => {
                  setQuickAmount(e.target.value);
                  setQuickError("");
                }}
                aria-label="Spend amount"
                className="sm:col-span-4 rounded-xl border border-ivory-border bg-ivory-card px-3 py-2 font-mono text-xs font-semibold text-soft-black outline-none focus:border-burnt"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="Fee/GST ₹"
                value={quickFee}
                onChange={(e) => {
                  setQuickFee(e.target.value);
                  setQuickError("");
                }}
                aria-label="Fee or GST amount"
                className="sm:col-span-3 rounded-xl border border-ivory-border bg-ivory-card px-3 py-2 font-mono text-xs font-semibold text-soft-black outline-none focus:border-burnt"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <select
                value={quickCategory}
                onChange={(e) =>
                  setQuickCategory(e.target.value as TransactionCategory)
                }
                aria-label="Expense category"
                className="sm:col-span-4 rounded-xl border border-ivory-border bg-ivory-card px-3 py-2 text-xs font-medium text-soft-black outline-none focus:border-burnt"
              >
                {QUICK_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={resolvedQuickInstrumentKey}
                onChange={(e) => setQuickInstrumentKey(e.target.value)}
                aria-label="Payment instrument"
                disabled={instrumentOptions.length === 0}
                className="sm:col-span-5 rounded-xl border border-ivory-border bg-ivory-card px-3 py-2 text-xs font-medium text-soft-black outline-none focus:border-burnt disabled:opacity-60"
              >
                {instrumentOptions.length === 0 ? (
                  <option value="">No accounts linked yet</option>
                ) : (
                  instrumentOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))
                )}
              </select>
              <button
                type="submit"
                className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-soft-black px-3 py-2 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log Spend</span>
              </button>
            </div>

            {quickError ? (
              <p className="text-xs font-semibold text-burnt-dark">
                {quickError}
              </p>
            ) : null}
          </form>
        </LuxuryCard>

        {/* Live Bank / Card / BNPL SMS Auto-Parser (.black-card) */}
        <LuxuryCard variant="black" padding="md" className="lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-soft-black-border pb-3">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-burnt" />
                <h2 className="editorial-serif text-xl font-semibold text-ivory-light">
                  SMS Auto-Parser
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-soft-black-card border border-soft-black-border px-2.5 py-0.5 text-[10px] font-semibold text-ivory-light">
                  <span className="h-1.5 w-1.5 rounded-full bg-burnt animate-pulse" />
                  Webhook Ready
                </span>
                <LuxuryBadge variant="burnt">Regex Engine</LuxuryBadge>
              </div>
            </div>

            <p className="mt-3 text-xs text-ivory-border/75">
              Paste any Bank UPI, Credit Card, or Navi / LazyPay / Slice / Snapmint SMS alert to auto-extract amount, GST/fees, and route it.
            </p>

            {/* Sample SMS Buttons */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {SAMPLE_SMS_LIST.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setSmsText(sample.sms);
                    setSmsError("");
                  }}
                  className="rounded-lg border border-soft-black-border bg-soft-black-card px-2.5 py-1 text-[11px] font-medium text-ivory-border transition-colors hover:border-burnt hover:text-ivory-light"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={smsText}
              onChange={(e) => {
                setSmsText(e.target.value);
                setSmsError("");
              }}
              aria-label="Bank or BNPL SMS text"
              placeholder="Paste Indian Bank, UPI, Credit Card, or BNPL SMS..."
              className="mt-3 w-full rounded-xl border border-soft-black-border bg-soft-black-card p-3 font-mono text-xs leading-relaxed text-ivory-light outline-none focus:border-burnt"
            />

            {smsError ? (
              <p className="mt-2 text-xs font-semibold text-burnt">
                {smsError}
              </p>
            ) : null}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleParseSms}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-burnt px-3.5 py-2.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
            >
              <Sparkles className="h-4 w-4" />
              <span>Auto-Parse &amp; Log</span>
            </button>
            <button
              type="button"
              onClick={handleTestLiveWebhook}
              disabled={isWebhookTesting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-soft-black-border bg-soft-black-card px-3.5 py-2.5 text-xs font-semibold text-ivory-light transition-colors hover:border-burnt disabled:opacity-60"
            >
              <Zap className="h-4 w-4 text-burnt" />
              <span>
                {isWebhookTesting ? "Syncing Webhook..." : "Test Live Webhook API"}
              </span>
            </button>
          </div>
        </LuxuryCard>
      </section>

      {/* 3. Live Ledger & Category Intelligence Row (2 Cards) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Real-Time Transaction Feed (.ivory-card) */}
        <LuxuryCard variant="ivory" padding="md" className="lg:col-span-7">
          <div className="flex flex-col gap-3 border-b border-ivory-border pb-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                Auto &amp; Manual Ledger
              </p>
              <h2 className="editorial-serif mt-0.5 text-xl font-semibold text-soft-black">
                Real-Time Transaction Feed
              </h2>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FEED_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setFeedFilter(filter.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                    feedFilter === filter.id
                      ? "bg-soft-black text-ivory-light"
                      : "bg-ivory-light text-soft-black/80 border border-ivory-border hover:border-soft-black/40"
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 divide-y divide-ivory-border max-h-[420px] overflow-y-auto pr-1">
            {filteredTransactions.length === 0 ? (
              <p className="py-8 text-center text-sm text-soft-black/65">
                No transactions match this instrument filter yet.
              </p>
            ) : (
              filteredTransactions.map((tx) => {
                const isCredit = tx.type === "INCOME";
                return (
                  <div
                    key={tx.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-soft-black">
                          {tx.merchant}
                        </p>
                        {tx.autoCaptured ? (
                          <span className="rounded-md bg-burnt/12 px-1.5 py-0.5 text-[10px] font-bold uppercase text-burnt-dark">
                            Auto
                          </span>
                        ) : null}
                        {tx.type === "REPAYMENT" ? (
                          <span className="rounded-md bg-soft-black px-1.5 py-0.5 text-[10px] font-bold uppercase text-ivory-light">
                            Repay
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-soft-black/65">
                        <span className="font-medium text-soft-black/80">
                          {tx.instrumentName}
                        </span>
                        <span>•</span>
                        <span>{tx.category}</span>
                        <span>•</span>
                        <span className="font-mono">
                          {formatISTTimeLabel(tx.timestamp)} IST
                        </span>
                      </div>

                      {tx.feeOrTaxAmount > 0 ? (
                        <p className="mt-1 inline-flex items-center gap-1 rounded-md border border-ivory-border bg-ivory-light px-2 py-0.5 text-[10px] font-semibold text-burnt-dark">
                          <span>
                            {tx.feeLabel ?? "GST / Fee Cut"}:{" "}
                            {formatINR(tx.feeOrTaxAmount)}
                          </span>
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <p
                        className={`font-mono tabular-nums text-sm font-semibold sm:text-base ${
                          isCredit ? "text-burnt-dark" : "text-soft-black"
                        }`}
                      >
                        {isCredit
                          ? formatINR(tx.amount, { showSign: true })
                          : formatINR(-tx.amount)}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteTx(tx.id, tx.merchant, tx.amount)
                        }
                        aria-label={`Delete and revert ${tx.merchant}`}
                        title="Delete & revert balance"
                        className="rounded-lg border border-ivory-border bg-ivory-light p-1.5 text-soft-black/65 transition-colors hover:border-burnt hover:bg-burnt hover:text-ivory-light"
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

        {/* Category Breakdown & Rounak's Luxury Discipline Rule */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <LuxuryCard variant="ivory" padding="md">
            <div className="flex items-center justify-between gap-2 border-b border-ivory-border pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                  {currentMonthPnl.label} Spend Mix
                </p>
                <h2 className="editorial-serif mt-0.5 text-xl font-semibold text-soft-black">
                  Category Breakdown
                </h2>
              </div>
              <span className="font-mono text-xs font-semibold text-soft-black/75">
                {formatINR(currentMonthPnl.totalOutflow)}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {categoryBreakdown.length === 0 ? (
                <p className="text-xs text-soft-black/65">
                  No category expenses logged this month yet.
                </p>
              ) : (
                categoryBreakdown.slice(0, 5).map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-soft-black">
                        {item.category}
                      </span>
                      <span className="font-mono tabular-nums text-soft-black/80">
                        {formatINR(item.amount)} ({item.pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-ivory-light border border-ivory-border">
                      <div
                        className="h-full rounded-full bg-burnt transition-all duration-300"
                        style={{ width: `${Math.min(100, item.pct)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </LuxuryCard>

          <LuxuryCard variant="black" padding="md">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase text-burnt">
                <ShieldCheck className="h-4 w-4" />
                <span>Rounak&apos;s Luxury Discipline Rule</span>
              </span>
              <LuxuryBadge variant="burnt">{disciplineInsight.badge}</LuxuryBadge>
            </div>
            <h3 className="editorial-serif mt-3 text-lg font-semibold text-ivory-light">
              {disciplineInsight.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-ivory-border/80">
              {disciplineInsight.body}
            </p>
          </LuxuryCard>
        </div>
      </section>

      <BalanceConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
      />
      <AddEntryModal
        isOpen={isEntryModalOpen}
        onClose={() => setIsEntryModalOpen(false)}
      />
    </div>
  );
}
