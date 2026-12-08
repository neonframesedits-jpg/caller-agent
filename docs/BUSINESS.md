# Pickam: name, pricing and plan

## The name: **Pickam**

From the Pidgin *"Abeg, pick am!"*, what every Nigerian shouts when a phone is ringing and nobody is answering. Pickam is the one that picks it for you.

- Every Nigerian gets it instantly, and it sounds friendly, not "techy".
- It's short, easy to spell and works as a verb: *"Just pickam your line."*
- **Tagline ideas:** *"We pick am when you no fit pick."* · *"Your phone, always answered."* · *"Never miss a customer again."*
- The AI voice itself has a persona name the owner chooses (default **Ada**), so customers hear *"Hello, this is Ada from Mama Tee's Kitchen"*.

**Alternatives if Pickam is taken:**
- **Padi** / **CallPadi**: *padi* means a trusted friend ("my padi").
- **Oya**: "let's go, quick quick".
- **Hello Ada**: the persona as the brand.
- **Alo**: how many Nigerians actually say "hello" on the phone.

**Availability:** a quick web search found no existing product called "Pickam". The closest names were *Pickmeup* (ride-hailing) and *Pakam* (recycling). That is not a clearance. Before spending money on the brand:
1. Run a CAC business name search and register the name.
2. Run a trademark search at the Nigerian Trademarks Registry (class 9 for software, class 38 for telecoms, class 42 for SaaS).
3. Secure the domains (`pickam.ng`, `pickam.com.ng`, `pickam.app`) and the Instagram, TikTok and X handles.

## Voice calls: what they would cost (calls are paused for now)

Rates as of October 2026, at about ₦1,380 per US dollar (parallel market):

| Cost | Rate | ≈ ₦ per minute |
|---|---|---|
| ElevenLabs Agents (voice + speech recognition + hosting) | ~$0.08/min on paid plans | ₦110 |
| LLM (small fast model, e.g. GPT-4o-mini or Gemini Flash) | ~$0.001–0.01/min | ₦2–14 |
| Nigerian SIP inbound (Africa's Talking) | ₦3–15/min | ₦10 |
| **Total variable cost** | | **≈ ₦130/min** |

Fixed cost per business is roughly **₦6,000/month**: a phone number (about ₦5,000 + VAT on Africa's Talking) plus SMS alerts.

An average customer call is 1.5–2.5 minutes, so **one answered call costs us about ₦200–330**.

> ⚠️ Our costs are in dollars but we charge in naira. If the naira weakens, margins shrink, so review prices every quarter, and the terms of service must allow it.

## Pricing (text-first, per customer chat)

Pickam answers WhatsApp **chats and voice notes** in text. Calls are dropped for now. Billing is per **customer chat**: one conversation, however many messages it takes.

| Plan | Price / month | Chats included | Extra chats | For |
|---|---|---|---|---|
| **Free trial** | ₦0 (14 days) | 15 | n/a | Everyone, to try it |
| **Pay-as-you-go** | ₦1,000 | 0 | ₦150 each from wallet | Seasonal or occasional sellers |
| **Mini** | **₦3,000** (₦100/day) | 20 | ₦150 | Just starting out |
| **Starter** | **₦7,500** (₦250/day) | 60 | ₦150 | Home kitchens, Instagram vendors |
| **Business** ⭐ | **₦15,000** (₦500/day) | 120 | ₦130 | Shops, salons, pharmacies, restaurants |
| **Pro** | **₦35,000** | 300 | ₦120 | Busy restaurants, clinics, schools |

The **Founding 100** offer (first month half price) still applies, and is built into checkout.

### What a chat costs us

| Cost | Per chat (about 5 replies) |
|---|---|
| Meta WhatsApp replies | ₦0 within the ~1,000 free a month on the shared number; up to ~₦70 after that (reported ₦14/reply for Nigeria, unconfirmed) |
| ElevenLabs (AI text replies, voice-note transcription) | A few naira. Check your ElevenLabs usage page after the first week |
| Phone number | ₦0 extra: one shared number for everyone |

**Worst case, about ₦80 per chat.** Every plan charges ₦117 or more per included chat, so the margin stays above about 30% even if Meta bills every reply. While usage is inside Meta's free 1,000, the margin is close to 90%.

**Keep costs down:**
- Ada is told to answer in **short messages** (fewer replies means a lower Meta bill).
- **Audio replies are off**, since text is cheaper than voice.
- After the first week, check real costs on ElevenLabs' usage page and in WhatsApp Manager's billing, then adjust prices in `src/plans.ts`.

## Who to sell to first

1. **Instagram, TikTok and WhatsApp vendors** (food, fashion, hair, skincare), who have the most calls and no staff. Show a demo video: call the demo line and order fake jollof from "Ada".
2. **Home kitchens and caterers.** The owner is cooking and can't touch the phone with oily hands.
3. **Phone and laptop shops** (Computer Village, Ikeja) for price and availability questions all day.
4. **Pharmacies, clinics and salons** for opening hours, availability and booking.
5. **Real-estate agents** who get dozens of "is it still available?" calls.

**Growth ideas:**
- A public demo number.
- Referrals: give a free month, get a free month.
- Partnerships with market associations, POS agents and dispatch companies.
- Pidgin-first marketing on TikTok and Instagram.

## What's built

- **Phone-number login** with SMS codes, plus a 3-step signup: business details, menu and common questions, then the Pickam number.
- **Billing:** monthly plans and a pay-as-you-go wallet through Paystack. Minutes are metered per call. When plan minutes and wallet both run out, Ada switches to message-only and the owner is alerted.
- **Missed-callback chasing:** once the promised callback time passes, the owner gets a loud alert, and the customer gets an apology SMS.
- **WhatsApp alerts**, with SMS as backup.
- **Automatic number setup** from a pool of numbers, with the call-forwarding codes shown to the owner.
- **Ada calls the customer back** with the owner's answer.
- **Paystack payment link by SMS** after an order. The money settles straight to the owner's bank account, and the owner is alerted when it's paid.
- **Teach Ada on WhatsApp:** swipe-reply to an alert, send "#12 answer", send "sold out jollof", or send any text or voice note.
- **Daily WhatsApp summary** at the time the owner chooses.

## Later

- **Yoruba, Igbo and Hausa** voices and understanding.
- **Dispatch integration** (Kwik, Gokada, local riders) so a confirmed order books a rider automatically.
- **Outbound calls** for order-ready and delivery-on-the-way updates, and appointment reminders.
- **Multi-staff accounts** and multi-branch businesses.
- **Owner's own voice**, cloned with their consent.
- **Compliance:** the Nigeria Data Protection Act 2023 requires telling callers that an AI assistant answers and the call may be recorded. The default greeting already says "virtual assistant". Still needed: a privacy policy and data retention limits.
