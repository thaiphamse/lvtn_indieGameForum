---
description: Project context, architecture map, known traps, and refactoring guardrails for IGVN (lvtn-indiegameforum).
---

# GEMINI.md — IGVN (Indie Game Forum & Platform)

## Project Overview

**IGVN** (`lvtn-indiegameforum`) is a monolithic Node.js/Express + MySQL/Sequelize + Handlebars (`.hbs`) web platform for indie game/asset distribution and community discussion (originally built as a university graduation thesis).

**Current Status:** Refactor in progress on branch `refactor` (see `docs/plans/README.md`). ESLint, Prettier, TypeScript typecheck, Vitest smoke tests and `.env.example` exist; no migrations yet. Keep the app runnable after each slice.

## Tech Stack

- **Backend:** Node.js (CommonJS), Express `^4.18.2`, Sequelize `^6.35.2` + `mysql2`
- **Views / Frontend:** `express-handlebars` `^7.1.2`, Bootstrap 5.3.2 (CDN), CKEditor 5 super-build (CDN), Chart.js, PhotoSwipe, vanilla JS/CSS in `public/`
- **Auth:** `express-session` (MemoryStore), `passport`, `passport-google-oauth20`, `bcrypt` (`utils/jwtUtil.js` signs JWTs on login that are never verified)
- **External Services:** Google Drive API v3 (`services/google.clound/index.js`), Nodemailer Gmail (`services/nodemailer/index.js`), VNPay (`vnpay`), PayPal (`paypal-rest-sdk` — legacy v1 SDK)

## Commands

- Install dependencies: `npm install`
- Start server: `npm start` (`node --max-old-space-size=2048 ./bin/www`, default `PORT=3000`)
- **Database:** MySQL, configured via `.env` (copy `.env.example`). `bin/www` runs `scripts/init-db.js` (`sync()` + seed, including roles) before listening.
- **Test database:** create once with `CREATE DATABASE indiegameforum_test;`. Tests drop and recreate its tables.
- Checks: `npm test`, `npm run lint`, `npm run typecheck`, `npm run format`

## Progressive Context Docs (Load Only What You Need)

To protect context budget, read only the specific reference doc needed for your active task:

- **Architecture, middleware pipeline, integrations, env vars, frontend:** `docs/context/ARCHITECTURE.md`
- **Sequelize models (17), ERD, seed data, schema defects:** `docs/context/DATABASE.md`
- **All routes, endpoints, multi-step upload/payment/forum flows:** `docs/context/ROUTES_AND_FLOWS.md`
- **Prioritized security audit, bugs & phased refactoring plan:** `docs/context/REFACTORING_ROADMAP.md`

## Codebase Quick Map

- `bin/www`, `app.js` — HTTP server (`scripts/init-db.js` runs sync + seed before listen), global middleware (redundant body-parser/passport mounts), 404/error handler.
- `configs/` — `db.js`, `hbsEngine.js` (15 helpers), `constraint.js`, seed JSONs (`classifications.json`, `genres.json`, `tags.json`).
- `models/` — `index.js` + 17 models. Contains duplicate associations, unaliased triple `user <-> project` M:N relations, and `STRING` FKs pointing to `INTEGER` PKs.
- `routes/` — Root mount in `routes/index.js`. `/user/*` routes are split across `user.route.js` and `site.router.js` (triggering up to 3 `user` DB lookups per request). `routes/project.router.js` is empty/unused.
- `controllers/` — Monolithic controllers: `site.controller.js` (1,360 lines), `user.controller.js` (1,372 lines), `webApi.controller.js` (542 lines), `admin.controller.js` (156 lines), `auth.controller.js` (100 lines).
- `services/` — `google.clound/index.js` (typo in folder name; Drive v3 wrapper; does not clean temp files in `uploads/`) and `nodemailer/index.js` (Gmail credentials from `.env`).
- `views/` & `public/` — 22 `.hbs` templates (`libary.hbs` typo; `footer.hbs` & `genres.hbs` empty). `header.hbs` loads CKEditor CDN + nonexistent `/stylesheets/games.css` globally; `admin_dashboard.js` charts use hardcoded mock arrays.

## Critical Traps (Do Not Repeat or Overlook)

1. **Module-level mutable globals** corrupt concurrent requests: `folderIdPublic` (`controllers/webApi.controller.js`), plus `project_id`, `total`, `project_name`, `payvnpay_email`, `verifyEmailCode` (`controllers/user.controller.js`).
2. **Secrets** live only in `.env` (loaded and validated by `configs/env.js`). Old values remain in git history until rotated. Never copy secret literals into code, docs, logs, or commits.
3. **Auth & IDOR gaps:** `/api/v1/*` has no auth middleware (`routes/index.js:16-17`); `POST /user/payment/free/:id` does not verify `project.price == 0`; VNPay return skips `vnp_ResponseCode === '00'`; most edit/delete handlers skip ownership checks.
4. **Unawaited `forEach(async ...)` bugs:** `getLibaryPage`, `getRatingPage`, `uploadProject` fire unawaited async callbacks.
5. **Dual session state & broken logout:** Local login writes `req.session.user`; Google OAuth writes `req.user`; `/logout` does not destroy `req.session.user`.
6. **Domain literals to preserve:** Vietnamese ENUM values (`'Đã phát hành'`, `'Đang phát triển'`, `'User'`, `'Admin'`, `'article'`, `'question'`, `'devlog'`, `'Success'`, `'Failed'`) and backward-compatible URL redirects if fixing route typos (e.g. `/user/libary` -> `/user/library`).

## Refactoring Guardrails

- **Follow phased priority:** Address P0 security/secrets and P1 concurrency/crash bugs before major architectural rewrites (see `docs/context/REFACTORING_ROADMAP.md`).
- **Target layering:** Split fat controllers by domain (`auth`, `users`, `projects`, `versions`, `discounts`, `payments`, `ratings`, `forum`, `admin`, `media`) into `routes/` -> `validators/` -> `controllers/` -> `services/` -> `models/`.
- **Safe DB evolution:** Never run `sequelize.sync({ force: true })` against real data. Use explicit migrations before altering column types or foreign keys.
- **Strict HTTP responses:** Always handle errors via `next(err)` and guard against double responses (`return res...`). Never allow destructive `GET` routes or unsanitized `orderBy` query params.
- **Maintain context docs:** Update `docs/context/*.md` (and this file if top-level conventions change) whenever a refactor slice alters schema, endpoints, env vars, or resolves roadmap items.

## Refactor Plan

Before executing any refactor task read `docs/plans/README.md`.
