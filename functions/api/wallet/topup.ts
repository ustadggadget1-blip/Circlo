import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to add funds." }, 401);
  if (!(await rateLimit(request, env, "wallet_topup_checkout", 5))) return json({ error: "Too many payment attempts. Try again later." }, 429);
  if (!env.FLW_SECRET_KEY) return json({ error: "Wallet funding is not configured yet. Flutterwave credentials will be enabled after setup." }, 503);

  let body: any;
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const amountMinor = body?.amountMinor;
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 500 || amountMinor > 1000000) {
    return json({ error: "Enter a USD top-up between $5.00 and $10,000.00." }, 400);
  }

  const walletId = crypto.randomUUID();
  await env.DB.prepare("INSERT OR IGNORE INTO wallets(id,user_id,currency,balance_minor) VALUES(?,?,'USD',0)")
    .bind(walletId, user.id).run();
  const wallet = await env.DB.prepare("SELECT id,currency,frozen FROM wallets WHERE user_id=?").bind(user.id).first<any>();
  if (!wallet || wallet.currency !== "USD" || wallet.frozen) return json({ error: "Your USD wallet is unavailable or frozen." }, 409);

  const txRef = `CIR-${crypto.randomUUID()}`;
  const paymentId = crypto.randomUUID();
  const amount = (amountMinor / 100).toFixed(2);
  await env.DB.prepare("INSERT INTO payments(id,user_id,provider,provider_reference,purpose,amount_minor,currency,status) VALUES(?,?,'flutterwave',?,'wallet_topup',?,'USD','pending')")
    .bind(paymentId, user.id, txRef, amountMinor).run();

  const origin = new URL(request.url).origin;
  let response: Response;
  try {
    response = await fetch("https://api.flutterwave.com/v3/payments", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.FLW_SECRET_KEY}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        tx_ref: txRef,
        amount: Number(amount),
        currency: "USD",
        redirect_url: `${origin}/ads-manager?payment=flutterwave`,
        customer: { email: user.email, name: user.display_name || user.username },
        customizations: { title: "Circlo Wallet", description: "USD wallet top-up" },
        meta: { payment_id: paymentId, user_id: user.id, purpose: "wallet_topup" }
      })
    });
  } catch {
    await env.DB.prepare("UPDATE payments SET status='failed' WHERE id=? AND status='pending'").bind(paymentId).run();
    return json({ error: "Flutterwave could not be reached. No wallet funds were added." }, 502);
  }
  const result = await response.json().catch(() => null) as any;
  const checkoutUrl = result?.data?.link;
  if (!response.ok || result?.status !== "success" || typeof checkoutUrl !== "string" || !checkoutUrl.startsWith("https://checkout.flutterwave.com/")) {
    await env.DB.prepare("UPDATE payments SET status='failed' WHERE id=? AND status='pending'").bind(paymentId).run();
    return json({ error: "Flutterwave could not create the checkout session. No wallet funds were added." }, 502);
  }
  return json({ ok: true, checkoutUrl, txRef, amount, currency: "USD" }, 201);
};
