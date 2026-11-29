# Heed: Build Spec (v2)

## 1. Product in one line
Heed is a multi-user, voice-first scheduled reminder app for India. A person records a voice reminder for someone who also has a Heed account and schedules it by speaking ("Remind Dad tomorrow at 4 AM"). At that time the recipient is notified and sees an incoming-reminder screen. They listen to the original recording and acknowledge it by saying "Heeded" (or tapping). Both people see the synchronised status.

The reminder itself is always the sender's original recorded human voice. One-way voice only. No text chat, no live calls, no AI-generated voices, no business accounts, no bulk sending.

## 2. Hackathon constraints (non-negotiable)
- `docker compose up --build` starts the app and shows the main screen with NO env vars and NO secret keys.
- One core flow must work end to end: sign up, add contact, speak and record, deliver, listen, acknowledge, see status.
- The brief requires the main task to be done by speaking. So **voice scheduling and voice acknowledgement are core**, with tap and type as fallbacks. (Recording the reminder is voice too.)
- Integrations that need keys are built behind adapters, are optional, and show "key not set" when missing. They never crash the app.

## 3. Demo mode versus configured mode
Never pretend. If something is simulated, say so on screen.

| Capability | Without keys (default, demo mode) | When configured |
|---|---|---|
| UI, recording, playback, history | Fully functional | Same |
| Accounts and sessions | Functional, stored in the backend | Same |
| OTP | Demo OTP: code shown on screen with a banner "DEMO MODE: no SMS was sent" | Real SMS through the configured provider |
| Contact matching | Real, against registered users in this deployment | Same |
| Multi-user sync | Real, through the backend | Same |
| Push notifications | Real Web Push using VAPID keys the server generates on first start; works where the browser and HTTPS allow it | Same |
| Cross-device on phones | Needs HTTPS (live link or tunnel) | Same |

- Users created in demo mode carry `authMode = demo` and show a small "Demo account" badge. Users verified by a real SMS provider carry `authMode = verified`.
- There are no hardcoded or seeded identities (no "Aarav", "Dad", "Mum" or similar). Every account is created through sign-up.
- Never report an OTP, notification, or delivery as successful unless it was.

## 4. Accounts
1. First-time users enter a mobile number with a country code (default +91).
2. Numbers are normalised to E.164.
3. OTP: 6 digits, stored hashed with a salt, expires in 5 minutes, max 5 wrong attempts, resend after 30 seconds, rate limited per number and IP.
4. In configured mode, send a real SMS through the SMS adapter. Build the adapter interface; implement one provider only if time allows. Demo mode is mandatory.
5. After verification the user creates a profile: name (required) and optional profile photo (resized, stored on the volume).
6. Sessions: signed token in an httpOnly cookie, persisting across restarts. The signing secret is generated on first start and stored in DATA_DIR.
7. Settings: edit profile, logout, **delete account**.
8. Account deletion (with a clear confirmation): removes the profile, photo, sessions, contacts, push subscriptions, and every reminder where the user is sender or recipient, including audio files. State this in the confirmation text.

## 5. Contact discovery
1. Before asking for access, show a clear explanation: "Heed finds which of your contacts already use Heed. Only the numbers you choose are checked."
2. Browsers do not let a web app silently read a whole address book. Use the **Contact Picker API** where available (Android Chrome); the user selects contacts and only those are read. Otherwise the user adds name and number manually.
3. Matching: normalise numbers, send only the selected or entered numbers to `POST /api/contacts/match`. The server returns which numbers belong to registered users and nothing else. Numbers that don't match are not stored by the server beyond the requesting user's own contact entry.
4. Contacts screen has two sections: **On Heed** and **Not on Heed** (with an **Invite** button).
5. Invite uses the native share sheet (Web Share API) or copies an invite message with the app link. No SMS is sent by Heed.
6. When a not-on-Heed contact registers later, they show as On Heed on the next sync.
7. Manual search finds a registered user only by their exact phone number (to prevent browsing or enumeration), rate limited.
8. A user's address book is never exposed to other users. Another user only ever sees your display name and photo.
9. Note in the README: hashing phone numbers gives limited protection because the number space is small; the real protections are sending only selected numbers, not storing non-matches, and authentication on every call.

