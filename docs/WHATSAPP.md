# Pickam on WhatsApp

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
