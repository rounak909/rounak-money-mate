"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  applyStatementUpdateToInstruments,
  applyTransactionToInstruments,
  computeBankAccountBalance,
  computeDailyAllowance,
  computeTotalLiquidBalance,
  create10kDemoState,
  createDefaultZeroState,
  getISTDateParts,
  getMergedMonthlyPnl,
} from "@/lib/financeEngine";
import { generateId } from "@/lib/id";
import { parseIndianFinanceSms, type ParsedSmsResult } from "@/lib/smsParser";
import type {
  BankAccount,
  BnplApp,
  CreditCard,
  DailyAllowanceConfig,
  DailyAllowanceSummary,
  InstrumentType,
  MoneyMateState,
  MonthlyPnlRecord,
  RecurringBill,
  Transaction,
  TransactionCategory,
  TransactionType,
} from "@/types/finance";

export const STORAGE_KEY = "money_mate_rounak_v1";

// Fixed deterministic reference date for SSR/initial render to keep Next.js prerendering hydration-safe.
const SSR_FALLBACK_DATE = new Date("2026-11-30T00:25:00+05:30");
const SSR_SEED_STATE: MoneyMateState = createDefaultZeroState(SSR_FALLBACK_DATE);

export interface NewTransactionInput {
  type: TransactionType;
  merchant: string;
  amount: number;
  baseAmount?: number;
  feeOrTaxAmount?: number;
  feeLabel?: string;
  category: TransactionCategory | string;
  instrumentType: InstrumentType;
  instrumentId: string;
  instrumentName?: string;
  sourceBankAccountId?: string;
  timestamp?: string;
  ref?: string;
  autoCaptured?: boolean;
  sourceSms?: string;
}

export interface AddIncomeInput {
  merchant: string;
  amount: number;
  bankAccountId?: string;
  category?: TransactionCategory | string;
  timestamp?: string;
  ref?: string;
}

export interface LogRepaymentInput {
  instrumentType: "CC" | "BNPL";
  instrumentId: string;
  /** Principal amount paid toward the card or BNPL used balance. */
  amount: number;
  /** Optional late fee or processing charge billed alongside repayment. */
  feeOrTaxAmount?: number;
  feeLabel?: string;
  sourceBankAccountId?: string;
  note?: string;
}

export interface UpdateConfigInput extends Partial<DailyAllowanceConfig> {
  openingBalance?: number;
  bankAccountId?: string;
}

export interface MoneyMateContextValue {
  state: MoneyMateState;
  isHydrated: boolean;
  cloudEnabled: boolean;
  isSyncingCloud: boolean;
  lastCloudSyncAt: string | null;
  cloudSyncError: string | null;
  liquidBankBalance: number;
  bankBalancesById: Record<string, number>;
  dailyAllowance: DailyAllowanceSummary;
  monthlyPnl: MonthlyPnlRecord[];
  addTransaction: (input: NewTransactionInput) => Transaction;
  deleteTransaction: (id: string) => void;
  addIncome: (input: AddIncomeInput) => Transaction;
  logRepayment: (input: LogRepaymentInput) => Transaction;
  updateConfig: (patch: UpdateConfigInput) => void;
  updateBankAccount: (id: string, updates: Partial<Omit<BankAccount, "id">>) => void;
  addBankAccount: (account: Omit<BankAccount, "id">) => BankAccount;
  deleteBankAccount: (id: string) => void;
  updateCreditCard: (id: string, updates: Partial<Omit<CreditCard, "id">>) => void;
  addCreditCard: (card: Omit<CreditCard, "id">) => CreditCard;
  deleteCreditCard: (id: string) => void;
  updateBnplApp: (id: string, updates: Partial<Omit<BnplApp, "id">>) => void;
  addBnplApp: (app: Omit<BnplApp, "id">) => BnplApp;
  deleteBnplApp: (id: string) => void;
  addRecurringBill: (bill: Omit<RecurringBill, "id">) => RecurringBill;
  deleteRecurringBill: (id: string) => void;
  markRecurringBillPaid: (
    id: string,
    logTransaction?: boolean,
  ) => { bill?: RecurringBill; transaction?: Transaction };
  parseAndAddSms: (
    rawSms: string,
  ) => ParsedSmsResult & { addedTransaction?: Transaction };
  syncWebhookQueue: () => Promise<{
    syncedCount: number;
    transactions: Transaction[];
  }>;
  syncCloudNow: () => Promise<{
    syncedCount: number;
    transactions: Transaction[];
    cloudEnabled: boolean;
  }>;
  resetTo10kDemo: () => void;
  clearDemoTransactions: () => void;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => { success: boolean; error?: string };
}

