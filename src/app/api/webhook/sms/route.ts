import { NextResponse, connection } from "next/server";
import {
  computeTotalLiquidBalance,
  create10kDemoState,
  createDefaultZeroState,
} from "@/lib/financeEngine";
import { formatINR, formatOrdinalDay } from "@/lib/format";
import { generateId } from "@/lib/id";
import {
  isOtpMessage,
  isPromotionalMessage,
  parseIndianFinanceSms,
  type ParsedStatementUpdate,
} from "@/lib/smsParser";
import {
  applyParsedSmsToCloudState,
  applyStatementUpdateToCloudState,
  insertSmsEvent,
  isSupabaseConfigured,
  loadCloudState,
  saveCloudState,
} from "@/lib/supabaseServer";
import {
  enqueueWebhookEvent,
  getWebhookQueueCount,
  readWebhookQueue,
} from "@/lib/webhookQueue";
import type { Transaction } from "@/types/finance";

interface WebhookSmsPayload {
  smsText?: unknown;
  secret?: unknown;
  sender?: unknown;
}

function isAuthorized(request: Request, bodySecret?: unknown): boolean {
  const configuredSecret = process.env.MONEY_MATE_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) {
    return true;
  }

  const headerSecret = request.headers.get("x-webhook-secret")?.trim();
  const payloadSecret =
    typeof bodySecret === "string" ? bodySecret.trim() : undefined;

  return headerSecret === configuredSecret || payloadSecret === configuredSecret;
}

function buildNotificationText(
  transaction: Omit<Transaction, "id"> | Transaction,
  liveBalance: number,
): string {
  const amountFormatted = formatINR(transaction.amount, {
    decimals: transaction.amount % 1 === 0 ? 0 : 2,
  });
  const balanceFormatted = formatINR(liveBalance, {
    decimals: liveBalance % 1 === 0 ? 0 : 2,
  });

  if (transaction.type === "INCOME") {
    return `Money Mate: +${amountFormatted} credited! Live Balance: ${balanceFormatted}`;
  }

  if (transaction.type === "REPAYMENT") {
    return `Money Mate: ${amountFormatted} ${transaction.merchant} repayment logged! Live Balance: ${balanceFormatted}`;
  }

  return `Money Mate: -${amountFormatted} ${transaction.merchant} auto-deducted! Live Balance: ${balanceFormatted}`;
}

function buildStatementNotificationText(update: ParsedStatementUpdate): string {
  const amountFormatted = formatINR(update.dueAmount);
  if (update.dueDateDay) {
    return `Money Mate: ${update.instrumentName} bill ${amountFormatted} due on ${formatOrdinalDay(update.dueDateDay)} updated!`;
  }
  return `Money Mate: ${update.instrumentName} bill ${amountFormatted} updated!`;
}

export async function GET(request: Request) {
  await connection();

  if (isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        cloudEnabled: true,
        items: [],
        remainingCount: 0,
      },
      { status: 200 },
    );
  }

  const { searchParams } = new URL(request.url);
  const consume = searchParams.get("consume") === "true";

  const items = readWebhookQueue(consume);

  return NextResponse.json(
    {
      ok: true,
      cloudEnabled: false,
      items,
      remainingCount: getWebhookQueueCount(),
    },
    { status: 200 },
  );
}

