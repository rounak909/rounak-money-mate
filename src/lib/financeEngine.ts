import type {
  BankAccount,
  DailyAllowanceConfig,
  DailyAllowanceSummary,
  DailyDaySnapshot,
  FeeBreakdownItem,
  FeeBucket,
  MoneyMateState,
  MonthlyPnlRecord,
  Transaction,
  UtilizationMetrics,
} from "@/types/finance";

export const IST_TIMEZONE = "Asia/Kolkata";

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export interface ISTDateParts {
  year: number;
  month: number;
  day: number;
  monthKey: string;
  dateKey: string;
  daysInMonth: number;
  monthLabel: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Extracts calendar parts in Asia/Kolkata (IST) for any Date or ISO timestamp.
 */
export function getISTDateParts(input: Date | string = new Date()): ISTDateParts {
  const date = typeof input === "string" ? new Date(input) : input;
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const parts = formatter.formatToParts(safeDate);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? 2026);
  const month = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? 1);

  const monthStr = String(month).padStart(2, "0");
  const dayStr = String(day).padStart(2, "0");
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthLabel = `${MONTH_SHORT_NAMES[month - 1] ?? "Jan"} ${year}`;

  return {
    year,
    month,
    day,
    monthKey: `${year}-${monthStr}`,
    dateKey: `${year}-${monthStr}-${dayStr}`,
    daysInMonth,
    monthLabel,
  };
}

/**
 * Formats an ISO timestamp deterministically in IST (UTC+05:30), e.g. "29 Nov, 01:15 PM",
 * guaranteeing identical strings across Node.js SSR and iOS Safari / Chrome clients.
 */
export function formatISTDateTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "Just now";

  const istMs = date.getTime() + 330 * 60 * 1000;
  const ist = new Date(istMs);

  const day = String(ist.getUTCDate()).padStart(2, "0");
  const monthName = MONTH_SHORT_NAMES[ist.getUTCMonth()] ?? "Jan";
  const hours24 = ist.getUTCHours();
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const hourStr = String(hours12).padStart(2, "0");
  const minuteStr = String(ist.getUTCMinutes()).padStart(2, "0");

  return `${day} ${monthName}, ${hourStr}:${minuteStr} ${period}`;
}

/**
 * Returns an ISO timestamp for a specific IST year/month/day at 13:30 IST.
 */
function makeISTIso(year: number, month: number, day: number, hour = 13, minute = 30): string {
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  const h = String(hour).padStart(2, "0");
  const min = String(minute).padStart(2, "0");
  return new Date(`${year}-${m}-${d}T${h}:${min}:00+05:30`).toISOString();
}

function getPreviousMonth(year: number, month: number, offsetMonths: number): {
  year: number;
  month: number;
  monthKey: string;
  label: string;
} {
  const d = new Date(Date.UTC(year, month - 1 - offsetMonths, 1));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const monthKey = `${y}-${String(m).padStart(2, "0")}`;
  const label = `${MONTH_SHORT_NAMES[m - 1] ?? "Jan"} ${y}`;
  return { year: y, month: m, monthKey, label };
}

/**
 * Computes live liquid bank balance:
 * openingBalance + bankIncome - bankExpenses - bankFundedRepayments.
 */
export function computeBankAccountBalance(
  account: BankAccount,
  transactions: Transaction[],
  primaryBankId?: string,
): number {
  let balance = account.openingBalance;

  for (const tx of transactions) {
    if (tx.type === "INCOME" && tx.instrumentType === "BANK" && tx.instrumentId === account.id) {
      balance += tx.amount;
    } else if (
      tx.type === "EXPENSE" &&
      tx.instrumentType === "BANK" &&
      tx.instrumentId === account.id
    ) {
      balance -= tx.amount;
    } else if (tx.type === "REPAYMENT") {
      const fundingBankId = tx.sourceBankAccountId ?? primaryBankId;
      if (fundingBankId === account.id) {
        balance -= tx.amount;
      }
    }
  }

  return round2(balance);
}

