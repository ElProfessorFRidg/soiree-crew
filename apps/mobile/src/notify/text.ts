import { formatMoney } from "@crew/money";
import type { MessageKey, Translator } from "@/i18n";
import { formatClock, formatDayTime } from "@/i18n/format";
import { isKind, type InboxItem, type NotificationKind } from "./inbox";

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** The inbox line for an item, with the names the server stored (never shown on a lock screen). */
export function itemText(i18n: Translator, item: InboxItem, hourCycle: "h12" | "h23" = "h23"): string {
  const params = { name: text(item.params.name), venue: text(item.params.venue), party: text(item.params.party) };
  if (item.kind === "chatMessage") return i18n.plural("notify.items.chatMessage", item.count);
  if (item.kind === "confirmDrink") return i18n.plural("notify.items.confirmDrink", item.count);
  if (item.kind === "crewNearby") {
    const v = typeof item.params.v === "number" && item.params.v >= 1 && item.params.v <= 8 ? item.params.v : 1;
    return item.params.live && params.name ? i18n.t(`notify.crewNearby.live.v${v}` as MessageKey, params) : i18n.t(`notify.crewNearby.gathered.v${v}` as MessageKey);
  }
  if (item.kind === "gathering" || item.kind === "partyStarted" || item.kind === "closingSoon") {
    const v = typeof item.params.v === "number" && item.params.v >= 1 && item.params.v <= 4 ? item.params.v : 1;
    return i18n.t(`notify.${item.kind}.item.v${v}` as MessageKey, { ...params, count: Number(item.params.count) || 0, minutes: Number(item.params.minutes) || 0 });
  }
  if (item.kind === "pollOpened" || item.kind === "partyPlanned" || item.kind === "partySoon") {
    const at = Number(item.params.startsAt) || item.at;
    const all = { ...params, poll: text(item.params.poll), when: formatDayTime(at, i18n, hourCycle), time: formatClock(at, i18n.language, hourCycle) };
    // Someone who already said yes is not asked again; someone who has not answered still is.
    if (item.kind === "partyPlanned" && item.params.going) return i18n.t("notify.partyPlanned.dated", all);
    const v = typeof item.params.v === "number" && item.params.v >= 1 && item.params.v <= 4 ? item.params.v : 1;
    return i18n.t(`notify.${item.kind}.item.v${v}` as MessageKey, all);
  }
  // An older server only says who logged the round.
  if (item.kind === "round" && item.params.payer) {
    const { payerIsYou, share, currency } = item.params;
    if (payerIsYou) return i18n.t("notify.items.roundYours", params);
    const payer = text(item.params.payer);
    if (typeof share === "number" && typeof currency === "string") return i18n.t("notify.items.roundPaid", { payer, share: formatMoney(share, currency, i18n.locale) });
    return i18n.t("notify.items.roundPaidBy", { payer });
  }
  if (item.kind === "takeover") return i18n.t(item.params.mine ? "notify.items.takeoverMine" : "notify.items.takeover", params);
  if (item.kind === "notHome" && Number(item.params.count) > 1) return i18n.t("notify.items.notHomeMany", params);
  if (item.kind === "partyMoved") {
    if (item.params.placeOnly) return i18n.t("notify.items.partyPlaced", { ...params, place: text(item.params.place) });
    const when = formatDayTime(Number(item.params.startsAt) || item.at, i18n, hourCycle);
    return i18n.t("notify.items.partyMoved", { ...params, when: item.params.place ? `${when}, ${text(item.params.place)}` : when });
  }
  if (!isKind(item.kind)) return i18n.t("notify.title");
  return i18n.t(`notify.items.${item.kind as Exclude<NotificationKind, "chatMessage" | "confirmDrink" | "crewNearby" | "gathering" | "partyStarted" | "closingSoon" | "pollOpened" | "partyPlanned" | "partySoon">}` as MessageKey, params);
}

/** Lock-screen copy: the same generic text the server pushes (QOL-27, MSG-04). */
export function genericCopy(i18n: Translator, kind: NotificationKind): { title: string; body: string } {
  return { title: i18n.t(`notify.push.${kind}.title` as MessageKey), body: i18n.t(`notify.push.${kind}.body` as MessageKey) };
}
