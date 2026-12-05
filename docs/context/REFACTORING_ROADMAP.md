# Technical Debt, Security Audit & Refactoring Roadmap

> Actionable, evidence-based audit of the codebase (`file:line` verified) prioritized for safe, incremental refactoring.

## 1. Priority Matrix

### P0 — Critical Security & Secrets (Fix Before Any Feature Work)

| ID | Issue | Location | Fix Direction |
| --- | --- | --- | --- |
| P0-1 | **Hardcoded secrets committed in repo** *(code moved to `.env` + `.env.example` + `configs/env.js` in Task 0.1; secret rotation & git history purge still pending)* | Former literals in `configs/db.js`, `services/nodemailer/index.js`, `controllers/user.controller.js`, `app.js` | **Remaining:** Revoke/rotate exposed Gmail, MySQL, VNPay, and session secrets, then scrub git history (`git filter-repo`) before making the repo public. |
| P0-2 | **Unauthenticated `/api/v1/*` endpoints**: `isLogin` middleware is commented out | `routes/index.js:16-17`, `routes/api.route.js` | Protect all mutating `/api/v1/*` routes with auth middleware (keep `/api/v1/search` public if needed) and verify resource ownership. |
| P0-3 | **Free-purchase bypass on paid games**: `payWithFree` never checks `project.price == 0` | `controllers/user.controller.js:630-746` | Reject with `400/403` unless `Number(project.price) === 0` (or active 100% discount) and project is public & released. |
| P0-4 | **VNPay callback skips response-code check**: Only validates HMAC signature, never checks `vnp_ResponseCode === '00'` or `vnp_TransactionStatus === '00'` | `controllers/user.controller.js:419-578` | Verify `vnp_ResponseCode === '00'`, verify order amount & idempotency (`transactionId` not already processed), use `Buffer.from()` instead of deprecated `new Buffer()`. |
| P0-5 | **Pervasive IDOR (missing ownership/role checks)**: Any logged-in user can edit/delete other users' projects, versions, discounts, posts, or verify another user's email | `site.controller.js:457,527,558,1318`; `user.controller.js:607,748,786,828,1071,1136,1223,1299,1316,1331`; `webApi.controller.js:142,166,319` | Add centralized authorization guard verifying `resource.userId === req.user.id` (or `role === 'ADMIN'` where permitted). Derive `userId` from session, not `:id` URL param for self-actions. |
| P0-6 | **SQL / OrderBy injection**: Unsanitized `req.query.orderBy` and `req.query.order` passed directly to Sequelize `order` | `controllers/site.controller.js:336-339,647-649` | Whitelist allowed sort columns (`['updatedAt', 'createdAt', 'name', 'price', 'saled']`) and directions (`['ASC', 'DESC']`). |
| P0-7 | **Stored XSS in posts**: CKEditor allows arbitrary HTML (`htmlSupport.allow: /.*/`) and `view_post.hbs` renders unescaped `{{{content}}}` | `public/javascripts/write_post.js:75-84`, `views/view_post.hbs:62` | Sanitize HTML server-side on save/render with `sanitize-html` or `DOMPurify` (jsdom) and restrict CKEditor `htmlSupport`. |
| P0-8 | **Insecure file uploads**: Multer uses `file.originalname` directly (path traversal / overwrite collision), no MIME or file-size validation, temp files never deleted | `routes/api.route.js:9-18`, `services/google.clound/index.js:139-153` | Generate UUID filenames, enforce MIME + size limits per route, clean up `uploads/` temp files in `finally`. |
| P0-9 | **Destructive GET endpoints & no CSRF protection** | `routes/user.route.js:24,29`, `routes/site.router.js:9` | Change delete & logout actions to `POST`/`DELETE`; add CSRF protection and set secure session cookie flags (`httpOnly: true`, `secure` in prod). |

---

### P1 — Concurrency Races, Crashes & Functional Bugs

