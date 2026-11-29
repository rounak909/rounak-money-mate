/**
 * Generates a unique client-safe identifier without relying on Secure-Context-only APIs
 * like crypto.randomUUID(), ensuring compatibility over HTTP LAN origins (e.g. 192.168.x.x).
 */
export function generateId(prefix = "id"): string {
  const timePart = Date.now().toString(36);
  const randPartA = Math.random().toString(36).slice(2, 7);
  const randPartB = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${timePart}-${randPartA}${randPartB}`;
}
