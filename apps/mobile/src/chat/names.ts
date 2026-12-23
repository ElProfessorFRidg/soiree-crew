import { useMemo } from "react";
import { distinctLabels } from "@/crew/names";
import { useT } from "@/i18n";
import { useCrewData, type Crew } from "@/server/crewData";
import { useSession } from "@/server/session";
import { useChat, type Conversation } from "./store";

type NameOf = (userId: string, crewId?: string | null) => string;

/**
 * QOL-11: what people are called in a chat. The conversation's crew comes first, with its nicknames
 * and its « Lucas 2 », then any crew we share, then the name a direct chat carries.
 */
export function chatNames(people: {
  crews: Crew[];
  conversations: Pick<Conversation, "otherUserId" | "title">[];
  me: { userId: string; displayName: string } | null;
  someone: string;
}): NameOf {
  const labels = new Map(people.crews.map((crew) => [crew.id, distinctLabels(crew.members)]));
  return (userId, crewId) => {
    const here = crewId ? labels.get(crewId)?.get(userId) : undefined;
    if (here) return here;
    // Signed out, an undefined id must not match the missing session.
    if (people.me && userId === people.me.userId) return people.me.displayName;
    for (const crew of labels.values()) if (crew.has(userId)) return crew.get(userId)!;
    return people.conversations.find((c) => c.otherUserId === userId)?.title || people.someone;
  };
}

/** A direct chat is called like the person, so two « Lucas » make two titles; a group keeps its own name. */
export const conversationTitle = (c: Pick<Conversation, "otherUserId" | "title">, name: NameOf): string => (c.otherUserId ? name(c.otherUserId) : c.title);

/** `crewId` is the conversation's; a list of conversations passes it with each name. */
export function useNames(crewId?: string | null): NameOf {
  const i18n = useT();
  const crews = useCrewData((s) => s.crews);
  const conversations = useChat((s) => s.conversations);
  const me = useSession((s) => s.session);
  return useMemo(() => {
    const name = chatNames({ crews, conversations, me, someone: i18n.t("chat.someone") });
    return (userId, inCrew = crewId) => name(userId, inCrew);
  }, [crews, conversations, me, i18n, crewId]);
}

/** "24 h", "7 j": the disappearing timer as the segmented control and the header show it. */
export const TIMER_CHOICES = [0, 3600, 6 * 3600, 86_400, 7 * 86_400] as const;
