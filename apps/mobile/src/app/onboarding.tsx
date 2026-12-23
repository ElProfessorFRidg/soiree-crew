import { router } from "expo-router";
import * as Notifications from "expo-notifications";
import { useEffect, useRef, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, SlideInLeft, SlideInRight, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { duration, palette } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { AccountStep } from "@/onboarding/AccountStep";
import { BackStep } from "@/onboarding/BackStep";
import { ConsentPanel } from "@/onboarding/ConsentPanel";
import { ageFromBirthDate, bodyDraft, freshDraft, nextStep, previousStep, progress, resumeStep, type FlowContext, type OnboardingDraft, type Step } from "@/onboarding/flow";
import { CrewStep } from "@/onboarding/CrewStep";
import { skipArrival } from "@/onboarding/skipArrival";
import { liveRoute } from "@/party/rules";
import { BacStep, PhotoStep } from "@/onboarding/IdentitySteps";
import { removeProfilePhoto, uploadProfilePhoto } from "@/onboarding/profilePhoto";
import { askForReminders, NotificationsStep } from "@/onboarding/NotificationsStep";
import { ClosingStep, VisibilityStep } from "@/onboarding/SetupSteps";
import { isVisibilityKey } from "@/onboarding/visibility";
import { ValueCards } from "@/onboarding/ValueCards";
import { draftFromProfile, saveProfile } from "@/profile/saveProfile";
import { useCrewData } from "@/server/crewData";
import { useLastAccount } from "@/server/lastAccount";
import { usePendingInvite } from "@/server/pendingInvite";
import { useRestore } from "@/server/restore";
import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button, IconButton } from "@/ui/Button";
import { Panel } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";

// O-01 to O-05, PROF-01, PROF-02, SEC-08: the arrival flow of the Arrivee board as one continuous run, a
// question per screen: account, photo, consent, body profile, the five visibility choices, the crew, the
// notifications and the finished card. Someone back to an account that existed gets one screen that says
// what came back, and only the questions their account cannot answer. Every answer is written to the app
// store (and the server when it has one) as it is given, so a closed app reopens on the screen it stopped
// at. Consent comes before the weight is typed (SEC-08, ADR 0006).

const appIcon = require("../../assets/icon.png") as number;

/** Shown once per launch: the banner says the draft came back, then stays closed. */
let restoreAnnounced = false;

/** A single line under the back button that fills as the screens go by. */
function Progress({ index, total }: { index: number; total: number }) {
  const theme = useTheme();
  const i18n = useT();
  const fill = useAnimatedStyle(() => ({ width: withTiming(`${((index + 1) / total) * 100}%`, { duration: duration.progress, easing: easings.out }) }), [index, total]);
  return (
    <View
      style={[styles.progress, { backgroundColor: theme.surfaceRaised }]}
      accessibilityRole="progressbar"
      accessibilityLabel={i18n.t("onboarding.step", { n: index + 1, total })}
      accessibilityValue={{ min: 1, max: total, now: index + 1 }}
    >
      <Animated.View style={[styles.progressFill, fill]} />
    </View>
  );
}

/** O-04: "Brouillon retrouvé", closable. */
function DraftBanner({ onClose }: { onClose: () => void }) {
  const i18n = useT();
  const theme = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(duration.enter)} exiting={FadeOut.duration(duration.toastIn)}>
      <Panel style={styles.banner}>
        <Icon name="edit" color={theme.amberText} />
        <Text variant="small" style={styles.flex} accessibilityLiveRegion="polite">
          {i18n.t("onboarding.draftRestored")}
        </Text>
        <IconButton icon="x" accessibilityLabel={i18n.t("common.close")} onPress={onClose} />
      </Panel>
    </Animated.View>
  );
}

function initialDraft(): OnboardingDraft {
  const { onboarding, profile } = useAppStore.getState();
  if (onboarding) return onboarding;
  const fresh = freshDraft(draftFromProfile(profile), profile?.healthConsentAt != null);
  // iOS keeps the session when the app is deleted: whoever reinstalls is already signed in.
  return useSession.getState().session ? { ...fresh, step: "back", existing: true } : fresh;
}