const MoneyMateContext = createContext<MoneyMateContextValue | null>(null);

function isValidMoneyMateState(candidate: unknown): candidate is MoneyMateState {
  if (!candidate || typeof candidate !== "object") return false;
  const obj = candidate as Record<string, unknown>;
  return (
    Array.isArray(obj.bankAccounts) &&
    Array.isArray(obj.creditCards) &&
    Array.isArray(obj.bnplApps) &&
    Array.isArray(obj.transactions) &&
    typeof obj.dailyConfig === "object" &&
    obj.dailyConfig !== null
  );
}

// Module-level external store backed by localStorage for hydration-safe React 19 sync.
let clientStateCache: MoneyMateState | null = null;
let clientReferenceDate: Date = SSR_FALLBACK_DATE;
const listeners = new Set<() => void>();

// Module-level cloud sync coordination (active only when Supabase env vars are configured).
interface CloudSyncSnapshot {
  cloudEnabled: boolean;
  isSyncingCloud: boolean;
  lastCloudSyncAt: string | null;
  cloudSyncError: string | null;
}

const DEFAULT_CLOUD_STATUS: CloudSyncSnapshot = {
  cloudEnabled: false,
  isSyncingCloud: false,
  lastCloudSyncAt: null,
  cloudSyncError: null,
};

let cloudStatusCache: CloudSyncSnapshot = DEFAULT_CLOUD_STATUS;
const cloudStatusListeners = new Set<() => void>();
let cloudEnabledFlag: boolean | null = null;
let cloudSaveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingCloudSaveState: MoneyMateState | null = null;
let lastCloudPullTimestampMs = 0;
let localMutationVersion = 0;

function updateCloudStatus(patch: Partial<CloudSyncSnapshot>): void {
  cloudStatusCache = { ...cloudStatusCache, ...patch };
  for (const listener of cloudStatusListeners) {
    listener();
  }
}

function subscribeCloudStatus(listener: () => void): () => void {
  cloudStatusListeners.add(listener);
  return () => {
    cloudStatusListeners.delete(listener);
  };
}

function getCloudStatusSnapshot(): CloudSyncSnapshot {
  return cloudStatusCache;
}

function getServerCloudStatusSnapshot(): CloudSyncSnapshot {
  return DEFAULT_CLOUD_STATUS;
}

function hasAnyUserData(state: MoneyMateState): boolean {
  return (
    state.bankAccounts.length > 0 ||
    state.creditCards.length > 0 ||
    state.bnplApps.length > 0 ||
    state.transactions.length > 0 ||
    state.recurringBills.length > 0 ||
    state.historicalPnl.length > 0
  );
}

async function pushStateToCloud(state: MoneyMateState): Promise<void> {
  try {
    const response = await fetch("/api/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state }),
    });
    if (!response.ok) {
      updateCloudStatus({ cloudSyncError: "Cloud save failed." });
      return;
    }
    const data = (await response.json()) as {
      ok?: boolean;
      cloudEnabled?: boolean;
      updatedAt?: string | null;
    };
    if (data.cloudEnabled) {
      cloudEnabledFlag = true;
      updateCloudStatus({
        cloudEnabled: true,
        lastCloudSyncAt: data.updatedAt ?? new Date().toISOString(),
        cloudSyncError: null,
      });
    }
  } catch {
    updateCloudStatus({ cloudSyncError: "Network error while saving to cloud." });
  }
}

function scheduleCloudSave(next: MoneyMateState): void {
  if (typeof window === "undefined") return;
  if (cloudEnabledFlag !== true) return;

  pendingCloudSaveState = next;
  if (cloudSaveTimer) {
    clearTimeout(cloudSaveTimer);
  }
  cloudSaveTimer = setTimeout(() => {
    const stateToSave = pendingCloudSaveState;
    pendingCloudSaveState = null;
    cloudSaveTimer = null;
    if (stateToSave) {
      void pushStateToCloud(stateToSave);
    }
  }, 450);
}

