"use client";

import { useEffect, useState, type FormEvent } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { useMoneyMate } from "@/lib/MoneyMateContext";
import { formatINR } from "@/lib/format";
import { useToast } from "@/components/ui/ToastProvider";

export interface BalanceConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface BalanceConfigFormProps {
  hasBankAccount: boolean;
  bankId: string;
  bankLabel: string;
  initialOpeningBalance: number;
  initialDailyLimit: number;
  initialRolloverEnabled: boolean;
  onClose: () => void;
}

function BalanceConfigForm({
  hasBankAccount,
  bankId,
  bankLabel,
  initialOpeningBalance,
  initialDailyLimit,
  initialRolloverEnabled,
  onClose,
}: BalanceConfigFormProps) {
  const { updateConfig } = useMoneyMate();
  const { showToast } = useToast();

  const [openingBalance, setOpeningBalance] = useState(
    String(initialOpeningBalance),
  );
  const [dailyLimit, setDailyLimit] = useState(String(initialDailyLimit));
  const [rolloverEnabled, setRolloverEnabled] = useState(initialRolloverEnabled);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsedOpening = Number.parseFloat(openingBalance);
    const parsedDaily = Number.parseFloat(dailyLimit);

    if (hasBankAccount && (!Number.isFinite(parsedOpening) || parsedOpening < 0)) {
      setError("Please enter a valid non-negative Opening Bank Balance.");
      return;
    }
    if (!Number.isFinite(parsedDaily) || parsedDaily <= 0) {
      setError("Daily Allowance must be greater than ₹0.");
      return;
    }

    updateConfig({
      ...(hasBankAccount
        ? { bankAccountId: bankId, openingBalance: parsedOpening }
        : {}),
      dailyLimit: parsedDaily,
      rolloverEnabled,
    });

    showToast({
      title: hasBankAccount
        ? "Balance & Daily Limit Updated"
        : "Daily Limit Updated",
      description: hasBankAccount
        ? `Opening ${formatINR(parsedOpening)} • Daily target ${formatINR(parsedDaily)}/day`
        : `Daily target ${formatINR(parsedDaily)}/day`,
      variant: "success",
    });

    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="balance-config-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-soft-black/70 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-ivory-border bg-ivory-card text-soft-black shadow-2xl overflow-hidden"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 bg-soft-black px-5 py-4 text-ivory-light">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-burnt text-ivory-light">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="balance-config-title"
                className="editorial-serif text-lg font-semibold leading-tight"
              >
                Set Balance &amp; Daily Limit
              </h2>
              <p className="text-[11px] text-ivory-border/75">{bankLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-ivory-border/75 transition-colors hover:bg-soft-black-card hover:text-ivory-light"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {hasBankAccount ? (
            <div>
              <label
                htmlFor="opening-balance-input"
                className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
              >
                Opening Bank Balance (₹)
              </label>
              <input
                id="opening-balance-input"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={openingBalance}
                onChange={(event) => {
                  setOpeningBalance(event.target.value);
                  setError("");
                }}
                className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-base font-semibold text-soft-black outline-none focus:border-burnt"
              />
            </div>
          ) : (
            <p className="rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 text-xs font-medium text-soft-black/75">
              No bank account linked yet — add one in{" "}
              <strong className="text-soft-black">Accounts &amp; BNPL</strong> to
              set an opening balance.
            </p>
          )}

          <div>
            <label
              htmlFor="daily-limit-input"
              className="block text-xs font-semibold tracking-wide uppercase text-soft-black/75"
            >
              Daily Safe-to-Spend Allowance (₹ / day)
            </label>
            <input
              id="daily-limit-input"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={dailyLimit}
              onChange={(event) => {
                setDailyLimit(event.target.value);
                setError("");
              }}
              className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-base font-semibold text-soft-black outline-none focus:border-burnt"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-3">
            <div>
              <p className="text-sm font-semibold text-soft-black">
                IST Unused Budget Rollover
              </p>
              <p className="text-xs text-soft-black/65">
                Carry unspent daily allowance into tomorrow&apos;s safe limit.
              </p>
            </div>
            <input
              type="checkbox"
              checked={rolloverEnabled}
              onChange={(event) => setRolloverEnabled(event.target.checked)}
              className="h-4 w-4 accent-burnt"
            />
          </label>

          {error ? (
            <p className="rounded-lg bg-burnt/10 px-3 py-2 text-xs font-semibold text-burnt-dark">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-ivory-border bg-ivory-light px-4 py-2 text-xs font-semibold text-soft-black transition-colors hover:border-soft-black/40"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-burnt px-4 py-2 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Modal dialog allowing Rounak to configure Opening Bank Balance and Daily Allowance.
 */
export function BalanceConfigModal({
  isOpen,
  onClose,
}: BalanceConfigModalProps) {
  const { state } = useMoneyMate();

  if (!isOpen) {
    return null;
  }

  const primaryBank =
    state.bankAccounts.find((b) => b.isPrimary) ?? state.bankAccounts[0];

  return (
    <BalanceConfigForm
      key={`${primaryBank?.id ?? "nobank"}-${primaryBank?.openingBalance ?? 0}-${state.dailyConfig.dailyLimit}`}
      hasBankAccount={Boolean(primaryBank)}
      bankId={primaryBank?.id ?? ""}
      bankLabel={
        primaryBank
          ? `${primaryBank.name} •• ${primaryBank.last4}`
          : "Daily Allowance Settings"
      }
      initialOpeningBalance={primaryBank?.openingBalance ?? 0}
      initialDailyLimit={state.dailyConfig.dailyLimit}
      initialRolloverEnabled={state.dailyConfig.rolloverEnabled}
      onClose={onClose}
    />
  );
}
