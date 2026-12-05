# System Architecture — IGVN (Indie Game Forum & Platform)

> Ground-truth snapshot of the existing pre-refactor codebase (`lvtn-indiegameforum`). Keep this document updated as refactoring milestones land.

## 1. High-Level Overview

**IGVN** is a monolithic, server-rendered Node.js web application for an indie game community and digital distribution platform (originally built as a university graduation thesis / LVTN).

Core capabilities:
- **Game / Asset Storefront**: Browse, search, filter, sort, and view indie game projects, assets, mods, soundtracks, and tools; multi-platform versioned downloads hosted on Google Drive; discounts; follows; post-purchase ratings.
- **Developer Portal**: Create projects, upload covers/screenshots/version builds to Google Drive, edit rich-text descriptions (CKEditor 5), publish devlogs, manage discounts, view basic sales/project charts.
- **Payments & Fulfillment**: Free claim, VNPay (VND), and PayPal (USD) checkout with automated Google Drive folder sharing and email receipts.
- **Community Forum**: Articles, questions, and version-linked devlogs with tags and 2-level nested comments.
- **Admin Dashboard**: High-level platform stats, recent posts/projects, 6-month platform commission (2%) calculation, and (currently hardcoded) weekly charts.

## 2. Tech Stack

| Layer | Technology | Notes |
| --- | --- | --- |
| Runtime | Node.js (CommonJS, `require`) | Launched via `node --max-old-space-size=2048 ./bin/www` |
| Web Framework | Express `^4.18.2` | Traditional MVC structure (fat controllers, no service/repository layer) |
| View Engine | `express-handlebars` `^7.1.2` (`.hbs`) | Server-rendered HTML; helpers in `configs/hbsEngine.js` |
| Database / ORM | MySQL + `mysql2` `^3.6.5` + Sequelize `^6.35.2` | Uses `db.sequelize.sync()` on boot (no migrations) |
| Auth & Session | `express-session` (MemoryStore) + `passport` + `passport-google-oauth20` + `bcrypt` | `jsonwebtoken` + `passport-local` are installed; JWT is generated on login but never verified anywhere; `passport-local` is unused |
| File Storage | `multer` (disk `uploads/`) -> Google Drive API v3 (`googleapis`) | Uploaded temp files in `uploads/` are never deleted |
| Payments | `vnpay` `^1.1.0` + `paypal-rest-sdk` `^1.8.1` (deprecated v1 SDK) | Sandbox configuration; return URLs built from `APP_URL` (`configs/env.js`) |
| Email | `nodemailer` `^6.9.13` (Gmail SMTP) | Credentials loaded via `MAIL_USER` / `MAIL_PASS` (`configs/env.js`) |
| Frontend UI | Bootstrap `5.3.2` (CDN), Bootstrap Icons `1.11.2`, FontAwesome `6.5.1`, CKEditor 5 `41.2.0` super-build (CDN), Chart.js, PhotoSwipe | Custom CSS per page under `public/stylesheets/`; vanilla JS under `public/javascripts/` + large inline `<script>` blocks in `.hbs` |
| Testing / Linting | ESLint `^10.16.0`, Prettier `^3.10.2`, TypeScript `^6.0.3`, Vitest + Supertest (`npm run lint`, `format`, `typecheck`, `test`) | GitHub Actions CI (`.github/workflows/ci.yml`, Node 22 + MySQL 8) runs lint, typecheck, and tests against `indiegameforum_test` |

## 3. Runtime Boot & Request Lifecycle

```mermaid
flowchart TD
    Boot["bin/www (loads configs/env.js -> scripts/init-db.js -> HTTP listen on PORT)"] --> App["app.js (pure Express app, no auto-sync)"]
    App --> MW1["CORS (origin: env.APP_URL) + body-parser (40mb) + express.json + cookieParser"]
    MW1 --> MW2["express-session (MemoryStore, env.SESSION_SECRET) + passport.initialize/session"]
    MW2 --> MW3["morgan('tiny') + express.static('public')"]
    MW3 --> MW4["authMiddleware.getUserInfoHeader (DB lookup on EVERY logged-in request)"]
    MW4 --> Routes["routes/index.js"]
    Routes --> RAuth["/auth -> auth.route.js"]
    Routes --> ROAuth["/oauth2 & /redirect -> passport.js (Google OAuth2)"]
    Routes --> RUser["/user -> isLogin -> user.route.js"]
    Routes --> RAdmin["/admin -> isLogin -> isAdmin -> admin.route.js"]
    Routes --> RApi["/api/v1 -> api.route.js (NO AUTH MIDDLEWARE!)"]
    Routes --> RSite["/ -> site.router.js (also contains /user/* SSR pages!)"]
    Routes --> Err["404 handler -> error.hbs renderer"]
```

