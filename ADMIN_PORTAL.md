# Circlo owner admin portal

The owner dashboard is built as a separate Cloudflare Pages application at `circlo-admin.pages.dev`.

## Build

Run `npm run build:admin`. The build uses `vite.admin.config.ts` and writes the standalone site to `admin-dist/`.

## Authentication and authorization

The admin application uses the existing same-origin authentication endpoints and the shared D1 `DB` binding. Its host receives its own HttpOnly, Secure, SameSite session cookie. The dashboard verifies owner access by requesting the server-protected revenue administration endpoint before rendering tools. Every admin API continues to enforce its own server-side role checks; hiding a control in the browser is not an authorization boundary.

The admin Pages project must have the same `DB` D1 and `MEDIA` R2 bindings as the public project. Never put credentials or admin secrets in frontend code.

## Public application

The public application remains on its existing Pages project and uses the normal `npm run build` command. The admin entry point is not linked from the public navigation.

## Owner security controls

The owner-only Security Centre is available at `/admin/security`. It records denied admin API access, server errors, request-pipeline exceptions, login security events and owner response actions. Network and device identifiers are stored as hashes. Incident records can be investigated and resolved, but the UI does not expose arbitrary SQL, shell or code execution.

All admin API requests are rate-limited at the edge of the Pages Functions middleware. The owner Security Centre also has a stricter per-route limit. Sensitive actions create audit and security-event records.

### Enable authenticator MFA

1. Generate a strong random encryption secret locally, for example with `openssl rand -base64 48`. Do not paste it into source code or chat.
2. In Cloudflare Pages, add it as the secret `ADMIN_MFA_ENCRYPTION_KEY` to the **production** environment of both `circlo` and `circlo-admin`. Use exactly the same value in both projects because they share the D1 database and the owner can sign in on either host.
3. Sign in to the admin portal, open Security Centre, and select **Set up authenticator MFA**.
4. Add the displayed setup key to an authenticator app and verify the six-digit code.
5. Save the one-time recovery codes offline. They are displayed only once.

After enrollment, admin password sign-ins require an authenticator code or an unused recovery code. TOTP codes are single-use per time step to block replay. Recovery codes are hashed in the database and each can be used once.

Keep a secure backup of `ADMIN_MFA_ENCRYPTION_KEY`. Rotating or losing it without decrypting and re-enrolling the stored authenticator secret can lock the owner out. Do not configure preview with production D1; isolate preview data first.
