# Circlo owner admin portal

The owner dashboard is built as a separate Cloudflare Pages application at `circlo-admin.pages.dev`.

## Build

Run `npm run build:admin`. The build uses `vite.admin.config.ts` and writes the standalone site to `admin-dist/`.

## Authentication and authorization

The admin application uses the existing same-origin authentication endpoints and the shared D1 `DB` binding. Its host receives its own HttpOnly, Secure, SameSite session cookie. The dashboard verifies owner access by requesting the server-protected revenue administration endpoint before rendering tools. Every admin API continues to enforce its own server-side role checks; hiding a control in the browser is not an authorization boundary.

The admin Pages project must have the same `DB` D1 and `MEDIA` R2 bindings as the public project. Never put credentials or admin secrets in frontend code.

## Public application

The public application remains on its existing Pages project and uses the normal `npm run build` command. The admin entry point is not linked from the public navigation.
