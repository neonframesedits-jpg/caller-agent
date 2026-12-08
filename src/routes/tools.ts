// Endpoints the ElevenLabs agents call *during* a conversation.
// Each business's own agent uses /tools/<businessId>/...; the shared WhatsApp agent uses /tools/shared/...
// and names the business with its share code in every call.
import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { timingSafeEqual } from "node:crypto";
import * as db from "../db.js";
import { createEscalation, createOrder, getBusiness, listFaqs, listProducts, type Business, type OrderItem } from "../db.js";
import { formatNaira, matchProduct, searchFaqs } from "../knowledge.js";
import { alertOwner } from "../notify.js";
import { usageFor } from "../plans.js";
import { canSendPaymentLinks, sendOrderPaymentLink } from "../billing.js";
import { findBusinesses, sharedToolSecret } from "../shared-line.js";

const MESSAGE_ONLY =
  "SERVICE IS IN MESSAGE-ONLY MODE. Do not answer questions or take orders. Take the customer's name and message, call escalate_to_owner, and end politely.";

export const toolsRouter = Router();
export const sharedToolsRouter = Router();

type ToolRequest = Request & { business?: Business };

const safeEqual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// ElevenLabs sends dynamic variables literally (e.g. "{{system__caller_id}}") when they are not set, as on web test calls.
const dynamicVar = z
  .string()
  .optional()
  .transform((v) => (v && !v.includes("{{") ? v : ""));

// ---- What each tool does, shared by both kinds of agent ------------------------------------

function businessInfo(b: Business, raw: unknown) {
  const { question } = z.object({ question: z.string().default("") }).parse(raw ?? {});
  if (usageFor(b).mode === "message_only") return { service_mode: "message_only", guidance: MESSAGE_ONLY };
  const products = listProducts(b.id);
  const matches = searchFaqs(listFaqs(b.id), question);
  return {
    business: b.name,
    answers: matches.map((m) => (m.question ? { question: m.question, answer: m.answer } : { owner_note: m.answer })),
    menu: products.map((p) => ({
      name: p.name,
      price: formatNaira(p.priceNaira),
      available_today: p.available,
      ...(p.description ? { description: p.description } : {}),
    })),
    opening_hours: b.openingHours || undefined,
    delivery: b.deliveryInfo || undefined,
    location: b.location || undefined,
    payment_instructions: b.settings.paymentInstructions || undefined,
    rules_from_owner: b.settings.extraRules || undefined,
    guidance:
      matches.length === 0
        ? "No saved answer matches this question. If the menu and details above do not answer it, call escalate_to_owner. Do not guess."
        : "Answer using only the information above.",
  };
}

const escalateBody = z.object({
  question: z.string().min(1),
  summary: z.string().default(""),
  customer_name: z.string().default(""),
  callback_phone: z.string().default(""),
  urgency: z.enum(["low", "normal", "urgent"]).catch("normal"),
  caller_phone: dynamicVar,
  conversation_id: dynamicVar,
});

function escalate(b: Business, raw: unknown) {
  const body = escalateBody.parse(raw ?? {});
  const customerPhone = body.callback_phone || body.caller_phone;
  const onWhatsApp = b.settings.channel === "whatsapp";
  const esc = createEscalation(
    b.id,
    {
      conversation_id: body.conversation_id || null,
      customer_name: body.customer_name,
      customer_phone: customerPhone,
      question: body.question,
      summary: body.summary,
      urgency: body.urgency,
    },
    b.settings.callbackMinutes,
  );
  void alertOwner(
    b,
    {
      kind: "escalation",
      urgency: body.urgency,
      title: `${body.customer_name || "A customer"} needs you${customerPhone ? ` (${customerPhone})` : ""}`,
      body: `#${esc.id}: ${body.question}${body.summary ? `\nContext: ${body.summary}` : ""}\n${
        onWhatsApp
          ? `Reply to them on WhatsApp within ${b.settings.callbackMinutes} min (open the Pickam app and tap Reply on WhatsApp).`
          : `Call back within ${b.settings.callbackMinutes} min, or reply to this message with the answer and ${b.settings.agentName} will call them.`
      }`,
      refId: esc.id,
    },
    { escalationId: esc.id },
  );
  return {
    ok: true,
    say_to_caller: onWhatsApp
      ? `The owner has been notified and will reply on WhatsApp within ${b.settings.callbackMinutes} minutes.`
      : `The owner has been notified and will call back within ${b.settings.callbackMinutes} minutes${customerPhone ? "" : ". Ask the caller for the best number to reach them"}.`,
  };
}

const orderBody = z.object({
  customer_name: z.string().default(""),
  items: z.array(z.object({ name: z.string(), quantity: z.coerce.number().int().positive() })).min(1),
  delivery_address: z.string().default(""),
  notes: z.string().default(""),
  caller_phone: dynamicVar,
  conversation_id: dynamicVar,
});