/**
 * Computes total liquid bank balance across all linked bank accounts.
 */
export function computeTotalLiquidBalance(state: MoneyMateState): number {
  const primaryId =
    state.bankAccounts.find((b) => b.isPrimary)?.id ?? state.bankAccounts[0]?.id;

  return round2(
    state.bankAccounts.reduce(
      (sum, account) => sum + computeBankAccountBalance(account, state.transactions, primaryId),
      0,
    ),
  );
}

/**
 * Computes utilization percentage and remaining available limit for CC or BNPL lines.
 */
export function computeUtilization(limit: number, used: number): UtilizationMetrics {
  const safeLimit = Math.max(0, limit);
  const safeUsed = Math.max(0, used);
  const available = round2(Math.max(0, safeLimit - safeUsed));
  const utilizationPct =
    safeLimit > 0 ? Math.min(100, round1((safeUsed / safeLimit) * 100)) : 0;

  return {
    limit: safeLimit,
    used: safeUsed,
    available,
    utilizationPct,
  };
}

/**
 * Applies (+1) or reverts (-1) a transaction's effect on Credit Card or BNPL `used` balances.
 * Bank account balances are derived dynamically from transactions, so only CC/BNPL need updates.
 */
export function applyTransactionToInstruments(
  state: MoneyMateState,
  tx: Transaction,
  direction: 1 | -1,
): MoneyMateState {
  if (tx.instrumentType === "BANK" || tx.type === "INCOME") {
    return state;
  }

  // EXPENSE increases used (+1 on add, -1 on delete); REPAYMENT reduces used by base principal (-1 on add, +1 on delete).
  const deltaMultiplier = tx.type === "EXPENSE" ? direction : -direction;
  const principalAmount = tx.type === "REPAYMENT" ? tx.baseAmount : tx.amount;
  const delta = deltaMultiplier * principalAmount;

  if (tx.instrumentType === "CC") {
    return {
      ...state,
      creditCards: state.creditCards.map((card) =>
        card.id === tx.instrumentId
          ? { ...card, used: round2(Math.max(0, card.used + delta)) }
          : card,
      ),
    };
  }

  return {
    ...state,
    bnplApps: state.bnplApps.map((app) =>
      app.id === tx.instrumentId
        ? { ...app, used: round2(Math.max(0, app.used + delta)) }
        : app,
    ),
  };
}

/**
 * Computes the IST-aligned 30/31-day daily allowance grid and automatic unused rollover.
 */
