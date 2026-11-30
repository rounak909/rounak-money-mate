export interface FormatINROptions {
  /** Number of decimal places to display (default: auto — 0 for whole rupees, 2 when paise are present). */
  decimals?: number;
  /** Prefix positive non-zero values with "+" when true. */
  showSign?: boolean;
  /** Format large numbers in compact Indian notation (K, L, Cr) when true. */
  compact?: boolean;
}

/**
 * Formats a numeric amount into Indian Rupee (en-IN) currency string, e.g. ₹9,750 or ₹2,139.28.
 */
export function formatINR(
  amount: number,
  options: FormatINROptions = {},
): string {
  const { decimals, showSign = false, compact = false } = options;

  if (!Number.isFinite(amount)) {
    return "₹0";
  }

  const roundedAbs = Math.round(Math.abs(amount) * 100) / 100;
  const isNegative = amount < 0 && roundedAbs > 0;
  const signPrefix = isNegative ? "-" : showSign && roundedAbs > 0 ? "+" : "";

  if (compact) {
    if (roundedAbs >= 1_00_00_000) {
      return `${signPrefix}₹${(roundedAbs / 1_00_00_000).toFixed(2)}Cr`;
    }
    if (roundedAbs >= 1_00_000) {
      return `${signPrefix}₹${(roundedAbs / 1_00_000).toFixed(2)}L`;
    }
    if (roundedAbs >= 1_000) {
      return `${signPrefix}₹${(roundedAbs / 1_000).toFixed(1)}K`;
    }
  }

  const hasPaise = !Number.isInteger(roundedAbs);
  const resolvedDecimals = decimals !== undefined ? decimals : hasPaise ? 2 : 0;

  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: resolvedDecimals,
    maximumFractionDigits: resolvedDecimals,
  }).format(roundedAbs);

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
