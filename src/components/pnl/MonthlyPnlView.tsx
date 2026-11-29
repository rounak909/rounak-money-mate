"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Percent,
  Plus,
  ReceiptIndianRupee,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { AddEntryModal } from "@/components/transactions/AddEntryModal";
import { LuxuryBadge, LuxuryCard } from "@/components/ui/LuxuryCard";
import { getISTDateParts } from "@/lib/financeEngine";
import { formatINR } from "@/lib/format";
import { useMoneyMate } from "@/lib/MoneyMateContext";

interface PnlChartPoint {
  monthKey: string;
  label: string;
  totalIncome: number;
  totalOutflow: number;
  netProfitOrLoss: number;
  totalFeesAndTaxes: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PnlChartPoint }>;
}

function PnlChartTooltip({ active, payload }: CustomTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div className="rounded-xl border border-soft-black-border bg-soft-black p-3 text-xs text-ivory-light shadow-xl">
      <p className="editorial-serif text-sm font-semibold text-ivory-light">
        {point.label}
      </p>
      <div className="mt-2 space-y-1 font-mono tabular-nums">
        <p className="flex items-center justify-between gap-4">
          <span className="text-ivory-border/75">Total Earning:</span>
          <span className="font-semibold text-ivory-light">
            {formatINR(point.totalIncome)}
          </span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span className="text-ivory-border/75">Total Outflow:</span>
          <span className="font-semibold text-burnt">
            {formatINR(point.totalOutflow)}
          </span>
        </p>
        <p className="flex items-center justify-between gap-4 border-t border-soft-black-border pt-1">
          <span className="text-ivory-border/75">Net P&amp;L:</span>
          <span className="font-bold text-ivory-light">
            {formatINR(point.netProfitOrLoss, { showSign: true })}
          </span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span className="text-ivory-border/75">Tax / Fee Cut:</span>
          <span className="font-semibold text-burnt">
            {formatINR(point.totalFeesAndTaxes)}
          </span>
        </p>
      </div>
    </div>
  );
}

/**
 * Monthly Profit / Loss ("Plus vs Minus") & Tax, Card, and BNPL % Cut View.
 */
