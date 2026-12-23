import AsyncStorage from "@react-native-async-storage/async-storage";
import * as AppleAuthentication from "expo-apple-authentication";
import { router } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { StyleSheet, type TextInput } from "react-native";
import { PROFILE_BOUNDS } from "@crew/bac";
import { themes } from "@crew/design-tokens";
import { useT, type Translator } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { birthDateText } from "@/onboarding/flow";
import { appleAvailable, askApple, type AppleResult } from "@/onboarding/appleSignIn";
import { api, ApiError } from "@/server/api";
import type { Joined } from "@/server/crewData";
import { deviceName } from "@/server/device";
import { failureMessage, serverMessage } from "@/server/errors";
import { usePendingInvite } from "@/server/pendingInvite";
import { usernameAvailable } from "@/server/profileData";
import { saveSession } from "@/server/session";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Panel, Segmented } from "@/ui/controls";
import { DateWheel, type DateParts } from "@/ui/native/DateWheel";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import type { CrewDraft } from "./AddCrew";
import { Field } from "./Field";
import { crewErrorMessage } from "./invite";
import { LinkScanner } from "./LinkScanner";

/** What the person was doing when the app asked for an account: it carries on right after. */
export type ArrivalIntent = { kind: "join"; crewId: string; crewName: string } | { kind: "create"; draft: CrewDraft } | { kind: "code"; code: string };

interface AccountResponse {
  user: { id: string; username: string; displayName: string };
  token: string;
}

type Way = "password" | "code";
type Problem = {
  field: "username" | "login" | "password" | "code" | "form";
  message: string;
};
type Availability = "unknown" | "checking" | "free" | "taken";

const USERNAME = /^[a-z0-9_.]{3,24}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function birthParts(birthDate: string | null): DateParts {
  const match = birthDate ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate) : null;
  if (match)
    return {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
    };
  return { year: new Date().getFullYear() - 25, month: 6, day: 15 };
}

/** Joins, creates or accepts on the new account, before the app switches to it. The name is the crew's, when known; the party is the one a code opened. */
async function carryOn(intent: ArrivalIntent, baseUrl: string, token: string): Promise<{ crewName: string | null; partyId?: string }> {
  const call = { baseUrl, token, method: "POST" as const };
  if (intent.kind === "join") {
    await api(`/v1/crews/${intent.crewId}/join`, call);
    return { crewName: intent.crewName };
  }
  if (intent.kind === "create") {
    const { name, kind, open, category } = intent.draft;
    await api("/v1/crews", {
      ...call,
      body: { name, kind, open, ...(category ? { category } : {}) },
    });
    return { crewName: name };
  }
  const { partyId } = await api<Joined>(`/v1/invites/${encodeURIComponent(intent.code)}/accept`, call);
  return { crewName: null, ...(partyId ? { partyId } : {}) };
}

function doneMessage(intent: ArrivalIntent, crewName: string | null, i18n: Translator): string {
  if (intent.kind === "create") return i18n.t("arrival.created", { crew: crewName ?? "" });
  return crewName ? i18n.t("arrival.joined", { crew: crewName }) : i18n.t("join.joined");
}

export type AccountMode = "create" | "signin";

/**
 * The account, asked only when it is needed: a pseudo and nothing else (email and password are
 * optional and live in Moi). "J'ai déjà un compte" signs in with an email and a password or with
 * the code shown on another phone (ADR 0002). Without an intent (the arrival flow) it only makes
 * or opens the account; with one, it carries on with the crew right after.
 */
