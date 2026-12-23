import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import type { AccountMode } from "@/crew/AccountForm";
import { JoinByCode } from "@/crew/AddCrew";
import { crewErrorMessage, inviteIsOver } from "@/crew/invite";
import { showJoined } from "@/crew/showJoined";
import { officialServer } from "@/crew/servers";
import { AccountStep } from "@/onboarding/AccountStep";
import { noteArrival, noteTyped, skipArrival } from "@/onboarding/skipArrival";
import { liveRoute } from "@/party/rules";
import { acceptInvite } from "@/server/crewData";
import { usePendingInvite } from "@/server/pendingInvite";
import { normaliseServerUrl, useSession } from "@/server/session";
import { isOnboarded, useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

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
  // The invite is still good, the network was not: it waits for another try.
  const [stuck, setStuck] = useState(false);
  const typed = useAppStore((state) => state.onboarding?.account);
  const accepting = useRef(false);
  const opened = useRef(false);

  // Kept on the phone, so closing the app halfway through the account loses nothing.
  const open = (code: string, server: string | null) => {
    const url = normaliseServerUrl(server ?? session?.url ?? officialServer() ?? "");
    setStuck(false);
    setProblem(url ? null : i18n.t("arrival.pickServerFirst"));
    if (url) usePendingInvite.setState({ invite: { code: code.trim().toUpperCase(), server: url } });
  };
  useEffect(() => {
    if (ready && params.code) open(params.code, params.server ?? null);
    // A second link opened over this screen counts too; nothing else does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, params.code, params.server]);

  useEffect(() => {
    if (!ready || !session || !pending || stuck || accepting.current) return;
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
      .catch((error: unknown) => {
        if (inviteIsOver(error)) return refuse(crewErrorMessage(error, i18n));
        haptic.error();
        setProblem(crewErrorMessage(error, i18n));
        setStuck(true);
      })
      .finally(() => {
        accepting.current = false;
      });
  }, [ready, session, pending, stuck, i18n]);

  return (
    <Screen back title={i18n.t("arrival.codeCta")} withToasts>
      {problem ? (
        <Text color={theme.dangerText} accessibilityLiveRegion="assertive">
          {problem}
        </Text>
      ) : null}
      {!pending ? (
        <JoinByCode initialCode={tried ?? params.code} onSubmit={open} />
      ) : session && stuck ? (
        <Button
          label={i18n.t("common.retry")}
          height={56}
          onPress={() => {
            setProblem(null);
            setStuck(false);
          }}
        />
      ) : session ? (
        <Text>{i18n.t("join.accepting")}</Text>
      ) : ready ? (
        <>
          <Text>{i18n.t("join.connectFirst")}</Text>
          <AccountStep
            key={pending.server}
            titled={false}
            mode={mode}
            onModeChange={setMode}
            draft={typed}
            onDraft={noteTyped}
            onAccount={({ existing, joined }) => {
              opened.current = joined;
              noteArrival({ existing, hasCrew: joined, accountMode: mode, accountVisited: true, step: existing ? "back" : "photo" });
            }}
            onAuthenticated={() => {
              // A code that no longer works leaves them here, to type another one.
              if (opened.current) router.replace(isOnboarded(useAppStore.getState()) ? "/(tabs)/crew" : "/onboarding");
            }}
            onParty={(partyId) => {
              skipArrival();
              router.replace(liveRoute(partyId));
            }}
          />
        </>
      ) : null}
    </Screen>
  );
}
