import QRCode from "react-native-qrcode-svg";
import { palette } from "@crew/design-tokens";
import { linkValue } from "@/crew/LinkScanner";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { AccountForm, type AccountMode } from "@/crew/AccountForm";
import { Field } from "@/crew/Field";
import { officialServer } from "@/crew/servers";
import { Sheet } from "@/ui/Sheet";
import { useT, type Translator } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { DataControls } from "./DataControls";
import { api, ApiError } from "@/server/api";
import { serverMessage, showFailure, failureMessage } from "@/server/errors";
import { forgetChat } from "@/chat/engine";
import { ReconnectCard, useSessionEnded } from "@/crew/ReconnectCard";
import { readCanReturn, wipePreviousAccount } from "@/server/connection";
import { firstServer, useLastAccount } from "@/server/lastAccount";
import { saveSession, useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { flush } from "@/sync/engine";
import { Button } from "@/ui/Button";
import { Panel, Row } from "@/ui/controls";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { guarded } from "@/vault/vault";
import { confirmAction } from "@/ui/confirm";
import { eraseEverything } from "@/system/factoryReset";
import { refreshReminders } from "@/reminders/reminders";

/**
 * O-07: deletes the account on the server first (nothing is erased here if that fails), then this
 * phone as if the app had never been installed, and restarts it at the age gate.
 */
export async function deleteAccount(i18n: Translator): Promise<void> {
  const remote = useSession.getState().session ? api("/v1/me", { method: "DELETE" }) : Promise.resolve();
  try {
    await remote;
    const userId = useSession.getState().session?.userId;
    if (userId) await forgetChat(userId).catch(() => undefined);
    await eraseEverything();
  } catch (error) {
    showToast({ tone: "danger", message: failureMessage(error, i18n) });
  }
}

/** SEC-08: withdrawing the health-data consent erases the body profile, drinks and water, here and on the server. */
export async function withdrawHealthConsent(i18n: Translator): Promise<void> {
  try {
    if (useSession.getState().session) await api("/v1/me/health", { method: "DELETE" });
    const health = new Set(["drink.add", "drink.remove", "water.add", "water.remove", "profile.set"]);
    useAppStore.setState((state) => ({
      profile: null,
      drinks: [],
      water: [],
      levelState: null,
      // Everything but the estimate goes on: nobody goes through the arrival again for having said no.
      onboardedAt: state.onboardedAt ?? Date.now(),
      onboarding: null,
      outbox: state.outbox.filter((item) => !health.has(item.mutation.kind)),
    }));
    void refreshReminders();
    showToast({ message: i18n.t("account.withdrawn") });
  } catch (error) {
    showToast({ tone: "danger", message: failureMessage(error, i18n) });
  }
}

interface DeviceSession {
  id: string;
  deviceLabel: string;
  lastSeenAt: number;
  current: boolean;
}

/** SEC-07: every signed-in device, and remote sign-out for the others. */
function Devices() {
  const i18n = useT();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const load = useCallback(() => {
    void api<{ sessions: DeviceSession[] }>("/v1/sessions")
      .then((data) => setSessions(data.sessions))
      .catch(() => undefined);
  }, []);
  useEffect(load, [load]);
  const when = (at: number) =>
    `${new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short" }).format(new Date(at))}, ${formatClock(at, i18n.language, hourCycle)}`;
  if (sessions.length === 0) return null;
  return (
    <View>
      <Text variant="label">{i18n.t("account.devices")}</Text>
      {sessions.map((s, index) => (
        <Row
          key={s.id}
          title={s.current ? i18n.t("account.thisDevice") : s.deviceLabel || "?"}
          subtitle={s.current ? s.deviceLabel : i18n.t("account.lastSeen", { when: when(s.lastSeenAt) })}
          trailing={
            s.current ? null : (
              <Button
                label={i18n.t("account.signOutDevice")}
                variant="outline"
                height={36}
                onPress={() =>
                  void api(`/v1/sessions/${s.id}`, { method: "DELETE" })
                    .then(() => {
                      showToast({ message: i18n.t("account.signedOutDevice") });
                      load();
                    })
                    .catch(showFailure(i18n))
                }
              />
            )
          }
          last={index === sessions.length - 1}
        />
      ))}
    </View>
  );
}

/** O-01: an optional email and password, to sign in again without another phone. */
function Credentials({ openSignal = 0 }: { openSignal?: number }) {
  const i18n = useT();
  const [state, setState] = useState<{ hasPassword: boolean; email: string | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api<{ hasPassword: boolean; email: string | null }>("/v1/me/credentials")
      .then((data) => {
        setState(data);
        setEmail(data.email ?? "");
      })
      .catch(() => undefined);
  }, []);
  // Signing out without a password is refused and sends people here, the form already open.
  useEffect(() => {
    if (openSignal > 0) setOpen(true);
  }, [openSignal]);
  if (!state) return null;

  const save = () => {
    setBusy(true);
    setError(null);
    api<{ hasPassword: boolean; email: string | null }>("/v1/me/credentials", {
      method: "PUT",
      body: { email: email.trim() || null, password, ...(state.hasPassword ? { currentPassword: current } : {}) },
    })
      .then((data) => {
        setState(data);
        useLastAccount.setState({ canReturn: true });
        setOpen(false);
        setCurrent("");
        setPassword("");
        showToast({ message: i18n.t("account.credentialsSaved") });
      })
      .catch((err) => {
        if (err instanceof ApiError && err.failure.kind === "http") {
          setError(
            err.failure.code === "credentials_invalid"
              ? i18n.t("account.credentialsWrong")
              : err.failure.code === "email_taken"
                ? i18n.t("crew.emailTaken")
                : serverMessage(err.failure.code, i18n),
          );
        } else setError(failureMessage(err, i18n));
      })
      .finally(() => setBusy(false));
  };

  const emailOk = email.trim() === "" || /^\S+@\S+\.\S+$/.test(email.trim());
  return (
    <View style={{ gap: 8 }}>
      <Text variant="label">{i18n.t("account.credentials")}</Text>
      <Text variant="small">
        {state.email ? i18n.t("account.credentialsEmail", { email: state.email }) : state.hasPassword ? i18n.t("account.credentialsSet") : i18n.t("account.credentialsNone")}
      </Text>
      {open ? (
        <>
          <Field
            label={i18n.t("crew.email")}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            maxLength={254}
          />
          {state.hasPassword ? (
            <Field
              label={i18n.t("account.currentPassword")}
              value={current}
              onChangeText={setCurrent}
              secureTextEntry
              autoCapitalize="none"
              textContentType="password"
              autoComplete="current-password"
              maxLength={200}
            />
          ) : null}
          <Field
            label={i18n.t("account.newPassword")}
            hint={i18n.t("crew.passwordHint")}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            textContentType="newPassword"
            autoComplete="new-password"
            maxLength={200}
            error={error}
          />
          <Button
            label={i18n.t("account.credentialsSave")}
            height={44}
            loading={busy}
            disabled={!emailOk || password.length < 10 || (state.hasPassword && current.length === 0)}
            onPress={save}
          />
        </>
      ) : (
        <Button
          label={state.hasPassword ? i18n.t("account.credentialsChange") : i18n.t("account.credentialsAdd")}
          variant="secondary"
          height={44}
          onPress={() => setOpen(true)}
        />
      )}
    </View>
  );
}

