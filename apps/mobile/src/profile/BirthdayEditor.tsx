import { useRef, useState, type ComponentRef } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { space } from "@crew/design-tokens";
import { Field } from "@/crew/Field";
import { useT } from "@/i18n";
import { formatDate } from "@/i18n/format";
import { haptic } from "@/motion/haptics";
import { showFailure } from "@/server/errors";
import { saveProfile } from "@/server/profileData";
import { Button } from "@/ui/Button";
import { Chip, Panel } from "@/ui/controls";
import { Stepper } from "@/ui/Stepper";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";

type Birthday = { month: number; day: number; year?: number };

const daysIn = (month: number, year?: number) => new Date(year ?? 2000, month, 0).getDate();

/**
 * QOL-21: day and month for the crew's reminders; the year is optional and never shown to
 * anyone else. Who sees the birthday is the "birthday" audience below, crew mates by default.
 */
export function BirthdayEditor({ onFile, ...props }: { initial: Birthday | undefined; /** The account knows the date already. */ onFile: boolean; onSaved: (b: Birthday | null) => void }) {
  return onFile && !props.initial ? <ShowBirthday onSaved={props.onSaved} /> : <DateEditor {...props} />;
}

/** The date of birth was given at sign-up: one tap shows its day and month, nothing to type again. */
function ShowBirthday({ onSaved }: { onSaved: (b: Birthday | null) => void }) {
  const i18n = useT();
  const [busy, setBusy] = useState(false);
  const show = () => {
    setBusy(true);
    void saveProfile({ birthday: "account" })
      .then(({ birthday }) => {
        haptic.confirmed();
        onSaved(birthday ?? null);
      })
      .catch(showFailure(i18n))
      .finally(() => setBusy(false));
  };
  return (
    <Panel>
      <Text variant="label">{i18n.t("people.birthday")}</Text>
      <Button label={i18n.t("people.birthdayShow")} icon="cal" variant="secondary" height={48} loading={busy} onPress={show} />
    </Panel>
  );
}

function DateEditor({ initial, onSaved }: { initial: Birthday | undefined; onSaved: (b: Birthday | null) => void }) {
  const i18n = useT();
  // 1 January is only where the picker starts: it is nobody's birthday until it was touched.
  const [chosen, setChosen] = useState(!!initial);
  const months = useRef<ComponentRef<typeof ScrollView>>(null);
  const [month, setMonth] = useState(initial?.month ?? 1);
  const [day, setDay] = useState(initial?.day ?? 1);
  const [year, setYear] = useState(initial?.year ? String(initial.year) : "");
  const [busy, setBusy] = useState(false);
  const failed = showFailure(i18n);
  const yearNumber = /^\d{4}$/.test(year) ? Number(year) : undefined;
  const yearBad = year !== "" && (yearNumber === undefined || yearNumber < 1900 || yearNumber > new Date().getFullYear());
  const maxDay = daysIn(month, yearNumber);
  const shownDay = Math.min(day, maxDay);
  const monthName = (m: number) => new Intl.DateTimeFormat(i18n.locale, { month: "short" }).format(new Date(2000, m - 1, 1));

  const save = (next: Birthday | null) => {
    setBusy(true);
    void saveProfile({ birthday: next })
      .then(() => {
        haptic.confirmed();
        onSaved(next);
        showToast({ message: i18n.t("common.saved") });
      })
      .catch(failed)
      .finally(() => setBusy(false));
  };

  return (
    <Panel>
      <Text variant="label">{i18n.t("people.birthday")}</Text>
      <ScrollView ref={months} horizontal showsHorizontalScrollIndicator={false} style={styles.monthRow} contentContainerStyle={styles.months} accessibilityLabel={i18n.t("people.birthdayMonth")}>
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <View key={m} onLayout={initial?.month === m ? ({ nativeEvent }) => months.current?.scrollTo({ x: Math.max(0, nativeEvent.layout.x - 80), animated: false }) : undefined}>
            <Chip label={monthName(m)} selected={chosen && m === month} onPress={() => { setMonth(m); setChosen(true); }} />
          </View>
        ))}
      </ScrollView>
      <Stepper
        value={shownDay}
        min={1}
        max={maxDay}
        onChange={(d) => { setDay(d); setChosen(true); }}
        format={(d) => formatDate(new Date(2000, month - 1, d), i18n, { day: "numeric", month: "long" }).replace(/ /g, "\u00A0\u00A0")}
        decreaseLabel={i18n.t("people.birthdayEarlier")}
        increaseLabel={i18n.t("people.birthdayLater")}
      />
      <Field
        label={i18n.t("people.birthdayYear")}
        hint={i18n.t("people.birthdayYearHint")}
        error={yearBad ? i18n.t("people.birthdayYearInvalid") : null}
        value={year}
        onChangeText={(text) => setYear(text.replace(/\D/g, "").slice(0, 4))}
        keyboardType="number-pad"
        maxLength={4}
      />
      <View style={styles.actions}>
        {initial ? <Button label={i18n.t("people.birthdayRemove")} variant="outline" height={44} style={styles.flex} disabled={busy} onPress={() => save(null)} /> : null}
        <Button
          label={i18n.t("common.save")}
          variant="secondary"
          height={44}
          style={styles.flex}
          loading={busy}
          disabled={yearBad || !chosen}
          onPress={() => save({ month, day: shownDay, ...(yearNumber ? { year: yearNumber } : {}) })}
        />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  monthRow: { marginHorizontal: -space.cardPadding },
  months: { gap: 8, paddingHorizontal: space.cardPadding, paddingVertical: 4 },
  actions: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
});
