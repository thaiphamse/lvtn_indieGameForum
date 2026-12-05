# Routes, API Endpoints & Business Flows

> Complete map of every route and how frontend templates interact with backend controllers. Crucial to avoid breaking hidden couplings during refactoring.

## 1. Route Mount Order (`routes/index.js`)

1. `/auth` -> `routes/auth.route.js`
2. `/oauth2` -> `routes/passport.js`
3. `/redirect` -> `routes/passport.js`
4. `/user` -> `authMiddleware.isLogin` -> `routes/user.route.js`
5. `/admin` -> `authMiddleware.isLogin` -> `authMiddleware.isAdmin` -> `routes/admin.route.js`
6. `/api/v1` -> `routes/api.route.js` (**WARNING: `isLogin` is commented out!**)
7. `/` -> `routes/site.router.js` *(also defines several `/user/*` GET/POST routes that fall through from mount #4!)*

Dead file: `routes/project.router.js` (empty, never mounted).

## 2. Full Endpoint Inventory

### Auth & OAuth (`routes/auth.route.js`, `routes/passport.js`, `routes/site.router.js`)

| Method | Path | Middleware | Handler | Notes |
| --- | --- | --- | --- | --- |
| GET | `/login` | none | `siteController.getLoginPage` | Renders `login.hbs` |
| GET | `/register` | none | `siteController.getRegisterPage` | Renders `register.hbs` |
| GET | `/logout` | none | Inline in `site.router.js:9` | Calls `req.logout()` & clears `req.user = {}`, **BUG: never clears `req.session.user`!** |
| POST | `/auth/login/password` | none | `authController.loginService` | Compares bcrypt hash, sets `req.session.user` + unused JWT |
| POST | `/auth/user/register` | none | `authController.registerService` | Creates `User` role lazily, hashes password, renders `register.hbs` |
| GET | `/oauth2/login/federated/google` | none | `passport.authenticate('google')` | Starts Google OAuth2 |
| GET | `/redirect/google` | none | `passport.authenticate('google', ...)` | OAuth2 callback; finds/creates user by `googleId` |

### Public Storefront & Forum SSR (`routes/site.router.js`)

| Method | Path | Middleware | Handler | Notes |
| --- | --- | --- | --- | --- |
| GET | `/` | none | `siteController.getIndexPage` | Renders `index.hbs` (6 recent, 4 "hot" [broken query], 8 discounted) |
| GET | `/project/:slug/view` | none | `siteController.getProjectViewPage` | Renders `project_view.hbs` (includes soft-deleted projects via `paranoid: false`) |
| GET | `/project/:slug/rating` | none | `siteController.getRatingPage` | Renders `project_rate.hbs` (**BUG**: unawaited `forEach(async)` on ratings) |
| GET | `/project/:classification` | none | `siteController.getProjectViewByClassificationPage` | Catalog listing (`all`, `tro-choi`, `search?q=...`, `?free=1`, `?page=&orderBy=&order=`). **SQL/OrderBy injection risk**; **broken total count** |
| GET | `/tags/:slug` | none | `siteController.getTagsPage` | `slug=all` shows tag stats; specific slug lists projects |
| GET | `/forum` | none | `siteController.getForumPage` | Public `article`/`question` posts + up to 4 tags each (N+1 queries) |
| GET | `/post/:id/view` | none | `siteController.getViewPostPage` | Renders `view_post.hbs` with nested comments (**XSS**: raw `{{{content}}}`) |
| *(broken link)* | `/genres/:slug` | — | **Not mounted** (`getGenresPage` is empty, `views/genres.hbs` is empty) | Linked from `views/project_view.hbs:197` -> 404 |

### Authenticated User SSR Pages (`routes/site.router.js` & `routes/user.route.js`)

| Method | Path | Router File | Middleware | Handler | Notes |
| --- | --- | --- | --- | --- | --- |
| GET | `/user/projects` | `site.router.js` | `isLogin` (runs twice!) | `siteController.getMyProjectPage` | Developer dashboard, charts, revenue, N+1 queries |
| GET | `/user/project/create` | `site.router.js` | `isLogin` (twice) | `siteController.getCreateProjectPage` | Renders `upload_project.hbs` |
| GET | `/user/project/:id/editInfo` | `site.router.js` | `isLogin` (twice) | `siteController.getEditInfoProjectPage` | **IDOR**: no ownership check |
| POST | `/user/project/:id/editInfo` | `site.router.js` | `isLogin` (twice) | `siteController.editInfoProject` | **IDOR**; silent hang on empty tag or catch |
| GET | `/user/project/:id/edit` | `site.router.js` | `isLogin` (twice) | `siteController.getEditInterfaceProjectPage` | Visual editor (`preview_project.hbs`); **IDOR** |
| GET | `/user/libary` *(typo!)* | `site.router.js` | `isLogin` (twice) | `siteController.getLibaryPage` | Purchased & followed games (**BUG**: unawaited `forEach(async)`) |
| GET | `/user/my-profile` | `site.router.js` | `isLogin` (twice) | `siteController.getProfilePage` | Profile, account type, email verification status |
| GET | `/project/:id/bill` | `site.router.js` | `isLogin` | `siteController.getProjectBillPage` | Invoice view (`project_bill.hbs`) |
| GET | `/project/:id/pay` | `site.router.js` | `isLogin` | `siteController.getPayViewPage` | Checkout selector (`pay_view.hbs`) |
| GET | `/post/:id/edit` | `site.router.js` | `isLogin` | `siteController.getEditPostPage` | Renders `write_post.hbs` in edit mode; **IDOR** |
| GET | `/user/posts` | `user.route.js` | `isLogin` | `userController.getMyPostsPage` | User's own posts (`my_posts.hbs`) |
| GET | `/user/post/write` | `user.route.js` | `isLogin` | `userController.getWritePostPage` | New post editor (`write_post.hbs`) |
| GET | `/user/:id/verify/email` | `user.route.js` | `isLogin` | `userController.getVerifyEmailPage` | Sends 6-digit OTP stored in `req.session.emailOtp` (10m TTL); **IDOR** on `:id` pending Task 0.5 |

### Authenticated User Mutations & Payments (`routes/user.route.js`)

| Method | Path | Handler | Key Security / Correctness Notes |
| --- | --- | --- | --- |
| POST | `/user/upload-project` | `userController.uploadProject` | Finalizes project metadata after `/api/v1/upload-*`; unawaited tag `forEach` |
| POST | `/user/project/:projectId/edit?public=true\|false` | `userController.editProject` | Toggles `isPublic`; **IDOR** (no owner check) |
| GET | `/user/project/:id/delete` | `userController.deleteProject` | Soft-deletes project; checks owner (`project_db.userId === userId`) but uses **GET** & no null check |
| POST | `/user/version/:id/delete?p=<projectId>` | `userController.deleteVersion` | Hard-deletes version; **IDOR** |
| POST | `/user/project/discount` | `userController.setDiscount` | Upserts active discount & emails followers; **IDOR** |
| GET | `/user/project/discount/:id/delete` | `userController.deleteDiscount` | Soft-deletes discount; **GET** + **IDOR** |
| POST | `/user/project/:id/follow` | `userController.followProject` | `findOrCreate` in `user_follow` |
| POST | `/user/project/:id/unfollow` | `userController.unFollowProject` | Deletes from `user_follow` |
| POST | `/user/project/:slug/rating` | `userController.ratingProject` | Inserts `user_rating`; does not enforce ownership/duplicate check server-side |
| POST | `/user/payment/free/:id` | `userController.payWithFree` | Enforces `isPublic` and price `0` (or active 100% discount), else `403`; idempotent; renders `redirectURL` |
| POST | `/user/payment/vnpay/pay/:id` | `userController.payWithVnpay` | Builds sandbox VNPay URL with UUID `vnp_TxnRef`; saves `req.session.pendingOrders[ref]` |
| GET | `/user/order/vnpay_return/` | `userController.payWithVnpayReturn` | Verifies HMAC-SHA512 (`Buffer.from`), `ResponseCode === '00'`, `TransactionStatus === '00'`, `vnp_Amount / 100 === pendingOrder.amount`, idempotent on `transactionId`, single `res.render` |
| POST | `/user/payment/paypal/pay/:id` | `userController.payWithPaypal` | Creates PayPal sale; saves `req.session.pendingOrders[payment.id]` |
| GET | `/user/payment/paypal/success` | `userController.paypalSuccess` | Resolves `pendingOrders[paymentId]`, idempotent on `paymentId`, renders failure on execute error without throwing |
| GET | `/user/payment/paypal/cancel` | `userController.paypalCancel` | Sends plain text cancellation |
| POST | `/user/:id/verify/email` | `userController.verifyCode` | Validates `req.session.emailOtp` with 10m TTL; **IDOR** on `:id` pending Task 0.5 |
| POST | `/user/post/write` (`?a=edit&id=...`) | `userController.createPost` | Creates OR edits post (edit mode has **IDOR** & never removes old tags) |
| POST | `/user/post/:id/delete` | `userController.deletePost` | **IDOR** + **double `res.redirect`** when `req.role === "ADMIN"` |
| POST | `/user/post/:id/close` | `userController.closePost` | Sets `is_closed = true`; **IDOR** |
| POST | `/user/post/:id/reopen` | `userController.reopenPost` | Sets `is_closed = false`; **IDOR** |
| POST | `/user/comment/post/:id` (`?replyComment=...`) | `userController.commentPost` | Adds comment or reply; never checks `post.is_closed` server-side |

### Admin & Web API (`routes/admin.route.js`, `routes/api.route.js`)

| Method | Path | Middleware | Handler | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/dashboard` | `isLogin`, `isAdmin` | `adminController.getAdminDashboard` | Renders `admin_dashboard.hbs`; weekly charts are hardcoded in `public/javascripts/admin_dashboard.js` |
| POST | `/api/v1/upload-cover-image` | **NONE** + Multer | `webApiController.uploadImage` | Creates Drive folder + DB `project` + cover `image`; mutates global `folderIdPublic` |
| POST | `/api/v1/upload-screenshot-image` | **NONE** + Multer | `webApiController.uploadImages` | Uploads screenshots to global `folderIdPublic` |
| POST | `/api/v1/upload-project` | **NONE** + Multer | `webApiController.uploadProject` | Creates Drive version folder, DB `version`, `download` rows, optional `devlog` post (buggy `isPublic` field), shares & emails buyers |
| POST | `/api/v1/project/update/description` | **NONE** | `webApiController.saveDescription` | Updates `project.long_description`; **IDOR + unauthenticated** |
| POST | `/api/v1/project/update/image` | **NONE** + Multer | `webApiController.updateImage` | Replaces cover/banner/screenshots; **IDOR + unauthenticated** |
| POST | `/api/v1/user/update/avatar` | **NONE** + Multer | `webApiController.updateAvatar` | Uploads avatar to Drive & updates `user.avatarUrl` |
| GET | `/api/v1/search?q=...` | **NONE** | `webApiController.search` | JSON project search by name (`LIKE %q%`) |
| POST | `/api/v1/editor/upload-image` | **NONE** + Multer | `webApiController.uploadImageEditor` | Broken: returns `/uploads/<filename>` (not statically served) & client sends Promise instead of File |

## 3. Critical Multi-Step Flows (Preserve or Cleanly Replace)

### A. Project Creation Flow (`views/upload_project.hbs`)
Currently split across **4 sequential HTTP calls** glued together by server-side module-global state (`folderIdPublic` in `controllers/webApi.controller.js:11`):
1. Client calls `POST /api/v1/upload-cover-image` (`pj_name`, `coverImage`) -> server creates Drive folder, inserts stub `project` row + cover `image`, stores `folderIdPublic` globally, returns `folderIdPublic`.
2. Client calls `POST /api/v1/upload-screenshot-image` (`photos[]`) -> server finds `project` using module-global `folderIdPublic` (!) and uploads screenshots.
3. Client calls `POST /api/v1/upload-project` (`version`, platform file fields) -> server finds `project` by `projectId` or global `folderIdPublic`, creates Drive version folder + `version` + `download` rows.
4. Client waits with `setTimeout` and submits HTML form `POST /user/upload-project` (`folder_id`, `name`, `classification`, `genre`, `tags`, `short_description`, `long_description`, `priceValue`, `visibility`, `releaseStatus`, `trailer`) -> server updates the stub `project` row and redirects to `/user/project/:id/edit`.

**Refactor guidance**: Replace global `folderIdPublic` immediately — either pass `projectId` explicitly (verified against `req.user.id`) across authenticated upload endpoints, or create the project atomically before uploading assets.

### B. Payment & Fulfillment Flow (`views/pay_view.hbs` -> `controllers/user.controller.js`)
1. User clicks checkout on `/project/:slug/view` -> `GET /project/:id/pay`.
2. Form submits to one of:
   - `POST /user/payment/free/:id` -> inserts `payment` (amount 0), shares latest `version.versionFolderId` on Google Drive with buyer email, sends receipt email.
   - `POST /user/payment/vnpay/pay/:id` -> redirects to VNPay sandbox -> returns to `GET /user/order/vnpay_return/` -> records `payment`, shares Drive folder, emails receipt.
   - `POST /user/payment/paypal/pay/:id` -> redirects to PayPal approval URL -> returns to `GET /user/payment/paypal/success` -> executes payment, records `payment`, shares Drive folder, emails receipt.
3. Buyer views owned projects at `GET /user/libary` and invoice at `GET /project/:id/bill`.
4. When the developer uploads a new version via `POST /api/v1/upload-project`, the server queries all `Success` buyers for that `projectId`, shares the new `versionFolderId` on Drive with each buyer, and emails them.

**Refactor guidance**: Store pending payment orders in DB (with `status: 'Pending'`, unique `txnRef`, `userId`, `projectId`, `expectedAmount`, `currency`) BEFORE redirecting to VNPay/PayPal. Reconcile callbacks strictly against the persisted order record — never module-level variables.
