# Privacy: processing register and impact assessment (SEC-08)

Draft for the private build. A public release needs this reviewed by someone qualified, and the legal entity filled in.

## Controller

Not set yet: the private build runs on a server the crew hosts itself. Before any public release: legal entity, contact address, data protection officer if required.

## What is processed

| Data | Why | Where | Kept until |
| --- | --- | --- | --- |
| Username, display name | Sign in, show who is who in a crew | `users` | Account deletion |
| Weight, body model, height | BAC estimate | `body_profiles`, AES-256-GCM sealed | Account deletion |
| Drinks (volume, strength, time, with food), water | BAC estimate, history, leaderboards | `drinks`, `water`, sealed except kind and times | Account deletion, or deleting the drink |
| Preferences | Settings on every device | `user_preferences` | Account deletion |
| Crews, parties, responses, home-safe confirmations | Crew features | `crew_members`, `party_members` | Leaving the crew or account deletion |
| Place of a party, in words (optional) | Everyone finds where it is; the person at home is not asked whether they got home | `parties`: "a bar", "at someone's", "outside", the bar picked or whose home it is; never coordinates or an address. The phone compares its position with the home saved on it and with the bars it knows, and only suggests: nothing is sent before a tap | With the party |
| Invitation codes of a party | Joining by QR code or link without a crew | `party_invites` | Refused once the party has ended; removed with the party |
| Offers to keep a group | Asking each person of a night before they enter a crew | `crew_offers` | The answer, or account deletion |
| Check-ins | Territories, venue page | `check_ins`: verdict, signal names, a keyed hash of the fix; raw coordinates are never stored (SEC-06) | Account deletion |
| SOS alerts | Crew safety | `sos_alerts`, location sealed | Account deletion |
| Pools, expenses, repayments, IBAN | Splitting costs | `expenses`, `repayments`, `payment_details` (sealed) | Account deletion (expenses paid by others stay for them, without the name of whoever added them) |
| Session tokens | Staying signed in | `sessions`, SHA-256 hashes only | Sign-out or account deletion |
| Tokens signed out from another phone | Telling that phone it was signed out, so it erases what it holds | `revoked_sessions`, SHA-256 hash and date, no owner | 90 days |
| Date the health consent was last withdrawn | Keeping an older phone from sending the erased data again | `users.health_withdrawn_at` | Account deletion |
| Muted conversations | Not notifying someone who asked for silence | `chat` membership, on or off | Leaving the conversation or account deletion |
| Chat messages, photos, voice notes | Crew, party and friend chats (MSG-01) | `chat_messages`, `chat_blobs`: ciphertext only, the server cannot open it (ADR 0005) | The conversation's disappearing timer, else 30 days for messages and files, 90 days for group changes |
| Chat devices and keys | Adding each phone to its groups | `chat_devices` (public signature key), `chat_key_packages` (public, single use) | Public keys kept for checking old groups; packages until used |
| Chat membership metadata | Routing ciphertext | `conversations`, `conversation_devices`: who is in which chat, timer, order of messages | Leaving the crew, party or friendship; account deletion |
| Chat history backup (optional) | A new phone gets its history back (MSG-08) | `chat_backups` and a file, sealed with the user's recovery key only | Turning the backup off or account deletion |
| Copy kept on the phone (native apps) | A reinstall on the same phone picks up where the person was | iOS Keychain or Android Keystore, `THIS_DEVICE_ONLY`, never synced: age check, consent, body profile, settings, custom drinks, drinks and water of the last 45 days (`apps/mobile/src/system/keptCopy.ts`) | The reset in Settings (account deletion or erasing everything); deleting the app does not remove it on iOS |
| Photos of custom drinks | My own glass shown instead of its icon (O-21) | The app's document folder on the phone only, a 480 px square JPEG without location; never uploaded, not in the synced drink nor in the Keychain copy (`apps/mobile/src/drinks/drinkPhotos.ts`) | Replacing the photo, removing the drink, or the reset in Settings; the app's own data also lives in the phone's iCloud or Google backup |
| Coarse position (optional, "Me détecter avec mon crew") | Noticing crew members together at night to suggest starting the night | `whereabouts`: the latest position only, rounded to about 100 m by the phone and again by the server, never shown to anyone | 30 min after it was sent, or at once when the switch goes off; account deletion |
| "Go out?" nudges and their outcome | Fewer nudges for people who ignore them, earlier ones for people who forget to log | `outing_nudges` (times only, no place), `outing_habits` (a score, a count of ignored nights, a pause) | Account deletion |
| Reported chat messages | Moderation (MSG-07) | `reports.evidence`, sealed: the message and up to 3 around it, sent by the reporter's phone | Handled reports, then account deletion |

