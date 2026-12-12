# Flutterwave wallet funding setup

Circlo wallet balances are USD cents. Wallet funding uses Flutterwave hosted checkout; card details are collected only by Flutterwave.

## Cloudflare secrets

After the feature branch is approved and deployed to the public Circlo Pages project, add these as encrypted Pages secrets (never commit them):

- `FLW_SECRET_KEY`: Flutterwave API secret key for the selected environment.
- `FLW_SECRET_HASH`: the webhook secret hash configured in the Flutterwave dashboard. This is separate from the API secret key.

Use test credentials first. Switch to live credentials only after the merchant account is approved for the USD collection method and the test flow passes. Do not paste credentials into source code or chat.

## Flutterwave dashboard webhook

Configure the webhook URL as:

`https://circlo-7ro.pages.dev/api/payments/flutterwave/webhook`

Set the same random webhook secret hash in Flutterwave and Cloudflare as `FLW_SECRET_HASH`. Enable payment event notifications and webhook retries.

## Checkout and verification

- Checkout is created server-side at `POST /api/wallet/topup`.
- Minimum top-up: USD 5.00. Maximum top-up per checkout: USD 10,000.00.
- Flutterwave redirects to `/ads-manager?payment=flutterwave`.
- The browser return calls `GET /api/payments/flutterwave/verify` with the returned transaction ID and reference.
- The webhook validates the `verif-hash` header.
- Both paths call Flutterwave's transaction verification API before crediting the wallet.
- A top-up is credited once, only when transaction reference, exact USD amount, and successful status match the pending payment. The wallet ledger idempotency key prevents duplicate credits.

## Go-live checklist

1. Confirm the merchant account can accept USD charges and confirm the customer's payment currency and settlement currency in the provider dashboard.
2. Test with Flutterwave sandbox credentials and test payment methods.
3. Verify success, cancellation, underpayment/mismatch, repeated webhook, repeated browser return, frozen wallet, and provider/API failure cases.
4. Add production secrets only to the public Circlo Pages project after the code is approved and deployed there.
5. Configure the production webhook URL and complete a small live payment before enabling wallet-funded campaigns.

No wallet balance is created by a client-side success flag. Failed or unverified payments do not credit a wallet.
