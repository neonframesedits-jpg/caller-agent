// Subscription plans, billed per customer chat, and the rules for when the AI may answer in full.
// See docs/BUSINESS.md for the pricing maths.
import type { Business } from "./db.js";
import { chatsUsedSince } from "./db.js";

export interface Plan {
  id: string;
  name: string;
  priceNaira: number;
  /** Customer conversations included each 30 days. */
  includedChats: number;
  /** Charged from the wallet per chat once included chats are used up. */
  overagePerChatNaira: number;
  purchasable: boolean;
}

export const PLAN_DAYS = 30;

// Priced so each chat stays profitable even if Meta bills every reply (about ₦14 each, ~5 replies a chat).
export const PLANS: Record<string, Plan> = {
  trial: { id: "trial", name: "Free trial", priceNaira: 0, includedChats: 15, overagePerChatNaira: 150, purchasable: false },
  payg: { id: "payg", name: "Pay-as-you-go", priceNaira: 1_000, includedChats: 0, overagePerChatNaira: 150, purchasable: true },
  mini: { id: "mini", name: "Mini", priceNaira: 3_000, includedChats: 20, overagePerChatNaira: 150, purchasable: true },
  starter: { id: "starter", name: "Starter", priceNaira: 7_500, includedChats: 60, overagePerChatNaira: 150, purchasable: true },
  business: { id: "business", name: "Business", priceNaira: 15_000, includedChats: 120, overagePerChatNaira: 130, purchasable: true },
  pro: { id: "pro", name: "Pro", priceNaira: 35_000, includedChats: 300, overagePerChatNaira: 120, purchasable: true },
};

export const planFor = (id: string) => PLANS[id] ?? PLANS.trial;

/** First month at half price for the first FOUNDING_SLOTS businesses to buy a plan. */
export const FOUNDING_DISCOUNT_PERCENT = 50;

/** "full" = answers and takes orders; "message_only" = only takes a message for the owner. */
export type ServiceMode = "full" | "message_only";

export interface Usage {
  plan: Plan;
  active: boolean;
  expiresAt: string;
  chatsUsed: number;
  chatsLeft: number;
  walletNaira: number;
  /** Extra chats the wallet can still pay for. */
  walletChats: number;
  mode: ServiceMode;
  reason: string | null;
}

export function usageFor(b: Business, now = new Date()): Usage {
  const plan = planFor(b.plan);
  const active = new Date(b.planExpiresAt) > now;
  const chatsUsed = chatsUsedSince(b.id, b.periodStart);
  const chatsLeft = active ? Math.max(0, plan.includedChats - chatsUsed) : 0;
  const walletChats = Math.max(0, Math.floor(b.walletNaira / plan.overagePerChatNaira));
  let reason: string | null = null;
  if (!active) reason = b.plan === "trial" ? "Your free trial has ended." : "Your plan has expired.";
  else if (chatsLeft === 0 && walletChats === 0) reason = "Your chats for this month are used up and your wallet is empty.";
  return {
    plan,
    active,
    expiresAt: b.planExpiresAt,
    chatsUsed,
    chatsLeft,
    walletNaira: b.walletNaira,
    walletChats,
    mode: reason ? "message_only" : "full",
    reason,
  };
}

/**
 * What one finished chat costs the wallet: nothing while the plan still has chats left,
 * otherwise the plan's per-chat rate (always the rate once the plan has expired).
 */
export function chatCharge(b: Business, chatsUsedBefore: number, now = new Date()) {
  const plan = planFor(b.plan);
  const active = new Date(b.planExpiresAt) > now;
  const included = active && chatsUsedBefore < plan.includedChats;
  return { chargeNaira: included ? 0 : plan.overagePerChatNaira, includedLeftAfter: active ? Math.max(0, plan.includedChats - chatsUsedBefore - 1) : 0 };
}
