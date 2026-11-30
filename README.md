# heed.

**Important things deserve to be heard.**

Heed is a voice-first reminder app for India. You speak who and when, record your message in your own voice, and it reaches the person at the right moment, like an incoming call. They listen, replay if needed, and confirm by saying **"Heeded"**. You see the proof.

---

## The problem

Every day, people need to tell someone something at a specific moment and can't be there: a lawyer telling a client which document to bring to Courtroom 5, a pharmacist letting a customer know their medicine is in stock, a son reminding his father about a 6 AM train. Today they rely on texts that get buried, calls that go unanswered, or alarms with no human voice. And nobody knows whether the message was actually heard.

Many people in India, especially older adults and people who use regional languages, find speaking and listening far easier than typing and reading.

## How it works

1. **Sign up** with your phone number and a one-time password (OTP). Without an SMS provider this is demo mode (see below).
2. **Add contacts.** People who already use Heed are marked; others can be invited through your own share sheet.
3. **Say who and when:** "Remind Dad tomorrow at 4 AM" (English or Hindi), or type it.
4. **Record your message** in your own voice.
5. **At the scheduled time**, the server delivers it. Your contact's app shows an incoming-reminder screen that rings for 45 seconds.
6. **They listen** to the original recording (speed 1x to 2x; seeking unlocks after the first full listen), then say **"Heeded"** or tap it.
7. **You see the status** live: Scheduled, Delivered, Played, Heeded, Missed, Interrupted, or Ignored, with a timeline of every attempt.

Heed is deliberately not a call or a chat. It is one-way, time-locked, and built around one outcome: the message is heard and acknowledged.

## Features (all built in this round)

- Phone-number sign-up with OTP (demo mode by default), profile name, logout, delete account
- Contacts: Contact Picker on Android Chrome, manual entry everywhere, On Heed / Not on Heed, invite via share sheet or copy (Heed never sends SMS)
- Voice scheduling: Web Speech API (en-IN, hi-IN) plus a rule-based parser for English, Hinglish and Devanagari time phrases, with editable To/When chips, a typed form, and an "In 10 seconds" shortcut
- Recording with MediaRecorder (1 s to 2 min), stored unmodified; playback at 1x, 1.25x, 1.5x, 2x
- Server-side scheduler (every second), live updates over Server-Sent Events
- Incoming screen with a 45-second ring countdown and generated ringtones (Chime, Bell, Pulse; adjustable, saved to your account)
- Voice acknowledgement ("heeded", "ok", "done", "haan", "theek hai", "ho gaya", and Devanagari) with a 1-second undo; the Heeded button always works
- Delivery attempts, Ring again, Listen from Pending, and a per-reminder timeline
- Pending split into "For me" and "Sent by me"; History per contact; Reminder Detail
- Best-effort Web Push with VAPID keys generated on first start
- Installable web app (manifest, icons, app-shell service worker)

## Quick start

**Requirements:** Docker Desktop and Google Chrome. No API keys, no `.env` file.

```bash
git clone https://github.com/suvigya168/heed.git
cd heed
docker compose up --build
```

Open <http://localhost:8080>. Data (database, audio, keys) lives in the `heed-data` Docker volume and survives restarts. `docker compose down -v` deletes it.

## How to test with two people

1. Open <http://localhost:8080> in **two Chrome profiles** (not incognito: incognito cannot receive push, and a second profile behaves like a second phone).
2. In each profile, tap **Get Started**, then sign up with a different 10-digit mobile number. With no SMS provider set, the app is in **demo OTP mode**: the code is shown on screen under "DEMO MODE: no SMS was sent" (and printed in the server log). Enter a name.
3. In each profile, open **Contacts → Add by number**, enter the other profile's number, tap **Check**, then **Save contact**. Both should appear under **On Heed**.
4. In profile A, tap **New Reminder** and say "Remind <B's saved name> in one minute to take your medicine" (or tap **Type instead**). Record a short message, review, and tap **Schedule Reminder**.
5. Keep profile B open. When the time comes, B's screen switches to the ringing incoming screen. Tap **Accept**. The message plays; seeking, Replay and Heeded stay locked until it ends.
6. After it ends, **say "Heeded"** (or tap **Heeded**). B sees "Heeded ✓ A has been told". A's History and Reminder Detail show Heeded with a timeline.
7. Optional: let a reminder ring for 45 seconds without answering. It becomes **Missed**, and A can **Ring again** from Pending or Reminder Detail (one reminder, two attempts).

