import type { Transaction } from "@/types/finance";

export interface QueuedWebhookEvent {
  id: string;
  receivedAt: string;
  sender?: string;
  smsText: string;
  parsedTransaction: Omit<Transaction, "id">;
}

interface GlobalWithWebhookQueue {
  __moneyMateWebhookQueue?: QueuedWebhookEvent[];
}

function getQueueStore(): QueuedWebhookEvent[] {
  const g = globalThis as unknown as GlobalWithWebhookQueue;
  if (!Array.isArray(g.__moneyMateWebhookQueue)) {
    g.__moneyMateWebhookQueue = [];
  }
  return g.__moneyMateWebhookQueue;
}

/**
 * Enqueues a parsed SMS transaction into the server-side globalThis webhook buffer.
 */
export function enqueueWebhookEvent(input: {
  sender?: string;
  smsText: string;
  parsedTransaction: Omit<Transaction, "id">;
}): { item: QueuedWebhookEvent; queuedCount: number } {
  const queue = getQueueStore();
  const item: QueuedWebhookEvent = {
    id: `wh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    receivedAt: new Date().toISOString(),
    ...(input.sender ? { sender: input.sender } : {}),
    smsText: input.smsText,
    parsedTransaction: input.parsedTransaction,
  };
  queue.push(item);
  return { item, queuedCount: queue.length };
}

/**
 * Reads queued webhook events and optionally clears them once consumed by the client.
 */
export function readWebhookQueue(consume = false): QueuedWebhookEvent[] {
  const queue = getQueueStore();
  const snapshot = [...queue];
  if (consume) {
    queue.length = 0;
  }
  return snapshot;
}

export function getWebhookQueueCount(): number {
  return getQueueStore().length;
}
