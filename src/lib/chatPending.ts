import type { ChatMessage } from "@/lib/remoteBackend";

const PENDING = "pending-";

export const isPendingMessage = (m: ChatMessage) => m.id.startsWith(PENDING);

/** A message shown at once, before the server has confirmed it. */
export function pendingMessage(
  threadId: string,
  senderId: string,
  body: string,
): ChatMessage {
  return {
    id: PENDING + crypto.randomUUID(),
    threadId,
    senderId,
    body,
    createdAt: new Date().toISOString(),
  };
}

/** Adds a message from the server; my own replaces the pending copy already on screen. */
export function receiveMessage(
  prev: ChatMessage[],
  message: ChatMessage,
): ChatMessage[] {
  if (prev.some((m) => m.id === message.id)) return prev;
  const i = prev.findIndex(
    (m) =>
      isPendingMessage(m) &&
      // "" = sent before my user id had loaded
      (m.senderId === message.senderId || m.senderId === "") &&
      m.body === message.body,
  );
  return i < 0
    ? [...prev, message]
    : prev.map((m, j) => (j === i ? message : m));
}
