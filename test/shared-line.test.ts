// One shared WhatsApp number for every business: links carry a code, one agent answers as the right business.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { config } from "../src/config.js";
import * as db from "../src/db.js";
import { buildSharedAgentConfig, ensureDemoBusiness, ensureSharedAgent, findBusinesses, sharedToolSecret } from "../src/shared-line.js";
import { callsTo, client, emailsTo, settle, signElevenLabs, startTestServer, stopTestServer } from "./helpers.js";

let server: Server;
let base: string;
let mama: db.Business;
let chuks: db.Business;

before(async () => {
  ({ server, base } = await startTestServer());
  config.sharedWhatsappNumber = "0913 823 3190";
  ensureDemoBusiness();
});
after(() => {
  config.sharedWhatsappNumber = "";
  stopTestServer(server);
});

const shared = (path: string, body: unknown, secret = sharedToolSecret()) =>
  client(base).req(`/tools/shared/${path}`, "POST", body, { "x-tool-secret": secret });

async function signUp(email: string, name: string) {
  const c = client(base);
  await c.req("/auth/code", "POST", { email });
  const code = emailsTo(email).at(-1)!.subject.match(/\d{6}/)![0];
  c.setToken((await c.req("/auth/verify", "POST", { email, code })).body.token);
  await c.req("/api/business", "PUT", { profile: { name, location: "Lagos" } });
  const done = await c.req("/api/onboarding/complete", "POST");
  assert.equal(done.status, 200);
  return c;
}

