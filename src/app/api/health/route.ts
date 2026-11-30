import { NextResponse, connection } from "next/server";
import { computeTotalLiquidBalance } from "@/lib/financeEngine";
import {
  fetchSmsEventsHealthSummary,
  isSupabaseConfigured,
  loadCloudState,
} from "@/lib/supabaseServer";
import { getWebhookQueueCount } from "@/lib/webhookQueue";
import type { MoneyMateState } from "@/types/finance";

export interface HealthCheckItem {
  id: "supabase_db" | "webhook_secret" | "sms_pipeline" | "ledger_sanity";
  label: string;
  ok: boolean;
  status: "PASS" | "WARN" | "FAIL";
  critical: boolean;
  detail: string;
}

function formatCheckedAtIST(date: Date): string {
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date)} IST`;
}

function auditLedgerState(state: MoneyMateState): {
  ok: boolean;
  status: "PASS" | "WARN" | "FAIL";
  critical: boolean;
  detail: string;
} {
  let nanCount = 0;

  for (const bank of state.bankAccounts) {
    if (!Number.isFinite(bank.openingBalance)) nanCount += 1;
  }
  for (const card of state.creditCards) {
    if (!Number.isFinite(card.limit) || !Number.isFinite(card.used)) {
      nanCount += 1;
    }
  }
  for (const bnpl of state.bnplApps) {
    if (!Number.isFinite(bnpl.limit) || !Number.isFinite(bnpl.used)) {
      nanCount += 1;
    }
  }
  if (!Number.isFinite(state.dailyConfig.dailyLimit)) {
    nanCount += 1;
  }
  for (const tx of state.transactions) {
    if (
      !Number.isFinite(tx.amount) ||
      !Number.isFinite(tx.baseAmount) ||
      !Number.isFinite(tx.feeOrTaxAmount)
    ) {
      nanCount += 1;
    }
  }

  const totalLiquid = computeTotalLiquidBalance(state);
  if (!Number.isFinite(totalLiquid)) {
    nanCount += 1;
  }

  const seenIds = new Set<string>();
  let duplicateIdCount = 0;
  const seenRefKeys = new Set<string>();
  let duplicateRefCount = 0;

  for (const tx of state.transactions) {
    if (seenIds.has(tx.id)) {
      duplicateIdCount += 1;
    } else {
      seenIds.add(tx.id);
    }

    if (tx.ref && !tx.ref.startsWith("MM/") && !tx.ref.startsWith("SMS/")) {
      const refKey = `${tx.ref}|${tx.amount}|${tx.merchant}|${tx.instrumentId}`;
      if (seenRefKeys.has(refKey)) {
        duplicateRefCount += 1;
      } else {
        seenRefKeys.add(refKey);
      }
    }
  }

  if (nanCount > 0 || duplicateIdCount > 0) {
    return {
      ok: false,
      status: "FAIL",
      critical: true,
      detail: `Integrity fault: ${nanCount} NaN values, ${duplicateIdCount} duplicate transaction IDs across ${state.transactions.length} entries.`,
    };
  }

  if (duplicateRefCount > 0) {
    return {
      ok: false,
      status: "WARN",
      critical: false,
      detail: `All math finite across ${state.transactions.length} entries, but detected ${duplicateRefCount} matching reference entries.`,
    };
  }

  return {
    ok: true,
    status: "PASS",
    critical: true,
    detail: `Math verified across ${state.transactions.length} ledger entries (${state.bankAccounts.length} banks, ${state.creditCards.length} cards, ${state.bnplApps.length} BNPL). Zero NaN or duplicates.`,
  };
}

export async function GET() {
  await connection();

  const checkedAtIST = formatCheckedAtIST(new Date());
  const cloudConfigured = isSupabaseConfigured();
  const secretConfigured = Boolean(process.env.MONEY_MATE_WEBHOOK_SECRET?.trim());
  const checks: HealthCheckItem[] = [];

  let cloudState: MoneyMateState | null = null;

  // 1. Supabase Cloud DB check
  if (cloudConfigured) {
    try {
      const loaded = await loadCloudState();
      cloudState = loaded.state;
      checks.push({
        id: "supabase_db",
        label: "Supabase Cloud DB",
        ok: true,
        status: "PASS",
        critical: true,
        detail: cloudState
          ? `Connected to money_mate_state (last saved ${loaded.updatedAt ?? "recently"}).`
          : "Connected to money_mate_state (ready; no cloud state row seeded yet).",
      });
    } catch (error) {
      checks.push({
        id: "supabase_db",
        label: "Supabase Cloud DB",
        ok: false,
        status: "FAIL",
        critical: true,
        detail:
          error instanceof Error
            ? error.message
            : "Failed to query money_mate_state.",
      });
    }
  } else {
    checks.push({
      id: "supabase_db",
      label: "Supabase Cloud DB",
      ok: true,
      status: "PASS",
      critical: false,
      detail:
        "Local browser mode active (SUPABASE_URL not configured in local environment).",
    });
  }

  // 2. Webhook Security Lock (boolean only — never exposes secret)
  checks.push({
    id: "webhook_secret",
    label: "Webhook Security Lock",
    ok: secretConfigured,
    status: secretConfigured ? "PASS" : "WARN",
    critical: false,
    detail: secretConfigured
      ? "MONEY_MATE_WEBHOOK_SECRET is configured and enforced."
      : "MONEY_MATE_WEBHOOK_SECRET is not set in this environment.",
  });

  // 3. SMS Pipeline check
  if (cloudConfigured) {
    try {
      const smsSummary = await fetchSmsEventsHealthSummary();
      checks.push({
        id: "sms_pipeline",
        label: "SMS Pipeline",
        ok: true,
        status: "PASS",
        critical: true,
        detail: `money_mate_sms_events reachable (${smsSummary.recentCount} recent events, ${smsSummary.unconsumedCount} pending).`,
      });
    } catch (error) {
      checks.push({
        id: "sms_pipeline",
        label: "SMS Pipeline",
        ok: false,
        status: "FAIL",
        critical: true,
        detail:
          error instanceof Error
            ? error.message
            : "Failed to query money_mate_sms_events.",
      });
    }
  } else {
    const queueCount = getWebhookQueueCount();
    checks.push({
      id: "sms_pipeline",
      label: "SMS Pipeline",
      ok: true,
      status: "PASS",
      critical: false,
      detail: `Local webhook queue reachable (${queueCount} queued items).`,
    });
  }

  // 4. Ledger Math & Duplicate Sanity check
  if (cloudConfigured) {
    if (cloudState) {
      const audit = auditLedgerState(cloudState);
      checks.push({
        id: "ledger_sanity",
        label: "Ledger Math & Duplicate Sanity",
        ok: audit.ok,
        status: audit.status,
        critical: audit.critical,
        detail: audit.detail,
      });
    } else {
      const dbFailed = checks.some(
        (item) => item.id === "supabase_db" && !item.ok,
      );
      checks.push({
        id: "ledger_sanity",
        label: "Ledger Math & Duplicate Sanity",
        ok: !dbFailed,
        status: dbFailed ? "FAIL" : "PASS",
        critical: dbFailed,
        detail: dbFailed
          ? "Skipped because Supabase Cloud DB check failed."
          : "Cloud state row not initialized yet — ready for initial sync.",
      });
    }
  } else {
    checks.push({
      id: "ledger_sanity",
      label: "Ledger Math & Duplicate Sanity",
      ok: true,
      status: "PASS",
      critical: false,
      detail:
        "Cloud ledger row not applicable in local-only mode; client storage active.",
    });
  }

  const hasCriticalFailure = checks.some(
    (item) => item.critical && item.status === "FAIL",
  );
  const hasAnyDegradation = checks.some((item) => item.status !== "PASS");

  const status: "HEALTHY" | "DEGRADED" = hasAnyDegradation
    ? "DEGRADED"
    : "HEALTHY";

  return NextResponse.json(
    {
      ok: !hasCriticalFailure,
      status,
      cloudConfigured,
      checkedAtIST,
      checks,
    },
    { status: hasCriticalFailure ? 503 : 200 },
  );
}
