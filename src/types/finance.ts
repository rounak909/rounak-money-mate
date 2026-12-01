export type InstrumentType = "BANK" | "CC" | "BNPL";

export type TransactionType = "EXPENSE" | "INCOME" | "REPAYMENT";

export type BnplProvider =
  | "NAVI"
  | "SLICE"
  | "LAZYPAY"
  | "SNAPMINT"
  | "SIMPL"
  | "PAYTM_POSTPAID";

export type TransactionCategory =
  | "Food & Dining"
  | "Groceries"
  | "Shopping"
  | "Transport"
  | "Bills & Utilities"
  | "Subscriptions"
  | "EMI & BNPL"
  | "Credit Card Repayment"
  | "Health & Wellness"
  | "Entertainment"
  | "Salary & Income"
  | "Refund & Cashback"
  | "Transfer"
  | "Other";

export interface BankAccount {
  id: string;
  name: string;
  last4: string;
  upiId?: string;
  openingBalance: number;
  isPrimary?: boolean;
}

export interface CreditCard {
  id: string;
  name: string;
  last4: string;
  limit: number;
  used: number;
  dueDateDay: number;
  billingCycleDay: number;
  nextBillDueAmount?: number;
}

export interface BnplApp {
  id: string;
  provider: BnplProvider;
  name: string;
  limit: number;
  used: number;
  dueDateDay: number;
  activeEmiMonthly?: number;
  note?: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  merchant: string;
  /** Total transaction amount (baseAmount + feeOrTaxAmount for expenses). */
  amount: number;
  baseAmount: number;
  /** Extra GST, platform fee, card surcharge, or BNPL/EMI % cut. */
  feeOrTaxAmount: number;
  feeLabel?: string;
  category: TransactionCategory | string;
  instrumentType: InstrumentType;
  instrumentId: string;
  instrumentName: string;
  /** Bank account funded from when logging a CC or BNPL REPAYMENT. */
  sourceBankAccountId?: string;
  /** ISO-8601 timestamp string. */
  timestamp: string;
  ref: string;
  autoCaptured: boolean;
  sourceSms?: string;
}

export type FeeBucket = "FOOD_UPI_GST" | "CC_FEES_GST" | "BNPL_CUTS" | "OTHER_FEES";

export interface FeeBreakdownItem {
  bucket: FeeBucket;
  label: string;
  amount: number;
  pctOfOutflow: number;
}

export interface MonthlyPnlRecord {
  /** Format: YYYY-MM, e.g. "2026-11". */
  monthKey: string;
  /** Display label, e.g. "Nov 2026". */
  label: string;
  totalIncome: number;
  baseSpend: number;
  totalFeesAndTaxes: number;
  totalOutflow: number;
  netProfitOrLoss: number;
  status: "PROFIT" | "LOSS";
  feeBreakdown: FeeBreakdownItem[];
  isLiveCurrentMonth?: boolean;
}

export interface RecurringBill {
  id: string;
  name: string;
  amount: number;
  dueDateDay: number;
  category: TransactionCategory | string;
  instrumentType: InstrumentType;
  instrumentId: string;
  autopay: boolean;
  /** Current IST monthKey (YYYY-MM) when marked paid, e.g. "2026-11". */
  lastPaidMonthKey?: string;
}

export interface DailyAllowanceConfig {
  dailyLimit: number;
  rolloverEnabled: boolean;
  cycleStartDay?: number;
}

export interface MoneyMateState {
  version: number;
  ownerName: string;
  bankAccounts: BankAccount[];
  creditCards: CreditCard[];
  bnplApps: BnplApp[];
  transactions: Transaction[];
  historicalPnl: MonthlyPnlRecord[];
  recurringBills: RecurringBill[];
  dailyConfig: DailyAllowanceConfig;
  lastSyncedAt?: string;
}

export interface UtilizationMetrics {
  limit: number;
  used: number;
  available: number;
  utilizationPct: number;
}

export interface DailyDaySnapshot {
  day: number;
  dateKey: string;
  dailyBudget: number;
  rolloverIn: number;
  totalAllowance: number;
  spent: number;
  remaining: number;
  status: "UNDER" | "ON_LIMIT" | "OVER" | "FUTURE";
}

export interface DailyAllowanceSummary {
  todayDateKey: string;
  currentMonthKey: string;
  dayOfMonth: number;
  daysInMonth: number;
  dailyBaseLimit: number;
  rolloverEnabled: boolean;
  todayAllowance: number;
  todaySpent: number;
  todaySafeToSpend: number;
  rolloverAccumulated: number;
  monthToDateBudget: number;
  monthToDateSpent: number;
  days: DailyDaySnapshot[];
}
