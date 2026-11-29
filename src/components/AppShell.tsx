"use client";

import type { ComponentType, ReactNode } from "react";
import {
  CalendarDays,
  CreditCard,
  LayoutDashboard,
  PieChart,
  TrendingUp,
} from "lucide-react";

export type NavTabId = "dashboard" | "accounts" | "grid" | "pnl" | "analytics";

export interface NavItem {
  id: NavTabId;
  label: string;
  mobileLabel: string;
  subtitle: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    mobileLabel: "Home",
    subtitle: "Home Overview",
    icon: LayoutDashboard,
  },
  {
    id: "accounts",
    label: "Accounts & BNPL",
    mobileLabel: "Accounts",
    subtitle: "Banks, Cards, Navi, LazyPay, Slice & Snapmint",
    icon: CreditCard,
  },
  {
    id: "grid",
    label: "30-Day Grid",
    mobileLabel: "30-Day",
    subtitle: "Daily Allowance & Budgets",
    icon: CalendarDays,
  },
  {
    id: "pnl",
    label: "Monthly P&L",
    mobileLabel: "P&L",
    subtitle: "Profit/Loss & Tax/Fee Cuts",
    icon: TrendingUp,
  },
  {
    id: "analytics",
    label: "Analytics & Sync",
    mobileLabel: "Sync",
    subtitle: "Charts, SMS Webhook & Backup",
    icon: PieChart,
  },
];

const LOCKED_PALETTE = [
  { name: "Burnt Orange", hex: "#D5360C", swatchClass: "bg-burnt" },
  { name: "Warm Ivory", hex: "#E6D5BD", swatchClass: "bg-ivory" },
  { name: "Soft Black", hex: "#101010", swatchClass: "bg-soft-black border border-soft-black-border" },
];

export interface AppShellProps {
  activeTab: NavTabId;
  onTabChange: (tab: NavTabId) => void;
  children: ReactNode;
}

/**
 * Responsive application shell with sticky Soft Black sidebar on desktop
 * and compact header + native-style Soft Black bottom tab bar on mobile PWA.
 */
export function AppShell({ activeTab, onTabChange, children }: AppShellProps) {
  const currentItem =
    NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-ivory text-soft-black lg:flex">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:shrink-0 lg:flex-col lg:justify-between lg:sticky lg:top-0 lg:h-screen bg-soft-black text-ivory-light border-r border-soft-black-border px-5 py-6">
        <div className="space-y-7">
          {/* Brand Logo Mark */}
          <div className="flex items-center gap-3 px-1">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-burnt text-ivory-light font-serif text-xl font-bold shadow-sm"
              aria-hidden="true"
            >
              M
            </div>
            <div className="min-w-0">
              <p className="editorial-serif text-lg font-semibold leading-tight text-ivory-light">
                Money Mate
              </p>
              <p className="text-[11px] font-medium tracking-widest uppercase text-ivory-border/75">
                Personal Finance
              </p>
            </div>
          </div>

          {/* User Badge */}
          <div className="flex items-center gap-3 rounded-2xl bg-soft-black-card border border-soft-black-border px-3.5 py-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-burnt/20 border border-burnt/50 text-xs font-bold tracking-wider text-ivory-light">
              RA
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ivory-light">
                Rounak Arora
              </p>
              <p className="truncate text-[11px] text-ivory-border/70">
                Personal Ledger • INR
              </p>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Primary Navigation" className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left transition-colors ${
                    isActive
                      ? "bg-burnt text-ivory-light shadow-sm"
                      : "text-ivory-border/80 hover:bg-soft-black-card hover:text-ivory-light"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? "text-ivory-light"
                        : "text-ivory-border/70 group-hover:text-ivory-light"
                    }`}
                    strokeWidth={2}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold leading-tight">
                      {item.label}
                    </p>
                    <p
                      className={`mt-0.5 truncate text-[11px] leading-tight ${
                        isActive ? "text-ivory-light/85" : "text-ivory-border/55"
                      }`}
                    >
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Locked Palette Reference Strip */}
        <div className="rounded-2xl bg-soft-black-card border border-soft-black-border p-3.5">
          <p className="text-[10px] font-semibold tracking-widest uppercase text-ivory-border/65 mb-2.5">
            Locked Editorial Palette
          </p>
          <div className="space-y-2">
            {LOCKED_PALETTE.map((token) => (
              <div
                key={token.hex}
                className="flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-3.5 w-3.5 shrink-0 rounded-full ${token.swatchClass}`}
                    aria-hidden="true"
                  />
                  <span className="truncate text-ivory-light/90">
                    {token.name}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-ivory-border/70">
                  {token.hex}
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Compact Top Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-ivory-border bg-ivory-card/95 px-4 pb-3 pt-safe backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-burnt text-ivory-light font-serif text-base font-bold"
              aria-hidden="true"
            >
              M
            </div>
            <div className="min-w-0">
              <p className="editorial-serif truncate text-base font-semibold leading-none text-soft-black">
                Money Mate
              </p>
              <p className="mt-0.5 truncate text-[11px] font-medium text-soft-black/65">
                {currentItem.label}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 rounded-full bg-soft-black px-2.5 py-1 text-ivory-light">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-burnt text-[10px] font-bold">
              RA
            </span>
            <span className="text-xs font-medium">Rounak</span>
          </div>
        </header>

        {/* Scrollable Page Canvas */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-24 sm:px-6 sm:py-7 lg:px-10 lg:py-9 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Native-PWA-Style Fixed Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-soft-black-border bg-soft-black/98 px-1.5 pt-1.5 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className="grid grid-cols-5 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition-colors ${
                  isActive
                    ? "bg-burnt text-ivory-light"
                    : "text-ivory-border/75 hover:text-ivory-light"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={2} />
                <span className="w-full truncate text-center text-[10px] font-semibold leading-tight">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
