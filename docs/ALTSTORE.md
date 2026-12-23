# AltStore and SideStore source

Add this source once in AltStore or SideStore (Browse, then Sources, then +):

```
https://raw.githubusercontent.com/ElProfessorFRidg/soiree-crew/altstore/source.json
```

The same file works in SideStore, Feather, KSign, ESign and the other apps that read AltStore sources: it carries both the current format (`versions`) and the first one (`version`, `downloadURL` on the app). Scarlet reads its own format:

```
https://raw.githubusercontent.com/ElProfessorFRidg/soiree-crew/altstore/scarlet.json
```

The source shows two independently installable apps once a tested preview has shipped:

- **Soirée Crew**, the public releases from `main`, bundle ID `app.soireecrew.mobile`.
- **Soirée Crew Preview**, tested repository-owned PR builds, bundle ID `app.soireecrew.mobile.preview`, a separate URL scheme and separate local storage. Installing it leaves the public app installed. Server-side data still follows the account/server chosen inside each app.

For the native iPad app, use `source-ipad.json` instead of `source.json` (and `scarlet-ipad.json` instead of `scarlet.json`). A channel appears only after an IPA for that device has actually shipped. Older public releases with only a phone IPA are therefore absent from the native iPad source. Use the source matching your device, rather than adding both. There is no native iPad fallback to a phone compatibility IPA.

Each app's `versions` array contains every published version/build with an immutable release-asset URL, including historical `v0.1.0-build.N` tags and multiple builds of the same version. Previews use tags such as `v0.2.5-preview.4+build.115`; they are GitHub prereleases and never move the public `/latest` link or consume a public patch number. Drafts and fork PRs are not published. A release is published as soon as checks, both native builds and both simulator launch checks pass (`ios-launch`: the app still runs after 40 s). It does not wait for the screenshots (`ios-screens`), and the source is then refreshed automatically.

Publication and IPA history live in the AltStore source. Some readers expose only the latest install button, even with a complete `versions` array; News cards link directly to their exact IPA while download history is enabled. AltStore, not this source, controls whether its own history menu is visible.

The app opens **Settings → What's new** on a read-only changelog. Its separate Downloads tab retains the optional older-version installer. The changelog does not depend on download URLs or the presence of historical IPA entries.

To turn off the downgrade feature, change one shared setting in `apps/mobile/store/distribution.json`:

```json
{ "allowDowngrades": false }
```

The default is `true`, keeping the existing feature. With `false`, AltStore/Scarlet expose only the latest Public and Preview IPA for that device, older News cards lose their direct IPA action, and the app hides its Downloads tab. The complete read-only changelog stays in the source's `changelog` field and remains available in the app. Existing release assets are retained. Setting the flag back to `true` and regenerating the source restores the download archive. The app honors both its bundled setting and the source's remote setting, so a published remote `false` also disables the tab in builds that support it when they refresh the source.

How it is kept up to date:

- `.github/workflows/altstore.yml` rebuilds the iPhone and iPad AltStore/Scarlet sources from all pages of GitHub releases (`tools/ci/altstore-source.mjs`). It retains the full downloadable archive, limits only News to 20 cards, and reads privacy strings from `apps/mobile/app.json`.
- **Notes:** each version's notes for people are written in `apps/mobile/store/release-notes.json`, in French (shown) and English. Add the next version's lines there before or after its release; a version without them shows its list of changes, cleaned of commit prefixes and install lines.
- **Screenshots:** new builds use `screens/<tag>/<iphone|ipad>/`, with the exact tag passed by the publishing job, so concurrent public/preview releases and repeated versions cannot mix images. Legacy `screens/<version>/` pictures remain usable. A version shows its new screens first, at most three, named `NN-new.<screen>.png` by the iOS job, then the `SHOWCASE` ones. Versions published before that have no such name and show what they always did. Expired screenshot artifacts do not affect IPA downloads: those are permanent release assets.
- **Pictures:** `tools/ci/altstore-images.py` (Pillow) draws each build's card next to its screenshots and the source header.
- It runs on its own right after each release of the Build workflow, then again with that build's screenshots about ten minutes later. In between, the new version shows the previous screenshots. It also runs when its script, its pictures script, the release notes, its workflow or the app icon changes on `main`, and from the Actions tab (Run workflow).
- The Build workflow ignores pushes that only touch Markdown, `docs/`, `research/`, release notes or the source's scripts and workflow. The shared distribution setting also affects the app bundle, so changing it starts an app build as well as a source refresh on `main`.
- The source lives on the `altstore` branch, never on `main`: updating it does not start a build either.
- Each version links to its own release asset (`releases/download/<tag>/soiree-crew-unsigned.ipa`), so an older version stays installable.

