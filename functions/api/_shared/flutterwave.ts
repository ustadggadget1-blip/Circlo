import type { Env } from "./auth";

export interface VerifiedFlutterwavePayment {
  id: string;
  tx_ref: string;
  status: string;
  amount: number;
  currency: string;
}

export const verifyFlutterwaveTransaction = async (env: Env, transactionId: string): Promise<VerifiedFlutterwavePayment | null> => {
  const secret = env.FLW_SECRET_KEY;
  if (!secret || !/^\d+$/.test(transactionId)) return null;
  const response = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`, {
    headers: { Authorization: `Bearer ${secret}`, Accept: "application/json" }
  });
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

export const creditVerifiedWalletTopup = async (env: Env, transactionId: string): Promise<{ ok: boolean; alreadyProcessed?: boolean; error?: string }> => {
  const tx = await verifyFlutterwaveTransaction(env, transactionId);
  if (!tx || tx.status !== "successful" || tx.currency !== "USD" || !Number.isFinite(tx.amount) || tx.amount <= 0) {
    return { ok: false, error: "Flutterwave could not verify a successful USD payment." };
  }
  const payment = await env.DB.prepare(`SELECT id,user_id,provider_reference,amount_minor,currency,status
    FROM payments WHERE provider='flutterwave' AND purpose='wallet_topup' AND provider_reference=?`)
    .bind(tx.tx_ref).first<any>();
  if (!payment) return { ok: false, error: "Payment reference was not found." };
  if (payment.currency !== "USD" || Math.round(tx.amount * 100) !== Number(payment.amount_minor)) {
    return { ok: false, error: "Verified payment amount or currency does not match the pending wallet top-up." };
  }
  if (payment.status === "successful") {\n    const credited = await env.DB.prepare("SELECT id FROM wallet_ledger WHERE idempotency_key=?").bind(`flutterwave-wallet-topup:${payment.id}`).first();\n    return credited ? { ok: true, alreadyProcessed: true } : { ok: false, error: "Payment is marked successful but its wallet credit needs reconciliation." };\n  }
  if (payment.status !== "pending") return { ok: false, error: "This payment is not pending." };

  const ledgerId = crypto.randomUUID();
  const statements = await env.DB.batch([
    env.DB.prepare(`UPDATE payments SET status='successful',verified_at=CURRENT_TIMESTAMP
      WHERE id=? AND status='pending' AND provider='flutterwave' AND provider_reference=?`)
      .bind(payment.id, tx.tx_ref),
    env.DB.prepare(`UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP
      WHERE user_id=? AND currency='USD' AND frozen=0 AND changes()>0`)
      .bind(payment.amount_minor, payment.user_id),
    env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,metadata_json)
      SELECT ?,id,user_id,'wallet_topup','credit',?,balance_minor,'USD','payment',?,?,'{"provider":"flutterwave"}'
      FROM wallets WHERE user_id=? AND currency='USD' AND changes()>0`)
      .bind(ledgerId, payment.amount_minor, payment.id, `flutterwave-wallet-topup:${payment.id}`, payment.user_id)
  ]);
  const credited = Number((statements[1] as any)?.meta?.changes || 0);
  if (credited === 1) {
    await env.DB.prepare("UPDATE payments SET wallet_ledger_id=? WHERE id=? AND status='successful' AND wallet_ledger_id IS NULL")
      .bind(ledgerId, payment.id).run();
    return { ok: true };
  }
  const latest = await env.DB.prepare("SELECT status,wallet_ledger_id FROM payments WHERE id=?").bind(payment.id).first<any>();
  if (latest?.wallet_ledger_id) return { ok: true, alreadyProcessed: true };
  return { ok: false, error: "Wallet credit could not be completed; payment remains flagged for reconciliation." };
};
