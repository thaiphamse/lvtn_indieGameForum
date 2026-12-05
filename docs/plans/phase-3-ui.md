# Phase 3: Làm lại giao diện

**Spec:** `itch-io.md` ở gốc repo. Dùng nó làm **phong cách tham khảo** (token, mật độ, bố cục catalog). Giữ tên, logo, nội dung của IGVN; không dùng logo, ảnh hay chữ của itch.io.

**Giữ:** Bootstrap 5.3 (ghi đè biến CSS), SSR. Không thêm framework CSS hay build step.

## Chỗ chỉnh so với spec

- **Font:** bản Lato trên Google Fonts có thể thiếu subset tiếng Việt. Dùng Lato 2.x (latofonts, OFL) tự host `woff2` tại `public/fonts/`. Thử chuỗi `Ặ ữ ợ ỵ Đ`; không đạt thì dừng và hỏi (phương án: Be Vietnam Pro).
- **Tương phản:** `#858585` không đạt AA cho chữ 12–13px → dùng `#6b6b6b`. Link trên nền xám dùng `#a51f37`; `#da2c49` cho nút chính.
- Lỗi form phải có icon + chữ, không chỉ màu đỏ.

### Task 3.1: Token và nền

**Files:** tạo `public/stylesheets/tokens.css`, `base.css`, `components.css`; sửa `views/layouts/main.hbs`; thay dần `main.css`.

- [ ] `tokens.css`: biến CSS đúng giá trị `colors`, `radius`, `spacing`, `shadows`, `motion` của spec (+ hai chỉnh ở trên); map sang `--bs-*`.
- [ ] Nền `#f4f4f4`, body 13px/1.45 (mobile 14px), section 20px/900. Focus ring `#361275`.
- [ ] Bỏ `.btn { border-radius: 20px !important }`, reset `*`.
- [ ] Layout: `lang="vi"`, bỏ chặn zoom trong viewport meta, link "bỏ qua tới nội dung", slot CSS theo trang trong `<head>`.

### Task 3.2: Header, footer, navigation

- [ ] Header 50px: logo, Kho dự án, Cộng đồng, Tags, ô tìm kiếm có label, nút đăng tải, menu user. Hàng thể loại giữ lại.
- [ ] Mobile < 900px: menu thu gọn dùng được bằng bàn phím, vùng chạm ≥ 44px.
- [ ] Avatar mặc định dùng ảnh local. "Login/Register" → tiếng Việt.
- [ ] Viết `footer.hbs`.

### Task 3.3: Component dùng chung

- [ ] Partial `game-card.hbs` (ảnh 16:9, tên, tác giả, giá/giảm giá/"Miễn phí", nền tảng bằng chữ, tối đa 3 tag), `tag-link.hbs`, `filter-sidebar.hbs`, `empty-state.hbs`, `pagination.hbs` (giữ query lọc).
- [ ] Sidebar lấy tag/phân loại từ DB, không hardcode. Sửa link `/genre/:slug` đang 404: làm trang lọc theo genre bằng đúng truy vấn catalog.
- [ ] Hover: đậm viền + gạch chân tên, không nhấc card. Tôn trọng `prefers-reduced-motion`.

### Task 3.4: Trang catalog

- [ ] `/`: sidebar 240px + lưới `repeat(auto-fill, minmax(220px, 1fr))` gap 16; một panel nổi bật nền tối; mục "Mới cập nhật", "Đang giảm giá". Bỏ carousel.
- [ ] `/project/:classification`, `/tags/:slug`: cùng bố cục, lọc nằm trên URL, hiện số kết quả.
- [ ] `/project/:slug/view`: media + mô tả cột 720px, cột phải có giá, nút mua/tải, nền tảng, thông tin.

### Task 3.5: Cộng đồng

- [ ] `forum.hbs`, `view_post.hbs`, `write_post.hbs`, `my_posts.hbs` dùng component mới. **Xóa `forum.css`** sau khi không còn class Docy.

### Task 3.6: Trang tài khoản và giao dịch

- [ ] `login`, `register`, `user_info`, `libary`, `my_project`, `pay_view`, `payment_return`, `project_bill`, `project_rate`, `error`.

### Task 3.7: Trang soạn dự án và admin

- [ ] `upload_project`, `edit_info_project`, `preview_project`: tách `<script>` inline ra `public/javascripts/`; gom phần form lặp vào partial; chia nhóm rõ, lỗi hiện cạnh trường.
- [ ] `admin_dashboard`: biểu đồ dùng dữ liệu thật từ controller (bỏ mảng giả).

### Tiêu chí xong (mỗi task 3.x)

- [ ] Chụp trước/sau ở 375, 900, 1280px, lưu `docs/ui/`.
- [ ] Không cuộn ngang ở 375px; dùng được hết bằng bàn phím; Lighthouse accessibility ≥ 90.
- [ ] Mọi `id`, `name`, `data-*` mà JS/form đang dùng vẫn hoạt động (grep `public/javascripts` trước khi đổi markup).
- [ ] Xóa file CSS cũ không còn dùng.