## The pictures of a change

Two jobs of the Build workflow photograph the app. Both ask `tools/ci/plan-screens.mjs` which screens a change touches: it follows the imports from every screen to the changed files. A file used by one screen counts a lot, a file used by most of them (translations, theme, store) counts for nothing. New screens come first, then the ones whose own files changed, then the rest by size of the change. At most 8 are added to the main screens, each with its reason.

- **`screens`** (Linux) runs for every change to the app, OTA or IPA. It opens the web version on a real server in memory, on a fixed Saturday at 22:15, with made-up people. It pictures the changed screens, then the situations people meet (nobody and no crew, invited, in a bar, at my place, at someone's, outside without a crew, two crews, the morning after), then the main screens. The run's summary lists each picture with its reason and any crash, console error, refused request or missing translation. The `screens` artifact holds the pictures and `contact-sheet.png`. No job waits for it and it cannot turn the run red.
- **`ios-screens`** (simulator, IPA only) has a profile but no account. After its 16 main screens it takes the changed ones that work alone. A public version compares with the one before it, so what shipped over the air in between counts as new too.

What to edit, all in `tools/ci/screen-scenes.mjs`:

- `SITUATIONS`: a situation and its screens. Its people are created in `seed-screens.mjs`. With `needs`, it is skipped with that sentence as long as the server refuses it.
- `PARAMS`: what a screen needs to open, when it is not a seeded id of the same name. Without it the screen is skipped, and the summary says so.
- `EXCLUDED`: screens that are never pictured, and why.
- `ON_ITS_OWN`: screens the simulator can show. `store: true` lets one come first in the AltStore source when at least 20 lines of what it draws changed. Never for settings or safety screens.

On a computer with Google Chrome and playwright-core:

```
node tools/ci/plan-screens.mjs origin/main > /tmp/plan.json
(cd apps/mobile && pnpm exec expo export -p web --output-dir /tmp/web)
PLAYWRIGHT_CORE=<folder of playwright-core> node tools/ci/take-screens.mjs /tmp/plan.json /tmp/web /tmp/screens
```

`CHROME_PATH` names another browser. Only committed changes count in the plan.

## Servers and updates

`CREW_PREVIEW_SERVER_URL`, when configured as a repository variable, selects the preview backend. Otherwise the build suggests `CREW_SERVER_URL`; a separate app ID does not create a separate backend. Both variables are read during prebuild and JavaScript bundling. The preview channel is selected by `CREW_RELEASE_CHANNEL=preview` and is validated against the actual built bundle ID before packaging. A public build never recommends a preview as an automatic update; updates also select the exact iPhone/iPad asset instead of the first `.ipa` in the release.

In the app (O-12), the check runs on its own:

- **At launch:** it checks unless it already did in the last 10 minutes.
- **Back from the background:** at most every 6 hours.
- **When a newer version is out:** the first time it is seen, a toast says so with "Installer", and a banner stays in Me and Settings. On iOS "Mettre à jour avec AltStore" opens AltStore or SideStore on this source, and falls back to the IPA download when neither is installed.

The setting "Chercher les nouvelles versions" turns the automatic checks off; "Vérifier maintenant" asks at once.
