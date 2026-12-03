# Paisa: brag plan

**What it is:** a mobile-first, offline-first personal finance tracker for India (₹), installable as a PWA.
**Who it's for:** anyone in India who wants to track spending without typing every UPI payment by hand.
**What sets it apart:** bank SMS and email alerts become transactions automatically. The add sheet opens on a number pad. It works offline and keeps a phone and a laptop in sync.
**Most impressive claim:** a bank alert lands in the right account on its own ("Logged ₹349 · Swiggy → HDFC Savings").
**Visual hook:** a bank SMS that turns into a logged transaction.
**Real UI shown:** the toast after a shared SMS, the add sheet number pad, the home dashboard (scrolled), Plan → Goals, and Wealth.
**Tone:** `default`: punchy, clean, dark-first, lime accent.
**Share caption:** "Your bank already texts you about every rupee. Paisa logs it for you."

**Privacy:** every number, account and merchant is the app's built-in fictional demo data. The SMS is made up (masked a/c *1234).

## Identity
- Background `#0b0f17`, card `#121826`, accent lime `#c6f432`, income `#22c55e`, expense `#fb7185`
- Geist and Geist Mono, the app's own font files
- Logo: the lime rounded tile with ₹

## Music
120 BPM (one beat is 0.5s, one bar is 2s), F major, progression F–Am–Dm–C. Synthesized. Drums enter at the reveal (2.5s) and stop for the outro hit (17s). Whooshes on every scene cut, soft key-matched ticks on the taps, and an SMS ping at 0.5s. Everything sits on the same grid.

## Vertical cut (1080×1920) with voiceover
Same 20s timeline and the same captured UI. Captions sit at the top (y 260–540). The phone is centred below at 1.1× and ends above y≈1536, so nothing the viewer needs to read sits under the Reels/TikTok/Shorts caption bar or side buttons. Scene 5 becomes one phone: Goals (13–15s), then Wealth pushes in (15–17s).

On-screen captions (vertical): "Your bank texts you every rupee." / Paisa + "adds it from your bank SMS." / "Or log it by hand, in seconds." / "Every rupee, sorted." / "Know what to save each month." / "Phone and laptop stay in sync." / outro "Track every rupee. Offline-first."

## Voiceover script
Kokoro `af_heart` via `npx hyperframes tts`, one clip per line, each placed on its scene. "Paisa" is spelled "Pie-sah" in the TTS input so it is pronounced like पैसा. Music ducks to 0.15 under each line and comes back up in the gaps. Effects stay on their own track.

| Starts | Line |
|---|---|
| 0.05s | Every time you pay, your bank sends you a text. |
| 2.70s | Paisa reads it, and logs it for you. |
| 5.30s | Paid in cash? Tap the amount, pick a category. Done. |
| 9.25s | Then see exactly where your money went this month. |
| 13.10s | Plan your goals, and watch your net worth grow. |
| 15.55s | It even works offline. |
| 17.55s | Paisa. Install it, and start tracking. |

## Storyboard (20s, 30fps, 1920×1080)
| t | Scene | Visual | Text |
|---|---|---|---|
| 0–2.5 | Hook | A fictional bank SMS notification pops in at the centre | "Your bank texts you every rupee." |
| 2.5–5 | Reveal | The SMS shrinks and flies into the phone, becoming Paisa's real "Logged ₹349 · Swiggy → HDFC Savings" toast. A lime outline marks the toast | Logo + "Paisa" / "logs it for you." |
| 5–9 | By hand | The real add sheet slides up. Taps land on beats: 2, 5, 0, Groceries, HDFC Savings, then the sheet closes on "Logged ₹250 · Groceries" | "Or log it by hand, in seconds." |
| 9–13 | Dashboard | The real home screen scrolls past spending, net worth, daily chart, where it went and recent | "Every rupee, sorted." / "Spending, budgets, net worth, bills." |
| 13–17 | Plan + wealth | The phone moves left onto Goals and a second phone slides in with Wealth | "Plan goals. Watch net worth grow." / "Works offline. Phone and laptop stay in sync." |
| 17–20 | Outro | Lime wipe, then the ₹ tile and Paisa wordmark | "Track every rupee. Offline-first." / "Installable web app · Built for ₹" |
