"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CreditCard as CreditCardIcon, Landmark, Layers, X } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR } from "@/lib/format";
import { useMoneyMate } from "@/lib/MoneyMateContext";
import type {
  BankAccount,
  BnplApp,
  BnplProvider,
  CreditCard,
  InstrumentType,
} from "@/types/finance";

export type InstrumentEditTarget =
  | { kind: "BANK"; item?: BankAccount }
  | { kind: "CC"; item?: CreditCard }
  | { kind: "BNPL"; item?: BnplApp };

export interface EditInstrumentModalProps {
  target: InstrumentEditTarget | null;
  onClose: () => void;
}

const BNPL_PROVIDERS: BnplProvider[] = [
  "NAVI",
  "SLICE",
  "LAZYPAY",
  "SNAPMINT",
  "SIMPL",
  "PAYTM_POSTPAID",
];

const BNPL_PROVIDER_LABELS: Record<BnplProvider, string> = {
  NAVI: "Navi",
  SLICE: "Slice",
  LAZYPAY: "LazyPay",
  SNAPMINT: "Snapmint",
  SIMPL: "Simpl",
  PAYTM_POSTPAID: "Paytm Postpaid",
};

const BNPL_NAME_PLACEHOLDERS: Record<BnplProvider, string> = {
  NAVI: "e.g. Navi Cash / EMI",
  SLICE: "e.g. Slice Borrow",
  LAZYPAY: "e.g. LazyPay PayLater",
  SNAPMINT: "e.g. Snapmint EMI",
  SIMPL: "e.g. Simpl PayLater",
  PAYTM_POSTPAID: "e.g. Paytm Postpaid",
};

const KIND_META: Record<
  InstrumentType,
  { addTitle: string; editTitle: string; icon: typeof Landmark }
> = {
  BANK: {
    addTitle: "Add Bank / UPI Account",
    editTitle: "Edit Bank / UPI Account",
    icon: Landmark,
  },
  CC: {
    addTitle: "Add Credit Card",
    editTitle: "Edit Credit Card",
    icon: CreditCardIcon,
  },
  BNPL: {
    addTitle: "Add BNPL / EMI App",
    editTitle: "Edit BNPL / EMI App",
    icon: Layers,
  },
};

