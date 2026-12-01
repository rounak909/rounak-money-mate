import {
  applyStatementUpdateToInstruments,
  applyTransactionToInstruments,
} from "@/lib/financeEngine";
import type { ParsedStatementUpdate } from "@/lib/smsParser";
import type { MoneyMateState, Transaction } from "@/types/finance";

export const CLOUD_STATE_ROW_ID = "rounak_main";

export interface CloudSmsEventRow {
  id: string;
  sms_text: string;
  sender: string | null;
  parsed_transaction: Omit<Transaction, "id"> & { id?: string };
  consumed: boolean;
  created_at: string;
}

interface CloudStateRow {
  id: string;
  state: MoneyMateState;
  updated_at: string;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !key) {
    return null;
  }

  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

/**
 * Builds Supabase REST headers cleanly for both new `sb_secret_...` keys
 * (sent via `apikey`) and legacy JWT `eyJ...` service_role keys.
 */
export function getSupabaseHeaders(
  key: string,
  extra?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: key,
    "Content-Type": "application/json",
    ...extra,
  };

  if (key.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${key}`;
  }

  return headers;
}

async function supabaseFetch<T>(
  path: string,
  init: RequestInit & { extraHeaders?: Record<string, string> } = {},
): Promise<T> {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error("Supabase environment variables are not configured.");
  }

  const { extraHeaders, headers: initHeaders, ...restInit } = init;
  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    ...restInit,
    cache: "no-store",
    headers: {
      ...getSupabaseHeaders(config.key, extraHeaders),
      ...(initHeaders as Record<string, string> | undefined),
    },
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    throw new Error(
      `Supabase REST error (${response.status}): ${errorBody || response.statusText}`,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function loadCloudState(): Promise<{
  state: MoneyMateState | null;
  updatedAt: string | null;
}> {
  const rows = await supabaseFetch<CloudStateRow[]>(
    `money_mate_state?id=eq.${encodeURIComponent(CLOUD_STATE_ROW_ID)}&select=id,state,updated_at&limit=1`,
    { method: "GET" },
  );

  if (!rows || rows.length === 0) {
    return { state: null, updatedAt: null };
  }

  return {
    state: rows[0].state ?? null,
    updatedAt: rows[0].updated_at ?? null,
  };
}

export async function saveCloudState(
  state: MoneyMateState,
): Promise<{ updatedAt: string }> {
  const nowIso = new Date().toISOString();
  const rows = await supabaseFetch<CloudStateRow[]>(
    "money_mate_state?on_conflict=id",
    {
      method: "POST",
      extraHeaders: {
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify([
        {
          id: CLOUD_STATE_ROW_ID,
          state,
          updated_at: nowIso,
        },
      ]),
    },
  );

  return {
    updatedAt: rows?.[0]?.updated_at ?? nowIso,
  };
}

export async function insertSmsEvent(event: {
  id: string;
  smsText: string;
  sender?: string;
  parsedTransaction:
    | (Omit<Transaction, "id"> & { id?: string })
    | Record<string, unknown>;
  consumed: boolean;
}): Promise<CloudSmsEventRow | null> {
  const rows = await supabaseFetch<CloudSmsEventRow[]>("money_mate_sms_events", {
    method: "POST",
    extraHeaders: {
      Prefer: "return=representation",
    },
    body: JSON.stringify([
      {
        id: event.id,
        sms_text: event.smsText,
        sender: event.sender ?? null,
        parsed_transaction: event.parsedTransaction,
        consumed: event.consumed,
      },
    ]),
  });

  return rows?.[0] ?? null;
}

export async function fetchUnconsumedSmsEvents(): Promise<CloudSmsEventRow[]> {
  const rows = await supabaseFetch<CloudSmsEventRow[]>(
    "money_mate_sms_events?consumed=eq.false&order=created_at.asc&select=id,sms_text,sender,parsed_transaction,consumed,created_at",
    { method: "GET" },
  );

  return rows ?? [];
}

export async function fetchSmsEventsHealthSummary(): Promise<{
  recentCount: number;
  unconsumedCount: number;
  latestCreatedAt: string | null;
}> {
  const rows = await supabaseFetch<
    Array<{ id: string; consumed: boolean; created_at: string }>
  >(
    "money_mate_sms_events?select=id,consumed,created_at&order=created_at.desc&limit=25",
    { method: "GET" },
  );

  const list = rows ?? [];
  return {
    recentCount: list.length,
    unconsumedCount: list.filter((row) => !row.consumed).length,
    latestCreatedAt: list[0]?.created_at ?? null,
  };
}

export async function markSmsEventsConsumed(ids: string[]): Promise<void> {
  if (ids.length === 0) return;

  const quotedList = ids
    .map((id) => `"${id.replace(/["\\]/g, "")}"`)
    .join(",");

  await supabaseFetch<unknown>(
    `money_mate_sms_events?id=in.(${encodeURIComponent(quotedList)})`,
    {
      method: "PATCH",
      extraHeaders: {
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ consumed: true }),
    },
  );
}

/**
 * Deduplicates and applies a parsed SMS transaction onto a MoneyMateState snapshot.
 * Skips alerts matching an existing non-empty `ref` or matching `(type, instrumentId, amount)` within 5 minutes.
 */
export function applyParsedSmsToCloudState(
  state: MoneyMateState,
  parsedTx: Omit<Transaction, "id"> & { id?: string },
  eventId: string,
): { nextState: MoneyMateState; transaction: Transaction; applied: boolean } {
  const txId = parsedTx.id && parsedTx.id.trim() ? parsedTx.id : eventId;
  const normalizedParsedRef = (parsedTx.ref ?? "").trim().toLowerCase();
  const incomingTs = Date.parse(parsedTx.timestamp);

  const alreadyExists = state.transactions.some((existing) => {
    if (existing.id === txId || existing.id === eventId) {
      return true;
    }

    const existingRef = (existing.ref ?? "").trim().toLowerCase();
    if (normalizedParsedRef && existingRef && existingRef === normalizedParsedRef) {
      return true;
    }

    const existingTs = Date.parse(existing.timestamp);
    const withinFiveMinutes =
      Number.isFinite(existingTs) &&
      Number.isFinite(incomingTs) &&
      Math.abs(incomingTs - existingTs) <= 5 * 60 * 1000;

    if (
      withinFiveMinutes &&
      existing.type === parsedTx.type &&
      existing.instrumentId === parsedTx.instrumentId &&
      Math.abs(existing.amount - parsedTx.amount) < 0.005
    ) {
      return true;
    }

    return false;
  });

  const transaction: Transaction = {
    ...parsedTx,
    id: txId,
  };

  if (alreadyExists) {
    return { nextState: state, transaction, applied: false };
  }

  const updatedState = applyTransactionToInstruments(state, transaction, 1);
  return {
    nextState: {
      ...updatedState,
      transactions: [transaction, ...updatedState.transactions],
      lastSyncedAt: new Date().toISOString(),
    },
    transaction,
    applied: true,
  };
}

/**
 * Applies a parsed Credit Card or BNPL statement/bill-due update onto cloud state
 * without deducting from any bank account or inserting a transaction.
 */
export function applyStatementUpdateToCloudState(
  state: MoneyMateState,
  statementUpdate: ParsedStatementUpdate,
): MoneyMateState {
  const updated = applyStatementUpdateToInstruments(state, statementUpdate);
  return {
    ...updated,
    lastSyncedAt: new Date().toISOString(),
  };
}
