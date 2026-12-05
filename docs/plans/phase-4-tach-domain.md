# Phase 4: Tách domain và hoàn thiện

Mức tổng quan. Trước khi làm, chi tiết hóa theo code lúc đó và đưa chủ dự án duyệt.

Cấu trúc đích mỗi domain: `routes/<d>.route.js` → `validators/<d>.ts` → `controllers/<d>.controller.ts` (chỉ HTTP) → `services/<d>.service.ts` (logic, transaction, **không** nhận `req`/`res`).

- [ ] 4.1 `auth`: một dạng session duy nhất (Passport `req.user`), bỏ `req.session.user`, JWT thừa, `passport-local`.
- [ ] 4.2 `projects`, `versions`, `discounts`, `media`: tạo project trong một luồng có transaction và dọn Drive khi lỗi; đổi `google.clound` → `google.cloud`; sửa upload ảnh CKEditor (P1-8).
- [ ] 4.3 `payments`: đơn `Pending` lưu DB (migration), đối soát callback theo đơn; thay `paypal-rest-sdk` bằng PayPal Orders v2; gom template mail.
- [ ] 4.4 `forum`, `ratings`, `users`, `admin`: sửa nốt P1-9; sửa tag cũ không bị gỡ khi edit post.
- [ ] 4.5 Dọn: file chết, package không dùng, `libary` → `library` (301).
- [ ] 4.6 Portfolio: README có ảnh chụp, sơ đồ, hướng dẫn chạy; Docker Compose; badge CI; logger `pino`.
- [ ] 4.7 Rotate secret + xóa history (chủ dự án) rồi mới public.