Alcohol consumption and BAC are treated as health data (GDPR article 9).

## Legal basis

Explicit consent (article 9(2)(a)), asked before any body or drink data is typed (onboarding, `app/onboarding.tsx`). The consent time is stored with the profile.

## Rights

- Access and portability: Me, Account, "Export my data" (`GET /v1/me/export`), JSON with everything decrypted.
- Erasure: Me, Account, "Delete my account" (`DELETE /v1/me`). Venues and pools the person added for a crew stay for that crew, without an author. Single drinks are removed from the history.
- Rectification: the profile and every setting can be edited.
- Objection to leaderboards and territories: per crew, in Settings.

## Backups

Phone backups: the app's local data is included in the iPhone's iCloud backup (`RCTAsyncStorageExcludeFromBackup` off) and in Android's Google backup (`allowBackup` on; secrets in the Keystore are excluded by the expo-secure-store backup rules). Apple or Google encrypt them, and the person manages them in the phone's settings. The reset in Settings cannot reach a backup already made; the in-app privacy page says so.

Database backups are the host's job. The stated delay for a deleted account to leave the backups: 30 days (assumption A-ORCH-8, to confirm with the host).

## Security measures

TLS in transit (the server sits behind HTTPS), health data sealed with AES-256-GCM under `DATA_KEY`, token hashes only, rate-limited sign-up and sign-in, sessions listed and revocable, the next-morning vault for irreversible actions.

## Third parties

- GitHub: once a day, when "Look for new versions" is on (default), the app fetches the latest release of the public repository to compare build numbers (O-12). The request carries no account, token or identifier; GitHub sees the phone's IP address like any web request. Off in Settings.

## Impact assessment, short form

- Risk: a crew member learns someone's drinking. Mitigation: BACs are shared only inside the crew and only during a party; leaving the leaderboard keeps everything else.
- Risk: people who met once see each other's life. Mitigation: a party without a crew keeps its people as guests of that party (ADR 0007). They see that night, at that party, like any guest; profile, history, friends and search stay those of strangers. Keeping the group needs each person's yes, and that first night stays hidden from whoever joins the crew later. A guest can start a pot, a game or an SOS with the people of the party that night and at most the day after. An IBAN or payment link shows to crew mates, or to someone who owes its owner in a pot where that owner has written. Blocking someone at my party takes them out of it at once.
- Risk: an SOS that reaches nobody, or the wrong people. Mitigation: the screen names who is told before sending; a guest's alert goes to the people of that party only; with nobody to tell the server refuses and the app shows the emergency numbers.
- Risk: server compromise exposes health data. Mitigation: sealed columns; the key is outside the database.
- Risk: location tracking. Mitigation: check-ins keep no coordinates; the radar shares a status, never a position. The night out nudge reads the position in the background only when switched on, and keeps it on the phone. "Me détecter avec mon crew", a separate switch, sends a position rounded to 100 m at most every 10 min while lingering at night; the server keeps the latest one for 30 min, shows it to no one and uses it only to spot crew members together. The driving warning ("Alerte si je conduis après avoir bu", on by default once the "Always" location is granted) reads the speed of the same background positions, on the phone only: the last few minutes of fixes stay in the app's local storage, are never sent, and are deleted when the switch goes off. The torch blink uses the camera permission for the light only; no image is captured.
- Residual risk: the crew admin who hosts the server holds `DATA_KEY`. Acceptable for a private build between friends; not for a public one.
