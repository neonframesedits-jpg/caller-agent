# Pickam on WhatsApp

## The shared line (start here: one number for every business)

Pickam is **text-first**. Customers chat or send voice notes on WhatsApp, and Ada replies in text. **One WhatsApp number serves every business.** Each business gets its own link and QR code, which opens WhatsApp with its code already typed, e.g. *"Hi Mama Tee's Kitchen (MTK42) 👋"*. Ada reads the code and answers as that business. If a customer messages without a code, Ada asks which business they want.

**One-time setup:**
1. On **Railway → Variables**, add `SHARED_WHATSAPP_NUMBER` = your WhatsApp number (e.g. `+2349138233190`). Railway restarts.
2. In the Railway logs you should see **"Shared WhatsApp agent ready"**. Pickam creates the agent **"Pickam WhatsApp (all businesses)"** in your ElevenLabs account, and a demo kitchen (code `DEMO`).
3. In **ElevenLabs → WhatsApp**, click your number:
   - set **Agent** to **Pickam WhatsApp (all businesses)**
   - turn **Enable messaging** on
   - turn **Enable audio message response** off (replies stay as text, which is cheaper)
4. In **Meta WhatsApp Manager → Call settings**, leave calling **off**.
5. Test: open your landing page and tap **"Chat with Ada on WhatsApp"**. It opens a chat with code `DEMO`, and Ada answers as the demo kitchen.

**How businesses get live:** they sign up at `/app` and finish the setup. Their link and QR code are ready immediately on **More → Your WhatsApp line**. There's nothing for you to do per business.

**Good to know:**
- **Billing is per customer chat** (one conversation, however many messages).
- Meta gives about **1,000 free replies a month per number**. Because the line is shared, those 1,000 are shared too. After that, Meta charges a few naira per reply; reports for Nigeria say about ₦14. The plans are priced to stay profitable even then.
- A busy business can later get **its own number** (Twilio or SIM). Assign it on `/admin` the way described below. A business with its own number stops using the shared line.

---

## Own line per business (optional, for later)

Customers reach Ada on WhatsApp: **chat, voice note or WhatsApp call**. That's free for them on data, with no airtime and no call forwarding. Each business gets its own **WhatsApp order line**, a number where Ada answers.

## How a business gets live

1. The owner signs up at `/app` and finishes the 3-step setup. Pickam asks for a WhatsApp line automatically, and you get an email (`ADMIN_EMAIL`).
2. You open **`/admin`** (log in with your `ADMIN_KEY`). The business is listed under **Waiting for a WhatsApp line**, with the agent name to use.
3. **Twilio → Phone Numbers → Buy a number**: pick one with SMS and Voice (US numbers are about $1.15/month). Don't register it for WhatsApp inside Twilio.
4. **ElevenLabs → WhatsApp → Import account**: log in with Facebook, choose your Meta Business portfolio, and add the Twilio number.
   - The WhatsApp verification code arrives in Twilio under **Monitor → Logs → Messaging**.
   - If you chose a voice call instead, look under **Monitor → Logs → Calls**.
5. In ElevenLabs, **assign the agent** shown on the admin page (e.g. `Pickam - Kemi's Closet`) to that WhatsApp number.
6. In **Meta WhatsApp Manager → Phone numbers → your number → Call settings**, turn **calling on**.
7. Back on `/admin`, paste the number and click **Assign line**. The owner is notified, and their app shows the number, a share link and a QR code.

## Good to know

- **Customers call the business:** ✅ works with US and Nigerian numbers.
- **Ada calls customers back:** ❌ Meta blocks business-started WhatsApp calls for US (and likely Nigerian) numbers. Instead, the owner taps **Reply on WhatsApp** on the callback, and their answer opens in WhatsApp, ready to send. The answer is also saved so Ada knows it next time.
- **Meta pricing:** roughly the first 1,000 customer replies per number each month are free, then a few naira per message. Add a payment method in WhatsApp Manager.
- **Meta business verification:** without it, Meta may limit how many numbers one portfolio can hold. Verify with your CAC documents when you have them.
- Owners can switch to phone-call forwarding in **Settings → How customers reach Ada** (needs a Nigerian voice number; see `LAUNCH.md`).
