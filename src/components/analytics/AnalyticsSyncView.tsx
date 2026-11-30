"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Trash2,
  Upload,
  Webhook,
  XCircle,
} from "lucide-react";
import { LuxuryBadge, LuxuryCard } from "@/components/ui/LuxuryCard";
import { useToast } from "@/components/ui/ToastProvider";
import { getISTDateParts } from "@/lib/financeEngine";
import { formatINR } from "@/lib/format";
import { useMoneyMate } from "@/lib/MoneyMateContext";

interface HealthAuditCheck {
  id: string;
  label: string;
  ok: boolean;
  status: "PASS" | "WARN" | "FAIL";
  critical: boolean;
  detail: string;
}

interface HealthAuditReport {
  ok: boolean;
  status: "HEALTHY" | "DEGRADED";
  cloudConfigured: boolean;
  checkedAtIST: string;
  checks: HealthAuditCheck[];
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const EDITORIAL_PIE_COLORS = [
  "#D5360C",
  "#101010",
  "#8C5A3C",
  "#52493E",
  "#C87D55",
];

const WEBHOOK_SAMPLE_PAYLOAD = JSON.stringify(
  {
    smsText:
      "Alert: Rs 250.00 debited from HDFC Bank A/c XX4821 via UPI to SWIGGY (incl. Rs 22 GST & platform fee).",
    secret: "YOUR_OPTIONAL_SECRET",
    sender: "Phone-Auto-SMS",
  },
  null,
  2,
);

const PHONE_SETUP_STEPS: Record<
  "IPHONE" | "ANDROID",
  { title: string; steps: string[] }
> = {
  IPHONE: {
    title: "iPhone Shortcuts Automation (3 Steps)",
    steps: [
      'Open the Apple Shortcuts app → Automation → "+" → Transaction / Message trigger (Bank/UPI/Card senders).',
      'Add action "Get Contents of URL", paste your Money Mate Webhook URL, and set Method to POST with JSON body.',
      'Map `smsText` to Shortcut Input (Message Content) and optional `secret` header, then disable "Ask Before Running".',
    ],
  },
  ANDROID: {
    title: "Android Notification Forwarder (3 Steps)",
    steps: [
      "Install HTTP Shortcuts, MacroDroid, or Tasker and trigger on Banking / SMS / Navi / LazyPay / Slice / Snapmint notifications.",
      "Configure a POST HTTP Request to your Money Mate Webhook URL with Content-Type: application/json.",
      'Send `{ "smsText": "{notification_text}", "secret": "YOUR_OPTIONAL_SECRET" }` so Money Mate auto-logs instantly.',
    ],
  },
};

interface CategoryPiePoint {
  name: string;
  value: number;
  pct: number;
  color: string;
}

interface InstrumentBarPoint {
  name: string;
  spend: number;
  txCount: number;
}

function CategoryPieTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CategoryPiePoint }>;
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="rounded-xl border border-soft-black-border bg-soft-black px-3 py-2 text-xs text-ivory-light shadow-xl">
      <p className="font-semibold text-ivory-light">{item.name}</p>
      <p className="mt-0.5 font-mono tabular-nums text-burnt">
        {formatINR(item.value)} ({item.pct}%)
      </p>
    </div>
  );
}

function InstrumentBarTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: InstrumentBarPoint }>;
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="rounded-xl border border-soft-black-border bg-soft-black px-3 py-2 text-xs text-ivory-light shadow-xl">
      <p className="font-semibold text-ivory-light">{item.name}</p>
      <p className="mt-0.5 font-mono tabular-nums text-burnt">
        {formatINR(item.spend)} ({item.txCount} txns)
      </p>
    </div>
  );
}