export function computeDailyAllowance(
  transactions: Transaction[],
  config: DailyAllowanceConfig,
  referenceDate: Date = new Date(),
): DailyAllowanceSummary {
  const istNow = getISTDateParts(referenceDate);
  const dailyExpenseMap = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.type !== "EXPENSE") continue;
    const txParts = getISTDateParts(tx.timestamp);
    if (txParts.monthKey !== istNow.monthKey) continue;
    dailyExpenseMap.set(
      txParts.dateKey,
      round2((dailyExpenseMap.get(txParts.dateKey) ?? 0) + tx.amount),
    );
  }

  const days: DailyDaySnapshot[] = [];
  let rolloverCarry = 0;
  let todayAllowance = config.dailyLimit;
  let todaySpent = 0;
  let todayRolloverIn = 0;
  let monthToDateSpent = 0;

  for (let d = 1; d <= istNow.daysInMonth; d++) {
    const dateKey = `${istNow.monthKey}-${String(d).padStart(2, "0")}`;

    if (d > istNow.day) {
      days.push({
        day: d,
        dateKey,
        dailyBudget: config.dailyLimit,
        rolloverIn: 0,
        totalAllowance: config.dailyLimit,
        spent: 0,
        remaining: config.dailyLimit,
        status: "FUTURE",
      });
      continue;
    }

    const rolloverIn = config.rolloverEnabled ? round2(rolloverCarry) : 0;
    const totalAllowance = round2(config.dailyLimit + rolloverIn);
    const spent = round2(dailyExpenseMap.get(dateKey) ?? 0);
    const remaining = round2(totalAllowance - spent);
    monthToDateSpent = round2(monthToDateSpent + spent);

    const status: DailyDaySnapshot["status"] =
      spent > totalAllowance ? "OVER" : spent === totalAllowance ? "ON_LIMIT" : "UNDER";

    if (d === istNow.day) {
      todayAllowance = totalAllowance;
      todaySpent = spent;
      todayRolloverIn = rolloverIn;
    }

    // Carry forward unused budget to the next day when rollover is enabled.
    rolloverCarry = config.rolloverEnabled ? Math.max(0, remaining) : 0;

    days.push({
      day: d,
      dateKey,
      dailyBudget: config.dailyLimit,
      rolloverIn,
      totalAllowance,
      spent,
      remaining,
      status,
    });
  }

  return {
    todayDateKey: istNow.dateKey,
    currentMonthKey: istNow.monthKey,
    dayOfMonth: istNow.day,
    daysInMonth: istNow.daysInMonth,
    dailyBaseLimit: config.dailyLimit,
    rolloverEnabled: config.rolloverEnabled,
    todayAllowance,
    todaySpent,
    todaySafeToSpend: round2(todayAllowance - todaySpent),
    rolloverAccumulated: todayRolloverIn,
    monthToDateBudget: round2(config.dailyLimit * istNow.day),
    monthToDateSpent,
    days,
  };
}

function classifyFeeBucket(tx: Transaction): FeeBucket {
  if (tx.instrumentType === "BNPL") return "BNPL_CUTS";
  if (tx.instrumentType === "CC") return "CC_FEES_GST";
  if (
    tx.category === "Food & Dining" ||
    tx.category === "Groceries" ||
    tx.instrumentType === "BANK"
  ) {
    return "FOOD_UPI_GST";
  }
  return "OTHER_FEES";
}

const FEE_BUCKET_LABELS: Record<FeeBucket, string> = {
  FOOD_UPI_GST: "Food & UPI GST / Platform Fees",
  CC_FEES_GST: "Credit Card Fees & GST",
  BNPL_CUTS: "Navi / LazyPay / Slice / Snapmint Cuts",
  OTHER_FEES: "Other Taxes & Surcharges",
};

/**
 * Computes the live Profit/Loss and Tax/Fee % Cut record for the current IST month.
 */
