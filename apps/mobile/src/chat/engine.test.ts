import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "./store";

const phone = vi.hoisted(() => ({ items: new Map<string, unknown>(), locked: false }));
const server = vi.hoisted(() => ({ down: new Set<string>(), sent: [] as string[] }));

vi.mock("./secure", () => ({
  loadSealed: async (name: string) => {
    if (phone.locked) throw new Error("keychain");
    return phone.items.get(name) ?? null;
  },
  saveSealed: async (name: string, value: unknown) => void phone.items.set(name, structuredClone(value)),
  removeSealed: async (name: string) => void phone.items.delete(name),
  removeAllSealed: async () => phone.items.clear(),
}));
vi.mock("@/server/api", () => {
  class ApiError extends Error {
    constructor(readonly failure: { kind: string }) {
      super(failure.kind);
    }
  }
  return {
    ApiError,
    api: async (path: string, options: { method?: string } = {}) => {
      if ([...server.down].some((part) => path.startsWith(part))) throw new ApiError({ kind: "timeout" });
      server.sent.push(`${options.method ?? "GET"} ${path}`);
      if (path === "/v1/chat/device") return { deviceId: "phone-1", keyPackages: 10 };
      if (path === "/v1/conversations") return { conversations: [{ id: "crew", kind: "crew", members: ["me", "jade"], lastAt: 1 }] };
      if (path === "/v1/chat/welcomes") return { welcomes: [] };
      if (path === "/v1/chat/backup") return { updatedAt: 5 };
      throw new ApiError({ kind: "timeout" });
    },
  };
});
vi.mock("@/server/session", () => ({ useSession: { getState: () => ({ session: { userId: "me" } }) } }));
vi.mock("@/state/store", () => {
  let n = 0;
  return { newId: () => `id-${++n}` };
});
vi.mock("@/vault/vault", () => ({ vaultClosed: () => false }));

import { backupIfDue } from "./backup";
import { forgetChat, onChatHint, sendText, startChat } from "./engine";
import { useChat } from "./store";

const message = (id: string, at: number): ChatMessage => ({ id, senderId: "jade", at, kind: "text", body: id, reactions: {} });
const history = [message("old-1", 1), message("old-2", 2)];
const savedIds = () => (phone.items.get("me.h.crew") as ChatMessage[]).map((m) => m.id);

beforeEach(async () => {
  vi.useFakeTimers();
  await forgetChat("me");
  phone.locked = false;
  server.down.clear();
  server.sent = [];
  phone.items.set("me.h.crew", history);
  phone.items.set("me.device", { userId: "me", deviceId: "phone-1", signKey: "", publicKey: "", packages: {} });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("saved chat history", () => {
  it("survives a message added after a start that failed half-way", async () => {
    server.down.add("/v1/chat/device");
    await startChat();
    expect(useChat.getState()).toMatchObject({ ready: true, problem: "offline" });
    sendText("crew", "on my way");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(savedIds()).toEqual(["old-1", "old-2", expect.stringMatching(/^id-/)]);
  });

  it("is loaded before a live hint is followed", async () => {
    server.down.add("/v1/chat/device");
    await startChat();
    onChatHint("chat.message", "crew");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(useChat.getState().messages.crew?.map((m) => m.id)).toEqual(["old-1", "old-2"]);
  });

  it("is not written over while the Keychain refuses to open it", async () => {
    phone.locked = true;
    await startChat();
    sendText("crew", "on my way");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(savedIds()).toEqual(["old-1", "old-2"]);
    expect(phone.items.has("me.outbox")).toBe(false);

    // Once it opens, what was typed meanwhile joins the history and the send queue.
    phone.locked = false;
    await startChat();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(savedIds()).toHaveLength(3);
    expect(phone.items.get("me.outbox")).toHaveLength(1);
  });

  it("does not replace the backup on the server when it was not read", async () => {
    phone.items.set("me.backupKey", "0000-0000-0000-0000-0000-0000-0000-0000");
    server.down.add("/v1/chat/device");
    await startChat();
    await backupIfDue();
    expect(server.sent).not.toContain("PUT /v1/chat/backup");
  });
});
