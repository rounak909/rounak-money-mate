"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, CreditCard, ReceiptIndianRupee, X } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR } from "@/lib/format";
import { useMoneyMate } from "@/lib/MoneyMateContext";
import type { InstrumentType, TransactionCategory } from "@/types/finance";

export type EntryModalMode = "EXPENSE" | "INCOME" | "REPAYMENT";

export interface AddEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: EntryModalMode;
  initialTab?: EntryModalMode;
  initialInstrumentId?: string;
}

const EXPENSE_CATEGORIES: TransactionCategory[] = [
  "Food & Dining",
  "Groceries",
  "Shopping",
  "Transport",
  "Bills & Utilities",
  "Subscriptions",
  "EMI & BNPL",
  "Health & Wellness",
  "Entertainment",
  "Other",
];

const INCOME_PRESETS: Array<{ label: string; category: TransactionCategory }> = [
  { label: "Salary", category: "Salary & Income" },
  { label: "Freelance", category: "Salary & Income" },
  { label: "Refund", category: "Refund & Cashback" },
  { label: "Cashback", category: "Refund & Cashback" },
];

const FEE_LABEL_SUGGESTIONS = [
  "5% GST + Platform Fee",
  "2.5% EMI Cut",
  "18% GST & Processing",
  "Handling & Surge Fee",
];

