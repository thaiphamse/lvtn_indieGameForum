# CLAUDE.md — IGVN (Indie Game Forum & Platform)

## Project Overview

**IGVN** (`lvtn-indiegameforum`) is a monolithic Node.js/Express + MySQL/Sequelize + Handlebars (`.hbs`) web platform for distributing indie games/assets and hosting a developer/player community forum (originally built as a university graduation thesis).

**Current Status:** Refactor in progress on branch `refactor` (see `docs/plans/README.md`). ESLint, Prettier, TypeScript typecheck, Vitest smoke tests and `.env.example` exist; no migrations yet. Keep the app runnable after each slice.

## Tech Stack

- **Backend:** Node.js (CommonJS), Express `^4.18.2`, Sequelize `^6.35.2` + `mysql2`
- **Views / Frontend:** `express-handlebars` `^7.1.2`, Bootstrap 5.3.2 (CDN), CKEditor 5 super-build (CDN), Chart.js, PhotoSwipe, vanilla JS/CSS under `public/`
- **Auth:** `express-session` (MemoryStore), `passport`, `passport-google-oauth20`, `bcrypt` (JWT in `utils/jwtUtil.js` is signed at login but never verified)
- **Integrations:** Google Drive API v3 (`services/google.clound/index.js`), Nodemailer Gmail (`services/nodemailer/index.js`), VNPay (`vnpay`), PayPal (`paypal-rest-sdk` — deprecated v1 SDK)

## Commands

```bash
npm install        # Install dependencies
npm start          # Runs: node --max-old-space-size=2048 ./bin/www (default PORT=3000)
npm run dev        # Same, with node --watch
npm test           # Vitest + Supertest against indiegameforum_test
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run format     # Prettier
```

- **Database:** MySQL, configured via `.env` (copy `.env.example`). `bin/www` runs `scripts/init-db.js` (`sync()` + seed, including roles) before listening.
- **Test database:** create once with `CREATE DATABASE indiegameforum_test;`. Tests drop and recreate its tables.

## Progressive Context Index (Read On Demand)

Do **not** load all docs at once. Read only the reference doc relevant to the subsystem you are refactoring:

| Working On | Read First |
| --- | --- |
| Runtime boot, middleware, integrations, env vars, frontend stack | `docs/context/ARCHITECTURE.md` |
| Sequelize models, associations, migrations, seed data, schema bugs | `docs/context/DATABASE.md` |
| Routes, endpoints, multi-step upload/payment/forum flows | `docs/context/ROUTES_AND_FLOWS.md` |
| Security fixes, concurrency bugs, prioritized refactor plan | `docs/context/REFACTORING_ROADMAP.md` |
| Executing the refactor (task-by-task plan: security, performance, UI redesign per `itch-io.md`) | `docs/plans/README.md` |

## Codebase Map (Key Paths & Known Quirks)

- `bin/www` & `app.js` — Server boot, `bin/www` runs `scripts/init-db.js` (`sync()` + seed) then listens; `app.js` holds the middleware stack and error handler.
- `configs/` — `db.js`, `hbsEngine.js` (15 Handlebars helpers), `constraint.js` (`platform` & `experience` maps), JSON seed files.
- `models/` — `index.js` + 17 Sequelize models. Note duplicate associations, unaliased triple `user <-> project` M:N relations, and `STRING` FKs referencing `INTEGER` PKs.
- `routes/` — Mounted in `routes/index.js`. **Quirk:** `/user` mounts `user.route.js` (with `isLogin`), while `site.router.js` (mounted at `/`) also defines `/user/*` SSR pages (causing double `isLogin` + global `getUserInfoHeader` = 3 user DB queries). `routes/project.router.js` is dead/unused.
- `controllers/` — Fat controllers: `site.controller.js` (1,360 lines), `user.controller.js` (1,372 lines), `webApi.controller.js` (542 lines), `admin.controller.js` (156 lines), `auth.controller.js` (100 lines).
- `services/google.clound/index.js` — Intentional typo (`clound`) in current path; Google Drive folder/file/share wrapper. Temp files in `uploads/` are not cleaned up.
- `views/` — 22 `.hbs` templates + `layouts/main.hbs` + `partials/` (`footer.hbs` and `genres.hbs` are empty; `libary.hbs` is a typo).
- `public/javascripts/` — Duplicated CKEditor 5 configs across 5 files; `admin_dashboard.js` uses hardcoded mock data for weekly charts.

## Critical Traps to Watch Out For Before Editing

1. **Module-global mutable state** breaks concurrency: `folderIdPublic` in `controllers/webApi.controller.js`, and `project_id`, `total`, `project_name`, `payvnpay_email`, `verifyEmailCode` in `controllers/user.controller.js`. Never extend this pattern; eliminate it when touching these flows.
2. **Secrets** live only in `.env` (loaded and validated by `configs/env.js`). Old values remain in git history until rotated. Never copy secret literals into code, docs, logs, or commits.
3. **Unauthenticated `/api/v1/*` and pervasive IDOR:** `routes/index.js` has `isLogin` commented out for `/api/v1`, and most mutations skip ownership checks (`resource.userId === req.user.id`). Always add ownership/auth guards when refactoring any mutation.
4. **Silent async bugs:** `forEach(async ...)` in `site.controller.js` (`getLibaryPage`, `getRatingPage`), `user.controller.js` (`uploadProject`) does not await completion. Use `Promise.all`, `for...of`, or Sequelize `include`.
5. **Dual session shape:** OAuth uses `req.user` (Passport) while local login uses `req.session.user`; `/logout` does not destroy `req.session.user`. Standardize on a single session strategy when refactoring auth.
6. **Vietnamese ENUMs & slugs:** Preserve exact DB ENUM values (`'Đã phát hành'`, `'Đang phát triển'`, `'User'`, `'Admin'`, `'article'`, `'question'`, `'devlog'`, `'Success'`, `'Failed'`) and existing URLs (or add redirects when renaming typos like `/user/libary` -> `/user/library`).

## Refactoring Rules & Boundaries

- **Incremental slices:** Keep the app runnable after each change. Prefer domain-by-domain extraction (`routes/` -> `validators/` -> `controllers/` -> `services/` -> `models/`).
- **Security by default:** Every mutating route must enforce authentication, resource ownership/role checks, input validation, and `POST`/`PUT`/`PATCH`/`DELETE` semantics (no destructive `GET`).
- **Schema safety:** Do not mutate MySQL tables with `sequelize.sync({ force: true })` or `{ alter: true }` on existing data. Introduce versioned migrations before changing column types (`post.content`, `STRING` FKs, `payment` PK/currency).
- **Error handling:** Never swallow errors with bare `console.log` inside controllers (causes hanging HTTP requests). Always pass errors to `next(err)` or send a single explicit response (`return res...`).
- **Keep docs fresh:** Whenever a refactor changes routes, models, env vars, or resolves items in `docs/context/REFACTORING_ROADMAP.md`, update the corresponding `docs/context/*.md` file in the same task.
