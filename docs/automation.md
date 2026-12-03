# Auto-adding transactions from bank SMS and email

A web app can't read your SMS or inbox itself, so alerts have to be handed to Paisa. There are three ways, from no setup to fully automatic.

| Way | Works in local mode | Automatic | Setup |
| --- | --- | --- | --- |
| **Share** a bank SMS to the installed app (Android) | Yes | One tap per SMS | Install Paisa to the home screen |
| **Paste bank SMS** in the add sheet | Yes | No (fills the form) | None |
| **Webhook**: phone automation or Gmail script posts each alert | No, needs Supabase | Yes | Below |

All three use the same parser (`src/lib/ingest/parse.ts`) and builder (`src/lib/ingest/build.ts`):

- **Account**: matched by the last digits in the alert ("A/c XX1234", "card ending 5566") against each account's *Last digits* (Wealth → account → Edit). With no match, it goes to your main bank account (or credit card, for card spends) and is tagged `check-account`.
- **Category**: the one you used last time for the same payee, otherwise a guess from the merchant name (Swiggy → Food & Delivery, Uber → Transport…), otherwise *Misc*.
- **ATM withdrawals** become a transfer from the bank account into Cash.
- **Duplicates**: the SMS and the email for one payment get the same id (from the UPI reference number, or the exact date and time), so the second one is ignored.
- **Ignored**: OTPs, collect requests, failed or declined payments, due-date reminders and statements, offers, and credit card bill "payment received" messages (log the bill payment from the bank side instead).

## Webhook setup (fully automatic)

Requirements: Supabase connected (see the README), migrations through `0003` applied, and `SUPABASE_SECRET_KEY` set on the server (Vercel → Settings → Environment Variables). The secret key is only used by `/api/ingest` and never reaches the browser.

1. In Paisa: **Settings → Auto-add from bank SMS & email → Create link**. Copy the webhook URL and the token. The token is shown once. Revoke it from the same card.
2. Point one of the automations below at it.

The endpoint accepts `POST /api/ingest` with `Authorization: Bearer <token>` (or `?token=<token>` for tools that can't set headers, although the token then ends up in logs). The body is either JSON (`{"text": "...", "source": "sms" | "email", "received_at": "<ISO>"}`; `message`, `body`, `content` and `msg` also work as the field name) or plain text. It answers `200` with `{"status": "added" | "duplicate" | "ignored", ...}`. `401` means a bad token.

Try it:

```bash
curl -X POST https://YOUR-APP/api/ingest \
  -H "Authorization: Bearer psa_..." -H "Content-Type: application/json" \
  -d '{"text":"Sent Rs.250.00 From HDFC Bank A/C *1234 To SWIGGY On 01/12/26 Ref 633512345678"}'
```

### Android (SMS)

Use any app that forwards SMS to a webhook, for example *SMS to URL Forwarder* (open source), MacroDroid or Tasker:

- Trigger: SMS received from your bank's sender IDs (e.g. `HDFCBK`, `SBIINB`, `ICICIB`, `AXISBK`, `KOTAKB`).
- Action: HTTP POST to the webhook URL, header `Authorization: Bearer <token>`, content type `application/json`, body `{"text": "<message body>"}`.
- Exclude the app from battery optimisation, or Android will stop it in the background.

### iPhone (SMS)

Shortcuts → Automation → **+** → **Message**. Set *Sender* to your bank and choose **Run Immediately**. Add the action **Get Contents of URL**:

- URL: the webhook URL. Method: `POST`.
- Headers: `Authorization` = `Bearer <token>`.
- Request Body: JSON, key `text` = *Shortcut Input → Content*.

Make one automation per bank sender.

### Gmail (email alerts)

1. Make a Gmail filter matching your banks' alert addresses (e.g. `from:(alerts@hdfcbank.net OR cbssbi.cas@alerts.sbi.co.in)`) that applies the label `paisa`.
2. Go to <https://script.google.com>, create a project and paste this in, filling in your URL and token:

```js
const PAISA_URL = "https://YOUR-APP/api/ingest";
const PAISA_TOKEN = "psa_...";

// Sends every new email under the "paisa" label to Paisa. Safe to re-run: Paisa drops duplicates.
function forwardBankAlerts() {
  const props = PropertiesService.getScriptProperties();
  const since = Number(props.getProperty("since") || Date.now() - 24 * 3600 * 1000);
  let newest = since;
  for (const thread of GmailApp.search("label:paisa newer_than:2d")) {
    for (const msg of thread.getMessages()) {
      const at = msg.getDate().getTime();
      if (at <= since) continue;
      const res = UrlFetchApp.fetch(PAISA_URL, {
        method: "post",
        contentType: "application/json",
        headers: { Authorization: "Bearer " + PAISA_TOKEN },
        payload: JSON.stringify({
          text: msg.getSubject() + "\n" + msg.getPlainBody().slice(0, 4000),
          source: "email",
          received_at: msg.getDate().toISOString(),
        }),
        muteHttpExceptions: true,
      });
      if (res.getResponseCode() >= 500) throw new Error(res.getContentText()); // retried on the next run
      newest = Math.max(newest, at);
    }
  }
  props.setProperty("since", String(newest));
}
```

3. Run it once to grant access, then add a trigger: *Triggers → Add Trigger → forwardBankAlerts → Time-driven → Every 5 minutes*.

## When an alert isn't picked up

The endpoint's reply says why (`"ignored", "reason": "no amount found"`). Bank formats vary, so add the message (with your digits changed) as a case in `tests/ingest-parse.test.ts` and adjust `src/lib/ingest/parse.ts` until it passes.
