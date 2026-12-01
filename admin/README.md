# Showcase admin

The web UI for the backend's `/admin/v1` API: every country website with its domains,
languages, pages and theme, and the product catalog behind them.

Vite + React 19 + TypeScript, TanStack Query, React Router, Tailwind CSS 4. The API types
are generated from the backend's OpenAPI document, so the compiler catches contract drift.

## How products work

| | Shared catalog product | Exclusive product |
| --- | --- | --- |
| Created by | admin, catalog manager | admin, catalog manager, or a site editor of that website |
| Shown on | every website it is added to ("Add shared products") | its own website only, assigned automatically |
| Images | uploaded once, reused on every website | its website |
| Texts and specs | one translation per language, reused by every website in that language | same |

* **Specs** are ordered key:value pairs per language (Material: Oak, Width: 78 cm), shown
  as the "technical data" table on the product page. You can paste a list
  (`Name: value` per line, or two spreadsheet columns) and copy the names from another
  language to translate them.
* A product is **visible** on a website only when it has a translation in that website's
  default language. Other languages fall back to the default language until translated.
  The admin marks missing languages in amber.
* **Scope changes** (shared ↔ exclusive) are in the product's Settings tab (catalog roles
  only). A product can become exclusive only if no other website uses it.
* **Archive** hides a product everywhere and keeps its data. **Delete** is permanent and
  needs the product to be removed from other websites first.

## Run locally

The backend stack must be running (`docker compose up -d` in the repository root, then
`docker compose exec api python -m app.cli seed`).

```bash
cd admin
npm install
npm run dev                # http://localhost:5173, sign in as admin@example.com / admin-password-123
```

The dev server proxies `/admin/v1` to `http://localhost:8000`, so no CORS setup is needed.
If the API runs elsewhere, set `ADMIN_API_PROXY_TARGET` (e.g. in `.env.local`):

```bash
ADMIN_API_PROXY_TARGET=http://localhost:8010 npm run dev
```

## Commands

```bash
npm run typecheck          # tsc
npm test                   # vitest (helpers: problem errors, specs parsing, locale utils)
npm run build              # typecheck + production bundle in dist/
npm run gen:types          # after a backend API change: openapi.json + src/api/schema.ts
```

## Configuration (build time)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | empty (same origin) | API origin, e.g. `https://api.example.com`. When it differs from the admin's origin, add the admin origin to the backend's `CORS_ALLOW_ORIGINS`. |
| `VITE_STOREFRONT_URL_TEMPLATE` | `https://{host}` | Links to the live sites. Locally: `http://{host}:3000`. |
| `ADMIN_API_PROXY_TARGET` | `http://localhost:8000` | Dev/preview server only: where `/admin/v1` is proxied to. |

## Deploy

Production runs the admin as a container next to the API (`admin/Dockerfile`: static build
served by unprivileged nginx). CI builds `ghcr.io/<owner>/showcase-admin` with the same tag
as the API image and `infra/scripts/deploy.sh` starts both. Host nginx serves the app on the
admin hostname and proxies `/admin/v1` on it to the API, so the app calls the API on its own
origin (`VITE_API_URL` stays empty, no CORS). Details: `docs/runbooks/deploy.md` → Admin UI.

| | |
| --- | --- |
| URL | `https://admin.2-29-168-64.sslip.io` |
| Security headers | `nginx.conf`: CSP (`script-src 'self'`, `connect-src 'self'`), HSTS, frame denial |
| Caching | `/assets/*` (content-hashed) for a year; the app shell is revalidated on every load |

To serve the static build elsewhere instead (e.g. Cloudflare Pages): `npm run build` with
`VITE_API_URL=https://<api host>`, an SPA fallback to `index.html`, and the admin origin in
the backend's `CORS_ALLOW_ORIGINS`.

## Layout

```
src/
  api/            generated schema.ts, typed client (auth, problem+json errors), query hooks
  auth/           session token, sign-in gate, role permissions (mirrors backend principal.py)
  components/     UI kit, modal, toasts + confirm dialog, locale picker
  layout/         sidebar shell
  lib/            locale/flag helpers, specs parsing, formatting
  pages/
    DashboardPage           all websites: flag, languages, domains, product counts
    websites/               create; per website: products, domains, pages + SEO, theme, settings
    products/               catalog list, create (shared or exclusive), editor tabs
    users/, ActivityPage    users and grants (admin), audit log
```

Session tokens are kept in `localStorage` until they expire; a 401 signs the user out.