function EditInstrumentForm({
  target,
  onClose,
}: {
  target: InstrumentEditTarget;
  onClose: () => void;
}) {
  const {
    addBankAccount,
    updateBankAccount,
    addCreditCard,
    updateCreditCard,
    addBnplApp,
    updateBnplApp,
  } = useMoneyMate();
  const { showToast } = useToast();

  const isEdit = Boolean(target.item);
  const meta = KIND_META[target.kind];
  const Icon = meta.icon;

  // Bank fields
  const bankItem = target.kind === "BANK" ? target.item : undefined;
  const [bankName, setBankName] = useState(bankItem?.name ?? "");
  const [bankLast4, setBankLast4] = useState(bankItem?.last4 ?? "");
  const [bankUpi, setBankUpi] = useState(bankItem?.upiId ?? "");
  const [bankOpening, setBankOpening] = useState(
    bankItem !== undefined ? String(bankItem.openingBalance) : "",
  );
  const [bankPrimary, setBankPrimary] = useState(Boolean(bankItem?.isPrimary));

  // Credit Card fields
  const ccItem = target.kind === "CC" ? target.item : undefined;
  const [ccName, setCcName] = useState(ccItem?.name ?? "");
  const [ccLast4, setCcLast4] = useState(ccItem?.last4 ?? "");
  const [ccLimit, setCcLimit] = useState(
    ccItem !== undefined ? String(ccItem.limit) : "",
  );
  const [ccUsed, setCcUsed] = useState(
    ccItem !== undefined ? String(ccItem.used) : "",
  );
  const [ccDueDay, setCcDueDay] = useState(String(ccItem?.dueDateDay ?? 5));
  const [ccCycleDay, setCcCycleDay] = useState(
    String(ccItem?.billingCycleDay ?? 18),
  );

  // BNPL fields
  const bnplItem = target.kind === "BNPL" ? target.item : undefined;
  const [bnplProvider, setBnplProvider] = useState<BnplProvider>(
    bnplItem?.provider ?? "NAVI",
  );
  const [bnplName, setBnplName] = useState(bnplItem?.name ?? "");
  const [bnplLimit, setBnplLimit] = useState(
    bnplItem !== undefined ? String(bnplItem.limit) : "",
  );
  const [bnplUsed, setBnplUsed] = useState(
    bnplItem !== undefined ? String(bnplItem.used) : "",
  );
  const [bnplDueDay, setBnplDueDay] = useState(
    String(bnplItem?.dueDateDay ?? 5),
  );
  const [bnplEmi, setBnplEmi] = useState(
    bnplItem?.activeEmiMonthly !== undefined
      ? String(bnplItem.activeEmiMonthly)
      : "",
  );
  const [bnplNote, setBnplNote] = useState(bnplItem?.note ?? "");

  const [error, setError] = useState("");

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (target.kind === "BANK") {
      const opening = Number.parseFloat(bankOpening);
      if (!bankName.trim() || !/^\d{4}$/.test(bankLast4.trim())) {
        setError("Enter a bank name and exact 4-digit account suffix.");
        return;
      }
      if (!Number.isFinite(opening) || opening < 0) {
        setError("Opening balance must be ₹0 or greater.");
        return;
      }

      const payload = {
        name: bankName.trim(),
        last4: bankLast4.trim(),
        upiId: bankUpi.trim() || undefined,
        openingBalance: opening,
        isPrimary: bankPrimary,
      };

      if (bankItem) {
        updateBankAccount(bankItem.id, payload);
        showToast({
          title: `Updated ${payload.name}`,
          description: `Opening ${formatINR(opening)} •• ${payload.last4}`,
        });
      } else {
        addBankAccount(payload);
        showToast({
          title: `Added ${payload.name}`,
          description: `Opening ${formatINR(opening)} •• ${payload.last4}`,
        });
      }
      onClose();
      return;
    }

    if (target.kind === "CC") {
      const limit = Number.parseFloat(ccLimit);
      const used = ccUsed.trim() ? Number.parseFloat(ccUsed) : 0;
      const dueDateDay = Number.parseInt(ccDueDay, 10);
      const billingCycleDay = Number.parseInt(ccCycleDay, 10);

      if (!ccName.trim() || !/^\d{4}$/.test(ccLast4.trim())) {
        setError("Enter a card name and exact 4-digit card suffix.");
        return;
      }
      if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(used) || used < 0) {
        setError("Enter a valid credit limit (> ₹0) and non-negative used balance.");
        return;
      }
      if (
        !Number.isInteger(dueDateDay) ||
        dueDateDay < 1 ||
        dueDateDay > 31 ||
        !Number.isInteger(billingCycleDay) ||
        billingCycleDay < 1 ||
        billingCycleDay > 31
      ) {
        setError("Due date and billing cycle days must be between 1 and 31.");
        return;
      }

      const payload = {
        name: ccName.trim(),
        last4: ccLast4.trim(),
        limit,
        used,
        dueDateDay,
        billingCycleDay,
      };

      if (ccItem) {
        updateCreditCard(ccItem.id, payload);
        showToast({
          title: `Updated ${payload.name}`,
          description: `Limit ${formatINR(limit)} • Used ${formatINR(used)}`,
        });
      } else {
        addCreditCard(payload);
        showToast({
          title: `Added ${payload.name}`,
          description: `Limit ${formatINR(limit)} •• ${payload.last4}`,
        });
      }
      onClose();
      return;
    }

    // BNPL
    const limit = Number.parseFloat(bnplLimit);
    const used = bnplUsed.trim() ? Number.parseFloat(bnplUsed) : 0;
    const dueDateDay = Number.parseInt(bnplDueDay, 10);
    const emiMonthly = bnplEmi.trim() ? Number.parseFloat(bnplEmi) : undefined;

    if (!bnplName.trim()) {
      setError("Enter a BNPL / EMI app display name.");
      return;
    }
    if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(used) || used < 0) {
      setError("Enter a valid limit (> ₹0) and non-negative used balance.");
      return;
    }
    if (!Number.isInteger(dueDateDay) || dueDateDay < 1 || dueDateDay > 31) {
      setError("Due date day must be between 1 and 31.");
      return;
    }
    if (emiMonthly !== undefined && (!Number.isFinite(emiMonthly) || emiMonthly < 0)) {
      setError("Monthly EMI must be ₹0 or greater.");
      return;
    }

    const payload = {
      provider: bnplProvider,
      name: bnplName.trim(),
      limit,
      used,
      dueDateDay,
      activeEmiMonthly: emiMonthly && emiMonthly > 0 ? emiMonthly : undefined,
      note: bnplNote.trim() || undefined,
    };

    if (bnplItem) {
      updateBnplApp(bnplItem.id, payload);
      showToast({
        title: `Updated ${payload.name}`,
        description: `Limit ${formatINR(limit)} • Used ${formatINR(used)}`,
      });
    } else {
      addBnplApp(payload);
      showToast({
        title: `Added ${payload.name}`,
        description: `Approved limit ${formatINR(limit)}`,
      });
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-instrument-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-soft-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-ivory-border bg-ivory-card text-soft-black shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-soft-black px-5 py-4 text-ivory-light">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-burnt text-ivory-light">
              <Icon className="h-4 w-4" />
            </span>
            <h2
              id="edit-instrument-title"
              className="editorial-serif text-lg font-semibold leading-tight"
            >
              {isEdit ? meta.editTitle : meta.addTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close instrument editor"
            className="rounded-lg p-1.5 text-ivory-border/75 transition-colors hover:bg-soft-black-card hover:text-ivory-light"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {target.kind === "BANK" ? (
            <>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                  Account Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. HDFC Bank Savings Max"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 text-sm font-medium outline-none focus:border-burnt"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Last 4 Digits
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="4821"
                    value={bankLast4}
                    onChange={(e) => setBankLast4(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Opening Balance (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="e.g. 10000"
                    value={bankOpening}
                    onChange={(e) => setBankOpening(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                  Linked UPI ID (Optional)
                </label>
                <input
                  type="text"
                  placeholder="rounak@okhdfcbank"
                  value={bankUpi}
                  onChange={(e) => setBankUpi(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-xs font-medium outline-none focus:border-burnt"
                />
              </div>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5">
                <span className="text-xs font-semibold text-soft-black">
                  Set as Primary Auto-Minus Bank
                </span>
                <input
                  type="checkbox"
                  checked={bankPrimary}
                  onChange={(e) => setBankPrimary(e.target.checked)}
                  className="h-4 w-4 accent-burnt"
                />
              </label>
            </>
          ) : null}

          {target.kind === "CC" ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Card Name
                  </label>
                  <input
                    type="text"
                    placeholder="HDFC Millennia"
                    value={ccName}
                    onChange={(e) => setCcName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 text-sm font-medium outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Last 4
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="8834"
                    value={ccLast4}
                    onChange={(e) => setCcLast4(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Credit Limit (₹)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="e.g. 100000"
                    value={ccLimit}
                    onChange={(e) => setCcLimit(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Unbilled / Used (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0"
                    value={ccUsed}
                    onChange={(e) => setCcUsed(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Due Date Day (1–31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={ccDueDay}
                    onChange={(e) => setCcDueDay(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Billing Cycle Day
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={ccCycleDay}
                    onChange={(e) => setCcCycleDay(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
              </div>
            </>
          ) : null}

          {target.kind === "BNPL" ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Provider
                  </label>
                  <select
                    value={bnplProvider}
                    onChange={(e) =>
                      setBnplProvider(e.target.value as BnplProvider)
                    }
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-2.5 py-2.5 text-xs font-semibold outline-none focus:border-burnt"
                  >
                    {BNPL_PROVIDERS.map((p) => (
                      <option key={p} value={p}>
                        {BNPL_PROVIDER_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    App Display Name
                  </label>
                  <input
                    type="text"
                    placeholder={BNPL_NAME_PLACEHOLDERS[bnplProvider]}
                    value={bnplName}
                    onChange={(e) => setBnplName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 text-sm font-medium outline-none focus:border-burnt"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Approved Limit (₹)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="e.g. 25000"
                    value={bnplLimit}
                    onChange={(e) => setBnplLimit(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Used / Active EMI (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0"
                    value={bnplUsed}
                    onChange={(e) => setBnplUsed(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Due Date Day (1–31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={bnplDueDay}
                    onChange={(e) => setBnplDueDay(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                    Monthly EMI (₹, Optional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0"
                    value={bnplEmi}
                    onChange={(e) => setBnplEmi(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5 font-mono text-sm font-semibold outline-none focus:border-burnt"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-soft-black/75">
                  EMI / Line Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 3-month split EMI"
                  value={bnplNote}
                  onChange={(e) => setBnplNote(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2 text-xs font-medium outline-none focus:border-burnt"
                />
              </div>
            </>
          ) : null}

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
              {isEdit ? "Save Changes" : "Add Instrument"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Modal editor to customize or add Bank Accounts, Credit Cards, and BNPL / EMI lines.
 */
export function EditInstrumentModal({
  target,
  onClose,
}: EditInstrumentModalProps) {
  if (!target) return null;
  const itemId = target.item ? target.item.id : "new";
  return (
    <EditInstrumentForm
      key={`${target.kind}-${itemId}`}
      target={target}
      onClose={onClose}
    />
  );
}