export function computeCurrentMonthPnl(
  transactions: Transaction[],
  referenceDate: Date = new Date(),
): MonthlyPnlRecord {
  const istNow = getISTDateParts(referenceDate);

  let totalIncome = 0;
  let baseSpend = 0;
  let totalFeesAndTaxes = 0;

  const bucketTotals: Record<FeeBucket, number> = {
    FOOD_UPI_GST: 0,
    CC_FEES_GST: 0,
    BNPL_CUTS: 0,
    OTHER_FEES: 0,
  };

  for (const tx of transactions) {
    const txParts = getISTDateParts(tx.timestamp);
    if (txParts.monthKey !== istNow.monthKey) continue;

    if (tx.type === "INCOME") {
      totalIncome = round2(totalIncome + tx.amount);
    } else if (tx.type === "EXPENSE") {
      baseSpend = round2(baseSpend + tx.baseAmount);
      totalFeesAndTaxes = round2(totalFeesAndTaxes + tx.feeOrTaxAmount);

      if (tx.feeOrTaxAmount > 0) {
        const bucket = classifyFeeBucket(tx);
        bucketTotals[bucket] = round2(bucketTotals[bucket] + tx.feeOrTaxAmount);
      }
    } else if (tx.type === "REPAYMENT" && tx.feeOrTaxAmount > 0) {
      totalFeesAndTaxes = round2(totalFeesAndTaxes + tx.feeOrTaxAmount);
      const bucket = classifyFeeBucket(tx);
      bucketTotals[bucket] = round2(bucketTotals[bucket] + tx.feeOrTaxAmount);
    }
  }

  const totalOutflow = round2(baseSpend + totalFeesAndTaxes);
  const netProfitOrLoss = round2(totalIncome - totalOutflow);

  const feeBreakdown: FeeBreakdownItem[] = (
    ["FOOD_UPI_GST", "CC_FEES_GST", "BNPL_CUTS", "OTHER_FEES"] as FeeBucket[]
  )
    .map((bucket) => ({
      bucket,
      label: FEE_BUCKET_LABELS[bucket],
      amount: bucketTotals[bucket],
      pctOfOutflow:
        totalOutflow > 0 ? round1((bucketTotals[bucket] / totalOutflow) * 100) : 0,
    }))
    .filter((item) => item.amount > 0 || item.bucket !== "OTHER_FEES");

  return {
    monthKey: istNow.monthKey,
    label: istNow.monthLabel,
    totalIncome,
    baseSpend,
    totalFeesAndTaxes,
    totalOutflow,
    netProfitOrLoss,
    status: netProfitOrLoss >= 0 ? "PROFIT" : "LOSS",
    feeBreakdown,
    isLiveCurrentMonth: true,
  };
}

/**
 * Merges the live current-month P&L calculation with historical Profit/Loss months.
 */
export function getMergedMonthlyPnl(
  state: MoneyMateState,
  referenceDate: Date = new Date(),
): MonthlyPnlRecord[] {
  const liveCurrent = computeCurrentMonthPnl(state.transactions, referenceDate);
  const priorMonths = state.historicalPnl
    .filter((rec) => rec.monthKey !== liveCurrent.monthKey)
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey));

  return [liveCurrent, ...priorMonths];
}

function buildSeedBreakdown(
  totalOutflow: number,
  foodUpi: number,
  ccFees: number,
  bnplCuts: number,
): FeeBreakdownItem[] {
  const entries: Array<[FeeBucket, number]> = [
    ["FOOD_UPI_GST", foodUpi],
    ["CC_FEES_GST", ccFees],
    ["BNPL_CUTS", bnplCuts],
  ];
  return entries.map(([bucket, amount]) => ({
    bucket,
    label: FEE_BUCKET_LABELS[bucket],
    amount,
    pctOfOutflow: totalOutflow > 0 ? round1((amount / totalOutflow) * 100) : 0,
  }));
}

/**
 * Creates a completely clean ₹0 production starting state for Rounak Arora's real finances.
 * Zero dummy transactions, zero fake historical months, and zero used balances.
 */
