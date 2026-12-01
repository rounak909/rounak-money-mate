import type {
  BnplProvider,
  InstrumentType,
  MoneyMateState,
  Transaction,
  TransactionCategory,
  TransactionType,
} from "@/types/finance";

export interface ParsedSmsResult {
  success: boolean;
  transaction?: Omit<Transaction, "id">;
  ignoredPromo?: boolean;
  error?: string;
}

const PROMO_FILTER_PATTERN =
  /\b(?:view\s+this\s+message\s+in\s+html|get\s+up\s*to|pre[-\s]?approved|upgrade\s+your\s+limit|claim\s+now|unsubscribe|offer\s+valid)\b/i;

/**
 * Returns true when an incoming SMS or forwarded email is promotional/marketing spam
 * rather than a transactional bank/UPI/BNPL alert.
 */
export function isPromotionalMessage(rawText: string): boolean {
  return PROMO_FILTER_PATTERN.test(rawText);
}

interface MerchantRule {
  pattern: RegExp;
  label: string;
  category: TransactionCategory;
}

const MERCHANT_RULES: MerchantRule[] = [
  { pattern: /\bswiggy\b/i, label: "Swiggy", category: "Food & Dining" },
  { pattern: /\bzomato\b/i, label: "Zomato", category: "Food & Dining" },
  { pattern: /\b(starbucks|mcdonald|kfc|dominos|cafe)\b/i, label: "Dining & Cafe", category: "Food & Dining" },
  { pattern: /\bblinkit\b/i, label: "Blinkit", category: "Groceries" },
  { pattern: /\bzepto\b/i, label: "Zepto", category: "Groceries" },
  { pattern: /\b(instamart|bigbasket|dmart)\b/i, label: "Groceries", category: "Groceries" },
  { pattern: /\bamazon\b/i, label: "Amazon India", category: "Shopping" },
  { pattern: /\bflipkart\b/i, label: "Flipkart", category: "Shopping" },
  { pattern: /\b(myntra|ajio|nykaa|croma)\b/i, label: "Retail Shopping", category: "Shopping" },
  { pattern: /\b(uber|ola|rapido|irctc|metro|indigo)\b/i, label: "Transit & Travel", category: "Transport" },
  { pattern: /\b(airtel|jio|bescom|electricity|broadband|recharge)\b/i, label: "Utility & Telecom", category: "Bills & Utilities" },
  { pattern: /\b(netflix|spotify|youtube|apple)\b/i, label: "Digital Subscription", category: "Subscriptions" },
];

const BNPL_KEYWORDS: Array<{ provider: BnplProvider; pattern: RegExp; defaultMerchant: string }> = [
  { provider: "NAVI", pattern: /\bnavi\b/i, defaultMerchant: "Navi EMI Installment" },
  { provider: "LAZYPAY", pattern: /\blazy\s*pay\b/i, defaultMerchant: "LazyPay PayLater" },
  { provider: "SLICE", pattern: /\bslice\b/i, defaultMerchant: "Slice Split EMI" },
  { provider: "SNAPMINT", pattern: /\bsnapmint\b/i, defaultMerchant: "Snapmint EMI" },
  { provider: "SIMPL", pattern: /\bsimpl\b/i, defaultMerchant: "Simpl PayLater" },
  {
    provider: "PAYTM_POSTPAID",
    pattern: /\b(?:paytm\s*postpaid|postpaid)\b/i,
    defaultMerchant: "Paytm Postpaid",
  },
];