Every visible button and how it was checked is listed in [docs/BUTTONS.md](docs/BUTTONS.md). The full specification is [SPEC.md](SPEC.md).

## Configuration (all optional)

The app starts and shows its main screen with none of these set.

| Variable | Purpose | If not set |
|---|---|---|
| `SMS_PROVIDER`, `SMS_API_KEY` | Reserved for a real SMS provider | Demo OTP mode (code shown on screen, except in production: see below) |
| `DEMO_OTP_ON_SCREEN` | `true` shows the demo code on screen even when `NODE_ENV=production`. `docker-compose.yml` sets it for local use | In production, the demo code is not returned by the API or shown; it is printed in the server log only |
| `VAPID_SUBJECT` | Contact (`mailto:` or `https:`) sent to push services | A placeholder `mailto:` address |
| `DATA_DIR` | Where the database, audio and keys are stored | `/data` (the `heed-data` Docker volume) |
| `PORT` | HTTP port inside the container | `8080` (docker-compose maps it to `localhost:8080`) |

**SMS.** No real SMS provider ships in this build. If `SMS_PROVIDER` or `SMS_API_KEY` is set, the app does **not** fall back to demo mode and does not pretend: it shows "SMS provider not configured", disables Get code, and creates no code. Leave both unset to use demo mode.

**Web Push keys** are generated on first start, saved to `DATA_DIR/vapid.json`, and reused on every restart. An existing file is never regenerated, so existing subscriptions keep working.

## Demo mode, honestly

- Demo OTP: the code is shown on screen with the banner "DEMO MODE: no SMS was sent" and printed in the server log. Accounts created this way carry a **Demo account** badge.
- OTPs are 6 digits from a secure random source, stored only as a salted scrypt hash, expire after 5 minutes, lock after 5 wrong tries, allow a resend after 30 seconds, and are rate limited per number and per IP.
- There are no seeded or hardcoded users. Every account is created through sign-up.

## Delivery, timing and push

- The **server** schedules everything (checked every second) and keeps working with every browser closed. Overdue reminders go out on the next start.
- **Delivered** means the recipient's incoming screen actually appeared. Sending a push is never counted as Delivered.
- The ring lasts **45 seconds from when the incoming screen appeared** (measured on the server). Unanswered, the server marks it **Missed**. A refresh mid-ring resumes the countdown; a refresh mid-playback marks the attempt **Interrupted**.
- **Web Push is best effort.** It works only on **HTTPS or localhost**. A plain-HTTP LAN address (for example `http://192.168.1.5:8080`) works for everything else but cannot receive push, and the app says so. Each attempt records the honest push result: `sent` (a push service accepted it, which does not prove it was shown), `failed` (with the reason), `none` (notifications off) or `unsupported`.
- **Heed does not promise delivery while the browser is closed.** Reminders are dependable while Heed is open. With it closed, whether a notification appears depends on the browser and phone settings. Either way the reminder waits in Heed (Pending) for the next time it is opened.

## Voice and language

- Speech recognition uses the browser's Web Speech API, **English (en-IN) or Hindi (hi-IN)**. It works in **Chrome and Edge**; Chrome's recognition is an online service, so it needs a network connection. Other browsers (such as Firefox) go straight to the typed form.
- A rule-based parser (no paid services) understands phrases such as "tomorrow at 4 AM", "today at 9:45 PM", "in 2 minutes", "Dad ko kal subah 4 baje yaad dilao", Devanagari numerals and words, and family aliases (Dad/Papa, Mum/Mummy/Maa). If no day is given and the time has passed, it uses tomorrow; the minimum lead time is 10 seconds. It never guesses silently: ambiguous names ask you to pick, and every reminder goes through a review step.
- **Every voice step has a fallback.** Unsupported browser, microphone blocked, Hindi unavailable, network error, stopping midway, or an unclear result: you get a plain message and can type or tap instead without losing what was already understood. For acknowledgement, the Heeded button always works.
- The reminder itself is never transcribed or altered. The recipient hears the original recording.

## Privacy and security

