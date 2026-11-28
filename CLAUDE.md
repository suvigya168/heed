# Heed

Multi-user, voice-first scheduled reminder app for India. Read SPEC.md before doing anything. The UI design is in design/heed-ui.png (its sample names are placeholders; never hardcode them).

## Hard rules (the hackathon rejects the build if any are broken)
- `docker compose up --build` must start the app and show the main screen with NO env vars, NO .env file and NO API keys.
- Features that need keys (real SMS) are optional adapters. Without keys they run in a clearly labelled demo mode and say "key not set". They never crash.
- Public GitHub repo, README.md, docker-compose.yml.
- All code written fresh in this repo. No starter templates. At least 300 lines of real code (we will have far more).
- The main task is done by speaking: voice scheduling and voice acknowledgement are core, each with a tap/type fallback.

## Product requirements
- Real multi-user app. Users sign up with a phone number and OTP, create a profile (name, optional photo), stay signed in across restarts, and can log out and delete their account.
- Never use hardcoded or seeded identities (no Aarav, Dad, Mum, Adv. Mehta, City Pharmacy).
- Contacts: explain, then use the Contact Picker where the browser supports it; otherwise manual entry. Match only the numbers the user selected against registered users. Show On Heed and Not on Heed separately, with native-share invites. Never expose one user's contacts to another.
- Reminder flow: sender picks a registered contact, records an original voice message, schedules a future time. Server scheduler delivers it. Recipient is notified, accepts, listens, can replay, and explicitly marks Heeded or dismisses. Both users see synchronised status and attempts.
- Rules: playback completion is not acknowledgement; only an explicit Heeded marks Heeded; one reminder has one audio file; retries create new delivery attempts, never duplicate reminders; keep earlier attempts; history playback never changes status; Heeded and Ignored are final; users can only access reminders they sent or received.
- The backend is the source of truth. IndexedDB is only an optional UI cache.

## Honesty rules
- Never claim an OTP was sent, a notification was delivered, or background delivery is guaranteed when it was not or cannot be.
- Demo mode must be unmistakable on screen. Demo accounts carry a "Demo account" badge. Keep demo and verified data distinguishable.
- Push is best-effort: handle unsupported browsers, denied permission, and failures, and show it in the UI.

## Stack
- web/: React + TypeScript + Vite + Tailwind, installable PWA.
- server/: Node + TypeScript + Express, SQLite (better-sqlite3), audio on a Docker volume, SSE for live updates, Web Push with VAPID keys generated on first start.
- One Docker image serves the API and the built web app on port 8080.
- Voice input: browser Web Speech API plus a rule-based parser. No paid APIs.

## How to work
- Plan first, wait for approval, then build one milestone at a time (SPEC.md section 14).
- Commit after each milestone with a clear message. Run tests before committing.
- Anything not in SPEC.md is out of scope. Every visible button must work.
- Before finishing a milestone, run `docker compose up --build` from a clean state and check it.
- Run the push and voice test checklist in SPEC.md (before section 16) for milestones 6 and 7. VAPID keys must persist in DATA_DIR and never regenerate if they exist.
- Voice input must be recoverable: every failure falls back to typing or tapping without losing progress (SPEC.md section 10).
- A local Docker build alone is not proof. Test two accounts on two separate browsers or devices.
- Ask before adding any dependency that needs an account or key.
