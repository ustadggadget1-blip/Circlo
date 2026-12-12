import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
import { creditVerifiedWalletTopup } from "../../_shared/flutterwave";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to verify this payment." }, 401);
  const url = new URL(request.url);
  const transactionId = url.searchParams.get("transaction_id") || "";
  const txRef = url.searchParams.get("tx_ref") || "";
  if (!/^\d+$/.test(transactionId) || !txRef) return json({ error: "Missing payment reference." }, 400);
  const owned = await env.DB.prepare("SELECT id FROM payments WHERE provider='flutterwave' AND purpose='wallet_topup' AND provider_reference=? AND user_id=?")
    .bind(txRef, user.id).first();
  if (!owned) return json({ error: "Payment reference not found for this account." }, 404);
  const result = await creditVerifiedWalletTopup(env, transactionId);
  if (!result.ok) return json({ error: result.error || "Payment verification failed." }, 409);
  const wallet = await env.DB.prepare("SELECT currency,balance_minor FROM wallets WHERE user_id=?").bind(user.id).first();
  return json({ ok: true, alreadyProcessed: !!result.alreadyProcessed, wallet });
};