export function createDefaultZeroState(
  referenceDate: Date = new Date("2026-11-30T00:00:00+05:30"),
): MoneyMateState {
  return {
    version: 1,
    ownerName: "Rounak Arora",
    bankAccounts: [
      {
        id: "bank-hdfc-4821",
        name: "HDFC Bank Savings Max",
        last4: "4821",
        upiId: "rounak@okhdfcbank",
        openingBalance: 0,
        isPrimary: true,
      },
      {
        id: "bank-sbi-9104",
        name: "SBI Secondary Reserve",
        last4: "9104",
        upiId: "rounak.sbi@oksbi",
        openingBalance: 0,
        isPrimary: false,
      },
    ],
    creditCards: [
      {
        id: "cc-hdfc-8834",
        name: "HDFC Millennia",
        last4: "8834",
        limit: 120000,
        used: 0,
        dueDateDay: 5,
        billingCycleDay: 18,
      },
      {
        id: "cc-icici-5109",
        name: "ICICI Amazon Pay",
        last4: "5109",
        limit: 90000,
        used: 0,
        dueDateDay: 12,
        billingCycleDay: 24,
      },
    ],
    bnplApps: [
      {
        id: "bnpl-navi",
        provider: "NAVI",
        name: "Navi Cash / EMI",
        limit: 50000,
        used: 0,
        dueDateDay: 3,
      },
      {
        id: "bnpl-lazypay",
        provider: "LAZYPAY",
        name: "LazyPay PayLater",
        limit: 20000,
        used: 0,
        dueDateDay: 18,
      },
      {
        id: "bnpl-slice",
        provider: "SLICE",
        name: "Slice Borrow / Card",
        limit: 35000,
        used: 0,
        dueDateDay: 5,
      },
      {
        id: "bnpl-snapmint",
        provider: "SNAPMINT",
        name: "Snapmint No-Cost EMI",
        limit: 40000,
        used: 0,
        dueDateDay: 10,
      },
      {
        id: "bnpl-simpl",
        provider: "SIMPL",
        name: "Simpl 1-Tap PayLater",
        limit: 10000,
        used: 0,
        dueDateDay: 20,
      },
    ],
    transactions: [],
    historicalPnl: [],
    recurringBills: [],
    dailyConfig: {
      dailyLimit: 1000,
      rolloverEnabled: true,
      cycleStartDay: 1,
    },
    lastSyncedAt: referenceDate.toISOString(),
  };
}

/**
 * Creates Rounak Arora's deterministic ₹10,000 starter Money Mate ledger.
 * HDFC Bank Savings Max starts at ₹10,000 and includes a ₹250 Swiggy UPI spend -> ₹9,750 live balance.
 */
