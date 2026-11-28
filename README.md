# heed.

**Important things deserve to be heard.**

Heed is a voice-first reminder app for India. You speak who and when, record your message in your own voice, and it reaches the person at the right moment, like an incoming call. They listen, replay if needed, and confirm by saying **"Heeded"**. You see the proof.

---

## The problem

Every day, people need to tell someone something at a specific moment and can't be there: a lawyer telling a client which document to bring to Courtroom 5, a pharmacist letting a customer know their medicine is in stock, a son reminding his father about a 6 AM train. Today they rely on texts that get buried, calls that go unanswered, or alarms with no human voice. And nobody knows whether the message was actually heard.

Many people in India, especially older adults and people who use regional languages, find speaking and listening far easier than typing and reading.

## How it works

1. **Sign up** with your phone number and a one-time password (OTP).
2. **Your contacts appear.** People who already use Heed are marked; others can be invited.
3. **Say who and when:** "Remind Dad tomorrow at 4 AM" (English or Hindi).
4. **Record your message** in your own voice.
5. **At the scheduled time**, your contact's phone shows an incoming-reminder screen.
6. **They listen** to the original recording (adjustable speed, replayable), then say **"Heeded"** or tap to confirm.
7. **You see the status:** Scheduled, Delivered, Played, Heeded, Missed, Interrupted, or Ignored, with a full timeline.

Heed is deliberately not a call or a chat. It is one-way, time-locked, and built around one outcome: the message is heard and acknowledged.

## Features

- Phone-number sign-up with OTP
- Contact list with Heed users marked and an invite option for others
- Voice-driven reminder creation (speech recognition plus a rule-based parser for English and Hindi time phrases)
- Voice recording and original-audio playback at 1x, 1.25x, 1.5x, and 2x
- Incoming-reminder screen with a ring countdown
- Voice acknowledgement ("Heeded") with a tap fallback; acknowledgement unlocks only after the first complete listen
- Delivery attempts, Retry ("Ring again"), and a per-reminder timeline
- Pending screen split by role: "For me" and "Sent by me"
- Installable on a phone from Chrome ("Add to Home screen")

## Quick start

**Requirements:** Docker Desktop and Google Chrome. No API keys, no `.env` file.

```bash
git clone https://github.com/<your-username>/heed.git
cd heed
docker compose up --build
```

### Try a two-person demo

1. Open Heed in a normal Chrome window and in an Incognito window (these act as two phones).
2. Sign up in each with a different phone number. Without an SMS provider configured, the app runs in **demo OTP mode**: the code is shown on screen and printed in the server log.
3. Add the other number as a contact in each window.
4. In window 1, tap the mic and say: "Remind <name> in one minute to take your medicine." Then record your message.
5. In window 2, the incoming-reminder screen appears at the scheduled time. Accept, listen to the end, and say "Heeded".
6. Back in window 1, open the reminder to see the timeline.

For real phones, use an HTTPS address (the live link or a tunnel). Browsers allow the microphone only on HTTPS or localhost.

## Configuration (all optional)

The app starts and shows its main screen with none of these set.

| Variable | Purpose | If not set |
|---|---|---|
| `SMS_PROVIDER`, `SMS_API_KEY` | Send real OTP SMS through a provider | Demo OTP mode (code shown on screen) |
| `PORT` | HTTP port | `8080` |
| `DATA_DIR` | Where the database and audio are stored | `/data` (a Docker volume) |
| `VAPID_SUBJECT` | Contact (`mailto:` or `https:`) sent to push services | A placeholder `mailto:` address |

Features that need a key show a "key not set" message instead of failing. Web Push keys are generated automatically on first start, saved to `DATA_DIR/vapid.json`, and reused on every restart (they are never regenerated, so existing subscriptions keep working).

## Tech stack

- **Frontend:** React, TypeScript, Tailwind, built as an installable web app
- **Backend:** Node.js, TypeScript, Express
- **Database:** SQLite (single file, stored on a Docker volume)
- **Audio storage:** files on the server volume, served only through authenticated endpoints
- **Real-time updates:** Server-Sent Events while the app is open; best-effort Web Push on HTTPS
- **Voice input:** browser Web Speech API plus a rule-based parser (no paid services)
- **Recording and playback:** MediaRecorder and HTML audio
- **Run:** Docker Compose, one command

## Architecture

```
  Sender (browser app)                          Recipient (browser app)
  speak who/when, record                        incoming screen, listen, "Heeded"
        |                                                ^
        v                                                |
  +--------------------- Heed server ---------------------+
  |  Auth (phone + OTP)  |  Contacts  |  Reminders        |
  |  Scheduler (due reminders)  |  Delivery attempts      |
  |  SQLite + audio files on a Docker volume              |
  |  SSE (live updates)  |  Web Push (best effort)        |
  +-------------------------------------------------------+
```

## Reminder lifecycle

`Scheduled -> Delivered -> Played -> Heeded`

Other outcomes: `Missed` (no answer in 45 s), `Ignored` (declined), `Interrupted` (left playback early). Each delivery attempt is tracked separately. Retry reuses the original reminder and audio and records a new attempt. Nothing is ever marked Heeded automatically, and acknowledgement unlocks only after the first complete listen of the current attempt.

## Voice and language

- Speech recognition uses the browser's Web Speech API (English and Hindi selectable).
- A rule-based parser extracts the person and time from phrases such as "tomorrow at 4 AM" or "in 10 minutes".
- Every voice step has a tap or type fallback.
- The reminder itself is never transcribed or altered. The original recording is what the recipient hears.

## Privacy and security

- OTPs are stored hashed and expire quickly.
- Audio is reachable only by the sender and recipient through authenticated requests. There are no public URLs.
- Contact matching compares phone numbers against registered users; unmatched numbers are not stored.
- Demo OTP mode exists for evaluation only and should be disabled in production.

## Known limitations

- **Background delivery.** Reminders are delivered reliably while the app is open. When the browser is closed, delivery depends on Web Push, which is best-effort and varies by phone and battery settings. A native Android app is the planned fix.
- **Push needs HTTPS or localhost.** Opening Heed on a plain-HTTP LAN address (for example `http://192.168.1.5:8080`) works, but that browser cannot receive push notifications; the app says so. Incognito windows usually cannot receive push either. A push "sent" only means the push service accepted it; it is never counted as Delivered.
- **Browser support.** Voice input needs Chrome or Edge, and Chrome's recognition uses an online service.
- **Contacts.** Phone contacts can be picked on Android Chrome where supported; otherwise numbers are added manually.
- **SMS in India.** Real OTP and invite SMS require provider setup and DLT registration, so the prototype defaults to demo OTP mode.
- **Prototype scope.** Not hardened for production.

## What it depends on

| Dependency | Used for | If it becomes costly or stops working |
|---|---|---|
| Browser Web Speech API | Voice commands and acknowledgement | Tap and typed input already work; on-device Whisper is the planned replacement |
| MediaRecorder and Web Audio | Recording and playback | Core to the product; supported in all current Chrome versions |
| SMS provider (optional) | Real OTP and invites | Demo OTP mode; swap providers via env vars |
| Web Push (optional) | Alerts when the app is closed | In-app pending screen; native Android app |

## Roadmap

- Native Android app for dependable background delivery
- On-device speech recognition
- More Indian languages
- Institution accounts for clinics, courts, and small businesses
- SMS and share-link fallback for people who have not installed Heed

## Project structure

```
heed/
  docker-compose.yml
  Dockerfile
  design/            UI/UX design
  server/            API, auth, scheduler, storage
  web/               React app
  README.md
```

## Team
Team OOPS!
