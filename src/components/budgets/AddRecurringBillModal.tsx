"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarClock, X } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR } from "@/lib/format";
import { useMoneyMate } from "@/lib/MoneyMateContext";
import type { InstrumentType, TransactionCategory } from "@/types/finance";

export interface AddRecurringBillModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const BILL_CATEGORIES: TransactionCategory[] = [
  "Bills & Utilities",
  "Subscriptions",
  "EMI & BNPL",
  "Other",
];

function AddRecurringBillForm({ onClose }: { onClose: () => void }) {
  const { state, addRecurringBill } = useMoneyMate();
  const { showToast } = useToast();

  const primaryBankId =
    state.bankAccounts.find((b) => b.isPrimary)?.id ??
    state.bankAccounts[0]?.id ??
    "bank-hdfc-4821";

  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDateDay, setDueDateDay] = useState("15");
  const [category, setCategory] =
    useState<TransactionCategory>("Bills & Utilities");
  const [instrumentKey, setInstrumentKey] = useState(`BANK:${primaryBankId}`);
  const [autopay, setAutopay] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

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

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (instrumentOptions.length === 0) {
      setError("Add a Bank, Credit Card, or BNPL line in Accounts & BNPL first.");
      return;
    }

    const parsedAmount = Number.parseFloat(amount);
    const parsedDay = Number.parseInt(dueDateDay, 10);

    if (!name.trim()) {
      setError("Enter a recurring bill, subscription, or EMI name.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Amount must be greater than ₹0.");
      return;
    }
    if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      setError("Due date day must be between 1 and 31.");
      return;
    }

    const [instTypeRaw, instId] = instrumentKey.split(":");
    const created = addRecurringBill({
      name: name.trim(),
      amount: Math.round(parsedAmount * 100) / 100,
      dueDateDay: parsedDay,
      category,
      instrumentType: (instTypeRaw as InstrumentType) || "BANK",
      instrumentId: instId || primaryBankId,
      autopay,
    });

    showToast({
      title: `Added Recurring Bill: ${created.name}`,
      description: `${formatINR(created.amount)} due on day ${created.dueDateDay} each month`,
      variant: "success",
    });

    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-bill-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-soft-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-ivory-border bg-ivory-card text-soft-black shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 bg-soft-black px-5 py-4 text-ivory-light">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-burnt text-ivory-light">
              <CalendarClock className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="add-bill-title"
                className="editorial-serif text-lg font-semibold leading-tight"
              >
                Add Recurring Bill / EMI
              </h2>
              <p className="text-[11px] text-ivory-border/75">
                Track monthly utilities, OTT &amp; BNPL EMIs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recurring bill modal"
            className="rounded-lg p-1.5 text-ivory-border/75 transition-colors hover:bg-soft-black-card hover:text-ivory-light"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label
              htmlFor="bill-name-input"
              className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75"
            >
              Bill / Subscription / EMI Name
            </label>
            <input
              id="bill-name-input"
              type="text"
              placeholder="e.g. JioFiber Wi-Fi, Spotify Duo"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 text-sm font-medium outline-none focus:border-burnt"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="bill-amount-input"
                className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75"
              >
                Monthly Amount (₹)
              </label>
              <input
                id="bill-amount-input"
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                placeholder="999"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
              />
            </div>
            <div>
              <label
                htmlFor="bill-day-input"
                className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75"
              >
                Due Date Day (1–31)
              </label>
              <input
                id="bill-day-input"
                type="number"
                min="1"
                max="31"
                value={dueDateDay}
                onChange={(e) => setDueDateDay(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="bill-cat-select"
                className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75"
              >
                Category
              </label>
              <select
                id="bill-cat-select"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as TransactionCategory)
                }
                className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3 py-2.5 text-xs font-semibold outline-none focus:border-burnt"
              >
                {BILL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="bill-inst-select"
                className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75"
              >
                Instrument
              </label>
              <select
                id="bill-inst-select"
                value={instrumentKey}
                onChange={(e) => setInstrumentKey(e.target.value)}
                disabled={instrumentOptions.length === 0}
                className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3 py-2.5 text-xs font-semibold outline-none focus:border-burnt disabled:opacity-60"
              >
                {instrumentOptions.length === 0 ? (
                  <option value="">No instruments added yet</option>
                ) : (
                  instrumentOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5">
            <span className="text-xs font-semibold text-soft-black">
              Auto-Pay / Standing Instruction Enabled
            </span>
            <input
              type="checkbox"
              checked={autopay}
              onChange={(e) => setAutopay(e.target.checked)}
              className="h-4 w-4 accent-burnt"
            />
          </label>

          {error ? (
            <p className="rounded-xl bg-burnt/10 px-3 py-2 text-xs font-semibold text-burnt-dark">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-ivory-border bg-ivory-light px-4 py-2 text-xs font-semibold text-soft-black hover:border-soft-black/40"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-burnt px-4 py-2 text-xs font-semibold text-ivory-light hover:bg-burnt-dark"
            >
              Add Recurring Bill
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Modal for adding a new monthly recurring bill, subscription, or BNPL EMI.
 */
export function AddRecurringBillModal({
  isOpen,
  onClose,
}: AddRecurringBillModalProps) {
  if (!isOpen) return null;
  return <AddRecurringBillForm onClose={onClose} />;
}
