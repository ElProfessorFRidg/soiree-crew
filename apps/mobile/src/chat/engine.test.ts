import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "./store";

const phone = vi.hoisted(() => ({ items: new Map<string, unknown>(), locked: false }));
const server = vi.hoisted(() => ({
  down: new Set<string>(),
  sent: [] as string[],
  bodies: [] as { path: string; body: Record<string, unknown> }[],
  /** The group routes answer, so what is queued really leaves the phone. */
  group: false,
  epoch: null as number | null,
  signatureKey: "",
  /** Undefined: a server from before the mute route. */
  muted: undefined as boolean | undefined,
}));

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
    api: async (path: string, options: { method?: string; body?: Record<string, unknown> } = {}) => {
      if ([...server.down].some((part) => path.startsWith(part))) throw new ApiError({ kind: "timeout" });
      server.sent.push(`${options.method ?? "GET"} ${path}`);
      if (options.body) server.bodies.push({ path, body: options.body });
      if (path === "/v1/chat/device") {
        server.signatureKey = String(options.body?.signatureKey);
        return { deviceId: "phone-1", keyPackages: 10 };
      }
      if (path === "/v1/conversations") {
        return {
          conversations: [
            { id: "quiet", kind: "party", members: ["me", "jade"], lastAt: 50 },
            { id: "crew", kind: "crew", members: ["me", "jade"], lastAt: 100, ...(server.muted === undefined ? {} : { muted: server.muted }) },
          ],
        };
      }
      if (path === "/v1/conversations/crew/mute" && server.muted !== undefined) {
        server.muted = Boolean(options.body?.muted);
        return { muted: server.muted };
      }
      if (path === "/v1/notifications/read") return { unread: 0 };
      if (server.group && path.startsWith("/v1/conversations/crew/")) {
        if (path.endsWith("/roster")) {
          const me = { deviceId: "phone-1", userId: "me", signatureKey: server.signatureKey, keyPackages: 10 };
          return { epoch: server.epoch, initDevice: null, members: ["me", "jade"], expected: [me], inGroup: server.epoch === null ? [] : ["phone-1"] };
        }
        if (path.endsWith("/init")) return { epoch: (server.epoch = 0) };
        if (path.endsWith("/messages")) return { seq: server.bodies.length };
        if (path.endsWith("/settings")) return {};
        return { messages: [], more: false };
      }
      if (path === "/v1/chat/welcomes") return { welcomes: [] };
      if (path === "/v1/chat/backup") return { updatedAt: 5 };
      throw new ApiError({ kind: "timeout" });
    },
  };
});
vi.mock("@/server/session", () => ({ useSession: { getState: () => ({ session: { userId: "me" } }) }, sessionStillCurrent: () => true }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
const badge = vi.hoisted(() => ({ value: 0 }));
vi.mock("expo-notifications", () => ({ setBadgeCountAsync: async (n: number) => void (badge.value = n) }));
vi.mock("@/state/store", () => {
  let n = 0;
  return { newId: () => `id-${++n}` };
});
vi.mock("@/vault/vault", () => ({ vaultClosed: () => false }));

import { backupIfDue } from "./backup";
import { useInbox, type InboxItem } from "@/notify/inbox";
import { deleteForEveryone, editMessage, forgetChat, markRead, onChatHint, purgeExpired, react, refreshConversations, sendText, setDisappearing, setQuiet, startChat } from "./engine";
import { unreadCount, useChat } from "./store";

const message = (id: string, at: number): ChatMessage => ({ id, senderId: "jade", at, kind: "text", body: id, reactions: {} });
const history = [message("old-1", 1), message("old-2", 2)];
const savedIds = () => (phone.items.get("me.h.crew") as ChatMessage[]).map((m) => m.id);

beforeEach(async () => {
  vi.useFakeTimers();
  await forgetChat("me");
  phone.locked = false;
  server.down.clear();
  server.sent = [];
  server.bodies = [];
  server.group = false;
  server.epoch = null;
  server.muted = undefined;
  useInbox.setState({ items: [], unread: 0 });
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

const bodiesTo = (path: string) => server.bodies.filter((b) => b.path === path).map((b) => b.body);

describe("what tells the others", () => {
  it("marks everything but a new message as silent", async () => {
    // Real keys: this phone starts the group and encrypts for real.
    phone.items.delete("me.device");
    server.group = true;
    await startChat();
    const posted = () => bodiesTo("/v1/conversations/crew/messages").filter((b) => b.kind === "application").map((b) => b.silent);
    sendText("crew", "on my way");
    await vi.waitFor(() => expect(posted()).toEqual([undefined]));
    const mine = useChat.getState().messages.crew!.at(-1)!;
    react("crew", "old-2", "👍");
    editMessage("crew", mine.id, "on my way!");
    deleteForEveryone("crew", mine.id);
    await setDisappearing("crew", 3600);
    await vi.waitFor(() => expect(posted()).toEqual([undefined, true, true, true, true]));
    phone.items.delete("me.h.crew");
    useChat.setState({ messages: { crew: history } });
    markRead("crew");
    await vi.waitFor(() => expect(posted()).toEqual([undefined, true, true, true, true, true]));
  });
});

describe("conversation list", () => {
  it("goes by the last message people see, not by the last receipt the server stored", async () => {
    phone.items.set("me.h.crew", [message("old-1", 1), { ...message("t", 40), kind: "timer", seconds: 0 }]);
    await startChat();
    // Nothing readable here for the other one: the server's time is all there is.
    expect(useChat.getState().conversations.map((c) => [c.id, c.lastAt])).toEqual([
      ["quiet", 50],
      ["crew", 1],
    ]);
  });
});

describe("read messages", () => {
  const row = (id: string, kind: string, refId: string | null): InboxItem => ({ id, kind, partyId: null, crewId: null, actorId: null, refId, params: {}, count: 1, at: 1, readAt: null });
  const cleared = () => bodiesTo("/v1/notifications/read").map((b) => b.ids);

  it("take their row off the bell and the icon, even when nothing new came since", async () => {
    await startChat();
    useInbox.setState({ items: [row("n1", "chatMessage", "crew"), row("n2", "chatMessage", "quiet"), row("n3", "sos", "crew")], unread: 3 });
    markRead("crew");
    expect(cleared()).toEqual([["n1"]]);
    expect(useInbox.getState().items.filter((i) => i.readAt === null).map((i) => i.id)).toEqual(["n2", "n3"]);
    // The row can come after the messages were read.
    useInbox.setState({ items: [row("n4", "chatMessage", "crew")], unread: 1 });
    markRead("crew");
    expect(cleared()).toEqual([["n1"], ["n4"]]);
    markRead("crew");
    expect(cleared()).toHaveLength(2);
  });

  it("stay read once the last one disappeared", async () => {
    await startChat();
    const now = Date.now();
    const kept = { ...message("a", now - 2_000), expiresAt: now + 60_000 };
    useChat.setState({ messages: { crew: [kept, { ...message("b", now - 1_000), expiresAt: now + 1_000 }] } });
    expect(unreadCount("crew", "me")).toBe(2);
    markRead("crew");
    purgeExpired(now + 2_000);
    expect(useChat.getState().messages.crew).toEqual([kept]);
    expect(unreadCount("crew", "me")).toBe(0);
    useChat.setState({ messages: { crew: [kept, message("c", now + 3_000)] } });
    expect(unreadCount("crew", "me")).toBe(1);
  });
});

describe("muted conversations", () => {
  const mutes = () => bodiesTo("/v1/conversations/crew/mute").map((b) => b.muted);
  const quiet = () => useChat.getState().meta.quiet;

  it("are muted on the server too, once it can be reached", async () => {
    server.muted = false;
    await startChat();
    server.down.add("/v1/conversations/crew/mute");
    setQuiet("crew", true);
    await vi.advanceTimersByTimeAsync(10);
    expect(quiet()).toEqual(["crew"]);
    server.down.clear();
    await refreshConversations();
    await vi.waitFor(() => expect(mutes()).toEqual([true]));
    await refreshConversations();
    await vi.advanceTimersByTimeAsync(10);
    expect([mutes(), quiet()]).toEqual([[true], ["crew"]]);
    setQuiet("crew", false);
    await vi.waitFor(() => expect(mutes()).toEqual([true, false]));
  });

  it("follow the person's other phones, and what this phone muted before the server knew", async () => {
    phone.items.set("me.meta", { quiet: ["crew"] });
    server.muted = false;
    await startChat();
    await vi.waitFor(() => expect(mutes()).toEqual([true]));
    server.muted = false;
    await refreshConversations();
    await vi.waitFor(() => expect(quiet()).toEqual([]));
    expect(mutes()).toEqual([true]);
  });

  it("stay on this phone with a server that has no such route", async () => {
    await startChat();
    setQuiet("crew", true);
    await refreshConversations();
    await vi.advanceTimersByTimeAsync(10);
    expect([mutes(), quiet()]).toEqual([[], ["crew"]]);
    expect(server.sent.filter((s) => s.includes("/mute"))).toEqual([]);
  });
});