### Notable Middleware & Routing Quirks
1. **Redundant middleware registrations in `app.js`**:
   - Both `bodyParser.json({ limit: '40mb' })` (line 105) and `express.json()` (line 108) are mounted.
   - Both `passport.session()` (line 131) and `passport.authenticate('session')` (line 132) are mounted.
2. **Up to 3 identical `user` DB lookups per request**:
   - `getUserInfoHeader` runs globally (`app.js:140`) and queries `db.user.findByPk(user.id, { include: [db.role] })`.
   - `/user` in `routes/index.js:14` runs `authMiddleware.isLogin` (2nd lookup).
   - SSR routes like `GET /user/projects` live in `site.router.js` (NOT `user.route.js`), so Express falls through `user.route.js` into `site.router.js` and runs `authMiddleware.isLogin` again (3rd lookup).
   - `/admin` runs `getUserInfoHeader`, `isLogin`, and `isAdmin` (3 lookups).
3. **Dual user-session convention**:
   - Google OAuth stores user via Passport (`req.user`).
   - Password login stores user in `req.session.user`.
   - `auth.middleware.js` syncs both `req.user` and `req.session.user` from DB, so controllers constantly check `req.user || req.session.user` (or `req.session?.user ?? req.user`).
4. **Unserved `/uploads` directory**:
   - `app.js:138` only serves `public/`.
   - `POST /api/v1/editor/upload-image` saves files to `uploads/` and returns `/uploads/<filename>`, which 404s.
5. ~~**Circular unused import**~~: Removed in Task 0.2 (`require("../app")` & `require("paypal-rest-sdk")` deleted from `controllers/site.controller.js`).

## 4. Directory Structure

```text
lvtn_indieGameForum/
├── app.js                      # Express app setup, global middleware, routes, error handler (no auto-sync)
├── bin/www                     # HTTP server entrypoint (loads configs/env.js, calls initDb() before listen)
├── package.json                # Dependencies and start/dev/lint/format/typecheck/test scripts
├── vitest.config.js            # Vitest config (globals, fileParallelism: false, DB_NAME=indiegameforum_test)
├── .github/workflows/ci.yml    # GitHub Actions CI (Node 22 + MySQL 8: lint, typecheck, test)
├── scripts/
│   └── init-db.js              # Sequelize sync() + awaited for...of default seed (incl. User/Admin roles)
├── tests/
│   ├── helpers.js              # resetDb (_test guard), createUser, loginAs, createProject, closeDb
│   └── smoke.test.js           # Smoke routes, auth redirect, empty DB, hotProject banner tests
├── configs/
│   ├── env.js                  # Loads dotenv, validates required env vars, exports frozen `env`
│   ├── db.js                   # MySQL config reading DB_* from `configs/env.js`
│   ├── constraint.js           # `platform` map and `experience` rating labels (1,3,5,7,10)
│   ├── hbsEngine.js            # Handlebars engine registration + 15 custom helpers
│   ├── classifications.json    # Seed data: 5 project classifications (has double space in item 2)
│   ├── genres.json             # Seed data: 11 Vietnamese game genres
│   └── tags.json               # Seed data: 10 tags (mismatched English descriptions, typo "Kinh di")
├── middlewares/
│   └── auth.middleware.js      # isLogin, isAdmin, getUserInfoHeader
├── models/                     # Sequelize init (`index.js`) + 17 model files
├── routes/
│   ├── index.js                # Root router mounting
│   ├── auth.route.js           # /auth/* (local login/register)
│   ├── passport.js             # /oauth2/* & /redirect/* (Google OAuth 2.0 strategy + routes)
│   ├── site.router.js          # /* SSR pages + several /user/* SSR pages + /logout
│   ├── user.route.js           # /user/* mutations, payments, forum write/comments, /user/posts
│   ├── admin.route.js          # /admin/dashboard
│   ├── api.route.js            # /api/v1/* Multer uploads, AJAX updates, search
│   └── project.router.js       # DEAD FILE (empty router, never mounted)
├── controllers/
│   ├── auth.controller.js      # Local register/login (100 lines)
│   ├── admin.controller.js     # Admin dashboard aggregation (156 lines)
│   ├── webApi.controller.js    # Drive upload APIs, AJAX description/image/avatar, search (542 lines)
│   ├── site.controller.js      # Monolithic SSR + stats controller (1,360 lines)
│   └── user.controller.js      # Monolithic mutations, VNPay/PayPal/Free, email, forum (1,372 lines)
├── services/
│   ├── google.clound/index.js  # TYPO in folder name ("clound"): Google Drive v3 wrapper
│   └── nodemailer/index.js     # Gmail SMTP transporter (reads MAIL_USER/MAIL_PASS from configs/env.js)
├── utils/
│   ├── jwtUtil.js              # Unused JWT signer (called on login, never verified)
│   ├── random4Number.js        # Non-padded Math.random() 0..9999 helper
│   └── userFollowProject.js    # Follower count helper
├── views/
│   ├── layouts/main.hbs        # Global HTML layout (Bootstrap 5.3.2, FontAwesome 6.5.1)
│   ├── partials/
│   │   ├── header.hbs          # Global nav (loads CKEditor 5 CDN + missing games.css on EVERY page!)
│   │   ├── footer.hbs          # EMPTY FILE
│   │   └── pagination.hbs      # Project catalog pagination
│   └── *.hbs                   # 22 page templates (`libary.hbs` typo; `genres.hbs` empty/unused)
├── public/
│   ├── images/                 # Static branding & fallback images
│   ├── javascripts/            # Page scripts, PhotoSwipe UMD bundles, duplicated CKEditor configs
│   └── stylesheets/            # Page-scoped CSS files (missing `games.css` referenced by header)
├── uploads/                    # Multer temp storage (gitignored via uploads/* + !uploads/.gitkeep)
└── docs/                       # University thesis artifacts (PDF/DOCX/PPTX/UML) + `docs/context/`
```

