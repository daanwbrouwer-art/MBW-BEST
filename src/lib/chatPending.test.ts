import type { ChatMessage } from "@/lib/remoteBackend";
import { expect, it } from "vitest";
import { pendingMessage, receiveMessage } from "./chatPending";

const server = (id: string, senderId: string, body: string): ChatMessage => ({
  id,
  threadId: "t",
  senderId,
  body,
  createdAt: "",
});

it("my message from the server replaces the pending copy, in place", () => {
  const list = [pendingMessage("t", "me", "hi"), server("2", "them", "yo")];
  const next = receiveMessage(list, server("1", "me", "hi"));
  expect(next.map((m) => m.id)).toEqual(["1", "2"]);
  expect(receiveMessage(next, server("1", "me", "hi"))).toBe(next);
});

it("the same words from the other person are a new message", () => {
  const list = [pendingMessage("t", "me", "hi")];
  expect(receiveMessage(list, server("1", "them", "hi"))).toHaveLength(2);
});

it("sending the same words twice replaces one copy at a time", () => {
  const list = [
    pendingMessage("t", "me", "hi"),
    pendingMessage("t", "me", "hi"),
  ];
  const next = receiveMessage(list, server("1", "me", "hi"));
  expect(next).toHaveLength(2);
  expect(next[0].id).toBe("1");
});
