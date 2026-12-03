# Sky-Lux CRM & Tour Operations ERP

Multi-tenant Travel & Tour Management ERP built as a **NestJS 11 + TypeORM 1.1** modular monolith (`backend/`) paired with a **Next.js 16 + React 19 + Ant Design 6 + Tailwind CSS v4** frontend (`frontend/`), backed by **PostgreSQL 16**, **Redis 7**, and **BullMQ 6**.

- **Canonical Domain Glossary**: [CONTEXT.md](./CONTEXT.md)
- **Architecture Decision Records**: [docs/adr/](./docs/adr/README.md)
- **System & Security Reference**: [documentation/architecture.md](./documentation/architecture.md)
- **API, Database, Flow & Deployment Docs**: [docs/](./docs/architecture/README.md)

---

## Architecture & Repository Map

```text
Sky-Lux-Business/
├── backend/
│   ├── src/
│   │   ├── common/          # Guards (JwtAuthGuard, JwtQueryAuthGuard, RolesGuard, PermissionsGuard, CsrfGuard),
│   │   │                    # RedisService, Throttler, TenantContext & TenantScopedRepository, valuation & permission utils
│   │   ├── config/          # app.config.ts, database.config.ts, redis.config.ts, storage.config.ts, env.validations.ts
│   │   ├── database/        # data-source.ts, setup-numeric-parser.ts (OID 1700), migrations/, seeds/, bootstrap/
│   │   ├── modules/         # auth, organizations, departments, users, roles, permissions, customers, suppliers,
│   │   │                    # master-data, dossiers, estimates, approvals, documents, imports, financials,
│   │   │                    # tasks, payments, kpis, notifications, reports, audit-logs, dashboards, chat, health
│   │   └── shared/          # StorageService (Cloudinary authenticated delivery + private local fallback)
│   └── test/                # Jest E2E suite config (jest-e2e.json)
├── frontend/
│   ├── app/
│   │   ├── (client)/        # Public client landing page (/)
│   │   ├── (main)/          # Authenticated ERP pages: dashboard, dossiers, approvals, tasks, customers,
│   │   │                    # suppliers, imports, revenue, reports, kpi, sales, messages, users, settings,
│   │   │                    # audit-logs, organizations, profile
│   │   ├── login/           # Canonical login route
│   │   └── globals.css      # Explicit CSS cascade layers (@layer theme, base, antd, components, utilities)
│   ├── components/          # Shared UI components, providers (AntdRegistry layer, QueryProvider), dossier editors
│   ├── hooks/               # React Query hooks & domain state orchestration
│   ├── lib/                 # HttpTransport, authorization-policy.ts, estimate-valuation.ts, theme/tokens.config.ts
│   ├── public/              # Static assets & crawler disallow robots.txt
│   ├── middleware.ts        # Canonical route redirects (/client -> /, /auth/login -> /login, /main/* -> /*)
│   └── __tests__/           # Jest unit & component tests
├── docs/                    # Architecture, ADRs (docs/adr/), API, database, business-flow, deployment, design specs
├── documentation/           # Operational architecture, flows, permissions, variables, tests, cron, emails, seo, automation
├── infra/                   # Production compose override, VPS/deploy/backup/restore scripts, asset verification
├── .github/workflows/       # CI (ci-backend.yml, ci-frontend.yml, verify-public-assets.yml) & CD (build-images.yml, deploy.yml)
├── docker-compose.yml       # Local Postgres 16 (127.0.0.1:5433) + Redis 7 (127.0.0.1:6379) & optional apps profile
├── docker-compose.prod.yml  # Production loopback containers behind aaPanel Nginx
├── run-tests.sh             # Runs backend + frontend Jest & jscpd checks
└── CONTEXT.md               # Canonical Sky-Lux domain glossary
```

---

## Local Development Setup

### Prerequisites

- **Node.js 22** & **npm**
- **Docker** & **Docker Compose**

### 1. Start PostgreSQL & Redis

From the repository root:

```bash
docker compose up -d postgres redis
```