export function AccountForm({
  intent,
  server,
  mode,
  onModeChange,
  autoFocus = true,
  birthDate: askedBirthDate = null,
  onAuthenticated,
}: {
  intent: ArrivalIntent | null;
  server: string | null;
  mode: AccountMode;
  onModeChange: (mode: AccountMode) => void;
  autoFocus?: boolean;
  /** O-02: asked before the account, so it goes along and the server refuses a minor before storing anything. */
  birthDate?: string | null;
  /** Called only after the account token has been persisted successfully. */
  onAuthenticated?: () => void;
}) {
  const i18n = useT();
  const theme = useTheme();
  const setMode = onModeChange;
  const [way, setWay] = useState<Way>("password");
  const [username, setUsername] = useState("");
  // O-01: the first name is what the crew sees; the username is what people type to find me.
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [availability, setAvailability] = useState<Availability>("unknown");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  // MSG-11: the other phone's QR names its own server, which wins over the one picked here.
  const [linkServer, setLinkServer] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  // A server-created account must never be created a second time merely because
  // saving its session to this device failed.
  const [pendingSave, setPendingSave] = useState<{
    account: AccountResponse;
    url: string;
    message?: { tone?: "danger"; text: string };
  } | null>(null);
  // O-01: an Apple identity waiting for its username, and whether Apple's button is offered at all
  // (iOS only, and only where the date of birth is already known).
  // Outside the arrival flow (the Crew tab) the date of birth has not been asked yet: it is asked here, still before the account.
  const [ownBirth, setOwnBirth] = useState<string | null>(null);
  const birthDate = askedBirthDate ?? ownBirth;
  const [apple, setApple] = useState<AppleResult | null>(null);
  const [appleOffered, setAppleOffered] = useState(false);
  useEffect(() => {
    if (askedBirthDate) void appleAvailable().then(setAppleOffered);
  }, [askedBirthDate]);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Each new request clears what the last one said.
  useEffect(() => {
    setProblem(null);
  }, [intent]);

  // The username is checked against the server as it is typed, once it has a valid shape.
  useEffect(() => {
    setAvailability("unknown");
    if (mode !== "create" || !server || !USERNAME.test(username.trim())) return;
    setAvailability("checking");
    let current = true;
    const timer = setTimeout(() => {
      void usernameAvailable(server, username.trim())
        .then((free) => current && setAvailability(free ? "free" : "taken"))
        .catch(() => current && setAvailability("unknown"));
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [username, server, mode]);

  const emailValid = email.trim() === "" || (EMAIL.test(email.trim()) && newPassword.length >= 10);
  const ready =
    mode === "create" ? USERNAME.test(username.trim()) && firstName.trim().length > 0 && availability !== "taken" && (apple !== null || emailValid) : way === "password" ? login.trim().length >= 3 && password.length > 0 : code.trim().length === 10;

  /** Keep users on the form and show an error if the device cannot persist a token. */
  const persistAccount = async (account: AccountResponse, url: string, message?: { tone?: "danger"; text: string }): Promise<boolean> => {
    try {
      await saveSession({
        url,
        token: account.token,
        userId: account.user.id,
        username: account.user.username,
        displayName: account.user.displayName,
      });
      setPendingSave(null);
      return true;
    } catch {
      setPendingSave({ account, url, message });
      haptic.error();
      setProblem({
        field: "form",
        message: i18n.t("account.sessionSaveFailed"),
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** The account exists: onboarding continues only after the session is saved. */
  const finish = async (account: AccountResponse, url: string) => {
    if (!intent) {
      if (await persistAccount(account, url)) {
        haptic.confirmed();
        onAuthenticated?.();
      }
      return;
    }
    let message: { tone?: "danger"; text: string };
    let partyId: string | undefined;
    try {
      const joined = await carryOn(intent, url, account.token);
      partyId = joined.partyId;
      message = { text: partyId ? i18n.t("join.joinedParty") : doneMessage(intent, joined.crewName, i18n) };
      if (intent.kind === "create") void AsyncStorage.removeItem("crew-draft:crew:name").catch(() => undefined);
    } catch (error) {
      message = {
        tone: "danger",
        text: i18n.t("arrival.afterAccountFailed", {
          reason: crewErrorMessage(error, i18n),
        }),
      };
    }
    // Used up before the session exists: nothing else may accept it a second time.
    if (intent.kind === "code") usePendingInvite.setState({ invite: null });
    if (!(await persistAccount(account, url, message))) return;
    if (message.tone) haptic.error();
    else haptic.confirmed();
    if (!partyId) showToast({ tone: message.tone, message: message.text });
    onAuthenticated?.();
    if (partyId) router.navigate({ pathname: "/live", params: { id: partyId } });
  };

  const retryPersist = async () => {
    if (!pendingSave || busy) return;
    setBusy(true);
    setProblem(null);
    const { account, url, message } = pendingSave;
    if (!(await persistAccount(account, url, message))) return;
    if (message) showToast({ tone: message.tone, message: message.text });
    haptic.confirmed();
    onAuthenticated?.();
  };

  const submit = async () => {
    if (!ready || busy) return;
    // The wheel shows a date before anyone touched it: the tap says what is missing.
    if (mode === "create" && birthDate === null) {
      haptic.error();
      setProblem({ field: "form", message: i18n.t("journey.birthMissing") });
      return;
    }
    const url = mode === "signin" && way === "code" && linkServer ? linkServer : server;
    if (!url) {
      setProblem({ field: "form", message: i18n.t("arrival.pickServerFirst") });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await api("/v1/health", { baseUrl: url, token: null });
    } catch (error) {
      setBusy(false);
      haptic.error();
      setProblem({ field: "form", message: failureMessage(error, i18n) });
      return;
    }
    let account: AccountResponse;
    const deviceLabel = deviceName();
    try {
      account =
        mode === "create" && apple && birthDate
          ? await api<AccountResponse>("/v1/accounts/apple", {
              baseUrl: url,
              token: null,
              method: "POST",
              body: {
                identityToken: apple.identityToken,
                nonce: apple.nonce,
                username: username.trim(),
                displayName: firstName.trim(),
                birthDate,
                deviceLabel,
              },
            })
          : mode === "create"
            ? await api<AccountResponse>("/v1/accounts", {
                baseUrl: url,
                token: null,
                method: "POST",
                body: {
                  username: username.trim(),
                  displayName: firstName.trim(),
                  deviceLabel,
                  ...(birthDate ? { birthDate } : {}),
                  // Both or neither: the server refuses one without the other.
                  ...(email.trim() ? { email: email.trim(), password: newPassword } : {}),
                },
              })
            : way === "password"
              ? await api<AccountResponse>("/v1/sessions/password", {
                  baseUrl: url,
                  token: null,
                  method: "POST",
                  body: { login: login.trim(), password, deviceLabel },
                })
              : await api<AccountResponse>("/v1/sessions/claim", {
                  baseUrl: url,
                  token: null,
                  method: "POST",
                  body: { code: code.trim().toUpperCase(), deviceLabel },
                });
    } catch (err) {
      setBusy(false);
      haptic.error();
      if (err instanceof ApiError && err.failure.kind === "http") {
        const failure = err.failure;
        if (failure.code === "username_taken") setProblem({ field: "username", message: i18n.t("crew.usernameTaken") });
        else if (failure.code === "credentials_invalid") setProblem({ field: "password", message: i18n.t("crew.credentialsInvalid") });
        else if (mode === "signin" && way === "code" && (failure.code === "code_invalid" || failure.status === 400))
          setProblem({ field: "code", message: i18n.t("crew.transferInvalid") });
        else if (failure.code === "under_age") setProblem({ field: "form", message: i18n.t("journey.birthUnder", { age: 18 }) });
        else if (mode === "create" && failure.status === 400 && failure.code === "username_invalid") setProblem({ field: "username", message: i18n.t("crew.usernameHint") });
        else setProblem({ field: "form", message: serverMessage(failure.code, i18n) });
      } else setProblem({ field: "form", message: failureMessage(err, i18n) });
      return;
    }
    await finish(account, url);
  };

  /** One tap: Apple opens the account it already made, or hands over the first name and only the username is asked. */
  const continueWithApple = async () => {
    if (busy) return;
    if (!server) {
      setProblem({ field: "form", message: i18n.t("arrival.pickServerFirst") });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await api("/v1/health", { baseUrl: server, token: null });
    } catch (error) {
      setBusy(false);
      haptic.error();
      setProblem({ field: "form", message: failureMessage(error, i18n) });
      return;
    }
    try {
      const result = await askApple();
      if (!result) {
        setBusy(false);
        return;
      }
      try {
        const account = await api<AccountResponse>("/v1/sessions/apple", {
          baseUrl: server,
          token: null,
          method: "POST",
          body: {
            identityToken: result.identityToken,
            nonce: result.nonce,
            deviceLabel: deviceName(),
          },
        });
        await finish(account, server);
      } catch (err) {
        if (err instanceof ApiError && err.failure.kind === "http" && err.failure.code === "apple_unknown") {
          setApple(result);
          if (result.givenName) setFirstName(result.givenName);
          setBusy(false);
          return;
        }
        throw err;
      }
    } catch (err) {
      setBusy(false);
      haptic.error();
      setProblem({
        field: "form",
        message: err instanceof ApiError && err.failure.kind === "http" ? serverMessage(err.failure.code, i18n) : failureMessage(err, i18n),
      });
    }
  };

  if (pendingSave) {
    return (
      <Panel>
        <Text color={theme.danger}>{problem?.message}</Text>
        <Button label={i18n.t("common.retry")} height={52} loading={busy} disabled={busy} onPress={() => void retryPersist()} />
      </Panel>
    );
  }

  return (
    <>
      {mode === "create" ? (
        <>
          <Text muted>{i18n.t("arrival.accountBody")}</Text>
          {appleOffered && !apple ? (
            <>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={theme.bg === themes.dark.bg ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={14}
                style={styles.apple}
                onPress={() => void continueWithApple()}
              />
              <Text variant="small" align="center">
                {i18n.t("arrival.orUsername")}
              </Text>
            </>
          ) : null}
          {askedBirthDate ? null : (
            <Panel>
              <Text variant="h3">{i18n.t("journey.birthTitle")}</Text>
              <Text variant="small">{i18n.t("journey.birthWhy")}</Text>
              <DateWheel
                value={birthParts(ownBirth)}
                minYear={new Date().getFullYear() - PROFILE_BOUNDS.ageYears.max}
                maxYear={new Date().getFullYear()}
                monthLabel={(m) =>
                  new Intl.DateTimeFormat(i18n.locale, {
                    month: "long",
                  }).format(new Date(2000, m - 1, 1))
                }
                labels={{
                  day: i18n.t("journey.birthDay"),
                  month: i18n.t("journey.birthMonth"),
                  year: i18n.t("journey.birthYear"),
                }}
                onChange={(next) => {
                  setProblem(null);
                  setOwnBirth(birthDateText(next.year, next.month, next.day));
                }}
              />
            </Panel>
          )}
          <Panel>
            {apple && firstName.trim() ? null : (
              <Field
                label={i18n.t("journey.firstName")}
                hint={i18n.t("journey.firstNameHint")}
                value={firstName}
                onChangeText={setFirstName}
                autoFocus={autoFocus}
                textContentType="givenName"
                autoComplete="given-name"
                maxLength={40}
                returnKeyType="next"
              />
            )}
            <Field
              label={i18n.t("crew.username")}
              hint={availability === "free" ? i18n.t("journey.usernameFree") : availability === "checking" ? i18n.t("journey.usernameChecking") : i18n.t("crew.usernameHint")}
              value={username}
              onChangeText={(text) => setUsername(text.toLowerCase())}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="username"
              autoComplete="username-new"
              maxLength={24}
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
              error={problem?.field === "username" ? problem.message : availability === "taken" ? i18n.t("crew.usernameTaken") : null}
            />
            {apple ? null : (
              <Field
                label={i18n.t("journey.email")}
                hint={i18n.t("journey.emailHint")}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                maxLength={254}
              />
            )}
            {email.trim() && !apple ? (
              <Field
                label={i18n.t("journey.password")}
                hint={i18n.t("journey.passwordHint")}
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="newPassword"
                autoComplete="new-password"
                maxLength={200}
                returnKeyType="go"
                onSubmitEditing={() => void submit()}
              />
            ) : null}
          </Panel>
          {problem?.field === "form" ? (
            <Text color={theme.danger} accessibilityLiveRegion="assertive">
              {problem.message}
            </Text>
          ) : null}
          <Button label={i18n.t("arrival.accountCta")} height={56} disabled={!ready} loading={busy} onPress={() => void submit()} />
          <Button
            label={i18n.t("arrival.haveAccount")}
            variant="outline"
            height={48}
            onPress={() => {
              setProblem(null);
              setMode("signin");
            }}
          />
        </>
      ) : (
        <>
          <Segmented
            accessibilityLabel={i18n.t("crew.signIn")}
            value={way}
            items={[
              { value: "password", label: i18n.t("arrival.signInPassword") },
              { value: "code", label: i18n.t("arrival.signInCode") },
            ]}
            onChange={(next) => {
              setProblem(null);
              setWay(next);
            }}
          />
          <Panel>
            {way === "password" ? (
              <>
                <Field
                  label={i18n.t("crew.login")}
                  value={login}
                  onChangeText={setLogin}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="username"
                  autoComplete="username"
                  maxLength={254}
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                />
                <Field
                  ref={passwordRef}
                  label={i18n.t("crew.password")}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  autoComplete="current-password"
                  maxLength={200}
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                  error={problem?.field === "password" ? problem.message : null}
                />
                <Text variant="small">{i18n.t("crew.forgotPassword")}</Text>
              </>
            ) : (
              <>
                <Text variant="small">{i18n.t("crew.haveAccount")}</Text>
                <LinkScanner
                  onLink={(link) => {
                    setLinkServer(link.url);
                    setCode(link.code);
                  }}
                />
                <Field
                  label={i18n.t("crew.transferCode")}
                  value={code}
                  onChangeText={(text) => setCode(text.toUpperCase())}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  maxLength={10}
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                  error={problem?.field === "code" ? problem.message : null}
                />
              </>
            )}
          </Panel>
          {problem?.field === "form" ? <Text color={theme.danger}>{problem.message}</Text> : null}
          <Button label={i18n.t("crew.signIn")} height={56} disabled={!ready} loading={busy} onPress={() => void submit()} />
          <Button
            label={i18n.t("arrival.newAccountInstead")}
            variant="outline"
            height={48}
            onPress={() => {
              setProblem(null);
              setMode("create");
            }}
          />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  apple: { height: 56, alignSelf: "stretch" },
});
