import { getAuthUser, json, rateLimit, type PagesContext } from "../../_shared/auth";
import { creditVerifiedWalletTopup } from "../../_shared/flutterwave";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to verify this payment." }, 401);
  if (!(await rateLimit(request, env, "wallet_topup_verify", 20))) return json({ error: "Too many payment verification attempts. Try again shortly." }, 429);
  const url = new URL(request.url);
  const transactionId = url.searchParams.get("transaction_id") || "";
  const txRef = url.searchParams.get("tx_ref") || "";
  if (!/^\d+$/.test(transactionId) || !txRef) return json({ error: "Missing payment reference." }, 400);
  const owned = await env.DB.prepare("SELECT id,purpose FROM payments WHERE provider='flutterwave' AND purpose IN('wallet_topup','paid_verification') AND provider_reference=? AND user_id=?")
    .bind(txRef, user.id).first();
  if (!owned) return json({ error: "Payment reference not found for this account." }, 404);
  const result = await creditVerifiedWalletTopup(env, transactionId, txRef);
  if (!result.ok) return json({ error: result.error || "Payment verification failed." }, 409);
  if((owned as any).purpose==="paid_verification"){
    const verification=await env.DB.prepare("SELECT CASE WHEN verified=1 AND (verified_until IS NULL OR datetime(verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,verified_until AS verifiedUntil,verified_source AS verifiedSource FROM users WHERE id=?").bind(user.id).first();
    return json({ok:true,alreadyProcessed:!!result.alreadyProcessed,verification});
  }
  const wallet = await env.DB.prepare("SELECT currency,balance_minor FROM wallets WHERE user_id=?").bind(user.id).first();
  return json({ ok: true, alreadyProcessed: !!result.alreadyProcessed, wallet });
};
