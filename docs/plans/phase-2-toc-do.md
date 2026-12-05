# Phase 2: Tốc độ

Deploy thử từng rất chậm. Dưới đây là nguyên nhân **suy ra từ đọc code, chưa đo**. Làm 2.1 trước để biết cái nào đúng.

| Nghi phạm | Bằng chứng | Task |
|---|---|---|
| Upload chờ tuần tự Drive + share + mail cho **từng người mua** trong 1 request | `webApi.controller.js` `uploadProject`, vòng `for (const user of users)` | 2.7 |
| Ảnh Drive tải nguyên kích thước | `image.model.js` lưu `lh3…/d/<id>` không có tham số size | 2.4 |
| CKEditor super-build tải ở **mọi trang** | `views/partials/header.hbs` | 2.3 |
| `forum.css` ~496 KB (theme Docy) | `views/forum.hbs` | Phase 3.5 |
| Không nén, không cache file tĩnh; Handlebars không cache view nếu thiếu `NODE_ENV=production` | `app.js` | 2.2 |
| N+1 query | `getForumPage`, `getTagsPage`, `getMyProjectPage`, `getLibaryPage`, `getRatingPage`, doanh thu admin | 2.6 |
| Query chạy nối tiếp, `include` nhiều quan hệ 1-N gây nhân dòng, pool 5 | `getIndexPage`, catalog | 2.5 |
| 2–3 query user mỗi request | `auth.middleware.js` + route trùng | 2.5 |
| `console.log` cả object lớn | khắp controller | 2.2 |

**Ngân sách mục tiêu** (production mode, local, 200 project seed): HTML `/`, `/project/all`, `/forum` < 300 ms (p95); ≤ 15 query mỗi trang; trang chủ tải < 1,5 MB, không có CKEditor.

### Task 2.1: Đo

- [ ] `scripts/seed-perf.js`: 200 project (mỗi cái 4 ảnh, 3 tag), 50 user, 300 payment, 100 post. Chỉ chạy trên DB `_test` / `_perf`.
- [ ] Log thời gian và số query mỗi request khi `PERF_LOG=1` (Sequelize `benchmark: true` + `AsyncLocalStorage`).
- [ ] Đo TTFB, số query, dung lượng trang (Lighthouse) cho `/`, `/project/all`, `/project/:slug/view`, `/forum`, `/tags/all`, `/user/projects`; và thời gian từng bước upload.
- [ ] Ghi bảng vào `docs/plans/perf-baseline.md`.
- [ ] Nếu biết nơi deploy: ghi RAM, region app/DB (khác region là nhân độ trễ theo số query), có bị ngủ (cold start free tier) không. Cold start không sửa được bằng code, báo chủ dự án.

### Task 2.2: Cấu hình production

- [ ] Thêm `compression`. `express.static` với `maxAge: '7d'`.
- [ ] `NODE_ENV=production` trong script `start` của môi trường deploy và `.env.example`; kiểm tra view cache bật.
- [ ] Bỏ `console.log` dữ liệu; giữ log lỗi. Hạ `bodyParser` limit xuống 2 MB (file đi qua multer).
- [ ] Bỏ `--max-old-space-size=2048` nếu máy deploy ít RAM hơn.

### Task 2.3: Asset frontend

- [ ] Bỏ CKEditor và `header.js` khỏi `header.hbs`, bỏ link `games.css` (404).
- [ ] Một file config chung `public/javascripts/editor.js`; chỉ trang soạn thảo nạp. Trang chỉ **xem** (`view_post`, `project_view`, `project_rate`) không nạp editor nếu chỉ để hiển thị.
- [ ] `@import` Google Fonts trong `main.css` → bỏ (Phase 3 thay font).
- [ ] Nén ảnh trong `public/images` (`8083292.jpg` 577 KB) sang WebP đúng kích thước hiển thị.

### Task 2.4: Ảnh

- [ ] Helper HBS `imgSize(url, width)`: URL `lh3.googleusercontent.com/d/<id>` → thêm `=w<width>`; URL khác giữ nguyên. Có unit test. **Thử tay trên URL thật trước**; nếu lh3 không nhận tham số thì dừng và hỏi.
- [ ] Card 440, thumbnail 220, ảnh lớn 1280. `loading="lazy"` cho ảnh dưới màn hình đầu; đặt `width`/`height` hoặc `aspect-ratio`.
- [ ] Trang chủ không render toàn bộ screenshot của mỗi project "hot".

### Task 2.5: Query trang công khai

- [ ] `getIndexPage`: `Promise.all`; `separate: true` cho include 1-N; gộp hai khóa `where` của `hotProject` (P1-5).
- [ ] Catalog: `findAndCountAll` + `distinct: true` cùng điều kiện lọc (P1-6); `page` ép số nguyên ≥ 1.
- [ ] `getUserInfoHeader` là nơi duy nhất query user; `isLogin`/`isAdmin` dùng lại `req.user`. Bỏ `isLogin` gắn hai lần cho `/user/*`.
- [ ] Test đếm query cho `/` và `/project/all`.

### Task 2.6: N+1 (sau 1.6)

- [ ] Forum: `include` tag, thêm phân trang 20 bài.
- [ ] Tags: đếm bằng một query `GROUP BY`; chỉ load project khi xem một tag cụ thể.
- [ ] My projects, library, rating, doanh thu, thống kê tuần: `include` / aggregate; hết `forEach(async)` (P1-2).
- [ ] Index theo `EXPLAIN` trên dữ liệu perf, dự kiến: `projects(isPublic, updatedAt)`, `discounts(projectId, endDate)`, `payments(projectId, status)`, `posts(postType, is_public, createdAt)`. Thêm bằng migration.
- [ ] Test: số query không tăng khi số bản ghi tăng gấp đôi.

### Task 2.7: Upload và mail

- [ ] Share quyền + gửi mail người mua/follower chạy **sau khi** đã trả response, giới hạn 3 việc cùng lúc, lỗi từng người được log và không làm hỏng người khác. Không thêm queue server.
  `shortcut:` restart giữa chừng sẽ mất thông báo; cần queue bền khi chạy thật.
- [ ] Upload screenshot và file nhiều nền tảng song song, tối đa 3.
- [ ] `upload_project.hbs`: bỏ `setTimeout(…, 2000)`; bước nào lỗi thì dừng và báo, không submit form. Hiện % tiến độ upload (`XMLHttpRequest.upload.onprogress`), khóa nút submit.

### Task 2.8: Đo lại

- [ ] Chạy lại 2.1, ghi cột "sau" vào `perf-baseline.md`. Mục nào chưa đạt ngân sách thì ghi rõ lý do.
