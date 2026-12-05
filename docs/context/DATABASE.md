# Database Schema & Sequelize Models

> Reference for all 17 Sequelize models (`models/*.model.js`), associations (`models/index.js`), seed data, and known schema defects to fix during refactoring.

## 1. Connection & Sync Behavior

- **Dialect**: MySQL (`mysql2`), configured via `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` in `configs/db.js` / `configs/env.js` (`indiegameforum` for dev/demo, `indiegameforum_test` for Vitest tests).
- **ORM Init**: `models/index.js` initializes Sequelize with `logging: false` and deprecated `operatorsAliases: false`.
- **Schema Lifecycle**: `scripts/init-db.js` calls `db.sequelize.sync()` and awaited `for...of` seeding; `bin/www` invokes `initDb()` before `server.listen()`. `require('./app')` does **not** sync or seed automatically. Tests reset schema via `tests/helpers.js` `resetDb()`, which enforces `dbName.endsWith('_test')` before calling `sync({ force: true })`.
- **Seed Data (`scripts/init-db.js`)**:
  - Seeds `role` (`User`, `Admin`), `classification` (`configs/classifications.json` — 5 records), `genre` (`configs/genres.json` — 11 records), `tag` (`configs/tags.json` — 10 records), and `payment_method` (`vnpay`, `paypal`).

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    role ||--o{ user : "hasMany (roleId)"
    user ||--o{ project : "hasMany (userId)"
    classification ||--o{ project : "hasMany (classificationId)"
    genre ||--o{ project : "hasMany (genreId)"
    project ||--o{ version : "hasMany (projectId)"
    project ||--o{ image : "hasMany (projectId)"
    project ||--o{ discount : "hasMany (projectId)"
    version ||--o{ download : "hasMany (versionId)"
    version ||--o| post : "hasOne (versionId, devlog)"
    user ||--o{ post : "hasMany (userId)"
    post ||--o{ comment : "hasMany (postId)"
    user ||--o{ comment : "hasMany (userId)"
    comment ||--o{ comment : "self-ref (replyParentCommentId)"
    payment_method ||--o{ payment : "hasMany (paymentMethodId)"

    project }o--o{ tag : "through project_tag"
    post }o--o{ tag : "through post_tag"
    user }o--o{ project : "through payment"
    user }o--o{ project : "through user_rating"
    user }o--o{ project : "through user_follow"
```

## 3. Model Catalog

| Model (`db.<key>`) | Table | Paranoid (Soft Delete) | Key Columns & Defaults | Special Hooks / Setters / Notes |
| --- | --- | --- | --- | --- |
| `role` | `roles` | No | `id` (PK), `name` ENUM(`'User'`, `'Admin'`) | Case-insensitive `.toUpperCase()` checks in middleware |
| `user` | `users` | No | `id` (PK), `name`, `username` `STRING(10)`, `password`, `googleId`, `email` (unique, default `""`), `isActive` (bool, default `false`), `avatarUrl`, `roleId` (FK) | `avatarUrl` setter rewrites Google Drive `/file/d/<id>` URLs to `lh3.googleusercontent.com/d/<id>` |
| `project` | `projects` | **Yes** | `id` (PK), `name`, `short_description` (MEDIUMTEXT), `long_description` (LONGTEXT), `isPublic` (bool, default `false`), `trailer`, `cover_image` (unused legacy col, images live in `images` table), `price` `DECIMAL(10,0)` (VND), `project_folder_id` (Drive folder ID), `releaseStatus` ENUM(`'Đã phát hành'`, `'Đang phát triển'`), `slug` (unique), `viewCount`, `likeCount`, `createdAt` (`DATEONLY`), `userId`, `classificationId`, `genreId` | `sequelize-slugify` (`source: ['name', 'id']`, `lang: 'vi'`, `overwrite: false`) |
| `classification` | `classifications` | No | `id` (PK), `name` (unique), `description`, `slug` (unique) | `sequelize-slugify` (`source: ['name']`, `lang: 'vi'`) |
| `genre` | `genres` | No | `id` (PK), `name` (unique), `description`, `slug` (unique) | `sequelize-slugify` (`source: ['name']`, `lang: 'vi'`) |
| `tag` | `tags` | No | `id` (PK), `name` (unique), `description`, `slug` (unique) | `sequelize-slugify` (`source: ['name']`, `lang: 'vi'`) |
| `version` | `versions` | No | `id` (PK), `version_number` (default `'1.0'`), `release_Date` (DATE), `versionFolderId` (Drive folder ID), `projectId` (FK) | `release_Date` defaults to `new Date()` evaluated at boot |
| `download` | `downloads` | No | `id` (PK), `platform` ENUM(`'Android'`, `'IOS'`, `'windows'`, `'Mac OS'`, `'Linux (RPM-based)'`, `'Linux (Debian-based)'`), `link` (Drive `webViewLink`), `versionId` (FK) | Note lowercase `'windows'` vs `'Windows'` in `configs/constraint.js` |
| `image` | `images` | No | `id` (PK), `url`, `isCoverImageLarge` (bool), `isCoverImage` (bool), `projectId` (FK) | Screenshots have both flags `false`. `url` setter rewrites Drive links to `lh3.googleusercontent.com/d/<id>` |
| `discount` | `discounts` | **Yes** | `id` (PK), `startDate` (DATE), `endDate` (DATE), `discountValuePercent` (INT), `projectId` (FK) | Active discount queried via `endDate >= now` (ignores `startDate`!) |
| `post` | `posts` | **Yes** | `id` (PK), `title`, `content` (`STRING` = VARCHAR(255)!), `viewCount`, `replyCount`, `likeCount`, `is_public` (bool), `postType` ENUM(`'article'`, `'question'`, `'devlog'`), `is_closed` (bool), `userId` (FK), `versionId` (FK, for devlogs) | `viewCount`, `replyCount`, `likeCount` are never incremented in code |
| `post_tag` | `post_tags` | No | `postId` (INT FK), `tagId` (**STRING** FK!), `createdAt` (`DATEONLY`) | Explicit through model for `post <-> tag` |
| `comment` | `comments` | **Yes** | `id` (PK), `content` (`STRING`), `userId` (FK), `postId` (FK), `replyParentCommentId` (self-FK, nullable) | Top-level comments have `replyParentCommentId: null`; 1 level of replies rendered |
| `payment_method` | `payment_methods` | No | `id` (PK), `name` (`'vnpay'`, `'paypal'`) | Free purchases leave `paymentMethodId = null` |
| `payment` | `payments` | **Yes** | `userId` (INT FK), `projectId` (**STRING** FK!), `transactionId`, `status` ENUM(`'Success'`, `'Failed'`), `messageStatus`, `dateOfPayment` (DATE), `amount` `DECIMAL(10,2)`, `lastPrice` `DECIMAL(10,2)`, `createdAt` (`DATEONLY`), `paymentMethodId` (FK) | Used as M:N `through` table without surrogate PK -> `(userId, projectId)` uniqueness issue! Also mixes currencies: VND for VNPay, USD for PayPal |
| `user_rating` | `user_ratings` | **Yes** | `userId` (INT FK), `projectId` (INT FK), `contentRate` (`STRING`), `numberStarRate` (INT) | Used as M:N `through` table (`user <-> project`) |
| `user_follow` | `user_follows` | No | `userId` (INT FK), `projectId` (**STRING** FK!), `createdAt` (`DATEONLY`) | Used as M:N `through` table (`user <-> project`) |
| *(implicit)* | `project_tag` | No | `projectId`, `tagId` | Auto-created by `belongsToMany(..., { through: 'project_tag' })` |

## 4. Known Schema & Association Defects (Refactor Checklist)

1. **Duplicate Associations (`models/index.js`)**:
   - `classification <-> project` defined twice (lines 55-56 and 63-64).
   - `project <-> tag` through `'project_tag'` defined twice (lines 59-60 and 124-125).
2. **Unaliased Triple `user <-> project` M:N Collision (`models/index.js:111-121`)**:
   - `user.belongsToMany(project)` is declared 3 times (`user_rating`, `payment`, `user_follow`) with no `as` alias. Sequelize overwrites the association methods/includes with the last one (`user_follow`).
   - Also missing direct `hasMany` / `belongsTo` relations on `payment`, `user_rating`, `user_follow` to `user` and `project` (forcing controllers to do manual N+1 lookups in `site.controller.js`).
3. **Foreign Key Type Mismatches**:
   - `models/payment.model.js:17` -> `projectId: Sequelize.STRING` referencing `projects.id` (`INTEGER`).
   - `models/user_follow.model.js:11` -> `projectId: Sequelize.STRING` referencing `projects.id` (`INTEGER`).
   - `models/post_tag.model.js:11` -> `tagId: Sequelize.STRING` referencing `tags.id` (`INTEGER`).
   - Fix all three to `Sequelize.INTEGER` in a migration!
4. **Column Size / Type Bugs**:
   - `models/post.model.js:14` -> `content` is `Sequelize.STRING` (255 chars), far too small for CKEditor HTML posts. Change to `Sequelize.TEXT('long')`.
   - `models/user.model.js:14` -> `username` is `Sequelize.STRING(10)`. Expand (e.g., `STRING(50)`) and add `unique: true` (nullable for OAuth users).
   - `models/user.model.js:25-29` -> `email` has `defaultValue: ""` and `unique: true` (causes unique violation if two users lack email; should be `allowNull: true` without empty-string default).
   - `models/project.model.js:62`, `payment.model.js:44`, `user_follow.model.js:18`, `post_tag.model.js:18` -> `createdAt` overridden to `DATEONLY`, losing timestamp ordering accuracy.
   - `models/payment.model.js` -> lacks a surrogate `id` PK and `currency` column (`VND` vs `USD`), and `DECIMAL(10, 2)` caps VND amounts at 99,999,999.99.
5. **Runtime Logic Bugs in Models**:
   - `models/version.model.js:16` -> `defaultValue: new Date()` freezes timestamp at server startup instead of `Sequelize.NOW`.
   - `models/download.model.js:11` -> ENUM has lowercase `'windows'`, whereas `configs/constraint.js:2` uses `'Windows'` (works only by accident due to MySQL case-insensitive collation).
   - `models/user_rating.model.js:24-28` -> `values: [1, 2, 3, 4, 5]` has no effect on `Sequelize.INTEGER`, and `configs/constraint.js:10-16` maps ratings using keys `{1, 3, 5, 7, 10}` instead of `1..5`.
   - `models/user.model.js:38-64` & `models/image.model.js:11-37` -> URL setters crash if passed `null`/`undefined` (`.includes()` on null) and write literal string `"templateViewImg"` in the `else` branch.
   - `models/project.model.js:73` -> `SequelizeSlugify` uses `source: ['name', 'id']`, where `id` is not yet populated on `beforeCreate`.
6. **Seed Data Bugs**:
   - `app.js:29-66` uses `forEach(async ...)` (unawaited promises) and omits seeding `roles` (`User`, `Admin`).
   - `configs/classifications.json:9` has double space `"Tài  nguyên phát triển trò chơi"`.
   - `configs/tags.json` has typo `"Kinh di"` and copy-pasted mismatched English descriptions.
