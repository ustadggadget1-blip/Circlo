# Flutterwave and global Circlo finance setup

Circlo uses a USD-denominated internal wallet and immutable USD-cent ledger. Users can fund the USD wallet in an enabled local payment currency; the server obtains and stores a Flutterwave FX quote before checkout. Creator payouts and owner withdrawals can be sent in enabled destination currencies using Flutterwave's live transfer-rate quote. Amounts, FX rates, fees, wallet reservations and payout status are server-authoritative.

## Cloudflare encrypted secrets

After the code is deployed to BOTH the public Circlo Pages project and the separate Circlo Admin Pages project, add these encrypted secrets to each project/environment that runs the corresponding API:

- `FLW_SECRET_KEY`: Flutterwave secret key for the selected sandbox or live environment.
- `FLW_SECRET_HASH`: the webhook secret hash configured in Flutterwave. This is not the API secret key.
- `PAYOUT_ENCRYPTION_KEY`: a randomly generated secret of at least 32 characters. It encrypts payout account numbers before they are stored. Keep it backed up securely. Do not rotate or replace it while encrypted payout records still need processing unless the records are re-encrypted first.

Never commit these secrets or paste them into chat. Keep sandbox and live credentials separate.

## Flutterwave dashboard setup

1. Complete merchant KYC and enable the payment methods and currencies your account is approved to accept.
2. Enable **Transfer via API** in the Flutterwave dashboard.
3. Follow Flutterwave's current instructions to whitelist the outbound server IP addresses required for transfers.
4. Enable charge and transfer webhook notifications and retries.
5. Set the same random webhook secret hash in Flutterwave and Cloudflare as `FLW_SECRET_HASH`.

Configure these webhook URLs on the production public app:

- Charges: `https://circlo-7ro.pages.dev/api/payments/flutterwave/webhook`
- Transfers: `https://circlo-7ro.pages.dev/api/payments/flutterwave/transfers-webhook`

If the admin portal is used to initiate transfers, configure its matching transfer webhook URL too:

- Admin transfers: `https://circlo-admin.pages.dev/api/payments/flutterwave/transfers-webhook`

## Wallet funding and local currencies

- Checkout is created server-side at `POST /api/wallet/topup`.
- Admin-configured `wallet_topup_min` and `wallet_topup_max` are USD wallet-value limits.
- User chooses an enabled payment currency; the server calculates the USD wallet credit from a live Flutterwave transfer-rate quote and snapshots the provider charge currency, amount, FX rate and currency decimal precision.
- The browser return calls `GET /api/payments/flutterwave/verify`; the webhook calls the same provider verification helper.
- Wallet credit occurs only after server-side verification of transaction ID, reference, successful status, exact provider charge currency and exact provider charge amount.
- Wallet credits are idempotent. Client redirect status is never trusted.

## Paid verification

- The user wallet screen offers a one-year paid-verification checkout at the owner-configured `paid_verification` price.
- The checkout can charge in an enabled local currency; the server snapshots the FX quote and exact charge currency/amount.
- The badge is activated for 365 days only after server-side transaction verification. The profile feed and people search automatically stop showing the paid badge after expiry.
- An administrator can still manually grant a paid badge without an expiry, or revoke it, from Admin → Verification.

## Creator payouts

- User submits a destination country, currency, bank code, beneficiary name and account number/IBAN.
- Bank account numbers are encrypted with `PAYOUT_ENCRYPTION_KEY`.
- Server obtains the current Flutterwave transfer fee and FX rate; the quote shows the recipient amount, provider fee, Circlo service fee and total USD wallet debit.
- The server reserves the total USD amount before the request enters admin review.
- Admin approval creates a Flutterwave transfer using USD as the debit currency and the recipient's destination currency.
- A payout is not marked paid until a verified Flutterwave transfer status reports success.
- Rejected requests restore the reserved wallet funds. Failed provider transfers restore funds idempotently. Uncertain provider outcomes stay reserved for reconciliation rather than risking a duplicate transfer.

## Admin platform withdrawals and finance settings

- Owner-only platform withdrawals are limited by recorded platform revenue less pending, processing and completed withdrawals.
- Admin sends the transfer after reviewing the request. The provider transfer is reconciled by webhook or the admin's Check transfer action.
- Finance pricing includes starter defaults for wallet limits, creator payout minimum and service fee, paid verification, creator subscriptions, paid groups, pay-to-view, boosts, tips and coin packages.
- Owner can edit the pricing and payout currency/country/decimal-precision configuration in the separate admin portal. Country/currency availability must match the actual Flutterwave merchant account.
- The public app and separate admin portal must use the same production D1 database and corresponding secrets for a unified ledger.

## Refunds

- Admin can initiate a full refund of a verified wallet top-up through Flutterwave.
- The equivalent USD wallet credit must still be available; Circlo reserves/reverses that credit before sending the refund.
- Refunds remain pending until Flutterwave's refund status is reconciled. If the provider refund fails, Circlo restores the wallet amount idempotently.
- Refunds are not automatically retried when the provider outcome is uncertain.

## Sandbox tests before live money

1. Test local-currency top-up and USD top-up in sandbox.
2. Test exact payment verification, duplicate webhook, duplicate browser return, underpayment/mismatched currency, frozen wallet and provider failure.
3. Test destination-bank lookup, FX quote, fee quote, payout request reservation, admin rejection/refund, transfer success, transfer failure and status reconciliation.
4. Test platform withdrawal limits, pending withdrawal reservation, transfer reconciliation and audit records.
5. Test full refund, insufficient wallet balance, refund success, refund failure and retry-safe reconciliation.
6. Verify the public app and admin portal are deployed with the same D1 binding and the correct secrets before production transactions.

Flutterwave availability, supported currencies, countries, fees, settlement and transfer permissions depend on the merchant account and provider coverage. The initial configuration includes USD, GBP, EUR, NGN, GHS, KES, UGX, TZS, ZAR, XAF, XOF, MWK, SLL, ZMW and RWF, with country mappings for the enabled Flutterwave corridors. The owner can add other ISO currency codes, country mappings and minor-unit precision in Admin → Finance pricing & currencies. This configuration does not override provider restrictions. Use sandbox first and do not enable live transactions until the merchant account and test cases are approved.