test("each business gets a link to the shared number with its own code, live straight away", async () => {
  const c = await signUp("tee@example.com", "Mama Tee's Kitchen Surulere");
  const me = (await c.req("/api/business")).body;
  assert.equal(me.whatsapp.shared, true);
  assert.equal(me.whatsapp.number, "+2349138233190");
  assert.match(me.whatsapp.code, /^MTK\d{2}$/);
  assert.equal(me.whatsapp.link, `https://wa.me/2349138233190?text=${encodeURIComponent(`Hi Mama Tee's Kitchen Surulere (${me.whatsapp.code}) 👋`)}`);
  assert.equal(me.whatsapp.requested, false, "no waiting: the shared line is ready");
  assert.equal(callsTo(/api\.brevo\.com/).filter((x) => /waiting for a WhatsApp line/.test(x.body.textContent ?? "")).length, 0, "staff aren't asked for a line");
  mama = db.getBusiness(me.business.id)!;
  await c.req("/api/products", "POST", { name: "Jollof rice and chicken", priceNaira: 3500 });

  const c2 = await signUp("chuks@example.com", "Chuks Gadgets");
  chuks = db.getBusiness((await c2.req("/api/business")).body.business.id)!;
  await c2.req("/api/products", "POST", { name: "iPhone 13 UK used", priceNaira: 520000 });
  assert.notEqual(chuks.shareCode, mama.shareCode);

  const svg = await fetch(`${base}/api/whatsapp/qr.svg?token=${mama.ownerToken}`);
  assert.equal(svg.status, 200);
});

test("finding the business: code in the first message, or the name", () => {
  assert.equal(findBusinesses(`Hi Mama Tee's Kitchen Surulere (${mama.shareCode}) 👋`)[0].id, mama.id);
  assert.equal(findBusinesses(`hi ${mama.shareCode!.toLowerCase()}`)[0].id, mama.id, "codes are case-insensitive");
  assert.equal(findBusinesses("I want to buy from chuks gadgets")[0].id, chuks.id);
  assert.equal(findBusinesses("DEMO")[0].shareCode, "DEMO");
  assert.equal(findBusinesses("hello").length, 0);
});

test("shared tools answer as the right business and keep businesses apart", async () => {
  assert.equal((await shared("find-business", { query: "hi" }, "wrong")).status, 401);
  const found = (await shared("find-business", { query: `Hi (${chuks.shareCode})`, conversation_id: "wa_conv_1", caller_phone: "+2348011112222" })).body;
  assert.equal(found.found, true);
  assert.equal(found.business_name, "Chuks Gadgets");
  assert.equal(found.business_code, chuks.shareCode);

  const notFound = (await shared("find-business", { query: "good morning" })).body;
  assert.equal(notFound.found, false);
  assert.match(notFound.guidance, /Ask the customer for the business name/);

  const info = (await shared("business-info", { business_code: chuks.shareCode, question: "price of iphone 13?" })).body;
  assert.equal(info.business, "Chuks Gadgets");
  assert.deepEqual(info.menu.map((m: any) => m.name), ["iPhone 13 UK used"], "only this business's menu");

  const bad = (await shared("business-info", { business_code: "NOPE1", question: "?" })).body;
  assert.equal(bad.ok, false);

  const order = (await shared("order", { business_code: mama.shareCode, customer_name: "Bola", items: [{ name: "jollof", quantity: 2 }], delivery_address: "Yaba", conversation_id: "wa_conv_2", caller_phone: "+2348033333333" })).body;
  assert.equal(order.ok, true);
  assert.equal(order.total, "₦7,000");
  assert.equal(db.listOrders(mama.id).length, 1);
  assert.equal(db.listOrders(chuks.id).length, 0);

  const esc = (await shared("escalate", { business_code: mama.shareCode, question: "Can you do ₦3,000 for two?", summary: "", urgency: "normal", conversation_id: "wa_conv_2" })).body;
  assert.match(esc.say_to_caller, /reply on WhatsApp/);
  await settle();
  assert.match(emailsTo("tee@example.com").at(-1)!.textContent, /Reply to them on WhatsApp/);
});

test("post-conversation webhook from the shared agent is filed under the right business and billed as one chat", async () => {
  const sharedAgent = await ensureSharedAgent();
  assert.ok(sharedAgent);
  const body = JSON.stringify({
    type: "post_call_transcription",
    data: { agent_id: sharedAgent, conversation_id: "wa_conv_2", transcript: [{ role: "user", message: "jollof?", time_in_call_secs: 0 }], metadata: { call_duration_secs: 600 }, analysis: { transcript_summary: "Bola ordered jollof." } },
  });
  const res = await client(base).req("/webhooks/elevenlabs/post-call", "POST", body, { "elevenlabs-signature": signElevenLabs(body) });
  assert.equal(res.status, 200);
  const calls = db.listCalls(mama.id) as any[];
  assert.equal(calls.length, 1);
  assert.equal(calls[0].customer_phone, "+2348033333333", "customer number comes from the tool calls");
  assert.equal(db.listCalls(chuks.id).length, 0);
  assert.equal(db.chatsUsedSince(mama.id, mama.periodStart), 1);
});

test("shared agent: four tools, text chat prompt, every field valid for ElevenLabs", () => {
  const cfg = buildSharedAgentConfig();
  const tools = cfg.conversation_config.agent.prompt.tools;
  assert.deepEqual(tools.map((t) => t.name), ["find_business", "get_business_info", "escalate_to_owner", "place_order"]);
  for (const t of tools) {
    assert.match(t.api_schema.url, /\/tools\/shared\//);
    for (const [name, field] of Object.entries(t.api_schema.request_body_schema.properties as Record<string, Record<string, unknown>>)) {
      const set = ["description", "dynamic_variable", "is_system_provided", "constant_value", "is_omitted"].filter((k) => k in field);
      assert.equal(set.length, 1, `${t.name}.${name}`);
    }
  }
  assert.match(cfg.conversation_config.agent.prompt.prompt, /WhatsApp text chat/);
});

test("demo kitchen and admin/public info", async () => {
  const pub = (await client(base).req("/public-config")).body;
  assert.equal(pub.whatsappDemoLink, `https://wa.me/2349138233190?text=${encodeURIComponent("Hi Mama Tee's Kitchen (DEMO) 👋")}`);
  const overview = (await client(base).req("/admin/overview", "GET", undefined, { "x-admin-key": "admin" })).body;
  assert.equal(overview.shared.number, "+2349138233190");
  assert.equal(overview.shared.agentName, "Pickam WhatsApp (all businesses)");
  assert.ok(!overview.businesses.some((b: any) => b.shareCode === "DEMO"), "the demo isn't listed as a customer");
});
