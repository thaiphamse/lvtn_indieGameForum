# Phase 0: Lưới an toàn và lỗi bảo mật

Tuần tự 0.1 → 0.7. Đọc `README.md` trước.

### Task 0.1: Cấu hình qua `.env`

**Files:** tạo `configs/env.js`, `.env.example`; sửa `bin/www`, `app.js`, `configs/db.js`, `services/nodemailer/index.js`, `controllers/user.controller.js`, `controllers/webApi.controller.js`, `.gitignore`.

**Produces:** `require('../configs/env')` trả object `env` đã kiểm tra. Biến mới: `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `SESSION_SECRET`, `MAIL_USER`, `MAIL_PASS`, `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `APP_URL`. Biến cũ giữ nguyên tên (bảng ở `ARCHITECTURE.md` mục 6).

- [x] `configs/env.js` load `dotenv`; thiếu biến bắt buộc thì throw, thông báo liệt kê **tên** biến thiếu.
- [x] Require nó ở dòng đầu của `bin/www`.
- [x] Thay mọi literal secret và mọi `http://localhost:3000` bằng biến env (CORS, return URL, link trong mail).
- [x] `.env.example` liệt kê đủ tên biến, giá trị để trống hoặc giả.
- [x] Thêm `uploads/*` + `!uploads/.gitkeep` vào `.gitignore`, `git rm -r --cached uploads`.
- [x] Tạo `.env` local bằng giá trị hiện tại (không commit).

**Kiểm tra:** xóa thử `SESSION_SECRET` → app không boot, báo đúng tên biến. Có đủ biến → `npm start` chạy.

### Task 0.2: Tooling

**Files:** tạo `eslint.config.js`, `.prettierrc`, `tsconfig.json`, `.git-blame-ignore-revs`; sửa `package.json`, `.gitignore`.

- [x] Bỏ `package-lock.json` khỏi `.gitignore` và commit lockfile (CI cần).
- [x] `engines.node: ">=22.18"`. Script: `dev` (`node --watch ./bin/www`), `lint`, `format`, `typecheck` (`tsc --noEmit`).
- [x] `tsconfig.json`: `allowJs: true`, `checkJs: false`, `noEmit: true`, `strict: true`, `erasableSyntaxOnly: true`, `module: "nodenext"`.
- [x] Thử một file `.ts` tạm export bằng `module.exports`, `require` từ `.js`, chạy bằng `node`. Chạy được thì xóa file thử; không được thì dừng và hỏi.
- [x] Prettier toàn repo trong **commit riêng**, ghi hash vào `.git-blame-ignore-revs`. Không format `docs/`, `public/stylesheets/forum.css`, bundle `photoswipe*`.
- [x] ESLint: chỉ sửa lỗi thật (biến chưa khai báo như `error` ở `google.clound/index.js`, `key` ở `sortObject`). Xóa import rác `require("../app")`, `require("paypal-rest-sdk")` trong `site.controller.js`.

**Kiểm tra:** `npm run lint`, `npm run typecheck` exit 0.

### Task 0.3: Test harness + CI

**Files:** sửa `app.js`, `bin/www`, `package.json`; tạo `scripts/init-db.js` (sync + seed + roles), `tests/helpers.js`, `tests/smoke.test.js`, `vitest.config.js`, `.github/workflows/ci.yml`.

**Produces:** `require('../app')` trả Express app, **không** tự sync/seed. `tests/helpers.js`: `resetDb()`, `createUser({ role })` → `{ user, password }`, `loginAs(user, password)` → supertest agent, `createProject(owner, attrs)`.

- [x] Chuyển `sync()` + seed sang `scripts/init-db.js`; `bin/www` gọi nó trước `listen`. Sửa `forEach(async)` thành `for…of`, seed thêm roles `User`, `Admin`.
- [x] `resetDb()` được phép `sync({ force: true })` **chỉ khi** tên DB kết thúc bằng `_test`, ngược lại throw.
- [x] Smoke test: `GET /`, `/project/all`, `/forum`, `/login` → 200; `GET /user/projects` chưa đăng nhập → 302 `/login`; trang `/` với DB trống vẫn 200.
- [x] Test trang chủ: chưa có payment nào → `hotProject` là các dự án public mới nhất; có payment → là dự án được mua.
- [x] CI: Node 22, service MySQL 8, chạy lint + typecheck + test.

**Kiểm tra:** `npm test` pass local và trên GitHub Actions.

### Task 0.4: Thanh toán (P0-3, P0-4, một phần P1-1)

**Files:** `controllers/user.controller.js`; test `tests/payment.test.js`.