## 5. External Integrations

### Google Drive API v3 (`services/google.clound/index.js`)
- Uses OAuth2 client with a single platform refresh token (`GOOGLE_REFRESH_TOKEN`).
- Folder structure on Drive:
  - Root project folder (`PROJECT_FOLDER_ID_DRIVE`) -> `<project_name><random4>` (`project.project_folder_id`) -> `<version_number>` (`version.versionFolderId`) -> compressed build files per platform.
  - Avatars folder (`AVATAR_FOLDER_ID_DRIVE`).
- Permissions:
  - Cover/screenshot/avatar images are shared with `type: 'anyone', role: 'reader'`.
  - Purchased version folders are shared privately with `type: 'user', role: 'reader', emailAddress: buyerEmail`.
- Image URL normalization:
  - `models/image.model.js` and `models/user.model.js` intercept `drive.google.com/file/d/<id>/...` in Sequelize setters and rewrite to `https://lh3.googleusercontent.com/d/<id>`.
- Known flaws:
  - `uploadImageFile` and `uploadCompressedFile` catch errors and *return* the error object instead of throwing, causing callers to crash on `fileResponse.data.webViewLink`.
  - Temp file cleanup (`fs.unlink`) is commented out, leaking disk space in `uploads/`.

### Payment Gateways (`controllers/user.controller.js`)
- **VNPay**: Uses `vnpay` package (`sandbox.vnpayment.vn`), reading `VNP_TMN_CODE`, `VNP_HASH_SECRET`, and `${APP_URL}/user/order/vnpay_return/` from `configs/env.js` (`vnp_IpAddr: '192.168.0.1'` still hardcoded). Return callback verifies HMAC-SHA512 manually, strips trailing `00` from `vnp_Amount`, and does **not** check `vnp_ResponseCode === '00'`.
- **PayPal**: Uses legacy `paypal-rest-sdk` (deprecated by PayPal). Converts VND to USD using `VND_TO_USD_EXCHANGE_RATE`, creates sale payment, executes on callback, records `amount` and `lastPrice` in USD.
- **Platform Commission**: Both `admin.controller.js` and `site.controller.js` calculate a **2% platform fee** (developer keeps 98%, platform earns 2%). Note that PayPal amounts are converted back to VND via `parseFloat(lastPrice) * parseFloat(process.env.USD_TO_VND_EXCHANGE_RATE) * 1000` (expects `USD_TO_VND_EXCHANGE_RATE` in thousands, e.g., `25.4` for 25,400 VND — fragile convention!).

### Email (`services/nodemailer/index.js`)
- Sends plain/inline-HTML emails via Gmail SMTP for: email verification OTP, PayPal/VNPay/Free purchase receipts, new version update alerts to buyers, and new discount alerts to followers.
- All HTML templates are inline strings duplicated inside `user.controller.js` and `webApi.controller.js`.

## 6. Environment Variables

Centralized in `configs/env.js` (loaded at the top of `bin/www`, backed by `.env` [gitignored] and documented in `.env.example`). Startup throws an error listing missing **required** variable names.

### Required Variables (Validated on Startup by `configs/env.js`)