function applyExternalCloudState(next: MoneyMateState): void {
  clientStateCache = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly.
  }
  notifyListeners();
}

async function performCloudPullFromServer(showSpinner: boolean): Promise<{
  syncedCount: number;
  transactions: Transaction[];
  cloudEnabled: boolean;
}> {
  if (showSpinner) {
    updateCloudStatus({ isSyncingCloud: true });
  }

  try {
    // Flush any pending debounced local mutation before pulling cloud state.
    if (cloudEnabledFlag === true && pendingCloudSaveState) {
      if (cloudSaveTimer) {
        clearTimeout(cloudSaveTimer);
        cloudSaveTimer = null;
      }
      const stateToFlush = pendingCloudSaveState;
      pendingCloudSaveState = null;
      await pushStateToCloud(stateToFlush);
    }

    // Capture mutation version right before network pull so any local edit/add/delete
    // started while GET /api/state is in flight is never overwritten by a stale response.
    const pullStartVersion = localMutationVersion;

    const response = await fetch("/api/state", {
      method: "GET",
      cache: "no-store",
    });

    if (!response.ok) {
      updateCloudStatus({ cloudSyncError: "Cloud sync check failed." });
      return {
        syncedCount: 0,
        transactions: [],
        cloudEnabled: cloudEnabledFlag === true,
      };
    }

    const data = (await response.json()) as {
      ok?: boolean;
      cloudEnabled?: boolean;
      state?: unknown;
      updatedAt?: string | null;
    };

    const enabled = Boolean(data.cloudEnabled);
    cloudEnabledFlag = enabled;

    if (!enabled) {
      updateCloudStatus({ cloudEnabled: false, cloudSyncError: null });
      return { syncedCount: 0, transactions: [], cloudEnabled: false };
    }

    if (localMutationVersion !== pullStartVersion) {
      // A newer local add/edit/delete occurred during GET /api/state — ignore stale cloud payload.
      scheduleCloudSave(readClientState());
      updateCloudStatus({ cloudEnabled: true, cloudSyncError: null });
      return { syncedCount: 0, transactions: [], cloudEnabled: true };
    }

    lastCloudPullTimestampMs = Date.now();

    if (isValidMoneyMateState(data.state)) {
      const prevIds = new Set(readClientState().transactions.map((t) => t.id));
      applyExternalCloudState(data.state);
      const addedTransactions = data.state.transactions.filter(
        (t) => !prevIds.has(t.id),
      );
      updateCloudStatus({
        cloudEnabled: true,
        lastCloudSyncAt:
          data.updatedAt ??
          data.state.lastSyncedAt ??
          new Date().toISOString(),
        cloudSyncError: null,
      });
      return {
        syncedCount: addedTransactions.length,
        transactions: addedTransactions,
        cloudEnabled: true,
      };
    }

    // Cloud row does not exist yet: seed Supabase if local browser already has real entries.
    if (data.state === null) {
      const local = readClientState();
      if (hasAnyUserData(local)) {
        await pushStateToCloud(local);
      } else {
        updateCloudStatus({
          cloudEnabled: true,
          lastCloudSyncAt: new Date().toISOString(),
          cloudSyncError: null,
        });
      }
    } else {
      updateCloudStatus({ cloudEnabled: true, cloudSyncError: null });
    }

    return { syncedCount: 0, transactions: [], cloudEnabled: true };
  } catch {
    updateCloudStatus({ cloudSyncError: "Network error during cloud sync." });
    return {
      syncedCount: 0,
      transactions: [],
      cloudEnabled: cloudEnabledFlag === true,
    };
  } finally {
    if (showSpinner) {
      updateCloudStatus({ isSyncingCloud: false });
    }
  }
}

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function readClientState(): MoneyMateState {
  if (clientStateCache !== null) {
    return clientStateCache;
  }

  clientReferenceDate = new Date();
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (isValidMoneyMateState(parsed)) {
        clientStateCache = parsed;
        return clientStateCache;
      }
    }
  } catch {
    // Fall back to fresh starter state if localStorage is unavailable or malformed.
  }

  clientStateCache = createDefaultZeroState(clientReferenceDate);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clientStateCache));
  } catch {
    // Ignore storage quota errors cleanly.
  }
  return clientStateCache;
}

