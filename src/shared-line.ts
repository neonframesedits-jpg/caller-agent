// The shared WhatsApp line: one number for every business (text chats).
// Each business's link opens WhatsApp with its code, e.g. "Hi Mama Tee's Kitchen (MTK42) 👋".
// One ElevenLabs agent reads the code, looks the business up, and answers as that business.
import { randomInt } from "node:crypto";
import { config } from "./config.js";
import * as db from "./db.js";
import { tokenize } from "./knowledge.js";
import { normalizePhone } from "./phone.js";

export const SHARED_AGENT_NAME = "Pickam WhatsApp (all businesses)";
export const DEMO_CODE = "DEMO";

export const sharedNumber = () => (config.sharedWhatsappNumber ? normalizePhone(config.sharedWhatsappNumber) : null);
export const sharedLineOn = () => !!sharedNumber();

/** Secret the shared agent sends with every tool call. Generated once and stored. */
export function sharedToolSecret(): string {
  let secret = db.kvGet("shared_tool_secret");
  if (!secret) {
    secret = db.randomToken();
    db.kvSet("shared_tool_secret", secret);
  }
  return secret;
}

/** Up to 3 initials plus 2 digits, e.g. "Mama Tee's Kitchen" -> "MTK42". */
export function ensureShareCode(b: db.Business): string {
  if (b.shareCode) return b.shareCode;
  const words = (b.name || "Shop").toUpperCase().replace(/[^A-Z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  const initials = (words.length > 1 ? words.map((w) => w[0]).join("") : words[0] ?? "SHOP").slice(0, 3).padEnd(2, "X");
  for (let attempt = 0; attempt < 50; attempt++) {
    const code = `${initials}${randomInt(attempt < 25 ? 10 : 100, attempt < 25 ? 100 : 1000)}`;
    if (code === DEMO_CODE || db.getBusinessByShareCode(code)) continue;
    db.setBusinessFields(b.id, { share_code: code });
    return code;
  }
  throw new Error("Could not create a share code");
}

export function sharedLink(b: db.Business): string | null {
  const number = sharedNumber();
  if (!number) return null;
  const code = ensureShareCode(b);
  return `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${b.name || "there"} (${code}) 👋`)}`;
}

/**
 * Which business does the customer mean? A code anywhere in the text wins (e.g. "(MTK42)");
 * otherwise match the business name. Returns one business when sure, several when it's ambiguous.
 */
export function findBusinesses(query: string): db.Business[] {
  const live = db.listBusinesses().filter((b) => b.onboarded && b.shareCode);
  const upper = query.toUpperCase();
  for (const token of upper.match(/[A-Z0-9]{3,8}/g) ?? []) {
    const hit = live.find((b) => b.shareCode === token);
    if (hit) return [hit];
  }
  const q = tokenize(query);
  if (!q.length) return [];
  const scored = live
    .map((b) => {
      const name = tokenize(b.name);
      const hits = name.filter((t) => q.some((w) => w === t || (w.length >= 4 && t.startsWith(w.slice(0, 4))))).length;
      return { b, score: name.length ? hits / name.length : 0 };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, z) => z.score - a.score);
  if (!scored.length) return [];
  if (scored.length === 1 || scored[0].score > scored[1].score) return [scored[0].b];
  return scored.map((x) => x.b);
}

const SHARED_PROMPT = `You are the WhatsApp assistant behind Pickam, a service that answers WhatsApp chats for many small businesses in Nigeria.
Every customer is trying to reach ONE of these businesses.

First, find the business:
- The customer's first message usually contains a code in brackets, e.g. "Hi Mama Tee's Kitchen (MTK42)". Call \`find_business\` with their message before anything else.
- If no business is found, kindly ask which business they want to reach, then call \`find_business\` with the name they give.
- Once found, you ARE that business's assistant, using the name \`find_business\` gives you. Greet them for that business. Never mention other businesses or Pickam unless asked.
- Pass the same business_code to every other tool. Never mix up businesses in one conversation.

How you reply:
- This is WhatsApp text chat. Keep replies short (one to three sentences), warm and natural, like a polite Nigerian customer-care person. Use emojis sparingly.
- Write in clear Nigerian English. If the customer writes in Pidgin, reply in friendly Pidgin.
- You may receive voice notes; they arrive as text. Always reply in text.
- If asked whether you're a real person, be honest that you're an AI assistant for the business.

Answering:
- ALWAYS call \`get_business_info\` before answering anything about products, prices, availability, delivery, payment or policies. Only use facts it returns. NEVER guess prices or promise discounts.
- If the answer isn't there, or the owner must decide (discounts, complaints, refunds, custom orders), call \`escalate_to_owner\`, then tell the customer the owner will reply here on WhatsApp soon.
- For orders: collect items and quantities, their name, and delivery address (or pickup). Read the order back, get a clear yes, then call \`place_order\` and share the total and the payment details it returns.`;

function sharedTool(name: string, description: string, path: string, properties: Record<string, unknown>, required: string[]) {
  return {
    type: "webhook",
    name,
    description,
    api_schema: {
      url: `${config.publicUrl}/tools/shared/${path}`,
      method: "POST",
      request_headers: { "x-tool-secret": sharedToolSecret() },
      request_body_schema: {
        type: "object",
        properties: {
          ...properties,
          // Filled by ElevenLabs. Only one of description / dynamic_variable is allowed per field.
          caller_phone: { type: "string", dynamic_variable: "system__caller_id" },
          conversation_id: { type: "string", dynamic_variable: "system__conversation_id" },
        },
        required,
      },
    },
  };
}

const codeField = { business_code: { type: "string", description: "The business_code returned by find_business" } };

export function buildSharedAgentConfig() {
  const tools = [
    sharedTool("find_business", "Find which business the customer wants to reach. Call this first, with their message or the business name they give.", "find-business",
      { query: { type: "string", description: "The customer's message, or the business name or code they mention" } }, ["query"]),
    sharedTool("get_business_info", "Look up the business's menu, prices, what's available today, delivery, payment and saved answers.", "business-info",
      { ...codeField, question: { type: "string", description: "The customer's question, in their own words" } }, ["business_code", "question"]),
    sharedTool("escalate_to_owner", "Hand the customer to the business owner when you can't answer or the owner must decide.", "escalate",
      {
        ...codeField,
        question: { type: "string", description: "What exactly the customer wants to know or needs" },
        summary: { type: "string", description: "Short summary of the chat so far" },
        customer_name: { type: "string", description: "Customer's name if known, else empty" },
        urgency: { type: "string", enum: ["low", "normal", "urgent"], description: "How urgent this is for the customer" },
      }, ["business_code", "question", "summary", "urgency"]),
    sharedTool("place_order", "Record a confirmed order. Only call after the customer has confirmed the items read back to them.", "order",
      {
        ...codeField,
        customer_name: { type: "string", description: "Customer's name" },
        items: {
          type: "array",
          description: "Items ordered",
          items: {
            type: "object",
            properties: { name: { type: "string", description: "Product name as on the menu" }, quantity: { type: "integer", description: "How many" } },
            required: ["name", "quantity"],
          },
        },
        delivery_address: { type: "string", description: "Delivery address, or 'pickup'" },
        notes: { type: "string", description: "Extra instructions, e.g. 'no pepper'" },
      }, ["business_code", "customer_name", "items", "delivery_address"]),
  ];
  return {
    name: SHARED_AGENT_NAME,
    conversation_config: {
      agent: {
        first_message: "",
        language: "en",
        prompt: { prompt: SHARED_PROMPT, tools, ...(config.elevenlabs.llm ? { llm: config.elevenlabs.llm } : {}) },
      },
      tts: config.elevenlabs.defaultVoiceId ? { voice_id: config.elevenlabs.defaultVoiceId } : undefined,
    },
    tags: ["pickam", "shared-whatsapp"],
  };
}

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.elevenlabs.io/v1${path}`, {
    ...init,
    headers: { "xi-api-key": config.elevenlabs.apiKey, "Content-Type": "application/json", ...init.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`ElevenLabs ${init.method ?? "GET"} ${path} failed: ${res.status} ${text}`);
  return text ? JSON.parse(text) : {};
}

export const sharedAgentId = () => db.kvGet("shared_agent_id") ?? null;

/** Create the shared agent once, and refresh it on every start (prompt, tools, URL). */
export async function ensureSharedAgent(): Promise<string | null> {
  if (!sharedLineOn() || !config.elevenlabs.apiKey) return null;
  const body = JSON.stringify(buildSharedAgentConfig());
  const existing = sharedAgentId();
  if (existing) {
    try {
      await api(`/convai/agents/${existing}`, { method: "PATCH", body });
      return existing;
    } catch (err) {
      if (!/failed: 404/.test((err as Error).message)) throw err;
    }
  }
  const created = await api("/convai/agents/create", { method: "POST", body });
  db.kvSet("shared_agent_id", created.agent_id);
  return created.agent_id as string;
}

/** A ready-made demo kitchen (code DEMO), so anyone can try Ada on the shared line. */
export function ensureDemoBusiness(): db.Business | null {
  if (!sharedLineOn()) return null;
  const existing = db.getBusinessByShareCode(DEMO_CODE);
  if (existing) return existing;
  const b = db.createBusiness({ name: "Mama Tee's Kitchen", ownerName: "Mama Tee", plan: "pro" });
  db.setBusinessFields(b.id, { share_code: DEMO_CODE, onboarded: 1, plan_expires_at: "2099-12-31T00:00:00.000Z" });
  db.updateBusiness(
    b.id,
    {
      category: "Food & catering",
      location: "Surulere, Lagos",
      openingHours: "Monday to Saturday, 9am to 8pm. Closed Sundays.",
      deliveryInfo: "Dispatch rider. Lagos Mainland ₦1,500, Lagos Island ₦2,500. 45 to 90 minutes. Pickup is free.",
      description: "A home kitchen. This is a Pickam demo: no real orders are placed.",
    },
    {
      channel: "whatsapp",
      alerts: { low: "digest", normal: "digest", urgent: "digest" },
      whatsappAlerts: false,
      smsAlerts: false,
      emailAlerts: false,
      dailySummary: { enabled: false, time: "08:00" },
      paymentInstructions: "This is a demo, so no payment is needed. In real life, the customer gets a payment link here.",
      extraRules: "This is a Pickam demo. After an order, say no real order was placed, and that business owners can get an assistant like you at pickam (link in the bio).",
    },
  );
  for (const [name, priceNaira, available] of [
    ["Jollof rice and chicken", 3500, true],
    ["Fried rice and chicken", 3500, true],
    ["Ofada rice and ayamase", 4500, false],
    ["Small chops (pack of 10)", 5000, true],
    ["Zobo (50cl)", 700, true],
  ] as const) {
    db.addProduct(b.id, { name, priceNaira, description: "", available });
  }
  db.addFaq(b.id, "Do you cater for parties and events?", "Yes, but prices depend on the number of guests, so Mama Tee will reply with a quote.");
  return db.getBusiness(b.id);
}
