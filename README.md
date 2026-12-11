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

D1 schema migrations are in `migrations/`. The production database is `circlo-db`; the media bucket is `circlo-media`.

## Implemented server endpoints

- `GET /api/health` — D1 and schema health.
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` — session authentication.
- `GET /api/feed`, `POST /api/posts` — privacy-filtered feed and post creation.
- `GET|POST /api/posts/:id/comments` — comments and replies.
- `PUT /api/posts/:id/reaction` — reactions.
- `GET|POST /api/friends/requests`, `PATCH /api/friends/requests/:id` — friend requests and acceptance.
- `GET|PATCH /api/notifications`, `PATCH /api/notifications/:id` — notification inbox and read state.
- `GET /api/search?q=...` — people search.

## Security model

The browser is untrusted. Server-side Pages Functions authenticate private requests and enforce post visibility, group membership, friend relationships, blocks, and notification ownership. Passwords are PBKDF2-hashed; session tokens are stored as SHA-256 hashes and sent in Secure, HttpOnly, SameSite cookies. Authentication and write endpoints use server-side rate limits and same-origin checks. User-visible balances, payment verification, creator eligibility, ad budgets, reach rules and admin permissions must be enforced by server APIs, never trusted from the client.

## Automated checks

GitHub Actions runs `npm install` and `npm run build` on pushes and pull requests to `main`.

## Current limitations

The current React page is still an application shell. Login and registration screens are not connected to the API yet. Email verification and password-reset delivery, profile editing, groups/pages workflows, media uploads, direct messaging, marketplace transactions, payment processing, ad delivery and admin tools are not yet implemented. Do not treat the foundation as a finished social network.
