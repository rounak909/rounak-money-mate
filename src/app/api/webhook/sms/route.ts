import { NextResponse, connection } from "next/server";
import { create10kDemoState } from "@/lib/financeEngine";
import { parseIndianFinanceSms } from "@/lib/smsParser";
import {
  enqueueWebhookEvent,
  getWebhookQueueCount,
  readWebhookQueue,
} from "@/lib/webhookQueue";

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

/**
 * GET /api/webhook/sms
 * Returns queued incoming SMS transactions; pass ?consume=true to drain after syncing.
 */
export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const consume = searchParams.get("consume") === "true";

  const items = readWebhookQueue(consume);

  return NextResponse.json(
    {
      ok: true,
      items,
      remainingCount: getWebhookQueueCount(),
    },
    { status: 200 },
  );
}

/**
 * POST /api/webhook/sms
 * Parses an Indian Bank / UPI / Credit Card / BNPL SMS alert and queues it for sync.
 */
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

  const sender =
    typeof body.sender === "string" && body.sender.trim()
      ? body.sender.trim()
      : undefined;

  const catalogState = create10kDemoState();
  const parsed = parseIndianFinanceSms(smsText, catalogState);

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

  return NextResponse.json(
    {
      ok: true,
      eventId: item.id,
      parsedTransaction: parsed.transaction,
      queuedCount,
    },
    { status: 200 },
  );
}
