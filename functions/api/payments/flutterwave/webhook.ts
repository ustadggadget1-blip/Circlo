import { json, type PagesContext } from "../../_shared/auth";
import { creditVerifiedWalletTopup } from "../../_shared/flutterwave";

const constantTimeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
};

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  const expected = env.FLW_SECRET_HASH;
  const received = request.headers.get("verif-hash") || "";
  if (!expected || !received || !constantTimeEqual(expected, received)) return json({ error: "Invalid webhook signature." }, 401);

  let payload: any;
  try { payload = await request.json(); } catch { return json({ error: "Invalid webhook payload." }, 400); }

  const data = payload?.data;
  if (payload?.event !== "charge.completed" || !data?.id) return json({ ok: true, ignored: true });
  const txRef = typeof data.tx_ref === "string" ? data.tx_ref : "";
  if (!txRef) return json({ error: "Missing transaction reference." }, 400);

  // Both wallet funding and paid verification use the same verified-charge pipeline.
  // Restrict lookup and failure transitions to the two supported purchase purposes.
  const pending = await env.DB.prepare(
    "SELECT id,purpose,status FROM payments WHERE provider='flutterwave' AND purpose IN('wallet_topup','paid_verification') AND provider_reference=?"
  ).bind(txRef).first<any>();
  if (!pending) return json({ ok: true, ignored: true });

  if (String(data.status || "").toLowerCase() === "failed") {
    await env.DB.prepare(
      "UPDATE payments SET status='failed' WHERE provider='flutterwave' AND purpose IN('wallet_topup','paid_verification') AND provider_reference=? AND status='pending'"
    ).bind(txRef).run();
    return json({ ok: true, failed: true });
  }

  const result = await creditVerifiedWalletTopup(env, String(data.id), txRef);
  if (!result.ok) return json({ error: result.error || "Payment could not be verified." }, 409);
  return json({ ok: true, purpose: pending.purpose, alreadyProcessed: !!result.alreadyProcessed });
};