function parseNumericAmount(raw: string): number {
  const cleaned = raw.replace(/,/g, "").trim();
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

function extractFeeOrTax(sms: string): { feeOrTaxAmount: number; feeLabel?: string } {
  const labelThenAmount =
    /(?:incl\.?|including|plus|with)?\s*(gst(?:\s*&\s*(?:platform|handling|surge|processing)?\s*fee)?|platform\s*fee|handling(?:\s*&\s*surge)?\s*fee|convenience\s*fee|processing\s*fee|interest(?:\s*&\s*gst)?|surcharge)\s*(?:of|:|is)?\s*(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i;
  const amountThenLabel =
    /(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:as|towards)?\s*(gst(?:\s*&\s*(?:platform|handling|surge|processing)?\s*fee)?|platform\s*fee|handling(?:\s*&\s*surge)?\s*fee|convenience\s*fee|processing\s*fee|interest(?:\s*&\s*gst)?|surcharge)/i;

  const m1 = sms.match(labelThenAmount);
  if (m1?.[1] && m1[2]) {
    return {
      feeOrTaxAmount: parseNumericAmount(m1[2]),
      feeLabel: m1[1].replace(/\s+/g, " ").trim(),
    };
  }

  const m2 = sms.match(amountThenLabel);
  if (m2?.[1] && m2[2]) {
    return {
      feeOrTaxAmount: parseNumericAmount(m2[1]),
      feeLabel: m2[2].replace(/\s+/g, " ").trim(),
    };
  }

  return { feeOrTaxAmount: 0 };
}

function extractPrimaryAmount(sms: string): number {
  // Strip balance/limit suffixes so available balance isn't mistaken for transaction amount.
  const sanitized = sms
    .replace(/(?:avl\.?\s*(?:bal|lmt|limit)|available\s*(?:balance|limit)|bal(?:ance)?\s*(?:is|:))\s*(?:rs\.?|inr|₹)?\s*[0-9,]+(?:\.[0-9]{1,2})?/gi, "")
    .trim();

  const verbMatch = sanitized.match(
    /(?:debited(?:\s*by|\s*for)?|sent(?:\s*by|\s*for)?|spent|paid|used\s*for|credited(?:\s*with|\s*by)?|received|emi\s*of|billed\s*for|txn\s*of|purchase\s*of)\s*(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
  );
  if (verbMatch?.[1]) {
    return parseNumericAmount(verbMatch[1]);
  }

  const currencyMatch = sanitized.match(/(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  if (currencyMatch?.[1]) {
    return parseNumericAmount(currencyMatch[1]);
  }

  return 0;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchBankAccountByLast4(
  sms: string,
  state: MoneyMateState,
): {
  instrumentType: InstrumentType;
  instrumentId: string;
  instrumentName: string;
} | null {
  for (const account of state.bankAccounts) {
    const last4 = escapeRegExp(account.last4.trim());
    if (!last4) continue;
    const last4Pattern = new RegExp(
      `(?:xx+|x+|\\*+|a\\/c\\s*\\*?|acct\\s*\\*?|account\\s*(?:no\\.?\\s*)?\\*?|ending\\s*(?:in\\s*)?)${last4}\\b`,
      "i",
    );
    if (last4Pattern.test(sms)) {
      return {
        instrumentType: "BANK",
        instrumentId: account.id,
        instrumentName: `${account.name} •• ${account.last4}`,
      };
    }
  }
  return null;
}

function detectInstrument(
  sms: string,
  state: MoneyMateState,
): {
  instrumentType: InstrumentType;
  instrumentId: string;
  instrumentName: string;
  matchedBnplMerchant?: string;
} {
  const explicitlyBankAccount =
    /\b(?:bank\s*a\/c|a\/c|acct)\b/i.test(sms) &&
    !/\bcredit\s*card\b/i.test(sms);

  // When an alert explicitly names a Bank A/C (e.g. "From HDFC Bank A/C *1560"), match bank last4 first.
  if (explicitlyBankAccount) {
    const matchedBank = matchBankAccountByLast4(sms, state);
    if (matchedBank) {
      return matchedBank;
    }
  }

  // 1. Check BNPL providers (Navi, LazyPay, Slice, Snapmint, Simpl, Paytm Postpaid)
  const isTelecomPostpaid =
    /\b(?:airtel|jio|vi|vodafone|bsnl|mtnl)\s+postpaid\b/i.test(sms) &&
    !/\bpaytm\s*postpaid\b/i.test(sms);

  for (const bnpl of BNPL_KEYWORDS) {
    if (bnpl.provider === "PAYTM_POSTPAID" && isTelecomPostpaid) {
      continue;
    }
    if (bnpl.pattern.test(sms)) {
      const app =
        state.bnplApps.find((item) => item.provider === bnpl.provider) ?? state.bnplApps[0];
      if (app) {
        return {
          instrumentType: "BNPL",
          instrumentId: app.id,
          instrumentName: app.name,
          matchedBnplMerchant: bnpl.defaultMerchant,
        };
      }
    }
  }

  // 2. Check Credit Cards by last4 or card keyword
  for (const card of state.creditCards) {
    const last4 = escapeRegExp(card.last4.trim());
    if (!last4) continue;
    const last4Pattern = new RegExp(`(?:xx+|x+|\\*+|ending\\s*in\\s*|card\\s*\\*?)${last4}\\b`, "i");
    if (last4Pattern.test(sms)) {
      return {
        instrumentType: "CC",
        instrumentId: card.id,
        instrumentName: `${card.name} •• ${card.last4}`,
      };
    }
  }

  if (/\bcredit\s*card\b/i.test(sms) && state.creditCards.length > 0) {
    const iciciCard = state.creditCards.find((c) => /icici/i.test(c.name));
    const hdfcCard = state.creditCards.find((c) => /hdfc/i.test(c.name));
    const chosen =
      (/icici/i.test(sms) && iciciCard) ||
      (/hdfc/i.test(sms) && hdfcCard) ||
      state.creditCards[0];

    return {
      instrumentType: "CC",
      instrumentId: chosen.id,
      instrumentName: `${chosen.name} •• ${chosen.last4}`,
    };
  }

  // 3. Check Bank Accounts by last4 or bank keyword, fallback to primary bank account
  const matchedBank = matchBankAccountByLast4(sms, state);
  if (matchedBank) {
    return matchedBank;
  }

  const sbiAccount = state.bankAccounts.find((b) => /sbi/i.test(b.name));
  const hdfcAccount = state.bankAccounts.find((b) => /hdfc/i.test(b.name));
  const primaryAccount =
    state.bankAccounts.find((b) => b.isPrimary) ?? state.bankAccounts[0];

  const chosenBank =
    (/\bsbi\b/i.test(sms) && sbiAccount) ||
    (/\bhdfc\b/i.test(sms) && hdfcAccount) ||
    primaryAccount;

  return {
    instrumentType: "BANK",
    instrumentId: chosenBank?.id ?? "bank-primary",
    instrumentName: chosenBank
      ? `${chosenBank.name} •• ${chosenBank.last4}`
      : "Unlinked Bank / UPI",
  };
}

function detectTransactionType(sms: string): TransactionType {
  if (
    /\b(repayment|bill\s*payment|card\s*payment|paid\s*towards\s*(?:credit\s*card|navi|lazypay|slice|snapmint|simpl|paytm\s*postpaid|postpaid))\b/i.test(
      sms,
    )
  ) {
    return "REPAYMENT";
  }

  if (
    /\b(?:sent|paid|debited)\s*(?:rs\.?|inr|₹)|(?:from\s+hdfc\s+bank\s+a\/c)/i.test(
      sms,
    )
  ) {
    return "EXPENSE";
  }

  if (
    /\b(credit\s*alert|credited|salary|refund|cashback|deposited|received\s*(?:rs\.?|inr|₹))\b/i.test(
      sms,
    )
  ) {
    return "INCOME";
  }

  return "EXPENSE";
}

function extractMerchantAndCategory(
  sms: string,
  txType: TransactionType,
  matchedBnplMerchant?: string,
): { merchant: string; category: TransactionCategory | string } {
  if (txType === "INCOME") {
    if (/\bsalary\b/i.test(sms)) {
      return { merchant: "Monthly Salary", category: "Salary & Income" };
    }
    if (/\b(refund|cashback)\b/i.test(sms)) {
      return { merchant: "Merchant Refund / Cashback", category: "Refund & Cashback" };
    }

    const fromSenderMatch = sms.match(
      /\b(?:from|by)[ \t]+([^\r\n(]+?)(?=[ \t]+(?:\bon\b|\bref\b|\butr\b|\bvia\b|\bin\b|\bat\b|\bavl\b|\bbal\b|\bupi\b)|[ \t]*(?:\(|[.,]|$|\r?\n))/i,
    );
    if (fromSenderMatch?.[1]) {
      const cleaned = fromSenderMatch[1].trim();
      if (
        cleaned.length >= 2 &&
        !/\b(?:a\/c|acct|account)\b/i.test(cleaned)
      ) {
        return { merchant: cleaned, category: "Salary & Income" };
      }
    }

    return {
      merchant: /\bupi\b/i.test(sms) ? "UPI Credit" : "Bank Credit",
      category: "Salary & Income",
    };
  }

  if (txType === "REPAYMENT") {
    return {
      merchant: matchedBnplMerchant ? `${matchedBnplMerchant} Bill Payment` : "Credit Line Repayment",
      category: "Credit Card Repayment",
    };
  }

  for (const rule of MERCHANT_RULES) {
    if (rule.pattern.test(sms)) {
      return { merchant: rule.label, category: rule.category };
    }
  }

  if (matchedBnplMerchant) {
    return { merchant: matchedBnplMerchant, category: "EMI & BNPL" };
  }

  // Match dedicated multi-line HDFC-style recipient line: `To ANITA ARORA` (stopping before `On DD/MM/YY`, `Ref`, or newline).
  const toLineMatch = sms.match(
    /^[ \t]*To[ \t]+([^\r\n]+?)(?=[ \t]*(?:\bOn[ \t]+\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\bRef\b|\bUTR\b|\(|$|\r?\n))/im,
  );
  if (toLineMatch?.[1]) {
    const cleaned = toLineMatch[1].trim();
    if (cleaned.length >= 2 && !/^(rs|inr|upi|a\/c)$/i.test(cleaned)) {
      return { merchant: cleaned, category: "Other" };
    }
  }

  const merchantCapture = sms.match(
    /\b(?:at|to|towards|merchant)[ \t]+([A-Za-z0-9&.'/\- ]{2,45}?)(?=[ \t]+(?:\bon\b|\bref\b|\butr\b|\bvia\b|\bincl\b|\bfor\b|\bavl\b|\bbal\b)|[ \t]*(?:\(|[.,]|$|\r?\n))/i,
  );
  if (merchantCapture?.[1]) {
    const cleaned = merchantCapture[1].trim();
    if (cleaned.length >= 2 && !/^(rs|inr|upi|a\/c)$/i.test(cleaned)) {
      return { merchant: cleaned, category: "Other" };
    }
  }

  return { merchant: "UPI / Card Merchant", category: "Other" };
}

function extractReference(sms: string): string {
  const refMatch = sms.match(
    /(?:ref(?:\s*no\.?|\s*id)?|utr|txn\s*id)[ \t:#.-]*([A-Z0-9/-]{5,24})/i,
  );
  if (refMatch?.[1]) {
    return refMatch[1].toUpperCase();
  }

  const upiRefMatch = sms.match(
    /\bupi[ \t:#-]*(?:ref(?:[ \t]*(?:no\.?|id))?[ \t:#.-]*)?(\d{6,20})\b/i,
  );
  if (upiRefMatch?.[1]) {
    return upiRefMatch[1].toUpperCase();
  }

  return `SMS/${Date.now().toString().slice(-8)}`;
}

/**
 * Parses Indian Bank, UPI, Credit Card, and BNPL/EMI (Navi, Slice, LazyPay, Snapmint, Paytm Postpaid) SMS alerts
 * into a structured Money Mate transaction payload.
 */
export function parseIndianFinanceSms(
  rawSms: string,
  state: MoneyMateState,
): ParsedSmsResult {
  const trimmed = rawSms.trim();
  if (!trimmed) {
    return { success: false, error: "SMS text cannot be empty." };
  }

  if (isPromotionalMessage(trimmed)) {
    return {
      success: false,
      ignoredPromo: true,
      error: "Promotional or marketing message ignored.",
    };
  }

  const amount = extractPrimaryAmount(trimmed);
  if (amount <= 0) {
    return {
      success: false,
      error: "Could not detect a valid INR amount (e.g., Rs 250 or ₹1,499).",
    };
  }

  const { feeOrTaxAmount, feeLabel } = extractFeeOrTax(trimmed);
  const safeFee = feeOrTaxAmount > 0 && feeOrTaxAmount < amount ? feeOrTaxAmount : 0;
  const baseAmount = Math.round((amount - safeFee) * 100) / 100;

  const txType = detectTransactionType(trimmed);
  const instrument = detectInstrument(trimmed, state);
  const { merchant, category } = extractMerchantAndCategory(
    trimmed,
    txType,
    instrument.matchedBnplMerchant,
  );
  const ref = extractReference(trimmed);

  const primaryBankId =
    state.bankAccounts.find((b) => b.isPrimary)?.id ?? state.bankAccounts[0]?.id;

  return {
    success: true,
    transaction: {
      type: txType,
      merchant,
      amount,
      baseAmount,
      feeOrTaxAmount: safeFee,
      ...(safeFee > 0 && feeLabel ? { feeLabel } : {}),
      category,
      instrumentType: instrument.instrumentType,
      instrumentId: instrument.instrumentId,
      instrumentName: instrument.instrumentName,
      ...(txType === "REPAYMENT" && primaryBankId
        ? { sourceBankAccountId: primaryBankId }
        : {}),
      timestamp: new Date().toISOString(),
      ref,
      autoCaptured: true,
      sourceSms: trimmed,
    },
  };
}
