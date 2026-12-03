# Sky-Lux CRM - Search Engine Optimization & Route Indexing Policy

## 1. System Classification: Internal Enterprise ERP

Sky-Lux CRM is a private enterprise application designed strictly for authenticated tour operations staff, sales personnel, and executive management.

### Architectural Indexing Principles
1. **Zero Public Indexable Data**: The platform contains proprietary customer lists, pricing structures, margin calculations, supplier contracts, and internal communications. None of this data may ever be indexed by public search engines or social media scrapers.
2. **Universal Authentication Wall & Route Canonicalization**:
   - [frontend/middleware.ts](file:///d:/Sky-Lux-Business/frontend/middleware.ts) serves the public landing page at `/`, redirects legacy routes (`/client` → `/`, `/auth/login` → `/login`, `/main` → `/dashboard`, `/main/:path*` → `/:path*`), and passes protected internal routes through to the client auth boundary (since browser sessions also persist in `localStorage`, which Edge middleware cannot read).
   - Every internal API endpoint under `/api/*` enforces NestJS `JwtAuthGuard` (returning `401 Unauthorized` for unauthenticated callers).
   - Legacy routes (e.g. `/auth/login`, `/main`, `/main/:path*`) are also permanently redirected (HTTP 308) via [frontend/next.config.ts](file:///d:/Sky-Lux-Business/frontend/next.config.ts) to their canonical root paths (`/login`, `/dashboard`, `/:path*`).
3. **No Social Share Previews (OpenGraph / Twitter Cards)**:
   - Metadata is stripped of dynamic business identifiers. Root [layout.tsx](file:///d:/Sky-Lux-Business/frontend/app/layout.tsx) defines only static title and viewport tags without public OpenGraph preview tags that could leak tenant information.

---

## 2. Route Classification Matrix

| Route Path | Indexing Allowed | Authentication Required | Risk Level | Protection Mechanism |
| :--- | :---: | :---: | :---: | :--- |
| `/` | ❌ No (public landing) | No | Low | Public client landing page (`noindex` metadata + `robots.txt`) |
| `/login` | ❌ No | No | Medium | Public login portal; `robots.txt` + `noindex` metadata |
| `/auth/login` | ❌ No | No | Medium | Legacy login route; redirect to `/login` |
| Canonical App Routes (`/dashboard`, `/dossiers`, `/customers`, etc.) | ❌ No | ✅ Yes | **Critical** | Client auth boundary + NestJS `JwtAuthGuard` + `robots.txt` |
| `/main/*` (Legacy routes) | ❌ No | ✅ Yes | **Critical** | Redirect to `/:path*` |
| `/api/*` | ❌ No | ✅ Yes (Bearer) | **Critical** | NestJS `JwtAuthGuard` returns 401 |
| `/api/docs` (Swagger) | ❌ No | Optional (Dev/Staging) | High | Swagger API documentation; disable in prod |

---

## 3. Crawler Defense: Active `robots.txt`

To prevent search crawlers (Googlebot, Bingbot, Yandex, Baidu) from crawling internal portal routes, [frontend/public/robots.txt](file:///d:/Sky-Lux-Business/frontend/public/robots.txt) is deployed with:

```text
User-agent: *
Disallow: /
```