| ID | Issue | Location | Fix Direction |
| --- | --- | --- | --- |
| P1-1 | **Module-global mutable state across requests**: Concurrent users overwrite each other's Drive folder ID, payment target, email, and OTP code | `webApi.controller.js:11-12` (`folderIdPublic`, `project_name_and_random`); `user.controller.js:22,148-150,365` (`verifyEmailCode`, `project_id`, `total`, `project_name`, `payvnpay_email`) | Persist pending orders & expiring OTP tokens in DB/session; pass explicit `projectId` (ownership-checked) in upload APIs. |
| P1-2 | **Unawaited `forEach(async ...)` returning empty/partial data** *(boot seeding fixed in Task 0.3 via `scripts/init-db.js` `for...of`)* | `site.controller.js:949-964` (`getLibaryPage`), `site.controller.js:1049-1062` (`getRatingPage`), `user.controller.js:65-92` (`uploadProject`) | Replace remaining `forEach(async ...)` with `Promise.all(...)`, `for...of`, or proper Sequelize `include` joins. |
| P1-3 | **Double HTTP response (`ERR_HTTP_HEADERS_SENT`)** | `user.controller.js:558-569` (`payWithVnpayReturn`), `user.controller.js:1308-1311` (`deletePost` missing `return`) | Await `transporter.sendMail` (Promise API) or send response once with explicit `return`. |
| P1-4 | **Silent HTTP hangs on error / edge cases** | `site.controller.js:489` (empty tag `return` exits handler!), `site.controller.js:522`, `user.controller.js` (`catch` blocks only `console.log`) | Forward all errors to centralized Express error middleware via `next(err)`. |
| P1-5 | ~~**`hotProject` query overwrites `where` key**~~ *(fixed in Task 0.2 via ESLint `no-dupe-keys`)* | `controllers/site.controller.js` | Merged `{ id, isPublic: true }` into a single `where` clause; falls back to latest public projects when none were purchased. |
| P1-6 | **Pagination total count ignores active filters** | `controllers/site.controller.js:371` | Use `findAndCountAll` with `distinct: true` matching the same `where`/`include` filters. |
| P1-7 | **Broken `/logout`** | `routes/site.router.js:9-17` | Destroy session (`req.session.destroy(...)`) and clear session cookie in addition to `req.logout()`. |
| P1-8 | **Broken CKEditor image upload** | `public/javascripts/upload_image.adapter.js:13`, `webApi.controller.js:15-30`, `app.js:138` | `await this.loader.file` before `FormData.append`; upload to Drive/object storage (or serve uploaded directory safely). |
| P1-9 | **Misc verified bugs**: `verifyCode` function logged/passed instead of `verifyEmailCode` (`user.controller.js:751,777`); `payWithFree` passes `redirect` instead of `redirectURL` (`user.controller.js:742`); devlog creation sets `isPublic` instead of `is_public` (`webApi.controller.js:220`); `searchFolder` logs undefined `error` (`google.clound/index.js:210`); missing null checks crash on deleted/nonexistent IDs (`auth.middleware.js:12,26`, `site.controller.js:795,840`, `user.controller.js:1094`) | Multiple files | Fix systematically when extracting services and adding error handling. |

---

### P2 — Database Schema & Backend Architecture

