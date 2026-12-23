import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";
import { create } from "zustand";
import { withDeadline } from "@/system/launchGuard";
import { useLastAccount } from "./lastAccount";

// The session token lives in the iOS Keychain / Android Keystore (SEC-05), never in AsyncStorage.
const TOKEN_KEY = "crew.session.token";
const URL_KEY = "crew.server.url";
/** Kept in the Keychain / Keystore, so a reinstall stays signed in; only the reset in Settings forgets them. */
export const SESSION_KEYS = [TOKEN_KEY, URL_KEY] as const;

export interface ServerSession {
  url: string;
  token: string;
  userId: string;
  username: string;
  displayName: string;
}

interface SessionState {
  /** The launch no longer waits for the Keychain. */
  ready: boolean;
  /** The Keychain has answered, or someone signed in or out: until then, no session does not mean signed out. */
  known: boolean;
  session: ServerSession | null;
  /** Another phone signed this one out: what the account left here goes (server/connection.ts). */
  revoked: boolean;
}

export const useSession = create<SessionState>(() => ({ ready: false, known: false, session: null, revoked: false }));

/** An in-flight authenticated request must never publish data after an account or server switch. */
export function sessionStillCurrent(atStart: ServerSession | null): boolean {
  return atStart !== null && useSession.getState().session === atStart;
}

// expo-secure-store has no web implementation: the web preview keeps the session for the tab only.
function tabStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}
async function read(key: string): Promise<string | null> {
  if (Platform.OS === "web") return tabStorage()?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}
async function write(key: string, value: string | null): Promise<void> {
  if (Platform.OS === "web") {
    const storage = tabStorage();
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, value);
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}

async function readSession(): Promise<void> {
  const [token, raw] = await Promise.all([read(TOKEN_KEY), read(URL_KEY)]);
  const meta = raw ? (JSON.parse(raw) as Omit<ServerSession, "token">) : null;
  // A late answer never replaces an account signed in meanwhile.
  if (useSession.getState().known) return;
  useSession.setState({ ready: true, known: true, session: token && meta ? { ...meta, token } : null });
}

export async function loadSession(): Promise<void> {
  await withDeadline("keychain", readSession(), undefined);
  useSession.setState({ ready: true });
  if (useSession.getState().known) return;
  // Late, locked or refused: a late answer still counts, and each return to the app asks again.
  const subscription = AppState.addEventListener("change", (status) => {
    if (useSession.getState().known) subscription.remove();
    else if (status === "active") void readSession().catch(() => undefined);
  });
}

export async function saveSession(session: ServerSession | null): Promise<void> {
  if (!session) {
    await write(TOKEN_KEY, null);
    await write(URL_KEY, null);
  } else {
    const { token, ...meta } = session;
    await write(TOKEN_KEY, token);
    await write(URL_KEY, JSON.stringify(meta));
  }
  if (session) useLastAccount.setState({ server: session.url, username: null });
  useSession.setState({ known: true, session, revoked: false });
}

/**
 * The server no longer takes this session's token. Out of date: everything stays on the phone and waits
 * for the same person to sign back in. Revoked from another phone: the connection wipes what is here.
 */
export async function endSession(token: string, revoked: boolean): Promise<void> {
  const { session } = useSession.getState();
  if (session?.token !== token) return;
  useLastAccount.setState({ server: session.url, username: revoked ? null : session.username });
  useSession.setState({ known: true, session: null, revoked });
  // Left behind by a Keychain that refuses, the token is refused again at the next launch.
  await write(TOKEN_KEY, null).catch(() => undefined);
  await write(URL_KEY, null).catch(() => undefined);
}

/** A real private IPv4 literal: four numbers, not a name that merely starts like one ("10.evil.com"). */
function privateIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return false;
  const [a, b] = parts.map(Number) as [number, number];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function isLocalHost(host: string): boolean {
  return host === "localhost" || host === "[::1]" || host.endsWith(".local") || privateIpv4(host);
}

/** https only, except for a phone talking to a dev server on the local network. */
export function normaliseServerUrl(input: string): string | null {
  const trimmed = input.trim().replace(/\/+$/, "");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    if (url.protocol === "http:" && !isLocalHost(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}
