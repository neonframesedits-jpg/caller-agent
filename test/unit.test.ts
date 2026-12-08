import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { matchProduct, searchFaqs } from "../src/knowledge.js";
import { inQuietHours, resolveAlertMode } from "../src/notify.js";
import { buildSystemPrompt, buildTools, verifyWebhookSignature } from "../src/elevenlabs.js";
import { defaultSettings, type Business } from "../src/db.js";
import { chatCharge } from "../src/plans.js";
import { normalizePhone } from "../src/phone.js";

const faqs = [
  { id: 1, question: "Do you deliver to Lekki?", answer: "Yes, Lekki delivery is ₦2,500.", source: "owner" as const },
  { id: 2, question: "What time do you open?", answer: "We open 9am to 8pm, Monday to Saturday.", source: "owner" as const },
  { id: 3, question: "Can I pay on delivery?", answer: "No, payment is by transfer before dispatch.", source: "owner" as const },
];

test("searchFaqs finds the right answer for differently-worded questions", () => {
  assert.equal(searchFaqs(faqs, "abeg una dey deliver for Lekki?")[0]?.id, 1);
  assert.equal(searchFaqs(faqs, "can I pay when it is delivered")[0]?.id, 3);
  assert.equal(searchFaqs(faqs, "do you sell shawarma").length, 0);
});

test("matchProduct maps spoken items to menu items", () => {
  const products = [
    { id: 1, name: "Jollof Rice and Chicken", priceNaira: 3500, description: "", available: true },
    { id: 2, name: "Fried Rice", priceNaira: 3000, description: "", available: true },
  ];
  assert.equal(matchProduct(products, "two plates of jollof rice")?.id, 1);
  assert.equal(matchProduct(products, "fried rice")?.id, 2);
  assert.equal(matchProduct(products, "amala"), null);
  assert.equal(matchProduct(products, "jollof")?.id, 1, "one distinctive word is enough");
  assert.equal(matchProduct(products, "abeg give me 2 jollof")?.id, 1);
  assert.equal(matchProduct(products, "rice"), null, "ambiguous: ask the customer which one");
  const rice = [
    { id: 1, name: "Rice", priceNaira: 1000, description: "", available: true },
    { id: 2, name: "Rice and Beans", priceNaira: 1500, description: "", available: true },
  ];
  assert.equal(matchProduct(rice, "rice")?.id, 1, "saying a product's whole name wins the tie");
});

test("quiet hours across midnight downgrade non-urgent alerts to digest", () => {
  const s = { ...defaultSettings(), quietHours: { enabled: true, start: "22:00", end: "07:00" } };
  const lagos11pm = new Date("2026-10-28T22:00:00Z"); // 23:00 in Lagos (UTC+1)
  const lagosNoon = new Date("2026-10-28T11:00:00Z");
  assert.equal(inQuietHours(s, lagos11pm), true);
  assert.equal(inQuietHours(s, lagosNoon), false);
  assert.equal(resolveAlertMode(s, "normal", lagos11pm), "digest");
  assert.equal(resolveAlertMode(s, "urgent", lagos11pm), "ring");
  assert.equal(resolveAlertMode(s, "normal", lagosNoon), "notify");
});

test("webhook signature verification", () => {
  const body = '{"type":"post_call_transcription"}';
  const t = 1_800_000_000;
  const sig = createHmac("sha256", "secret").update(`${t}.${body}`).digest("hex");
  assert.equal(verifyWebhookSignature(body, `t=${t},v0=${sig}`, "secret", 1800, t * 1000), true);
  assert.equal(verifyWebhookSignature(body + " ", `t=${t},v0=${sig}`, "secret", 1800, t * 1000), false);
  assert.equal(verifyWebhookSignature(body, `t=${t},v0=${sig}`, "secret", 1800, (t + 3600) * 1000), false);
  assert.equal(verifyWebhookSignature(body, undefined, "secret"), false);
});

test("agent prompt and tools reflect settings", () => {
  const b = { id: "b1", name: "Mama Tee's Kitchen", description: "", category: "", location: "Surulere", openingHours: "", deliveryInfo: "", toolSecret: "s", settings: defaultSettings() } as Business;
  const prompt = buildSystemPrompt(b);
  assert.match(prompt, /You are Ada/);
  assert.match(prompt, /within 10 minutes/);
  assert.match(prompt, /Location: Surulere/);
  assert.match(prompt, /owner_callback/);
  assert.deepEqual(buildTools(b).map((t) => t.name), ["get_business_info", "escalate_to_owner", "place_order"]);
  b.settings.takeOrders = false;
  assert.deepEqual(buildTools(b).map((t) => t.name), ["get_business_info", "escalate_to_owner"]);
});

test("chat charges: plan chats first, then the wallet; expired plans pay for every chat", () => {
  const b = { plan: "starter", planExpiresAt: "2099-01-01T00:00:00Z" } as Business;
  assert.deepEqual(chatCharge(b, 50), { chargeNaira: 0, includedLeftAfter: 9 });
  assert.deepEqual(chatCharge(b, 59), { chargeNaira: 0, includedLeftAfter: 0 });
  assert.deepEqual(chatCharge(b, 60), { chargeNaira: 150, includedLeftAfter: 0 });
  const expired = { ...b, planExpiresAt: "2000-01-01T00:00:00Z" };
  assert.equal(chatCharge(expired, 0).chargeNaira, 150);
});

test("Nigerian phone numbers are normalised", () => {
  for (const n of ["08031234567", "8031234567", "2348031234567", "+234 803 123 4567", "0803-123-4567"]) assert.equal(normalizePhone(n), "+2348031234567");
  assert.equal(normalizePhone("+447700900123"), "+447700900123");
  assert.equal(normalizePhone("12345"), null);
});

test("tool fields filled by ElevenLabs set only dynamic_variable (ElevenLabs rejects a description alongside it)", () => {
  const b = { id: "b1", name: "Shop", description: "", category: "", location: "", openingHours: "", deliveryInfo: "", toolSecret: "s", settings: defaultSettings() } as Business;
  for (const tool of buildTools(b)) {
    const props = (tool.api_schema.request_body_schema as { properties: Record<string, Record<string, unknown>> }).properties;
    for (const [name, field] of Object.entries(props)) {
      const set = ["description", "dynamic_variable", "is_system_provided", "constant_value", "is_omitted"].filter((k) => k in field);
      assert.equal(set.length, 1, `${tool.name}.${name} sets ${set.join(", ")}`);
    }
  }
});

test("storage check: data must sit inside the Railway Volume", async () => {
  const { storageStatus } = await import("../src/storage.js");
  assert.equal(storageStatus("data/pickam.db", { detected: false, volumeMountPath: "" }).persistent, true, "local development is fine");
  assert.match(storageStatus("data/pickam.db", { detected: true, volumeMountPath: "" }).problem!, /No Railway Volume/);
  assert.match(storageStatus("/app/data/pickam.db", { detected: true, volumeMountPath: "/data" }).problem!, /outside the Volume/);
  assert.equal(storageStatus("/data/pickam.db", { detected: true, volumeMountPath: "/data" }).persistent, true);
  assert.equal(storageStatus("/data/pickam.db", { detected: true, volumeMountPath: "/data/" }).persistent, true);
  assert.equal(storageStatus("/database/pickam.db", { detected: true, volumeMountPath: "/data" }).persistent, false, "a folder that merely starts with the same letters doesn't count");
});