This starts:
- PostgreSQL 16 (`skylux-postgres`) on `127.0.0.1:5433` (`DB_NAME=skylux`, `DB_USER=skylux`, `DB_PASSWORD=skylux_local_password`)
- Redis 7 (`skylux-redis`) on `127.0.0.1:6379`

*(Optional full-container local stack: `docker compose --profile apps up --build` exposes backend on `127.0.0.1:3001` and frontend on `127.0.0.1:3002`.)*

### 2. Configure Environment Files

Copy the tracked `.env.example` templates and adjust secrets as needed (never commit `.env` files):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Key local environment variables:
- **Backend (`backend/.env`)**: `NODE_ENV`, `APP_PORT` (`3001`), `CORS_ORIGINS` (`http://localhost:3000`), `DB_HOST` (`localhost`), `DB_PORT` (`5433`), `DB_NAME` (`skylux`), `DB_USER` (`skylux`), `DB_PASSWORD`, `REDIS_HOST` (`localhost`), `REDIS_PORT` (`6379`), `REDIS_PASSWORD` (optional locally), `JWT_SECRET` (minimum 16 characters enforced by `env.validations.ts`), `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, optional `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` / `CLOUDINARY_UPLOAD_PRESET` / `CLOUDINARY_FOLDER` (when omitted, `StorageService` uses private local `./uploads` storage or `UPLOAD_DIR`), and `SEED_DEFAULT_PASSWORD` (required locally before running `npm run seed`; seeding refuses to run when `NODE_ENV=production`).
- **Frontend (`frontend/.env`)**: `NODE_ENV`, `PORT` (`3000`), `NEXT_PUBLIC_API_URL` (`http://localhost:3001/api`), `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_VERSION`.

### 3. Install Dependencies, Run Migrations & Seed

```bash
# Backend
cd backend
npm ci
npm run migration:run

# Optional: set SEED_DEFAULT_PASSWORD in backend/.env for local demo data
npm run seed
```

```bash
# Frontend (in a separate terminal)
cd frontend
npm ci
```

### 4. Start Development Servers

```bash
# Terminal 1 — Backend API + Swagger (/api, /api/docs)
cd backend
npm run start:dev
```

```bash
# Terminal 2 — Frontend Next.js App Router (http://localhost:3000)
cd frontend
npm run dev
```

---

## Common Commands

### Backend (`backend/`)

| Command | Purpose |
| :--- | :--- |
| `npm run start:dev` | Start NestJS in watch mode (`http://localhost:3001/api`) |
| `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across `src` and `test` |
| `npm run build` | Build production bundle (`nest build` → `dist/`) |
| `npm run test` | Run Jest unit/integration specs |
| `npm run test:cov` | Run Jest with coverage report |
| `npm run test:e2e` | Run Jest E2E suite (`./test/jest-e2e.json`) |
| `npm run test:cpd` | Run `jscpd` copy-paste duplication check on `src/` |
| `npm run migration:show` | Show TypeORM migration status |
| `npm run migration:run` | Apply pending TypeORM migrations |
| `npm run migration:revert` | Revert the latest TypeORM migration |
| `npm run migration:generate -- <MigrationName>` | Generate a TypeORM migration from entity changes |
| `npm run schema:log` | Inspect TypeORM schema diff against database |
| `npm run seed` | Run local development seed (blocked in `NODE_ENV=production`) |
| `npm run bootstrap:admin:dev` | Bootstrap initial production/admin organization via TypeScript CLI |

### Frontend (`frontend/`)

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js development server (`http://localhost:3000`) |
| `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint |
| `npm run build` | Build production standalone Next.js app (`next build --webpack`) |
| `npm run test` | Run Jest tests (`jest --detectOpenHandles`) |
| `npm run test:cov` | Run Jest with coverage report |
| `npm run test:cpd` | Run `jscpd` duplication check on `app/ components/ lib/` |
| `npm run benchmark:messages` | Benchmark `/messages` compilation (`scripts/benchmark-messages-compile.js`) |

### Root Quality Script

```bash
./run-tests.sh
```

Runs backend Jest, backend `jscpd`, frontend Jest, and frontend `jscpd`, printing a summary table.
