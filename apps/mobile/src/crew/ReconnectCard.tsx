import { Fragment, useEffect, useState } from "react";
import { useT } from "@/i18n";
import { firstServer, useLastAccount } from "@/server/lastAccount";
import { useSession } from "@/server/session";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/controls";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";
import { AccountForm, type AccountMode } from "./AccountForm";
import { officialServer } from "./servers";

/** The session ended by itself (too old, or the server forgot it): the person is still known here. */
export function useSessionEnded(): boolean {
  const username = useLastAccount((state) => state.username);
  const session = useSession((state) => state.session);
  const ready = useSession((state) => state.ready);
  return ready && !session && username !== null;
}

/** Signing back in after a session that ended by itself: server and username filled in, nothing lost on the phone. */
export function ReconnectCard({ bare = false }: { /** Inside a panel already. */ bare?: boolean }) {
  const i18n = useT();
  const ended = useSessionEnded();
  const server = useLastAccount((state) => state.server);
  const [mode, setMode] = useState<AccountMode | null>(null);
  useEffect(() => {
    if (!ended) setMode(null);
  }, [ended]);
  if (!ended) return null;
  const Frame = bare ? Fragment : Panel;
  return (
    <Frame>
      <Text variant="h3">{i18n.t("account.expiredTitle")}</Text>
      <Text>{i18n.t("account.expiredBody")}</Text>
      <Button label={i18n.t("crew.signIn")} height={52} onPress={() => setMode("signin")} />
      <Sheet visible={mode !== null} title={i18n.t(mode === "create" ? "account.guestCreate" : "crew.signIn")} onClose={() => setMode(null)}>
        <AccountForm intent={null} server={firstServer(null, server, officialServer())} mode={mode ?? "signin"} onModeChange={setMode} />
      </Sheet>
    </Frame>
  );
}