export default function Onboarding() {
  const i18n = useT();
  const stored = useAppStore((state) => state.onboarding);
  const session = useSession((state) => state.session);
  const [forward, setForward] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const leavingAccount = useRef(false);
  const completed = useRef(false);
  // Read once: an answer given on the notifications step must not remove that step from under the person.
  const [notificationsAnswered, setNotificationsAnswered] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    void Notifications.getPermissionsAsync()
      .then((answer) => setNotificationsAnswered(answer.granted || !answer.canAskAgain))
      .catch(() => undefined);
  }, []);
  const [restored, setRestored] = useState(() => {
    const draft = useAppStore.getState().onboarding;
    const found = !restoreAnnounced && draft !== null && draft.step !== "welcome";
    restoreAnnounced = true;
    return found;
  });
  // A draft kept by an older version has no birth date, photo or choices yet.
  const draft: OnboardingDraft = {
    ...freshDraft(draftFromProfile(null), false),
    ...(stored ?? initialDraft()),
  };
  const profile = useAppStore((state) => state.profile);
  const body = bodyDraft(draft, profile && draftFromProfile(profile));

  useEffect(() => {
    // Opening the route (including a remount during navigation) must never revoke
    // a completed onboarding. Only create a draft when the flow is actually unfinished.
    useAppStore.setState((state) =>
      state.onboardedAt !== null || state.onboarding !== null
        ? {}
        : { onboarding: initialDraft() },
    );
  }, []);

  const update = (patch: Partial<OnboardingDraft>) =>
    useAppStore.setState((state) => ({ onboarding: { ...draftOf(state.onboarding), ...patch, savedAt: Date.now() } }));

  const pendingInvite = usePendingInvite((state) => state.invite);
  const context: FlowContext = {
    signedIn: session !== null,
    accountVisited: draft.accountVisited,
    existing: draft.existing,
    hasCrew: draft.hasCrew,
    health: draft.health,
    // Still true on the step itself, where accepting uses the invite up.
    invited: draft.step === "crew" || (pendingInvite !== null && pendingInvite.server === session?.url),
    notificationsSupported: Platform.OS !== "web",
    notificationsAnswered,
  };
  const step: Step = resumeStep(draft.step, context);
  const after = nextStep(step, context);
  const name = session?.displayName ?? "";
  const personId = session?.userId ?? "me";

  const finish = (route?: "/health-consent" | "/chat/backup") => {
    if (completed.current || useAppStore.getState().onboardedAt !== null) return;
    completed.current = true;
    useAppStore.setState((state) => ({
      onboardedAt: Date.now(),
      onboarding: null,
      // Back to an account: its photo came with it, and its first steps were made long ago.
      ...(draft.existing ? {} : { profilePhoto: draft.photo, photoShown: draft.photoShown ?? false, firstRun: { ...state.firstRun, active: true } }),
    }));
    router.replace("/(tabs)");
    if (route) router.push(route);
  };
  const go = (next: Step | "done", isForward = true) => {
    if (next === "done") {
      finish();
      return;
    }
    haptic.select();
    setForward(isForward);
    setRestored(false);
    update({ step: next });
  };
  const advance = () => go(nextStep(step, context));
  // Signed in, nothing before the first question can be changed any more: no arrow that leads nowhere.
  const before = previousStep(step, context);
  const previous = before === "welcome" && session ? null : before;
  const back = () => {
    if (previous) go(previous, false);
  };
  const leaveAccount = () => {
    // AccountForm and the session observer may both report success on the same frame.
    // Advance exactly once, without writing an intermediate draft that can be rehydrated.
    if (leavingAccount.current || useAppStore.getState().onboardedAt !== null) return;
    const stored = useAppStore.getState().onboarding;
    if (stored?.step !== "account") return;
    leavingAccount.current = true;
    useAppStore.setState((state) => ({
      onboarding: { ...draftOf(state.onboarding), step: stored.existing ? "back" : "photo", savedAt: Date.now() },
    }));
    setForward(true);
    setRestored(false);
  };

  // Making or opening the account moves on by itself, to where the account was asked from. A
  // draft restored on the account step of an account made since moves on too.
  useEffect(() => {
    if (step !== "account") leavingAccount.current = false;
    if (session && step === "account") leaveAccount();
    // The session was read from the phone after this screen opened.
    if (session && step === "welcome") update({ existing: true, step: "back" });
    // leaveAccount only changes the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, step]);

  // O-04: the photo goes to the server as soon as there is an account: at once when it is picked
  // signed in, right after the account is made when it was picked before.
  useEffect(() => {
    if (!session || !draft.photo || draft.photoSent) return;
    let current = true;
    uploadProfilePhoto(draft.photo, draft.photoShown ?? false)
      .then(() => current && update({ photoSent: true }))
      .catch(() => current && showToast({ tone: "danger", message: i18n.t("crew.offline") }));
    return () => {
      current = false;
    };
    // update only writes the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, draft.photo, draft.photoSent]);

  const next = i18n.t("onboarding.next");
  const footer = (() => {
    switch (step) {
      case "welcome":
        return null;
      case "account":
        return <Button label={i18n.t("onboarding.guest")} variant="outline" height={48} onPress={leaveAccount} />;
      case "back":
        return (
          <Button
            label={i18n.t("onboarding.back.go")}
            height={56}
            onPress={() => {
              // Not known yet: the Crew tab asks, never this screen.
              const hasCrew = useRestore.getState().state !== "done" || useCrewData.getState().crews.length > 0;
              update({ hasCrew });
              go(nextStep("back", { ...context, hasCrew }));
            }}
          />
        );
      case "photo":
        return <Button label={draft.photo ? next : i18n.t("journey.photoSkip")} height={56} variant={draft.photo ? "primary" : "secondary"} onPress={advance} />;
      case "consent":
        return (
          <View style={styles.footer}>
            <Button
              label={next}
              height={56}
              disabled={!draft.health}
              accessibilityHint={draft.health ? undefined : i18n.t("onboarding.consentWithout")}
              onPress={() => {
                update({
                  consentAt: draft.consentAt ?? Date.now(),
                  skippedHealth: false,
                });
                advance();
              }}
            />
            {draft.health ? null : (
              <Button
                label={i18n.t("onboarding.skipHealth")}
                variant="outline"
                height={48}
                onPress={() => {
                  update({ skippedHealth: true, consentAt: null });
                  go(nextStep("consent", { ...context, health: false }));
                }}
              />
            )}
          </View>
        );
      case "bac":
        return (
          <Button
            label={next}
            height={56}
            onPress={() => {
              saveProfile(body, draft.consentAt ?? Date.now(), draft.profileEdited ?? false);
              advance();
            }}
          />
        );
      case "notifications":
        return (
          <Button
            label={next}
            height={56}
            loading={finishing}
            onPress={() => {
              setFinishing(true);
              void askForReminders(i18n, session !== null).finally(() => {
                setFinishing(false);
                update({
                  permissions: {
                    ...draft.permissions,
                    notifications: "granted",
                  },
                });
                advance();
              });
            }}
          />
        );
      case "crew":
        return <Button label={i18n.t("journey.crewSkip")} variant="outline" height={48} onPress={advance} />;
      case "closing":
        return <Button label={i18n.t("journey.closingGo")} height={56} onPress={() => finish()} />;
      default: {
        // The five visibility screens: nothing is pre-ticked, so Continue waits for a tap on one of the four.
        const answered = isVisibilityKey(step) && draft.visibility[step] !== undefined;
        return <Button label={next} height={56} disabled={!answered} accessibilityHint={answered ? undefined : i18n.t("journey.chooseOne")} onPress={advance} />;
      }
    }
  })();

  const entering = (forward ? SlideInRight : SlideInLeft).duration(duration.enter).easing(easings.out);
  const { index, total } = progress(step, context);
  const age = draft.birthDate ? ageFromBirthDate(draft.birthDate, Date.now()) : null;

  return (
    <Screen footer={footer} withToasts>
      {/* Navigation and progress occupy separate rows, so the bar can never overlap the heading. */}
      <View style={styles.stack}>
      {step !== "welcome" ? (
        <>
          {previous ? (
            <View style={styles.top}>
              <IconButton icon="back" accessibilityLabel={i18n.t("common.back")} onPress={back} />
            </View>
          ) : null}
          <Progress index={index} total={total} />
        </>
      ) : null}
      {restored ? <DraftBanner onClose={() => setRestored(false)} /> : null}
      <Animated.View key={step} entering={Platform.OS === "web" ? undefined : entering} style={styles.step}>
        {step === "welcome" ? (
          <Welcome
            signedIn={session !== null}
            onCreate={() => {
              update({
                accountMode: "create",
                accountVisited: true,
              });
              go("account");
            }}
            onSignIn={() => {
              update({
                accountMode: "signin",
                accountVisited: true,
              });
              go("account");
            }}
            onGuest={() => go(nextStep("welcome", context))}
          />
        ) : null}
        {step === "account" ? (
          <AccountStep
            mode={draft.accountMode}
            onModeChange={(accountMode) => update({ accountMode })}
            draft={draft.account}
            onDraft={(account) => update({ account, birthDate: account.birthDate })}
            onAccount={({ existing, joined }) => update({ existing, ...(joined ? { hasCrew: true } : {}) })}
            onAuthenticated={leaveAccount}
            onParty={(partyId) => {
              // Someone is waiting for them: the party opens now, the rest of the questions can wait.
              completed.current = true;
              skipArrival();
              router.replace("/(tabs)");
              router.push(liveRoute(partyId));
            }}
          />
        ) : null}
        {step === "back" ? <BackStep name={name} personId={personId} onOpen={finish} /> : null}
        {step === "photo" ? (
          <PhotoStep
            photo={draft.photo}
            onChange={(photo) => {
              update({ photo, photoSent: false, photoShown: photo !== null });
              if (!photo && session) void removeProfilePhoto().catch(() => undefined);
            }}
            personId={personId}
            name={name}
          />
        ) : null}
        {step === "consent" ? (
          <>
            <Text variant="h1">{i18n.t("onboarding.consentTitle")}</Text>
            <ConsentPanel value={draft.health} onChange={(health) => update({ health })} />
          </>
        ) : null}
        {step === "bac" ? <BacStep draft={body} onChange={(profile) => update({ profile, profileEdited: true })} birthDate={draft.birthDate} /> : null}
        {isVisibilityKey(step) ? (
          <VisibilityStep
            item={step}
            value={draft.visibility[step]}
            name={name}
            personId={personId}
            note={step === "venues"}
            onChange={(audience) => {
              const visibility = { ...draft.visibility };
              if (audience === undefined) delete visibility[step];
              else visibility[step] = audience;
              update({ visibility });
            }}
          />
        ) : null}
        {step === "crew" ? <CrewStep onDone={advance} doneLabel={next} /> : null}
        {step === "notifications" ? <NotificationsStep health={draft.health} /> : null}
        {step === "closing" ? (
          <ClosingStep name={name || i18n.t("journey.previewYou")} username={session?.username ?? null} personId={personId} photo={draft.photo} age={age} visibility={draft.visibility} />
        ) : null}
      </Animated.View>
      </View>
    </Screen>
  );
}

/** The draft in the store, or a fresh one: an update never starts from nothing. */
function draftOf(stored: OnboardingDraft | null): OnboardingDraft {
  return {
    ...freshDraft(draftFromProfile(null), false),
    ...(stored ?? initialDraft()),
  };
}

function Welcome({ onCreate, onSignIn, onGuest, signedIn }: { onCreate: () => void; onSignIn: () => void; onGuest: () => void; signedIn: boolean }) {
  const i18n = useT();
  const cameBack = useLastAccount((state) => state.server !== null);
  return (
    <View style={styles.welcome}>
      <Image source={appIcon} style={styles.welcomeIcon} accessibilityIgnoresInvertColors />
      <Text variant="h1" style={styles.hero}>
        {i18n.t("onboarding.welcomeTitle")}
      </Text>
      <ValueCards />
      <View style={styles.actions}>
        {signedIn ? (
          <Button label={i18n.t("onboarding.next")} height={56} onPress={onGuest} />
        ) : (
          <>
            {/* Someone signed out of this phone: the way back in comes first. */}
            {cameBack ? <Button label={i18n.t("onboarding.haveAccount")} height={56} onPress={onSignIn} /> : null}
            <Button label={i18n.t("onboarding.createAccount")} variant={cameBack ? "secondary" : "primary"} height={cameBack ? 52 : 56} onPress={onCreate} />
            {cameBack ? null : <Button label={i18n.t("onboarding.haveAccount")} variant="secondary" height={52} onPress={onSignIn} />}
            <Button label={i18n.t("onboarding.guest")} variant="outline" height={48} onPress={onGuest} />
            <Text variant="small" align="center">
              {i18n.t("onboarding.guestHint")}
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  welcome: { gap: 14, paddingTop: 24 },
  welcomeIcon: { width: 56, height: 56, borderRadius: 14 },
  hero: { fontSize: 34, lineHeight: 38 },
  actions: { gap: 12, marginTop: 8 },
  stack: { gap: 16 },
  top: { flexDirection: "row", alignItems: "center", minHeight: 48 },
  progress: { width: "100%", height: 3, borderRadius: 2, overflow: "hidden", marginBottom: 8 },
  progressFill: {
    height: 3,
    borderRadius: 2,
    backgroundColor: palette.accent.amber,
  },
  step: { gap: 16 },
  footer: { gap: 10 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  flex: { flex: 1 },
});