export async function POST(request: Request) {
  let body: WebhookSmsPayload;
  try {
    body = (await request.json()) as WebhookSmsPayload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (!isAuthorized(request, body.secret)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized: invalid webhook secret." },
      { status: 401 },
    );
  }

  const smsText = typeof body.smsText === "string" ? body.smsText.trim() : "";
  if (!smsText) {
    return NextResponse.json(
      { ok: false, error: "Field `smsText` is required and cannot be empty." },
      { status: 400 },
    );
  }

  if (isPromotionalMessage(smsText)) {
    return NextResponse.json(
      {
        ok: true,
        ignoredPromo: true,
        notificationText: "",
      },
      { status: 200 },
    );
  }

  if (isOtpMessage(smsText)) {
    return NextResponse.json(
      {
        ok: true,
        ignoredOtp: true,
        notificationText: "",
      },
      { status: 200 },
    );
  }

  const sender =
    typeof body.sender === "string" && body.sender.trim()
      ? body.sender.trim()
      : undefined;

  if (isSupabaseConfigured()) {
    try {
      const { state: cloudState } = await loadCloudState();
      const workingState = cloudState ?? createDefaultZeroState();
      const parsed = parseIndianFinanceSms(smsText, workingState);

      if (parsed.ignoredUnlinkedAccount) {
        return NextResponse.json(
          {
            ok: true,
            cloudEnabled: true,
            ignoredUnlinkedAccount: true,
            notificationText: "",
          },
          { status: 200 },
        );
      }

      if (parsed.statementUpdate) {
        const eventId = generateId("stmt");
        const nextState = applyStatementUpdateToCloudState(
          workingState,
          parsed.statementUpdate,
        );
        const saved = await saveCloudState(nextState);

        await insertSmsEvent({
          id: eventId,
          smsText,
          sender,
          parsedTransaction: {
            kind: "STATEMENT_UPDATE",
            ...parsed.statementUpdate,
          },
          consumed: true,
        });

        const liveBalance = computeTotalLiquidBalance(nextState);
        const notificationText = buildStatementNotificationText(
          parsed.statementUpdate,
        );

        return NextResponse.json(
          {
            ok: true,
            cloudEnabled: true,
            eventId,
            statementUpdated: true,
            statementUpdate: parsed.statementUpdate,
            liveBalance,
            notificationText,
            updatedAt: saved.updatedAt,
          },
          { status: 200 },
        );
      }

      if (!parsed.success || !parsed.transaction) {
        return NextResponse.json(
          {
            ok: false,
            error: parsed.error ?? "Unable to parse SMS alert.",
          },
          { status: 422 },
        );
      }

      const eventId = generateId("sms");
      const { nextState, transaction, applied } = applyParsedSmsToCloudState(
        workingState,
        parsed.transaction,
        eventId,
      );

      let updatedAt: string | null = null;
      if (applied) {
        const saved = await saveCloudState(nextState);
        updatedAt = saved.updatedAt;
      }

      await insertSmsEvent({
        id: eventId,
        smsText,
        sender,
        parsedTransaction: transaction,
        consumed: true,
      });

      const liveBalance = computeTotalLiquidBalance(nextState);

      if (!applied) {
        return NextResponse.json(
          {
            ok: true,
            cloudEnabled: true,
            eventId,
            parsedTransaction: transaction,
            liveBalance,
            duplicateSkipped: true,
            deduplicated: true,
            notificationText: "Money Mate: Duplicate alert skipped.",
            updatedAt: null,
          },
          { status: 200 },
        );
      }

      const notificationText = buildNotificationText(transaction, liveBalance);

      return NextResponse.json(
        {
          ok: true,
          cloudEnabled: true,
          eventId,
          parsedTransaction: transaction,
          liveBalance,
          duplicateSkipped: false,
          deduplicated: false,
          notificationText,
          updatedAt,
        },
        { status: 200 },
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to persist SMS event to Supabase.";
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

  const catalogState = create10kDemoState();
  const parsed = parseIndianFinanceSms(smsText, catalogState);

  if (parsed.ignoredUnlinkedAccount) {
    return NextResponse.json(
      {
        ok: true,
        cloudEnabled: false,
        ignoredUnlinkedAccount: true,
        notificationText: "",
      },
      { status: 200 },
    );
  }

  if (parsed.statementUpdate) {
    const updatedLocalState = applyStatementUpdateToCloudState(
      catalogState,
      parsed.statementUpdate,
    );
    const liveBalance = computeTotalLiquidBalance(updatedLocalState);
    const notificationText = buildStatementNotificationText(
      parsed.statementUpdate,
    );

    return NextResponse.json(
      {
        ok: true,
        cloudEnabled: false,
        statementUpdated: true,
        statementUpdate: parsed.statementUpdate,
        liveBalance,
        notificationText,
      },
      { status: 200 },
    );
  }

  if (!parsed.success || !parsed.transaction) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error ?? "Unable to parse SMS alert.",
      },
      { status: 422 },
    );
  }

  const { item, queuedCount } = enqueueWebhookEvent({
    sender,
    smsText,
    parsedTransaction: parsed.transaction,
  });

  const localResult = applyParsedSmsToCloudState(
    catalogState,
    parsed.transaction,
    item.id,
  );
  const liveBalance = computeTotalLiquidBalance(localResult.nextState);
  const notificationText = localResult.applied
    ? buildNotificationText(localResult.transaction, liveBalance)
    : "Money Mate: Duplicate alert skipped.";

  return NextResponse.json(
    {
      ok: true,
      cloudEnabled: false,
      eventId: item.id,
      parsedTransaction: parsed.transaction,
      queuedCount,
      liveBalance,
      duplicateSkipped: !localResult.applied,
      notificationText,
    },
    { status: 200 },
  );
}
