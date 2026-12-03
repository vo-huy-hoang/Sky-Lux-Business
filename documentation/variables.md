# Sky-Lux CRM - Environment Variables, Configuration & Secrets Reference

This document maps all environment variables and secrets across the Sky-Lux CRM platform to their usage, scope, exposure risks, and incident rotation procedures.

---

## 1. Environment Variables Inventory

| Variable Name | Used By | Scope | Source / Default | Rotation Procedure | Security & Operational Risk |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `NODE_ENV` | Backend & Frontend | Server / Build | System env (`production` / `development`) | Redeploy container | Low. Controls debug logging, stack traces, and optimization levels. |
| `APP_PORT` / `PORT` | [main.ts:93](file:///d:/Sky-Lux-Business/backend/src/main.ts#L93) | Server | Env (Default: `3001`) | Restart service | Low. Port binding. |
| `DB_HOST` | [database.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/database.config.ts) | Server | Env (`postgres`) | Update env & restart | Medium. Database network connectivity. |
| `DB_PORT` | [database.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/database.config.ts) | Server | Env (`5432`) | Update env & restart | Low. |
| `DB_NAME` | [database.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/database.config.ts) | Server | Env (`skylux`) | Database migration | Medium. Tenant database name. |
| `DB_USER` | [database.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/database.config.ts) | Server | Env (`skylux`) | Create new DB user, grant permissions, rotate env | High. Direct PostgreSQL access credential. |
| `DB_PASSWORD` | [database.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/database.config.ts) | Server | Env | `ALTER USER skylux WITH PASSWORD '...';`, update env, rolling restart | **Critical**. Full read/write access to all multi-tenant tables. |
| `REDIS_HOST` | [redis.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/redis.config.ts) | Server | Env (`redis`) | Update env & restart | Medium. Redis network connectivity. |
| `REDIS_PORT` | [redis.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/redis.config.ts) | Server | Env (`6379`) | Update env & restart | Low. |
| `REDIS_PASSWORD` | [redis.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/redis.config.ts) | Server | Env (Optional) | `CONFIG SET requirepass`, update env | High. Controls access to auth session cache, rate-limits, and BullMQ jobs. |
| `JWT_SECRET` | [app.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/app.config.ts) | Server | Env | Generate new 256-bit string, update env, restart backend | **Critical**. Compromise allows forging arbitrary user tokens and tenant claims. |
| `SYSTEM_ADMIN_ROLES`| [app.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/app.config.ts) | Server | Env (`SUPER_ADMIN,CEO_ADMIN`) | Update env & restart | High. Controls RBAC guard bypass lists. |
| `CORS_ORIGINS` | [main.ts:43](file:///d:/Sky-Lux-Business/backend/src/main.ts#L43) | Server | Env (`http://localhost:3000,...`) | Update env & restart | High. Misconfiguration enables cross-site request forgery/data exfiltration. |
| `CLOUDINARY_CLOUD_NAME` | [storage.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/storage.config.ts) | Server | Env (Optional; enables Cloudinary when paired with API key & secret) | Cloudinary Dashboard | Medium. Media upload & authenticated delivery account. |
| `CLOUDINARY_API_KEY` | [storage.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/storage.config.ts) | Server | Env (Optional) | Cloudinary Dashboard | High. Object storage API authentication key. |
| `CLOUDINARY_API_SECRET` | [storage.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/storage.config.ts) | Server | Env (Optional) | Cloudinary Dashboard | **Critical**. Signs authenticated uploads, deletions, and download URLs. |
| `CLOUDINARY_UPLOAD_PRESET` | [storage.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/storage.config.ts) | Server | Env (Optional) | Cloudinary Dashboard | Low. Upload preset name. |
| `CLOUDINARY_FOLDER` | [storage.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/storage.config.ts) | Server | Env (Default: `''`; `.env.example`: `optrip`) | Update env & restart | Low. Asset folder prefix in Cloudinary. |
| `UPLOAD_DIR` | [storage.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/storage.config.ts) | Server | Env (Default: `./uploads`) | Update env & restart | Medium. Private local storage fallback directory when Cloudinary is unconfigured. |
| `NEXT_PUBLIC_API_URL`| [frontend/.env.example](file:///d:/Sky-Lux-Business/frontend/.env.example#L10) | Client & Server | Env (`http://localhost:3001/api`) | Rebuild frontend image | Low. Public API URL exposed to browser. |
| `NEXT_PUBLIC_APP_NAME`| [frontend/.env.example](file:///d:/Sky-Lux-Business/frontend/.env.example#L13) | Client | Env (`"Sky-Lux CRM"`) | Rebuild frontend image | Low. Brand string in UI. |
| `NEXT_PUBLIC_APP_VERSION`| [frontend/.env.example](file:///d:/Sky-Lux-Business/frontend/.env.example#L14) | Client | Env (`1.0.0`) | Rebuild frontend image | Low. Version watermark. |

---

## 2. Client-Side Bundle Leak Verification

An automated audit of Next.js client-facing configuration confirms:
- **Zero Server Secrets Bundled**: Only three variables carry the `NEXT_PUBLIC_` prefix:
  - `NEXT_PUBLIC_API_URL`
  - `NEXT_PUBLIC_APP_NAME`
  - `NEXT_PUBLIC_APP_VERSION`
- **Secrets Isolated to Server**: `JWT_SECRET`, `DB_PASSWORD`, `REDIS_PASSWORD`, and `CLOUDINARY_API_SECRET` are exclusively consumed inside `backend/src/config/` and are never imported into any file under `frontend/`. (Note: `env.validations.ts` still retains optional legacy `R2_*` properties, though `storage.config.ts` and `StorageService` exclusively use `CLOUDINARY_*` and `UPLOAD_DIR`.)
- **Edge Middleware Safety**: [frontend/middleware.ts](file:///d:/Sky-Lux-Business/frontend/middleware.ts) performs canonical route redirects (`/client` → `/`, `/auth/login` → `/login`, `/main/*` → `/:path*`) and passes internal routes to the client auth boundary without embedding private signing keys into edge runtime chunks.

---

## 3. Pre-Go-Live Security Checklist

Before deploying Sky-Lux CRM to production, verify each of the following mandatory steps:

- [ ] **Rotate Default JWT Secret**: Replace the example `skylux_super_secret_jwt_key_2026_change_in_production` with a cryptographically generated 64-character hex key (`openssl rand -hex 32`).
- [ ] **Rotate Demo User Passwords**: Update the seeded passwords for `admin@skylux.vn`, `ceo@skylux.vn`, `sales@skylux.vn`, `operator@skylux.vn`, and `accountant@skylux.vn` ([initial.seed.ts](file:///d:/Sky-Lux-Business/backend/src/database/seeds/initial.seed.ts)).
- [x] **Enforce Environment Schema Validation**: Implemented in [backend/src/config/env.validations.ts](file:///d:/Sky-Lux-Business/backend/src/config/env.validations.ts) and wired into `ConfigModule.forRoot({ validate })` so missing core variables (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `REDIS_HOST`, `JWT_SECRET`) fail fast at boot.
- [ ] **Restrict CORS Origins**: Set `CORS_ORIGINS` to the exact production domains (e.g. `https://crm.skylux.vn`), removing any `localhost` or wildcards.
- [ ] **Configure Object Storage Credentials**: Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` (or verify persistent volume mount at `UPLOAD_DIR` for private local storage fallback).
- [ ] **Enable Redis Authentication**: Ensure `REDIS_PASSWORD` is configured in production and Redis port 6379 is not bound to public interfaces.
- [x] **Deploy Crawler Defense**: [robots.txt](file:///d:/Sky-Lux-Business/frontend/public/robots.txt) containing `User-agent: *` and `Disallow: /` is deployed in `frontend/public/`.
