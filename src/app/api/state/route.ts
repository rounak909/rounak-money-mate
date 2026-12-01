import { NextResponse, connection } from "next/server";
import { createDefaultZeroState } from "@/lib/financeEngine";
import {
  applyParsedSmsToCloudState,
  fetchUnconsumedSmsEvents,
  isSupabaseConfigured,
  loadCloudState,
  markSmsEventsConsumed,
  saveCloudState,
} from "@/lib/supabaseServer";
import type { MoneyMateState } from "@/types/finance";

function isValidStatePayload(candidate: unknown): candidate is MoneyMateState {
  if (!candidate || typeof candidate !== "object") return false;
  const obj = candidate as Record<string, unknown>;
  return (
    Array.isArray(obj.bankAccounts) &&
    Array.isArray(obj.creditCards) &&
    Array.isArray(obj.bnplApps) &&
    Array.isArray(obj.transactions) &&
    typeof obj.dailyConfig === "object" &&
    obj.dailyConfig !== null
  );
}

export async function GET() {
  await connection();

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        cloudEnabled: false,
        state: null,
        updatedAt: null,
      },
      { status: 200 },
    );
  }

  try {
    const loaded = await loadCloudState();
    let currentState = loaded.state;
    let updatedAt = loaded.updatedAt;

    const unconsumedEvents = await fetchUnconsumedSmsEvents();
    if (unconsumedEvents.length > 0) {
      let workingState = currentState ?? createDefaultZeroState();
      let modified = false;

      for (const event of unconsumedEvents) {
        if (
          !event.parsed_transaction ||
          typeof (event.parsed_transaction as { type?: unknown }).type !== "string"
        ) {
          continue;
        }
        const result = applyParsedSmsToCloudState(
          workingState,
          event.parsed_transaction,
          event.id,
        );
        if (result.applied) {
          workingState = result.nextState;
          modified = true;
        }
      }

      if (modified) {
        const saved = await saveCloudState(workingState);
        updatedAt = saved.updatedAt;
        currentState = workingState;
      }

      await markSmsEventsConsumed(unconsumedEvents.map((ev) => ev.id));
    }

    return NextResponse.json(
      {
        ok: true,
        cloudEnabled: true,
        state: currentState,
        updatedAt,
        appliedSmsCount: unconsumedEvents.length,
      },
      { status: 200 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load cloud state.";
    return NextResponse.json(
      {
        ok: false,
        cloudEnabled: true,
        error: message,
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  let body: { state?: unknown };
  try {
    body = (await request.json()) as { state?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (!isValidStatePayload(body.state)) {
    return NextResponse.json(
      { ok: false, error: "Field `state` must be a valid MoneyMateState object." },
      { status: 400 },
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        cloudEnabled: false,
        updatedAt: null,
      },
      { status: 200 },
    );
  }

  try {
    const { updatedAt } = await saveCloudState(body.state);
    return NextResponse.json(
      {
        ok: true,
        cloudEnabled: true,
        updatedAt,
      },
      { status: 200 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save cloud state.";
    return NextResponse.json(
      {
        ok: false,
        cloudEnabled: true,
        error: message,
      },
      { status: 500 },
    );
  }
}