async function order(b: Business, raw: unknown) {
  if (!b.settings.takeOrders) return { ok: false, say_to_caller: "This business doesn't take orders here. Call escalate_to_owner so the owner can follow up." };
  if (usageFor(b).mode === "message_only") return { ok: false, service_mode: "message_only", guidance: MESSAGE_ONLY };
  const body = orderBody.parse(raw ?? {});
  const products = listProducts(b.id);
  const items: OrderItem[] = [];
  const problems: string[] = [];
  for (const item of body.items) {
    const product = matchProduct(products, item.name);
    if (!product) problems.push(`"${item.name}" is not on the menu`);
    else if (!product.available) problems.push(`${product.name} is not available today`);
    else items.push({ name: product.name, quantity: item.quantity, unitPriceNaira: product.priceNaira });
  }
  if (problems.length) return { ok: false, problems, say_to_caller: `Tell the customer: ${problems.join("; ")}. Offer something else from the menu.` };

  const created = createOrder(b.id, {
    conversationId: body.conversation_id || null,
    customerName: body.customer_name,
    customerPhone: body.caller_phone,
    items,
    deliveryAddress: body.delivery_address,
    notes: body.notes,
  });
  const lines = items.map((i) => `${i.quantity} x ${i.name}`).join(", ");
  void alertOwner(b, {
    kind: "order",
    urgency: "normal",
    title: `New order #${created.id} - ${formatNaira(created.totalNaira)}`,
    body: `${body.customer_name} ${body.caller_phone}: ${lines}. Deliver to: ${body.delivery_address}${body.notes ? `. Notes: ${body.notes}` : ""}`,
    refId: created.id,
  });
  let payment: string;
  if (canSendPaymentLinks(b) && b.settings.channel === "whatsapp") {
    // On WhatsApp the link goes straight into the chat, so wait for it.
    try {
      const link = await sendOrderPaymentLink(b, created, body.caller_phone, { sms: false });
      payment = `Send the customer this payment link in the chat (card, transfer or USSD): ${link}. The owner is told as soon as it is paid.`;
    } catch (err) {
      console.error("[order] payment link failed", err);
      payment = b.settings.paymentInstructions || "The owner will confirm payment details shortly.";
    }
  } else if (canSendPaymentLinks(b) && body.caller_phone) {
    // Sent in the background so the caller isn't kept waiting on Paystack.
    void sendOrderPaymentLink(b, created, body.caller_phone).catch((err) => console.error("[order] payment link failed", err));
    payment = `A payment link for ${formatNaira(created.totalNaira)} is being sent by SMS to the number they are calling from. They can pay by card, transfer or USSD, and the owner is told as soon as it is paid.`;
  } else {
    payment = b.settings.paymentInstructions || "The owner will confirm payment details shortly.";
  }
  return {
    ok: true,
    order_number: created.id,
    total: formatNaira(created.totalNaira),
    items: lines,
    payment,
    note: b.deliveryInfo ? `Delivery info: ${b.deliveryInfo}` : undefined,
  };
}

// ---- Per-business agents --------------------------------------------------------------------

toolsRouter.use("/:businessId", (req: ToolRequest, res: Response, next: NextFunction) => {
  const business = getBusiness(String(req.params.businessId));
  const secret = req.header("x-tool-secret") ?? "";
  if (!business || !safeEqual(secret, business.toolSecret)) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  req.business = business;
  next();
});

toolsRouter.post("/:businessId/business-info", (req: ToolRequest, res) => res.json(businessInfo(req.business!, req.body)));
toolsRouter.post("/:businessId/escalate", (req: ToolRequest, res) => res.json(escalate(req.business!, req.body)));
toolsRouter.post("/:businessId/order", async (req: ToolRequest, res) => res.json(await order(req.business!, req.body)));

// ---- Shared WhatsApp line: one agent for every business ---------------------------------------

sharedToolsRouter.use((req, res, next) => {
  if (!safeEqual(req.header("x-tool-secret") ?? "", sharedToolSecret())) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
});

/** Find which business the customer wants, from the code in their first message or the name they give. */
sharedToolsRouter.post("/find-business", (req, res) => {
  const { query, conversation_id, caller_phone } = z
    .object({ query: z.string().default(""), conversation_id: dynamicVar, caller_phone: dynamicVar })
    .parse(req.body ?? {});
  const found = findBusinesses(query);
  if (found.length === 1) {
    const b = found[0];
    if (conversation_id) db.linkConversation(conversation_id, b.id, caller_phone);
    res.json({
      found: true,
      business_code: b.shareCode,
      business_name: b.name,
      what_they_sell: b.category || undefined,
      location: b.location || undefined,
      your_name_for_this_business: b.settings.agentName,
      greeting: `Hello, thank you for messaging ${b.name}! I'm ${b.settings.agentName}. How can I help you today?`,
      guidance: `You are now ${b.settings.agentName}, the assistant for ${b.name}. Pass business_code "${b.shareCode}" to every other tool.`,
    });
    return;
  }
  res.json({
    found: false,
    possible_matches: found.slice(0, 3).map((b) => ({ business_code: b.shareCode, business_name: b.name, location: b.location || undefined })),
    guidance: found.length
      ? "Ask the customer which of these businesses they mean, then call find_business again with its code."
      : "No business matched. Ask the customer for the business name (or the code in their link) and try again.",
  });
});

const withBusiness = (handler: (b: Business, body: unknown) => unknown) => async (req: Request, res: Response) => {
  const { business_code, conversation_id, caller_phone } = z
    .object({ business_code: z.string().default(""), conversation_id: dynamicVar, caller_phone: dynamicVar })
    .parse(req.body ?? {});
  const b = business_code ? db.getBusinessByShareCode(business_code) : null;
  if (!b) {
    res.json({ ok: false, error: "Unknown business_code. Call find_business first and use the code it returns." });
    return;
  }
  if (conversation_id) db.linkConversation(conversation_id, b.id, caller_phone);
  res.json(await handler(b, req.body));
};

sharedToolsRouter.post("/business-info", withBusiness(businessInfo));
sharedToolsRouter.post("/escalate", withBusiness(escalate));
sharedToolsRouter.post("/order", withBusiness(order));
