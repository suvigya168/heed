# Heed: every visible button, and how it was checked

Every button on every screen does something real; there are no "coming soon" buttons.
Checked on a clean `docker compose up --build`, in the Claude desktop app's built-in
Chromium browser, with test accounts created through the demo OTP flow.

How each row was checked:

- **Clicked**: pressed in the browser and the result confirmed (screen or server state).
- **Clicked (sweep)**: pressed by a script that records where each button navigates.
- **Mocked**: pressed, but with a stand-in for hardware this browser blocks (microphone or speech recognition).
- **Real device only**: needs a microphone, a phone, or browser features this embedded browser blocks.

| Screen | Button | What it does | Checked |
|---|---|---|---|
| Get Started | Get Started | Opens Set up Heed | Clicked |
| Set up Heed | Back | Previous screen | Clicked |
| Set up Heed | Microphone row | Asks for the microphone; shows Allowed / Blocked + how-to | Clicked (blocked path) · allow path: Real device only |
| Set up Heed | Notifications row | Asks for notification permission; on plain HTTP says push needs HTTPS | Clicked (blocked path, LAN HTTP text) · allow path: Real device only |
| Set up Heed | Sound row | Unlocks audio and plays one ring | Clicked |
| Set up Heed | Continue | Phone number (signed out) or Home | Clicked |
| Phone | Back · Get code | Back to setup · requests a demo code | Clicked |
| OTP | Back · Verify · Resend / Request a new code | Change number · checks the code · new code after 30 s | Clicked |
| Profile | Continue | Saves the name, opens Home | Clicked |
| Home | Contacts icon · Settings icon · profile row | Contacts · Settings · Settings | Clicked (sweep) |
| Home | New Reminder | New Reminder, listening at once | Clicked (sweep) |
| Home | Turn on notifications · ✕ on the banner | Push on (from the tap) · hides the banner for this session | ✕: Clicked · Turn on: Real device only (notifications blocked here) |
| Home | Upcoming "See all" | History | Clicked (sweep) |
| Home | Contacts "See all" · contact row · Find people card | Contacts · that contact's History · Contacts | Clicked |
| Home | "Try again" links on load errors | Reload that section | Clicked (server stopped) |
| Bottom bar | Home · mic · Pending | Home · New Reminder (listening) · Pending | Clicked (sweep) |
| Contacts | Back · Choose · Add by number | Home · Contact Picker · manual add | Back/Add: Clicked · Choose: Real device only (Android Chrome) |
| Contacts | Invite · bin · Remove · ✕ | Share sheet or copy · ask to remove · remove · keep | Clicked (copy path) · share sheet: Real device only |
| Contacts | Picker review: rows · Save · Cancel | Tick numbers · save chosen · discard | Real device only (needs the Contact Picker) |
| Add by number | Back · Check · Save contact | Contacts · exact lookup · save | Clicked |
| New Reminder | Back · English/हिंदी · mic | Previous step · voice language · listen / stop | Clicked · voice: Mocked (fake recognizer) and real failure path |
| New Reminder | Try again · Use English · Type instead | Retry voice · switch language · show the form | Clicked (real denied path) · Use English: Mocked |
| New Reminder | Pencil on To / When · contact chips · Add someone to contacts | Edit · choose · Contacts | Clicked |
| New Reminder | Type instead / Hide form · In 10 seconds · Next | Form · relative 10 s · step 2 | Clicked |
| New Reminder | Record / Stop · Re-record · Discard · Next | Recorder (step 2) | Clicked with a synthetic tone · real microphone: Real device only |
| New Reminder | Play / Replay / speed chips · Edit details · Schedule Reminder · Change the time | Preview · step 1 · create · fix a passed time | Clicked |
| Scheduled | Done · New reminder | History · start again | Clicked |
| Incoming (ringing) | Accept · Not now · Sound is off · tap to turn on | Playback · Ignored · start the ringtone | Accept/Not now: Clicked · sound button: not shown here (sound already allowed) |
| Incoming (playback) | Leave · Play/Pause · Replay · speed chips · Heeded · Not now | Interrupt and go to Pending · player · acknowledge · Ignored | Clicked |
| Incoming (playback) | Say "Heeded" mic · EN/हि · Undo · End session | Voice ack · ack language · cancel within 1 s · Interrupted | Mic/Undo: Mocked · End session: unit/integration tests only (needs a playback failure) |
| Incoming result | Done · Open Pending | Home · Pending | Clicked |
| Notification link | Open Pending · Home | (on "This reminder has already ended") | Clicked |
| Pending | For me / Sent by me tabs · title | Switch list · Reminder Detail | Clicked |
| Pending | Listen · Heeded · Listen/Hide (Played) · Open · Ring again | New recipient attempt · acknowledge · history playback · incoming · new attempt | Clicked |
| History | Back · All/Sent/Received · card · Play/Hide · New Reminder (empty) | Home · filter · Detail · history playback (no status change) · New Reminder | Clicked |
| Contact History | Back · New reminder (prefilled) · tabs · card · Play | as above, for one contact | Clicked |
| Reminder Detail | Back · Play/Hide player · Ring again · Timeline/Attempts/Details tabs | Previous · playback (no status change) · new attempt · switch view | Clicked |
| Reminder Detail (error) | Try again · Open History | Reload · History | Open History: Clicked · Try again: Clicked (server stopped) |
| Settings | Back · Save name · Ringtone row · Log out · Delete account · Delete permanently · Cancel | Previous · save the name · Ringtone · sign out · open the delete dialog · delete the account and its data · close the dialog | Clicked (Delete permanently on a throwaway account in milestone 2) |
| Settings | Notifications Turn on / Turn off | Push on/off for this browser | Real device only (notifications blocked here) |
| Settings | Audio test page · Delivery test page | Testing tools | Clicked (sweep) |
| Ringtone | Back · Chime/Bell/Pulse · sliders · Play preview · Reset · Save | Preview each change · save to account | Clicked (sound itself not heard by the tester) |
| Audio test page | Record/Stop · Re-record · Discard · Upload · Listen · Close player | Test tools | Clicked with a synthetic tone |
| Delivery test page | Mark shown · Accept · Not now · Leave · Heeded · Listen · Ring again | Raw server actions | Clicked |
| Offline banner | (no buttons) | Says offline / can't reach Heed | Fired the `offline` event and stopped the server |
| Server-unreachable gate | Try again | Re-checks the account | Clicked in an earlier milestone |

Not testable in this environment (listed above as **Real device only**): real microphone recording and speech,
notification permission "allow", push subscription and notification clicks, the Contact Picker, the native
share sheet, vibration, PWA installation and offline app-shell loading (this embedded browser does not
register service workers).