- Sessions are random tokens in an httpOnly cookie, signed with a secret generated on first start; only a hash is stored. Logout revokes the session on the server.
- Audio is reachable only by the sender and the recipient (and by the recipient only once it is due), through authenticated requests with HTTP Range support. Anyone else gets the same 404 as for a reminder that does not exist.
- Contact matching checks only the numbers you choose. Numbers that are not on Heed are kept only in your own contact list. Other users see only your display name. Hashing phone numbers would give little protection (the number space is small); the real protections are sending only selected numbers, not storing non-matches, and authentication on every call.
- Delete account removes your profile, sessions, contacts, push subscriptions, and every reminder you sent or received, including the audio files.
- Demo OTP mode exists for evaluation and should be disabled in production.

## Tests

- Server: 246 tests (Vitest + Supertest): every allowed and forbidden status transition (all 49 pairs) and guard, OTP hashing/expiry/lockout/cooldown, phone normalisation, authorisation (a third user gets 404), scheduler and restart, the ring timeout, Ring again, Listen, SSE audience, uploads and Range requests, VAPID key persistence, push status recording and 404/410 cleanup, account deletion.
- Web: 107 tests: the voice parser (more than 50 phrases, including all required ones), speech failure handling with a fake recognizer, acknowledgement words, the ring countdown, history filtering and the timeline builder.

```bash
cd server && npm ci && npm test
cd web && npm ci && npm test
```

## What is not tested

The app was built and checked in a desktop environment whose embedded browser blocks the microphone, notifications and service workers. These parts are implemented but were **not** tested end to end on real hardware:

- Real speech recognition from a microphone (English and Hindi), including saying "Heeded". Tested only with a mocked recognizer and the real "microphone blocked" path.
- Recording from a real microphone. Tested with a synthetic tone fed to the real MediaRecorder.
- Granting notification permission, push subscription in a browser, receiving a notification, and clicking it. The server side was tested with the real `web-push` library and a fake push service.
- Delivery with the browser fully closed, and on phones (Android, iOS).
- Installing the PWA and opening the app shell offline.
- The Contact Picker and the native share sheet (Android Chrome), vibration, and how the ringtones sound.

## Known limitations

- **Background delivery** depends on Web Push, which is best effort and varies by browser, phone and battery settings.
- **Phones need HTTPS** (a live link or a tunnel) for the microphone and push. `localhost` works on a computer.
- **Contacts:** the Contact Picker exists only in Android Chrome; elsewhere numbers are added by hand.
- **SMS in India:** real OTP SMS needs a provider and DLT registration, so this build uses demo OTP mode.
- **Profile photos** are not included in this round (initials are shown instead).
- **Prototype scope:** SQLite and a single container are for the hackathon, not final production architecture.

## Finale plan (not built in this round)

- **Native Android app** for dependable background delivery and a true incoming-call experience
- On-device speech recognition
- More Indian languages
- Institution accounts for clinics, courts, and small businesses
- A real SMS provider for OTP

## Architecture

```
  Sender (browser app)                          Recipient (browser app)
  speak who/when, record                        incoming screen, listen, "Heeded"
        |                                                ^
        v                                                |
  +--------------------- Heed server ---------------------+
  |  Auth (phone + OTP)  |  Contacts  |  Reminders        |
  |  Scheduler (every second)  |  Delivery attempts       |
  |  SQLite + audio files on a Docker volume              |
  |  SSE (live updates)  |  Web Push (best effort)        |
  +-------------------------------------------------------+
```

- **Frontend:** React, TypeScript, Vite, Tailwind; installable web app
- **Backend:** Node.js, TypeScript, Express, SQLite (better-sqlite3)
- **Real-time:** Server-Sent Events; Web Push via the `web-push` library
- **Voice:** browser Web Speech API plus a rule-based parser; MediaRecorder and Web Audio
- **Run:** one Docker image serves the API and the web app on port 8080

## Project structure

```
heed/
  docker-compose.yml   one service, port 8080, heed-data volume
  Dockerfile           builds web and server, runs as an unprivileged user
  SPEC.md              build specification
  design/              UI/UX design (heed-ui.png)
  docs/BUTTONS.md      every visible button and how it was checked
  server/              API, auth, scheduler, push, storage (+ tests)
  web/                 React app, service worker, icons (+ tests)
```

## Team

Team OOPS!
