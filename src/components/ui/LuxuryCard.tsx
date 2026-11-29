import type { HTMLAttributes, ReactNode } from "react";

export type LuxurySurfaceVariant = "ivory" | "black" | "burnt";
export type LuxuryPadding = "sm" | "md" | "lg";

const SURFACE_CLASSES: Record<LuxurySurfaceVariant, string> = {
  ivory: "ivory-card",
  black: "black-card",
  burnt: "hero-burnt-card",
};

const PADDING_CLASSES: Record<LuxuryPadding, string> = {
  sm: "p-4 sm:p-5",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
};

export interface LuxuryCardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: LuxurySurfaceVariant;
  padding?: LuxuryPadding;
  interactive?: boolean;
  children: ReactNode;
}

/**
 * Editorial container card supporting Warm Ivory, Soft Black, and Burnt Orange surfaces.
 */
export function LuxuryCard({
  variant = "ivory",
  padding = "md",
  interactive = false,
  className = "",
  children,
  ...rest
}: LuxuryCardProps) {
  const interactiveClasses = interactive
    ? "transition-transform duration-200 hover:-translate-y-0.5"
    : "";

  return (
    <div
      className={`rounded-2xl ${SURFACE_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${interactiveClasses} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}

export type LuxuryBadgeVariant = "burnt" | "ivory" | "black" | "outline";

const BADGE_CLASSES: Record<LuxuryBadgeVariant, string> = {
  burnt: "bg-burnt text-ivory-light border border-burnt-dark/30",
  ivory: "bg-ivory-light text-soft-black border border-ivory-border",
  black: "bg-soft-black text-ivory-light border border-soft-black-border",
  outline: "bg-transparent text-current border border-current/25",
};

export interface LuxuryBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: LuxuryBadgeVariant;
  children: ReactNode;
}

/**
 * Compact editorial pill badge for categories, instruments, and status tags.
 */
export function LuxuryBadge({
  variant = "ivory",
  className = "",
  children,
  ...rest
}: LuxuryBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide uppercase ${BADGE_CLASSES[variant]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </span>
  );
}