## 6. Data model (SQLite; the backend is the source of truth)
- users: id, phone (unique), displayName, photoPath, authMode, createdAt
- otps: id, phone, codeHash, salt, expiresAt, attempts, createdAt
- contacts: id, ownerId, name, phone, createdAt (unique per ownerId + phone)
- reminders: id, senderId, recipientId, title, audioPath, mimeType, durationMs, scheduledAt, status, createdAt, heededAt
- delivery_attempts: id, reminderId, attemptNo, notifiedAt, pushStatus (sent | unsupported | failed | none), shownAt (null until displayed), answeredAt, outcome, playbackCompletedAt, closedAt, createdAt (unique reminderId + attemptNo)
- push_subscriptions: id, userId, endpoint, keys, createdAt
- Every state change runs in a transaction. One audio file per reminder; retries never duplicate it or the reminder.
- IndexedDB may cache the UI for speed, but is never the source of truth.

## 7. Reminder statuses and transitions
Only these transitions are allowed. Validate every one in the data layer and reject all others.

- Scheduled → Delivered (the recipient's app reports the incoming screen rendered; recorded once per attempt, idempotent). A push being sent is NOT Delivered.
- Delivered → Played (the current attempt's first complete playback)
- Delivered → Missed (45 seconds from shownAt without Accept)
- Delivered → Ignored (Not now before playback)
- Delivered → Interrupted (leaves playback early, or playback fails to start and the user ends the session)
- Played → Heeded
- Played → Ignored (Not now after listening)
- Retry: allowed only when no attempt is active, from Missed, Interrupted, Delivered or Played. It closes the previous attempt (keeping its outcome), creates a new uniquely identified attempt, and sets the status to Delivered once that attempt's screen is shown.
- Heeded and Ignored are final.
- Heeded is unavailable until the **current** attempt has completed one full playback. Playback completion is not acknowledgement. Never auto-mark Heeded.
- "Answered" is an event on the attempt, not a status.
- History playback never changes any status.
- The sender triggers "Ring again". The recipient re-listens to their own pending items through "Listen".

## 8. Scheduler, delivery, and notifications
- A persistent queue: scheduled reminders live in SQLite. On server start, reload and process anything due.
- Server-side scheduler checks every second. It does not depend on the sender's browser being open.
- When a reminder is due: create attempt 1, send a Web Push to the recipient's subscriptions (record `notifiedAt` and `pushStatus`), and emit `reminder.due` over SSE to any connected client.
- Push: the server generates VAPID keys on first start and stores them in DATA_DIR. Keys must persist: load them if they exist and never regenerate them, because new keys invalidate every existing subscription. Clients subscribe after the user grants notification permission. The notification opens the app on the incoming screen for that exact reminder and attempt.
- If push is unsupported, denied, or fails, record that honestly. The reminder still appears the next time the app opens, and the UI says "Notifications are off. You will see reminders when you open Heed."
- One incoming or playback session at a time per user. Queue extra due reminders by scheduledAt, then createdAt.
- Timeout (45 s) is measured from shownAt on the server. The server marks Missed.
- Refresh behaviour: an unanswered ring resumes with the remaining time (Missed if expired); incomplete playback becomes Interrupted; completed playback stays Played; Heeded and Ignored persist.
- SSE keeps sender and recipient screens in sync while connected.
- **Never claim guaranteed background delivery.** Delivery is dependable while the app is open; with the app closed it depends on Web Push and the phone's settings. Say so in the README and the UI.

## 9. API (REST, JSON; audio as multipart)
- Auth: POST /api/auth/request-otp, POST /api/auth/verify-otp, POST /api/auth/logout
- Me: GET /api/me, PATCH /api/me, POST /api/me/photo, DELETE /api/me
- Contacts: GET/POST/DELETE /api/contacts, POST /api/contacts/match, GET /api/users/lookup?phone=
- Reminders: POST /api/reminders (multipart: audio, recipientId, title, scheduledAt, mimeType, durationMs; creates reminder and attempt 1 atomically and rejects duplicates), GET /api/reminders?role=sent|received&status=, GET /api/reminders/:id (with attempts and timeline), GET /api/reminders/:id/audio (sender or recipient only, HTTP Range supported), POST /api/reminders/:id/retry
- Attempts: POST /api/attempts/:id/shown, /accept, /dismiss, /playback-complete, /interrupt, /heeded
- Push: GET /api/push/vapid-key, POST /api/push/subscribe, DELETE /api/push/subscribe
- Live: GET /api/events (SSE)
- Every endpoint requires authentication except the OTP routes. Authorise every read and write: users may only access reminders where they are the sender or recipient. Validate all input.

## 10. Voice scheduling (step 1 of New Reminder)
- Language chip: English (en-IN) or हिंदी (hi-IN). Default English.
- Tapping the mic (Home centre button or New Reminder) starts listening immediately.
- Show the live transcript. When the user stops, parse into chips **To** and **When**, with Edit. Always go through the review step. Never silently guess.
- Parser (rule-based, unit tested):
  - Person: match against the user's contact names and common aliases (Dad/Papa/Daddy, Mum/Mummy/Mom/Maa), fuzzy with a small edit distance. Only On Heed contacts can be chosen. If more than one match, ask the user to pick.
  - Relative time: "in N seconds/minutes/hours", "N minute baad".
  - Day: today/aaj, tomorrow/kal, day after tomorrow/parso, weekday names.
  - Clock time: "4 AM", "9:45 PM", "16:00", "4 baje" with subah (morning), dopahar (afternoon), shaam (evening), raat (night). Handle Devanagari text and numerals as well as Latin.
  - If no day is given and the time has passed today, use tomorrow.
  - Minimum lead time: 10 seconds.
- Fallbacks: "Type instead" opens the form (recipient, date, time). If speech recognition is unavailable or denied, go straight to the form with a clear message. Include an "In 10 seconds" shortcut.
- Must work: "Remind Dad tomorrow at 4 AM", "Remind Mum today at 9:45 PM", "Dad ko kal subah 4 baje yaad dilao", "Remind Dad in 2 minutes" (using whatever names the user saved).
- **Failure recovery.** Voice input must never trap the user. In every case below, show a clear message and let the user switch to typing or tapping **without losing progress** (anything already parsed, chosen, or recorded stays):
  - Browser does not support speech recognition: go straight to the form.
  - Microphone permission denied: explain, show how to re-enable it, offer the form.
  - Hindi recognition unavailable: say so, offer English or the form.
  - Incorrect or ambiguous transcription: show what was heard, let the user edit the chips or retry.
  - User stops midway or recognition times out: keep the partial transcript and allow resume, retry, or typing.
  - Network error during recognition (Chrome's recognition is online): say so and offer the form.
  The same applies to voice acknowledgement: if recognition fails, the Heeded button is always available.

## 11. Recording (step 2)
- MediaRecorder. Choose the format with `MediaRecorder.isTypeSupported()`; never assume MP4 when WebM is missing; store the actual MIME type.
- 1 second minimum, 2 minutes maximum. Live timer, preview, re-record, discard.
- durationMs comes from the recording timer, not blob metadata.
- Keep the recording unmodified. The microphone is requested at onboarding (voice is step one); if denied, the rest of the app stays usable with the typed flow and a clear message.
- Before playback, verify the audio exists and plays; show a recoverable error otherwise.

## 12. Playback and acknowledgement
- Incoming screen: sender name and photo, "Scheduled voice reminder", title, "Message: 1:07", ring countdown, **Accept** and **Not now**. Looping ringtone via Web Audio; if blocked, a visual pulse and vibration.
- Playback: progress, time, speed chips 1x, 1.25x, 1.5x, 2x (persist across replays). Seeking is locked until the attempt's first complete playback. Replay, Heeded and Not now are disabled until then, with "Listen till the end to acknowledge."
- After the first full listen, start listening for acknowledgement. Do not listen during playback, because the mic would hear the reminder itself.
- Accepted words: heeded, heed, okay, ok, done, got it, haan, theek hai, ho gaya (and Devanagari equivalents). Show "Heard: ..." with a tick, then a one-second undo window, then finalise. The Heeded button is the tap fallback.
- After Heeded: confirmation screen "Heeded ✓ <Sender> has been told". Both users' histories update live.
- If playback cannot start after Accept: recoverable error with "Try again" and "End session" (marks the attempt Interrupted).

## 13. Screens (follow design/heed-ui.png; replace sample names with real data)
1. Landing page at "/" for logged-out visitors (editorial, scroll-led; replaces the Get Started explainer; "Get started" opens the unchanged sign-up flow). Signed-in users go to Home.
2. Permissions (microphone, notifications, sound; Continue stays enabled even if denied)
3. Phone number, OTP (with the demo banner when in demo mode), profile setup (name, optional photo)
4. Home: profile row (replaces the demo account switcher), one-tap voice start, Upcoming with countdowns, recent activity, bottom bar (Home, centre mic, Pending with badge)
5. Contacts: permission explanation, On Heed, Not on Heed with Invite, search by exact number
6. New Reminder in three steps: Say who and when, Record message, Review and Schedule
7. Incoming
8. Playback (locked, then unlocked)
9. Heeded confirmation
10. History per contact (All, Sent, Received)
11. Reminder Detail (Timeline, Attempts, Details)
12. Pending: "For me" (Missed and Interrupted show Listen only; Played shows Heeded primary and Listen) and "Sent by me" (not yet Heeded, with Ring again)
13. Settings: edit profile, notification status, logout, delete account
14. Empty and error states (mic denied with how-to: tap the lock icon in the address bar; notifications off; offline)
- Every screen needs loading, empty and error states. No dead buttons.

## 14. Build order (one milestone at a time; commit after each)
1. Scaffold web and server, Dockerfile, docker-compose.yml. `docker compose up --build` shows the home screen. Test from a clean clone.
2. Database, accounts: phone and OTP (demo mode and adapter), sessions, profile, logout, delete account.
3. Contacts: picker or manual add, matching, On Heed and Not on Heed, invite, lookup.
4. Recording, upload, authenticated audio streaming, playback with speed chips and locked seeking.
5. Reminder creation, persistent scheduler, SSE, delivery attempts, the transition table (unit tests).
6. Web Push: VAPID, subscribe, send on due, open to the incoming screen, honest fallbacks.
7. Voice scheduling parser (tests) and the voice-driven New Reminder flow.
8. Incoming screen, voice acknowledgement, Heeded confirmation, Pending split, Retry.
9. History, Reminder Detail timeline, settings, empty and error states, PWA, polish.
10. README check, clean-clone test, optional live link.

## 15. Tests
- Unit: every allowed and forbidden status transition; parser; OTP hashing and expiry; phone normalisation; authorisation rules.
- Integration: sign-up, profile, contact matching, create reminder, due delivery, retry creating a second attempt on the same reminder, Heeded blocked before a full listen, user B cannot read user C's reminder or audio, account deletion removes audio.

### Push and voice test checklist (run before calling milestones 6 and 7 done)
- Notification permission granted, and denied (the app still works and says notifications are off).
- Push subscription is created and is still stored after a page reload.
- Browser closed and reopened: a due reminder still reaches the user.
- Server/container restart (`docker compose restart`): VAPID keys are unchanged, existing subscriptions still work, and scheduled reminders still fire.
- Clicking the notification opens the correct reminder and attempt.
- Voice scheduling failure cases from section 10 (unsupported browser, mic denied, Hindi unavailable, ambiguous transcript, user stops midway): each recovers to typing or tapping without losing progress.

## 16. Acceptance test (demo flow)
1. Two Chrome windows (normal and incognito). Sign up user A and user B with different numbers using demo OTP; the banner says no SMS was sent. Set names.
2. A adds B by number; B adds A. Both show On Heed.
3. A taps the mic and says "Remind <B's saved name> in one minute", records a message, and schedules it.
4. A's Upcoming shows the countdown. B's incoming screen appears at the time (and a push notification arrives where supported).
5. B accepts. Seeking is locked. Replay and Heeded are disabled until playback ends.
6. After playback, B says "Heeded". "Heard" shows, the undo window passes, the confirmation appears.
7. A's history and Reminder Detail show Heeded with a timeline and timestamps.
8. Refresh both: data persists. Restart the container: accounts and reminders persist.
9. A reminder left unanswered for 45 seconds becomes Missed. A taps "Ring again": one reminder, two attempts.
10. Refresh during playback: the attempt becomes Interrupted.
11. A third user cannot open A's reminder or audio URL.
12. B deletes their account: their reminders and audio are gone.
13. `git clone` into a new folder, then `docker compose up --build` with no .env: main screen loads.

A successful local build does not prove the product works. Also test real cross-device behaviour: two separate accounts on two separate devices or browser sessions (phones over HTTPS), covering sign-up, contacts, delivery, push, listening, and Heeded.

## 17. Out of scope
Business or professional accounts, bulk reminders, text chat, live calls, PSTN, AI-generated voices, payments, native mobile apps. Real SMS ships only as an optional adapter; demo OTP is the default. SQLite and a single Docker instance are for the hackathon, not final production architecture.