- [x] Test: `POST /user/payment/free/:id` với project giá > 0 → 403, không có payment mới. Giá 0 (hoặc giảm 100% đang hiệu lực), public → tạo payment.
- [x] `payWithFree`: chặn như trên; sửa biến view `redirect` → `redirectURL`.
- [x] Bỏ biến global `project_id`, `total`, `project_name`, `payvnpay_email`. Lưu `req.session.pendingOrders[ref] = { projectId, userId, amount, currency }`; `ref` = `vnp_TxnRef` (sinh bằng `crypto.randomUUID()` bỏ dấu `-`) hoặc PayPal `payment.id`.
  `shortcut:` mất đơn đang chờ khi restart; Phase 4.3 chuyển vào DB.
- [x] Test VNPay (tự ký bằng secret test): `vnp_ResponseCode=24` → không tạo payment; sai chữ ký → không; amount khác đơn đã lưu → không; hợp lệ → đúng 1 payment; gọi lại cùng URL → vẫn 1 payment, 1 mail.
- [x] Return VNPay: yêu cầu `ResponseCode` và `TransactionStatus` đều `00`, `vnp_Amount / 100` bằng amount đã lưu, `transactionId` chưa tồn tại; `Buffer.from`; chỉ `res.render` một lần.
- [x] PayPal success: lấy đơn theo `paymentId`; lỗi execute → render trang thất bại, **không `throw`** trong callback.
- [x] Mã OTP: `req.session.emailOtp = { code, expiresAt }` (10 phút) thay `verifyEmailCode`; sửa chỗ so sánh/log nhầm hàm `verifyCode`.

### Task 0.5: Auth API, IDOR, upload state (P0-2, P0-5, P1-1)

**Files:** tạo `middlewares/ownership.js`; sửa `routes/index.js`, `routes/api.route.js`, 3 controller lớn; test `tests/authz.test.js`.

**Produces:** `findOwnedOr404(Model, id, req)` → instance; ném lỗi `status 404` khi không tồn tại **hoặc** không thuộc `req.user.id` (role `ADMIN` được qua). Với version/discount: kiểm tra chủ của project cha.

- [ ] `/api/v1/*` yêu cầu đăng nhập, trừ `GET /search`. Request API chưa đăng nhập trả 401 JSON, không redirect.
- [ ] Áp helper theo từng commit: project → version → discount → post/comment → verify email, avatar. Danh sách handler ở P0-5. Thao tác trên chính mình lấy `userId` từ session.
- [ ] Mỗi nhóm 1 test: user B sửa/xóa tài nguyên của A → 404, dữ liệu không đổi; chủ sở hữu vẫn làm được.
- [ ] Bỏ `folderIdPublic`, `project_name_and_random`: sau upload cover lưu `req.session.uploadProjectId`; screenshot và file dự án tra theo `projectId` gửi lên hoặc giá trị session, luôn kiểm tra chủ. Bỏ điều kiện `OR` theo folder trong `uploadProject`.
- [ ] Server-side: `ratingProject` chỉ cho người đã mua và chưa đánh giá; `commentPost` từ chối khi `is_closed`.

### Task 0.6: Injection, XSS (P0-6, P0-7)

- [ ] `orderBy` chỉ nhận `updatedAt|createdAt|name|price|saled`, `order` chỉ `ASC|DESC`, sai thì dùng mặc định. Test `?orderBy=abc` → 200.
- [ ] Thêm `sanitize-html`; tạo `utils/sanitizeHtml.js` export `cleanHtml(html: string): string`. Dùng khi **lưu** và khi **render** (dữ liệu cũ) cho post content và `long_description`.
- [ ] Test: `<script>`, `onerror=`, `javascript:` bị loại; ảnh `https`, `figure`, bảng, iframe `youtube.com/embed` được giữ.
- [ ] Bỏ `htmlSupport.allow: /.*/` ở cả 5 file CKEditor.

### Task 0.7: Upload, GET phá hủy, logout (P0-8, P0-9, P1-7)

- [ ] Multer: tên file `randomUUID() + ext`; ảnh ≤ 5 MB (jpeg/png/webp/gif); file game ≤ 500 MB (zip/rar/7z/apk). Sai → 400.
- [ ] Giữ tên gốc khi đặt tên trên Drive. Xóa file tạm trong `finally`.
- [ ] `uploadImageFile` / `uploadCompressedFile` phải `throw` khi lỗi (hiện đang `return error`); `mimeType` lấy từ file thật.
- [ ] Logout và các route delete chuyển sang `POST`; sửa link trong `.hbs` thành form. `GET /logout` giữ lại trang xác nhận.
- [ ] Logout: `req.logout` + `req.session.destroy` + `clearCookie`. Cookie `httpOnly: true`, `sameSite: 'lax'`, `secure` khi production; `saveUninitialized: false`, `resave: false`.
- [ ] Test: sau logout, `GET /user/projects` → 302.
