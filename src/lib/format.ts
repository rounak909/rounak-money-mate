export interface FormatINROptions {
  /** Number of decimal places to display (default: 0). */
  decimals?: number;
  /** Prefix positive non-zero values with "+" when true. */
  showSign?: boolean;
  /** Format large numbers in compact Indian notation (K, L, Cr) when true. */
  compact?: boolean;
}

/**
 * Formats a numeric amount into Indian Rupee (en-IN) currency string, e.g. ₹9,750.
 */
export function formatINR(
  amount: number,
  options: FormatINROptions = {},
): string {
  const { decimals = 0, showSign = false, compact = false } = options;

  if (!Number.isFinite(amount)) {
    return "₹0";
  }

  const isNegative = amount < 0;
  const absValue = Math.abs(amount);
  const signPrefix = isNegative ? "-" : showSign && amount > 0 ? "+" : "";

  if (compact) {
    if (absValue >= 1_00_00_000) {
      return `${signPrefix}₹${(absValue / 1_00_00_000).toFixed(2)}Cr`;
    }
    if (absValue >= 1_00_000) {
      return `${signPrefix}₹${(absValue / 1_00_000).toFixed(2)}L`;
    }
    if (absValue >= 1_000) {
      return `${signPrefix}₹${(absValue / 1_000).toFixed(1)}K`;
    }
  }

  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(absValue);

  return `${signPrefix}${formatted}`;
}

/**
 * Formats a calendar day of month with English ordinal suffix (1st, 2nd, 3rd, 4th...).
 */
export function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}