export function AccountSection() {
  const i18n = useT();
  const session = useSession((state) => state.session);
  const ended = useSessionEnded();
  const [transfer, setTransfer] = useState<string | null>(null);
  const [passwordAsk, setPasswordAsk] = useState(0);
  const [creating, setCreating] = useState<AccountMode | null>(null);
  const [confirmErase, setConfirmErase] = useState(false);
  const [erasing, setErasing] = useState(false);

  // A guest can make or open an account any time; once the session exists the sheet closes by itself.
  useEffect(() => {
    if (session) setCreating(null);
  }, [session]);

  const signOut = async () => {
    // Without a password there is no way back in: refuse, and offer to make one.
    const canReturn = await readCanReturn().catch((error) => {
      // Offline, or a session that just ended: what the server said last time counts.
      const known = useLastAccount.getState().canReturn;
      if (known === null) showFailure(i18n)(error);
      return known;
    });
    if (canReturn === null) return;
    if (!canReturn) {
      const create = await confirmAction({
        title: i18n.t("account.noPasswordTitle"),
        body: i18n.t("account.noPasswordBody"),
        confirmLabel: i18n.t("account.noPasswordCreate"),
        cancelLabel: i18n.t("account.deleteKeep"),
        destructive: false,
      });
      if (create) setPasswordAsk((n) => n + 1);
      return;
    }
    // What still waits here leaves first: the sign-out takes it off the phone for good.
    await flush().catch(() => undefined);
    const unsent = useAppStore.getState().outbox.length;
    const ok = await confirmAction({
      title: i18n.t("account.signOutTitle"),
      body: unsent ? `${i18n.plural("account.signOutUnsent", unsent)} ${i18n.t("account.signOutBody")}` : i18n.t("account.signOutBody"),
      confirmLabel: i18n.t("account.signOutConfirm"),
      cancelLabel: i18n.t("account.deleteKeep"),
    });
    if (!ok) return;
    const signingOut = useSession.getState().session;
    try {
      // Revoke remotely only after the device successfully forgets its own
      // credentials. Otherwise a failed Keychain write would leave a visibly
      // signed-in account holding an already-invalid server token.
      await saveSession(null);
      wipePreviousAccount(null);
      if (signingOut) {
        void api("/v1/sessions/current", {
          baseUrl: signingOut.url,
          token: signingOut.token,
          method: "DELETE",
        }).catch(() => undefined);
        await forgetChat(signingOut.userId).catch(() => undefined);
      }
    } catch (error) {
      showToast({ tone: "danger", message: failureMessage(error, i18n) });
    }
  };

  /** The session is gone already: only this phone has something to forget. */
  const forget = async () => {
    const ok = await confirmAction({
      title: i18n.t("account.signOutTitle"),
      body: i18n.t("account.signOutBody"),
      confirmLabel: i18n.t("account.signOutConfirm"),
      cancelLabel: i18n.t("account.deleteKeep"),
    });
    if (!ok) return;
    const owner = useAppStore.getState().accountUserId;
    useLastAccount.setState({ username: null });
    wipePreviousAccount(null);
    if (owner) await forgetChat(owner).catch(() => undefined);
  };

  // Without an account there is nothing on the server: the same reset, said for this phone only.
  const onDelete = () => {
    if (!session) {
      setConfirmErase(true);
      return;
    }
    void confirmAction({
      title: session ? i18n.t("account.deleteTitle") : i18n.t("account.eraseAllTitle"),
      body: session ? i18n.t("account.deleteBody") : i18n.t("account.eraseAllBody"),
      confirmLabel: session ? i18n.t("account.deleteConfirm") : i18n.t("account.eraseAll"),
      cancelLabel: i18n.t("account.deleteKeep"),
    }).then((ok) => {
      if (ok && !guarded({ kind: "deleteAccount" }, () => void deleteAccount(i18n))) showToast({ message: i18n.t("vault.queued") });
    });
  };

  const eraseGuest = async () => {
    if (erasing) return;
    setErasing(true);
    try {
      // A guest has no server account to delete and must never be delayed by the vault.
      await eraseEverything();
      setConfirmErase(false);
      showToast({ message: i18n.t("account.erased") });
    } catch (error) {
      showToast({ tone: "danger", message: failureMessage(error, i18n) });
    } finally {
      setErasing(false);
    }
  };

  const onWithdraw = () => {
    void confirmAction({
      title: i18n.t("account.withdrawTitle"),
      body: i18n.t("account.withdrawBody"),
      confirmLabel: i18n.t("account.withdrawConfirm"),
      cancelLabel: i18n.t("account.deleteKeep"),
    }).then((ok) => {
      // ADP-06: erasing the history waits for the morning when the estimate is high.
      if (ok && !guarded({ kind: "deleteHistory" }, () => void withdrawHealthConsent(i18n))) showToast({ message: i18n.t("vault.queued") });
    });
  };

  return (
    <Panel>
      <Text variant="label">{i18n.t("account.title")}</Text>
      {session ? (
        <>
          <Text>{i18n.t("account.signedInAs", { name: session.displayName, username: session.username })}</Text>
          <Text variant="small">{i18n.t("account.server", { url: session.url })}</Text>
          {transfer ? (
            <View style={{ alignItems: "center", gap: 8 }}>
              {/* MSG-11: the new phone scans this; typing the code still works. */}
              <View style={{ padding: 12, borderRadius: 12, backgroundColor: palette.dark.text }}>
                <QRCode value={linkValue(session.url, transfer)} size={168} backgroundColor={palette.dark.text} color={palette.accent.onAccent} />
              </View>
              <Text variant="h3">{i18n.t("account.transferCode", { code: transfer })}</Text>
              <Text variant="small">{i18n.t("account.linkHistory")}</Text>
            </View>
          ) : null}
          <Button
            label={i18n.t("account.addDevice")}
            variant="secondary"
            height={44}
            onPress={() =>
              api<{ code: string }>("/v1/sessions/transfer-code", { method: "POST" })
                .then(({ code }) => setTransfer(code))
                .catch(showFailure(i18n))
            }
          />
          <Credentials openSignal={passwordAsk} />
          <Devices />
          <DataControls />
          <Button
            label={i18n.t("account.signOut")}
            variant="outline"
            height={44}
            onPress={() => void signOut()}
          />
        </>
      ) : ended ? (
        <>
          <ReconnectCard bare />
          <Button label={i18n.t("account.signOut")} variant="outline" height={44} onPress={() => void forget()} />
        </>
      ) : (
        <>
          <Text variant="small">{i18n.t("account.notConnected")}</Text>
          <Text variant="small">{i18n.t("account.guestHint")}</Text>
          <Button label={i18n.t("account.guestCreate")} height={44} onPress={() => setCreating("create")} />
          <Button label={i18n.t("account.guestSignIn")} variant="outline" height={44} onPress={() => setCreating("signin")} />
          <Sheet visible={creating !== null} title={creating === "signin" ? i18n.t("crew.signIn") : i18n.t("account.guestCreate")} onClose={() => setCreating(null)}>
            <AccountForm intent={null} server={firstServer(null, useLastAccount.getState().server, officialServer())} mode={creating ?? "create"} onModeChange={setCreating} />
          </Sheet>
        </>
      )}
      <Sheet visible={confirmErase} title={i18n.t("account.eraseAllTitle")} onClose={() => { if (!erasing) setConfirmErase(false); }}>
        <Text>{i18n.t("account.eraseAllBody")}</Text>
        <Button label={i18n.t("account.eraseAll")} variant="danger" height={48} loading={erasing} disabled={erasing} onPress={() => void eraseGuest()} />
        <Button label={i18n.t("account.deleteKeep")} variant="outline" height={44} disabled={erasing} onPress={() => setConfirmErase(false)} />
      </Sheet>
      <Button label={i18n.t("account.withdraw")} variant="outline" height={44} onPress={onWithdraw} />
      <Button label={session ? i18n.t("account.delete") : i18n.t("account.eraseAll")} variant="danger" height={44} onPress={onDelete} />
    </Panel>
  );
}