export function create10kDemoState(referenceDate: Date = new Date()): MoneyMateState {
  const istNow = getISTDateParts(referenceDate);
  const prev1 = getPreviousMonth(istNow.year, istNow.month, 1); // Oct (Profit +₹4,200)
  const prev2 = getPreviousMonth(istNow.year, istNow.month, 2); // Sep (Loss -₹2,800)
  const prev3 = getPreviousMonth(istNow.year, istNow.month, 3); // Aug (Profit +₹6,450)

  const dayToday = istNow.day;
  const dayEarlier1 = Math.max(1, dayToday - 2);
  const dayEarlier2 = Math.max(1, dayToday - 4);
  const dayEarlier3 = Math.max(1, dayToday - 6);
  const dayEarlier4 = Math.max(1, dayToday - 9);

  const transactions: Transaction[] = [
    {
      id: "tx-seed-swiggy-upi",
      type: "EXPENSE",
      merchant: "Swiggy",
      amount: 250,
      baseAmount: 228,
      feeOrTaxAmount: 22,
      feeLabel: "GST & Platform Fee",
      category: "Food & Dining",
      instrumentType: "BANK",
      instrumentId: "bank-hdfc-4821",
      instrumentName: "HDFC Bank Savings Max •• 4821",
      timestamp: makeISTIso(istNow.year, istNow.month, dayToday, 13, 15),
      ref: "UPI/633489120411",
      autoCaptured: true,
      sourceSms:
        "Alert: Rs 250.00 debited from HDFC Bank A/c XX4821 via UPI to SWIGGY (incl. Rs 22 GST & platform fee). Ref 633489120411",
    },
    {
      id: "tx-seed-blinkit-lazypay",
      type: "EXPENSE",
      merchant: "Blinkit",
      amount: 640,
      baseAmount: 614,
      feeOrTaxAmount: 26,
      feeLabel: "Handling & Surge Fee",
      category: "Groceries",
      instrumentType: "BNPL",
      instrumentId: "bnpl-lazypay",
      instrumentName: "LazyPay PayLater",
      timestamp: makeISTIso(istNow.year, istNow.month, dayEarlier1, 19, 40),
      ref: "LP/99210481",
      autoCaptured: true,
      sourceSms:
        "LazyPay: Rs 640 spent at Blinkit (Handling & Surge Rs 26). Pay by 18th.",
    },
    {
      id: "tx-seed-amazon-cc",
      type: "EXPENSE",
      merchant: "Amazon India",
      amount: 2490,
      baseAmount: 2445,
      feeOrTaxAmount: 45,
      feeLabel: "Card Processing & GST",
      category: "Shopping",
      instrumentType: "CC",
      instrumentId: "cc-icici-5109",
      instrumentName: "ICICI Amazon Pay •• 5109",
      timestamp: makeISTIso(istNow.year, istNow.month, dayEarlier2, 16, 10),
      ref: "ICICI/88412094",
      autoCaptured: true,
      sourceSms:
        "ICICI Bank Credit Card XX5109 used for Rs 2,490.00 at AMAZON INDIA.",
    },
    {
      id: "tx-seed-navi-emi",
      type: "EXPENSE",
      merchant: "Navi EMI Installment",
      amount: 3250,
      baseAmount: 3060,
      feeOrTaxAmount: 190,
      feeLabel: "Navi Interest & GST Cut",
      category: "EMI & BNPL",
      instrumentType: "BNPL",
      instrumentId: "bnpl-navi",
      instrumentName: "Navi Cash / EMI",
      timestamp: makeISTIso(istNow.year, istNow.month, dayEarlier3, 10, 5),
      ref: "NAVI/EMI/1104",
      autoCaptured: true,
      sourceSms:
        "Navi Finserv: EMI of Rs 3,250.00 billed (Interest & GST Rs 190) for Loan Ref NAVI1104.",
    },
    {
      id: "tx-seed-zomato-cc",
      type: "EXPENSE",
      merchant: "Zomato",
      amount: 540,
      baseAmount: 498,
      feeOrTaxAmount: 42,
      feeLabel: "Restaurant GST & Platform Fee",
      category: "Food & Dining",
      instrumentType: "CC",
      instrumentId: "cc-hdfc-8834",
      instrumentName: "HDFC Millennia •• 8834",
      timestamp: makeISTIso(istNow.year, istNow.month, dayEarlier4, 21, 20),
      ref: "HDFC/CC/441902",
      autoCaptured: true,
      sourceSms:
        "HDFC Bank Credit Card XX8834 spent Rs 540 at ZOMATO (GST & fee Rs 42).",
    },
    {
      id: "tx-seed-sbi-freelance",
      type: "INCOME",
      merchant: "UI Consulting Retainer",
      amount: 12000,
      baseAmount: 12000,
      feeOrTaxAmount: 0,
      category: "Salary & Income",
      instrumentType: "BANK",
      instrumentId: "bank-sbi-9104",
      instrumentName: "SBI Secondary Reserve •• 9104",
      timestamp: makeISTIso(istNow.year, istNow.month, Math.max(1, dayEarlier4 - 1), 11, 0),
      ref: "NEFT/SBI774012",
      autoCaptured: false,
    },
  ];

  const historicalPnl: MonthlyPnlRecord[] = [
    {
      monthKey: prev1.monthKey,
      label: prev1.label,
      totalIncome: 68500,
      baseSpend: 60420,
      totalFeesAndTaxes: 3880,
      totalOutflow: 64300,
      netProfitOrLoss: 4200,
      status: "PROFIT",
      feeBreakdown: buildSeedBreakdown(64300, 1140, 1320, 1420),
    },
    {
      monthKey: prev2.monthKey,
      label: prev2.label,
      totalIncome: 62000,
      baseSpend: 60350,
      totalFeesAndTaxes: 4450,
      totalOutflow: 64800,
      netProfitOrLoss: -2800,
      status: "LOSS",
      feeBreakdown: buildSeedBreakdown(64800, 1290, 1480, 1680),
    },
    {
      monthKey: prev3.monthKey,
      label: prev3.label,
      totalIncome: 71000,
      baseSpend: 61180,
      totalFeesAndTaxes: 3370,
      totalOutflow: 64550,
      netProfitOrLoss: 6450,
      status: "PROFIT",
      feeBreakdown: buildSeedBreakdown(64550, 980, 1190, 1200),
    },
  ];

  return {
    version: 1,
    ownerName: "Rounak Arora",
    bankAccounts: [
      {
        id: "bank-hdfc-4821",
        name: "HDFC Bank Savings Max",
        last4: "4821",
        upiId: "rounak@okhdfcbank",
        openingBalance: 10000,
        isPrimary: true,
      },
      {
        id: "bank-sbi-9104",
        name: "SBI Secondary Reserve",
        last4: "9104",
        upiId: "rounak.sbi@oksbi",
        openingBalance: 12500,
        isPrimary: false,
      },
    ],
    creditCards: [
      {
        id: "cc-hdfc-8834",
        name: "HDFC Millennia",
        last4: "8834",
        limit: 120000,
        used: 18450,
        dueDateDay: 5,
        billingCycleDay: 18,
      },
      {
        id: "cc-icici-5109",
        name: "ICICI Amazon Pay",
        last4: "5109",
        limit: 90000,
        used: 9240,
        dueDateDay: 12,
        billingCycleDay: 24,
      },
    ],
    bnplApps: [
      {
        id: "bnpl-navi",
        provider: "NAVI",
        name: "Navi Cash / EMI",
        limit: 50000,
        used: 12500,
        dueDateDay: 3,
        activeEmiMonthly: 3250,
        note: "Personal micro-EMI line",
      },
      {
        id: "bnpl-lazypay",
        provider: "LAZYPAY",
        name: "LazyPay PayLater",
        limit: 20000,
        used: 3420,
        dueDateDay: 18,
        note: "Quick UPI & food checkout",
      },
      {
        id: "bnpl-slice",
        provider: "SLICE",
        name: "Slice Borrow / Card",
        limit: 35000,
        used: 6800,
        dueDateDay: 5,
        activeEmiMonthly: 2267,
        note: "3-month split EMI",
      },
      {
        id: "bnpl-snapmint",
        provider: "SNAPMINT",
        name: "Snapmint No-Cost EMI",
        limit: 40000,
        used: 8900,
        dueDateDay: 10,
        activeEmiMonthly: 2967,
        note: "Electronics & gadget EMIs",
      },
      {
        id: "bnpl-simpl",
        provider: "SIMPL",
        name: "Simpl 1-Tap PayLater",
        limit: 10000,
        used: 1150,
        dueDateDay: 20,
        note: "Groceries & pharmacy",
      },
    ],
    transactions,
    historicalPnl,
    recurringBills: [
      {
        id: "bill-navi-emi",
        name: "Navi Monthly EMI",
        amount: 3250,
        dueDateDay: 3,
        category: "EMI & BNPL",
        instrumentType: "BNPL",
        instrumentId: "bnpl-navi",
        autopay: true,
      },
      {
        id: "bill-slice-emi",
        name: "Slice Split Installment",
        amount: 2267,
        dueDateDay: 5,
        category: "EMI & BNPL",
        instrumentType: "BNPL",
        instrumentId: "bnpl-slice",
        autopay: true,
      },
      {
        id: "bill-snapmint-emi",
        name: "Snapmint Gadget EMI",
        amount: 2967,
        dueDateDay: 10,
        category: "EMI & BNPL",
        instrumentType: "BNPL",
        instrumentId: "bnpl-snapmint",
        autopay: false,
      },
      {
        id: "bill-airtel-fiber",
        name: "Airtel Xstream Fiber",
        amount: 999,
        dueDateDay: 15,
        category: "Bills & Utilities",
        instrumentType: "BANK",
        instrumentId: "bank-hdfc-4821",
        autopay: true,
      },
    ],
    dailyConfig: {
      dailyLimit: 1000,
      rolloverEnabled: true,
      cycleStartDay: 1,
    },
    lastSyncedAt: new Date().toISOString(),
  };
}
