// WhatsApp mode: owners get a WhatsApp order line set up by Pickam staff from the admin page.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { config } from "../src/config.js";
import * as db from "../src/db.js";
import { buildSystemPrompt } from "../src/elevenlabs.js";
import { callsTo, client, emailsTo, settle, startTestServer, stopTestServer } from "./helpers.js";

let server: Server;
let base: string;
const owner = () => client(base);

before(async () => {
  ({ server, base } = await startTestServer());
  config.adminEmail = "boss@pickam.ng";
});
after(() => stopTestServer(server));

async function signUp(email: string) {
  const c = owner();
  await c.req("/auth/code", "POST", { email });
  const code = emailsTo(email).at(-1)!.subject.match(/\d{6}/)![0];
  c.setToken((await c.req("/auth/verify", "POST", { email, code })).body.token);
  return c;
}

test("WhatsApp is the default: finishing setup requests a line, no phone number needed", async () => {
  const c = await signUp("kemi@example.com");
  const me = (await c.req("/api/business")).body;
  assert.equal(me.business.settings.channel, "whatsapp");
  assert.deepEqual(me.whatsapp, { number: null, link: null, requested: false, shared: false, code: null });

  await c.req("/api/business", "PUT", { profile: { name: "Kemi's Closet" } });
  const done = await c.req("/api/onboarding/complete", "POST");
  assert.equal(done.status, 200);
  assert.equal(done.body.whatsapp.requested, true);
  assert.equal(callsTo(/elevenlabs\.io\/v1\/convai\/phone-numbers/).length, 0, "no phone line is provisioned in WhatsApp mode");
  await settle();
  assert.match(emailsTo("boss@pickam.ng").at(-1)!.textContent, /Kemi's Closet .* waiting for a WhatsApp line/);

  // Asking again doesn't spam staff.
  const before = emailsTo("boss@pickam.ng").length;
  await c.req("/api/whatsapp/request", "POST");
  assert.equal(emailsTo("boss@pickam.ng").length, before);
  assert.equal((await c.req("/api/whatsapp/qr.svg")).status, 404, "no QR before the line exists");
});

test("admin page: overview, then assigning a line notifies the owner and gives a link and QR code", async () => {
  const admin = owner();
  assert.equal((await admin.req("/admin/overview")).status, 401);
  const overview = (await admin.req("/admin/overview", "GET", undefined, { "x-admin-key": "admin" })).body;
  const kemi = overview.businesses.find((b: any) => b.name === "Kemi's Closet");
  assert.ok(kemi.whatsappRequestedAt);
  assert.equal(kemi.agentName, "Pickam - Kemi's Closet");
  assert.equal((await fetch(`${base}/admin`)).status, 200);

  assert.equal((await admin.req(`/admin/businesses/${kemi.id}/whatsapp`, "POST", { number: "123" }, { "x-admin-key": "admin" })).status, 400);
  const assigned = await admin.req(`/admin/businesses/${kemi.id}/whatsapp`, "POST", { number: "+1 (555) 123-4567" }, { "x-admin-key": "admin" });
  assert.equal(assigned.status, 200);
  assert.equal(assigned.body.number, "+15551234567");
  assert.equal(assigned.body.agentId, "agent_test", "the business's agent is created so staff can assign it in ElevenLabs");
  await settle();
  assert.match(emailsTo("kemi@example.com").at(-1)!.subject, /WhatsApp order line is ready/);

  const c = await signUp("kemi@example.com");
  const me = (await c.req("/api/business")).body;
  assert.equal(me.whatsapp.number, "+15551234567");
  assert.equal(me.whatsapp.requested, false);
  assert.match(me.whatsapp.link, /^https:\/\/wa\.me\/15551234567\?text=Hello%20Kemi's%20Closet/);
  assert.equal((await fetch(`${base}/api/whatsapp/qr.svg`)).status, 401, "QR needs the owner's token");
});

test("QR code is an SVG for the owner", async () => {
  const b = db.listBusinesses().find((x) => x.name === "Kemi's Closet")!;
  const svg = await fetch(`${base}/api/whatsapp/qr.svg?token=${b.ownerToken}`);
  assert.equal(svg.status, 200);
  assert.match(svg.headers.get("content-type")!, /image\/svg\+xml/);
  assert.match(await svg.text(), /<svg/);
});

test("on WhatsApp, Ada promises a WhatsApp reply instead of a phone callback", async () => {
  const b = db.listBusinesses().find((x) => x.name === "Kemi's Closet")!;
  assert.match(buildSystemPrompt(b), /get back to you here on WhatsApp/);
  assert.match(buildSystemPrompt(b), /chat, voice note or WhatsApp call/);
  const r = await owner().req(`/tools/${b.id}/escalate`, "POST", { question: "Do you have size 14?", summary: "", urgency: "normal", caller_phone: "+2348011112222" }, { "x-tool-secret": b.toolSecret });
  assert.match(r.body.say_to_caller, /reply on WhatsApp within 10 minutes/);

  db.updateBusiness(b.id, {}, { channel: "phone" });
  assert.match(buildSystemPrompt(db.getBusiness(b.id)!), /call you back within 10 minutes/);
});