function updateClientState(
  updater: (prev: MoneyMateState) => MoneyMateState,
): void {
  localMutationVersion += 1;
  const prev = readClientState();
  const next = updater(prev);
  clientStateCache = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly.
  }
  notifyListeners();
  scheduleCloudSave(next);
}

function subscribeStore(listener: () => void): () => void {
  listeners.add(listener);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      clientStateCache = null;
      listener();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }

  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function getClientSnapshot(): MoneyMateState {
  return readClientState();
}

function getServerSnapshot(): MoneyMateState {
  return SSR_SEED_STATE;
}

const emptySubscribe = () => () => {};

function resolveInstrumentName(
  state: MoneyMateState,
  instrumentType: InstrumentType,
  instrumentId: string,
): string {
  if (instrumentType === "BANK") {
    const bank = state.bankAccounts.find((b) => b.id === instrumentId);
    return bank ? `${bank.name} •• ${bank.last4}` : "Linked Bank Account";
  }
  if (instrumentType === "CC") {
    const card = state.creditCards.find((c) => c.id === instrumentId);
    return card ? `${card.name} •• ${card.last4}` : "Credit Card";
  }
  const bnpl = state.bnplApps.find((a) => a.id === instrumentId);
  return bnpl ? bnpl.name : "BNPL Credit Line";
}

function buildTransactionFromInput(
  state: MoneyMateState,
  input: NewTransactionInput,
): Transaction {
  const totalAmount = Math.max(0, Math.round(input.amount * 100) / 100);
  const fee = Math.max(
    0,
    Math.min(totalAmount, Math.round((input.feeOrTaxAmount ?? 0) * 100) / 100),
  );
  const base =
    input.baseAmount !== undefined
      ? Math.max(0, Math.round(input.baseAmount * 100) / 100)
      : Math.round((totalAmount - fee) * 100) / 100;

  return {
    id: generateId("tx"),
    type: input.type,
    merchant: input.merchant.trim() || "Transaction",
    amount: totalAmount,
    baseAmount: base,
    feeOrTaxAmount: fee,
    ...(fee > 0 && input.feeLabel ? { feeLabel: input.feeLabel } : {}),
    category: input.category,
    instrumentType: input.instrumentType,
    instrumentId: input.instrumentId,
    instrumentName:
      input.instrumentName ??
      resolveInstrumentName(state, input.instrumentType, input.instrumentId),
    ...(input.sourceBankAccountId
      ? { sourceBankAccountId: input.sourceBankAccountId }
      : {}),
    timestamp: input.timestamp ?? new Date().toISOString(),
    ref: input.ref ?? `MM/${Date.now().toString().slice(-8)}`,
    autoCaptured: input.autoCaptured ?? false,
    ...(input.sourceSms ? { sourceSms: input.sourceSms } : {}),
  };
}

/**
 * Provides persistent Money Mate financial state and actions across the application.
 */
