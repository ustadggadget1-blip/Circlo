import type { Env } from "./auth";

interface VerifiedFlutterwavePayment {
  id: string;
  tx_ref: string;
  status: string;
  amount: number;
  currency: string;
}

const verifyFlutterwaveTransaction = async (env: Env, transactionId: string): Promise<VerifiedFlutterwavePayment | null> => {
  const secret = env.FLW_SECRET_KEY;
  if (!secret || !/^\d+$/.test(transactionId)) return null;
  let response: Response;
  try {
    response = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`, {
      headers: { Authorization: `Bearer ${secret}`, Accept: "application/json" }
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const payload = await response.json().catch(() => null) as { status?: string; data?: any } | null;
  const data = payload?.data;
  if (payload?.status !== "success" || !data) return null;
  return {
    id: String(data.id ?? ""),
    tx_ref: String(data.tx_ref ?? ""),
    status: String(data.status ?? "").toLowerCase(),
    amount: Number(data.amount),
    currency: String(data.currency ?? "").toUpperCase()
  };
};

export const creditVerifiedWalletTopup = async (env: Env, transactionId: string, expectedTxRef?: string): Promise<{ ok: boolean; alreadyProcessed?: boolean; error?: string }> => {
  const tx = await verifyFlutterwaveTransaction(env, transactionId);
  if (!tx || tx.id !== transactionId || (expectedTxRef && tx.tx_ref !== expectedTxRef) || tx.status !== "successful" || !tx.currency || !Number.isFinite(tx.amount) || tx.amount <= 0) {
    return { ok: false, error: "Flutterwave could not verify a successful payment." };
  }
  const payment = await env.DB.prepare(`SELECT id,user_id,provider_reference,purpose,amount_minor,currency,status,provider_amount_minor,provider_currency,provider_minor_unit,fx_rate
    FROM payments WHERE provider='flutterwave' AND provider_reference=?`)
    .bind(tx.tx_ref).first<any>();
  if (!payment) return { ok: false, error: "Payment reference was not found." };
  if (payment.currency !== "USD" || tx.currency !== String(payment.provider_currency || "USD").toUpperCase() || Math.round(tx.amount * (10 ** Number(payment.provider_minor_unit ?? 2))) !== Number(payment.provider_amount_minor ?? payment.amount_minor)) {
    return { ok: false, error: "Verified payment amount or currency does not match the pending wallet top-up." };
  }
  if(payment.purpose==="paid_verification"){
    if(payment.status==="successful"){
      const active=await env.DB.prepare("SELECT verified,verified_until,verified_source FROM users WHERE id=?").bind(payment.user_id).first<any>();
      return active?.verified===1&&active?.verified_source==="paid_subscription"?{ok:true,alreadyProcessed:true}:{ok:false,error:"Paid verification payment needs user-record reconciliation."};
    }
    if(payment.status!=="pending")return {ok:false,error:"This verification payment is not pending."};
    const revenueKey="flutterwave-paid-verification:"+payment.id;
    const revenueSetting=await env.DB.prepare("SELECT platform_percentage,active FROM platform_revenue_settings WHERE revenue_type='verification'").first<any>();
    const appliedPercentage=revenueSetting?(Number(revenueSetting.active)===1?Math.max(0,Math.min(100,Number(revenueSetting.platform_percentage)||0)):0):100;
    const platformCutMinor=Math.round(Number(payment.amount_minor)*appliedPercentage/100);
    await env.DB.batch([
      env.DB.prepare("UPDATE payments SET status='successful',verified_at=CURRENT_TIMESTAMP,provider_transaction_id=? WHERE id=? AND status='pending'").bind(tx.id,payment.id),
      env.DB.prepare("UPDATE users SET verified=1,verified_until=datetime('now','+365 days'),verified_source='paid_subscription',verified_granted_by=NULL,verified_grant_reason=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND changes()>0").bind(payment.user_id),
      env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) SELECT ?,?,NULL,'verification_changed','user',?,? WHERE changes()>0").bind(crypto.randomUUID(),payment.user_id,payment.user_id,JSON.stringify({verified:1,source:"paid_subscription"})),
      env.DB.prepare("INSERT INTO platform_revenue_entries(id,revenue_type,currency,gross_minor,platform_cut_minor,creator_share_minor,applied_percentage,reference_type,reference_id,idempotency_key,metadata_json) SELECT ?,'verification','USD',amount_minor,?,0,?,'payment',?,?,? FROM payments WHERE id=? AND status='successful' AND NOT EXISTS(SELECT 1 FROM platform_revenue_entries WHERE idempotency_key=?)")
       .bind(crypto.randomUUID(),platformCutMinor,appliedPercentage,payment.id,revenueKey,JSON.stringify({provider:"flutterwave",term_days:365}),payment.id,revenueKey)
    ]);
    const result=await env.DB.prepare("SELECT p.status,u.verified,u.verified_source,u.verified_until FROM payments p JOIN users u ON u.id=p.user_id WHERE p.id=?").bind(payment.id).first<any>();
    return result?.status==="successful"&&result?.verified===1&&result?.verified_source==="paid_subscription"?{ok:true}:{ok:false,error:"Paid verification payment needs reconciliation."};
  }
  if(payment.purpose!=="wallet_topup")return {ok:false,error:"Unsupported payment purpose."};
  const ledgerKey = `flutterwave-wallet-topup:${payment.id}`;
  if (payment.status === "successful") {
    const credited = await env.DB.prepare("SELECT id FROM wallet_ledger WHERE idempotency_key=?").bind(ledgerKey).first();
    return credited ? { ok: true, alreadyProcessed: true } : { ok: false, error: "Payment is marked successful but its wallet credit needs reconciliation." };
  }
  if (payment.status !== "pending") return { ok: false, error: "This payment is not pending." };

  const ledgerId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(`UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP
      WHERE user_id=? AND currency='USD' AND frozen=0
      AND EXISTS(SELECT 1 FROM payments WHERE id=? AND status='pending' AND provider_reference=? AND amount_minor=?)
      AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)`)
      .bind(payment.amount_minor, payment.user_id, payment.id, tx.tx_ref, payment.amount_minor, ledgerKey),
    env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,metadata_json)
      SELECT ?,id,user_id,'wallet_topup','credit',?,balance_minor,'USD','payment',?,?,'{"provider":"flutterwave"}'
      FROM wallets WHERE user_id=? AND currency='USD' AND changes()>0`)
      .bind(ledgerId, payment.amount_minor, payment.id, ledgerKey, payment.user_id),
    env.DB.prepare(`UPDATE payments SET status='successful',verified_at=CURRENT_TIMESTAMP,provider_transaction_id=?,wallet_ledger_id=(
      SELECT id FROM wallet_ledger WHERE idempotency_key=?)
      WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)`)
      .bind(tx.id, ledgerKey, payment.id, ledgerKey)
  ]);
  const latest = await env.DB.prepare("SELECT status,wallet_ledger_id FROM payments WHERE id=?").bind(payment.id).first<any>();
  if (latest?.status === "successful" && latest?.wallet_ledger_id) return { ok: true };
  if (latest?.status === "successful") return { ok: false, error: "Payment is marked successful but its wallet credit needs reconciliation." };
  return { ok: false, error: "Wallet credit could not be completed; the payment remains pending for retry." };
};