function escapeCsvField(raw: string | number): string {
  const text = String(raw);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Analytics Charts, JSON/CSV Export & Backup, and iPhone/Android SMS Webhook Setup.
 */
export function AnalyticsSyncView() {
  const {
    state,
    isHydrated,
    cloudEnabled,
    isSyncingCloud,
    lastCloudSyncAt,
    cloudSyncError,
    syncCloudNow,
    dailyAllowance,
    resetTo10kDemo,
    clearDemoTransactions,
    exportBackupJson,
    importBackupJson,
  } = useMoneyMate();
  const { showToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [phoneTab, setPhoneTab] = useState<"IPHONE" | "ANDROID">("IPHONE");
  const [copiedKey, setCopiedKey] = useState<"URL" | "JSON" | "HEALTH" | null>(
    null,
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [permissionOverride, setPermissionOverride] = useState<
    NotificationPermission | null
  >(null);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [healthReport, setHealthReport] = useState<HealthAuditReport | null>(
    null,
  );
  const [isAuditingHealth, setIsAuditingHealth] = useState(false);
  const [healthAuditError, setHealthAuditError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadInitialHealthAudit = async () => {
      try {
        const response = await fetch("/api/health", {
          method: "GET",
          cache: "no-store",
        });
        const data = (await response.json()) as HealthAuditReport;
        if (active && Array.isArray(data.checks)) {
          setHealthReport(data);
          setHealthAuditError(null);
        }
      } catch {
        if (active) {
          setHealthAuditError("Unable to reach /api/health endpoint.");
        }
      }
    };
    void loadInitialHealthAudit();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const isIosDevice =
    isHydrated &&
    typeof navigator !== "undefined" &&
    /iPad|iPhone|iPod/.test(navigator.userAgent);

  const isStandaloneMode =
    isHydrated &&
    typeof window !== "undefined" &&
    window.matchMedia("(display-mode: standalone)").matches;

  const notificationPermission: NotificationPermission | "unsupported" =
    !isHydrated || typeof window === "undefined" || !("Notification" in window)
      ? "unsupported"
      : (permissionOverride ?? window.Notification.permission);

  const webhookUrl =
    isHydrated && typeof window !== "undefined"
      ? `${window.location.origin}/api/webhook/sms`
      : "/api/webhook/sms";

  const healthMonitorUrl =
    isHydrated && typeof window !== "undefined"
      ? `${window.location.origin}/api/health`
      : "/api/health";

  // Category Donut Chart Data
  const categoryData = useMemo<CategoryPiePoint[]>(() => {
    const map = new Map<string, number>();
    let total = 0;

    for (const tx of state.transactions) {
      if (tx.type !== "EXPENSE") continue;
      map.set(tx.category, (map.get(tx.category) ?? 0) + tx.amount);
      total += tx.amount;
    }

    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], idx) => ({
        name,
        value: Math.round(value * 100) / 100,
        pct: total > 0 ? Math.round((value / total) * 1000) / 10 : 0,
        color: EDITORIAL_PIE_COLORS[idx % EDITORIAL_PIE_COLORS.length],
      }));
  }, [state.transactions]);

  // Payment Instrument BarChart Data
  const instrumentSplitData = useMemo<InstrumentBarPoint[]>(() => {
    const groups = {
      BANK: { name: "Bank / UPI", spend: 0, txCount: 0 },
      CC: { name: "Credit Cards", spend: 0, txCount: 0 },
      BNPL: { name: "BNPL / EMI", spend: 0, txCount: 0 },
    };

    for (const tx of state.transactions) {
      if (tx.type !== "EXPENSE") continue;
      groups[tx.instrumentType].spend =
        Math.round((groups[tx.instrumentType].spend + tx.amount) * 100) / 100;
      groups[tx.instrumentType].txCount += 1;
    }

    return [groups.BANK, groups.CC, groups.BNPL];
  }, [state.transactions]);

  // Top Merchant Drain Leaderboard
  const topMerchants = useMemo(() => {
    const map = new Map<string, { merchant: string; spend: number; count: number }>();

    for (const tx of state.transactions) {
      if (tx.type !== "EXPENSE") continue;
      const existing = map.get(tx.merchant);
      if (existing) {
        existing.spend = Math.round((existing.spend + tx.amount) * 100) / 100;
        existing.count += 1;
      } else {
        map.set(tx.merchant, {
          merchant: tx.merchant,
          spend: tx.amount,
          count: 1,
        });
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.spend - a.spend)
      .slice(0, 5);
  }, [state.transactions]);

  const handleCopy = async (kind: "URL" | "JSON" | "HEALTH", text: string) => {
    let copied = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    // Fallback for non-HTTPS HTTP LAN origins (e.g. http://192.168.x.x:3000 on iOS Safari).
    if (!copied && typeof document !== "undefined") {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
      } catch {
        // Ignore if browser blocks programmatic copy.
      }
    }

    setCopiedKey(kind);
    showToast({
      title:
        kind === "URL"
          ? "Webhook URL Copied"
          : kind === "HEALTH"
            ? "Health Monitor URL Copied"
            : "JSON Payload Copied",
      description:
        kind === "URL" || kind === "HEALTH"
          ? text
          : "Paste into iPhone Shortcuts or Android HTTP Forwarder.",
      variant: "info",
    });
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === kind ? null : prev));
    }, 2200);
  };

  const handleExportJson = () => {
    const json = exportBackupJson();
    const filename = `money-mate-rounak-backup-${dailyAllowance.todayDateKey}.json`;
    triggerFileDownload(filename, json, "application/json;charset=utf-8");
    showToast({
      title: "Exported JSON Backup",
      description: `${filename} downloaded cleanly.`,
      variant: "success",
    });
  };

  const handleExportCsv = () => {
    const header = [
      "Date",
      "Merchant",
      "Type",
      "Category",
      "Instrument",
      "Base Amount",
      "Tax/Fee Cut",
      "Total Amount",
      "Ref",
    ].join(",");

    const rows = state.transactions.map((tx) => {
      const istDate = getISTDateParts(tx.timestamp).dateKey;
      return [
        escapeCsvField(istDate),
        escapeCsvField(tx.merchant),
        escapeCsvField(tx.type),
        escapeCsvField(tx.category),
        escapeCsvField(tx.instrumentName),
        escapeCsvField(tx.baseAmount),
        escapeCsvField(tx.feeOrTaxAmount),
        escapeCsvField(tx.amount),
        escapeCsvField(tx.ref),
      ].join(",");
    });

    const csv = [header, ...rows].join("\n");
    const filename = `money-mate-rounak-ledger-${dailyAllowance.todayDateKey}.csv`;
    triggerFileDownload(filename, csv, "text/csv;charset=utf-8");
    showToast({
      title: "Exported CSV Ledger",
      description: `${rows.length} transactions saved to ${filename}.`,
      variant: "success",
    });
  };

  const handleImportJsonFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const result = importBackupJson(text);
      if (result.success) {
        showToast({
          title: "Backup Restored",
          description: `Imported ledger from ${file.name}.`,
          variant: "success",
        });
      } else {
        showToast({
          title: "Import Failed",
          description: result.error ?? "Invalid backup JSON file.",
          variant: "revert",
        });
      }
    } catch {
      showToast({
        title: "Import Failed",
        description: "Unable to read selected JSON file.",
        variant: "revert",
      });
    }
  };

  const handleClearDemo = () => {
    clearDemoTransactions();
    setConfirmClear(false);
    showToast({
      title: "Reset Everything to Empty",
      description:
        "Cleared all accounts, cards, BNPL lines, and demo transactions (₹0).",
      variant: "info",
    });
  };

  const handleResetDemo = () => {
    resetTo10kDemo();
    setConfirmClear(false);
    showToast({
      title: "Reset to ₹10,000 Demo",
      description: "Restored starter HDFC ₹10,000 minus ₹250 Swiggy = ₹9,750.",
      variant: "info",
    });
  };

  const handleTestNotification = async () => {
    try {
      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        window.Notification.permission === "default"
      ) {
        const perm = await window.Notification.requestPermission();
        setPermissionOverride(perm);
        if (perm === "granted") {
          new window.Notification("Money Mate • Live Alert", {
            body: `Safe to spend today: ${formatINR(dailyAllowance.todaySafeToSpend)} • HDFC & BNPL synced.`,
          });
        }
      } else if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        window.Notification.permission === "granted"
      ) {
        new window.Notification("Money Mate • Live Alert", {
          body: `Safe to spend today: ${formatINR(dailyAllowance.todaySafeToSpend)} • HDFC & BNPL synced.`,
        });
      }
    } catch {
      // Guard against browsers/iOS non-HTTPS contexts where Notification constructor throws.
    }

    showToast({
      title: "Push & Toast Alert Verified",
      description: `Today's Safe Allowance: ${formatINR(dailyAllowance.todaySafeToSpend)} (Browser permission: ${notificationPermission}).`,
      variant: "success",
    });
  };

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
        showToast({
          title: "Installing Money Mate",
          description: "Added to your home screen in standalone mode.",
          variant: "success",
        });
      }
      setDeferredPrompt(null);
      return;
    }

    showToast({
      title: "Install Money Mate PWA",
      description: isIosDevice
        ? "Tap Safari Share → Add to Home Screen."
        : "Use Safari Share → Add to Home Screen (iPhone) or Chrome Menu → Install App (Android).",
      variant: "info",
    });
  };

  const handleSyncCloudNow = async () => {
    const result = await syncCloudNow();
    if (result.cloudEnabled) {
      showToast({
        title:
          result.syncedCount > 0
            ? `Synced ${result.syncedCount} new SMS ${result.syncedCount === 1 ? "entry" : "entries"}`
            : "Supabase Cloud Synced",
        description:
          result.syncedCount > 0
            ? "Latest iPhone/SMS webhook entries and balances pulled from cloud."
            : "Your Money Mate ledger matches Supabase cloud state.",
        variant: result.syncedCount > 0 ? "success" : "info",
      });
    } else {
      showToast({
        title: "Local Only Mode",
        description:
          "Supabase env vars are not set locally. Deployed Vercel app syncs automatically.",
        variant: "info",
      });
    }
  };

  const handleRunHealthAudit = async () => {
    setIsAuditingHealth(true);
    try {
      const response = await fetch("/api/health", {
        method: "GET",
        cache: "no-store",
      });
      const data = (await response.json()) as HealthAuditReport;
      if (Array.isArray(data.checks)) {
        setHealthReport(data);
        setHealthAuditError(null);
        showToast({
          title:
            data.status === "HEALTHY"
              ? "System Health: HEALTHY"
              : "System Health: DEGRADED",
          description: `Verified ${data.checks.length} watchdog checks at ${data.checkedAtIST}.`,
          variant: data.ok ? "success" : "revert",
        });
      } else {
        setHealthAuditError("Unexpected response format from /api/health.");
      }
    } catch {
      setHealthAuditError("Network error while running /api/health audit.");
      showToast({
        title: "Health Audit Failed",
        description: "Unable to reach /api/health.",
        variant: "revert",
      });
    } finally {
      setIsAuditingHealth(false);
    }
  };

  const lastCloudSyncLabel =
    isHydrated && lastCloudSyncAt
      ? new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        }).format(new Date(lastCloudSyncAt))
      : null;

  const activePhoneGuide = PHONE_SETUP_STEPS[phoneTab];

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-ivory-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <LuxuryBadge variant="burnt">Analytics &amp; Sync</LuxuryBadge>
            <LuxuryBadge variant="black">
              {state.transactions.length} Ledger Entries
            </LuxuryBadge>
            <LuxuryBadge variant={cloudEnabled ? "burnt" : "ivory"}>
              {cloudEnabled
                ? "Supabase Cloud Sync: Connected"
                : "Cloud Sync: Local Only"}
            </LuxuryBadge>
          </div>
          <h1 className="editorial-serif text-3xl font-semibold tracking-tight text-soft-black sm:text-4xl">
            Analytics, Backup &amp; Phone Sync
          </h1>
          <p className="mt-1 text-sm text-soft-black/70">
            Category &amp; instrument intelligence, Excel/JSON exports, and automated iPhone/Android SMS webhook setup.
          </p>
        </div>
      </header>

      {/* Top 2-Card Editorial Charts Row */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Card (.ivory-card) — Category Spend Breakdown Donut */}
        <LuxuryCard
          variant="ivory"
          padding="md"
          className="lg:col-span-6 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2 border-b border-ivory-border pb-3">
            <div>
              <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                Spend Distribution
              </p>
              <h2 className="editorial-serif mt-0.5 text-xl font-semibold text-soft-black">
                Category Spend Breakdown
              </h2>
            </div>
            <LuxuryBadge variant="burnt">Donut Chart</LuxuryBadge>
          </div>

          {categoryData.length === 0 ? (
            <p className="py-16 text-center text-sm text-soft-black/65">
              No expense transactions yet to chart. Log a spend or reset demo to view category distribution.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-center">
              <div className="h-56 w-full sm:col-span-6">
                {isHydrated ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={84}
                        paddingAngle={3}
                        stroke="#EFE3D2"
                        strokeWidth={2}
                      >
                        {categoryData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<CategoryPieTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-soft-black/60">
                    Loading category chart...
                  </div>
                )}
              </div>

              <div className="space-y-2 sm:col-span-6">
                {categoryData.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 rounded-xl border border-ivory-border bg-ivory-light px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3 w-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-semibold text-soft-black">
                        {item.name}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums shrink-0 font-semibold text-soft-black/85">
                      {formatINR(item.value)} ({item.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </LuxuryCard>

        {/* Right Card (.black-card) — Payment Instrument Split & Top Merchant Drain */}
        <LuxuryCard
          variant="black"
          padding="md"
          className="lg:col-span-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-soft-black-border pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-widest uppercase text-burnt">
                  Channel Velocity
                </p>
                <h2 className="editorial-serif mt-0.5 text-xl font-semibold text-ivory-light">
                  Instrument Split &amp; Top Drains
                </h2>
              </div>
              <LuxuryBadge variant="burnt">Bank • CC • BNPL</LuxuryBadge>
            </div>

            <div className="mt-4 h-44 w-full">
              {isHydrated ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={instrumentSplitData}
                    margin={{ top: 6, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#262626"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: "#EFE3D2", fontSize: 11, fontWeight: 600 }}
                      axisLine={{ stroke: "#262626" }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(value: number) =>
                        formatINR(value, { compact: true })
                      }
                      tick={{ fill: "#D2BFA4", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(213, 54, 12, 0.12)" }}
                      content={<InstrumentBarTooltip />}
                    />
                    <Bar
                      dataKey="spend"
                      fill="#D5360C"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-ivory-border/70">
                  Loading instrument chart...
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 border-t border-soft-black-border pt-3.5">
            <p className="text-[11px] font-semibold tracking-widest uppercase text-ivory-border/75 mb-2.5">
              Top Merchant Drain Leaderboard
            </p>
            {topMerchants.length === 0 ? (
              <p className="text-xs text-ivory-border/65">
                No merchant spend recorded yet.
              </p>
            ) : (
              <div className="space-y-1.5">
                {topMerchants.map((m, idx) => (
                  <div
                    key={m.merchant}
                    className="flex items-center justify-between gap-3 rounded-lg bg-soft-black-card border border-soft-black-border px-3 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-bold text-burnt">
                        #{idx + 1}
                      </span>
                      <span className="truncate font-semibold text-ivory-light">
                        {m.merchant}
                      </span>
                      <span className="text-[10px] text-ivory-border/60">
                        ({m.count}x)
                      </span>
                    </div>
                    <span className="font-mono tabular-nums shrink-0 font-bold text-ivory-light">
                      {formatINR(m.spend)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </LuxuryCard>
      </section>

      {/* Bottom 2-Card Row: Data Export/Backup + Phone Auto-SMS Webhook & Push Setup */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Data Export, Backup & Real-Start Controls (.ivory-card) */}
        <LuxuryCard
          variant="ivory"
          padding="md"
          className="lg:col-span-5 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-ivory-border pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                  Portability &amp; Real Start
                </p>
                <h2 className="editorial-serif mt-0.5 text-xl font-semibold text-soft-black">
                  Export, Backup &amp; Reset
                </h2>
              </div>
              <LuxuryBadge variant={cloudEnabled ? "burnt" : "black"}>
                {cloudEnabled ? "Supabase Connected" : "Local Only"}
              </LuxuryBadge>
            </div>

            {/* Live Cloud Sync Bar */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ivory-border bg-ivory-light px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-soft-black">
                  <Cloud
                    className={`h-3.5 w-3.5 shrink-0 ${cloudEnabled ? "text-burnt" : "text-soft-black/60"}`}
                  />
                  <span>
                    {cloudEnabled
                      ? "Supabase Cloud Sync: Connected"
                      : "Supabase Cloud Sync: Local Only"}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-soft-black/65">
                  {cloudSyncError
                    ? cloudSyncError
                    : lastCloudSyncLabel
                      ? `Last synced ${lastCloudSyncLabel} IST`
                      : cloudEnabled
                        ? "Auto-syncs on edits & tab reopen"
                        : "Stored in this browser locally"}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSyncCloudNow}
                disabled={isSyncingCloud}
                data-testid="sync-cloud-now-btn"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-burnt px-3 py-1.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncingCloud ? "animate-spin" : ""}`}
                />
                <span>{isSyncingCloud ? "Syncing..." : "Sync Now"}</span>
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex w-full items-center justify-between gap-3 rounded-xl bg-soft-black px-4 py-3 text-left text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt"
              >
                <span className="flex items-center gap-2">
                  <Download className="h-4 w-4 text-burnt" />
                  <span>Export JSON Backup</span>
                </span>
                <span className="font-mono text-[11px] text-ivory-border/75">
                  .json
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-ivory-border bg-ivory-light px-4 py-3 text-left text-xs font-semibold text-soft-black transition-colors hover:border-burnt"
              >
                <span className="flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-burnt" />
                  <span>Export CSV Ledger (Excel / Sheets)</span>
                </span>
                <span className="font-mono text-[11px] text-soft-black/65">
                  .csv
                </span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportJsonFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-ivory-border bg-ivory-light px-4 py-3 text-left text-xs font-semibold text-soft-black transition-colors hover:border-burnt"
              >
                <span className="flex items-center gap-2">
                  <Upload className="h-4 w-4 text-soft-black" />
                  <span>Import JSON Backup</span>
                </span>
                <span className="font-mono text-[11px] text-soft-black/65">
                  Restore
                </span>
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-ivory-border pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-soft-black/65">
              Ledger Mode Controls
            </p>

            {confirmClear ? (
              <div className="rounded-xl border border-burnt bg-burnt/10 p-3 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-burnt-dark">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>
                    Reset everything (all accounts, cards, BNPL &amp; demo
                    transactions) to empty ₹0?
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearDemo}
                    className="rounded-lg bg-burnt px-3 py-1.5 text-xs font-semibold text-ivory-light hover:bg-burnt-dark"
                  >
                    Confirm Reset All
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-lg border border-ivory-border bg-ivory-light px-3 py-1.5 text-xs font-semibold text-soft-black"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-burnt/45 bg-burnt/10 px-3 py-2 text-xs font-semibold text-burnt-dark transition-colors hover:bg-burnt hover:text-ivory-light"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Reset Everything to Empty</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-ivory-border bg-ivory-light px-3 py-2 text-xs font-semibold text-soft-black transition-colors hover:border-soft-black/40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Load ₹10,000 Demo Data</span>
                </button>
              </div>
            )}
          </div>
        </LuxuryCard>

        {/* Phone Auto-SMS Webhook & Push Notification Setup (.black-card) */}
        <LuxuryCard variant="black" padding="md" className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-soft-black-border pb-3">
            <div className="flex items-center gap-2">
              <Webhook className="h-4 w-4 text-burnt" />
              <h2 className="editorial-serif text-xl font-semibold text-ivory-light">
                Phone Auto-SMS Webhook &amp; Push Alerts
              </h2>
            </div>
            <LuxuryBadge variant="burnt">Live Endpoint</LuxuryBadge>
          </div>

          {/* Copyable Webhook URL */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ivory-border/75">
              Your Live Webhook Endpoint (`POST`)
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <code
                data-testid="webhook-url-display"
                className="flex-1 truncate rounded-xl border border-soft-black-border bg-soft-black-card px-3.5 py-2.5 font-mono text-xs text-ivory-light"
              >
                {webhookUrl}
              </code>
              <button
                type="button"
                onClick={() => handleCopy("URL", webhookUrl)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-burnt px-4 py-2.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
              >
                {copiedKey === "URL" ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Copied URL</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Webhook URL</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Copyable JSON Payload */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ivory-border/75">
                JSON Payload Format
              </p>
              <button
                type="button"
                onClick={() => handleCopy("JSON", WEBHOOK_SAMPLE_PAYLOAD)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-burnt hover:underline"
              >
                {copiedKey === "JSON" ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>Copied JSON</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy Payload</span>
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-soft-black-border bg-soft-black-card p-3 font-mono text-[11px] leading-relaxed text-ivory-border/90">
              {WEBHOOK_SAMPLE_PAYLOAD}
            </pre>
          </div>

          {/* iPhone / Android 3-Step Automation Guide */}
          <div className="rounded-2xl border border-soft-black-border bg-soft-black-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ivory-light">
                <Smartphone className="h-4 w-4 text-burnt" />
                <span>{activePhoneGuide.title}</span>
              </span>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPhoneTab("IPHONE")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    phoneTab === "IPHONE"
                      ? "bg-burnt text-ivory-light"
                      : "bg-soft-black text-ivory-border/75 hover:text-ivory-light"
                  }`}
                >
                  iPhone
                </button>
                <button
                  type="button"
                  onClick={() => setPhoneTab("ANDROID")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    phoneTab === "ANDROID"
                      ? "bg-burnt text-ivory-light"
                      : "bg-soft-black text-ivory-border/75 hover:text-ivory-light"
                  }`}
                >
                  Android
                </button>
              </div>
            </div>

            <ol className="space-y-1.5 text-xs leading-relaxed text-ivory-border/80">
              {activePhoneGuide.steps.map((step, index) => (
                <li key={step} className="flex gap-2">
                  <span className="font-mono font-bold text-burnt">
                    {index + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Live Notification Alert Tester */}
          <div className="flex flex-col gap-3 rounded-2xl border border-soft-black-border bg-soft-black-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ivory-light">
                <Bell className="h-3.5 w-3.5 text-burnt" />
                <span>Live Notification Alert Tester</span>
              </p>
              <p className="mt-0.5 text-[11px] text-ivory-border/70">
                Browser Notification permission:{" "}
                <span className="font-mono font-semibold text-ivory-light">
                  {notificationPermission}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleTestNotification}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-burnt px-4 py-2 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>Test Alert &amp; Permission</span>
            </button>
          </div>

          {/* Subtle Install PWA App Bar */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-soft-black-border bg-soft-black-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ivory-light">
                <Smartphone className="h-3.5 w-3.5 text-burnt" />
                <span>Install Money Mate Mobile PWA</span>
              </p>
              <p className="mt-0.5 text-[11px] text-ivory-border/75">
                {isInstalled || isStandaloneMode
                  ? "Running in standalone PWA mode."
                  : isIosDevice
                    ? "iPhone: Safari Share → Add to Home Screen"
                    : "iPhone: Safari Share → Add to Home Screen • Android/Chrome: Install App"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleInstallApp}
              disabled={isInstalled || isStandaloneMode}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-soft-black-border bg-soft-black px-3.5 py-2 text-xs font-semibold text-ivory-light transition-colors hover:border-burnt disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5 text-burnt" />
              <span>
                {isInstalled || isStandaloneMode ? "Installed" : "Install App"}
              </span>
            </button>
          </div>
        </LuxuryCard>
      </section>

      {/* Live System Health & Watchdog Card */}
      <section>
        <LuxuryCard variant="ivory" padding="md" className="space-y-4">
          <div className="flex flex-col gap-3 border-b border-ivory-border pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold tracking-widest uppercase text-soft-black/60">
                  Watchdog Monitor
                </p>
                <span
                  data-testid="watchdog-overall-status"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase ${
                    healthReport?.status === "HEALTHY"
                      ? "bg-emerald-700/15 text-emerald-800 border border-emerald-700/30"
                      : healthReport?.status === "DEGRADED"
                        ? "bg-burnt/15 text-burnt-dark border border-burnt/40"
                        : "bg-soft-black/10 text-soft-black border border-ivory-border"
                  }`}
                >
                  {healthReport?.status ?? "Checking..."}
                </span>
              </div>
              <h2 className="editorial-serif mt-1 flex items-center gap-2 text-xl font-semibold text-soft-black">
                <Activity className="h-4 w-4 text-burnt" />
                <span>Live System Health &amp; Watchdog</span>
              </h2>
              <p className="mt-0.5 text-xs text-soft-black/65">
                {healthAuditError
                  ? healthAuditError
                  : healthReport?.checkedAtIST
                    ? `Last audited: ${healthReport.checkedAtIST}`
                    : "Running initial live system check..."}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRunHealthAudit}
              disabled={isAuditingHealth}
              data-testid="run-health-audit-btn"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-soft-black px-4 py-2.5 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-burnt ${isAuditingHealth ? "animate-spin" : ""}`}
              />
              <span>
                {isAuditingHealth ? "Auditing..." : "Run Health Audit"}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(healthReport?.checks ?? []).map((check) => {
              const isPass = check.status === "PASS";
              const isWarn = check.status === "WARN";

              return (
                <div
                  key={check.id}
                  data-testid={`health-check-${check.id}`}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-ivory-border bg-ivory-light p-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      {isPass ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                      ) : isWarn ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-burnt" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0 text-burnt-dark" />
                      )}
                      <p className="text-xs font-semibold text-soft-black">
                        {check.label}
                      </p>
                    </div>
                    <p className="text-[11px] leading-relaxed text-soft-black/70">
                      {check.detail}
                    </p>
                  </div>

                  <span
                    className={`shrink-0 rounded-lg px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase ${
                      isPass
                        ? "bg-emerald-700/15 text-emerald-800"
                        : isWarn
                          ? "bg-burnt/15 text-burnt-dark"
                          : "bg-burnt text-ivory-light"
                    }`}
                  >
                    {check.status}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Copyable Uptime Monitor URL */}
          <div className="rounded-2xl border border-ivory-border bg-ivory-light p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-soft-black/70">
                Uptime Monitor Endpoint (`GET /api/health` — returns HTTP 503 on critical fault)
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <code
                data-testid="health-url-display"
                className="flex-1 truncate rounded-xl border border-ivory-border bg-ivory px-3.5 py-2 font-mono text-xs text-soft-black"
              >
                {healthMonitorUrl}
              </code>
              <button
                type="button"
                onClick={() => handleCopy("HEALTH", healthMonitorUrl)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-burnt px-4 py-2 text-xs font-semibold text-ivory-light transition-colors hover:bg-burnt-dark"
              >
                {copiedKey === "HEALTH" ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Copied Health URL</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Health URL</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </LuxuryCard>
      </section>
    </div>
  );
}
