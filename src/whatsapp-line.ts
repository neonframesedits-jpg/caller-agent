// Each business's WhatsApp order line: the number customers chat, voice-note and call, answered by Ada.
// Lines are connected to ElevenLabs by Pickam staff (Meta's sign-up runs in the ElevenLabs dashboard),
// then assigned to the business here.
import QRCode from "qrcode";
import { config } from "./config.js";
import * as db from "./db.js";
import { syncAgent } from "./elevenlabs.js";
import { alertAdmin, alertOwner } from "./notify.js";
import { normalizePhone } from "./phone.js";

/** wa.me link that opens a chat with the business, with a friendly first message filled in. */
export function whatsappLink(number: string, businessName: string): string {
  const text = `Hello ${businessName}, I'd like to order 🙂`;
  return `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

export function whatsappInfo(b: db.Business) {
  return {
    number: b.whatsappNumber,
    link: b.whatsappNumber ? whatsappLink(b.whatsappNumber, b.name || "you") : null,
    requested: !!b.whatsappRequestedAt && !b.whatsappNumber,
  };
}

export async function whatsappQrSvg(b: db.Business): Promise<string> {
  if (!b.whatsappNumber) throw new Error("No WhatsApp line yet");
  return QRCode.toString(whatsappLink(b.whatsappNumber, b.name || "you"), { type: "svg", margin: 2, color: { dark: "#052e1b", light: "#ffffff" } });
}

/** The owner asks for a WhatsApp line. Pickam staff are told. Safe to call twice. */
export async function requestWhatsAppLine(b: db.Business) {
  if (b.whatsappNumber || b.whatsappRequestedAt) return;
  db.setBusinessFields(b.id, { whatsapp_requested_at: new Date().toISOString() });
  await alertAdmin(`${b.name || "A new business"} (${b.ownerPhone || b.ownerEmail}) is waiting for a WhatsApp line.`);
}

/**
 * Pickam staff assign a WhatsApp line that's already connected in ElevenLabs.
 * Makes sure the business's agent exists, so staff can pick it for that WhatsApp number in ElevenLabs.
 */
export async function assignWhatsAppLine(b: db.Business, rawNumber: string) {
  const number = normalizePhone(rawNumber);
  if (!number) throw new Error("Enter the number in international format, e.g. +15551234567 or 0901 234 5678.");
  let agentId = b.agentId;
  if (config.elevenlabs.apiKey) {
    agentId = await syncAgent({ ...b, whatsappNumber: number });
    if (agentId !== b.agentId) db.setAgentId(b.id, agentId);
  }
  db.setBusinessFields(b.id, { whatsapp_number: number, whatsapp_requested_at: null });
  const fresh = db.getBusiness(b.id)!;
  await alertOwner(fresh, {
    kind: "setup",
    urgency: "normal",
    title: "Your WhatsApp order line is ready 🎉",
    body: `Customers can now chat, send voice notes or call ${number} on WhatsApp, and ${fresh.settings.agentName} will answer. Share your link from the Pickam app.`,
  });
  return { number, agentId, agentName: `Pickam - ${fresh.name}` };
}
