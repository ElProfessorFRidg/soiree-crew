import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import type { AccountMode } from "@/crew/AccountForm";
import { JoinByCode } from "@/crew/AddCrew";
import { crewErrorMessage, showJoined } from "@/crew/invite";
import { officialServer } from "@/crew/servers";
import { AccountStep } from "@/onboarding/AccountStep";
import { acceptInvite } from "@/server/crewData";
import { usePendingInvite } from "@/server/pendingInvite";
import { normaliseServerUrl, useSession } from "@/server/session";
import { isOnboarded, useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Somebody waits for this person: the questions of the arrival come later, from the first screen. */
function skipArrival(): void {
  if (isOnboarded(useAppStore.getState())) return;
  useAppStore.setState((state) => ({ onboardedAt: Date.now(), onboarding: null, firstRun: { ...state.firstRun, active: true } }));
}

/**
 * QOL-05: the one place where a code lets someone in, whether it came from a link
 * (soireecrew://join?code=...&server=...), the camera or the keyboard. Whoever has no account makes
 * it right here, and lands in the party.
 */
export default function JoinScreen() {
  const params = useLocalSearchParams<{ code?: string; server?: string }>();
  const i18n = useT();
  const theme = useTheme();
  const session = useSession((state) => state.session);
  const ready = useSession((state) => state.ready);
  const pending = usePendingInvite((state) => state.invite);
  const [mode, setMode] = useState<AccountMode>("create");
  const [problem, setProblem] = useState<string | null>(null);
  const [tried, setTried] = useState<string | undefined>();
  const accepting = useRef(false);

  // Kept on the phone, so closing the app halfway through the account loses nothing.
  const open = (code: string, server: string | null) => {
    const url = normaliseServerUrl(server ?? session?.url ?? officialServer() ?? "");
    setProblem(url ? null : i18n.t("arrival.pickServerFirst"));
    if (url) usePendingInvite.setState({ invite: { code: code.trim().toUpperCase(), server: url } });
  };
  useEffect(() => {
    if (ready && params.code) open(params.code, params.server ?? null);
    // A second link opened over this screen counts too; nothing else does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, params.code, params.server]);

  useEffect(() => {
    if (!ready || !session || !pending || accepting.current) return;
    const refuse = (message: string) => {
      haptic.error();
      setProblem(message);
      setTried(pending.code);
      usePendingInvite.setState({ invite: null });
    };
    if (session.url !== pending.server) {
      refuse(i18n.t("join.otherServer", { server: pending.server }));
      return;
    }
    accepting.current = true;
    void acceptInvite(pending.code)
      .then((joined) => {
        haptic.confirmed();
        usePendingInvite.setState({ invite: null });
        if (joined.partyId) skipArrival();
        showJoined(joined, i18n, isOnboarded(useAppStore.getState()) ? router.replace : () => router.replace("/onboarding"));
      })
      .catch((error: unknown) => refuse(crewErrorMessage(error, i18n)))
      .finally(() => {
        accepting.current = false;
      });
  }, [ready, session, pending, i18n]);

  return (
    <Screen back title={i18n.t("arrival.codeCta")} withToasts>
      {problem ? (
        <Text color={theme.danger} accessibilityLiveRegion="assertive">
          {problem}
        </Text>
      ) : null}
      {!pending ? (
        <JoinByCode initialCode={tried ?? params.code} onSubmit={open} />
      ) : session ? (
        <Text>{i18n.t("join.accepting")}</Text>
      ) : ready ? (
        <>
          <Text>{i18n.t("join.connectFirst")}</Text>
          <AccountStep key={pending.server} titled={false} mode={mode} onModeChange={setMode} birthDate={null} />
        </>
      ) : null}
    </Screen>
  );
}