function AddEntryForm({
  initialMode,
  initialInstrumentId,
  onClose,
}: {
  initialMode: EntryModalMode;
  initialInstrumentId?: string;
  onClose: () => void;
}) {
  const { state, bankBalancesById, addTransaction, addIncome, logRepayment } =
    useMoneyMate();
  const { showToast } = useToast();

  const primaryBank =
    state.bankAccounts.find((b) => b.isPrimary) ?? state.bankAccounts[0];
  const primaryBankId = primaryBank?.id ?? "bank-hdfc-4821";

  const resolvedInstrumentKey = (() => {
    if (!initialInstrumentId) return `BANK:${primaryBankId}`;
    if (state.creditCards.some((c) => c.id === initialInstrumentId)) {
      return `CC:${initialInstrumentId}`;
    }
    if (state.bnplApps.some((a) => a.id === initialInstrumentId)) {
      return `BNPL:${initialInstrumentId}`;
    }
    if (state.bankAccounts.some((b) => b.id === initialInstrumentId)) {
      return `BANK:${initialInstrumentId}`;
    }
    return `BANK:${primaryBankId}`;
  })();

  const resolvedDebtTarget = (() => {
    if (initialInstrumentId) {
      if (state.creditCards.some((c) => c.id === initialInstrumentId)) {
        return `CC:${initialInstrumentId}`;
      }
      if (state.bnplApps.some((a) => a.id === initialInstrumentId)) {
        return `BNPL:${initialInstrumentId}`;
      }
    }
    return state.creditCards[0]
      ? `CC:${state.creditCards[0].id}`
      : state.bnplApps[0]
        ? `BNPL:${state.bnplApps[0].id}`
        : "";
  })();

  const [mode, setMode] = useState<EntryModalMode>(initialMode);
  const [error, setError] = useState("");

  // Expense state
  const [expMerchant, setExpMerchant] = useState("");
  const [expBaseAmount, setExpBaseAmount] = useState("");
  const [expFeeAmount, setExpFeeAmount] = useState("");
  const [expFeeLabel, setExpFeeLabel] = useState("5% GST + Platform Fee");
  const [expCategory, setExpCategory] =
    useState<TransactionCategory>("Food & Dining");
  const [expInstrumentKey, setExpInstrumentKey] = useState(
    resolvedInstrumentKey,
  );
  const [expNote, setExpNote] = useState("");

  // Income state
  const [incSource, setIncSource] = useState("Freelance");
  const [incCategory, setIncCategory] =
    useState<TransactionCategory>("Salary & Income");
  const [incAmount, setIncAmount] = useState("");
  const [incBankId, setIncBankId] = useState(primaryBankId);

  // Repayment state
  const [repayTargetKey, setRepayTargetKey] = useState(resolvedDebtTarget);
  const [repayAmount, setRepayAmount] = useState("");
  const [repayFee, setRepayFee] = useState("");
  const [repayBankId, setRepayBankId] = useState(primaryBankId);
  const [repayNote, setRepayNote] = useState("");

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const allInstrumentOptions = useMemo(() => {
    const banks = state.bankAccounts.map((b) => ({
      key: `BANK:${b.id}`,
      label: `${b.name} •• ${b.last4} (Bank / UPI)`,
    }));
    const cards = state.creditCards.map((c) => ({
      key: `CC:${c.id}`,
      label: `${c.name} •• ${c.last4} (Credit Card)`,
    }));
    const bnpls = state.bnplApps.map((a) => ({
      key: `BNPL:${a.id}`,
      label: `${a.name} (BNPL / EMI)`,
    }));
    return [...banks, ...cards, ...bnpls];
  }, [state.bankAccounts, state.creditCards, state.bnplApps]);

  const debtTargets = useMemo(() => {
    const cards = state.creditCards.map((c) => ({
      key: `CC:${c.id}`,
      type: "CC" as const,
      id: c.id,
      label: `${c.name} •• ${c.last4} (Used ${formatINR(c.used)})`,
      used: c.used,
    }));
    const bnpls = state.bnplApps.map((a) => ({
      key: `BNPL:${a.id}`,
      type: "BNPL" as const,
      id: a.id,
      label: `${a.name} (Used ${formatINR(a.used)})`,
      used: a.used,
    }));
    return [...cards, ...bnpls];
  }, [state.creditCards, state.bnplApps]);

  const selectedDebtTarget =
    debtTargets.find((t) => t.key === repayTargetKey) ?? debtTargets[0];

  const expParsedBase = Number.parseFloat(expBaseAmount) || 0;
  const expParsedFee = Number.parseFloat(expFeeAmount) || 0;
  const expTotalPreview = Math.max(0, expParsedBase + expParsedFee);

  const repayParsedPrincipal = Number.parseFloat(repayAmount) || 0;
  const repayParsedFee = Number.parseFloat(repayFee) || 0;
  const repayTotalPreview = Math.max(0, repayParsedPrincipal + repayParsedFee);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (mode === "EXPENSE") {
      if (allInstrumentOptions.length === 0) {
        setError("Add a Bank, Credit Card, or BNPL line in Accounts & BNPL first.");
        return;
      }
      if (!expMerchant.trim()) {
        setError("Please enter a merchant or expense title.");
        return;
      }
      if (!Number.isFinite(expParsedBase) || expParsedBase <= 0) {
        setError("Base amount must be greater than ₹0.");
        return;
      }
      if (!Number.isFinite(expParsedFee) || expParsedFee < 0) {
        setError("Extra tax / fee must be ₹0 or positive.");
        return;
      }

      const [instTypeRaw, instId] = expInstrumentKey.split(":");
      const instrumentType = (instTypeRaw as InstrumentType) || "BANK";

      const created = addTransaction({
        type: "EXPENSE",
        merchant: expMerchant.trim(),
        amount: expTotalPreview,
        baseAmount: expParsedBase,
        feeOrTaxAmount: expParsedFee,
        ...(expParsedFee > 0 && expFeeLabel.trim()
          ? { feeLabel: expFeeLabel.trim() }
          : {}),
        category: expCategory,
        instrumentType,
        instrumentId: instId || primaryBankId,
        ...(expNote.trim() ? { ref: expNote.trim() } : {}),
        autoCaptured: false,
      });

      showToast({
        title: `Expense Logged: ${formatINR(created.amount)}`,
        description: `${created.merchant} • ${created.instrumentName}`,
        variant: "success",
      });
      onClose();
      return;
    }

    if (mode === "INCOME") {
      if (state.bankAccounts.length === 0) {
        setError("Add a Bank Account in Accounts & BNPL before logging income.");
        return;
      }
      const parsedInc = Number.parseFloat(incAmount);
      if (!incSource.trim()) {
        setError("Please enter an income source.");
        return;
      }
      if (!Number.isFinite(parsedInc) || parsedInc <= 0) {
        setError("Income amount must be greater than ₹0.");
        return;
      }

      const created = addIncome({
        merchant: incSource.trim(),
        amount: parsedInc,
        bankAccountId: incBankId,
        category: incCategory,
      });

      showToast({
        title: `Income Added: ${formatINR(created.amount, { showSign: true })}`,
        description: `${created.merchant} credited to ${created.instrumentName}`,
        variant: "success",
      });
      onClose();
      return;
    }

    // REPAYMENT mode
    if (!selectedDebtTarget) {
      setError("Add a Credit Card or BNPL line in Accounts & BNPL first.");
      return;
    }
    if (state.bankAccounts.length === 0) {
      setError("Add a source Bank Account in Accounts & BNPL first.");
      return;
    }
    if (!Number.isFinite(repayParsedPrincipal) || repayParsedPrincipal <= 0) {
      setError("Repayment amount must be greater than ₹0.");
      return;
    }
    if (!Number.isFinite(repayParsedFee) || repayParsedFee < 0) {
      setError("Late or processing fee cannot be negative.");
      return;
    }

    const created = logRepayment({
      instrumentType: selectedDebtTarget.type,
      instrumentId: selectedDebtTarget.id,
      amount: repayParsedPrincipal,
      feeOrTaxAmount: repayParsedFee,
      sourceBankAccountId: repayBankId,
      note: repayNote.trim() || undefined,
    });

    showToast({
      title: `Bill Paid: ${formatINR(created.amount)}`,
      description: `Reduced ${selectedDebtTarget.type === "CC" ? "Card" : "BNPL"} used by ${formatINR(created.baseAmount)} & deducted from bank`,
      variant: "success",
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-entry-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-soft-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-ivory-border bg-ivory-card text-soft-black shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-soft-black px-5 py-4 text-ivory-light border-b border-soft-black-border">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-burnt text-ivory-light">
              <ReceiptIndianRupee className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="add-entry-modal-title"
                className="editorial-serif text-lg font-semibold leading-tight"
              >
                Log Ledger Entry
              </h2>
              <p className="text-[11px] text-ivory-border/75">
                Expense • Income • Card / BNPL Bill Repayment
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close entry modal"
            className="rounded-lg p-1.5 text-ivory-border/75 transition-colors hover:bg-soft-black-card hover:text-ivory-light"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3-Mode Tab Bar */}
        <div className="grid grid-cols-3 gap-1.5 bg-soft-black px-5 pb-4">
          <button
            type="button"
            onClick={() => {
              setMode("EXPENSE");
              setError("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
              mode === "EXPENSE"
                ? "bg-burnt text-ivory-light"
                : "bg-soft-black-card text-ivory-border/80 hover:text-ivory-light"
            }`}
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            <span>Expense</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("INCOME");
              setError("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
              mode === "INCOME"
                ? "bg-burnt text-ivory-light"
                : "bg-soft-black-card text-ivory-border/80 hover:text-ivory-light"
            }`}
          >
            <ArrowDownLeft className="h-3.5 w-3.5" />
            <span>Income</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("REPAYMENT");
              setError("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
              mode === "REPAYMENT"
                ? "bg-burnt text-ivory-light"
                : "bg-soft-black-card text-ivory-border/80 hover:text-ivory-light"
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            <span>Pay Bill</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {mode === "EXPENSE" ? (
            <>
              <div>
                <label
                  htmlFor="entry-exp-merchant"
                  className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                >
                  Merchant / Spend Title
                </label>
                <input
                  id="entry-exp-merchant"
                  type="text"
                  placeholder="e.g. Swiggy, Flipkart, Metro"
                  value={expMerchant}
                  onChange={(e) => setExpMerchant(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 text-sm font-medium text-soft-black outline-none focus:border-burnt"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="entry-exp-base"
                    className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                  >
                    Base Amount (₹)
                  </label>
                  <input
                    id="entry-exp-base"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="228"
                    value={expBaseAmount}
                    onChange={(e) => setExpBaseAmount(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold text-soft-black outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label
                    htmlFor="entry-exp-fee"
                    className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                  >
                    Extra Tax / GST / Fee Cut (₹)
                  </label>
                  <input
                    id="entry-exp-fee"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0"
                    value={expFeeAmount}
                    onChange={(e) => setExpFeeAmount(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold text-soft-black outline-none focus:border-burnt"
                  />
                </div>
              </div>

              {expParsedFee > 0 ? (
                <div>
                  <label
                    htmlFor="entry-exp-feelabel"
                    className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                  >
                    Fee / Tax Label
                  </label>
                  <input
                    id="entry-exp-feelabel"
                    type="text"
                    value={expFeeLabel}
                    onChange={(e) => setExpFeeLabel(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2 text-xs font-medium text-soft-black outline-none focus:border-burnt"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {FEE_LABEL_SUGGESTIONS.map((label) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setExpFeeLabel(label)}
                        className="rounded-full border border-ivory-border bg-ivory-light px-2.5 py-0.5 text-[10px] font-semibold text-soft-black/80 hover:border-burnt"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="entry-exp-cat"
                    className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                  >
                    Category
                  </label>
                  <select
                    id="entry-exp-cat"
                    value={expCategory}
                    onChange={(e) =>
                      setExpCategory(e.target.value as TransactionCategory)
                    }
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3 py-2.5 text-xs font-semibold text-soft-black outline-none focus:border-burnt"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="entry-exp-inst"
                    className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                  >
                    Payment Instrument
                  </label>
                  <select
                    id="entry-exp-inst"
                    value={expInstrumentKey}
                    onChange={(e) => setExpInstrumentKey(e.target.value)}
                    disabled={allInstrumentOptions.length === 0}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3 py-2.5 text-xs font-semibold text-soft-black outline-none focus:border-burnt disabled:opacity-60"
                  >
                    {allInstrumentOptions.length === 0 ? (
                      <option value="">No instruments added yet</option>
                    ) : (
                      allInstrumentOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="entry-exp-note"
                  className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                >
                  Notes / Reference (Optional)
                </label>
                <input
                  id="entry-exp-note"
                  type="text"
                  placeholder="e.g. Dinner with team or UPI Ref"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2 text-xs font-medium text-soft-black outline-none focus:border-burnt"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl bg-soft-black px-4 py-3 text-ivory-light">
                <span className="text-xs text-ivory-border/80">
                  Total Expense (Base + Tax/Fee)
                </span>
                <span className="font-mono tabular-nums text-base font-bold">
                  {formatINR(expTotalPreview)}
                </span>
              </div>
            </>
          ) : null}

          {mode === "INCOME" ? (
            <>
              <div>
                <p className="text-xs font-semibold tracking-wide uppercase text-soft-black/75">
                  Quick Income Source
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {INCOME_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setIncSource(preset.label);
                        setIncCategory(preset.category);
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        incSource === preset.label
                          ? "bg-burnt text-ivory-light"
                          : "border border-ivory-border bg-ivory-light text-soft-black hover:border-burnt"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="entry-inc-source"
                  className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                >
                  Income Description / Source
                </label>
                <input
                  id="entry-inc-source"
                  type="text"
                  placeholder="e.g. Monthly Salary, Design Retainer"
                  value={incSource}
                  onChange={(e) => setIncSource(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 text-sm font-medium text-soft-black outline-none focus:border-burnt"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="entry-inc-amount"
                    className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                  >
                    Amount Credited (₹)
                  </label>
                  <input
                    id="entry-inc-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="25000"
                    value={incAmount}
                    onChange={(e) => setIncAmount(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold text-soft-black outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label
                    htmlFor="entry-inc-bank"
                    className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                  >
                    Target Bank Account
                  </label>
                  <select
                    id="entry-inc-bank"
                    value={incBankId}
                    onChange={(e) => setIncBankId(e.target.value)}
                    disabled={state.bankAccounts.length === 0}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3 py-2.5 text-xs font-semibold text-soft-black outline-none focus:border-burnt disabled:opacity-60"
                  >
                    {state.bankAccounts.length === 0 ? (
                      <option value="">No bank accounts added yet</option>
                    ) : (
                      state.bankAccounts.map((bank) => (
                        <option key={bank.id} value={bank.id}>
                          {bank.name} •• {bank.last4} (Bal{" "}
                          {formatINR(bankBalancesById[bank.id] ?? bank.openingBalance)})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
            </>
          ) : null}

          {mode === "REPAYMENT" ? (
            <>
              <div>
                <label
                  htmlFor="entry-repay-target"
                  className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                >
                  Credit Card or BNPL Line to Pay
                </label>
                <select
                  id="entry-repay-target"
                  value={repayTargetKey}
                  onChange={(e) => setRepayTargetKey(e.target.value)}
                  disabled={debtTargets.length === 0}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3 py-2.5 text-xs font-semibold text-soft-black outline-none focus:border-burnt disabled:opacity-60"
                >
                  {debtTargets.length === 0 ? (
                    <option value="">No Credit Cards or BNPL lines added yet</option>
                  ) : (
                    debtTargets.map((target) => (
                      <option key={target.key} value={target.key}>
                        {target.label}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="entry-repay-amount"
                      className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                    >
                      Repayment Amount (₹)
                    </label>
                    {selectedDebtTarget && selectedDebtTarget.used > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setRepayAmount(String(selectedDebtTarget.used))
                        }
                        className="text-[11px] font-bold text-burnt hover:underline"
                      >
                        Pay Full Used
                      </button>
                    ) : null}
                  </div>
                  <input
                    id="entry-repay-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="2000"
                    value={repayAmount}
                    onChange={(e) => setRepayAmount(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold text-soft-black outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label
                    htmlFor="entry-repay-fee"
                    className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                  >
                    Optional Late / Processing Fee (₹)
                  </label>
                  <input
                    id="entry-repay-fee"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0"
                    value={repayFee}
                    onChange={(e) => setRepayFee(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold text-soft-black outline-none focus:border-burnt"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="entry-repay-bank"
                  className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                >
                  Source Bank Account (Debited)
                </label>
                <select
                  id="entry-repay-bank"
                  value={repayBankId}
                  onChange={(e) => setRepayBankId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3 py-2.5 text-xs font-semibold text-soft-black outline-none focus:border-burnt"
                >
                  {state.bankAccounts.map((bank) => (
                    <option key={bank.id} value={bank.id}>
                      {bank.name} •• {bank.last4} (Avail{" "}
                      {formatINR(bankBalancesById[bank.id] ?? bank.openingBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="entry-repay-note"
                  className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
                >
                  Repayment Note (Optional)
                </label>
                <input
                  id="entry-repay-note"
                  type="text"
                  placeholder="e.g. Monthly statement settlement"
                  value={repayNote}
                  onChange={(e) => setRepayNote(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2 text-xs font-medium text-soft-black outline-none focus:border-burnt"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl bg-soft-black px-4 py-3 text-ivory-light">
                <span className="text-xs text-ivory-border/80">
                  Bank Debit ({formatINR(repayParsedPrincipal)} Principal +{" "}
                  {formatINR(repayParsedFee)} Fee)
                </span>
                <span className="font-mono tabular-nums text-base font-bold">
                  {formatINR(repayTotalPreview)}
                </span>
              </div>
            </>
          ) : null}

          {error ? (
            <p className="rounded-xl bg-burnt/10 px-3.5 py-2 text-xs font-semibold text-burnt-dark">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-ivory-border bg-ivory-light px-4 py-2.5 text-xs font-semibold text-soft-black transition-colors hover:border-soft-black/40"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-burnt px-5 py-2.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
            >
              {mode === "EXPENSE"
                ? "Save Expense"
                : mode === "INCOME"
                  ? "Credit Income"
                  : "Pay Card / BNPL Bill"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * 3-mode Luxury Editorial modal for logging Expenses, Income, and Credit/BNPL Repayments.
 */
export function AddEntryModal({
  isOpen,
  onClose,
  initialMode,
  initialTab,
  initialInstrumentId,
}: AddEntryModalProps) {
  if (!isOpen) return null;
  const resolvedMode = initialTab ?? initialMode ?? "EXPENSE";
  return (
    <AddEntryForm
      key={`${resolvedMode}-${initialInstrumentId ?? "default"}`}
      initialMode={resolvedMode}
      initialInstrumentId={initialInstrumentId}
      onClose={onClose}
    />
  );
}