export function MoneyMateProvider({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(
    subscribeStore,
    getClientSnapshot,
    getServerSnapshot,
  );
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const {
    cloudEnabled,
    isSyncingCloud,
    lastCloudSyncAt,
    cloudSyncError,
  } = useSyncExternalStore(
    subscribeCloudStatus,
    getCloudStatusSnapshot,
    getServerCloudStatusSnapshot,
  );

  const syncCloudNow = useCallback(async () => {
    return performCloudPullFromServer(true);
  }, []);

  useEffect(() => {
    void performCloudPullFromServer(false);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastCloudPullTimestampMs < 1500) {
          return;
        }
        void performCloudPullFromServer(false);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const addTransaction = useCallback((input: NewTransactionInput): Transaction => {
    const current = readClientState();
    const tx = buildTransactionFromInput(current, input);
    const nowIso = new Date().toISOString();

    updateClientState((prev) => {
      const updatedInstruments = applyTransactionToInstruments(prev, tx, 1);
      return {
        ...updatedInstruments,
        transactions: [tx, ...updatedInstruments.transactions],
        lastSyncedAt: nowIso,
      };
    });

    return tx;
  }, []);

  const deleteTransaction = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    updateClientState((prev) => {
      const target = prev.transactions.find((t) => t.id === id);
      if (!target) return prev;
      const reverted = applyTransactionToInstruments(prev, target, -1);
      return {
        ...reverted,
        transactions: reverted.transactions.filter((t) => t.id !== id),
        lastSyncedAt: nowIso,
      };
    });
  }, []);

  const addIncome = useCallback(
    (input: AddIncomeInput): Transaction => {
      const current = readClientState();
      const primaryBankId =
        input.bankAccountId ??
        current.bankAccounts.find((b) => b.isPrimary)?.id ??
        current.bankAccounts[0]?.id ??
        "bank-hdfc-4821";

      return addTransaction({
        type: "INCOME",
        merchant: input.merchant,
        amount: input.amount,
        baseAmount: input.amount,
        feeOrTaxAmount: 0,
        category: input.category ?? "Salary & Income",
        instrumentType: "BANK",
        instrumentId: primaryBankId,
        timestamp: input.timestamp,
        ref: input.ref,
        autoCaptured: false,
      });
    },
    [addTransaction],
  );

  const logRepayment = useCallback(
    (input: LogRepaymentInput): Transaction => {
      const current = readClientState();
      const sourceBankId =
        input.sourceBankAccountId ??
        current.bankAccounts.find((b) => b.isPrimary)?.id ??
        current.bankAccounts[0]?.id ??
        "bank-hdfc-4821";

      const targetName = resolveInstrumentName(
        current,
        input.instrumentType,
        input.instrumentId,
      );

      const principal = Math.max(0, Math.round(input.amount * 100) / 100);
      const fee = Math.max(0, Math.round((input.feeOrTaxAmount ?? 0) * 100) / 100);
      const totalPaid = Math.round((principal + fee) * 100) / 100;

      return addTransaction({
        type: "REPAYMENT",
        merchant: input.note?.trim() || `${targetName} Repayment`,
        amount: totalPaid,
        baseAmount: principal,
        feeOrTaxAmount: fee,
        ...(fee > 0 ? { feeLabel: input.feeLabel || "Repayment Fee / Charge" } : {}),
        category:
          input.instrumentType === "CC" ? "Credit Card Repayment" : "EMI & BNPL",
        instrumentType: input.instrumentType,
        instrumentId: input.instrumentId,
        instrumentName: targetName,
        sourceBankAccountId: sourceBankId,
        autoCaptured: false,
      });
    },
    [addTransaction],
  );

  const updateConfig = useCallback((patch: UpdateConfigInput) => {
    const nowIso = new Date().toISOString();
    updateClientState((prev) => {
      const { openingBalance, bankAccountId, ...dailyPatch } = patch;
      const targetBankId =
        bankAccountId ??
        prev.bankAccounts.find((b) => b.isPrimary)?.id ??
        prev.bankAccounts[0]?.id;

      const updatedBanks =
        typeof openingBalance === "number" && Number.isFinite(openingBalance)
          ? prev.bankAccounts.map((bank) =>
              bank.id === targetBankId
                ? { ...bank, openingBalance: Math.max(0, Math.round(openingBalance * 100) / 100) }
                : bank,
            )
          : prev.bankAccounts;

      return {
        ...prev,
        bankAccounts: updatedBanks,
        dailyConfig: {
          ...prev.dailyConfig,
          ...dailyPatch,
        },
        lastSyncedAt: nowIso,
      };
    });
  }, []);

  const updateBankAccount = useCallback(
    (id: string, updates: Partial<Omit<BankAccount, "id">>) => {
      const nowIso = new Date().toISOString();
      updateClientState((prev) => ({
        ...prev,
        bankAccounts: prev.bankAccounts.map((bank) => {
          if (bank.id === id) {
            return { ...bank, ...updates };
          }
          return updates.isPrimary ? { ...bank, isPrimary: false } : bank;
        }),
        lastSyncedAt: nowIso,
      }));
    },
    [],
  );

  const addBankAccount = useCallback(
    (account: Omit<BankAccount, "id">): BankAccount => {
      const created: BankAccount = {
        ...account,
        id: generateId("bank"),
      };
      const nowIso = new Date().toISOString();
      updateClientState((prev) => {
        const shouldBePrimary = created.isPrimary || prev.bankAccounts.length === 0;
        const normalized = { ...created, isPrimary: shouldBePrimary };
        return {
          ...prev,
          bankAccounts: [
            ...prev.bankAccounts.map((b) =>
              shouldBePrimary ? { ...b, isPrimary: false } : b,
            ),
            normalized,
          ],
          lastSyncedAt: nowIso,
        };
      });
      return created;
    },
    [],
  );

  const deleteBankAccount = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    updateClientState((prev) => {
      const remaining = prev.bankAccounts.filter((b) => b.id !== id);
      const hasPrimary = remaining.some((b) => b.isPrimary);
      const normalized =
        remaining.length > 0 && !hasPrimary
          ? remaining.map((b, idx) =>
              idx === 0 ? { ...b, isPrimary: true } : b,
            )
          : remaining;
      return {
        ...prev,
        bankAccounts: normalized,
        lastSyncedAt: nowIso,
      };
    });
  }, []);

  const updateCreditCard = useCallback(
    (id: string, updates: Partial<Omit<CreditCard, "id">>) => {
      const nowIso = new Date().toISOString();
      updateClientState((prev) => ({
        ...prev,
        creditCards: prev.creditCards.map((card) =>
          card.id === id ? { ...card, ...updates } : card,
        ),
        lastSyncedAt: nowIso,
      }));
    },
    [],
  );

  const addCreditCard = useCallback(
    (card: Omit<CreditCard, "id">): CreditCard => {
      const created: CreditCard = {
        ...card,
        id: generateId("cc"),
      };
      const nowIso = new Date().toISOString();
      updateClientState((prev) => ({
        ...prev,
        creditCards: [...prev.creditCards, created],
        lastSyncedAt: nowIso,
      }));
      return created;
    },
    [],
  );

  const deleteCreditCard = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    updateClientState((prev) => ({
      ...prev,
      creditCards: prev.creditCards.filter((card) => card.id !== id),
      lastSyncedAt: nowIso,
    }));
  }, []);

  const updateBnplApp = useCallback(
    (id: string, updates: Partial<Omit<BnplApp, "id">>) => {
      const nowIso = new Date().toISOString();
      updateClientState((prev) => ({
        ...prev,
        bnplApps: prev.bnplApps.map((app) =>
          app.id === id ? { ...app, ...updates } : app,
        ),
        lastSyncedAt: nowIso,
      }));
    },
    [],
  );

  const addBnplApp = useCallback((app: Omit<BnplApp, "id">): BnplApp => {
    const created: BnplApp = {
      ...app,
      id: generateId("bnpl"),
    };
    const nowIso = new Date().toISOString();
    updateClientState((prev) => ({
      ...prev,
      bnplApps: [...prev.bnplApps, created],
      lastSyncedAt: nowIso,
    }));
    return created;
  }, []);

  const deleteBnplApp = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    updateClientState((prev) => ({
      ...prev,
      bnplApps: prev.bnplApps.filter((app) => app.id !== id),
      lastSyncedAt: nowIso,
    }));
  }, []);

  const addRecurringBill = useCallback(
    (bill: Omit<RecurringBill, "id">): RecurringBill => {
      const created: RecurringBill = {
        ...bill,
        id: generateId("bill"),
      };
      const nowIso = new Date().toISOString();
      updateClientState((prev) => ({
        ...prev,
        recurringBills: [...prev.recurringBills, created],
        lastSyncedAt: nowIso,
      }));
      return created;
    },
    [],
  );

  const deleteRecurringBill = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    updateClientState((prev) => ({
      ...prev,
      recurringBills: prev.recurringBills.filter((bill) => bill.id !== id),
      lastSyncedAt: nowIso,
    }));
  }, []);

  const markRecurringBillPaid = useCallback(
    (
      id: string,
      shouldLogTransaction = true,
    ): { bill?: RecurringBill; transaction?: Transaction } => {
      const current = readClientState();
      const target = current.recurringBills.find((b) => b.id === id);
      if (!target) {
        return {};
      }

      const currentMonthKey = getISTDateParts(new Date()).monthKey;
      let loggedTx: Transaction | undefined;

      if (shouldLogTransaction) {
        const isDebtRepayment =
          target.category === "EMI & BNPL" &&
          (target.instrumentType === "CC" || target.instrumentType === "BNPL");

        if (isDebtRepayment) {
          loggedTx = logRepayment({
            instrumentType: target.instrumentType as "CC" | "BNPL",
            instrumentId: target.instrumentId,
            amount: target.amount,
            note: `${target.name} (${currentMonthKey})`,
          });
        } else {
          loggedTx = addTransaction({
            type: "EXPENSE",
            merchant: target.name,
            amount: target.amount,
            baseAmount: target.amount,
            feeOrTaxAmount: 0,
            category: target.category,
            instrumentType: target.instrumentType,
            instrumentId: target.instrumentId,
            autoCaptured: target.autopay,
          });
        }
      }

      const updatedBill: RecurringBill = {
        ...target,
        lastPaidMonthKey: currentMonthKey,
      };
      const nowIso = new Date().toISOString();

      updateClientState((prev) => ({
        ...prev,
        recurringBills: prev.recurringBills.map((bill) =>
          bill.id === id ? updatedBill : bill,
        ),
        lastSyncedAt: nowIso,
      }));

      return { bill: updatedBill, transaction: loggedTx };
    },
    [addTransaction, logRepayment],
  );

  const parseAndAddSms = useCallback(
    (rawSms: string): ParsedSmsResult & { addedTransaction?: Transaction } => {
      const current = readClientState();
      const parsed = parseIndianFinanceSms(rawSms, current);
      if (parsed.success && parsed.statementUpdate) {
        const nowIso = new Date().toISOString();
        const stmt = parsed.statementUpdate;
        updateClientState((prev) => ({
          ...applyStatementUpdateToInstruments(prev, stmt),
          lastSyncedAt: nowIso,
        }));
        return parsed;
      }
      if (!parsed.success || !parsed.transaction) {
        return parsed;
      }
      const addedTransaction = addTransaction(parsed.transaction);
      return {
        ...parsed,
        addedTransaction,
      };
    },
    [addTransaction],
  );

  const syncWebhookQueue = useCallback(async (): Promise<{
    syncedCount: number;
    transactions: Transaction[];
  }> => {
    if (cloudEnabledFlag === true) {
      return performCloudPullFromServer(false);
    }

    try {
      const response = await fetch("/api/webhook/sms?consume=true", {
        method: "GET",
        cache: "no-store",
      });
      if (!response.ok) {
        return { syncedCount: 0, transactions: [] };
      }
      const data = (await response.json()) as {
        ok?: boolean;
        cloudEnabled?: boolean;
        items?: Array<{ parsedTransaction?: Omit<Transaction, "id"> }>;
      };

      if (data.cloudEnabled) {
        return performCloudPullFromServer(false);
      }

      const items = Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) {
        return { syncedCount: 0, transactions: [] };
      }

      const added: Transaction[] = [];
      const current = readClientState();
      for (const item of items) {
        if (item.parsedTransaction) {
          added.push(buildTransactionFromInput(current, item.parsedTransaction));
        }
      }

      if (added.length > 0) {
        const nowIso = new Date().toISOString();
        updateClientState((prev) => {
          let nextState = prev;
          for (const tx of added) {
            nextState = applyTransactionToInstruments(nextState, tx, 1);
          }
          return {
            ...nextState,
            transactions: [...added.slice().reverse(), ...nextState.transactions],
            lastSyncedAt: nowIso,
          };
        });
      }

      return { syncedCount: added.length, transactions: added };
    } catch {
      return { syncedCount: 0, transactions: [] };
    }
  }, []);

  const resetTo10kDemo = useCallback(() => {
    const now = new Date();
    clientReferenceDate = now;
    updateClientState(() => create10kDemoState(now));
  }, []);

  const clearDemoTransactions = useCallback(() => {
    const now = new Date();
    clientReferenceDate = now;
    updateClientState(() => createDefaultZeroState(now));
  }, []);

  const exportBackupJson = useCallback((): string => {
    return JSON.stringify(readClientState(), null, 2);
  }, []);

  const importBackupJson = useCallback(
    (jsonText: string): { success: boolean; error?: string } => {
      try {
        const parsed: unknown = JSON.parse(jsonText);
        if (!isValidMoneyMateState(parsed)) {
          return {
            success: false,
            error:
              "Invalid Money Mate backup format. Required ledger arrays are missing.",
          };
        }
        const nowIso = new Date().toISOString();
        updateClientState(() => ({
          ...parsed,
          lastSyncedAt: nowIso,
        }));
        return { success: true };
      } catch {
        return {
          success: false,
          error: "Could not parse JSON backup file.",
        };
      }
    },
    [],
  );

  const liquidBankBalance = useMemo(
    () => computeTotalLiquidBalance(state),
    [state],
  );

  const bankBalancesById = useMemo(() => {
    const primaryId =
      state.bankAccounts.find((b) => b.isPrimary)?.id ?? state.bankAccounts[0]?.id;
    const map: Record<string, number> = {};
    for (const account of state.bankAccounts) {
      map[account.id] = computeBankAccountBalance(
        account,
        state.transactions,
        primaryId,
      );
    }
    return map;
  }, [state.bankAccounts, state.transactions]);

  const referenceDate = isHydrated ? clientReferenceDate : SSR_FALLBACK_DATE;

  const dailyAllowance = useMemo(
    () => computeDailyAllowance(state.transactions, state.dailyConfig, referenceDate),
    [state.transactions, state.dailyConfig, referenceDate],
  );

  const monthlyPnl = useMemo(
    () => getMergedMonthlyPnl(state, referenceDate),
    [state, referenceDate],
  );

  const value = useMemo<MoneyMateContextValue>(
    () => ({
      state,
      isHydrated,
      cloudEnabled,
      isSyncingCloud,
      lastCloudSyncAt,
      cloudSyncError,
      liquidBankBalance,
      bankBalancesById,
      dailyAllowance,
      monthlyPnl,
      addTransaction,
      deleteTransaction,
      addIncome,
      logRepayment,
      updateConfig,
      updateBankAccount,
      addBankAccount,
      deleteBankAccount,
      updateCreditCard,
      addCreditCard,
      deleteCreditCard,
      updateBnplApp,
      addBnplApp,
      deleteBnplApp,
      addRecurringBill,
      deleteRecurringBill,
      markRecurringBillPaid,
      parseAndAddSms,
      syncWebhookQueue,
      syncCloudNow,
      resetTo10kDemo,
      clearDemoTransactions,
      exportBackupJson,
      importBackupJson,
    }),
    [
      state,
      isHydrated,
      cloudEnabled,
      isSyncingCloud,
      lastCloudSyncAt,
      cloudSyncError,
      liquidBankBalance,
      bankBalancesById,
      dailyAllowance,
      monthlyPnl,
      addTransaction,
      deleteTransaction,
      addIncome,
      logRepayment,
      updateConfig,
      updateBankAccount,
      addBankAccount,
      deleteBankAccount,
      updateCreditCard,
      addCreditCard,
      deleteCreditCard,
      updateBnplApp,
      addBnplApp,
      deleteBnplApp,
      addRecurringBill,
      deleteRecurringBill,
      markRecurringBillPaid,
      parseAndAddSms,
      syncWebhookQueue,
      syncCloudNow,
      resetTo10kDemo,
      clearDemoTransactions,
      exportBackupJson,
      importBackupJson,
    ],
  );

  return (
    <MoneyMateContext.Provider value={value}>
      {children}
    </MoneyMateContext.Provider>
  );
}

/**
 * Hook to access Money Mate financial state, derived calculations, and ledger actions.
 */
export function useMoneyMate(): MoneyMateContextValue {
  const ctx = useContext(MoneyMateContext);
  if (!ctx) {
    throw new Error("useMoneyMate must be used within a MoneyMateProvider.");
  }
  return ctx;
}
