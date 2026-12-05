# Kế hoạch refactor IGVN

> **Cho agent thực thi (Antigravity):** đọc file này trước, rồi chỉ đọc file phase đang làm. Làm tuần tự từng task, đánh dấu `- [x]` khi xong.

**Mục tiêu:** biến IGVN thành dự án portfolio: an toàn, nhanh, giao diện gọn theo phong cách catalog, code tách lớp để sau này thêm REST API.

**Kiến trúc:** giữ monolith Express + Handlebars (SSR). Logic chuyển dần vào `services/`. Chuyển TypeScript dần, giữ Sequelize + MySQL.

**Spec / tài liệu nền:** `CLAUDE.md`, `docs/context/*.md` (mã lỗi P0-x, P1-x nằm trong `REFACTORING_ROADMAP.md`), `itch-io.md` (design). Thứ tự phase trong kế hoạch này **thay thế** mục 2 của roadmap.

## Quyết định đã chốt

| Chủ đề | Quyết định |
|---|---|
| Mục đích | Portfolio. Thanh toán chỉ chạy sandbox |
| Kiến trúc | Giữ HBS, chuẩn bị sẵn cho API |
| Ngôn ngữ / ORM | TypeScript dần + Sequelize |
| Secret đã lộ | **Chưa rotate được.** Chuyển sang `.env`, rotate + xóa history trước khi public repo |

## Ràng buộc chung (áp dụng cho mọi task)

- Node `>=22.18`, CommonJS. File `.ts` mới vẫn dùng `require` / `module.exports`, chỉ dùng cú pháp TS xóa được (không `enum`, `namespace`, parameter property).
- Không bao giờ chép giá trị secret vào code, docs, test, log, commit message.
- Giữ nguyên ENUM tiếng Việt và các giá trị ENUM khác. Giữ nguyên URL; đổi URL thì phải redirect 301.
- Không `sync({ force })` / `sync({ alter })`. Đổi schema chỉ bằng migration có `down`, và backup DB trước (`mysqldump`).
- Test chạy trên DB `indiegameforum_test`, không bao giờ trên DB demo.
- Không gọi Drive / Gmail / PayPal / VNPay thật trong test. Dự án là CommonJS nên `vi.mock` **không chặn được** `require()`: hãy `vi.spyOn` lên object export (`drive`, `transporter`, `paypal.payment`).
- Không thêm biến module-global theo request. Không `forEach(async …)`.
- Mỗi task = 1 commit, app vẫn `npm start` được.
- Không thêm tính năng mới, không thêm dependency ngoài những cái ghi trong kế hoạch.
- Task đổi route / model / env thì cập nhật luôn `docs/context/*.md`.

## Quy trình mỗi task

1. Đọc các file liệt kê trong task, grep mọi nơi gọi hàm sắp sửa.
2. Có test trong task: viết test, chạy, thấy fail.
3. Sửa ít nhất có thể cho test pass.
4. Chạy `npm run lint && npm run typecheck && npm test` (từ sau task 0.3).
5. Tự mở app kiểm tra luồng liên quan, rồi commit.
6. Gặp điều khác với kế hoạch (số dòng lệch là bình thường; hành vi khác thì không): **dừng và hỏi**, đừng tự đoán.

## Thứ tự

| Phase | File | Nội dung | Phụ thuộc |
|---|---|---|---|
| 0 | [phase-0-an-toan.md](phase-0-an-toan.md) | Config, tooling, test, lỗi bảo mật P0 | – |
| 1 | [phase-1-nen-mong.md](phase-1-nen-mong.md) | Express 5, validation, session, migration, schema | 0 |
| 2 | [phase-2-toc-do.md](phase-2-toc-do.md) | Đo rồi tối ưu tốc độ | 0.3; riêng 2.6 cần 1.6 |
| 3 | [phase-3-ui.md](phase-3-ui.md) | Làm lại giao diện theo `itch-io.md` | 0, 2.2, 2.4, 2.5 |
| 4 | [phase-4-tach-domain.md](phase-4-tach-domain.md) | Tách controller, TypeScript, dọn dẹp | 1, 2 |

Muốn thấy app nhanh hơn sớm: sau 0.3 làm luôn 2.1 → 2.4, rồi quay lại 0.4.

## Review Focus

Những chỗ dễ vỡ mà test thông thường không bắt, người review cần kiểm tay:

1. Hai người dùng upload / thanh toán **cùng lúc**: không ai nhận nhầm project, file hay email của người kia.
2. Callback VNPay/PayPal bị **refresh hoặc gọi lại**: không tạo payment trùng, không gửi mail lần hai.
3. Drive hết hạn refresh token: request trả lỗi rõ ràng, không treo, không để lại project nửa vời.
4. Bài viết và mô tả **cũ** trong DB: vẫn hiển thị đúng sau khi thêm sanitize (ảnh, iframe YouTube).
5. Tên dự án / nội dung **tiếng Việt có dấu** và rất dài: font, slug, card không vỡ.

## Việc chỉ chủ dự án làm được

- [ ] Kiểm tra repo GitHub đang public hay private.
- [ ] Revoke Gmail app password ngay khi demo xong; đổi MySQL password, VNPay secret, session secret.
- [ ] Trước khi public repo: xóa secret khỏi git history (`git filter-repo`) rồi force-push.
- [ ] Cho biết nơi deploy (nhà cung cấp, RAM, region của app và DB) cho task 2.1.
