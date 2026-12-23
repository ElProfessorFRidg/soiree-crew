import { useMemo, useState } from "react";
import { useT } from "@/i18n";
import { AccountForm, type AccountMode, type ArrivalIntent } from "@/crew/AccountForm";
import { ServerAddress, ServerLine, ServerSheet } from "@/crew/ServerChoice";
import { officialServer } from "@/crew/servers";
import { firstServer, useLastAccount } from "@/server/lastAccount";
import { usePendingInvite } from "@/server/pendingInvite";
import { normaliseServerUrl } from "@/server/session";
import { Panel } from "@/ui/controls";
import { Text } from "@/ui/Text";
import type { AccountDraft } from "./flow";

/**
 * O-02: the account, the way the Crew tab asks for it. "Continue with Apple" comes first where the phone and the
 * server offer it. The last server used on this phone, else the official one, is already picked, a pseudo is
 * enough; "J'ai déjà un compte" signs in with a password or a code from another phone, and the server line at
 * the bottom changes the server for another public or a private one.
 */
export function AccountStep({
  mode,
  onModeChange,
  draft,
  onDraft,
  onAccount,
  onAuthenticated,
  onParty,
  titled = true,
}: {
  mode: AccountMode;
  onModeChange: (mode: AccountMode) => void;
  draft?: AccountDraft;
  onDraft?: (draft: AccountDraft) => void;
  onAccount?: (account: { existing: boolean; joined: boolean }) => void;
  onAuthenticated?: () => void;
  onParty?: (partyId: string) => void;
  /** Off where the screen already says why it asks. */
  titled?: boolean;
}) {
  const i18n = useT();
  // QOL-05: an invite link opened before the account exists names the server to use.
  const pending = usePendingInvite((state) => state.invite);
  const [server, setServer] = useState<string | null>(() => firstServer(pending ? normaliseServerUrl(pending.server) : null, useLastAccount.getState().server, officialServer()));
  const [choosing, setChoosing] = useState(false);
  // The invite that brought this person opens its crew with the account: nothing left to ask about it.
  const code = pending && server === normaliseServerUrl(pending.server) ? pending.code : null;
  const intent = useMemo<ArrivalIntent | null>(() => (code ? { kind: "code", code } : null), [code]);
  return (
    <>
      {titled ? <Text variant="h1">{mode === "create" ? i18n.t("onboarding.accountTitle") : i18n.t("onboarding.signInTitle")}</Text> : null}
      {!server ? (
        <Panel>
          <Text muted>{i18n.t("arrival.noOfficialServer")}</Text>
          <ServerAddress onPick={setServer} />
        </Panel>
      ) : null}
      <AccountForm intent={intent} server={server} mode={mode} onModeChange={onModeChange} autoFocus={false} draft={draft} onDraft={onDraft} onAccount={onAccount} onAuthenticated={onAuthenticated} onParty={onParty} />
      <ServerLine server={server} onChange={() => setChoosing(true)} />
      <ServerSheet visible={choosing} current={server} onPick={setServer} onClose={() => setChoosing(false)} />
    </>
  );
}
