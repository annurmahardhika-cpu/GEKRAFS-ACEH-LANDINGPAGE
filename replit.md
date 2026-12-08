# GEKRAFS Aceh Website & CMS

Website publik dan portal pengelolaan konten GEKRAFS Aceh; seluruh antarmuka publik dan CMS menggunakan Bahasa Indonesia.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/gekrafs-aceh run dev` — run the public site and CMS
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/gekrafs-aceh/` — public pages, invitation-only sign-in, and CMS
- `artifacts/api-server/` — shared Express API and server-side Clerk checks
- `lib/api-spec/openapi.yaml` — source of truth for public and CMS API contracts
- `lib/db/src/schema/` — PostgreSQL schema
- `artifacts/gekrafs-aceh/public/` — supplied GEKRAFS Aceh logo assets

## Architecture decisions

- Public and CMS routes share one frontend, Express API, and PostgreSQL database.
- Public content endpoints return published records only; all CMS endpoints require Clerk authentication and a server-side role check.
- The initial Super Admin is identified through the `GEKRAFS_SUPER_ADMIN_EMAIL` environment variable; additional roles may be granted through Clerk public metadata.
- Contact form submissions are stored privately and returned only to authenticated Super Admins.
- Editors can create and revise drafts/review submissions; Publishers manage publication status; Super Admins manage accounts, roles, and all content.
- Example records are labeled as examples; do not present them as verified organizational information.

## Product

Visitors can browse the institutional profile, organization structure, programs, activities, news, partners, gallery, and collaboration form. Authorized CMS users can manage content according to their role; only Super Admins can manage accounts and read collaboration inquiries.

## User preferences

- Use Bahasa Indonesia for all public-facing text and CMS interface labels.

## Gotchas

- Account activation is invitation-only. A Clerk invitation link is required to finish activating the first admin account.
- Do not add real leadership, positions, history, contact details, partners, or achievements without verified source material.
- Regenerate API client and Zod types after any OpenAPI change.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
