# Phase 1: Nền móng và schema

Tuần tự 1.1 → 1.7. Đọc `README.md` trước.

### Task 1.1: Express 5 + xử lý lỗi tập trung (P1-3, P1-4)

- [ ] Nâng `express@5` theo migration guide chính thức. Lưu ý `req.query` chỉ đọc (xem `sortObject`/VNPay), `req.body` có thể `undefined`. Bỏ `body-parser`, `express.json` thừa, `passport.authenticate('session')`.
- [ ] Tạo `middlewares/errorHandler.js`: `/api/*` trả `{ status, msg }`, còn lại render `error.hbs` với đúng mã lỗi (hiện luôn ghi 404).
- [ ] Xóa các `try/catch` chỉ `console.log`; sửa `return` làm treo request khi tag rỗng (`editInfoProject`); `deletePost` thiếu `return`; thêm check null → 404.
- [ ] Callback kiểu cũ (paypal, sendMail) chuyển sang Promise.
- [ ] Test: ép service ném lỗi → 500 đúng một response; slug không tồn tại → 404.

### Task 1.2: Validation

- [ ] Thêm `zod`. `middlewares/validate.ts`: `validate({ body?, query?, params? })` → middleware, ghi kết quả vào `req.valid`, lỗi → 400.
- [ ] Schema ở `validators/<domain>.ts`, áp cho mọi route ghi dữ liệu. Giá ≥ 0 và nguyên; giảm giá 1–100; `startDate < endDate`; sao 1–5 hoặc đúng thang `constraint.js` đang dùng (kiểm tra form trước).
- [ ] Test mỗi domain: input sai → 400, DB không đổi.

### Task 1.3: Session store + CSRF

- [ ] `express-mysql-session` thay MemoryStore.
- [ ] `csrf-sync`: token trong `res.locals.csrfToken`; hidden input ở mọi form POST; `<meta name="csrf-token">` + header cho mọi `fetch` (grep `fetch(` trong `views/` và `public/javascripts/`). Callback GET của VNPay/PayPal không bị ảnh hưởng.
- [ ] Test: POST thiếu token → 403. Helper test lấy token tự động.

### Task 1.4: Migration baseline

- [ ] `sequelize-cli`; `0000-baseline` tạo **đúng schema hiện tại** (đối chiếu `mysqldump --no-data` với DB do `sync()` sinh ra).
- [ ] DB demo đang chạy: ghi baseline vào `SequelizeMeta`, không chạy lệnh tạo bảng.
- [ ] Bỏ `sync()` khi boot; seeder idempotent (classification, genre, tag, payment_method, role). Script `db:migrate`, `db:seed`. CI và `resetDb()` dùng migration.

### Task 1.5: Sửa schema (mỗi dòng 1 migration, có `down`)

- [ ] Kiểm tra dữ liệu rác trước (projectId/tagId không phải số, email trùng hoặc rỗng) và in báo cáo.
- [ ] `payments.projectId`, `user_follows.projectId`, `post_tags.tagId` → `INTEGER` + FK.
- [ ] `posts.content` → `LONGTEXT`; `comments.content` → `TEXT`.
- [ ] `payments`: thêm `id` PK, `currency ENUM('VND','USD')` (backfill theo payment method), `amount`/`lastPrice` → `DECIMAL(15,2)`, unique `transactionId`.
- [ ] `users.email` cho null, `''` → null; `username` → `STRING(50)`.
- [ ] `version.release_Date` default `Sequelize.NOW`; setter URL ở `image`/`user` chịu được null.

**Kiểm tra:** up → down → up trên bản copy DB demo.

### Task 1.6: Association

- [ ] Xóa khai báo trùng. Alias `purchasedProjects` / `ratedProjects` / `followedProjects`; thêm `belongsTo`/`hasMany` cho `payment`, `user_rating`, `user_follow`.
- [ ] Grep mọi `include`, `add*`, `get*` bị ảnh hưởng và sửa.

### Task 1.7: Docs

- [ ] Cập nhật `docs/context/*.md`, đánh dấu mục đã xong. `GEMINI.md` và `CLAUDE.md` thống nhất nội dung.