export function MonthlyPnlView() {
  const { state, isHydrated, monthlyPnl, dailyAllowance } = useMoneyMate();

  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);

  const activeMonthKey = selectedMonthKey ?? monthlyPnl[0]?.monthKey ?? "";
  const selectedMonth =
    monthlyPnl.find((m) => m.monthKey === activeMonthKey) ?? monthlyPnl[0];

  const feePctOfOutflow = useMemo(() => {
    if (!selectedMonth || selectedMonth.totalOutflow <= 0) return 0;
    return (
      Math.round(
        (selectedMonth.totalFeesAndTaxes / selectedMonth.totalOutflow) * 1000,
      ) / 10
    );
  }, [selectedMonth]);

  const savingsRatePct = useMemo(() => {
    if (!selectedMonth || selectedMonth.totalIncome <= 0) return null;
    return (
      Math.round(
        (selectedMonth.netProfitOrLoss / selectedMonth.totalIncome) * 1000,
      ) / 10
    );
  }, [selectedMonth]);

  const chartData = useMemo<PnlChartPoint[]>(() => {
    return monthlyPnl
      .slice()
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .map((rec) => ({
        monthKey: rec.monthKey,
        label: rec.label,
        totalIncome: rec.totalIncome,
        totalOutflow: rec.totalOutflow,
        netProfitOrLoss: rec.netProfitOrLoss,
        totalFeesAndTaxes: rec.totalFeesAndTaxes,
      }));
  }, [monthlyPnl]);

  const currentMonthFeeAudit = useMemo(() => {
    return state.transactions.filter(
      (tx) =>
        tx.feeOrTaxAmount > 0 &&
        getISTDateParts(tx.timestamp).monthKey ===
          dailyAllowance.currentMonthKey,
    );
  }, [state.transactions, dailyAllowance.currentMonthKey]);

  if (!selectedMonth) return null;

  const isProfit = selectedMonth.status === "PROFIT";

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-ivory-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <LuxuryBadge variant="burnt">Step 9 • Plus vs Minus P&amp;L</LuxuryBadge>
            <LuxuryBadge variant="black">
              Inspecting: {selectedMonth.label}
            </LuxuryBadge>
          </div>
          <h1 className="editorial-serif text-3xl font-semibold tracking-tight text-soft-black sm:text-4xl">
            Monthly Profit / Loss &amp; Fee Cuts
          </h1>
          <p className="mt-1 text-sm text-soft-black/70">
            Compare monthly earnings against real spends plus GST, card charges &amp; Navi/LazyPay/Slice/Snapmint cuts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsIncomeModalOpen(true)}
          className="inline-flex items-center gap-1.5 self-start rounded-xl bg-burnt px-4 py-2.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>Log Income</span>
        </button>
      </header>

      {/* Top 3-Card P&L Workflow Row */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Card 1 — Monthly Inflow vs Outflow (.ivory-card) */}
        <LuxuryCard
          variant="ivory"
          padding="md"
          className="lg:col-span-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-ivory-border pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                  {selectedMonth.label}
                </p>
                <h2 className="editorial-serif text-xl font-semibold text-soft-black">
                  Inflow vs Outflow
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsIncomeModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-soft-black px-2.5 py-1.5 text-[11px] font-semibold text-ivory-light transition-colors hover:bg-burnt"
              >
                <Plus className="h-3 w-3" />
                <span>Log Income</span>
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-xs font-medium text-soft-black/75">
                  <ArrowUpRight className="h-3.5 w-3.5 text-burnt" />
                  Total Monthly Earning
                </span>
                <span className="font-mono tabular-nums font-bold text-soft-black">
                  {formatINR(selectedMonth.totalIncome)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-xs font-medium text-soft-black/75">
                  <ArrowDownRight className="h-3.5 w-3.5 text-soft-black/70" />
                  Actual Base Spends
                </span>
                <span className="font-mono tabular-nums font-semibold text-soft-black">
                  {formatINR(selectedMonth.baseSpend)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-xs font-medium text-burnt-dark">
                  <Percent className="h-3.5 w-3.5 text-burnt" />
                  Taxes, Card &amp; BNPL Fees
                </span>
                <span className="font-mono tabular-nums font-bold text-burnt-dark">
                  {formatINR(selectedMonth.totalFeesAndTaxes)} ({feePctOfOutflow}
                  %)
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-3">
            <span className="text-xs font-semibold text-soft-black/80">
              Total Outflow (Base + Fees)
            </span>
            <span className="font-mono tabular-nums text-base font-bold text-soft-black">
              {formatINR(selectedMonth.totalOutflow)}
            </span>
          </div>
        </LuxuryCard>

        {/* Card 2 — Month-End Verdict: Plus vs Minus (.hero-burnt-card) */}
        <LuxuryCard
          variant="burnt"
          padding="lg"
          className="lg:col-span-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                data-testid="pnl-status-badge"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold tracking-wider uppercase ${
                  isProfit
                    ? "bg-soft-black text-ivory-light"
                    : "bg-ivory-light text-burnt-dark"
                }`}
              >
                {isProfit ? (
                  <TrendingUp className="h-3.5 w-3.5 text-burnt" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5 text-burnt-dark" />
                )}
                <span>
                  {isProfit ? "PLUS MEIN (PROFIT)" : "MINUS MEIN (LOSS)"}
                </span>
              </span>
              <span className="font-mono text-xs text-ivory-light/85">
                {selectedMonth.label}
              </span>
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold tracking-widest uppercase text-ivory-light/80">
                {isProfit ? "Net Monthly Profit" : "Net Monthly Loss"}
              </p>
              <p
                data-testid="pnl-net-verdict"
                className="editorial-serif tabular-nums mt-1.5 text-4xl font-semibold text-ivory-light sm:text-5xl"
              >
                {formatINR(selectedMonth.netProfitOrLoss, { showSign: true })}
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-ivory-light/20 pt-4">
            <div>
              <p className="text-[11px] text-ivory-light/80">Savings Rate</p>
              <p className="font-mono tabular-nums mt-0.5 text-base font-bold text-ivory-light">
                {savingsRatePct !== null ? `${savingsRatePct}%` : "No Income"}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-ivory-light/80">Fee Leakage</p>
              <p className="font-mono tabular-nums mt-0.5 text-base font-bold text-ivory-light">
                {formatINR(selectedMonth.totalFeesAndTaxes)} ({feePctOfOutflow}%)
              </p>
            </div>
          </div>
        </LuxuryCard>

        {/* Card 3 — Taxes, Card Fees & % Cut Breakdown (.black-card) */}
        <LuxuryCard
          variant="black"
          padding="md"
          className="lg:col-span-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-soft-black-border pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-widest uppercase text-burnt">
                  Charge Leakage
                </p>
                <h2 className="editorial-serif text-xl font-semibold text-ivory-light">
                  Taxes &amp; Fee % Cut
                </h2>
              </div>
              <span className="font-mono text-sm font-bold text-ivory-light">
                {formatINR(selectedMonth.totalFeesAndTaxes)}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {selectedMonth.feeBreakdown.length === 0 ? (
                <p className="text-xs text-ivory-border/75">
                  Zero taxes or fees recorded for {selectedMonth.label}.
                </p>
              ) : (
                selectedMonth.feeBreakdown.map((item) => {
                  const shareOfFees =
                    selectedMonth.totalFeesAndTaxes > 0
                      ? Math.round(
                          (item.amount / selectedMonth.totalFeesAndTaxes) *
                            1000,
                        ) / 10
                      : 0;
                  return (
                    <div key={item.bucket} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-ivory-light/90">
                          {item.label}
                        </span>
                        <span className="font-mono tabular-nums shrink-0 font-semibold text-ivory-light">
                          {formatINR(item.amount)} ({shareOfFees}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full border border-soft-black-border bg-soft-black-card">
                        <div
                          className="h-full rounded-full bg-burnt transition-all duration-300"
                          style={{ width: `${Math.min(100, shareOfFees)}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <p className="mt-4 border-t border-soft-black-border pt-3 text-[11px] text-ivory-border/70">
            Tracks GST, Food/UPI platform charges, Card fees, and Navi/LazyPay/Slice/Snapmint cuts.
          </p>
        </LuxuryCard>
      </section>

      {/* Month-by-Month Profit vs Loss Recharts BarChart */}
      <LuxuryCard variant="ivory" padding="md">
        <div className="flex flex-col gap-2 border-b border-ivory-border pb-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
              Earning vs Outflow Trajectory
            </p>
            <h2 className="editorial-serif mt-0.5 text-2xl font-semibold text-soft-black">
              Month-by-Month Profit vs Loss Chart
            </h2>
          </div>

          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-soft-black">
              <span className="h-3 w-3 rounded-sm bg-soft-black" />
              Total Earning
            </span>
            <span className="inline-flex items-center gap-1.5 text-soft-black">
              <span className="h-3 w-3 rounded-sm bg-burnt" />
              Total Outflow
            </span>
          </div>
        </div>

        <div className="mt-4 h-72 w-full">
          {isHydrated ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#D2BFA4"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#101010", fontSize: 12, fontWeight: 600 }}
                  axisLine={{ stroke: "#D2BFA4" }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(value: number) =>
                    formatINR(value, { compact: true })
                  }
                  tick={{ fill: "#101010", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip
                  cursor={{ fill: "rgba(16, 16, 16, 0.05)" }}
                  content={<PnlChartTooltip />}
                />
                <Bar
                  dataKey="totalIncome"
                  name="Total Earning"
                  fill="#101010"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                />
                <Bar
                  dataKey="totalOutflow"
                  name="Total Outflow"
                  fill="#D5360C"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center rounded-xl border border-ivory-border bg-ivory-light text-xs font-medium text-soft-black/60">
              Loading Profit vs Loss chart...
            </div>
          )}
        </div>
      </LuxuryCard>

      {/* Interactive Month-by-Month History Archive Grid + Current-Month Fee Audit Trail */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <LuxuryCard variant="ivory" padding="md" className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ivory-border pb-3.5">
            <div>
              <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                Click Any Month To Inspect
              </p>
              <h2 className="editorial-serif mt-0.5 text-xl font-semibold text-soft-black">
                Month-by-Month History Archive
              </h2>
            </div>
            <LuxuryBadge variant="black">
              {monthlyPnl.length} Months
            </LuxuryBadge>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {monthlyPnl.map((rec) => {
              const isSelected = rec.monthKey === selectedMonth.monthKey;
              const recIsProfit = rec.status === "PROFIT";

              return (
                <button
                  key={rec.monthKey}
                  type="button"
                  onClick={() => setSelectedMonthKey(rec.monthKey)}
                  data-testid={`pnl-month-${rec.monthKey}`}
                  className={`rounded-2xl p-4 text-left transition-all ${
                    isSelected
                      ? "bg-soft-black text-ivory-light ring-2 ring-burnt"
                      : "border border-ivory-border bg-ivory-light text-soft-black hover:border-soft-black/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="editorial-serif text-lg font-semibold">
                        {rec.label}
                      </span>
                      {rec.isLiveCurrentMonth ? (
                        <span className="rounded-md bg-burnt px-1.5 py-0.5 text-[10px] font-bold uppercase text-ivory-light">
                          LIVE
                        </span>
                      ) : null}
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        recIsProfit
                          ? isSelected
                            ? "bg-soft-black-card text-ivory-light border border-soft-black-border"
                            : "bg-soft-black text-ivory-light"
                          : "bg-burnt text-ivory-light"
                      }`}
                    >
                      {recIsProfit ? "PROFIT" : "LOSS"}
                    </span>
                  </div>

                  <p className="editorial-serif tabular-nums mt-3 text-2xl font-semibold">
                    {formatINR(rec.netProfitOrLoss, { showSign: true })}
                  </p>

                  <div
                    className={`mt-3 grid grid-cols-3 gap-2 border-t pt-2.5 font-mono text-[11px] ${
                      isSelected
                        ? "border-soft-black-border text-ivory-border/80"
                        : "border-ivory-border text-soft-black/75"
                    }`}
                  >
                    <div>
                      <p className="text-[10px] opacity-75">Inflow</p>
                      <p className="font-semibold">
                        {formatINR(rec.totalIncome, { compact: true })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] opacity-75">Outflow</p>
                      <p className="font-semibold">
                        {formatINR(rec.totalOutflow, { compact: true })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] opacity-75">Fee Cut</p>
                      <p className="font-semibold text-burnt">
                        {formatINR(rec.totalFeesAndTaxes)}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </LuxuryCard>

        {/* Live Current-Month Fee & Tax Audit Trail */}
        <LuxuryCard variant="black" padding="md" className="lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-soft-black-border pb-3.5">
            <div className="flex items-center gap-2">
              <ReceiptIndianRupee className="h-4 w-4 text-burnt" />
              <h2 className="editorial-serif text-xl font-semibold text-ivory-light">
                Live Fee &amp; Tax Audit
              </h2>
            </div>
            <LuxuryBadge variant="burnt">
              {dailyAllowance.currentMonthKey}
            </LuxuryBadge>
          </div>

          <p className="mt-2.5 text-xs text-ivory-border/75">
            Every current-month spend carrying GST, platform charges, card fees, or Navi/LazyPay/Snapmint cuts.
          </p>

          <div className="mt-3 divide-y divide-soft-black-border max-h-[340px] overflow-y-auto pr-1">
            {currentMonthFeeAudit.length === 0 ? (
              <p className="py-8 text-center text-xs text-ivory-border/70">
                No extra tax or fee transactions logged this month yet.
              </p>
            ) : (
              currentMonthFeeAudit.map((tx) => {
                const feePct =
                  tx.amount > 0
                    ? Math.round((tx.feeOrTaxAmount / tx.amount) * 1000) / 10
                    : 0;
                return (
                  <div
                    key={tx.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ivory-light">
                        {tx.merchant}
                      </p>
                      <p className="truncate text-[11px] text-ivory-border/70">
                        {tx.instrumentName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-burnt font-semibold">
                        {tx.feeLabel ?? "GST / Fee Cut"} ({feePct}% of bill)
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <p className="text-sm font-bold text-burnt">
                        +{formatINR(tx.feeOrTaxAmount)} fee
                      </p>
                      <p className="text-[11px] text-ivory-border/70">
                        Total {formatINR(tx.amount)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </LuxuryCard>
      </section>

      <AddEntryModal
        isOpen={isIncomeModalOpen}
        onClose={() => setIsIncomeModalOpen(false)}
        initialTab="INCOME"
      />
    </div>
  );
}