1. **Fix Sequelize schema & adopt migrations** (see [DATABASE.md](./DATABASE.md#4-known-schema--association-defects-refactor-checklist)):
   - Remove duplicate associations, add `as` aliases to `user <-> project` M:N relations, add direct `belongsTo`/`hasMany` on join tables.
   - Fix `STRING` foreign keys (`payment.projectId`, `user_follow.projectId`, `post_tag.tagId`), `post.content` (`TEXT('long')`), `version.release_Date`, `user_rating` scale, `payment` surrogate PK + `currency` column.
   - Replace `db.sequelize.sync()` with proper migrations (`sequelize-cli`, or migrate ORM if planned) and idempotent seed scripts (including `User` and `Admin` roles).
2. **Decompose monolithic controllers into layered modules**:
   - Break `site.controller.js` (1,360 lines), `user.controller.js` (1,372 lines), and `webApi.controller.js` (542 lines) by **domain**: `auth`, `users`, `projects`, `versions`, `discounts`, `payments`, `ratings`, `forum`, `admin`, `media`.
   - Enforce separation: `routes/` -> `validators/` (Zod/Joi) -> `controllers/` (HTTP only) -> `services/` (business logic, transactions) -> `models/` (or repositories).
3. **Eliminate route overlaps & N+1 queries**:
   - Unify `/user/*` routes so `site.router.js` and `user.route.js` don't overlap (eliminates 3x user DB queries per request).
   - Replace `JSON.parse(JSON.stringify(model))` everywhere with Sequelize `raw: true` or `.get({ plain: true })`.
   - Fix N+1 loops in `getMyProjectPage`, `getTagsPage`, `getForumPage`, `getLibaryPage`, `getRatingPage`.
   - Remove unused circular `require("../app")` in `site.controller.js:9`.
4. **Modernize integrations & clean up typos/dead code**:
   - Replace deprecated `paypal-rest-sdk` with PayPal Orders v2 API; make `services/google.cloud/` (rename from `google.clound/`) throw structured errors; extract email templates into a dedicated `services/mail/` module.
   - Replace `express-session` MemoryStore with Redis or MySQL session store for production readiness.
   - Remove dead files (`routes/project.router.js`, `views/genres.hbs`, unused npm packages) and standardize typos (`libary` -> `library` with 301 redirect if keeping backward compatibility).

---

### P3 — Frontend, DX, Testing & Observability

1. **Frontend cleanup**:
   - Remove CKEditor 5 super-build and `/javascripts/header.js` from `views/partials/header.hbs`; load CKEditor only on pages that need it via one shared config module.
   - Remove broken `/stylesheets/games.css` link in `header.hbs:81`.
   - Move massive inline `<script>` blocks out of `upload_project.hbs`, `edit_info_project.hbs`, `preview_project.hbs` into `public/javascripts/`.
   - Replace hardcoded mock charts in `public/javascripts/admin_dashboard.js` with real server/API data (and implement `newUserInMonth` in `admin.controller.js`).
   - Either populate `views/partials/footer.hbs` or remove dead `footer` flags.
2. **Quality Tooling & Tests**:
   - Add ESLint + Prettier, `dev` script (`nodemon` or `node --watch`), and `.env.example`.
   - Add test suite (Vitest / Jest + Supertest) covering auth, ownership/IDOR guards, payment calculation & webhook/return verification, and critical CRUD flows.
   - Replace scattered `console.log` calls (~100+) with structured logger (`pino` or `winston`).

## 2. Recommended Refactoring Execution Order

Execute in **small, verifiable vertical slices** so the app remains runnable after every slice:

1. **Phase 0 — Safety Net & Hygiene**: Rotate leaked secrets, move config to `.env` + `.env.example`, add ESLint/Prettier, add smoke tests for key routes, fix P0 security holes (`/api/v1` auth, `payWithFree` check, VNPay response code, IDOR guards, `orderBy` whitelist, `/logout`).
2. **Phase 1 — Foundation & Schema**: Fix Sequelize associations/types, set up migrations & seeders (including roles), add centralized error handler + async route wrapper + validation layer.
3. **Phase 2 — Fix Stateful Flows & Domain Split**: Extract `auth`, `projects` + `media` (removing `folderIdPublic` global state), `payments` (persisted orders, removing module globals), `forum`, and `admin` into clean controller + service modules; fix all `forEach(async)` bugs.
4. **Phase 3 — Frontend & Polish**: Deduplicate CKEditor, fix image uploads & XSS sanitization, wire real admin dashboard charts, fix typos (`google.cloud`, `library`), expand integration test coverage.
