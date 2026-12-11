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

The initial D1 schema is in `migrations/0001_fresh_start.sql`. Apply migrations only after creating the Cloudflare D1 database and replacing the placeholder `database_id` in `wrangler.toml`.

## Cloudflare resources

Create a D1 database named `circlo-db` and an R2 bucket named `circlo-media`, then update the D1 database ID in `wrangler.toml`. Do not put secrets or payment credentials in frontend code or commit them to this repository.

## Security model

The browser is untrusted. Server-side Pages Functions must authenticate every private request and enforce authorization, wallet balance changes, idempotency, payment webhook verification, creator eligibility, ad budgets, reach rules and admin permissions. Never accept client-submitted balances, revenue percentages, impression eligibility or campaign spend as authoritative.

## Current status

This repository contains the first database schema and application shell. Authentication, feed operations, messaging, marketplace transactions, payment processing, ad delivery and admin tools are not yet implemented.
