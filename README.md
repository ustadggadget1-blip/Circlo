# Circlo

A mobile-first social platform built for Cloudflare Pages, D1 and R2.

## Stack

- React + TypeScript + Vite
- Cloudflare Pages Functions for server-side APIs
- Cloudflare D1 for persistent relational data
- Cloudflare R2 for user-uploaded media

## Local development

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Run `npm run dev`.

## Database

D1 schema migrations are in `migrations/`. The current database has migrations `0001_fresh_start.sql` and `0002_auth_security.sql`. The deployed database is `circlo-db`.

## Cloudflare resources

The Pages project is `circlo`, with D1 binding `DB` and R2 binding `MEDIA`. Never put secrets or payment credentials in frontend code or commit them to this repository.

## Security model

The browser is untrusted. Server-side Pages Functions must authenticate every private request and enforce authorization, wallet balance changes, idempotency, payment webhook verification, creator eligibility, ad budgets, reach rules and admin permissions. Passwords are PBKDF2-hashed; session tokens are stored as SHA-256 hashes and sent in Secure, HttpOnly, SameSite cookies. Authentication endpoints apply server-side attempt limits. Never accept client-submitted balances, revenue percentages, impression eligibility or campaign spend as authoritative.

## Current implementation

- Responsive React application shell.
- Registration, login, logout and current-session API routes under `/api/auth/`.
- D1 schema for accounts, social graph, posts, messages, groups, pages, marketplace, wallets, payments, creator earnings, ads, reach and admin audit.
- Baseline security headers and a D1 health endpoint.

Email verification delivery, password-reset delivery, frontend auth screens, feed operations, messaging, marketplace transactions, payment processing, ad delivery and admin tools are still pending. Do not treat this foundation as a finished social network.