| Variable | Used In | Purpose / Format |
| --- | --- | --- |
| `APP_URL` | `app.js`, `controllers/user.controller.js`, `controllers/webApi.controller.js` | Base URL without trailing slash (e.g., `http://localhost:3000`) for CORS, payment return URLs, and email links |
| `DB_HOST` | `configs/db.js` | MySQL host |
| `DB_USER` | `configs/db.js` | MySQL user |
| `DB_PASSWORD` | `configs/db.js` | MySQL password (may be empty string if defined) |
| `DB_NAME` | `configs/db.js` | MySQL database name (`indiegameforum` / `indiegameforum_test`) |
| `SESSION_SECRET` | `app.js` | `express-session` signing secret |
| `MAIL_USER` | `services/nodemailer/index.js` | Gmail SMTP username |
| `MAIL_PASS` | `services/nodemailer/index.js` | Gmail SMTP app password |
| `VNP_TMN_CODE` | `controllers/user.controller.js` | VNPay merchant terminal code |
| `VNP_HASH_SECRET` | `controllers/user.controller.js` | VNPay HMAC-SHA512 secret |
| `GOOGLE_CLIENT_ID` | `routes/passport.js:11` | Google OAuth2 login client ID |
| `GOOGLE_CLIENT_SECRET` | `routes/passport.js:12` | Google OAuth2 login client secret |

### Optional / Integration Variables (Exposed on `configs/env.js` & `process.env`)

| Variable | Used In | Purpose / Format |
| --- | --- | --- |
| `PORT` | `bin/www` | HTTP listen port (default `3000`) |
| `ACCESS_TOKEN_SCKEY` | `utils/jwtUtil.js:10` | Secret key for signing JWT (generated at login, unused elsewhere) |
| `GOOGLE_CLIENT_ID_DRIVE` | `services/google.clound/index.js:7` | Google Drive API OAuth2 client ID |
| `GOOGLE_CLIENT_SECRET_DRIVE` | `services/google.clound/index.js:8` | Google Drive API OAuth2 client secret |
| `GOOGLE_REDIRECT_URI_DRIVE` | `services/google.clound/index.js:9` | Google Drive API OAuth2 redirect URI |
| `GOOGLE_REFRESH_TOKEN` | `services/google.clound/index.js:10` | Google Drive API OAuth2 refresh token |
| `PROJECT_FOLDER_ID_DRIVE` | `services/google.clound/index.js:69,111,175` | Parent Google Drive folder ID for project uploads |
| `AVATAR_FOLDER_ID_DRIVE` | `controllers/webApi.controller.js` | Parent Google Drive folder ID for user avatars |
| `PAYPAL_MODE` | `controllers/user.controller.js` | `sandbox` (default) or `live` |
| `PAYPAL_CLIENT_ID` | `controllers/user.controller.js` | PayPal REST app client ID |
| `PAYPAL_CLIENT_SECRET` | `controllers/user.controller.js` | PayPal REST app client secret |
| `VND_TO_USD_EXCHANGE_RATE` | `controllers/user.controller.js` | Multiplier converting VND -> USD (e.g., `0.00004`) |
| `USD_TO_VND_EXCHANGE_RATE` | `controllers/admin.controller.js:33,113`, `controllers/site.controller.js:752` | Multiplier in **thousands** (code multiplies by `* 1000`) |

> **Security Note:** Previously committed credentials (Gmail app password, MySQL password, VNPay keys, session secret) have been moved out of source files into `.env` (Task 0.1), but **still exist in git history** and must be rotated + scrubbed (`git filter-repo`) before making the repository public.

## 7. Frontend Architecture (`views/` & `public/`)

- **Handlebars Helpers (`configs/hbsEngine.js`)**: `momentDay`, `momentTime`, `momentTimeShort`, `momentDateShort`, `momentDateTimeInput`, `ifEquals` (string case-insensitive trim compare), `indexing` (1-based), `json`, `trimString`, `vndFormat`, `CheckPromotionPeriod`, `priceOnSale`, `stripHtml`, `equalsZero`, `upperZero`, `lowerZero`.
- **Global Header Overhead (`views/partials/header.hbs`)**:
  - Injects CKEditor 5 super-build script + `/javascripts/header.js` (which tries to mount CKEditor on a nonexistent `#editor_header`) on every page with `header: true`.
  - Links `/stylesheets/games.css` (file does not exist -> 404 on every page).
- **Duplicated CKEditor 5 Config**: ~150 lines of nearly identical CKEditor setup copied across `header.js`, `preview_project.js`, `write_post.js`, `project_view.js`, and `view_post.js`, with `htmlSupport.allow: [{ name: /.*/, attributes: true, classes: true, styles: true }]`.
- **Charts**:
  - `public/javascripts/my_project.js` reads server-rendered JSON from hidden DOM nodes (`#chartDataNewPaid`, `#chartDataNewProject`).
  - `public/javascripts/admin_dashboard.js` renders **hardcoded static mock arrays** for all three weekly charts, ignoring backend data.
- **Unused / Broken Dependencies**:
  - `@ckeditor/ckeditor5-ckfinder`, `@google-cloud/local-auth`, `locale`, `passport-local`, `validator`, `vi` are listed in `package.json` with little or no real runtime use.
