# Connect the store phone (MacroDroid)

Every call and text to the store's Android phone then shows up as a lead in the POS (Online Orders), and staff can text customers from the store's own number with one click. It's free, using MacroDroid's free tier (up to 5 macros; this setup uses 4).

**What doesn't become a lead:** suppliers, employees, branches, and numbers marked "Not a lead". Short codes and telco messages (8080, GLOBE, …) are skipped too. A customer who texts **STOP** gets no more promo texts, but their calls still come in.

## Before you start

1. Run migration `00122_leads_sources.sql` in the Supabase SQL editor.
2. In the POS, go to **Settings → Store phone**.
   - Press **Make the phone key** (admin only).
   - Copy the key; it's shown once.
   - Copy the link shown there too (`https://app.sydconstruct.com/api/phone/events`).
3. On the store phone:
   - Install **MacroDroid** (by ArloSoft) from the Play Store.
   - Open it and allow the permissions it asks for: Phone, Call log, SMS.
4. Android **Settings → Apps → MacroDroid → Battery → Unrestricted**. Without this, the phone stops sending events when it sleeps.

## Macro 1: incoming calls

1. **Add Macro.** Trigger: **Call / SMS → Call Incoming** → Any number.
2. Action: **Connectivity → HTTP Request**:
   - Method **POST**
   - URL: the link from Settings
   - **Headers:** add `x-syd-phone-secret` = *your phone key*
   - **Query parameters:**
     - `type` = `call`
     - `number` = `{call_number}`. Insert it with the magic text button, choosing "Incoming call number".
3. Name it "SYD calls" and save.

## Macro 2: missed calls

Same as Macro 1, except:
- the trigger is **Call Missed**;
- `type` = `missed_call`.

A missed call moves that lead to the top of today's follow-ups.

## Macro 3: incoming texts

1. Trigger: **Call / SMS → SMS Received** → Any number, any content.
2. Action: **HTTP Request** as above, with these query parameters:
   - `type` = `sms`
   - `number` = `{sms_number}`
   - `body` = `{sms_message}`

Use query parameters, not a typed JSON body, so quotes or emojis in a message don't break anything.

## Macro 4: send texts from the POS

1. Make two **global variables** (MacroDroid menu → Variables), both type **String**: `phone` and `msg`.
2. Trigger: **Connectivity → Webhook (URL)**.
   - Identifier: `syd-send`.
   - MacroDroid shows the full link (`https://trigger.macrodroid.com/…/syd-send`). Copy it.
3. Action: **Call / SMS → Send SMS**.
   - To: `{v=phone}`
   - Message: `{v=msg}`
   - Pick the SIM with the unlimited-text promo.
4. In the POS, go to **Settings → Store phone → 2. Send texts**. Paste the webhook link and press Save.

The POS opens that link with `?phone=09…&msg=…`, which fills the two variables, and the phone sends the text.

> Some Play Store builds of MacroDroid limit SMS features because of Google's SMS rules. If **Send SMS** or **SMS Received** is missing, install MacroDroid from its official website (macrodroid.com) instead. Even without sending, the POS still works: when the phone can't send, it shows a QR code. Scan it with the store phone's camera and the text opens, ready to send.

## Test it

1. From another phone, call the store number. Within a few seconds the POS bell rings: "New Lead — Call from 09…".
2. Text the store number, for example "Magkano po ang semento?". It appears in that lead's timeline.
3. Open the lead and press **Text**, then **Send from store phone**. The other phone receives it from the store's number.
4. **Settings → Store phone** shows "Last call/text … ago" when events are arriving.

## Privacy

- Call and text logs are kept for 180 days.
- Only signed-in staff can see them.
- Promo texts always end with "Reply STOP", and STOP is honoured automatically.
